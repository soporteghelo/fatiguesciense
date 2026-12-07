/**
 * tools/carga/verificar.js — ¿llegó todo, una sola vez, y nadie vio lo ajeno?
 *   node verificar.js
 *
 * Lee resultados/registros.jsonl (lo que cada prueba dijo haber enviado) y lo compara con la
 * base, usando la clave de servicio:
 *   - cada evaluación confirmada (estado ok) existe exactamente una vez, con el dueño correcto
 *   - las rechazadas no quedaron a medias
 *   - fugas de alcance apuntadas por las pruebas (RLS)
 * Sale con código 1 si algo falla.
 */
const fs = require('fs');
const C = require('./comun');

(async () => {
  C.comprobarDestino();
  if (!fs.existsSync(C.ARCH_REGISTROS)) { console.error('No hay ' + C.ARCH_REGISTROS + ': corre antes una prueba.'); process.exit(1); }
  const regs = fs.readFileSync(C.ARCH_REGISTROS, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const subidas = regs.filter((r) => r.tipo === 'subida');
  const ok = subidas.filter((r) => r.estado === 'ok');
  const rechazadas = subidas.filter((r) => r.estado !== 'ok');
  const fugas = regs.filter((r) => r.tipo === 'fuga');
  const errores = regs.filter((r) => r.tipo === 'error');
  const truncados = regs.filter((r) => r.tipo === 'truncado');

  // Traer de la base todas las evaluaciones enviadas (en tandas, para no hacer URLs enormes).
  const ids = [...new Set(subidas.map((r) => r.id))];
  const enBase = new Map();
  for (let i = 0; i < ids.length; i += 150) {
    const lote = ids.slice(i, i + 150);
    const r = await C.servicio('/rest/v1/evaluaciones?select=id,usuario_id,empresa_id&id=in.(' + lote.map(encodeURIComponent).join(',') + ')');
    if (!r.ok) throw new Error('consulta: HTTP ' + r.status + ' ' + JSON.stringify(r.datos).slice(0, 200));
    for (const f of r.datos) enBase.set(f.id, (enBase.get(f.id) || []).concat(f));
  }
  const perdidas = ok.filter((r) => !enBase.has(r.id));
  const duplicadas = [...enBase.values()].filter((v) => v.length > 1);
  const dueñoMal = ok.filter((r) => enBase.has(r.id) && enBase.get(r.id)[0].usuario_id !== r.uid);
  const empresaMal = ok.filter((r) => r.empresa_id && enBase.has(r.id) && enBase.get(r.id)[0].empresa_id !== r.empresa_id);
  const fantasmas = rechazadas.filter((r) => enBase.has(r.id));

  // Duplicados globales por id (la clave primaria lo impide, pero se comprueba igual).
  const total = await C.servicio('/rest/v1/evaluaciones?select=id&limit=1', { prefer: 'count=exact' });
  const filasTotales = (total.headers.get('content-range') || '').split('/')[1];

  const porOrigen = {};
  for (const r of subidas) porOrigen[r.origen || '?'] = (porOrigen[r.origen || '?'] || 0) + 1;
  const linea = (ok, txt) => console.log((ok ? '  ✅ ' : '  ❌ ') + txt);
  console.log('\nVerificación de integridad (' + C.URL + ')');
  console.log('  Envíos registrados: ' + subidas.length + ' ' + JSON.stringify(porOrigen) + ' — confirmados ' + ok.length + ', rechazados ' + rechazadas.length);
  linea(!perdidas.length, 'Evaluaciones confirmadas que faltan en la base: ' + perdidas.length);
  linea(!duplicadas.length, 'Evaluaciones duplicadas: ' + duplicadas.length);
  linea(!dueñoMal.length, 'Con dueño equivocado: ' + dueñoMal.length);
  linea(!empresaMal.length, 'Con empresa equivocada (trigger): ' + empresaMal.length);
  linea(!fantasmas.length, 'Rechazadas que igual quedaron guardadas: ' + fantasmas.length);
  linea(!fugas.length, 'Fugas de alcance (alguien vio datos ajenos): ' + fugas.length);
  linea(!errores.length, 'Respuestas con error en las demás llamadas: ' + errores.length +
    (errores.length ? ' ' + JSON.stringify(errores.reduce((a, e) => ((a[e.paso + ' ' + e.status] = (a[e.paso + ' ' + e.status] || 0) + 1), a), {})) : ''));
  if (truncados.length) console.log('  ⚠ Panel del supervisor recortado por el servidor en ' + truncados.length + ' consultas (recibió ' + truncados[0].recibidas + ' de ' + truncados[0].total + ').');
  console.log('  Filas totales en evaluaciones: ' + filasTotales);
  if (rechazadas.length) console.log('  Motivos de rechazo: ' + JSON.stringify(rechazadas.slice(0, 3).map((r) => r.status + ' ' + (r.msg || ''))));
  const malo = perdidas.length + duplicadas.length + dueñoMal.length + empresaMal.length + fantasmas.length + fugas.length;
  console.log(malo ? '\n❌ Hay problemas de integridad.' : '\n✅ Integridad correcta: nada perdido, nada duplicado, nadie vio lo ajeno.');
  process.exitCode = malo ? 1 : 0; // sin process.exit(): en Windows aborta con fetch abiertos
})().catch((e) => { console.error('❌ ' + e.message); process.exitCode = 1; });
