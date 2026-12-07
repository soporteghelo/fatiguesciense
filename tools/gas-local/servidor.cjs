/**
 * tools/gas-local/servidor.cjs — el servidor Apps Script (apps-script-backend/Code.gs) en tu PC
 * =========================================================================
 * Corre Code.gs dentro del emulador de tools/gas_fake.cjs (hojas en memoria) y lo expone por HTTP
 * como si fuera la URL /exec de una implementación real. Sirve para desarrollar y probar sin
 * publicar nada en Google.
 *
 *   node tools/gas-local/servidor.cjs [--puerto=4610] [--latencia=0] [--app=carpeta --puerto-app=4611]
 *
 *   Desarrollo:  VITE_BACKEND=appsscript VITE_APPS_SCRIPT_URL=http://127.0.0.1:4610/exec npm run dev
 *
 * --latencia=ms agrega una demora a cada respuesta (Apps Script real tarda 0,3–2 s).
 * --app sirve además una compilación de la app (vite build --outDir carpeta) en --puerto-app.
 * Los datos viven en memoria: al cerrar el proceso se pierden.
 * =========================================================================
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { cargarCodeGs } = require('../gas_fake.cjs');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json',
  '.task': 'application/octet-stream' };

/** Levanta el servidor. Devuelve el entorno del emulador (props, estado.correos, …) y una función para cerrar. */
function iniciar(o = {}) {
  const env = cargarCodeGs(undefined, { urlWeb: 'http://127.0.0.1:' + (o.puerto || 4610) + '/exec' });
  const latencia = o.latencia || 0;
  const cabeceras = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json; charset=utf-8' };
  const api = http.createServer((req, res) => {
    if (req.method === 'OPTIONS') {
      // Apps Script real NO responde el preflight: si la app lo provocara, fallaría en producción.
      res.writeHead(405, cabeceras);
      return res.end(JSON.stringify({ ok: false, error: 'Preflight CORS: usa Content-Type text/plain.' }));
    }
    const partes = [];
    req.on('data', (c) => partes.push(c));
    req.on('end', () => {
      const tipo = String(req.headers['content-type'] || '');
      let salida;
      if (req.method === 'POST' && !/^text\/plain/.test(tipo)) salida = JSON.stringify({ ok: false, error: 'Content-Type debe ser text/plain (como lo exige Apps Script sin preflight).' });
      else if (req.method === 'POST') salida = env.sandbox.doPost({ postData: { contents: Buffer.concat(partes).toString('utf8') } }).getContent();
      else salida = env.sandbox.doGet({ parameter: {} }).getContent();
      setTimeout(() => { res.writeHead(200, cabeceras); res.end(salida); }, latencia);
    });
  });
  api.listen(o.puerto || 4610, '127.0.0.1');
  let app = null;
  if (o.app) {
    const dir = path.resolve(o.app);
    app = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const f = path.resolve(dir, '.' + p);
      if (!f.startsWith(dir)) { res.writeHead(403); return res.end(); }
      fs.readFile(f, (err, data) => {
        if (err) { res.writeHead(404); return res.end('404'); }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
        res.end(data);
      });
    });
    app.listen(o.puertoApp || 4611, '127.0.0.1');
  }
  return { env, cerrar: () => { api.close(); if (app) app.close(); } };
}

/** Llama al servidor como lo hace la app (para sembrar datos desde una prueba). */
async function llamar(url, accion, datos, token) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ accion, token, datos: datos || {} }) });
  const j = await r.json();
  if (!j.ok) throw new Error(accion + ': ' + j.error);
  return j.datos;
}

module.exports = { iniciar, llamar };

if (require.main === module) {
  const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=').slice(1).join('=') : d; };
  const o = { puerto: +arg('puerto', 4610), latencia: +arg('latencia', 0), app: arg('app', ''), puertoApp: +arg('puerto-app', 4611) };
  const { env } = iniciar(o);
  if (arg('url-app', '')) env.props.URL_APP = arg('url-app');
  console.log('✅ Apps Script local en http://127.0.0.1:' + o.puerto + '/exec' + (o.latencia ? ' (latencia ' + o.latencia + ' ms)' : ''));
  if (o.app) console.log('✅ app en http://127.0.0.1:' + o.puertoApp);
  // Los correos (recuperar contraseña) se muestran aquí en vez de enviarse.
  let vistos = 0;
  setInterval(() => { while (vistos < env.estado.correos.length) { const m = env.estado.correos[vistos++]; console.log('📧 ' + m.to + ' · ' + m.subject + '\n' + m.body); } }, 500);
}
