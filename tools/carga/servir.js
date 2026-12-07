/**
 * tools/carga/servir.js — sirve la app compilada (tools/carga/app/) para los navegadores
 *   node servir.js [puerto=4602]       (antes: node local.js)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const PUERTO = parseInt(process.argv[2], 10) || 4602;
const APP = path.join(__dirname, 'app');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json', '.task': 'application/octet-stream' };

if (!fs.existsSync(path.join(APP, 'index.html'))) { console.error('Falta tools/carga/app/: ejecuta `node local.js`.'); process.exit(1); }

http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.resolve(APP, '.' + p);
  if (!f.startsWith(APP)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(PUERTO, '127.0.0.1', () => console.log('✅ app en http://127.0.0.1:' + PUERTO));
