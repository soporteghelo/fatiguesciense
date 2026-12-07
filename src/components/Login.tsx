// Ingreso con DNI y contraseña (Apps Script) o correo y contraseña (Supabase), registro y modo invitado.
import { EQUIPO } from "@/lib/equipo";
import { Brain, LogIn, UserPlus, UserRound } from "lucide-react";
import { useState } from "react";
import { avisoConfiguracion, BACKEND, backendConfigurado } from "@/lib/backend";
import type { Invitado } from "@/lib/invitado";
import { cambiarClave, ingresar, recuperarClave, registrarse } from "@/lib/nube";
import FotoInvitado from "./FotoInvitado";
import { Boton, Campo, claseEntrada, Opcion, Tarjeta } from "./ui";

type Modo = "ingresar" | "registro" | "recuperar" | "invitado";

/** Llega aquí quien abre el enlace de "Olvidé mi contraseña": sin esta pantalla nunca podía escribir la nueva. */
export function NuevaClave({ onListo }: { onListo: () => void }) {
  const [clave, setClave] = useState("");
  const [repetir, setRepetir] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const listo = clave.length >= 6 && clave === repetir;
  const guardar = async () => {
    setOcupado(true);
    setError("");
    try {
      await cambiarClave(clave);
      onListo();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  };
  return (
    <div className="space-y-4 pt-10">
      <Tarjeta className="space-y-3">
        <p className="text-lg font-bold text-slate-900">Crea tu contraseña nueva</p>
        <Campo etiqueta="Contraseña nueva" ayuda="Mínimo 6 caracteres.">
          <input className={claseEntrada} type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="new-password" />
        </Campo>
        <Campo etiqueta="Repítela">
          <input className={claseEntrada} type="password" value={repetir} onChange={(e) => setRepetir(e.target.value)} autoComplete="new-password" onKeyDown={(e) => e.key === "Enter" && listo && guardar()} />
        </Campo>
        {repetir.length >= clave.length && clave !== repetir && <p className="text-sm text-red-700">Las contraseñas no coinciden.</p>}
        {error && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-800">{error}</p>}
      </Tarjeta>
      <Boton disabled={!listo || ocupado} onClick={guardar}>{ocupado ? "Un momento…" : "Guardar contraseña"}</Boton>
      <Boton tipo="fantasma" onClick={onListo}>Ahora no</Boton>
    </div>
  );
}

/** Con Apps Script se ingresa con DNI; con Supabase, con correo (su sistema de cuentas lo exige). */
const CON_DNI = BACKEND === "appsscript";
const dniValido = (x: string) => /^[0-9A-Za-z]{8,12}$/.test(x.trim());

export default function Login({ onInvitado }: { onInvitado: (i: Invitado) => void }) {
  const [modo, setModo] = useState<Modo>("ingresar");
  const [d, setD] = useState({ email: "", clave: "", nombre: "", dni: "", codigoEmpresa: "", cargo: "", area: "" });
  const [foto, setFoto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const set = (k: keyof typeof d) => (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.target.value });
  const setDni = (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, dni: e.target.value.replace(/\s/g, "") });
  const ir = (m: Modo) => { setModo(m); setError(""); setAviso(""); };

  const emailOk = /^\S+@\S+\.\S+$/.test(d.email.trim());
  const dniOk = dniValido(d.dni);
  const nombreOk = d.nombre.trim().length >= 3;
  const usuarioOk = CON_DNI ? dniOk : emailOk;
  const listo =
    modo === "recuperar" ? usuarioOk
    : modo === "ingresar" ? usuarioOk && d.clave.length >= 6
    : modo === "invitado" ? dniOk && nombreOk && !!foto
    // Registro: con DNI el correo es opcional (si se escribe, debe ser válido).
    : d.clave.length >= 6 && nombreOk && dniOk && (CON_DNI ? !d.email.trim() || emailOk : emailOk);

  const enviar = async () => {
    if (modo === "invitado") {
      onInvitado({ dni: d.dni.trim().toUpperCase(), nombre: d.nombre.trim(), foto });
      return;
    }
    setOcupado(true);
    setError("");
    setAviso("");
    try {
      if (modo === "ingresar") await ingresar(CON_DNI ? d.dni : d.email, d.clave);
      else if (modo === "recuperar") {
        await recuperarClave(CON_DNI ? d.dni : d.email);
        setAviso(CON_DNI
          ? "Si tu cuenta tiene un correo registrado, te enviamos un enlace para cambiar tu contraseña. Si no tiene correo, pide al administrador que te ponga una nueva."
          : "Te enviamos un correo para cambiar tu contraseña.");
      } else {
        const r = await registrarse(d);
        if (r.requiereConfirmar) {
          setAviso("Cuenta creada. Revisa tu correo y confirma tu cuenta para ingresar.");
          setModo("ingresar");
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="space-y-5 pt-4">
      <div className="fondo-noche flex items-center gap-3 rounded-3xl p-5 sombra-marca">
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-14 w-14 shrink-0" />
        <div>
          <p className="mb-1 inline-block rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-sky-400">Seguridad SSOMA</p>
          <p className="font-display text-2xl font-bold leading-tight text-white">Test de <span className="text-sky-400">Fatiga</span></p>
          <p className="text-sm text-slate-400">Evaluación y seguimiento de la fatiga antes del turno</p>
        </div>
      </div>

      {!backendConfigurado && <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{avisoConfiguracion}</div>}

      {modo !== "recuperar" && (
        <div className="grid grid-cols-3 gap-2">
          <Opcion activo={modo === "ingresar"} onClick={() => ir("ingresar")} className="px-1 text-sm">Ingresar</Opcion>
          <Opcion activo={modo === "registro"} onClick={() => ir("registro")} className="px-1 text-sm">Crear cuenta</Opcion>
          <Opcion activo={modo === "invitado"} onClick={() => ir("invitado")} className="px-1 text-sm">Invitado</Opcion>
        </div>
      )}

      <Tarjeta className="space-y-3">
        {modo === "recuperar" && <p className="text-sm text-slate-700">Escribe tu {CON_DNI ? "DNI" : "correo"} y te enviaremos un enlace para crear una contraseña nueva.</p>}
        {modo === "invitado" && (
          <p className="rounded-lg bg-slate-100 p-2 text-sm text-slate-700">
            Evalúate sin crear una cuenta. El resultado queda <b>solo en {EQUIPO.este}</b> y lo ve el supervisor en la pestaña <i>{EQUIPO.pestana}</i>.
          </p>
        )}
        {(modo === "registro" || modo === "invitado") && (
          <Campo etiqueta="Apellidos y nombres"><input className={claseEntrada} value={d.nombre} onChange={set("nombre")} autoComplete="name" placeholder="Ej. Quispe Mamani, Ana" /></Campo>
        )}
        {(CON_DNI || modo === "registro" || modo === "invitado") && (
          <Campo etiqueta="DNI o carné de extranjería">
            <input className={claseEntrada} value={d.dni} onChange={setDni} inputMode="numeric" maxLength={12} autoComplete="username" placeholder="8 dígitos"
              onKeyDown={(e) => e.key === "Enter" && listo && modo === "recuperar" && enviar()} />
          </Campo>
        )}
        {modo === "invitado" && (
          // Fuera de <Campo> (que es un <label>): dentro, cualquier toque en la zona activaba el primer botón.
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-700">Tu foto</p>
            <FotoInvitado foto={foto} onFoto={setFoto} />
            <p className="text-xs text-slate-500">Para que el supervisor sepa quién se evaluó.</p>
          </div>
        )}
        {(!CON_DNI || modo === "registro") && (
          <Campo etiqueta={CON_DNI ? "Correo (opcional)" : "Correo"} ayuda={CON_DNI ? "Solo sirve para recuperar tu contraseña si la olvidas." : undefined}>
            <input className={claseEntrada} type="email" value={d.email} onChange={set("email")} autoComplete="email" />
          </Campo>
        )}
        {(modo === "ingresar" || modo === "registro") && (
          <Campo etiqueta="Contraseña" ayuda={modo === "registro" ? "Mínimo 6 caracteres." : undefined}>
            <input className={claseEntrada} type="password" value={d.clave} onChange={set("clave")} autoComplete={modo === "registro" ? "new-password" : "current-password"} onKeyDown={(e) => e.key === "Enter" && listo && enviar()} />
          </Campo>
        )}
        {modo === "registro" && (
          <>
            <Campo etiqueta="Código de empresa" ayuda="Te lo da tu supervisor. Si no lo tienes, déjalo vacío: el administrador te asignará.">
              <input className={`${claseEntrada} uppercase`} value={d.codigoEmpresa} onChange={set("codigoEmpresa")} placeholder="Ej. MINA-NORTE" />
            </Campo>
            <div className="grid grid-cols-2 gap-3">
              <Campo etiqueta="Cargo"><input className={claseEntrada} value={d.cargo} onChange={set("cargo")} placeholder="Operador" /></Campo>
              <Campo etiqueta="Área"><input className={claseEntrada} value={d.area} onChange={set("area")} placeholder="Mina" /></Campo>
            </div>
          </>
        )}
        {error && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-800">{error}</p>}
        {aviso && <p className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800">{aviso}</p>}
      </Tarjeta>

      {/* El modo invitado no usa el servidor: funciona aunque no esté configurado o no haya internet. */}
      <Boton disabled={!listo || ocupado || (modo !== "invitado" && !backendConfigurado)} onClick={enviar}
        icono={modo === "registro" ? <UserPlus size={20} /> : modo === "invitado" ? <UserRound size={20} /> : <LogIn size={20} />}>
        {ocupado ? "Un momento…" : modo === "ingresar" ? "Ingresar" : modo === "registro" ? "Crear cuenta" : modo === "invitado" ? "Continuar como invitado" : "Enviar enlace"}
      </Boton>
      {modo === "invitado" && !listo && <p className="text-center text-xs text-slate-500">Completa tus apellidos y nombres, tu DNI y tómate la foto.</p>}
      {modo === "ingresar" && <Boton tipo="fantasma" onClick={() => ir("recuperar")}>Olvidé mi contraseña</Boton>}
      {modo === "recuperar" && <Boton tipo="fantasma" onClick={() => ir("ingresar")}>Volver</Boton>}

      <div className="flex items-start gap-2 rounded-xl bg-white p-3 text-xs text-slate-600 ring-1 ring-slate-200">
        <Brain size={16} className="mt-0.5 shrink-0 text-marca-700" />
        <span>
          {modo === "invitado"
            ? `Como invitado, tu resultado y tu foto quedan solo en ${EQUIPO.este}. El video de la cámara nunca se graba.`
            : `Tus resultados los ven tú y el supervisor de tu empresa. El video de la cámara nunca se graba ni sale del ${EQUIPO.nombre}.`}
        </span>
      </div>
    </div>
  );
}
