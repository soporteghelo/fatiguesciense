// Cliente del servidor Apps Script (apps-script-backend/Code.gs).
// Una sola puerta: POST {accion, token, datos} en texto plano (sin preflight CORS).
// La sesión es una ficha firmada por el servidor que se guarda en el celular y se renueva sola.
import { URL_APPS_SCRIPT } from "./backend";

const CLAVE_SESION = "tf_sesion_gas";
const ESPERA_MS = 60_000; // Apps Script puede tardar en "despertar"
const REINTENTOS_OCUPADO = 2;

export interface SesionGas {
  token: string;
  usuario: { id: string; email: string };
}

let actual: SesionGas | null = leer();
const oyentes = new Set<(s: SesionGas | null) => void>();

function leer(): SesionGas | null {
  try {
    const s = JSON.parse(localStorage.getItem(CLAVE_SESION) || "null");
    return s?.token && s?.usuario?.id ? s : null;
  } catch {
    return null;
  }
}

export const sesionGas = () => actual;

/** Guarda (o borra, con null) la sesión. `avisar` en false: solo se renovó la ficha, la persona es la misma. */
export function guardarSesionGas(s: SesionGas | null, avisar = true) {
  actual = s;
  if (s) localStorage.setItem(CLAVE_SESION, JSON.stringify(s));
  else localStorage.removeItem(CLAVE_SESION);
  if (avisar) oyentes.forEach((fn) => fn(s));
}

export function escucharSesionGas(fn: (s: SesionGas | null) => void): () => void {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}

/** Otra pestaña ingresó o salió: esta se entera. */
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== CLAVE_SESION) return;
    const antes = actual?.usuario.id;
    actual = leer();
    if (actual?.usuario.id !== antes) oyentes.forEach((fn) => fn(actual));
  });
}

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Llama a una acción del servidor. Lanza Error con un mensaje para mostrar. */
export async function llamar<T = unknown>(accion: string, datos: object = {}, intento = 0): Promise<T> {
  if (!URL_APPS_SCRIPT) throw new Error("Falta configurar la dirección del Apps Script (VITE_APPS_SCRIPT_URL).");
  const ctrl = new AbortController();
  const reloj = setTimeout(() => ctrl.abort(), ESPERA_MS);
  let texto: string;
  let estado = 0;
  try {
    const r = await fetch(URL_APPS_SCRIPT, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ accion, token: actual?.token, datos }),
      signal: ctrl.signal,
      redirect: "follow",
    });
    estado = r.status;
    texto = await r.text();
  } catch {
    throw new Error(ctrl.signal.aborted ? "El servidor tardó demasiado en responder. Intenta otra vez." : "Sin conexión con el servidor.");
  } finally {
    clearTimeout(reloj);
  }
  let res: { ok: boolean; datos?: T; error?: string; codigo?: string; token?: string };
  try {
    res = JSON.parse(texto);
  } catch {
    throw new Error(`Apps Script no devolvió JSON (HTTP ${estado}). Revisa que la implementación tenga acceso "Cualquier usuario".`);
  }
  // Renovación deslizante de la ficha: la persona sigue siendo la misma.
  if (res.token && actual) guardarSesionGas({ ...actual, token: res.token }, false);
  if (res.ok) return res.datos as T;
  if (res.codigo === "ocupado" && intento < REINTENTOS_OCUPADO) {
    await pausa(1500 * (intento + 1));
    return llamar<T>(accion, datos, intento + 1);
  }
  // La ficha venció, se cambió la contraseña o se borró la cuenta: vuelve al login.
  if (res.codigo === "sesion" && actual) guardarSesionGas(null);
  throw new Error(res.error || "Error en el servidor.");
}
