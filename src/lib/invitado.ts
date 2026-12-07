// Modo invitado: evaluarse sin cuenta, con DNI, apellidos y nombres y una foto.
// Todo queda SOLO en este celular: el historial (pestaña "Celular" del supervisor) y, si está
// configurado, la copia a Google Sheets. Nada se sube al servidor ni a la cuenta de otra persona.
import type { Perfil } from "./types";

export interface Invitado {
  dni: string;
  nombre: string;
  foto: string; // data:image/jpeg;base64,… (reducida)
}

const CLAVE = "tf_invitado";
const FOTOS = "tf_fotos_invitados"; // id de evaluación → foto, aparte del historial
const MAX_FOTOS = 100; // ~8 KB cada una: el historial (localStorage, ~5 MB) no se llena con fotos
export const ID_INVITADO = "invitado";

export function invitadoActual(): Invitado | null {
  try {
    const i = JSON.parse(localStorage.getItem(CLAVE) || "null");
    return i?.dni && i?.nombre && i?.foto ? i : null;
  } catch {
    return null;
  }
}

export function guardarInvitado(i: Invitado | null) {
  if (i) localStorage.setItem(CLAVE, JSON.stringify(i));
  else localStorage.removeItem(CLAVE);
}

/** Perfil de mentira para la pantalla principal: rol usuario, sin empresa ni nube. */
export function perfilInvitado(i: Invitado): Perfil {
  return {
    id: ID_INVITADO,
    email: null,
    nombre: i.nombre,
    dni: i.dni,
    rol: "usuario",
    empresa_id: null,
    cargo: "",
    area: "",
    activo: true,
    bienvenida_vista: true,
    referencia_desde: null,
  };
}

/** Foto de la evaluación de un invitado (null si no tiene o ya se descartó por antigua). */
export function fotoDe(idEvaluacion: string): string | null {
  try {
    return (JSON.parse(localStorage.getItem(FOTOS) || "{}") as Record<string, string>)[idEvaluacion] ?? null;
  } catch {
    return null;
  }
}

/** Guarda la foto junto a la evaluación. Se conservan las últimas MAX_FOTOS. */
export function guardarFoto(idEvaluacion: string, foto: string) {
  let todas: Record<string, string> = {};
  try {
    todas = JSON.parse(localStorage.getItem(FOTOS) || "{}");
  } catch {
    /* empieza de cero */
  }
  todas[idEvaluacion] = foto;
  let ids = Object.keys(todas); // en orden de inserción: las primeras son las más antiguas
  while (ids.length > MAX_FOTOS) delete todas[ids.shift()!];
  for (;;) {
    try {
      localStorage.setItem(FOTOS, JSON.stringify(todas));
      return;
    } catch {
      ids = Object.keys(todas);
      if (ids.length <= 1) return; // sin espacio: la evaluación queda igual, sin foto
      delete todas[ids[0]];
    }
  }
}

/**
 * Reduce la foto a 240 px por lado (recorte cuadrado al centro) en JPEG: ~8 KB en vez de varios MB.
 * Alcanza para reconocer a la persona en el historial.
 */
export function reducirFoto(archivo: Blob, lado = 240): Promise<string> {
  return new Promise((ok, mal) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => {
      const m = Math.min(img.naturalWidth, img.naturalHeight);
      const c = document.createElement("canvas");
      c.width = c.height = lado;
      const ctx = c.getContext("2d");
      if (!ctx) return mal(new Error("No se pudo procesar la foto."));
      ctx.drawImage(img, (img.naturalWidth - m) / 2, (img.naturalHeight - m) / 2, m, m, 0, 0, lado, lado);
      URL.revokeObjectURL(url);
      ok(c.toDataURL("image/jpeg", 0.72));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      mal(new Error("Ese archivo no es una foto válida."));
    };
    img.src = url;
  });
}
