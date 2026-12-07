/**
 * tools/carga/local.js — deja listo el "emulador": el Supabase local y la app apuntando a él
 *   node local.js            (antes: Docker encendido y `npx supabase start` en la raíz)
 *
 * 1. Lee las claves del Supabase local (`supabase status`) y las guarda en local.json.
 * 2. Compila la app contra ese Supabase en tools/carga/app/ (no toca el dist/ de producción).
 */
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const C = require('./comun');

const ejecutar = (cmd, env) => execSync(cmd, { cwd: C.RAIZ, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: Object.assign({}, process.env, env) });

let estado;
try {
  const txt = ejecutar('npx --yes supabase@2 status -o json');
  estado = JSON.parse(txt.slice(txt.indexOf('{')));
} catch (e) {
  console.error('❌ El Supabase local no está corriendo. En la raíz: `npx supabase start` (Docker encendido).\n' + String(e.stderr || e.message).slice(0, 400));
  process.exit(1);
}
const local = { url: estado.API_URL, anon: estado.ANON_KEY, servicio: estado.SERVICE_ROLE_KEY, jwt: estado.JWT_SECRET, db: estado.DB_URL };
if (!local.url || !local.anon || !local.servicio || !local.jwt) {
  console.error('❌ `supabase status` no devolvió las claves esperadas:', Object.keys(estado).join(', '));
  process.exit(1);
}
fs.writeFileSync(C.ARCH_LOCAL, JSON.stringify(local, null, 2));
console.log('✅ Supabase local en ' + local.url + ' (claves en local.json)');

if (process.argv.includes('--sin-app')) process.exit(0);
const salida = path.join(C.DIR, 'app');
console.log('Compilando la app contra el Supabase local…');
ejecutar(`npx vite build --outDir "${salida}" --emptyOutDir`, { VITE_SUPABASE_URL: local.url, VITE_SUPABASE_ANON_KEY: local.anon });
console.log('✅ App en ' + salida + ' (la sirve servir.js)');
