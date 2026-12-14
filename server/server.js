const express = require('express');
const compression = require('compression');
const http = require('http');
const httpProxy = require('http-proxy');
const { spawn } = require('child_process');
const path = require('path');

const app = express();
const server = http.createServer(app);
const proxy = httpProxy.createProxyServer({
  target: 'http://127.0.0.1:9000',
  ws: true
});

// 1. Spawn your exported Godot dedicated server on internal port 9000
const godotBinary = path.join(__dirname, 'server.x86_64');
const godotPack = path.join(__dirname, 'server.pck');

const godotBinary = path.join(__dirname, 'server.x86_64');

const godot = spawn(godotBinary, ['--headless'], {
  cwd: __dirname,
  stdio: 'inherit'
});

godot.on('exit', (code) => {
  console.error(`Godot server exited with code ${code}`);
  process.exit(code || 1);
});

// 2. Compress .wasm and .pck transfers to preserve free-tier 5 GB bandwidth
app.use(compression());

// 3. Cross-Origin headers for Godot 4 Web exports
app.use((req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  next();
});

// 4. Serve the Godot HTML5 web client from /public
app.use(express.static(path.join(__dirname, 'public'), {
  maxAge: '1d'
}));

// 5. Proxy WebSocket multiplayer traffic on /ws to Godot
server.on('upgrade', (req, socket, head) => {
  if (req.url.startsWith('/ws')) {
    proxy.ws(req, socket, head);
  } else {
    socket.destroy();
  }
});

proxy.on('error', (err) => {
  console.error('WebSocket proxy error:', err);
});

const PORT = process.env.PORT || 10000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`PokeSphere web client + server active on port ${PORT}`);
});
