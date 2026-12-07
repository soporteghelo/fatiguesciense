/**
 * tools/carga/comun.js — piezas compartidas de las pruebas de carga
 * =========================================================================
 * Adaptado de MOTOR/tools/carga. Allí el servidor es Apps Script y el
 * emulador es Code.gs sobre un Sheets en memoria; aquí el servidor es
 * Supabase y el "emulador" es un Supabase LOCAL (Docker) con las mismas
 * migraciones del proyecto: Postgres, RLS, triggers, PostgREST y Auth reales.
 *
 * Destino: CARGA_URL (por defecto el Supabase local, http://127.0.0.1:54321).
 * Contra un Supabase en la nube hay que pedirlo a propósito: CARGA_REAL=1.
 * Estas pruebas CREAN cuentas y evaluaciones: nunca contra la base de un cliente.
 * =========================================================================
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DIR = __dirname;
const RAIZ = path.join(DIR, '..', '..');
const ARCH_LOCAL = path.join(DIR, 'local.json');          // claves del Supabase local (las escribe local.js)
const local = fs.existsSync(ARCH_LOCAL) ? JSON.parse(fs.readFileSync(ARCH_LOCAL, 'utf8')) : {};

const URL = String(process.env.CARGA_URL || local.url || 'http://127.0.0.1:54321').replace(/\/$/, '');
const ANON = process.env.CARGA_ANON_KEY || local.anon || '';
const SERVICIO = process.env.CARGA_SERVICE_KEY || local.servicio || '';
const JWT_SECRETO = process.env.CARGA_JWT_SECRET || local.jwt || '';
const APP = process.env.CARGA_APP || 'http://127.0.0.1:4602';

function comprobarDestino() {
  const real = !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(URL);
  if (real && process.env.CARGA_REAL !== '1') {
    console.error('✋ CARGA_URL apunta a un Supabase en la nube (' + URL + ').\n' +
      '   Estas pruebas crean cuentas y evaluaciones. Usa un proyecto de PRUEBAS y\n' +
      '   repite con CARGA_REAL=1 si de verdad es lo que quieres.');
    process.exit(2);
  }
  if (!ANON || !SERVICIO) {
    console.error('Faltan las claves de Supabase: ejecuta antes `npm run local` (o define CARGA_ANON_KEY y CARGA_SERVICE_KEY).');
    process.exit(2);
  }
  return URL;
}

const ARCH_USUARIOS = path.join(DIR, 'usuarios.csv');
const ARCH_REGISTROS = path.join(DIR, 'resultados', 'registros.jsonl');
const PASSWORD = process.env.CARGA_PASSWORD || 'Carga2026!';
const DOMINIO = 'carga.test';
const correo = (n) => (n === 0 ? 'carga.admin@' : 'carga.' + String(n).padStart(4, '0') + '@') + DOMINIO;
const dniDe = (n) => String(79000000 + n);

/** Una llamada a Supabase. clave: token de sesión (o la de servicio). */
async function api(ruta, { metodo = 'GET', token, cuerpo, prefer, clave = ANON } = {}) {
  const t0 = Date.now();
  const res = await fetch(URL + ruta, {
    method: metodo,
    headers: Object.assign(
      { apikey: clave, Authorization: 'Bearer ' + (token || clave) },
      cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {},
      prefer ? { Prefer: prefer } : {},
    ),
    body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
  });
  const txt = await res.text();
  let datos = null;
  try { datos = txt ? JSON.parse(txt) : null; } catch { datos = txt; }
  return { status: res.status, ok: res.ok, datos, ms: Date.now() - t0, headers: res.headers };
}

const servicio = (ruta, op = {}) => api(ruta, Object.assign({ clave: SERVICIO, token: SERVICIO }, op));

/** Inicio de sesión real (Auth), igual que supabase.auth.signInWithPassword. */
async function login(email, pass = PASSWORD) {
  const r = await api('/auth/v1/token?grant_type=password', { metodo: 'POST', cuerpo: { email, password: pass } });
  if (!r.ok) throw new Error('Login ' + email + ': HTTP ' + r.status + ' ' + JSON.stringify(r.datos).slice(0, 160));
  return r.datos;
}

/**
 * Sesión ya guardada en el celular: un token firmado como lo firma Auth. Es el caso normal
 * (cada celular inicia sesión una vez y luego renueva solo), y permite medir la base de datos
 * sin chocar con el límite de inicios de sesión por IP, que se mide aparte en acceso.js.
 */
function tokenDe(uid, email, horas = 3) {
  if (!JWT_SECRETO) throw new Error('Falta el secreto JWT del Supabase local (npm run local).');
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const ahora = Math.floor(Date.now() / 1000);
  const cabeza = b64({ alg: 'HS256', typ: 'JWT' });
  const datos = b64({ sub: uid, email, role: 'authenticated', aud: 'authenticated', iat: ahora, exp: ahora + horas * 3600, aal: 'aal1', session_id: crypto.randomUUID() });
  const firma = crypto.createHmac('sha256', JWT_SECRETO).update(cabeza + '.' + datos).digest('base64url');
  return cabeza + '.' + datos + '.' + firma;
}

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

/**
 * Una evaluación con la misma forma (y peso) que arma la app en evaluar.ts, y la fila que sube
 * nube.ts (subirEvaluaciones). nivel 0/1/2 al azar con la proporción típica de un turno.
 */
function evaluacionDe(cuenta, fecha = Date.now(), azar = Math.random) {
  const nivel = azar() < 0.8 ? 0 : azar() < 0.7 ? 1 : 2;
  const rts = Array.from({ length: 40 + Math.floor(azar() * 25) }, () => Math.round(220 + azar() * 120 + (nivel === 2 && azar() < 0.2 ? 300 : 0)));
  const mediana = [...rts].sort((a, b) => a - b)[rts.length >> 1];
  const velocidad = rts.reduce((a, b) => a + 1000 / b, 0) / rts.length;
  const kss = nivel === 2 ? 8 : nivel === 1 ? 6 : 3;
  const sueno24 = nivel === 2 ? 4.5 : 7 + azar();
  const inicio = fecha + 30 * 60_000;
  const ev = {
    id: uid(),
    fecha,
    trabajador: { nombre: cuenta.nombre, dni: cuenta.dni, empresa: cuenta.empresa, cargo: 'Operador', area: 'Carga' },
    turno: { inicio, fin: inicio + 12 * 3_600_000, tareaCritica: azar() < 0.6 },
    respuestas: { dormir: '22:00', despertar: '05:30', horasSuenoAnterior: 7, siestaMin: 0, calidad: 'buena', kss, alcohol: false, medicamento: false, enCondiciones: nivel < 2 },
    sueno: { sueno24, sueno48: sueno24 + 7, vigiliaFin: 13, ok24: sueno24 >= 5, ok48: true, okVigilia: true },
    modelo: { kssAhora: 3.1, kssFin: 6.2, kssMax: 6.4, horaMax: inicio + 9 * 3_600_000, curva: [] },
    pvt: {
      duracionS: 180, estimulos: rts.length, validos: rts.length, mediaRt: mediana + 8, medianaRt: mediana, sdRt: 35, velocidad, lentos10: velocidad * 0.7, rapidos10Rt: 210,
      lapsos: rts.filter((x) => x >= 355).length, falsos: 0, timeouts: 0, puntaje: 0.95, tasaFallas: 0.6, categoria: nivel === 2 ? 'baja' : nivel === 1 ? 'media' : 'alta',
      adaptativo: false, anticipado: false, latenciaMs: 70, lapsoMs: 355, rts,
    },
    rostro: null,
    lineaBase: null,
    familiarizacion: false,
    dimensiones: ['sueno', 'kss', 'pvt', 'rostro', 'modelo', 'declaraciones'].map((clave) => ({ clave, titulo: clave, nivel: clave === 'rostro' ? null : clave === 'pvt' ? nivel : 0, valor: '—', detalle: 'Evaluación generada por la prueba de carga.' })),
    nivel,
    recomendaciones: ['Mantén tus pausas e hidratación. Si durante el turno sientes sueño, detente y avisa.'],
    sincronizado: false,
    dispositivo: 'prueba de carga',
    usuarioId: cuenta.uid,
  };
  return ev;
}

/** La fila tal como la arma nube.ts → fila(). */
function filaDe(e) {
  return {
    id: e.id, usuario_id: e.usuarioId, fecha: new Date(e.fecha).toISOString(), nivel: e.nivel, tarea_critica: e.turno.tareaCritica,
    kss: e.respuestas.kss, sueno24: e.sueno.sueno24, sueno48: e.sueno.sueno48, pvt_mediana: e.pvt.medianaRt, pvt_velocidad: e.pvt.velocidad,
    pvt_vs_referencia: null, perclos: null, familiarizacion: false, datos: Object.assign({}, e, { enNube: true }),
  };
}

function leerUsuarios() {
  if (!fs.existsSync(ARCH_USUARIOS)) throw new Error('No hay ' + ARCH_USUARIOS + ': ejecuta antes `npm run preparar`.');
  const [cab, ...filas] = fs.readFileSync(ARCH_USUARIOS, 'utf8').trim().split(/\r?\n/);
  const k = cab.split(',');
  return filas.map((f) => Object.fromEntries(f.split(',').map((v, i) => [k[i], v])));
}

function apuntar(obj) {
  fs.mkdirSync(path.dirname(ARCH_REGISTROS), { recursive: true });
  fs.appendFileSync(ARCH_REGISTROS, JSON.stringify(Object.assign({ t: Date.now() }, obj)) + '\n');
}

function percentil(xs, q) {
  if (!xs.length) return NaN;
  const o = [...xs].sort((a, b) => a - b);
  return o[Math.min(o.length - 1, Math.floor((o.length - 1) * q))];
}

module.exports = {
  DIR, RAIZ, URL, ANON, SERVICIO, APP, comprobarDestino, api, servicio, login, tokenDe, evaluacionDe, filaDe,
  leerUsuarios, apuntar, percentil, correo, dniDe, ARCH_USUARIOS, ARCH_REGISTROS, ARCH_LOCAL, PASSWORD, DOMINIO,
};
