// Arma la evaluación completa a partir de lo medido.
import { dimDeclaraciones, dimKss, dimModelo, dimPvt, dimRostro, dimSueno, nivelFinal, recomendaciones } from "./decision";
import { equipoDe, type TipoEquipo } from "./equipo";
import { lineaBase, sesionesReferencia } from "./referencia";
import { construirSuenos, dawson } from "./sueno";
import { predecir } from "./tpm";
import type { Ajustes, Evaluacion, PuntoKss, PvtResultado, Respuestas, RostroResumen, SesionRef, Trabajador, Turno } from "./types";

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/**
 * Curva de KSS prevista para el turno. No se guarda con la evaluación (era casi la mitad de su peso
 * en el celular y en la nube): sale de las mismas respuestas, así que se recalcula al mostrarla.
 * Las evaluaciones antiguas que sí la traen usan la guardada.
 */
export const curvaKss = (e: Pick<Evaluacion, "fecha" | "turno" | "respuestas" | "modelo">): PuntoKss[] =>
  e.modelo.curva?.length ? e.modelo.curva : predecir(construirSuenos(e.respuestas, e.fecha), Math.max(e.fecha, e.turno.inicio), e.turno.fin).curva;

export function evaluar(e: {
  trabajador: Trabajador;
  turno: Turno;
  respuestas: Respuestas;
  pvt: PvtResultado | null;
  rostro: RostroResumen | null;
  historial: Evaluacion[];
  ajustes: Ajustes;
  /** Fecha desde la que vale la referencia de este DNI (si el supervisor la reinició). */
  referenciaDesde?: number;
  /** Sesiones de referencia guardadas aparte del historial. */
  referenciasGuardadas?: SesionRef[];
  /** Equipo de esta evaluación si no hubo PVT (con PVT se toma del resultado). */
  equipo?: TipoEquipo;
  ahora?: number;
}): Evaluacion {
  const ahora = e.ahora ?? Date.now();
  const u = e.ajustes.umbrales;
  const sueno = dawson(e.respuestas, ahora, e.turno.inicio, e.turno.fin, u);
  const modelo = predecir(construirSuenos(e.respuestas, ahora), Math.max(ahora, e.turno.inicio), e.turno.fin);
  const desde = e.referenciaDesde ?? 0;
  const dni = e.trabajador.dni;
  // La referencia se lleva a la latencia táctil con la que se midió la prueba de hoy.
  // La referencia es la del mismo tipo de equipo (celular o computadora) en el que se hizo la prueba.
  const equipo = e.pvt ? equipoDe(e.pvt) : (e.equipo ?? "tactil");
  const op = { desde, guardadas: e.referenciasGuardadas, latenciaMs: e.pvt?.latenciaMs ?? e.ajustes.latenciaMs, lapsoMs: e.ajustes.lapsoMs, equipo };
  const lb = lineaBase(e.historial, dni, op);
  const sesionesRef = sesionesReferencia(e.historial, dni, op).length;
  // Primera prueba de este DNI en este tipo de equipo (o desde el reinicio): sirve para aprender la prueba.
  const familiarizacion =
    !!e.pvt && e.pvt.validos >= 5 && !sesionesRef &&
    !e.historial.some((x) => x.trabajador.dni === dni && x.fecha > desde && (x.pvt?.validos ?? 0) >= 5 && equipoDe(x.pvt) === equipo);
  const dimensiones = [
    dimSueno(sueno, u),
    dimKss(e.respuestas.kss, u),
    dimPvt(e.pvt, u, lb, sesionesRef, familiarizacion),
    dimRostro(e.rostro, u, lb, e.pvt?.ojos),
    dimModelo(modelo, u),
    dimDeclaraciones(e.respuestas),
  ];
  const nivel = nivelFinal(dimensiones);
  return {
    id: uid(),
    fecha: ahora,
    trabajador: e.trabajador,
    turno: e.turno,
    respuestas: e.respuestas,
    sueno,
    modelo: { ...modelo, curva: [] }, // ver curvaKss
    pvt: e.pvt,
    rostro: e.rostro,
    lineaBase: lb,
    familiarizacion,
    dimensiones,
    nivel,
    recomendaciones: recomendaciones(nivel, dimensiones, { sueno, modelo, respuestas: e.respuestas, tareaCritica: e.turno.tareaCritica }),
    sincronizado: false,
    dispositivo: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 160) : "",
  };
}
