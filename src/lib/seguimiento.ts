// Seguimiento de la fatiga en el tiempo: una evaluación aislada dice cómo llega la persona hoy;
// la secuencia muestra patrones (deuda de sueño, resultados repetidos en ámbar o rojo, reacción que
// se va haciendo más lenta) que justifican una conversación o un control aunque hoy salga verde.
import type { Control, Evaluacion, Nivel, Perfil } from "./types";

const DIA = 86_400_000;
/** Ventana del "turno actual": una evaluación de las últimas 16 h cuenta como la de hoy. */
export const VENTANA_HOY = 16 * 3_600_000;

export interface Alerta {
  clave: string;
  nivel: 1 | 2;
  texto: string;
}

export interface ResumenPersona {
  total: number;
  ultima: Evaluacion | null;
  diasSinEvaluar: number | null;
  conteo7: [number, number, number]; // verde, ámbar, rojo en 7 días
  conteo30: [number, number, number];
  racha: number; // evaluaciones seguidas en ámbar o rojo, contando desde la última
  suenoPromedio: number | null; // horas en 24 h, últimas 5 evaluaciones
  kssPromedio: number | null; // últimas 5
  velocidadReciente: number | null; // % frente a la referencia, promedio de las últimas 3 que la tienen
  alertas: Alerta[];
}

const promedio = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function conteo(evs: Evaluacion[]): [number, number, number] {
  const c: [number, number, number] = [0, 0, 0];
  for (const e of evs) c[e.nivel]++;
  return c;
}

/** Resumen y alertas de una persona. evs puede venir en cualquier orden. */
export function resumenPersona(lista: Evaluacion[], ahora: number, rojosSinControl = 0): ResumenPersona {
  const evs = [...lista].sort((a, b) => b.fecha - a.fecha);
  const ultima = evs[0] ?? null;
  const de7 = evs.filter((e) => e.fecha > ahora - 7 * DIA);
  const de30 = evs.filter((e) => e.fecha > ahora - 30 * DIA);
  let racha = 0;
  for (const e of evs) {
    if (e.nivel === 0) break;
    racha++;
  }
  const ult5 = evs.slice(0, 5);
  const suenoPromedio = ult5.length >= 3 ? promedio(ult5.map((e) => e.sueno.sueno24)) : null;
  const kssPromedio = ult5.length >= 3 ? promedio(ult5.map((e) => e.respuestas.kss)) : null;
  const conRef = evs.filter((e) => e.pvt && e.lineaBase).slice(0, 3);
  const cambios = conRef.map((e) => (e.pvt!.velocidad / e.lineaBase!.velocidad - 1) * 100);
  const velocidadReciente = cambios.length === 3 ? promedio(cambios) : null;

  const alertas: Alerta[] = [];
  const c7 = conteo(de7);
  if (ultima && ultima.nivel === 2 && ahora - ultima.fecha < VENTANA_HOY) alertas.push({ clave: "rojo", nivel: 2, texto: "Rojo en su evaluación de hoy" });
  if (rojosSinControl > 0) alertas.push({ clave: "sinControl", nivel: 2, texto: `${rojosSinControl === 1 ? "Un resultado rojo" : `${rojosSinControl} resultados rojos`} sin control registrado` });
  if (racha >= 3) alertas.push({ clave: "racha", nivel: 2, texto: `${racha} evaluaciones seguidas en ámbar o rojo` });
  else if (c7[1] + c7[2] >= 2) alertas.push({ clave: "repetido", nivel: c7[2] >= 2 ? 2 : 1, texto: `${c7[1] + c7[2]} resultados ámbar o rojo en 7 días` });
  if (suenoPromedio !== null && suenoPromedio < 6) {
    alertas.push({ clave: "sueno", nivel: suenoPromedio < 5 ? 2 : 1, texto: `Deuda de sueño: ${suenoPromedio.toFixed(1).replace(".", ",")} h en 24 h en promedio (últimas ${ult5.length})` });
  }
  if (kssPromedio !== null && kssPromedio >= 6) alertas.push({ clave: "kss", nivel: 1, texto: `Somnolencia declarada alta de forma sostenida (KSS promedio ${kssPromedio.toFixed(1).replace(".", ",")})` });
  if (velocidadReciente !== null && cambios.every((c) => c < -5)) {
    alertas.push({ clave: "lento", nivel: 1, texto: `Reacción más lenta que su referencia en sus últimas 3 evaluaciones (−${Math.abs(Math.round(velocidadReciente))} % en promedio)` });
  }
  return {
    total: evs.length,
    ultima,
    diasSinEvaluar: ultima ? Math.floor((ahora - ultima.fecha) / DIA) : null,
    conteo7: c7,
    conteo30: conteo(de30),
    racha,
    suenoPromedio,
    kssPromedio,
    velocidadReciente,
    alertas: alertas.sort((a, b) => b.nivel - a.nivel),
  };
}

/** Rojos de los últimos 7 días sin ningún control asociado. */
export function rojosSinControl(evs: Evaluacion[], ctrls: Pick<Control, "evaluacion_id">[], ahora: number): Evaluacion[] {
  const conControl = new Set(ctrls.map((c) => c.evaluacion_id));
  return evs.filter((e) => e.nivel === 2 && e.fecha > ahora - 7 * DIA && !conControl.has(e.id));
}

export interface FilaEquipo {
  perfil: Perfil;
  resumen: ResumenPersona;
  hoy: Evaluacion | null;
  controlesAbiertos: number;
  prioridad: number; // para ordenar: primero lo que necesita atención
}

export interface Tablero {
  filas: FilaEquipo[];
  evaluadosHoy: number;
  pendientesHoy: number;
  porNivelHoy: [number, number, number];
  controlesAbiertos: number;
  conAlertas: number;
}

/** Estado del equipo: quién se evaluó en el turno, cómo salió y quién necesita seguimiento. */
export function tableroEquipo(personas: Perfil[], evs: Evaluacion[], ctrls: Control[], ahora: number): Tablero {
  const porUsuario = new Map<string, Evaluacion[]>();
  for (const e of evs) {
    if (!e.usuarioId) continue;
    const lista = porUsuario.get(e.usuarioId);
    if (lista) lista.push(e);
    else porUsuario.set(e.usuarioId, [e]);
  }
  const ctrlsPorUsuario = new Map<string, Control[]>();
  for (const c of ctrls) {
    const lista = ctrlsPorUsuario.get(c.usuario_id);
    if (lista) lista.push(c);
    else ctrlsPorUsuario.set(c.usuario_id, [c]);
  }
  const filas = personas
    .filter((p) => p.activo && p.rol === "usuario")
    .map((perfil) => {
      const propias = porUsuario.get(perfil.id) ?? [];
      const propiosCtrls = ctrlsPorUsuario.get(perfil.id) ?? [];
      const resumen = resumenPersona(propias, ahora, rojosSinControl(propias, propiosCtrls, ahora).length);
      const hoy = resumen.ultima && ahora - resumen.ultima.fecha < VENTANA_HOY ? resumen.ultima : null;
      const controlesAbiertos = propiosCtrls.filter((c) => c.estado === "abierto").length;
      const peorAlerta = Math.max(0, ...resumen.alertas.map((a) => a.nivel));
      // Rojo (20) > ámbar (10) > sin evaluar en el turno (5) > verde (0); luego alertas y controles abiertos.
      const prioridad = (hoy ? hoy.nivel * 10 : 5) + peorAlerta * 2 + Math.min(controlesAbiertos, 1);
      return { perfil, resumen, hoy, controlesAbiertos, prioridad };
    })
    .sort((a, b) => b.prioridad - a.prioridad || a.perfil.nombre.localeCompare(b.perfil.nombre));
  const hoy = filas.filter((f) => f.hoy);
  const porNivelHoy: [number, number, number] = [0, 0, 0];
  for (const f of hoy) porNivelHoy[f.hoy!.nivel as Nivel]++;
  return {
    filas,
    evaluadosHoy: hoy.length,
    pendientesHoy: filas.length - hoy.length,
    porNivelHoy,
    controlesAbiertos: ctrls.filter((c) => c.estado === "abierto").length,
    conAlertas: filas.filter((f) => f.resumen.alertas.length).length,
  };
}

export const TIPOS_CONTROL: Record<Control["tipo"], string> = {
  descanso: "Descanso antes de iniciar",
  reasignacion: "Reasignado a tarea no crítica",
  acompanamiento: "Trabajo acompañado",
  pausas: "Pausas programadas",
  reevaluacion: "Reevaluación",
  retiro: "Retiro del turno",
  otro: "Otro",
};
