const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PUBLIC_PORT = process.env.PORT || 10000;
const GODOT_PORT = 7070;
const GODOT_HOST = '127.0.0.1';
const WEB_DIR = path.join(__dirname, 'web'); // Adjust if your HTML5 export is in './public' or '.'
const GODOT_BINARY = path.join(__dirname, 'server.x86_64');

const MIME_TYPES = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.wasm': 'application/wasm',
  '.pck': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.css': 'text/css',
  '.json': 'application/json',
};

let godotProcess = null;

function startGodotServer() {
  console.log(`[Godot] Launching ${GODOT_BINARY} --headless...`);

  // Ensure binary is executable on Linux containers
  try {
    fs.chmodSync(GODOT_BINARY, 0o755);
  } catch (err) {
    console.warn(`[Godot] Warning: Could not chmod binary: ${err.message}`);
  }

  godotProcess = spawn(GODOT_BINARY, ['--headless'], {
    cwd: __dirname,
    stdio: 'inherit', // Pipes Godot stdout/stderr directly into Render logs
    env: {
      ...process.env,
      PORT: String(GODOT_PORT),
    },
  });

  godotProcess.on('error', (err) => {
    console.error(`[Godot] Failed to start process:`, err);
  });

  godotProcess.on('exit', (code, signal) => {
    console.error(`[Godot] Process exited (code: ${code}, signal: ${signal}). Restarting in 3s...`);
    setTimeout(startGodotServer, 3000);
  });
}

// 1. HTTP Server for Godot Web Export & Health Checks
const server = http.createServer((req, res) => {
  // Required headers for Godot 4 WebAssembly SharedArrayBuffer / threads
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

  if (req.url === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('OK');
    return;
  }

  const cleanUrl = req.url.split('?')[0];
  let filePath = path.join(WEB_DIR, cleanUrl === '/' ? 'index.html' : cleanUrl);

  // Prevent directory traversal
  if (!filePath.startsWith(WEB_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    res.writeHead(200, { 'Content-Type': contentType });
    fs.createReadStream(filePath).pipe(res);
  });
});

// 2. WebSocket Proxy (Public Port -> 127.0.0.1:7070)
const wss = new WebSocket.Server({ server });

wss.on('connection', (clientWs, req) => {
  const protocols = req.headers['sec-websocket-protocol']
    ? req.headers['sec-websocket-protocol'].split(',').map((p) => p.trim())
    : [];

  const backendWs = new WebSocket(`ws://${GODOT_HOST}:${GODOT_PORT}`, protocols);
  const messageQueue = [];
  let backendReady = false;

  backendWs.on('open', () => {
    backendReady = true;
    while (messageQueue.length > 0) {
      const { data, isBinary } = messageQueue.shift();
      backendWs.send(data, { binary: isBinary });
    }
  });

  clientWs.on('message', (data, isBinary) => {
    if (backendReady && backendWs.readyState === WebSocket.OPEN) {
      backendWs.send(data, { binary: isBinary });
    } else if (backendWs.readyState === WebSocket.CONNECTING) {
      messageQueue.push({ data, isBinary });
    }
  });

  backendWs.on('message', (data, isBinary) => {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(data, { binary: isBinary });
    }
  });

  backendWs.on('error', (err) => {
    console.error(`[WS Proxy] Backend error (${GODOT_HOST}:${GODOT_PORT}): ${err.message}`);
    if (clientWs.readyState === WebSocket.OPEN || clientWs.readyState === WebSocket.CONNECTING) {
      clientWs.close(1011, 'Game server unavailable');
    }
  });

  backendWs.on('close', (code, reason) => {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.close(code || 1000, reason);
    }
  });

  clientWs.on('close', (code, reason) => {
    if (backendWs.readyState === WebSocket.OPEN || backendWs.readyState === WebSocket.CONNECTING) {
      backendWs.close(code || 1000, reason);
    }
  });

  clientWs.on('error', (err) => {
    console.error(`[WS Proxy] Client error: ${err.message}`);
    backendWs.terminate();
  });
});

// Graceful shutdown for Render redeploys
process.on('SIGTERM', () => {
  console.log('[System] SIGTERM received, shutting down...');
  if (godotProcess) godotProcess.kill('SIGTERM');
  server.close(() => process.exit(0));
});

// Boot sequence
startGodotServer();

server.listen(PUBLIC_PORT, '0.0.0.0', () => {
  console.log(`Server listening on port ${PUBLIC_PORT} (proxying WS -> ${GODOT_HOST}:${GODOT_PORT})`);
});
