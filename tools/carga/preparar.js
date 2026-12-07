/**
 * tools/carga/preparar.js — crea las cuentas de prueba y deja usuarios.csv
 *   node preparar.js [cuentas=200] [--historia=30] [--limpiar]
 *
 * Dos empresas (CARGA-A y CARGA-B) para comprobar que nadie ve lo de la otra.
 * Cuenta 0: admin. Una de cada 10: supervisor de su empresa. El resto: trabajador.
 * Correos carga.0001@carga.test…, contraseña CARGA_PASSWORD (Carga2026!).
 * --historia=N siembra N días de evaluaciones pasadas por trabajador, para que el panel del
 * supervisor y "Mi seguimiento" consulten una base con datos reales, no vacía.
 * --limpiar borra antes todas las cuentas @carga.test (y en cascada sus evaluaciones).
 * Borra el registro de la corrida anterior (resultados/registros.jsonl).
 */
const fs = require('fs');
const C = require('./comun');

const args = process.argv.slice(2);
const N = Math.max(2, parseInt(args.find((a) => /^\d+$/.test(a)), 10) || 200);
const HISTORIA = parseInt((args.find((a) => a.startsWith('--historia=')) || '--historia=30').split('=')[1], 10);
const LIMPIAR = args.includes('--limpiar');

async function enLotes(items, tam, fn) {
  const r = [];
  for (let i = 0; i < items.length; i += tam) r.push(...(await Promise.all(items.slice(i, i + tam).map(fn))));
  return r;
}

async function limpiar() {
  let borradas = 0;
  for (;;) {
    const r = await C.servicio('/auth/v1/admin/users?per_page=1000&page=1');
    const lista = (r.datos.users || []).filter((u) => (u.email || '').endsWith('@' + C.DOMINIO));
    if (!lista.length) break;
    await enLotes(lista, 20, (u) => C.servicio('/auth/v1/admin/users/' + u.id, { metodo: 'DELETE' }));
    borradas += lista.length;
  }
  await C.servicio('/rest/v1/empresas?codigo=in.(CARGA-A,CARGA-B)', { metodo: 'DELETE' });
  console.log('Limpieza: ' + borradas + ' cuentas de prueba borradas.');
}

async function empresas() {
  const datos = [{ nombre: 'Carga Contratista A', codigo: 'CARGA-A' }, { nombre: 'Carga Contratista B', codigo: 'CARGA-B' }];
  const r = await C.servicio('/rest/v1/empresas?on_conflict=codigo', { metodo: 'POST', cuerpo: datos, prefer: 'resolution=merge-duplicates,return=representation' });
  if (!r.ok) throw new Error('empresas: ' + JSON.stringify(r.datos));
  return Object.fromEntries(r.datos.map((e) => [e.codigo, e.id]));
}

async function crearCuenta(n) {
  const codigo = n === 0 ? '' : n % 2 ? 'CARGA-A' : 'CARGA-B';
  const nombre = n === 0 ? 'Admin Carga' : 'Carga ' + String(n).padStart(4, '0') + ', Trabajador';
  const email = C.correo(n);
  const r = await C.servicio('/auth/v1/admin/users', {
    metodo: 'POST',
    cuerpo: { email, password: C.PASSWORD, email_confirm: true, user_metadata: { nombre, dni: n === 0 ? '' : C.dniDe(n), codigo_empresa: codigo, cargo: 'Operador', area: 'Carga' } },
  });
  if (r.ok) return { n, email, uid: r.datos.id, nueva: true };
  if (r.status === 422 || /already|exists/i.test(JSON.stringify(r.datos))) return { n, email, nueva: false };
  throw new Error('crear ' + email + ': HTTP ' + r.status + ' ' + JSON.stringify(r.datos).slice(0, 200));
}

(async () => {
  C.comprobarDestino();
  if (LIMPIAR) await limpiar();
  const emp = await empresas();
  // El primero que se registra en una base vacía queda como admin: la cuenta 0 va sola y primero.
  const cuentas = [await crearCuenta(0)];
  cuentas.push(...(await enLotes(Array.from({ length: N - 1 }, (_, i) => i + 1), 15, crearCuenta)));

  // Perfiles (los crea el trigger crear_perfil): uid, empresa y rol reales.
  const perf = await C.servicio('/rest/v1/perfiles?select=id,email,rol,empresa_id,nombre,dni&email=like.*%40' + C.DOMINIO + '&limit=100000');
  const porEmail = new Map(perf.datos.map((p) => [p.email, p]));
  const supervisores = cuentas.filter((c) => c.n && c.n % 10 === 0).map((c) => porEmail.get(c.email).id);
  if (supervisores.length) await C.servicio('/rest/v1/perfiles?id=in.(' + supervisores.join(',') + ')', { metodo: 'PATCH', cuerpo: { rol: 'supervisor', bienvenida_vista: false } });
  const admin = porEmail.get(C.correo(0));
  if (admin.rol !== 'admin') console.warn('⚠ La cuenta 0 no quedó como admin (la base ya tenía un admin): verificar.js usa la clave de servicio igual.');

  const filas = ['n,email,password,rol,uid,empresa,empresa_id,dni,nombre,token'];
  const usuarios = [];
  for (const c of cuentas) {
    const p = porEmail.get(c.email);
    const rol = c.n === 0 ? 'admin' : c.n % 10 === 0 ? 'supervisor' : 'usuario';
    const empresa = c.n === 0 ? '' : c.n % 2 ? 'CARGA-A' : 'CARGA-B';
    if (c.n && p.empresa_id !== emp[empresa]) throw new Error(c.email + ': el trigger no le asignó la empresa ' + empresa);
    const u = { n: c.n, email: c.email, password: C.PASSWORD, rol, uid: p.id, empresa, empresa_id: p.empresa_id || '', dni: p.dni || '', nombre: p.nombre, token: C.tokenDe(p.id, c.email) };
    usuarios.push(u);
    if (c.n) filas.push(Object.values(u).map((v) => String(v).replace(/,/g, ' ')).join(','));
  }
  fs.writeFileSync(C.ARCH_USUARIOS, filas.join('\n') + '\n');
  fs.rmSync(C.ARCH_REGISTROS, { force: true });

  // Historia: una evaluación por día y trabajador (las de carga no se mezclan: id con prefijo h-).
  let sembradas = 0;
  if (HISTORIA > 0) {
    await C.servicio('/rest/v1/evaluaciones?id=like.h-*', { metodo: 'DELETE' });
    const lote = [];
    const ahora = Date.now();
    for (const u of usuarios.filter((x) => x.rol === 'usuario')) {
      for (let d = 1; d <= HISTORIA; d++) {
        const e = C.evaluacionDe(Object.assign({}, u, { empresa: u.empresa }), ahora - d * 86_400_000 - Math.random() * 3_600_000);
        e.id = 'h-' + e.id;
        lote.push(C.filaDe(e));
      }
    }
    for (let i = 0; i < lote.length; i += 500) {
      const r = await C.servicio('/rest/v1/evaluaciones', { metodo: 'POST', cuerpo: lote.slice(i, i + 500), prefer: 'return=minimal' });
      if (!r.ok) throw new Error('historia: HTTP ' + r.status + ' ' + JSON.stringify(r.datos).slice(0, 200));
      sembradas += Math.min(500, lote.length - i);
    }
  }
  const nuevas = cuentas.filter((c) => c.nueva).length;
  console.log(`✅ ${N} cuentas listas (${nuevas} nuevas, ${N - nuevas} ya existían): ${usuarios.filter((u) => u.rol === 'usuario').length} trabajadores, ${supervisores.length} supervisores, 1 admin.`);
  if (HISTORIA) console.log(`✅ Historia: ${sembradas} evaluaciones de los últimos ${HISTORIA} días.`);
  console.log('   ' + C.ARCH_USUARIOS);
})().catch((e) => { console.error('❌ ' + e.message); process.exit(1); });
