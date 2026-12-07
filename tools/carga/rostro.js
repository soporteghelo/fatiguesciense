/**
 * tools/carga/rostro.js — ¿qué concluye la cámara con rostros reales de descanso y de fatiga?
 *   node rostro.js <carpeta-de-fotos> [escenario...]
 *
 * Con fotos de personas (de licencia libre, guardadas FUERA del repo) arma un video por escenario
 * y lo pone como cámara falsa de Chromium. Luego hace la evaluación completa con la cámara
 * encendida, igual que un trabajador, y lee lo que la app midió (PERCLOS, parpadeos, cierres
 * largos, microsueños, bostezos) y el semáforo final.
 *
 * Una foto no parpadea: para los escenarios de fatiga el video alterna poses (ojos abiertos ↔
 * cerrados, boca cerrada ↔ bostezo) con duraciones reales. Los primeros 12 s son siempre la pose
 * "normal" para la calibración personal (6 s), como pasa con una persona real.
 * Necesita ffmpeg. Los videos .y4m (pesados) quedan en <carpeta>/videos/.
 *
 * Fotos esperadas en la carpeta (ver README):
 *   foto1.jpg  serie de 3 fotos de la misma mujer: reposo → bostezo (Wellcome L0034940, CC BY 4.0)
 *   foto2.jpg  hombre con los ojos cerrados (Closed Eyes, Unsplash, CC0)
 *   foto3.jpg  mujer bostezando con los ojos cerrados (Yawning woman, CC BY 2.0)
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const C = require('./comun');

const [CARPETA, ...pedidos] = process.argv.slice(2);
if (!CARPETA || !fs.existsSync(CARPETA)) { console.error('Uso: node rostro.js <carpeta-de-fotos> [escenario...]'); process.exit(1); }
const VID = path.join(CARPETA, 'videos');
const ANCHO = 480, ALTO = 360, FPS = 15;

// Recortes (x, y, ancho, alto en píxeles de la foto original) centrados en el rostro.
const POSES = {
  reposo: ['foto1.jpg', 110, 250, 480, 360],   // mujer, ojos abiertos, boca entreabierta
  medio: ['foto1.jpg', 705, 260, 480, 360],    // misma mujer, empezando a bostezar
  bostezo: ['foto1.jpg', 1300, 270, 480, 360], // misma mujer, bostezo completo
  cerrados: ['foto2.jpg', 273, 250, 1200, 900], // hombre, ojos cerrados
  cansada: ['foto3.jpg', 350, 250, 1200, 900],  // mujer bostezando con ojos cerrados
};

const repetir = (patron, segundos) => {
  const r = [];
  let t = 0;
  while (t < segundos) for (const [p, s] of patron) { r.push([p, s]); t += s; }
  return r;
};

const ESCENARIOS = {
  descansada: {
    titulo: 'Persona descansada: ojos abiertos, mirando la pantalla (foto fija)',
    tramos: [['reposo', 75]],
    espera: 'Sin signos: PERCLOS 0, sin cierres ni bostezos',
  },
  bostezos: {
    titulo: 'Misma persona que bosteza varias veces (secuencia de la serie de 3 fotos)',
    tramos: [['reposo', 12], ...repetir([['reposo', 5], ['medio', 0.5], ['bostezo', 2.5], ['medio', 0.5]], 63)],
    espera: 'Bostezos ≥ 2 → aviso ámbar en el rostro',
  },
  somnolienta: {
    titulo: 'Ojos que se cierran 1,5 s cada 3,5 s (cabeceo de sueño; abierto = mujer, cerrado = hombre)',
    tramos: [['reposo', 12], ...repetir([['reposo', 2], ['cerrados', 1.5]], 63)],
    espera: 'PERCLOS alto y microsueños → rojo',
  },
  foto_cansada: {
    titulo: 'Foto fija de una persona bostezando con los ojos cerrados todo el tiempo',
    tramos: [['cansada', 75]],
    espera: 'Debería verse como fatiga o como "no concluyente", no como normal',
  },
  foto_ojos_cerrados: {
    titulo: 'Foto fija de una persona con los ojos cerrados todo el tiempo',
    tramos: [['cerrados', 75]],
    espera: 'Debería verse como fatiga o como "no concluyente", no como normal',
  },
};

function video(nombre, esc) {
  fs.mkdirSync(VID, { recursive: true });
  const fotos = {};
  for (const [pose, [arch, x, y, w, h]] of Object.entries(POSES)) {
    const f = path.join(VID, pose + '.png');
    if (!fs.existsSync(f)) {
      execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', path.join(CARPETA, arch), '-vf',
        `crop=${w}:${h}:${x}:${y},scale=${ANCHO}:${ALTO}:force_original_aspect_ratio=decrease,pad=${ANCHO}:${ALTO}:(ow-iw)/2:(oh-ih)/2,format=yuv420p`, f]);
    }
    fotos[pose] = f;
  }
  const lista = path.join(VID, nombre + '.txt');
  const lineas = esc.tramos.flatMap(([p, s]) => [`file '${fotos[p].replace(/\\/g, '/')}'`, `duration ${s}`]);
  lineas.push(`file '${fotos[esc.tramos[esc.tramos.length - 1][0]].replace(/\\/g, '/')}'`);
  fs.writeFileSync(lista, lineas.join('\n') + '\n');
  const salida = path.join(VID, nombre + '.y4m');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', lista, '-r', String(FPS), '-pix_fmt', 'yuv420p', salida]);
  return salida;
}

// Dedo robot del PVT (mismo que navegador.js) para llegar al resultado.
function robot() {
  const vigilar = () => new MutationObserver((muts) => {
    for (const x of muts) {
      const el = x.target;
      if (!(el instanceof HTMLElement) || !el.className.includes('border-amber-500') || !el.closest('.pvt') || el.__m) continue;
      el.__m = true;
      setTimeout(() => {
        document.querySelector('.pvt')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' }));
        setTimeout(() => { el.__m = false; }, 50);
      }, 240 + Math.random() * 60);
    }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'], subtree: true });
  if (document.documentElement) vigilar(); else document.addEventListener('DOMContentLoaded', vigilar);
}

async function evaluar(nombre, esc, u) {
  const archivo = video(nombre, esc);
  const nav = await chromium.launch({
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + archivo],
  });
  const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'es-PE', permissions: ['camera'] });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  await page.addInitScript(robot);
  const boton = (t) => page.getByRole('button', { name: t, exact: true });
  const titulo = (t) => page.getByText(t, { exact: true });
  try {
    await page.goto(C.APP);
    await page.fill('input[type=email]', u.email);
    await page.fill('input[type=password]', u.password);
    await page.press('input[type=password]', 'Enter');
    const inicio = boton('Iniciar evaluación');
    await inicio.or(boton('Saltar')).waitFor();
    if (await boton('Saltar').isVisible()) await boton('Saltar').click();
    await inicio.click();
    await boton('Sí').click();
    await boton('Continuar').click();
    await boton('Activar cámara').click();
    // Carga del modelo + calibración de 6 s: pasa sola al cuestionario.
    await titulo('Tu último sueño principal').waitFor({ timeout: 90_000 });
    const despacio = () => page.waitForTimeout(3000); // ritmo de una persona leyendo
    const horas = page.locator('input[type=time]');
    await horas.nth(0).fill('22:00');
    await horas.nth(1).fill('05:30');
    await despacio(); await boton('Siguiente').click();
    await titulo('Calidad de tu sueño').waitFor(); await despacio(); await boton('Buena').or(boton('buena')).click();
    await titulo('¿Cómo te sientes ahora?').waitFor(); await despacio(); await page.getByRole('button', { name: /^3/ }).click();
    await titulo('Medicamentos').waitFor(); await despacio(); await boton('No').click();
    await titulo('Tu condición').waitFor(); await despacio(); await boton('Sí').click();
    await page.getByText('Prueba de reacción').first().waitFor({ timeout: 60_000 });
    const base = page.getByRole('button', { name: /^Hacer prueba base/ });
    if (await base.isVisible()) { await base.click(); await boton('Comenzar prueba').waitFor({ timeout: 90_000 }); }
    await boton('Comenzar prueba').click();
    await page.locator('.pvt').waitFor();
    await page.locator('.pvt').waitFor({ state: 'detached', timeout: 240_000 });
    await page.getByRole('button', { name: /Avisar a mi supervisor|Enviar al supervisor/ }).first().waitFor({ timeout: 30_000 });
    fs.mkdirSync(path.join(C.DIR, 'resultados', 'capturas'), { recursive: true });
    await page.screenshot({ path: path.join(C.DIR, 'resultados', 'capturas', 'rostro-' + nombre + '.png'), fullPage: true });
  } catch (e) {
    errores.push('FLUJO: ' + e.message.split('\n')[0]);
    await page.screenshot({ path: path.join(C.DIR, 'resultados', 'capturas', 'rostro-' + nombre + '-error.png') }).catch(() => {});
  }
  const ev = await page.evaluate((dni) => JSON.parse(localStorage.getItem('tf_historial') || '[]').find((e) => e.trabajador && e.trabajador.dni === dni) || null, u.dni).catch(() => null);
  await nav.close();
  fs.rmSync(archivo, { force: true }); // el .y4m pesa cientos de MB
  return { ev, errores };
}

(async () => {
  C.comprobarDestino();
  const usuarios = C.leerUsuarios().filter((u) => u.rol === 'usuario');
  const nombres = pedidos.length ? pedidos : Object.keys(ESCENARIOS);
  const filas = [];
  for (const [k, nombre] of nombres.entries()) {
    const esc = ESCENARIOS[nombre];
    const u = usuarios[100 + k * 3 + Math.floor(Math.random() * 3)];
    process.stdout.write(`\n▶ ${nombre}: ${esc.titulo}\n  esperado: ${esc.espera}\n`);
    const { ev, errores } = await evaluar(nombre, esc, u);
    const r = ev && ev.rostro;
    const dim = ev && ev.dimensiones.find((d) => d.clave === 'rostro');
    if (r) {
      console.log(`  medido: PERCLOS ${(r.perclos * 100).toFixed(0)} % · parpadeos ${r.parpadeosMin.toFixed(1)}/min · cierres largos ${r.cierresLargos} · microsueños ${r.microsuenos} · bostezos ${r.bostezos} · cabeceos ${r.cabeceos} · ${r.segundosValidos.toFixed(0)} s válidos a ${r.fps.toFixed(0)} cuadros/s · calidad ${r.calidad}`);
      if (r.avisos.length) console.log('  avisos de calidad: ' + r.avisos.join(' | '));
    } else console.log('  medido: (sin datos de rostro)');
    if (dim) console.log(`  dimensión rostro: ${['VERDE', 'ÁMBAR', 'ROJO'][dim.nivel] || 'sin nivel'} · ${dim.valor} · ${dim.detalle}`);
    if (ev) console.log(`  semáforo final: ${['VERDE', 'ÁMBAR', 'ROJO'][ev.nivel]}`);
    if (errores.length) console.log('  ❌ ' + errores.join(' | '));
    filas.push({ nombre, rostro: r, dimension: dim, nivel: ev && ev.nivel, errores });
  }
  fs.writeFileSync(path.join(C.DIR, 'resultados', 'rostro.json'), JSON.stringify(filas, null, 1));
})().catch((e) => { console.error('❌ ' + e.message); process.exitCode = 1; });
