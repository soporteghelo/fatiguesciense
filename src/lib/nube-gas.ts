// Servidor Google Apps Script + Sheets (apps-script-backend/Code.gs). Mismas funciones que
// nube-supabase.ts; los permisos de cada rol los aplica el script con las reglas de las políticas RLS.
import { escucharSesionGas, guardarSesionGas, llamar, sesionGas, type SesionGas } from "./gas";
import { fila, PERFIL_LOCAL, perfilConRespaldo, referenciasDe, type Sesion } from "./nube-comun";
import type { Ajustes, Control, Empresa, Evaluacion, FilaEvaluacion, Perfil, RegistroAuditoria, SesionRef } from "./types";

const aSesion = (s: SesionGas | null): Sesion | null => (s ? { usuarioId: s.usuario.id } : null);

// ---------- Sesión ----------

let recuperando = false;

/**
 * Sesión guardada en el celular. Si la app se abrió con el enlace del correo (?recuperar=…),
 * lo canjea por una sesión y avisa que hay que crear la contraseña nueva.
 */
export async function sesionInicial(): Promise<Sesion | null> {
  const url = new URL(location.href);
  const ficha = url.searchParams.get("recuperar");
  if (ficha) {
    url.searchParams.delete("recuperar");
    history.replaceState(null, "", url.pathname + url.search + url.hash); // que no quede en el historial
    try {
      const s = await llamar<SesionGas>("canjear_recuperacion", { token: ficha });
      recuperando = true;
      guardarSesionGas(s);
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e));
    } finally {
      recuperando = false;
    }
  }
  return aSesion(sesionGas());
}

export function escucharSesion(fn: (s: Sesion | null, recuperacion: boolean) => void): () => void {
  return escucharSesionGas((s) => fn(aSesion(s), recuperando));
}

/** Con Apps Script se ingresa con el DNI (un texto con @ se toma como correo, por compatibilidad). */
const usuario = (u: string) => (u.includes("@") ? { email: u.trim() } : { dni: u.replace(/\s/g, "").toUpperCase() });

export async function ingresar(dniOCorreo: string, clave: string) {
  guardarSesionGas(await llamar<SesionGas>("ingresar", { ...usuario(dniOCorreo), clave }));
}

/** El correo es opcional: solo sirve para "Olvidé mi contraseña". */
export async function registrarse(d: { email: string; clave: string; nombre: string; dni: string; codigoEmpresa: string; cargo: string; area: string }) {
  const s = await llamar<SesionGas>("registrarse", {
    email: d.email.trim() || undefined,
    clave: d.clave,
    nombre: d.nombre.trim(),
    dni: d.dni.trim().toUpperCase(),
    codigo_empresa: d.codigoEmpresa.trim().toUpperCase(),
    cargo: d.cargo.trim(),
    area: d.area.trim(),
  });
  guardarSesionGas(s);
  return { requiereConfirmar: false };
}

export async function recuperarClave(dniOCorreo: string) {
  await llamar("recuperar_clave", usuario(dniOCorreo));
}

/** Solo admin: contraseña nueva para otra persona (quien no tiene correo para recuperarla). */
export async function restablecerClave(id: string, clave: string) {
  await llamar("restablecer_clave", { id, clave });
}

/** La ficha nueva llega con la respuesta (las demás sesiones quedan cerradas). */
export async function cambiarClave(clave: string) {
  await llamar("cambiar_clave", { clave });
}

export async function salir() {
  localStorage.removeItem(PERFIL_LOCAL);
  guardarSesionGas(null);
}

// ---------- Perfil ----------

export function cargarPerfil(usuarioId: string): Promise<Perfil> {
  return perfilConRespaldo(usuarioId, () => llamar<Perfil | null>("perfil"));
}

export async function marcarBienvenida(_usuarioId: string) {
  await llamar("marcar_bienvenida");
}

export async function actualizarMiPerfil(_usuarioId: string, d: Partial<Pick<Perfil, "nombre" | "dni" | "cargo" | "area">>) {
  await llamar("actualizar_mi_perfil", d);
}

// ---------- Evaluaciones y referencias ----------

/** Por tandas: cada evaluación con cámara pesa unos KB y Apps Script responde mejor a pedidos chicos. */
const TANDA = 25;

export async function subirEvaluaciones(evs: Evaluacion[], usuarioId: string) {
  for (let i = 0; i < evs.length; i += TANDA) {
    const parte = evs.slice(i, i + TANDA);
    await llamar("subir_evaluaciones", { filas: parte.map((e) => fila(e, usuarioId)), referencias: referenciasDe(parte, usuarioId) });
  }
}

export function descargarReferencias(usuarioId: string): Promise<SesionRef[]> {
  return llamar<SesionRef[]>("referencias", { usuario_id: usuarioId, limite: 10 });
}

export function evaluaciones(f: { usuarioId?: string; desde?: Date; hasta?: Date; nivel?: number; limite?: number } = {}): Promise<FilaEvaluacion[]> {
  return llamar<FilaEvaluacion[]>("evaluaciones", {
    usuario_id: f.usuarioId,
    desde: f.desde?.toISOString(),
    hasta: f.hasta?.toISOString(),
    nivel: f.nivel,
    limite: f.limite ?? 500,
  });
}

export async function anotarEvaluacion(id: string, nota: string) {
  await llamar("anotar_evaluacion", { id, nota });
}

export async function editarEvaluacion(id: string, cambios: Partial<Pick<FilaEvaluacion, "nivel" | "nota" | "tarea_critica" | "kss" | "familiarizacion">>) {
  await llamar("editar_evaluacion", { id, cambios });
}

export async function borrarEvaluacion(id: string) {
  await llamar("borrar_evaluacion", { id });
}

export async function reiniciarReferenciaNube(usuarioId: string) {
  await llamar("reiniciar_referencia", { usuario_id: usuarioId });
}

// ---------- Personas ----------

export function perfiles(): Promise<Perfil[]> {
  return llamar<Perfil[]>("perfiles");
}

export async function editarPerfil(id: string, cambios: Partial<Omit<Perfil, "id" | "empresa">>) {
  await llamar("editar_perfil", { id, cambios });
}

/** Solo admin. Borra la persona, su acceso y todos sus datos. */
export async function borrarPerfil(id: string) {
  await llamar("borrar_perfil", { id });
}

// ---------- Empresas ----------

export function empresas(): Promise<Empresa[]> {
  return llamar<Empresa[]>("empresas");
}

export async function guardarEmpresa(e: Partial<Empresa> & { nombre: string; codigo: string }) {
  await llamar("guardar_empresa", { id: e.id, nombre: e.nombre.trim(), codigo: e.codigo.trim().toUpperCase(), ...(e.ajustes !== undefined ? { ajustes: e.ajustes } : {}) });
}

export async function guardarAjustesEmpresa(id: string, ajustes: Partial<Ajustes> | null) {
  await llamar("guardar_empresa", { id, ajustes });
}

export async function borrarEmpresa(id: string) {
  await llamar("borrar_empresa", { id });
}

// ---------- Controles ----------

export function controles(f: { usuarioId?: string; estado?: Control["estado"]; limite?: number } = {}): Promise<Control[]> {
  return llamar<Control[]>("controles", { usuario_id: f.usuarioId, estado: f.estado, limite: f.limite ?? 300 });
}

export async function crearControl(c: Pick<Control, "usuario_id" | "tipo" | "detalle"> & { evaluacion_id?: string | null; reevaluar_en?: string | null }) {
  await llamar("crear_control", c);
}

export async function editarControl(id: string, cambios: Partial<Pick<Control, "tipo" | "detalle" | "estado" | "reevaluar_en">>) {
  await llamar("editar_control", { id, cambios });
}

export async function borrarControl(id: string) {
  await llamar("borrar_control", { id });
}

// ---------- Auditoría (solo admin) ----------

export function auditoria(limite = 200): Promise<RegistroAuditoria[]> {
  return llamar<RegistroAuditoria[]>("auditoria", { limite });
}
