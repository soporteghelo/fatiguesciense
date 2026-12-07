// Servidor Supabase: sesión, perfiles, evaluaciones, referencias, controles y administración.
// Qué filas ve cada rol lo decide la base (RLS), así que las mismas consultas sirven al supervisor
// (solo su empresa) y al admin (todo).
import { fila, PERFIL_LOCAL, perfilConRespaldo, referenciasDe, traducir, type Sesion } from "./nube-comun";
import { supabase } from "./supabase";
import type { Ajustes, Control, Empresa, Evaluacion, FilaEvaluacion, Perfil, RegistroAuditoria, SesionRef } from "./types";

function revisar<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(traducir(r.error.message));
  return r.data;
}

// ---------- Sesión ----------

export async function sesionInicial(): Promise<Sesion | null> {
  const { data } = await supabase.auth.getSession();
  return data.session ? { usuarioId: data.session.user.id } : null;
}

/** Avisa cada cambio de sesión; `recuperacion` es true al llegar con el enlace de "Olvidé mi contraseña". */
export function escucharSesion(fn: (s: Sesion | null, recuperacion: boolean) => void): () => void {
  const { data } = supabase.auth.onAuthStateChange((evento, s) => fn(s ? { usuarioId: s.user.id } : null, evento === "PASSWORD_RECOVERY"));
  return () => data.subscription.unsubscribe();
}

export async function ingresar(email: string, clave: string) {
  revisar(await supabase.auth.signInWithPassword({ email: email.trim(), password: clave }));
}

export async function registrarse(d: { email: string; clave: string; nombre: string; dni: string; codigoEmpresa: string; cargo: string; area: string }) {
  const r = revisar(
    await supabase.auth.signUp({
      email: d.email.trim(),
      password: d.clave,
      options: { data: { nombre: d.nombre.trim(), dni: d.dni.trim().toUpperCase(), codigo_empresa: d.codigoEmpresa.trim().toUpperCase(), cargo: d.cargo.trim(), area: d.area.trim() } },
    }),
  );
  return { requiereConfirmar: !r.session };
}

export async function recuperarClave(email: string) {
  revisar(await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin }));
}

export async function cambiarClave(clave: string) {
  revisar(await supabase.auth.updateUser({ password: clave }));
}

/** Con Supabase la contraseña de otra persona se cambia en el panel (Authentication → Users). */
export async function restablecerClave(_id: string, _clave: string): Promise<void> {
  throw new Error("Con Supabase, cambia la contraseña desde el panel de Supabase → Authentication → Users.");
}

export async function salir() {
  localStorage.removeItem(PERFIL_LOCAL);
  await supabase.auth.signOut();
}

// ---------- Perfil ----------

const COLUMNAS_PERFIL = "*, empresa:empresas(id, nombre, codigo, ajustes)";

/** Perfil del usuario actual. Sin internet usa el último guardado en el celular. */
export function cargarPerfil(usuarioId: string): Promise<Perfil> {
  return perfilConRespaldo(usuarioId, async () => revisar(await supabase.from("perfiles").select(COLUMNAS_PERFIL).eq("id", usuarioId).maybeSingle()) as Perfil | null);
}

export async function marcarBienvenida(usuarioId: string) {
  await supabase.from("perfiles").update({ bienvenida_vista: true }).eq("id", usuarioId);
}

export async function actualizarMiPerfil(usuarioId: string, d: Partial<Pick<Perfil, "nombre" | "dni" | "cargo" | "area">>) {
  revisar(await supabase.from("perfiles").update(d).eq("id", usuarioId));
}

// ---------- Evaluaciones y referencias ----------

/** Sube evaluaciones del usuario (sin duplicar) y las que forman su referencia. */
export async function subirEvaluaciones(evs: Evaluacion[], usuarioId: string) {
  if (!evs.length) return;
  revisar(await supabase.from("evaluaciones").upsert(evs.map((e) => fila(e, usuarioId)), { onConflict: "id", ignoreDuplicates: true }));
  const refs = referenciasDe(evs, usuarioId);
  if (refs.length) revisar(await supabase.from("referencias").upsert(refs, { onConflict: "id", ignoreDuplicates: true }));
}

/** Referencia personal guardada en la nube (sirve al cambiar de celular). */
export async function descargarReferencias(usuarioId: string): Promise<SesionRef[]> {
  const r = revisar(await supabase.from("referencias").select("sesion").eq("usuario_id", usuarioId).order("fecha", { ascending: false }).limit(10));
  return (r as { sesion: SesionRef }[]).map((x) => x.sesion);
}

/** Supabase entrega como máximo 1000 filas por respuesta (max_rows): más que eso se pide por páginas. */
const PAGINA = 1000;

export async function evaluaciones(f: { usuarioId?: string; desde?: Date; hasta?: Date; nivel?: number; limite?: number } = {}): Promise<FilaEvaluacion[]> {
  const limite = f.limite ?? 500;
  const filas: FilaEvaluacion[] = [];
  while (filas.length < limite) {
    const n = Math.min(PAGINA, limite - filas.length);
    let q = supabase.from("evaluaciones").select("*").order("fecha", { ascending: false }).order("id").range(filas.length, filas.length + n - 1);
    if (f.usuarioId) q = q.eq("usuario_id", f.usuarioId);
    if (f.desde) q = q.gte("fecha", f.desde.toISOString());
    if (f.hasta) q = q.lt("fecha", f.hasta.toISOString());
    if (f.nivel !== undefined) q = q.eq("nivel", f.nivel);
    const pagina = revisar(await q) as FilaEvaluacion[];
    filas.push(...pagina);
    if (pagina.length < n) break; // no hay más (supone max_rows ≥ PAGINA, el valor por defecto de Supabase)
  }
  return filas;
}

export async function anotarEvaluacion(id: string, nota: string) {
  revisar(await supabase.from("evaluaciones").update({ nota }).eq("id", id));
}

/** Solo admin (la base rechaza a los demás). */
export async function editarEvaluacion(id: string, cambios: Partial<Pick<FilaEvaluacion, "nivel" | "nota" | "tarea_critica" | "kss" | "familiarizacion">>) {
  revisar(await supabase.from("evaluaciones").update(cambios).eq("id", id));
}

export async function borrarEvaluacion(id: string) {
  revisar(await supabase.from("evaluaciones").delete().eq("id", id));
}

export async function reiniciarReferenciaNube(usuarioId: string) {
  revisar(await supabase.rpc("reiniciar_referencia", { p_usuario: usuarioId }));
}

// ---------- Personas ----------

export async function perfiles(): Promise<Perfil[]> {
  return revisar(await supabase.from("perfiles").select(COLUMNAS_PERFIL).order("nombre")) as Perfil[];
}

/** Solo admin: edita cualquier dato del perfil (rol, empresa, estado…). */
export async function editarPerfil(id: string, cambios: Partial<Omit<Perfil, "id" | "empresa">>) {
  revisar(await supabase.from("perfiles").update(cambios).eq("id", id));
}

/** Solo admin. Borra el perfil y sus datos; la cuenta de acceso se elimina en Supabase → Authentication. */
export async function borrarPerfil(id: string) {
  revisar(await supabase.from("perfiles").delete().eq("id", id));
}

// ---------- Empresas ----------

export async function empresas(): Promise<Empresa[]> {
  return revisar(await supabase.from("empresas").select("*").order("nombre")) as Empresa[];
}

export async function guardarEmpresa(e: Partial<Empresa> & { nombre: string; codigo: string }) {
  const d = { nombre: e.nombre.trim(), codigo: e.codigo.trim().toUpperCase(), ...(e.ajustes !== undefined ? { ajustes: e.ajustes } : {}) };
  if (e.id) revisar(await supabase.from("empresas").update(d).eq("id", e.id));
  else revisar(await supabase.from("empresas").insert(d));
}

export async function guardarAjustesEmpresa(id: string, ajustes: Partial<Ajustes> | null) {
  revisar(await supabase.from("empresas").update({ ajustes }).eq("id", id));
}

export async function borrarEmpresa(id: string) {
  revisar(await supabase.from("empresas").delete().eq("id", id));
}

// ---------- Controles ----------

export async function controles(f: { usuarioId?: string; estado?: Control["estado"]; limite?: number } = {}): Promise<Control[]> {
  let q = supabase.from("controles").select("*").order("creado_en", { ascending: false }).limit(f.limite ?? 300);
  if (f.usuarioId) q = q.eq("usuario_id", f.usuarioId);
  if (f.estado) q = q.eq("estado", f.estado);
  return revisar(await q) as Control[];
}

export async function crearControl(c: Pick<Control, "usuario_id" | "tipo" | "detalle"> & { evaluacion_id?: string | null; reevaluar_en?: string | null }) {
  revisar(await supabase.from("controles").insert(c));
}

export async function editarControl(id: string, cambios: Partial<Pick<Control, "tipo" | "detalle" | "estado" | "reevaluar_en">>) {
  const extra = cambios.estado === "cerrado" ? { cerrado_en: new Date().toISOString() } : cambios.estado === "abierto" ? { cerrado_en: null } : {};
  revisar(await supabase.from("controles").update({ ...cambios, ...extra }).eq("id", id));
}

export async function borrarControl(id: string) {
  revisar(await supabase.from("controles").delete().eq("id", id));
}

// ---------- Auditoría (solo admin) ----------

export async function auditoria(limite = 200): Promise<RegistroAuditoria[]> {
  return revisar(await supabase.from("auditoria").select("*").order("fecha", { ascending: false }).limit(limite)) as RegistroAuditoria[];
}
