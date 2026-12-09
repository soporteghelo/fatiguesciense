/**
 * tools/gas-local/e2e.cjs — la app compilada para Apps Script, de punta a punta en Chromium
 *   node tools/gas-local/e2e.cjs <carpeta de la app compilada> --video=<rostro.y4m> [--pc] [--ver]
 *
 * --lento: solo una evaluación en que el robot responde tarde a propósito (0,9-1,2 s: todo son lapsos), para
 *   cruzar los lapsos con lo que ve la cámara. Con --ojos-cerrados (y un --video de alguien que cierra los ojos)
 *   exige ≥2 lapsos con ojos cerrados y rostro en rojo; con una persona descansada, 0 lapsos con ojos cerrados.
 * --pc: como en una computadora (ventana ancha, mouse sin pantalla táctil); el PVT se responde con la barra espaciadora.
 *
 * Compila antes con:
 *   VITE_BACKEND=appsscript VITE_APPS_SCRIPT_URL=http://127.0.0.1:4610/exec npx vite build --outDir <carpeta>
 *
 * Recorre: admin se registra (primer usuario) → empresa → supervisor → trabajador se registra con el
 * código y hace la evaluación completa (sin cámara) → la evaluación llega a la "hoja" → el supervisor
 * la ve en su panel → el admin ve administración y auditoría → "Olvidé mi contraseña" con el enlace
 * del correo → ingresa con la contraseña nueva. Usa Playwright de tools/carga.
 */
const path = require('path');
const { chromium } = require(path.join(__dirname, '..', 'carga', 'node_modules', 'playwright'));
const { iniciar, llamar } = require('./servidor.cjs');

const DIR = process.argv[2];
const VER = process.argv.includes('--ver');
const PC = process.argv.includes('--pc');
// --gpu: usa la tarjeta gráfica (sin ella, MediaPipe tarda ~95 ms por cuadro y la app apaga el análisis de ojos en la prueba).
const GPU = process.argv.includes('--gpu');
const LENTO = process.argv.includes('--lento');
const OJOS_CERRADOS = process.argv.includes('--ojos-cerrados');
// La cámara es obligatoria: Chromium usa como cámara un video .y4m con un rostro (ffmpeg -i rostro.png ... -pix_fmt yuv420p rostro.y4m).
const VIDEO = (process.argv.find((a) => a.startsWith('--video=')) || '').slice(8);
// Puertos propios: no chocan con `npm run gas:local` (4610) si está abierto.
const API = 'http://127.0.0.1:4620/exec';
const APP = 'http://127.0.0.1:4621/';
const CLAVE = 'Prueba#2026';

const fallas = [];
let ultima = null; // última página abierta: se fotografía si algo falla
const pasos = [];
const marca = (t) => { pasos.push(t); console.log('  ✓ ' + t); };

async function nuevaPagina(nav, nombre) {
  const ctx = await nav.newContext(PC
    ? { viewport: { width: 1440, height: 900 }, locale: 'es-PE', permissions: ['camera'] }
    : { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'es-PE', permissions: ['camera'] });
  const page = await ctx.newPage();
  ultima = page;
  page.on('pageerror', (e) => fallas.push(nombre + ' · JS: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|XNNPACK delegate/.test(m.text())) fallas.push(nombre + ' · consola: ' + m.text().slice(0, 200)); });
  page.on('dialog', (d) => d.accept());
  page.on('requestfailed', (r) => { if (r.url().startsWith(API)) fallas.push(nombre + ' · red: ' + r.failure()?.errorText); });
  return { ctx, page, boton: (t) => page.getByRole('button', { name: t, exact: true }) };
}

async function registrar(p, d) {
  await p.page.goto(APP);
  await p.boton('Crear cuenta').first().click();
  await p.page.getByPlaceholder('Ej. Quispe Mamani, Ana').fill(d.nombre);
  await p.page.locator('input[inputmode=numeric]').fill(d.dni);
  if (d.email) await p.page.fill('input[type=email]', d.email); // el correo es opcional
  await p.page.fill('input[type=password]', CLAVE);
  if (d.codigo) await p.page.getByPlaceholder('Ej. MINA-NORTE').fill(d.codigo);
  await p.boton('Crear cuenta').last().click();
  await p.boton('Saltar').waitFor({ timeout: 20_000 });
  await p.boton('Saltar').click();
}

/** Se ingresa con DNI y contraseña. */
async function ingresar(p, dni, clave) {
  await p.page.goto(APP);
  await p.page.locator('input[inputmode=numeric]').fill(dni);
  await p.page.fill('input[type=password]', clave);
  await p.page.press('input[type=password]', 'Enter');
  const saltar = p.boton('Saltar');
  const listo = p.boton('Iniciar evaluación');
  await listo.or(saltar).first().waitFor({ timeout: 20_000 });
  if (await saltar.isVisible()) await saltar.click();
  await listo.waitFor();
}

/** Evaluación completa, con un dedo robot en el PVT (~260 ms); en --pc, con la barra espaciadora. */
async function evaluar(p) {
  const { page, boton } = p;
  await page.evaluate((pc) => {
    const responder = () => pc
      ? document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }))
      : document.querySelector('.pvt')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
    new MutationObserver((muts) => {
      for (const x of muts) {
        const el = x.target;
        if (!(el instanceof HTMLElement) || !el.className.includes('border-amber-500') || !el.closest('.pvt') || el.__m) continue;
        el.__m = true;
        setTimeout(() => { responder(); setTimeout(() => { el.__m = false; }, 50); }, (window.__lento ? 900 + Math.random() * 300 : 240 + Math.random() * 40));
      }
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'], subtree: true });
  }, PC);
  await boton('Iniciar evaluación').click();
  await boton('Sí').click();
  await boton('Continuar').click();
  await boton('Activar cámara').click();
  await page.getByText('Tu último sueño principal').waitFor({ timeout: 90_000 }); // calibró el rostro
  const horas = page.locator('input[type=time]');
  await horas.nth(0).fill('22:00');
  await horas.nth(1).fill('05:30');
  const titulo = (t) => page.getByText(t, { exact: true }).waitFor();
  await boton('Siguiente').click(); await titulo('Calidad de tu sueño');
  await boton('buena').or(boton('Buena')).click(); await titulo('¿Cómo te sientes ahora?');
  await page.getByRole('button', { name: /^3/ }).click(); await titulo('Medicamentos');
  await boton('No').click(); await titulo('Tu condición');
  await boton('Sí').click();
  // Sin referencia personal (nuevo o invitado) primero va la prueba base, obligatoria.
  const base = page.getByRole('button', { name: /^Hacer prueba base/ });
  await base.or(boton('Comenzar prueba')).first().waitFor();
  if (await base.isVisible()) {
    await base.click();
    await page.getByText(/Tu tiempo base:/).waitFor({ timeout: 90_000 });
    marca('prueba base hecha: ' + (await page.getByText(/Tu tiempo base:/).innerText()).replace(/\s+/g, ' '));
  }
  await page.evaluate((l) => { window.__lento = l; }, LENTO); // la prueba base siempre es normal
  await boton('Comenzar prueba').click();
  await page.locator('.pvt').waitFor();
  await page.locator('.pvt').waitFor({ state: 'detached', timeout: 240_000 });
  await page.getByRole('button', { name: /Avisar a mi supervisor|Enviar al supervisor|Nueva evaluación/ }).first().waitFor({ timeout: 30_000 });
  // El robot responde siempre entre 240 y 280 ms: si la app midiera algún lapso, sería la app (no la persona)
  // la que agrega retrasos (por ejemplo, por la cámara encendida durante la prueba).
  const pvt = await page.evaluate(() => JSON.parse(localStorage.getItem('tf_historial') || '[]')[0]?.pvt);
  if (!pvt) throw new Error('no se guardó el resultado del PVT');
  if ((pvt.equipo ?? 'tactil') !== (PC ? 'pc' : 'tactil')) throw new Error('el PVT quedó guardado como hecho en ' + (pvt.equipo ?? 'tactil'));
  const max = Math.round(Math.max(...pvt.rts));
  if (!LENTO && (pvt.lapsos || pvt.falsos)) throw new Error(`la app midió ${pvt.lapsos} lapsos y ${pvt.falsos} falsos inicios con respuestas de 240-280 ms (máximo medido ${max} ms)`);
  // La cámara mira los ojos durante la prueba: debe haberlo hecho sin agregar lapsos (verificado arriba).
  const o = pvt.ojos;
  if (!o) throw new Error('la cámara no analizó los ojos durante la prueba');
  if (LENTO) {
    const rostro = (await page.evaluate(() => JSON.parse(localStorage.getItem('tf_historial') || '[]')[0]?.dimensiones.find((d) => d.clave === 'rostro')));
    marca(`robot lento: ${pvt.lapsos} lapsos; con ojos cerrados ${o.lapsosOjosCerrados} de ${o.lapsosMedidos} medidos; ojos en la prueba: ${o.calidad}; rostro nivel ${rostro?.nivel} (${rostro?.valor})`);
    if (!pvt.lapsos) throw new Error('el robot lento no produjo lapsos');
    if (o.calidad === 'insuficiente') throw new Error('ojos de la prueba no concluyentes: ' + JSON.stringify(o));
    if (OJOS_CERRADOS && (o.lapsosOjosCerrados < 2 || rostro?.nivel !== 2)) throw new Error('con los ojos cerrados debía haber ≥2 lapsos con ojos cerrados y rostro rojo');
    if (!OJOS_CERRADOS && o.lapsosOjosCerrados !== 0) throw new Error('con los ojos abiertos no debía haber lapsos con ojos cerrados: ' + o.lapsosOjosCerrados);
    return;
  }
  if (o.calidad === 'insuficiente' && !o.desactivado) throw new Error('ojos durante la prueba no concluyentes: ' + JSON.stringify(o));
  marca(`ojos durante la prueba: ${o.desactivado ? 'apagado (' + o.desactivado + ')' : `${Math.round(o.segundosValidos)} s vistos a ${o.fps.toFixed(1)} cuadros/s, PERCLOS ${(o.perclos * 100).toFixed(1)} %, ${o.microsuenos} cierres ≥1 s, ${o.lapsosOjosCerrados} lapsos con ojos cerrados`}`);
  marca(`tiempos medidos sin retrasos de la app${PC ? ' (computadora, barra espaciadora)' : ''}: mediana ${Math.round(pvt.medianaRt)} ms, máximo ${max} ms, ${pvt.validos} estímulos, 0 lapsos, latencia ${pvt.latenciaMs} ms`);
}

(async () => {
  if (!DIR || !VIDEO) { console.error('Uso: node tools/gas-local/e2e.cjs <carpeta de la app compilada> --video=<rostro.y4m>'); process.exit(2); }
  const { env, cerrar } = iniciar({ puerto: 4620, app: DIR, puertoApp: 4621, latencia: 300 });
  const nav = await chromium.launch({ headless: !VER, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + VIDEO, ...(GPU ? ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11'] : [])] });
  const t0 = Date.now();
  try {
    todo: {
    console.log(`App con servidor Apps Script local (latencia 300 ms)${PC ? ', como computadora' : ''}:`);
    // 1. El primero en registrarse queda como admin.
    const adm = await nuevaPagina(nav, 'admin');
    await registrar(adm, { nombre: 'Ana Admin Prueba', dni: '40000001' }); // sin correo: es opcional
    await adm.boton('Administración').waitFor();
    marca('el primer registro entra como admin (ve "Administración")');
    if (LENTO) { await evaluar(adm); break todo; } // --lento: solo esta evaluación
    const tAdmin = JSON.parse(await adm.page.evaluate(() => localStorage.getItem('tf_sesion_gas'))).token;
    await llamar(API, 'guardar_empresa', { nombre: 'Minera Prueba', codigo: 'PRUEBA-GAS' }, tAdmin);
    // 2. Supervisor (por la API) promovido por el admin.
    const sup = await llamar(API, 'registrarse', { email: 'sup@prueba.pe', clave: CLAVE, nombre: 'Sara Supervisora', codigo_empresa: 'PRUEBA-GAS', dni: '40000002' });
    await llamar(API, 'editar_perfil', { id: sup.usuario.id, cambios: { rol: 'supervisor' } }, tAdmin);
    marca('empresa PRUEBA-GAS y supervisora creadas');

    // 3. Trabajador: se registra con el código y se evalúa.
    const tra = await nuevaPagina(nav, 'trabajador');
    await registrar(tra, { nombre: 'Tito Trabajador', dni: '40000003', email: 'tito@prueba.pe', codigo: 'prueba-gas' });
    await tra.boton('Iniciar evaluación').waitFor();
    marca('trabajador registrado con el código de empresa');
    await evaluar(tra);
    marca('evaluación completa (cuestionario + PVT) con resultado en pantalla');
    let filas = [];
    for (let i = 0; i < 40 && !filas.length; i++) { await tra.page.waitForTimeout(500); filas = await llamar(API, 'evaluaciones', {}, tAdmin); }
    if (filas.length !== 1) throw new Error('La evaluación no llegó al servidor (' + filas.length + ' filas)');
    const f = filas[0];
    if (!f.datos?.pvt?.rts?.length || f.empresa_id == null || f.datos.enNube !== true) throw new Error('Fila incompleta: ' + JSON.stringify(f).slice(0, 300));
    marca(`la evaluación llegó a la hoja: nivel ${f.nivel}, PVT mediana ${Math.round(f.pvt_mediana)} ms, ${f.datos.pvt.rts.length} estímulos, con empresa`);
    const hoja = env.sandbox.SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Evaluaciones');
    marca(`hoja "Evaluaciones": ${hoja.getLastRow() - 1} fila(s), ${hoja.datos[0].length} columnas`);
    // Recargar: la sesión sigue y no se vuelve a subir.
    await tra.page.reload();
    await tra.boton('Iniciar evaluación').waitFor();
    await tra.boton('Mi seguimiento').click();
    await tra.page.getByText('Mi seguimiento').first().waitFor();
    await tra.page.waitForTimeout(1500);
    if ((await llamar(API, 'evaluaciones', {}, tAdmin)).length !== 1) throw new Error('Se duplicó la evaluación');
    marca('al recargar la sesión sigue abierta y no hay duplicados');

    // 4. Supervisora: ve a su trabajador en el panel.
    const sp = await nuevaPagina(nav, 'supervisora');
    await ingresar(sp, '40000002', CLAVE);
    marca('la supervisora ingresa con DNI y contraseña');
    await sp.boton('Panel del supervisor').click();
    await sp.page.getByText('Panel del supervisor').first().waitFor();
    await sp.page.getByText('Equipo', { exact: true }).click();
    await sp.page.getByText('Tito Trabajador').first().click();
    await sp.page.getByText('DNI 40000003').waitFor();
    marca('la supervisora ve al trabajador y su ficha en el panel');

    // 5. Admin: panel de administración con la evaluación y la auditoría.
    await adm.page.reload();
    await adm.boton('Administración').click();
    await adm.page.getByText(/3 personas · 1 empresa/).waitFor();
    await adm.page.getByText('Auditoría', { exact: true }).click();
    await adm.page.getByText(/perfiles|empresas/).first().waitFor();
    marca('el admin ve 3 personas, 1 empresa y la auditoría');

    // 6. Olvidé mi contraseña → enlace del correo → contraseña nueva.
    env.props.URL_APP = APP;
    const rec = await nuevaPagina(nav, 'recuperar');
    await rec.page.goto(APP);
    await rec.boton('Olvidé mi contraseña').click();
    await rec.page.locator('input[inputmode=numeric]').fill('40000003');
    await rec.boton('Enviar enlace').click();
    await rec.page.getByText(/te enviamos un enlace/).waitFor();
    if (env.estado.correos.at(-1)?.to !== 'tito@prueba.pe') throw new Error('No llegó el correo de recuperación al correo de la cuenta');
    const correo = env.estado.correos.at(-1);
    const enlace = /(http\S+\?recuperar=\S+)/.exec(correo.body)[1];
    await rec.page.goto(enlace);
    await rec.page.getByText('Crea tu contraseña nueva').waitFor({ timeout: 20_000 });
    if (rec.page.url().includes('recuperar=')) throw new Error('El enlace quedó en la barra de direcciones');
    const [c1, c2] = [rec.page.locator('input[type=password]').nth(0), rec.page.locator('input[type=password]').nth(1)];
    await c1.fill('Nueva#2026'); await c2.fill('Nueva#2026');
    await rec.boton('Guardar contraseña').click();
    await rec.boton('Iniciar evaluación').waitFor();
    marca('recuperación: el enlace del correo abre "Crea tu contraseña nueva" y entra');
    // La sesión vieja del trabajador quedó cerrada (cambió la contraseña).
    await tra.page.reload();
    await tra.page.locator('input[autocomplete=username]').waitFor({ timeout: 20_000 });
    marca('la sesión anterior del trabajador se cerró al cambiar la contraseña');
    const nuevo = await nuevaPagina(nav, 'reingreso');
    await ingresar(nuevo, '40000003', 'Nueva#2026');
    marca('ingresa con DNI y la contraseña nueva');
    // 7. Cerrar sesión.
    await nuevo.page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await nuevo.page.locator('input[autocomplete=username]').waitFor();
    marca('cerrar sesión vuelve al login');

    // 8. Modo invitado: DNI, nombres y foto; todo queda en el celular.
    const inv = await nuevaPagina(nav, 'invitado');
    await inv.page.goto(APP);
    await inv.boton('Invitado').click();
    await inv.page.getByPlaceholder('Ej. Quispe Mamani, Ana').fill('Iván Invitado Prueba');
    await inv.page.locator('input[inputmode=numeric]').fill('70000007');
    if (await inv.page.locator('input[type=password]').count()) throw new Error('El modo invitado no debe pedir contraseña');
    if (!(await inv.boton('Continuar como invitado').isDisabled())) throw new Error('Sin foto no debe dejar continuar');
    await inv.boton('Abrir cámara para la foto').click();
    await inv.boton('Tomar foto').click();
    await inv.page.locator('img[alt="Foto del invitado"]').waitFor();
    await inv.boton('Continuar como invitado').click();
    await inv.page.getByText('Invitado · DNI 70000007').waitFor();
    marca('invitado: entra solo con DNI, apellidos y nombres y foto');
    const antes = (await llamar(API, 'evaluaciones', {}, tAdmin)).length;
    await evaluar(inv);
    await inv.page.locator('img[alt="Foto de Iván Invitado Prueba"]').waitFor();
    const h = await inv.page.evaluate(() => JSON.parse(localStorage.getItem('tf_historial') || '[]')[0]);
    if (!h?.trabajador?.invitado || h.usuarioId) throw new Error('La evaluación del invitado no quedó marcada como invitado');
    await inv.page.waitForTimeout(2000);
    if ((await llamar(API, 'evaluaciones', {}, tAdmin)).length !== antes) throw new Error('La evaluación del invitado se subió al servidor');
    marca('invitado: evaluación completa con su foto en el resultado; no se subió al servidor');
    await inv.page.getByRole('button', { name: 'Inicio' }).click();
    await inv.page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await inv.page.locator('input[autocomplete=username]').waitFor();
    // La supervisora, en ESE celular, ve al invitado con su foto en la pestaña Celular.
    await ingresar(inv, '40000002', CLAVE);
    await inv.boton('Panel del supervisor').click();
    await inv.page.getByText(PC ? 'Este equipo' : 'Celular', { exact: true }).click();
    await inv.page.getByText('Iván Invitado Prueba').first().waitFor();
    await inv.page.getByText('Invitado', { exact: true }).first().waitFor();
    marca('la supervisora ve al invitado (marca "Invitado" y foto) en la pestaña Celular de ese celular');
    }
  } catch (e) {
    fallas.push('FLUJO: ' + e.message.split('\n')[0] + ' ' + (e.message.match(/waiting for (.+)/) || [''])[0]);
    const cap = path.join(require('os').tmpdir(), 'e2e-gas-falla.png');
    await ultima?.screenshot({ path: cap }).then(() => fallas.push('captura: ' + cap)).catch(() => {});
  } finally {
    await nav.close();
    cerrar();
  }
  const errores = env.estado.logs.filter((l) => l[0] === 'error');
  console.log(`\n${pasos.length} pasos OK en ${Math.round((Date.now() - t0) / 1000)} s`);
  if (errores.length) console.log('❌ Errores en Code.gs:\n  ' + errores.map((l) => l[1].split('\n')[0]).join('\n  '));
  console.log(fallas.length ? '❌ Fallas:\n  ' + [...new Set(fallas)].join('\n  ') : '✅ Sin errores de JavaScript, consola ni red');
  process.exitCode = fallas.length || errores.length ? 1 : 0;
})();
