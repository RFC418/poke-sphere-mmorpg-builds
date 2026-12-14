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

// 1. Spawn headless Godot server on internal port 9000
const godot = spawn('/app/linux_release.x86_64', ['--headless'], {
  stdio: 'inherit'
});

godot.on('exit', (code) => {
  console.error(`Godot server exited with code ${code}`);
  process.exit(code || 1);
});

// 2. Gzip/Brotli compress .wasm and .pck files to save free-tier bandwidth
app.use(compression());

// 3. Required headers for Godot 4 Web exports (enables SharedArrayBuffer if needed)
app.use((req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  next();
});

// 4. Serve the Godot HTML5 web client from /public with browser caching
app.use(express.static(path.join(__dirname, 'public'), {
  maxAge: '1d'
}));

// 5. Proxy WebSocket multiplayer traffic on /ws to the internal Godot server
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