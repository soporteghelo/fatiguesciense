/**
 * tools/carga/navegador.js — personas reales en navegadores reales, a la vez
 *   node navegador.js [personas=20] [--cpu=1] [--historial=0] [--ver] [--nombre=navegador]
 *
 * Cada persona abre la app (tools/carga/app, servida por servir.js) en su propio Chromium aislado,
 * inicia sesión y hace la evaluación completa: datos → sin cámara → 5 preguntas → práctica →
 * PVT completo → resultado. La subida va al Supabase local de verdad.
 *
 * Qué mide (lo que un trabajador notaría como "la app se pega"):
 *   - tiempo de cada cambio de pantalla después de tocar (p50/p95/máx)
 *   - tareas largas del hilo principal (>50 ms) y cuadros perdidos (saltos de requestAnimationFrame)
 *   - PRECISIÓN DEL PVT: un "dedo robot" dentro de la página toca exactamente N ms después de que
 *     aparece el contador; la diferencia entre lo que registra la app y N es el retraso que mete
 *     la app/celular. En una prueba de reacción, ese error sí importa.
 *   - errores de JavaScript y de red; capturas en resultados/capturas/ si una persona falla
 * --cpu=4 frena la CPU 4× (celular de gama baja). --historial=300 llena el celular con 300
 * evaluaciones previas de muchos DNIs (celular compartido de una cuadrilla).
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const C = require('./comun');

const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=')[1] : d; };
const N = parseInt(args.find((a) => /^\d+$/.test(a)), 10) || 20;
const CPU = parseFloat(opt('cpu', '1'));
const HISTORIAL = parseInt(opt('historial', '0'), 10);
const NOMBRE = opt('nombre', 'navegador');
const VER = args.includes('--ver');
const DIR_CAP = path.join(C.DIR, 'resultados', 'capturas');

// Se inyecta en la página antes que la app: medidores + dedo robot del PVT.
function sondas() {
  const m = (window.__m = { largas: [], cuadros: [], pvt: [], errores: [] });
  try {
    new PerformanceObserver((l) => l.getEntries().forEach((e) => m.largas.push(Math.round(e.duration)))).observe({ type: 'longtask', buffered: true });
  } catch {}
  let ult = 0;
  const cuadro = (t) => { if (ult && document.querySelector('.pvt')) m.cuadros.push(t - ult); ult = t; requestAnimationFrame(cuadro); };
  requestAnimationFrame(cuadro);
  // Dedo robot: cuando el recuadro del PVT se pone amarillo (estímulo), toca a los RT ms.
  const robot = new MutationObserver((muts) => {
    for (const x of muts) {
      const el = x.target;
      if (!(el instanceof HTMLElement) || !el.className.includes('border-amber-500') || !el.closest('.pvt')) continue;
      if (el.__marcado) continue;
      el.__marcado = true;
      const rt = (window.__rtBase || 260) + Math.round(Math.random() * 60 - 30);
      const t0 = performance.now();
      setTimeout(() => {
        const area = document.querySelector('.pvt');
        if (!area) return;
        const t1 = performance.now();
        area.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' }));
        m.pvt.push({ pedido: rt, real: t1 - t0 });
        setTimeout(() => { el.__marcado = false; }, 50);
      }, rt);
    }
  });
  const vigilar = () => robot.observe(document.documentElement, { attributes: true, attributeFilter: ['class'], subtree: true });
  if (document.documentElement) vigilar();
  else document.addEventListener('DOMContentLoaded', vigilar);
}

function historialFalso(n) {
  const evs = [];
  for (let i = 0; i < n; i++) {
    const k = 1 + (i % 25);
    const e = C.evaluacionDe({ nombre: 'Compañero ' + k, dni: String(70000000 + k), empresa: 'CARGA-A', uid: '' }, Date.now() - (i + 1) * 3_600_000 * 4);
    e.enNube = true;
    delete e.usuarioId;
    evs.push(e);
  }
  return evs;
}

async function persona(navegador, u, i, informe) {
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'es-PE' });
  const page = await ctx.newPage();
  const r = { email: u.email, pasos: {}, errores: [], ok: false };
  page.on('pageerror', (e) => r.errores.push('JS: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|ERR_FILE_NOT_FOUND/.test(m.text())) r.errores.push('consola: ' + m.text().slice(0, 160)); });
  page.on('dialog', (d) => { r.errores.push('diálogo: ' + d.message()); d.dismiss().catch(() => {}); });
  page.on('response', async (res) => {
    const q = res.request();
    if (q.method() !== 'POST' || !res.url().includes('/rest/v1/evaluaciones')) return;
    let filas = [];
    try { filas = q.postDataJSON() || []; } catch {}
    for (const f of [].concat(filas)) {
      C.apuntar({ tipo: 'subida', origen: NOMBRE, estado: res.status() < 300 ? 'ok' : 'rechazada', id: f.id, uid: u.uid, empresa_id: u.empresa_id, status: res.status() });
      r.subida = res.status();
    }
  });
  await page.addInitScript(sondas);
  if (HISTORIAL) {
    await page.addInitScript(([clave, h]) => { if (!localStorage.getItem('__sembrado')) { localStorage.setItem(clave, h); localStorage.setItem('__sembrado', '1'); } }, ['tf_historial', JSON.stringify(historialFalso(HISTORIAL))]);
  }
  if (CPU > 1) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  }

  // Mide desde la acción hasta que aparece lo esperado.
  const paso = async (nombre, accion, espera, timeout = 30_000) => {
    const t0 = Date.now();
    await accion();
    await espera.waitFor({ state: 'visible', timeout });
    r.pasos[nombre] = Date.now() - t0;
  };
  const boton = (txt) => page.getByRole('button', { name: txt, exact: true });

  try {
    await paso('abrir_app', () => page.goto(C.APP, { waitUntil: 'domcontentloaded' }), page.locator('input[type=email]'), 60_000);
    await page.fill('input[type=email]', u.email);
    await page.fill('input[type=password]', u.password);
    const inicio = boton('Iniciar evaluación');
    await paso('iniciar_sesion', () => page.press('input[type=password]', 'Enter'), inicio.or(boton('Saltar')));
    if (await boton('Saltar').isVisible()) await paso('bienvenida', () => boton('Saltar').click(), inicio);
    await paso('a_datos', () => inicio.click(), page.getByText('¿Vas a conducir u operar equipos en este turno?'));
    await boton('Sí').click();
    await paso('a_camara', () => boton('Continuar').click(), boton('Continuar sin cámara'));
    await paso('a_cuestionario', () => boton('Continuar sin cámara').click(), page.getByText('Tu último sueño principal'));
    const horas = page.locator('input[type=time]');
    await horas.nth(0).fill('22:00');
    await horas.nth(1).fill('05:30');
    const titulo = (t) => page.getByText(t, { exact: true });
    await paso('p2', () => boton('Siguiente').click(), titulo('Calidad de tu sueño'));
    await paso('p3', () => boton('Buena').or(boton('buena')).click(), titulo('¿Cómo te sientes ahora?'));
    await paso('p4', () => page.getByRole('button', { name: /^3/ }).click(), titulo('Medicamentos'));
    await paso('p5', () => boton('No').click(), titulo('Tu condición'));
    await paso('a_pvt', () => boton('Sí').click(), page.getByText('Prueba de reacción').first());
    const base = page.getByRole('button', { name: /^Hacer prueba base/ });
    if (await base.isVisible()) {
      await paso('prueba_base', () => base.click(), boton('Comenzar prueba'), 90_000);
    }
    const t0 = Date.now();
    await boton('Comenzar prueba').click();
    await page.locator('.pvt').waitFor({ state: 'visible' });
    await page.locator('.pvt').waitFor({ state: 'detached', timeout: 240_000 });
    const t1 = Date.now();
    r.duracion_pvt_s = Math.round((t1 - t0) / 1000);
    const final = page.getByRole('button', { name: /Avisar a mi supervisor|Enviar al supervisor|Nueva evaluación/ }).first();
    await final.waitFor({ state: 'visible', timeout: 30_000 });
    r.pasos.a_resultado = Date.now() - t1;
    // Espera a que la evaluación suba a la nube (la app sincroniza sola al terminar).
    for (let k = 0; k < 40 && r.subida === undefined; k++) await page.waitForTimeout(250);
    // "Mi seguimiento" con el historial cargado.
    await page.getByRole('button', { name: 'Inicio' }).click().catch(() => {});
    if (await boton('Mi seguimiento').isVisible().catch(() => false)) {
      await paso('mi_seguimiento', () => boton('Mi seguimiento').click(), page.getByRole('img', { name: 'Tendencia' }).or(page.getByText(/Aún no hay|Sin evaluaciones/)).first(), 30_000).catch((e) => r.errores.push('seguimiento: ' + e.message.split('\n')[0]));
    }
    r.ok = true;
  } catch (e) {
    r.errores.push('FLUJO: ' + e.message.split('\n')[0]);
    fs.mkdirSync(DIR_CAP, { recursive: true });
    await page.screenshot({ path: path.join(DIR_CAP, NOMBRE + '-' + String(i).padStart(2, '0') + '.png') }).catch(() => {});
  }
  const m = await page.evaluate(() => window.__m).catch(() => null);
  if (m) {
    r.largas = m.largas;
    r.cuadros = m.cuadros;
    r.pvt = m.pvt;
  }
  // Lo que la app registró como RT, para compararlo con lo que pidió el dedo robot.
  // La app guarda el RT ya descontada su latencia táctil (latenciaMs): se suma para comparar.
  const ult = await page.evaluate((dni) => {
    const h = JSON.parse(localStorage.getItem('tf_historial') || '[]').filter((e) => e.trabajador && e.trabajador.dni === dni);
    return h[0] ? { rts: h[0].pvt ? h[0].pvt.rts.map((x) => x + (h[0].pvt.latenciaMs || 0)) : null, nivel: h[0].nivel } : null;
  }, u.dni).catch(() => null);
  r.rtsApp = ult && ult.rts;
  r.nivel = ult ? ['Verde', 'Ámbar', 'Rojo'][ult.nivel] : undefined;
  await ctx.close();
  informe.push(r);
  process.stdout.write(r.ok ? '.' : 'x');
}

(async () => {
  C.comprobarDestino();
  try { await fetch(C.APP); } catch { console.error('La app no responde en ' + C.APP + ': ejecuta `node servir.js` en otra terminal.'); process.exit(1); }
  const usuarios = C.leerUsuarios().filter((u) => u.rol === 'usuario');
  const desde = parseInt(opt('desde', '0'), 10);
  const elegidos = Array.from({ length: N }, (_, i) => usuarios[(desde + i) % usuarios.length]);
  const navegador = await chromium.launch({ headless: !VER });
  console.log(`${N} personas a la vez · CPU ${CPU}× · historial previo ${HISTORIAL} · ${C.APP}`);
  const informe = [];
  const t0 = Date.now();
  // Llegan en 20 s (no todas en el mismo milisegundo), como al inicio de un turno.
  await Promise.all(elegidos.map((u, i) => new Promise((ok) => setTimeout(() => persona(navegador, u, i, informe).then(ok, ok), (i * 20_000) / N))));
  await navegador.close();
  console.log('\n');

  const todos = (k) => informe.flatMap((r) => (r.pasos[k] !== undefined ? [r.pasos[k]] : []));
  const pasos = [...new Set(informe.flatMap((r) => Object.keys(r.pasos)))];
  const fila = (n, xs) => console.log('  ' + n.padEnd(16) + `p50 ${String(C.percentil(xs, 0.5)).padStart(5)} ms · p95 ${String(C.percentil(xs, 0.95)).padStart(5)} ms · máx ${String(Math.max(...xs)).padStart(5)} ms`);
  console.log('Cambio de pantalla después de tocar:');
  for (const p of pasos) fila(p, todos(p));
  const largas = informe.flatMap((r) => r.largas || []);
  const cuadros = informe.flatMap((r) => r.cuadros || []);
  const exceso = informe.flatMap((r) => (r.pvt || []).map((x) => x.real - x.pedido));
  // RT de la app vs RT pedido, emparejando en orden (la práctica va antes: se toman los últimos).
  const difApp = informe.flatMap((r) => {
    if (!r.rtsApp || !r.pvt) return [];
    const ped = r.pvt.slice(-r.rtsApp.length);
    return r.rtsApp.map((rt, k) => (ped[k] ? rt - ped[k].pedido : null)).filter((x) => x !== null);
  });
  console.log('\nFluidez:');
  console.log(`  tareas largas (>50 ms): ${largas.length} en total · p95 ${C.percentil(largas, 0.95) || 0} ms · máx ${largas.length ? Math.max(...largas) : 0} ms`);
  if (cuadros.length) console.log(`  cuadros durante el PVT: p50 ${C.percentil(cuadros, 0.5).toFixed(1)} ms · p99 ${C.percentil(cuadros, 0.99).toFixed(1)} ms · máx ${Math.max(...cuadros).toFixed(0)} ms · saltos >50 ms: ${cuadros.filter((x) => x > 50).length} de ${cuadros.length}`);
  if (exceso.length) console.log(`  retraso del toque robot: p50 ${C.percentil(exceso, 0.5).toFixed(1)} ms · p95 ${C.percentil(exceso, 0.95).toFixed(1)} ms · máx ${Math.max(...exceso).toFixed(0)} ms (${exceso.length} estímulos)`);
  if (difApp.length) console.log(`  RT registrado por la app − RT real: p50 ${C.percentil(difApp, 0.5).toFixed(1)} ms · p95 ${C.percentil(difApp, 0.95).toFixed(1)} ms · máx ${Math.max(...difApp).toFixed(0)} ms`);
  const dur = informe.filter((r) => r.duracion_pvt_s).map((r) => r.duracion_pvt_s);
  if (dur.length) console.log(`  duración del PVT: ${Math.min(...dur)}–${Math.max(...dur)} s`);
  const ok = informe.filter((r) => r.ok).length;
  const subidas = informe.filter((r) => r.subida && r.subida < 300).length;
  console.log(`\nResultado: ${ok}/${N} completaron la evaluación · ${subidas}/${N} subieron a la nube · ${Math.round((Date.now() - t0) / 1000)} s en total`);
  const niveles = informe.reduce((a, r) => ((a[r.nivel || '?'] = (a[r.nivel || '?'] || 0) + 1), a), {});
  console.log('  Resultados mostrados: ' + JSON.stringify(niveles));
  const errores = informe.flatMap((r) => r.errores.map((e) => r.email + ' · ' + e));
  console.log(errores.length ? '  ❌ Errores:\n    ' + [...new Set(errores)].slice(0, 12).join('\n    ') : '  ✅ Sin errores de JavaScript ni diálogos inesperados');
  fs.mkdirSync(path.join(C.DIR, 'resultados'), { recursive: true });
  fs.writeFileSync(path.join(C.DIR, 'resultados', NOMBRE + '.json'), JSON.stringify(informe, null, 1));
  process.exitCode = ok === N ? 0 : 1;
})().catch((e) => { console.error('❌ ' + e.message); process.exitCode = 1; });
