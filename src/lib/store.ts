// Persistencia local (este celular). Solo se guardan resultados numéricos, nunca imágenes.
import { AJUSTES_INICIALES, LS, REFERENCIA } from "@/config";
import { esReferencia, sesionRef } from "./referencia";
import type { Ajustes, Evaluacion, SesionRef, Trabajador } from "./types";

const MAX_HISTORIAL = 300;

function leer<T>(clave: string, defecto: T): T {
  try {
    const v = localStorage.getItem(clave);
    return v ? (JSON.parse(v) as T) : defecto;
  } catch {
    return defecto;
  }
}

function escribir(clave: string, valor: unknown): boolean {
  try {
    localStorage.setItem(clave, JSON.stringify(valor));
    return true;
  } catch {
    return false;
  }
}

export function cargarAjustes(): Ajustes {
  const a = leer<Partial<Ajustes>>(LS.ajustes, {});
  return { ...AJUSTES_INICIALES, ...a, umbrales: { ...AJUSTES_INICIALES.umbrales, ...(a.umbrales || {}) } };
}

export const guardarAjustes = (a: Ajustes) => escribir(LS.ajustes, a);

export const cargarHistorial = (): Evaluacion[] => leer<Evaluacion[]>(LS.historial, []);

export function guardarHistorial(h: Evaluacion[]): Evaluacion[] {
  // Las que aún no subieron a la nube nunca se recortan: el celular tiene la única copia.
  const pendiente = (e: Evaluacion) => !!e.usuarioId && !e.enNube;
  const pendientes = h.filter(pendiente).length;
  const recortar = (maximo: number) => {
    let cupo = Math.max(0, maximo - pendientes);
    return h.filter((e) => pendiente(e) || cupo-- > 0);
  };
  let maximo = MAX_HISTORIAL;
  let lista = recortar(maximo);
  // Si el almacenamiento se llena, se sueltan las más antiguas que ya están en la nube.
  while (!escribir(LS.historial, lista) && maximo > 20) {
    maximo = Math.floor(maximo * 0.8);
    lista = recortar(maximo);
  }
  return lista;
}

export function agregarEvaluacion(e: Evaluacion): Evaluacion[] {
  registrarReferencia(e);
  return guardarHistorial([e, ...cargarHistorial().filter((x) => x.id !== e.id)]);
}

// ---------- Referencias personales ----------
// Se guardan aparte del historial (que se recorta a 300 evaluaciones): en un celular compartido por
// muchos trabajadores, el historial dura pocos días y la referencia de cada uno se perdería.

type Referencias = Record<string, SesionRef[]>;

function agregarSesion(todas: Referencias, e: Evaluacion) {
  const dni = e.trabajador.dni;
  todas[dni] = [sesionRef(e), ...(todas[dni] ?? []).filter((s) => s.id !== e.id)]
    .sort((a, b) => b.fecha - a.fecha)
    .slice(0, REFERENCIA.maximo);
}

/** Referencias por DNI. La primera vez se arman con las evaluaciones que ya estaban en el historial. */
export function cargarReferencias(): Referencias {
  const r = leer<Referencias | null>(LS.referencias, null);
  if (r) return r;
  const todas: Referencias = {};
  for (const e of [...cargarHistorial()].reverse()) if (esReferencia(e)) agregarSesion(todas, e);
  escribir(LS.referencias, todas);
  return todas;
}

function registrarReferencia(e: Evaluacion) {
  if (!esReferencia(e)) return;
  const todas = cargarReferencias();
  agregarSesion(todas, e);
  escribir(LS.referencias, todas);
}

export function marcarSincronizadas(ids: string[]): Evaluacion[] {
  const s = new Set(ids);
  return guardarHistorial(cargarHistorial().map((e) => (s.has(e.id) ? { ...e, sincronizado: true } : e)));
}

export const borrarHistorial = () => guardarHistorial([]);

/** Reinicios de referencia personal por DNI (fecha desde la que se vuelve a construir). */
export const cargarReinicios = (): Record<string, number> => leer<Record<string, number>>(LS.reinicios, {});
export function reiniciarReferencia(dni: string): Record<string, number> {
  const r = { ...cargarReinicios(), [dni]: Date.now() };
  escribir(LS.reinicios, r);
  const todas = cargarReferencias();
  delete todas[dni];
  escribir(LS.referencias, todas);
  return r;
}

export const cargarUltimoTrabajador = (): Trabajador | null => leer<Trabajador | null>(LS.ultimoTrabajador, null);
export const guardarUltimoTrabajador = (t: Trabajador) => escribir(LS.ultimoTrabajador, t);

/** Une la referencia descargada de la nube con la del celular (al cambiar de equipo no se pierde). */
export function fusionarReferencias(dni: string, sesiones: SesionRef[]) {
  if (!sesiones.length) return cargarReferencias();
  const todas = cargarReferencias();
  const mapa = new Map((todas[dni] ?? []).map((s) => [s.id, s]));
  for (const s of sesiones) mapa.set(s.id, s);
  todas[dni] = [...mapa.values()].sort((a, b) => b.fecha - a.fecha).slice(0, REFERENCIA.maximo);
  escribir(LS.referencias, todas);
  return todas;
}

/** Evaluaciones de esta cuenta que aún no están en Supabase. */
export const pendientesNube = (usuarioId: string) => cargarHistorial().filter((e) => e.usuarioId === usuarioId && !e.enNube);

export function marcarEnNube(ids: string[]): Evaluacion[] {
  const s = new Set(ids);
  return guardarHistorial(cargarHistorial().map((e) => (s.has(e.id) ? { ...e, enNube: true } : e)));
}
