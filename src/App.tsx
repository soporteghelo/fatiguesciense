// Acceso: Login (Supabase o Apps Script, ver lib/backend.ts) → Bienvenida la primera vez → Inicio según el rol.
// Flujo de la evaluación: Datos → Cámara (calibración, obligatoria) → Cuestionario (con la cámara midiendo)
//        → PVT-B (cámara prendida mostrando el rostro, sin analizar) → Resultado. Funciona sin internet y sube al servidor al reconectar.
import { Brain, CircleHelp, ClipboardList, Eye, LineChart, LogOut, ShieldCheck, Timer, UserCog, UserRound, Wifi, WifiOff } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NIVELES } from "@/config";
import Bienvenida from "./components/Bienvenida";
import Login, { NuevaClave } from "./components/Login";
import Seguimiento from "./components/Seguimiento";
import { CamaraFlotante, PanelDiagnostico, PantallaCamara } from "./components/Camara";
import Cuestionario from "./components/Cuestionario";
import Datos from "./components/Datos";
import PruebaPvt from "./components/PruebaPvt";
import Resultado from "./components/Resultado";
import { Boton, Encabezado, Tarjeta } from "./components/ui";
import type { EstadoVivo } from "./lib/face/analyzer";
import { MonitorRostro, precargarVision, type FaseMonitor } from "./lib/face/monitor";
import { EQUIPO, equipoDe, tipoEquipo } from "./lib/equipo";
import { evaluar } from "./lib/evaluar";
import { calcularPvt } from "./lib/pvt";
import { cortesPersonales, lapsoPersonal, lineaBase, sesionesReferencia } from "./lib/referencia";
import { aEvaluacion, actualizarMiPerfil, cargarPerfil, controles as cargarControles, descargarReferencias, escucharSesion, evaluaciones as cargarEvaluaciones, marcarBienvenida, perfilLocal, salir, sesionInicial, type Sesion } from "./lib/nube";
import { guardarFoto, guardarInvitado, invitadoActual, perfilInvitado, type Invitado } from "./lib/invitado";
import { agregarEvaluacion, cargarAjustes, cargarHistorial, cargarReferencias, cargarReinicios, fusionarReferencias } from "./lib/store";
import { sincronizarNube, sincronizarPendientes } from "./lib/sync";
import type { Ajustes, BasePvt, Control, Evaluacion, EventoPvt, Perfil, Respuestas, RostroResumen, Trabajador, Turno } from "./lib/types";

// Los paneles de supervisor y admin van en archivos aparte: el trabajador (la mayoría) no los descarga ni los analiza.
const Admin = lazy(() => import("./components/Admin"));
const PanelSupervisor = lazy(() => import("./components/PanelSupervisor"));

type Pantalla = "inicio" | "datos" | "camara" | "cuestionario" | "pvt" | "resultado" | "supervisor" | "seguimiento" | "admin" | "ayuda";

/**
 * Ancho de cada pantalla. En el celular todas ocupan la pantalla; en la computadora los paneles y el
 * resultado se abren en columnas, y los pasos de la evaluación quedan en una columna cómoda de leer.
 * --ancho lo usa la cámara flotante para quedar pegada al borde del contenido.
 */
const ANCHO: Record<Pantalla, string> = {
  inicio: "max-w-md md:max-w-2xl lg:max-w-5xl [--ancho:28rem] md:[--ancho:42rem] lg:[--ancho:64rem]",
  resultado: "max-w-md md:max-w-2xl lg:max-w-5xl [--ancho:28rem] md:[--ancho:42rem] lg:[--ancho:64rem]",
  supervisor: "max-w-md md:max-w-3xl lg:max-w-6xl [--ancho:28rem] md:[--ancho:48rem] lg:[--ancho:72rem]",
  admin: "max-w-md md:max-w-3xl lg:max-w-6xl [--ancho:28rem] md:[--ancho:48rem] lg:[--ancho:72rem]",
  seguimiento: "max-w-md md:max-w-3xl lg:max-w-5xl [--ancho:28rem] md:[--ancho:48rem] lg:[--ancho:64rem]",
  datos: "max-w-md md:max-w-xl [--ancho:28rem] md:[--ancho:36rem]",
  camara: "max-w-md md:max-w-xl [--ancho:28rem] md:[--ancho:36rem]",
  cuestionario: "max-w-md md:max-w-xl [--ancho:28rem] md:[--ancho:36rem]",
  pvt: "max-w-md md:max-w-xl [--ancho:28rem] md:[--ancho:36rem]",
  ayuda: "max-w-md md:max-w-2xl [--ancho:28rem] md:[--ancho:42rem]",
};

const vistaLocal = (id: string) => `tf_bienvenida_${id}`;

/** Celular/tableta o computadora: define cómo se responde el PVT y con qué referencia se compara. */
const EQUIPO_ACTUAL = tipoEquipo();

/** Puerta de acceso: sesión, perfil y bienvenida. */
export default function App() {
  const [sesion, setSesion] = useState<Sesion | null | undefined>(undefined);
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [error, setError] = useState("");
  const [recuperando, setRecuperando] = useState(false); // llegó con el enlace de "Olvidé mi contraseña"
  const [invitado, setInvitado] = useState<Invitado | null>(invitadoActual);
  const entrarInvitado = (i: Invitado | null) => {
    guardarInvitado(i);
    setInvitado(i);
  };

  useEffect(() => {
    const dejar = escucharSesion((s, recuperacion) => {
      if (recuperacion) setRecuperando(true);
      setSesion(s);
    });
    sesionInicial().then(setSesion, () => setSesion(null));
    return dejar;
  }, []);

  const usuarioId = sesion?.usuarioId;
  const recargarPerfil = useCallback(async () => {
    if (!usuarioId) return setPerfil(null);
    setError("");
    try {
      setPerfil(await cargarPerfil(usuarioId));
    } catch (e) {
      setPerfil(null); // si falla es que tampoco hay un perfil guardado que sirva
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [usuarioId]);
  useEffect(() => {
    const local = perfilLocal();
    if (usuarioId && local?.id === usuarioId) setPerfil(local);
    recargarPerfil();
  }, [usuarioId, recargarPerfil]);

  const marco = (hijo: React.ReactNode) => (
    <div className="mx-auto min-h-dvh max-w-md px-4 pb-10 md:max-w-lg" style={{ paddingTop: "max(16px, env(safe-area-inset-top))" }}>{hijo}</div>
  );

  if (sesion === undefined) return marco(<p className="pt-24 text-center text-sm text-slate-500">Cargando…</p>);
  // Invitado: sin cuenta ni servidor; todo queda en este celular.
  if (!sesion && invitado) return <Principal key={`inv-${invitado.dni}`} perfil={perfilInvitado(invitado)} invitado={invitado} onPerfil={() => {}} onSalirInvitado={() => entrarInvitado(null)} />;
  if (!sesion) return marco(<Login onInvitado={entrarInvitado} />);
  if (recuperando) return marco(<NuevaClave onListo={() => setRecuperando(false)} />);
  if (!perfil) {
    return marco(
      <div className="space-y-3 pt-16 text-center">
        <p className="text-sm text-slate-600">{error || "Cargando tu perfil…"}</p>
        {error && <Boton onClick={recargarPerfil}>Reintentar</Boton>}
        <Boton tipo="fantasma" onClick={salir}>Salir</Boton>
      </div>,
    );
  }
  if (!perfil.activo) {
    return marco(
      <div className="space-y-3 pt-16 text-center">
        <p className="font-semibold">Tu cuenta está desactivada.</p>
        <p className="text-sm text-slate-600">Consulta con el administrador de la app.</p>
        <Boton tipo="fantasma" onClick={salir}>Salir</Boton>
      </div>,
    );
  }
  if (!perfil.bienvenida_vista && !localStorage.getItem(vistaLocal(perfil.id))) {
    return marco(
      <Bienvenida rol={perfil.rol} nombre={perfil.nombre} onListo={() => {
        localStorage.setItem(vistaLocal(perfil.id), "1");
        setPerfil({ ...perfil, bienvenida_vista: true });
        marcarBienvenida(perfil.id).catch(() => {});
      }} />,
    );
  }
  return <Principal perfil={perfil} onPerfil={recargarPerfil} />;
}

/** Ajustes efectivos: los de la empresa (umbrales, prueba, cámara) sobre los del celular (latencia, Sheets). */
function mezclarAjustes(local: Ajustes, empresa: Partial<Ajustes> | null | undefined, nombreEmpresa?: string): Ajustes {
  const e = empresa ?? {};
  return {
    ...local,
    ...(e.pvtModo ? { pvtModo: e.pvtModo } : {}),
    ...(e.pvtSegundos ? { pvtSegundos: e.pvtSegundos } : {}),
    ...(e.lapsoMs ? { lapsoMs: e.lapsoMs } : {}),
    camara: true, // obligatoria: ni la empresa ni el celular la pueden apagar
    empresa: nombreEmpresa || local.empresa,
    umbrales: { ...local.umbrales, ...(e.umbrales ?? {}) },
  };
}

function Principal({ perfil, onPerfil, invitado, onSalirInvitado }: { perfil: Perfil; onPerfil: () => void; invitado?: Invitado; onSalirInvitado?: () => void }) {
  const [pantalla, setPantalla] = useState<Pantalla>("inicio");
  const [ajustesLocales, setAjustes] = useState<Ajustes>(cargarAjustes);
  const ajustes = useMemo(() => mezclarAjustes(ajustesLocales, perfil.empresa?.ajustes, perfil.empresa?.nombre), [ajustesLocales, perfil]);
  const [historial, setHistorial] = useState<Evaluacion[]>(cargarHistorial);
  const [referencias, setReferencias] = useState(cargarReferencias);
  const deCuenta: Trabajador = { nombre: perfil.nombre, dni: perfil.dni ?? "", empresa: perfil.empresa?.nombre ?? "", cargo: perfil.cargo, area: perfil.area, ...(invitado ? { invitado: true } : {}) };
  const [trabajador, setTrabajador] = useState<Trabajador | null>(deCuenta);
  const [turno, setTurno] = useState<Turno | null>(null);
  const [respuestas, setRespuestas] = useState<Respuestas | null>(null);
  const [rostro, setRostro] = useState<RostroResumen | null>(null);
  const [resultado, setResultado] = useState<Evaluacion | null>(null);
  const [enLinea, setEnLinea] = useState(typeof navigator === "undefined" ? true : navigator.onLine);

  const videoRef = useRef<HTMLVideoElement>(null);
  const monitor = useRef<MonitorRostro>(new MonitorRostro());
  const [fase, setFase] = useState<FaseMonitor>("apagado");
  const [vivo, setVivo] = useState<EstadoVivo | null>(null);
  const [progreso, setProgreso] = useState(0);
  const supervisa = perfil.rol === "supervisor" || perfil.rol === "admin";

  // Estado de la cámara → React
  useEffect(() => {
    const m = monitor.current;
    m.onCambio = () => setFase(m.fase);
    return () => m.detener();
  }, []);

  useEffect(() => {
    if (fase !== "cargando" && fase !== "calibrando" && fase !== "midiendo") return;
    const id = window.setInterval(() => {
      setVivo(monitor.current.vivo());
      setProgreso(monitor.current.progresoCalibracion);
    }, 250);
    return () => clearInterval(id);
  }, [fase]);

  // Calibración terminada: pasa solo al cuestionario.
  useEffect(() => {
    if (fase === "midiendo" && pantalla === "camara") {
      const id = window.setTimeout(() => setPantalla("cuestionario"), 900);
      return () => clearTimeout(id);
    }
  }, [fase, pantalla]);

  // Referencia personal guardada en la nube: sirve aunque cambie de celular.
  useEffect(() => {
    if (!perfil.dni || invitado) return; // el invitado no tiene nada en la nube
    descargarReferencias(perfil.id).then((s) => setReferencias(fusionarReferencias(perfil.dni!, s))).catch(() => {});
  }, [perfil.id, perfil.dni]);

  // Envío de pendientes (Supabase y Google Sheets) al iniciar y al recuperar internet.
  useEffect(() => {
    const sincronizar = () => {
      if (!invitado) sincronizarNube(perfil.id).then((n) => n && setHistorial(cargarHistorial()));
      sincronizarPendientes(cargarAjustes().urlAppsScript, cargarAjustes().claveSheets).then((r) => {
        if (r.enviadas) setHistorial(cargarHistorial());
      });
    };
    const on = () => {
      setEnLinea(true);
      sincronizar();
    };
    const off = () => setEnLinea(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    sincronizar();
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, [perfil.id]);

  // Motor de visión y modelo facial: se bajan en segundo plano para que la cámara sirva sin señal desde la primera vez.
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    const id = window.setTimeout(precargarVision, 4000);
    return () => clearTimeout(id);
  }, []);

  // Llaves obligatorias: en Chrome reciente scrollTo devuelve una promesa y React la tomaría como limpieza.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pantalla]);

  const irInicio = () => {
    monitor.current.detener();
    setPantalla("inicio");
  };

  const nueva = () => {
    setTrabajador(deCuenta);
    setRespuestas(null);
    setRostro(null);
    setResultado(null);
    setPantalla("datos");
  };

  const conDatos = (t: Trabajador, tu: Turno) => {
    setTrabajador(t);
    // Completa el perfil si faltaban datos (el DNI, una sola vez). El invitado no tiene perfil en el servidor.
    if (!invitado && (!perfil.dni || t.cargo !== perfil.cargo || t.area !== perfil.area)) {
      actualizarMiPerfil(perfil.id, { dni: perfil.dni ?? t.dni, nombre: t.nombre, cargo: t.cargo, area: t.area }).then(onPerfil).catch(() => {});
    }
    setTurno(tu);
    setPantalla("camara"); // la cámara es obligatoria
  };

  const conRespuestas = (r: Respuestas) => {
    setRespuestas(r);
    setRostro(monitor.current.cerrarMedicion()); // la cámara sigue prendida: el rostro se ve durante la prueba
    setPantalla("pvt");
  };

  // Con la cámara activa esta pantalla se redibuja 4 veces por segundo: lo costoso (leer el almacenamiento
  // y recalcular la referencia sobre todo el historial) se hace solo cuando cambian sus datos.
  const dni = trabajador?.dni;
  const { referenciaDesde, referenciasGuardadas, lb, sesionesRef } = useMemo(() => {
    if (!dni) return { referenciaDesde: 0, referenciasGuardadas: [], lb: null, sesionesRef: 0 };
    const referenciaDesde = Math.max(cargarReinicios()[dni] ?? 0, perfil.referencia_desde ? Date.parse(perfil.referencia_desde) : 0);
    const referenciasGuardadas = referencias[dni] ?? [];
    const opRef = { desde: referenciaDesde, guardadas: referenciasGuardadas, latenciaMs: ajustes.latenciaMs, lapsoMs: ajustes.lapsoMs, equipo: EQUIPO_ACTUAL };
    return { referenciaDesde, referenciasGuardadas, lb: lineaBase(historial, dni, opRef), sesionesRef: sesionesReferencia(historial, dni, opRef).length };
  }, [dni, perfil.referencia_desde, referencias, historial, ajustes.latenciaMs, ajustes.lapsoMs]);
  const referenciaPvt = useMemo(
    () => (lb ? { velocidad: lb.velocidad, lapso: lb.lapsoPersonal, caida: cortesPersonales(lb, ajustes.umbrales).ambar, medianaRt: lb.medianaRt, sesiones: lb.sesiones } : null),
    [lb, ajustes.umbrales],
  );
  // Adaptativa también mientras se forma la referencia, pero con un mínimo de 90 s (PVT_BA.minimoFormandoMs)
  // para que la sesión tenga datos suficientes: antes duraba 3 min fijos en las primeras evaluaciones.
  const adaptativo = ajustes.pvtModo === "adaptativo";

  const finalizar = (eventos: EventoPvt[] | null, duracionS = ajustes.pvtSegundos, pruebaBase: BasePvt | null = null, inicioPrueba = 0) => {
    const u = ajustes.umbrales;
    const calculado = eventos
      ? calcularPvt(eventos, {
          latenciaMs: ajustes.latenciaMs,
          // Con prueba base (sin referencia todavía), el umbral de lapso es el personal de hoy.
          lapsoMs: pruebaBase ? lapsoPersonal(pruebaBase.medianaRt, ajustes.lapsoMs) : ajustes.lapsoMs,
          base: pruebaBase,
          equipo: EQUIPO_ACTUAL,
          duracionS,
          adaptativo,
          maximoS: ajustes.pvtSegundos,
          cortes: { alta: u.pvtFallasAlta, media: u.pvtFallasMedia },
        })
      : null;
    // Ojos durante la prueba: cada lapso se cruza con lo que vio la cámara en ese momento.
    const ojos = calculado && eventos ? monitor.current.ojosDeLaPrueba(eventos, inicioPrueba, calculado.latenciaMs, calculado.lapsoMs) : null;
    const pvt = calculado && ojos ? { ...calculado, ojos } : calculado;
    monitor.current.detener(); // fin de la prueba: se apaga la cámara
    const base = evaluar({ trabajador: invitado ? { ...trabajador!, invitado: true } : trabajador!, turno: turno!, respuestas: respuestas!, pvt, rostro, historial, ajustes, referenciaDesde, referenciasGuardadas, equipo: EQUIPO_ACTUAL });
    // La evaluación del invitado no tiene usuarioId: así nunca se sube a la cuenta de nadie.
    const ev = invitado ? base : { ...base, usuarioId: perfil.id };
    if (invitado) guardarFoto(ev.id, invitado.foto);
    setHistorial(agregarEvaluacion(ev));
    if (!invitado) sincronizarNube(perfil.id).then((n) => n && setHistorial(cargarHistorial()));
    setReferencias(cargarReferencias());
    setResultado(ev);
    setPantalla("resultado");
    sincronizarPendientes(ajustes.urlAppsScript, ajustes.claveSheets).then((r) => {
      if (r.enviadas) {
        setHistorial(cargarHistorial());
        setResultado((x) => (x && x.id === ev.id ? { ...x, sincronizado: true } : x));
      }
    });
  };

  // Quien ya trae su referencia de la nube (cambió de celular) no es primerizo aunque este historial esté vacío.
  const primeraVez = !sesionesRef && !historial.some((e) => e.trabajador.dni === dni && e.pvt && equipoDe(e.pvt) === EQUIPO_ACTUAL);
  const camaraActiva = fase === "calibrando" || fase === "midiendo";
  const modoCamara =
    pantalla === "camara" && (fase === "cargando" || camaraActiva) ? "grande"
    : pantalla === "cuestionario" && camaraActiva ? "mini"
    : pantalla === "pvt" && (fase === "vista" || fase === "vigilando") ? "prueba"
    : "oculto";
  const pendientes = useMemo(() => historial.filter((e) => e.usuarioId === perfil.id && !e.enNube).length, [historial, perfil.id]);
  const cargandoPanel = <p className="pt-24 text-center text-sm text-slate-500">Cargando…</p>;

  return (
    <div className={`mx-auto min-h-dvh px-4 pb-10 md:px-6 ${ANCHO[pantalla]}`} style={{ paddingTop: "max(16px, env(safe-area-inset-top))" }}>
      <CamaraFlotante videoRef={videoRef} modo={modoCamara} fase={fase} vivo={vivo} progreso={progreso} />
      <PanelDiagnostico vivo={vivo} fase={fase} />

      {pantalla === "inicio" && (
        <Inicio
          perfil={perfil}
          invitado={invitado}
          onSalirInvitado={onSalirInvitado}
          enLinea={enLinea}
          pendientes={pendientes}
          ultimo={historial.find((e) => (invitado ? deInvitado(e, invitado.dni) : e.usuarioId === perfil.id))}
          onIniciar={nueva}
          onIr={setPantalla}
        />
      )}
      {pantalla === "datos" && <Datos inicial={trabajador} empresa={ajustes.empresa} bloqueado={!!perfil.dni} onAtras={irInicio} onListo={conDatos} />}
      {pantalla === "camara" && (
        <PantallaCamara
          fase={fase}
          vivo={vivo}
          error={monitor.current.error}
          onActivar={() => videoRef.current && monitor.current.iniciar(videoRef.current)}
          onCancelar={() => monitor.current.detener()}
          onAtras={() => setPantalla("datos")}
        />
      )}
      {pantalla === "cuestionario" && (
        <Cuestionario
          camaraActiva={fase === "midiendo"}
          segundosRostro={vivo?.segundosValidos ?? 0}
          onAtras={() => {
            monitor.current.detener();
            setPantalla("datos");
          }}
          onListo={conRespuestas}
        />
      )}
      {pantalla === "pvt" && (
        <PruebaPvt
          duracionS={ajustes.pvtSegundos}
          adaptativo={adaptativo}
          latenciaMs={ajustes.latenciaMs}
          lapsoMs={ajustes.lapsoMs}
          cortes={{ alta: ajustes.umbrales.pvtFallasAlta, media: ajustes.umbrales.pvtFallasMedia }}
          formando={!lb}
          referencia={referenciaPvt}
          sesionesRef={sesionesRef}
          primeraVez={primeraVez}
          onFin={finalizar}
          onComienza={() => monitor.current.vigilar()}
          onSale={() => monitor.current.dejarDeVigilar()}
          onOmitir={() => finalizar(null)}
        />
      )}
      {pantalla === "resultado" && resultado && (
        <Resultado
          ev={resultado}
          umbrales={ajustes.umbrales}
          simple={perfil.rol === "usuario"}
          acciones={
            <div className="grid grid-cols-2 gap-2">
              <Boton tipo="secundario" onClick={nueva}>Nueva evaluación</Boton>
              <Boton tipo="secundario" onClick={irInicio}>Inicio</Boton>
            </div>
          }
        />
      )}
      {pantalla === "supervisor" && supervisa && (
        <Suspense fallback={cargandoPanel}>
          <PanelSupervisor yo={perfil} ajustes={ajustesLocales} historial={historial} onAjustes={setAjustes} onHistorial={setHistorial} onSalir={() => { setReferencias(cargarReferencias()); onPerfil(); irInicio(); }} />
        </Suspense>
      )}
      {pantalla === "admin" && perfil.rol === "admin" && (
        <Suspense fallback={cargandoPanel}>
          <Admin yo={perfil} onSalir={() => { onPerfil(); irInicio(); }} />
        </Suspense>
      )}
      {pantalla === "seguimiento" && <MiSeguimiento perfil={perfil} invitado={invitado} locales={historial} umbrales={ajustes.umbrales} onSalir={irInicio} />}
      {pantalla === "ayuda" && <Bienvenida rol={perfil.rol} nombre={perfil.nombre} onListo={irInicio} />}
    </div>
  );
}

/** Evaluación hecha en modo invitado por este DNI. */
const deInvitado = (e: Evaluacion, dni: string) => !!e.trabajador.invitado && e.trabajador.dni === dni;

function Inicio({ perfil, invitado, onSalirInvitado, enLinea, pendientes, ultimo, onIniciar, onIr }: {
  perfil: Perfil;
  invitado?: Invitado;
  onSalirInvitado?: () => void;
  enLinea: boolean;
  pendientes: number;
  ultimo?: Evaluacion;
  onIniciar: () => void;
  onIr: (p: Pantalla) => void;
}) {
  const pasos = [
    { i: <UserRound size={20} />, t: "Tu turno", d: "20 s" },
    { i: <Eye size={20} />, t: "Calibración del rostro", d: "10 s" },
    { i: <ClipboardList size={20} />, t: "Sueño y somnolencia, con la cámara midiendo", d: "1–2 min" },
    { i: <Timer size={20} />, t: "Prueba de reacción PVT-B", d: "1–3 min" },
  ];
  const supervisa = perfil.rol === "supervisor" || perfil.rol === "admin";
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          {invitado
            ? <img src={invitado.foto} alt="" className="h-11 w-11 rounded-full object-cover ring-2 ring-marca-100" />
            : <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-11 w-11" />}
          <div className="min-w-0">
            <p className="truncate text-lg font-extrabold leading-tight text-marca-900">{perfil.nombre || "Test de Fatiga"}</p>
            <p className="truncate text-xs text-slate-500">
              {invitado ? `Invitado · DNI ${invitado.dni}` : `${perfil.rol === "usuario" ? "" : `${perfil.rol === "admin" ? "Administrador" : "Supervisor"} · `}${perfil.empresa?.nombre || "Sin empresa asignada"}`}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <span className={`flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold ${enLinea ? "bg-emerald-50 text-emerald-700" : "bg-slate-200 text-slate-600"}`}>
            {enLinea ? <Wifi size={14} /> : <WifiOff size={14} />}
          </span>
          <button type="button" aria-label="Cerrar sesión" className="rounded-lg p-2 text-slate-600 active:bg-slate-200"
            onClick={() => {
              if (invitado) { if (confirm(`¿Salir del modo invitado? Tus resultados quedan guardados en ${EQUIPO.este}.`)) onSalirInvitado?.(); }
              else if (confirm("¿Cerrar sesión? Las evaluaciones pendientes se subirán cuando vuelvas a ingresar.")) salir();
            }}><LogOut size={20} /></button>
        </div>
      </div>

      <div className="space-y-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
      <div className="space-y-5">
      <div className="rounded-2xl bg-gradient-to-br from-marca-900 to-marca-700 p-5 text-white shadow-md lg:p-7">
        <Brain size={34} className="opacity-90" />
        <p className="mt-2 text-2xl font-extrabold leading-tight">¿Estás en condiciones de iniciar tu turno?</p>
        <p className="mt-1 text-sm text-blue-100">Evaluación de 3 a 5 minutos basada en tu sueño, tu somnolencia, tu tiempo de reacción y los signos de tu rostro.</p>
      </div>

      <Tarjeta className="space-y-3">
        {pasos.map((p, n) => (
          <div key={n} className="flex items-center gap-3">
            <div className="rounded-xl bg-marca-50 p-2 text-marca-700">{p.i}</div>
            <p className="flex-1 text-[15px] text-slate-800">{p.t}</p>
            <span className="text-xs text-slate-500">{p.d}</span>
          </div>
        ))}
      </Tarjeta>
      </div>

      <div className="space-y-5">
      <Boton onClick={onIniciar} className="py-4 text-lg">Iniciar evaluación</Boton>
      <div className="grid grid-cols-2 gap-2">
        <Boton tipo="secundario" onClick={() => onIr("seguimiento")} icono={<LineChart size={18} />}>Mi seguimiento</Boton>
        <Boton tipo="secundario" onClick={() => onIr("ayuda")} icono={<CircleHelp size={18} />}>Cómo funciona</Boton>
      </div>
      {supervisa && <Boton tipo="secundario" onClick={() => onIr("supervisor")} icono={<ShieldCheck size={18} />}>Panel del supervisor</Boton>}
      {perfil.rol === "admin" && <Boton tipo="secundario" onClick={() => onIr("admin")} icono={<UserCog size={18} />}>Administración</Boton>}

      <div className="flex items-start gap-2 rounded-xl bg-white p-3 text-xs text-slate-600 ring-1 ring-slate-200">
        <ShieldCheck size={16} className="mt-0.5 shrink-0 text-emerald-600" />
        <span>El video no se graba ni sale de {EQUIPO.este}. Funciona sin internet; los resultados se envían cuando hay conexión.</span>
      </div>

      <p className="text-center text-xs text-slate-500">
        {ultimo ? `Tu última evaluación: ${NIVELES[ultimo.nivel].corto} · ${new Date(ultimo.fecha).toLocaleDateString("es-PE")}` : `Aún no tienes evaluaciones en ${EQUIPO.este}`}
        {pendientes > 0 && ` · ${pendientes} por subir`}
      </p>
      </div>
      </div>
    </div>
  );
}

/** Seguimiento propio: evaluaciones de la nube y las del celular aún sin subir. */
function MiSeguimiento({ perfil, invitado, locales, umbrales, onSalir }: { perfil: Perfil; invitado?: Invitado; locales: Evaluacion[]; umbrales: Ajustes["umbrales"]; onSalir: () => void }) {
  const [nube, setNube] = useState<Evaluacion[]>([]);
  const [ctrls, setCtrls] = useState<Control[]>([]);
  const [aviso, setAviso] = useState(invitado ? `Como invitado, se muestran tus evaluaciones de ${EQUIPO.este}.` : "");
  const [sel, setSel] = useState<Evaluacion | null>(null);
  useEffect(() => {
    if (invitado) return;
    Promise.all([cargarEvaluaciones({ usuarioId: perfil.id, limite: 200 }), cargarControles({ usuarioId: perfil.id })])
      .then(([e, c]) => { setNube(e.map(aEvaluacion)); setCtrls(c); })
      .catch(() => setAviso(`Sin conexión: se muestran solo las evaluaciones de ${EQUIPO.este}.`));
  }, [perfil.id]);
  const todas = useMemo(() => {
    const m = new Map<string, Evaluacion>();
    for (const e of locales) if (invitado ? deInvitado(e, invitado.dni) : e.usuarioId === perfil.id) m.set(e.id, e);
    for (const e of nube) m.set(e.id, e);
    return [...m.values()];
  }, [locales, nube, perfil.id, invitado]);
  if (sel) return <div><Encabezado titulo="Evaluación" onAtras={() => setSel(null)} /><Resultado ev={sel} umbrales={umbrales} simple={perfil.rol === "usuario"} acciones={<Boton tipo="fantasma" onClick={() => setSel(null)}>Volver</Boton>} /></div>;
  return (
    <div className="space-y-3">
      <Encabezado titulo="Mi seguimiento" subtitulo="Tu fatiga en el tiempo" onAtras={onSalir} />
      {aviso && <p className="rounded-xl bg-slate-100 p-2 text-sm text-slate-600">{aviso}</p>}
      <Seguimiento evs={todas} controles={ctrls} onAbrir={setSel} />
    </div>
  );
}
