// Parámetros del Test de Fatiga. Los umbrales son valores de referencia configurables en
// Ajustes: no existe un punto de corte validado universalmente para declarar aptitud.
import { ES_PC } from "./lib/equipo";
import type { Ajustes } from "./lib/types";

export const VERSION = "1.2.0";

/** PVT-B (Basner, Mollicone y Dinges, 2011): 3 min, intervalo 1-4 s, lapso ≥355 ms. */
export const PVT = {
  isiMinMs: 1000,
  isiMaxMs: 4000,
  feedbackMs: 1000, // forma parte del intervalo entre estímulos
  falsoMs: 100, // respuesta más rápida que esto = falso inicio (anticipación)
  timeoutMs: 30000,
};

export const AJUSTES_INICIALES: Ajustes = {
  empresa: "",
  pin: "1234",
  urlAppsScript: "",
  claveSheets: "",
  // Demora del equipo entre el gesto y el registro (más la de la pantalla), que se resta de cada
  // tiempo de reacción antes de aplicar los umbrales. Se guarda en cada equipo.
  // - Pantalla táctil: 70 ms (NASA midió ~77 ms en un iPod touch).
  // - Computadora (teclado o mouse): 50 ms, estimado (USB y teclado ~10-30 ms, más 1-2 cuadros de
  //   pantalla). Conviene medirla en el piloto con los equipos de la empresa.
  latenciaMs: ES_PC ? 50 : 70,
  lapsoMs: 355,
  // Adaptativa (PVT-BA, Basner 2022): termina sola cuando el resultado ya es claro;
  // en promedio dura ~1 min 45 s y como máximo 3 min.
  pvtModo: "adaptativo",
  pvtSegundos: 180,
  camara: true,
  umbrales: {
    kssAmbar: 7, // "somnoliento, sin esfuerzo para mantenerse despierto"
    kssRojo: 8, // "somnoliento, con esfuerzo para mantenerse despierto"
    // Categorías del PVT-B por fallas (lapsos + falsos inicios) en 3 min (Basner 2022):
    // ≤6 alta (verde), 7-16 media (ámbar), >16 baja (rojo). Se usan mientras no hay referencia personal.
    pvtFallasAlta: 6,
    pvtFallasMedia: 16,
    // Con referencia personal: caída de velocidad (1/RT) frente a la propia mediana.
    // El corte real es el mayor entre este valor y 2 (o 3) veces la variación propia de la persona.
    pvtCaidaVelocidad: 0.1,
    pvtCaidaVelocidadRojo: 0.2,
    perclosAmbar: 0.15,
    perclosRojo: 0.3,
    cierresLargosAmbar: 2,
    microsuenosRojo: 2,
    bostezosAmbar: 2,
    cabeceosAmbar: 2,
    modeloKssAmbar: 7, // KSS que predice el modelo al final del turno
    sueno24: 5, // Dawson y McCulloch (2005)
    sueno48: 12,
  },
};

/**
 * Revisa unos ajustes antes de guardarlos (los del celular o los de toda la empresa).
 * Devuelve el problema en palabras o null si están bien. Un campo vacío llega como 0 y, sin esta
 * revisión, un umbral en 0 dejaba a todos en rojo (o a nadie).
 */
export function errorAjustes(a: Partial<Ajustes>): string | null {
  const fuera = (x: number | undefined, min: number, max: number) => x !== undefined && !(Number.isFinite(x) && x >= min && x <= max);
  if (fuera(a.pvtSegundos, 60, 600)) return "La duración de la prueba debe estar entre 60 y 600 segundos.";
  if (fuera(a.lapsoMs, 200, 1000)) return "El lapso debe estar entre 200 y 1000 ms.";
  if (fuera(a.latenciaMs, 0, 200)) return "La latencia del equipo debe estar entre 0 y 200 ms.";
  if (a.umbrales === undefined || a.umbrales === null) return null;
  if (typeof a.umbrales !== "object") return "Los umbrales no tienen el formato esperado.";
  const u = { ...AJUSTES_INICIALES.umbrales, ...a.umbrales };
  if (Object.values(u).some((x) => typeof x !== "number" || !Number.isFinite(x) || x <= 0)) return "Todos los umbrales deben ser números mayores que 0.";
  if (u.kssAmbar > 9 || u.kssRojo > 9 || u.modeloKssAmbar > 9) return "Los umbrales de KSS van de 1 a 9.";
  if (u.kssAmbar > u.kssRojo) return "El KSS ámbar no puede ser mayor que el KSS rojo.";
  if (u.pvtFallasAlta >= u.pvtFallasMedia) return "En el PVT, el corte verde debe ser menor que el corte ámbar.";
  if (u.pvtCaidaVelocidad >= u.pvtCaidaVelocidadRojo || u.pvtCaidaVelocidadRojo >= 1) return "La caída de velocidad ámbar debe ser menor que la roja, y ambas menores que 1 (por ejemplo 0,1 y 0,2).";
  if (u.perclosAmbar >= u.perclosRojo || u.perclosRojo > 1) return "El PERCLOS ámbar debe ser menor que el rojo, y ambos entre 0 y 1 (por ejemplo 0,15 y 0,3).";
  if (u.sueno24 > u.sueno48) return "El sueño mínimo de 24 h no puede ser mayor que el de 48 h.";
  return null;
}

/** Escala de Somnolencia de Karolinska (KSS). */
export const KSS = [
  "Extremadamente alerta",
  "Muy alerta",
  "Alerta",
  "Bastante alerta",
  "Ni alerta ni somnoliento",
  "Algunos signos de somnolencia",
  "Somnoliento, pero sin esfuerzo para mantenerme despierto",
  "Somnoliento, con algo de esfuerzo para mantenerme despierto",
  "Muy somnoliento, luchando contra el sueño",
];

export const NIVELES = [
  { nombre: "APTO", corto: "Verde", mensaje: "Puedes iniciar tu turno. Mantén tus pausas e hidratación." },
  { nombre: "APTO CON CONTROLES", corto: "Ámbar", mensaje: "Informa a tu supervisor antes de iniciar y aplica los controles indicados." },
  { nombre: "NO APTO PARA TAREA CRÍTICA", corto: "Rojo", mensaje: "No conduzcas ni operes equipos. Comunica a tu supervisor ahora." },
] as const;

/** Referencia personal de tiempo de reacción. */
export const REFERENCIA = {
  minimo: 3, // evaluaciones en buenas condiciones para fijarla (sin contar la de familiarización)
  maximo: 10, // se usa la mediana de las últimas 10
  techoMedianaMs: 450, // una mediana más lenta no es plausible como ritmo normal: no forma referencia
  techoLapsoMs: 500, // tope del umbral de lapso personal
  avisoLentaMs: 400, // referencia más lenta que esto: el supervisor verifica que se hizo con esfuerzo real
  avisoVariacion: 0.08, // variación entre sesiones mayor que esto: referencia poco estable
};

export const LS = {
  reinicios: "tf_reinicios_referencia",
  referencias: "tf_referencias",
  ajustes: "tf_ajustes",
  historial: "tf_historial",
  ultimoTrabajador: "tf_ultimo_trabajador",
};
