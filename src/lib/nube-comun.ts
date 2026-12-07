// Lo que comparten los dos servidores (Supabase y Apps Script): forma de las filas, perfil guardado
// en el celular y mensajes de error.
import { esReferencia, sesionRef } from "./referencia";
import type { Evaluacion, FilaEvaluacion, Perfil } from "./types";

/** Sesión abierta, sea cual sea el servidor. */
export interface Sesion {
  usuarioId: string;
}

export const PERFIL_LOCAL = "tf_perfil";

/** Mensajes de error más comunes, en castellano. */
export function traducir(m: string): string {
  if (/Invalid login credentials/i.test(m)) return "Correo o contraseña incorrectos.";
  if (/Email not confirmed/i.test(m)) return "Confirma tu correo: revisa el mensaje que te enviamos.";
  if (/User already registered/i.test(m)) return "Ya existe una cuenta con ese correo.";
  if (/Password should be at least/i.test(m)) return "La contraseña debe tener al menos 6 caracteres.";
  if (/Email address .* is invalid/i.test(m)) return "Ese correo no es válido: revisa que esté bien escrito y que su dominio exista.";
  if (/rate limit/i.test(m)) return "Demasiados intentos seguidos. Espera unos minutos y vuelve a intentar.";
  if (/duplicate key.*dni/i.test(m)) return "Ese DNI ya está registrado en otra cuenta.";
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return "Sin conexión con el servidor.";
  if (/row-level security|permission denied/i.test(m)) return "No tienes permiso para esta acción.";
  return m;
}

export function perfilLocal(): Perfil | null {
  try {
    return JSON.parse(localStorage.getItem(PERFIL_LOCAL) || "null");
  } catch {
    return null;
  }
}

/**
 * Perfil del usuario actual: lo pide al servidor y lo guarda; sin internet usa el último guardado.
 * `pedir` devuelve null si el servidor respondió que el perfil no existe.
 */
export async function perfilConRespaldo(usuarioId: string, pedir: () => Promise<Perfil | null>): Promise<Perfil> {
  let p: Perfil | null;
  try {
    p = await pedir();
  } catch (e) {
    const local = perfilLocal();
    if (local?.id === usuarioId) return local;
    throw e;
  }
  if (!p) {
    // El servidor respondió y el perfil no existe (lo borró el admin): antes quedaba "Cargando…" para siempre.
    localStorage.removeItem(PERFIL_LOCAL);
    throw new Error("Tu cuenta no tiene perfil. Pide al administrador que la revise.");
  }
  localStorage.setItem(PERFIL_LOCAL, JSON.stringify(p));
  return p;
}

/** Columnas de la tabla evaluaciones a partir de una evaluación del celular. */
export function fila(e: Evaluacion, usuarioId: string) {
  return {
    id: e.id,
    usuario_id: usuarioId,
    fecha: new Date(e.fecha).toISOString(),
    nivel: e.nivel,
    tarea_critica: e.turno.tareaCritica,
    kss: e.respuestas.kss,
    sueno24: e.sueno.sueno24,
    sueno48: e.sueno.sueno48,
    pvt_mediana: e.pvt ? e.pvt.medianaRt : null,
    pvt_velocidad: e.pvt ? e.pvt.velocidad : null,
    pvt_vs_referencia: e.pvt && e.lineaBase ? (e.pvt.velocidad / e.lineaBase.velocidad - 1) * 100 : null,
    perclos: e.rostro && e.rostro.calidad !== "insuficiente" ? e.rostro.perclos : null,
    familiarizacion: !!e.familiarizacion,
    datos: { ...e, enNube: true },
  };
}

/** Sesiones de referencia que salen de estas evaluaciones. */
export function referenciasDe(evs: Evaluacion[], usuarioId: string) {
  return evs.filter(esReferencia).map((e) => {
    const s = sesionRef(e);
    return { id: s.id, usuario_id: usuarioId, fecha: new Date(s.fecha).toISOString(), sesion: s };
  });
}

/** Evaluación completa desde una fila (las columnas editadas por el admin mandan sobre datos). */
export const aEvaluacion = (f: FilaEvaluacion): Evaluacion => ({
  ...f.datos,
  usuarioId: f.usuario_id,
  nivel: f.nivel,
  nota: f.nota,
  enNube: true,
  familiarizacion: f.familiarizacion,
  turno: { ...f.datos.turno, tareaCritica: f.tarea_critica },
  respuestas: { ...f.datos.respuestas, kss: f.kss ?? f.datos.respuestas.kss },
});
