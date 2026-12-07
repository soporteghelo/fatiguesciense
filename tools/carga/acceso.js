/**
 * tools/carga/acceso.js — muchos inicios de sesión a la vez desde UNA misma red
 *   node acceso.js [personas=60] [segundos=60]
 *
 * En una mina los celulares suelen salir a internet por la misma antena/NAT: para Supabase
 * son la misma IP. Auth limita los inicios de sesión por IP (sign_in_sign_ups, por defecto
 * 30 cada 5 minutos). Esta prueba hace N inicios de sesión reales repartidos en S segundos
 * y cuenta cuántos rechaza el servidor (429), y cuánto tarda cada uno.
 * Al final renueva la sesión (refresh_token) de los que entraron, como hace la app sola.
 */
const C = require('./comun');

const [N = 60, S = 60] = process.argv.slice(2).map((x) => parseInt(x, 10));

(async () => {
  C.comprobarDestino();
  const usuarios = C.leerUsuarios().slice(0, N);
  const res = [];
  await Promise.all(usuarios.map((u, i) => new Promise((ok) => setTimeout(async () => {
    const r = await C.api('/auth/v1/token?grant_type=password', { metodo: 'POST', cuerpo: { email: u.email, password: u.password } });
    res.push({ email: u.email, status: r.status, ms: r.ms, refresh: r.datos && r.datos.refresh_token, msg: r.ok ? '' : JSON.stringify(r.datos).slice(0, 120) });
    ok();
  }, (i * S * 1000) / usuarios.length))));

  const entraron = res.filter((r) => r.status === 200);
  const limitados = res.filter((r) => r.status === 429);
  const otros = res.filter((r) => r.status !== 200 && r.status !== 429);
  const ms = entraron.map((r) => r.ms);
  console.log(`\nInicio de sesión: ${N} personas en ${S} s desde la misma IP`);
  console.log(`  ✅ entraron: ${entraron.length}   ⛔ rechazados por límite (429): ${limitados.length}   otros errores: ${otros.length}`);
  if (ms.length) console.log(`  tiempo p50 ${C.percentil(ms, 0.5)} ms · p95 ${C.percentil(ms, 0.95)} ms · máx ${Math.max(...ms)} ms`);
  if (limitados.length) console.log('  Mensaje del servidor: ' + limitados[0].msg);
  if (otros.length) console.log('  Otros: ' + JSON.stringify(otros.slice(0, 3)));

  // Renovación de sesión de los que entraron (la app lo hace sola cada hora).
  const ren = await Promise.all(entraron.map((r) => C.api('/auth/v1/token?grant_type=refresh_token', { metodo: 'POST', cuerpo: { refresh_token: r.refresh } })));
  const renOk = ren.filter((r) => r.ok).length;
  console.log(`  Renovación de sesión: ${renOk}/${ren.length} correctas` + (ren.length - renOk ? ` (${ren.filter((r) => r.status === 429).length} por límite)` : ''));
  for (const r of res) C.apuntar({ tipo: 'acceso', status: r.status, ms: r.ms, email: r.email });
})().catch((e) => { console.error('❌ ' + e.message); process.exit(1); });
