// Referencia (línea base) personal de tiempo de reacción y de rostro.
//
// Cada persona tiene su propio tiempo de reacción normal (edad, mano, celular, costumbre), así que
// después de 3 evaluaciones en buenas condiciones la app compara a cada trabajador consigo mismo
// en lugar de usar solo cortes generales.
//
// - La primera prueba de cada DNI en el celular es de familiarización (aprender la prueba y el
//   celular la hace más lenta) y no entra en la referencia.
// - Una evaluación sirve de referencia si se hizo descansado: KSS ≤ 5, cumple las reglas de sueño
//   de Dawson, sin alcohol ni medicamentos que den sueño, se siente en condiciones, PVT completo
//   (≥15 estímulos) y tiempo de reacción no rojo. La lentitud pareja no la descarta (queda en ámbar;
//   si no, una persona naturalmente lenta nunca tendría referencia); los lapsos frente a su propio ritmo sí.
// - Cuando ya existía referencia, tampoco entran las que salieron fuera de su rango, para que la
//   referencia no se "arrastre" con días malos.
// - Se arma por separado en celular y en computadora: el teclado y el mouse no tienen la misma
//   demora que la pantalla táctil, y cambiar de equipo no debe verse como "más lento".
// - Se usa la mediana de las últimas 10 que califican, en este celular. Se guardan aparte del
//   historial (que se recorta) y se recalculan con la latencia táctil vigente.
import { PVT, REFERENCIA } from "@/config";
import { equipoDe, type TipoEquipo } from "./equipo";
import { categoriaPorFallas } from "./pvt";
import type { CategoriaPvt, Evaluacion, LineaBase, PvtResultado, SesionRef } from "./types";

/**
 * Umbral de lapso personal. Los 355 ms del PVT-B equivalen a ~1,45 veces la mediana de una persona
 * descansada típica (~245 ms); se aplica la misma proporción a la mediana propia, sin bajar del
 * umbral general ni pasar de 500 ms. Así una persona naturalmente lenta no acumula "lapsos" por
 * responder a su ritmo normal.
 */
export const FACTOR_LAPSO = 1.45;
export const lapsoPersonal = (medianaRt: number, lapsoMs: number) =>
  Math.max(lapsoMs, Math.min(REFERENCIA.techoLapsoMs, Math.round(medianaRt * FACTOR_LAPSO)));

/** Lapsos (con el umbral dado) + omisiones + falsos inicios. */
export const fallasCon = (p: Pick<PvtResultado, "rts" | "timeouts" | "falsos">, lapso: number) =>
  p.rts.filter((rt) => rt >= lapso).length + p.timeouts + p.falsos;

type Cortes = { alta: number; media: number };

/**
 * Desempeño frente al propio ritmo de la prueba: cuenta como lapso lo que es 1,45 veces más lento que
 * la mediana de ese día. Mide la inestabilidad (lapsos de atención, el signo típico de la fatiga),
 * no la lentitud pareja.
 */
export const categoriaPropia = (p: PvtResultado, cortes?: Cortes): CategoriaPvt =>
  categoriaPorFallas(fallasCon(p, lapsoPersonal(p.medianaRt, p.lapsoMs)), p.duracionS, cortes);

/** Lento pero parejo: pocas fallas frente a su propio ritmo y mediana plausible. Puede ser su ritmo normal. */
export const lentoParejo = (p: PvtResultado, cortes?: Cortes) =>
  p.medianaRt <= REFERENCIA.techoMedianaMs && categoriaPropia(p, cortes) === "alta";

const mediana = (xs: number[]) => {
  if (!xs.length) return 0;
  const o = [...xs].sort((a, b) => a - b);
  const m = o.length >> 1;
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
};

function variacion(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
  return m > 0 ? sd / m : 0;
}

export function esReferencia(e: Evaluacion): boolean {
  const p = e.pvt;
  const r = e.respuestas;
  if (!p || p.validos < 15 || e.familiarizacion || p.medianaRt > REFERENCIA.techoMedianaMs) return false;
  if (r.kss > 5 || r.alcohol || r.medicamento || !r.enCondiciones) return false;
  if (!e.sueno.ok24 || !e.sueno.ok48) return false;
  const dim = (c: string) => e.dimensiones.find((d) => d.clave === c)?.nivel;
  // El rojo nunca entra (la lentitud pareja queda en ámbar mientras se forma, así que sí entra);
  // con la referencia ya formada, tampoco el ámbar.
  const pvt = dim("pvt") ?? 0;
  if (pvt === 2 || (e.lineaBase && pvt >= 1)) return false;
  if (dim("rostro") === 2) return false;
  return true;
}

/** Resumen compacto de una evaluación que califica, para guardarlo aparte del historial. */
export function sesionRef(e: Evaluacion): SesionRef {
  const p = e.pvt!;
  const r = e.rostro && e.rostro.calidad !== "insuficiente" ? e.rostro : null;
  return {
    id: e.id,
    fecha: e.fecha,
    latenciaMs: p.latenciaMs,
    duracionS: p.duracionS,
    rts: p.rts.map((x) => Math.round(x)),
    timeouts: p.timeouts,
    falsos: p.falsos,
    rostro: r ? { perclos: r.perclos, duracionParpadeoMs: r.duracionParpadeoMs, aperturaOjos: r.aperturaOjos } : null,
    equipo: equipoDe(p),
  };
}

export interface OpcionesReferencia {
  /** Fecha desde la que vale la referencia (si el supervisor la reinició). */
  desde?: number;
  /** Sesiones guardadas aparte del historial (store). */
  guardadas?: SesionRef[];
  /** Latencia táctil vigente: las sesiones medidas con otra se recalculan. */
  latenciaMs?: number;
  /** Umbral general de lapso (mínimo del umbral personal). */
  lapsoMs?: number;
  /** Solo las sesiones hechas en este tipo de equipo (sin dato = táctil). */
  equipo?: TipoEquipo;
}

/** Sesiones que forman la referencia de un DNI (más recientes primero), del historial y de las guardadas. */
export function sesionesReferencia(historial: Evaluacion[], dni: string, op: OpcionesReferencia = {}): SesionRef[] {
  const desde = op.desde ?? 0;
  const todas = new Map<string, SesionRef>();
  for (const s of op.guardadas ?? []) todas.set(s.id, s);
  for (const e of historial) if (e.trabajador.dni === dni && esReferencia(e)) todas.set(e.id, sesionRef(e));
  return [...todas.values()]
    .filter((s) => s.fecha > desde && equipoDe(s) === (op.equipo ?? "tactil"))
    .sort((a, b) => b.fecha - a.fecha)
    .slice(0, REFERENCIA.maximo);
}

/** Métricas de una sesión guardada, con sus tiempos llevados a la latencia táctil vigente. */
function metricas(s: SesionRef, latenciaMs: number) {
  const d = s.latenciaMs - latenciaMs;
  const rts = d ? s.rts.map((rt) => rt + d) : s.rts;
  const velocidades = [...rts, ...Array(s.timeouts).fill(PVT.timeoutMs)].map((rt) => 1000 / Math.max(1, rt));
  return {
    rts,
    timeouts: s.timeouts,
    falsos: s.falsos,
    duracionS: s.duracionS,
    medianaRt: mediana(rts),
    mediaRt: rts.length ? rts.reduce((a, b) => a + b, 0) / rts.length : 0,
    velocidad: velocidades.length ? velocidades.reduce((a, b) => a + b, 0) / velocidades.length : 0,
  };
}

export function lineaBase(historial: Evaluacion[], dni: string, op: OpcionesReferencia = {}): LineaBase | null {
  const ok = sesionesReferencia(historial, dni, op);
  if (ok.length < REFERENCIA.minimo) return null;
  const lat = op.latenciaMs ?? ok[0].latenciaMs;
  const ses = ok.map((s) => metricas(s, lat));
  const medianaRt = mediana(ses.map((s) => s.medianaRt));
  const lapso = lapsoPersonal(medianaRt, op.lapsoMs ?? 355);
  const velocidad = mediana(ses.map((s) => s.velocidad));
  const cvVelocidad = variacion(ses.map((s) => s.velocidad));
  const caras = ok.map((s) => s.rostro).filter((r) => !!r);
  const deCara = (f: (r: NonNullable<SesionRef["rostro"]>) => number) => (caras.length >= REFERENCIA.minimo ? mediana(caras.map(f)) : null);
  const avisos: string[] = [];
  if (medianaRt > REFERENCIA.avisoLentaMs) avisos.push(`Referencia lenta (mediana ${Math.round(medianaRt)} ms): verifica que el trabajador hizo esas pruebas con esfuerzo real y que el equipo responde bien (pantalla táctil, teclado o mouse).`);
  if (cvVelocidad > REFERENCIA.avisoVariacion) avisos.push(`Referencia poco estable (variación ±${(cvVelocidad * 100).toFixed(0)} % entre evaluaciones): los avisos por lentitud llegan a su tope; conviene reiniciarla.`);
  return {
    sesiones: ok.length,
    desde: Math.min(...ok.map((s) => s.fecha)),
    velocidad,
    cvVelocidad,
    medianaRt,
    mediaRt: mediana(ses.map((s) => s.mediaRt)),
    lapsoPersonal: lapso,
    tasaFallas: mediana(ses.map((s) => fallasCon(s, lapso) / Math.max(0.5, s.duracionS / 60))),
    perclos: deCara((r) => r.perclos),
    duracionParpadeoMs: deCara((r) => r.duracionParpadeoMs),
    aperturaOjos: deCara((r) => r.aperturaOjos),
    avisos,
  };
}

/**
 * Caída de velocidad a partir de la cual se marca ámbar / rojo para esta persona: el mayor entre el
 * corte configurado y 2 (o 3) veces su variación habitual, con tope (2 veces el corte ámbar y 1,5 veces
 * el rojo) para que una referencia muy variable, o armada "a propósito" lenta, no apague el aviso.
 */
export function cortesPersonales(lb: LineaBase, u: { pvtCaidaVelocidad: number; pvtCaidaVelocidadRojo: number }) {
  const ambar = Math.min(2 * u.pvtCaidaVelocidad, Math.max(u.pvtCaidaVelocidad, 2 * lb.cvVelocidad));
  const rojo = Math.min(1.5 * u.pvtCaidaVelocidadRojo, Math.max(u.pvtCaidaVelocidadRojo, 3 * lb.cvVelocidad));
  return { ambar, rojo: Math.max(rojo, ambar + 0.05) };
}
