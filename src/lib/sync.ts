// Envío de evaluaciones a Google Sheets mediante el Apps Script incluido (apps-script/Code.gs).
// También sube a Supabase lo que se evaluó sin conexión.
// Si no hay internet, quedan pendientes en el celular y se reintentan al volver la conexión.
import { plano } from "./export";
import { subirEvaluaciones } from "./nube";
import { cargarHistorial, marcarEnNube, marcarSincronizadas, pendientesNube } from "./store";
import type { Evaluacion } from "./types";

export async function enviar(url: string, evs: Evaluacion[], clave = ""): Promise<number> {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" }, // evita el preflight CORS de Apps Script
    body: JSON.stringify({ clave, registros: evs.map(plano) }),
  });
  const txt = await r.text();
  let res: { ok?: boolean; error?: string; agregadas?: number };
  try {
    res = JSON.parse(txt);
  } catch {
    throw new Error(`Apps Script no devolvió JSON (HTTP ${r.status}). Revisa que el acceso sea "Cualquier usuario".`);
  }
  if (!res.ok) throw new Error(res.error || "Error en Apps Script");
  return res.agregadas ?? evs.length;
}

let enCurso: Promise<{ enviadas: number; error?: string }> | null = null;

/** Envía todo lo pendiente. Devuelve cuántas se enviaron y el error, si hubo. */
export function sincronizarPendientes(url: string, clave = ""): Promise<{ enviadas: number; error?: string }> {
  if (!url || (typeof navigator !== "undefined" && !navigator.onLine)) return Promise.resolve({ enviadas: 0 });
  // Si ya hay un envío en curso, lo nuevo (la evaluación recién terminada) sale en otro justo después.
  if (enCurso) return enCurso.then((a) => sincronizarPendientes(url, clave).then((b) => ({ enviadas: a.enviadas + b.enviadas, error: b.error ?? a.error })));
  enCurso = (async () => {
    const pendientes = cargarHistorial().filter((e) => !e.sincronizado);
    if (!pendientes.length) return { enviadas: 0 };
    try {
      await enviar(url, pendientes, clave);
      marcarSincronizadas(pendientes.map((e) => e.id));
      return { enviadas: pendientes.length };
    } catch (e) {
      return { enviadas: 0, error: e instanceof Error ? e.message : String(e) };
    }
  })().finally(() => {
    enCurso = null;
  });
  return enCurso;
}

let nubeEnCurso: Promise<number> | null = null;

/** Sube a Supabase lo que esta cuenta evaluó sin internet. Devuelve cuántas subió. */
export function sincronizarNube(usuarioId: string): Promise<number> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return Promise.resolve(0);
  if (nubeEnCurso) return nubeEnCurso.then((a) => sincronizarNube(usuarioId).then((b) => a + b));
  nubeEnCurso = (async () => {
    const pendientes = pendientesNube(usuarioId);
    if (!pendientes.length) return 0;
    const subidas: string[] = [];
    try {
      await subirEvaluaciones(pendientes, usuarioId);
      subidas.push(...pendientes.map((e) => e.id));
    } catch (e) {
      // Una sola evaluación que la base rechace no debe bloquear para siempre a las demás: se sube una por una.
      if (pendientes.length < 2 || /Sin conexión/.test(String(e))) throw e;
      for (const p of pendientes) {
        try {
          await subirEvaluaciones([p], usuarioId);
          subidas.push(p.id);
        } catch (x) {
          console.warn(`No se pudo subir la evaluación ${p.id}:`, x);
        }
      }
    }
    if (subidas.length) marcarEnNube(subidas);
    return subidas.length;
  })()
    .catch(() => 0)
    .finally(() => {
      nubeEnCurso = null;
    });
  return nubeEnCurso;
}
