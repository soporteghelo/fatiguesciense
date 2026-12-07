// Cliente de Supabase. La URL y la clave pública (anon) vienen de .env (ver .env.example).
// La seguridad no depende de esta clave: cada tabla tiene RLS según el rol (supabase/migrations).
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const clave = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigurado = !!(url && clave);

export const supabase = createClient(url || "https://sin-configurar.supabase.co", clave || "sin-configurar", {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: "tf_sesion" },
});
