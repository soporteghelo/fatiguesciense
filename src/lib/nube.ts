// Acceso al servidor de la app. Hay dos, con las mismas funciones y las mismas reglas por rol:
//   · Supabase (nube-supabase.ts) — por defecto
//   · Google Apps Script + Sheets (nube-gas.ts) — compilando con VITE_BACKEND=appsscript
// El resto de la app solo importa de aquí.
import { BACKEND } from "./backend";
import * as gas from "./nube-gas";
import * as sb from "./nube-supabase";

const s = BACKEND === "appsscript" ? gas : sb;

export { aEvaluacion, perfilLocal, traducir, type Sesion } from "./nube-comun";

export const {
  sesionInicial,
  escucharSesion,
  ingresar,
  registrarse,
  recuperarClave,
  cambiarClave,
  restablecerClave,
  salir,
  cargarPerfil,
  marcarBienvenida,
  actualizarMiPerfil,
  subirEvaluaciones,
  descargarReferencias,
  evaluaciones,
  anotarEvaluacion,
  editarEvaluacion,
  borrarEvaluacion,
  reiniciarReferenciaNube,
  perfiles,
  editarPerfil,
  borrarPerfil,
  empresas,
  guardarEmpresa,
  guardarAjustesEmpresa,
  borrarEmpresa,
  controles,
  crearControl,
  editarControl,
  borrarControl,
  auditoria,
} = s;
