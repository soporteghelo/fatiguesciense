// Qué servidor usa la app, elegido al compilar (ver .env.example):
//   VITE_BACKEND=supabase (por defecto)  → Supabase (VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY)
//   VITE_BACKEND=appsscript              → Google Apps Script + Sheets (VITE_APPS_SCRIPT_URL)
const elegido = String(import.meta.env.VITE_BACKEND || "supabase").toLowerCase();

export const BACKEND: "supabase" | "appsscript" = elegido === "appsscript" || elegido === "apps-script" ? "appsscript" : "supabase";

export const URL_APPS_SCRIPT = String(import.meta.env.VITE_APPS_SCRIPT_URL || "").trim();

const supabaseListo = !!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);

export const backendConfigurado = BACKEND === "appsscript" ? !!URL_APPS_SCRIPT : supabaseListo;

/** Aviso del login cuando falta configurar el servidor. */
export const avisoConfiguracion =
  BACKEND === "appsscript"
    ? "Falta la dirección del Apps Script: pon VITE_APPS_SCRIPT_URL (la URL /exec de la implementación) en .env y vuelve a compilar."
    : "Falta configurar Supabase: copia .env.example como .env con la URL y la clave pública de tu proyecto y vuelve a compilar.";
