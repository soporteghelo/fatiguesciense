// Panel del supervisor (también lo usa el admin, que supervisa todas las empresas).
// Hoy: estado del turno. Equipo: seguimiento por trabajador. Controles: qué se hizo ante cada
// ámbar o rojo. Ajustes: umbrales de la empresa. Este celular: historial local, CSV y Google Sheets.
import { ClipboardCheck, LayoutDashboard, Monitor, RefreshCw, RotateCcw, Settings, Smartphone, Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AJUSTES_INICIALES, errorAjustes, NIVELES } from "@/config";
import { horaTexto } from "@/lib/decision";
import { EQUIPO, ES_PC } from "@/lib/equipo";
import { aEvaluacion, anotarEvaluacion, controles as cargarControles, crearControl, editarControl, empresas as cargarEmpresas, evaluaciones as cargarEvaluaciones, guardarAjustesEmpresa, perfiles as cargarPerfiles, reiniciarReferenciaNube } from "@/lib/nube";
import { tableroEquipo, TIPOS_CONTROL, VENTANA_HOY } from "@/lib/seguimiento";
import type { Ajustes, Control, Empresa, Evaluacion, Perfil, TipoControl, Umbrales } from "@/lib/types";
import Resultado from "./Resultado";
import Seguimiento from "./Seguimiento";
import Supervisor, { CAMPOS_UMBRAL } from "./Supervisor";
import { Boton, Campo, claseEntrada, Encabezado, Opcion, Punto, Tarjeta } from "./ui";

type Pestana = "hoy" | "equipo" | "controles" | "ajustes" | "celular";
const DIA = 86_400_000;

export default function PanelSupervisor({ yo, ajustes, historial, onAjustes, onHistorial, onSalir }: {
  yo: Perfil;
  ajustes: Ajustes;
  historial: Evaluacion[];
  onAjustes: (a: Ajustes) => void;
  onHistorial: (h: Evaluacion[]) => void;
  onSalir: () => void;
}) {
  const [pestana, setPestana] = useState<Pestana>("hoy");
  const [gente, setGente] = useState<Perfil[]>([]);
  const [evs, setEvs] = useState<Evaluacion[]>([]);
  const [ctrls, setCtrls] = useState<Control[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [persona, setPersona] = useState<Perfil | null>(null);
  const [evSel, setEvSel] = useState<Evaluacion | null>(null);
  const [ahora, setAhora] = useState(Date.now());

  const recargar = useCallback(async () => {
    setCargando(true);
    setError("");
    try {
      const [p, e, c] = await Promise.all([cargarPerfiles(), cargarEvaluaciones({ desde: new Date(Date.now() - 60 * DIA), limite: 2000 }), cargarControles()]);
      setGente(p);
      setEvs(e.map(aEvaluacion));
      setCtrls(c);
      setAhora(Date.now());
    } catch (x) {
      setError(x instanceof Error ? x.message : String(x));
    } finally {
      setCargando(false);
    }
  }, []);
  useEffect(() => { recargar(); }, [recargar]);

  const tablero = useMemo(() => tableroEquipo(gente, evs, ctrls, ahora), [gente, evs, ctrls, ahora]);
  const nombre = (id: string | null) => gente.find((p) => p.id === id)?.nombre ?? "—";

  if (evSel) {
    return (
      <FichaEvaluacion ev={evSel} persona={gente.find((p) => p.id === evSel.usuarioId) ?? null} ctrls={ctrls} umbrales={ajustes.umbrales}
        onAtras={() => setEvSel(null)} onCambio={recargar} />
    );
  }
  if (persona) {
    return (
      <FichaTrabajador persona={persona} evs={evs.filter((e) => e.usuarioId === persona.id)} ctrls={ctrls.filter((c) => c.usuario_id === persona.id)} ahora={ahora}
        onAtras={() => setPersona(null)} onAbrir={setEvSel} onCambio={recargar} />
    );
  }

  const pestanas: [Pestana, string, React.ReactNode][] = [
    ["hoy", "Hoy", <LayoutDashboard size={18} />],
    ["equipo", "Equipo", <Users size={18} />],
    ["controles", "Controles", <ClipboardCheck size={18} />],
    ["ajustes", "Ajustes", <Settings size={18} />],
    ["celular", EQUIPO.pestana, ES_PC ? <Monitor size={18} /> : <Smartphone size={18} />],
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between">
        <Encabezado titulo={yo.rol === "admin" ? "Supervisión (todas las empresas)" : "Panel del supervisor"} subtitulo={yo.empresa?.nombre ?? (yo.rol === "admin" ? undefined : "Sin empresa asignada")} onAtras={onSalir} />
        <button type="button" onClick={recargar} aria-label="Actualizar" className="rounded-lg p-2 text-marca-700 hover:bg-slate-100 active:bg-slate-200"><RefreshCw size={20} className={cargando ? "animate-spin" : ""} /></button>
      </div>
      <div className="grid grid-cols-5 gap-1.5 md:gap-2 lg:max-w-3xl">
        {pestanas.map(([k, t, i]) => (
          <Opcion key={k} activo={pestana === k} onClick={() => setPestana(k)} className="px-0.5 text-[11px] md:text-sm"><span className="flex flex-col items-center gap-0.5 md:flex-row md:justify-center md:gap-2">{i}{t}</span></Opcion>
        ))}
      </div>
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {yo.rol === "supervisor" && !yo.empresa_id && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Tu cuenta no tiene empresa asignada: pide al administrador que te asigne una para ver a tu equipo.</p>}

      {pestana === "hoy" && (
        <div className="space-y-3">
          <div className="space-y-3 lg:grid lg:grid-cols-[2fr_3fr_2fr] lg:gap-3 lg:space-y-0">
          <div className="grid grid-cols-2 gap-2">
            <Indicador titulo="Evaluados en el turno" valor={`${tablero.evaluadosHoy} de ${tablero.filas.length}`} />
            <Indicador titulo="Sin evaluarse" valor={String(tablero.pendientesHoy)} />
          </div>
          <div className="grid grid-cols-3 gap-2">
            {tablero.porNivelHoy.map((n, i) => (
              <div key={i} className="rounded-xl bg-white p-3 ring-1 ring-slate-200">
                <div className="flex items-center gap-1.5"><Punto nivel={i as 0 | 1 | 2} /><span className="text-xs font-semibold text-slate-600">{NIVELES[i].corto}</span></div>
                <p className="cifras text-2xl font-bold">{n}</p>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Indicador titulo="Controles abiertos" valor={String(tablero.controlesAbiertos)} />
            <Indicador titulo="Con alertas" valor={String(tablero.conAlertas)} />
          </div>
          </div>
          <p className="text-xs text-slate-500">"En el turno" = evaluación en las últimas {VENTANA_HOY / 3_600_000} h. Primero aparece quien necesita atención.</p>
          <ListaEquipo filas={tablero.filas.filter((f) => f.hoy?.nivel || f.resumen.alertas.length || !f.hoy)} onSel={setPersona} vacio="Todo el equipo está evaluado y en verde." />
        </div>
      )}

      {pestana === "equipo" && <Equipo filas={tablero.filas} onSel={setPersona} />}

      {pestana === "controles" && (
        <ListaControles ctrls={ctrls} nombre={nombre} onCambio={recargar} onAbrirEv={(id) => { const e = evs.find((x) => x.id === id); if (e) setEvSel(e); }} />
      )}

      {pestana === "ajustes" && <div className="lg:max-w-3xl"><AjustesEmpresa yo={yo} /></div>}

      {pestana === "celular" && (
        <div className="lg:max-w-3xl"><Supervisor sinPin ajustes={ajustes} historial={historial} onAjustes={onAjustes} onHistorial={onHistorial} onSalir={onSalir} /></div>
      )}
    </div>
  );
}

function Indicador({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200">
      <p className="text-xs font-semibold text-slate-600">{titulo}</p>
      <p className="cifras text-2xl font-bold">{valor}</p>
    </div>
  );
}

type Fila = ReturnType<typeof tableroEquipo>["filas"][number];

function ListaEquipo({ filas, onSel, vacio }: { filas: Fila[]; onSel: (p: Perfil) => void; vacio: string }) {
  return (
    <div className="grid gap-2 lg:grid-cols-2">
      {filas.map((f) => (
        <button key={f.perfil.id} type="button" onClick={() => onSel(f.perfil)} className="flex w-full items-start gap-3 rounded-xl bg-white p-3 text-left ring-1 ring-slate-200 hover:bg-slate-50 hover:ring-marca-500 active:bg-slate-50">
          <div className="pt-1.5"><Punto nivel={f.hoy ? f.hoy.nivel : null} /></div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{f.perfil.nombre || f.perfil.email}</p>
            <p className="text-xs text-slate-500">
              {f.hoy ? `${NIVELES[f.hoy.nivel].corto} a las ${horaTexto(f.hoy.fecha)}` : f.resumen.ultima ? `Sin evaluar en el turno · última hace ${f.resumen.diasSinEvaluar} d` : "Nunca se ha evaluado"}
              {f.perfil.area ? ` · ${f.perfil.area}` : ""}
            </p>
            {f.resumen.alertas.slice(0, 2).map((a) => (
              <p key={a.clave} className={`text-xs ${a.nivel === 2 ? "text-red-700" : "text-amber-700"}`}>• {a.texto}</p>
            ))}
          </div>
          {f.controlesAbiertos > 0 && <span className="shrink-0 rounded-full bg-marca-50 px-2 py-0.5 text-[11px] font-semibold text-marca-700">{f.controlesAbiertos} control</span>}
        </button>
      ))}
      {!filas.length && <p className="py-6 text-center text-sm text-slate-500 lg:col-span-2">{vacio}</p>}
    </div>
  );
}

function Equipo({ filas, onSel }: { filas: Fila[]; onSel: (p: Perfil) => void }) {
  const [q, setQ] = useState("");
  const [soloAlertas, setSoloAlertas] = useState(false);
  const k = q.trim().toLowerCase();
  const lista = filas.filter((f) => (!soloAlertas || f.resumen.alertas.length) && (!k || `${f.perfil.nombre} ${f.perfil.dni} ${f.perfil.area} ${f.perfil.cargo}`.toLowerCase().includes(k)));
  return (
    <div className="space-y-3">
      <input className={`${claseEntrada} lg:max-w-xl`} placeholder="Buscar por nombre, DNI, área o cargo" value={q} onChange={(e) => setQ(e.target.value)} />
      <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" className="h-5 w-5 accent-marca-700" checked={soloAlertas} onChange={(e) => setSoloAlertas(e.target.checked)} />Solo con alertas de seguimiento</label>
      <ListaEquipo filas={lista} onSel={onSel} vacio="No hay trabajadores con ese filtro." />
    </div>
  );
}

function FichaTrabajador({ persona, evs, ctrls, ahora, onAtras, onAbrir, onCambio }: {
  persona: Perfil;
  evs: Evaluacion[];
  ctrls: Control[];
  ahora: number;
  onAtras: () => void;
  onAbrir: (e: Evaluacion) => void;
  onCambio: () => void;
}) {
  const [msg, setMsg] = useState("");
  const ultimaRef = [...evs].sort((a, b) => b.fecha - a.fecha).find((e) => e.lineaBase)?.lineaBase ?? null;
  const reiniciar = async () => {
    if (!confirm(`¿Reiniciar la referencia de ${persona.nombre}? Se volverá a construir con sus próximas evaluaciones.`)) return;
    try {
      await reiniciarReferenciaNube(persona.id);
      setMsg("Referencia reiniciada.");
      onCambio();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div className="space-y-3">
      <Encabezado titulo={persona.nombre || persona.email || "Trabajador"} subtitulo={`DNI ${persona.dni ?? "—"}${persona.cargo ? ` · ${persona.cargo}` : ""}${persona.area ? ` · ${persona.area}` : ""}`} onAtras={onAtras} />
      <div className="space-y-3 lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start lg:gap-4 lg:space-y-0">
      <div className="space-y-3">
      <Tarjeta className="space-y-2">
        <p className="text-sm font-bold uppercase tracking-wide text-slate-500">Referencia personal</p>
        {ultimaRef ? (
          <p className="text-sm text-slate-700">Mediana habitual <b>{Math.round(ultimaRef.medianaRt)} ms</b> · variación ±{(ultimaRef.cvVelocidad * 100).toFixed(1).replace(".", ",")} % · {ultimaRef.sesiones} evaluaciones</p>
        ) : (
          <p className="text-sm text-slate-600">Aún en formación (práctica + 3 evaluaciones en buenas condiciones).</p>
        )}
        {ultimaRef?.avisos?.map((a) => <p key={a} className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">{a}</p>)}
        {persona.referencia_desde && <p className="text-xs text-slate-500">Reiniciada el {new Date(persona.referencia_desde).toLocaleDateString("es-PE")}</p>}
        <button type="button" className="flex items-center gap-1 text-sm font-semibold text-marca-700" onClick={reiniciar}><RotateCcw size={15} />Reiniciar referencia</button>
        {msg && <p className="text-sm text-slate-600">{msg}</p>}
      </Tarjeta>
      <NuevoControl usuarioId={persona.id} onListo={onCambio} />
      {ctrls.length > 0 && (
        <Tarjeta className="space-y-2">
          <p className="text-sm font-bold uppercase tracking-wide text-slate-500">Controles</p>
          {ctrls.map((c) => <FilaControl key={c.id} c={c} onCambio={onCambio} />)}
        </Tarjeta>
      )}
      </div>
      <Seguimiento evs={evs} controles={ctrls} ahora={ahora} onAbrir={onAbrir} />
      </div>
    </div>
  );
}

function FichaEvaluacion({ ev, persona, ctrls, umbrales, onAtras, onCambio }: {
  ev: Evaluacion;
  persona: Perfil | null;
  ctrls: Control[];
  umbrales: Umbrales;
  onAtras: () => void;
  onCambio: () => void;
}) {
  const [nota, setNota] = useState(ev.nota ?? "");
  const [msg, setMsg] = useState("");
  const propios = ctrls.filter((c) => c.evaluacion_id === ev.id);
  const guardarNota = async () => {
    try {
      await anotarEvaluacion(ev.id, nota.trim());
      setMsg("Nota guardada.");
      onCambio();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div className="space-y-3">
      <Encabezado titulo="Evaluación" subtitulo={persona?.nombre ?? ev.trabajador.nombre} onAtras={onAtras} />
      <div className="space-y-3 lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-4 lg:space-y-0">
      <div className="space-y-3">
      {ev.nivel > 0 && !propios.length && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-900">Resultado {NIVELES[ev.nivel].corto.toLowerCase()} sin control registrado. Registra qué se hizo.</p>}
      {ev.usuarioId && <NuevoControl usuarioId={ev.usuarioId} evaluacionId={ev.id} onListo={onCambio} abierto={ev.nivel > 0 && !propios.length} />}
      {propios.map((c) => <Tarjeta key={c.id}><FilaControl c={c} onCambio={onCambio} /></Tarjeta>)}
      <Tarjeta className="space-y-2">
        <Campo etiqueta="Nota del supervisor"><textarea className={`${claseEntrada} min-h-20`} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej. Conversé con el trabajador; durmió mal por un familiar enfermo." /></Campo>
        <Boton tipo="secundario" disabled={!nota.trim()} onClick={guardarNota}>Guardar nota</Boton>
        {msg && <p className="text-sm text-slate-600">{msg}</p>}
      </Tarjeta>
      </div>
      {/* La nota ya se edita arriba: no se repite dentro del resultado. */}
      <Resultado ev={{ ...ev, nota: null }} umbrales={umbrales} acciones={<Boton tipo="fantasma" onClick={onAtras}>Volver</Boton>} />
      </div>
    </div>
  );
}

function NuevoControl({ usuarioId, evaluacionId = null, onListo, abierto = false }: { usuarioId: string; evaluacionId?: string | null; onListo: () => void; abierto?: boolean }) {
  const [ver, setVer] = useState(abierto);
  const [tipo, setTipo] = useState<TipoControl>("descanso");
  const [detalle, setDetalle] = useState("");
  const [reevaluar, setReevaluar] = useState("");
  const [error, setError] = useState("");
  if (!ver) return <Boton tipo="secundario" onClick={() => setVer(true)} icono={<ClipboardCheck size={18} />}>Registrar control</Boton>;
  const guardar = async () => {
    try {
      await crearControl({ usuario_id: usuarioId, evaluacion_id: evaluacionId, tipo, detalle: detalle.trim(), reevaluar_en: reevaluar ? new Date(reevaluar).toISOString() : null });
      setVer(false);
      setDetalle("");
      onListo();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <Tarjeta className="space-y-3">
      <p className="text-sm font-bold uppercase tracking-wide text-slate-500">Nuevo control</p>
      <div className="grid grid-cols-2 gap-2">
        {(Object.keys(TIPOS_CONTROL) as TipoControl[]).map((t) => <Opcion key={t} activo={tipo === t} onClick={() => setTipo(t)} className="text-sm">{TIPOS_CONTROL[t]}</Opcion>)}
      </div>
      <Campo etiqueta="Detalle"><textarea className={`${claseEntrada} min-h-20`} value={detalle} onChange={(e) => setDetalle(e.target.value)} placeholder="Qué se hizo y por qué" /></Campo>
      <Campo etiqueta="Reevaluar (opcional)"><input type="datetime-local" className={claseEntrada} value={reevaluar} onChange={(e) => setReevaluar(e.target.value)} /></Campo>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="grid grid-cols-2 gap-2">
        <Boton tipo="secundario" onClick={() => setVer(false)}>Cancelar</Boton>
        <Boton onClick={guardar}>Guardar</Boton>
      </div>
    </Tarjeta>
  );
}

function FilaControl({ c, onCambio, nombre, onAbrirEv }: { c: Control; onCambio: () => void; nombre?: string; onAbrirEv?: () => void }) {
  const cambiar = async () => {
    try {
      await editarControl(c.id, { estado: c.estado === "abierto" ? "cerrado" : "abierto" });
      onCambio();
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e));
    }
  };
  const vencido = c.estado === "abierto" && c.reevaluar_en && new Date(c.reevaluar_en).getTime() < Date.now();
  return (
    <div className="space-y-1 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {nombre && <p className="truncate font-semibold">{nombre}</p>}
          <p className="font-semibold text-slate-800">{TIPOS_CONTROL[c.tipo]}</p>
          <p className="text-xs text-slate-500">{new Date(c.creado_en).toLocaleDateString("es-PE")} {horaTexto(new Date(c.creado_en).getTime())}{c.reevaluar_en ? ` · reevaluar ${new Date(c.reevaluar_en).toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short" })}` : ""}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${c.estado === "abierto" ? (vencido ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700") : "bg-emerald-50 text-emerald-700"}`}>
          {c.estado === "abierto" ? (vencido ? "reevaluación vencida" : "abierto") : "cerrado"}
        </span>
      </div>
      {c.detalle && <p className="text-slate-700">{c.detalle}</p>}
      <div className="flex gap-4">
        <button type="button" className="text-xs font-semibold text-marca-700" onClick={cambiar}>{c.estado === "abierto" ? "Cerrar control" : "Reabrir"}</button>
        {onAbrirEv && c.evaluacion_id && <button type="button" className="text-xs font-semibold text-marca-700" onClick={onAbrirEv}>Ver evaluación</button>}
      </div>
    </div>
  );
}

function ListaControles({ ctrls, nombre, onCambio, onAbrirEv }: { ctrls: Control[]; nombre: (id: string | null) => string; onCambio: () => void; onAbrirEv: (id: string) => void }) {
  const [estado, setEstado] = useState<Control["estado"]>("abierto");
  const lista = ctrls.filter((c) => c.estado === estado);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 lg:max-w-xl">
        <Opcion activo={estado === "abierto"} onClick={() => setEstado("abierto")}>Abiertos ({ctrls.filter((c) => c.estado === "abierto").length})</Opcion>
        <Opcion activo={estado === "cerrado"} onClick={() => setEstado("cerrado")}>Cerrados</Opcion>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
      {lista.map((c) => <Tarjeta key={c.id}><FilaControl c={c} nombre={nombre(c.usuario_id)} onCambio={onCambio} onAbrirEv={() => c.evaluacion_id && onAbrirEv(c.evaluacion_id)} /></Tarjeta>)}
      </div>
      {!lista.length && <p className="py-6 text-center text-sm text-slate-500">No hay controles {estado === "abierto" ? "abiertos" : "cerrados"}.</p>}
    </div>
  );
}

/** Umbrales y parámetros de la prueba para toda la empresa (se aplican en todos los celulares). */
function AjustesEmpresa({ yo }: { yo: Perfil }) {
  const [lista, setLista] = useState<Empresa[]>([]);
  const [id, setId] = useState(yo.empresa_id ?? "");
  const [a, setA] = useState<Partial<Ajustes>>({});
  const [msg, setMsg] = useState("");
  useEffect(() => {
    cargarEmpresas().then((e) => {
      setLista(e);
      if (!id && e[0]) setId(e[0].id);
    }).catch((x) => setMsg(x.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const empresa = lista.find((e) => e.id === id);
  useEffect(() => setA(empresa?.ajustes ?? {}), [empresa]);
  if (!lista.length) return <p className="py-6 text-center text-sm text-slate-500">{msg || "No hay empresas a tu cargo."}</p>;
  const u = { ...AJUSTES_INICIALES.umbrales, ...(a.umbrales ?? {}) };
  const guardar = async (valor: Partial<Ajustes> | null) => {
    const problema = valor && errorAjustes(valor);
    if (problema) return setMsg(`No se guardó: ${problema}`);
    try {
      await guardarAjustesEmpresa(id, valor);
      setLista(lista.map((e) => (e.id === id ? { ...e, ajustes: valor } : e)));
      setMsg(valor ? "Guardado. Los celulares lo aplican al volver a ingresar o al actualizar." : "Se restauraron los valores recomendados.");
    } catch (x) {
      setMsg(x instanceof Error ? x.message : String(x));
    }
  };
  return (
    <div className="space-y-3">
      {lista.length > 1 && (
        <Campo etiqueta="Empresa">
          <select className={claseEntrada} value={id} onChange={(e) => setId(e.target.value)}>{lista.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select>
        </Campo>
      )}
      <Tarjeta className="space-y-3">
        <p className="text-sm text-slate-700">Código para que tus trabajadores se registren: <b className="cifras">{empresa?.codigo}</b></p>
        <p className="text-sm font-bold text-slate-700">Prueba de reacción</p>
        <div className="grid grid-cols-2 gap-2">
          <Opcion activo={(a.pvtModo ?? "adaptativo") === "adaptativo"} onClick={() => setA({ ...a, pvtModo: "adaptativo", pvtSegundos: 180 })} className="text-sm">Adaptativa</Opcion>
          <Opcion activo={a.pvtModo === "fijo"} onClick={() => setA({ ...a, pvtModo: "fijo" })} className="text-sm">Duración fija</Opcion>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Campo etiqueta="Máximo / duración (s)"><input className={claseEntrada} type="number" value={a.pvtSegundos ?? 180} onChange={(e) => setA({ ...a, pvtSegundos: Number(e.target.value) })} /></Campo>
          <Campo etiqueta="Lapso (ms)"><input className={claseEntrada} type="number" value={a.lapsoMs ?? 355} onChange={(e) => setA({ ...a, lapsoMs: Number(e.target.value) })} /></Campo>
        </div>
      </Tarjeta>
      <Tarjeta className="space-y-3">
        <p className="text-sm font-bold text-slate-700">Umbrales del semáforo</p>
        <div className="grid grid-cols-2 gap-2">
          {CAMPOS_UMBRAL.map(({ k, t, paso }) => (
            <Campo key={k} etiqueta={t}>
              <input className={claseEntrada} type="number" step={paso ?? 1} value={u[k]} onChange={(e) => setA({ ...a, umbrales: { ...u, [k]: Number(e.target.value) } })} />
            </Campo>
          ))}
        </div>
        <p className="text-xs text-slate-500">Valores de referencia: ajústalos con tu médico ocupacional. La latencia del equipo se ajusta en cada celular o computadora (pestaña Celular o Este equipo).</p>
      </Tarjeta>
      <Boton onClick={() => guardar(a)}>Guardar para toda la empresa</Boton>
      <Boton tipo="fantasma" onClick={() => guardar(null)}>Restaurar valores recomendados</Boton>
      {msg && <p className="rounded-xl bg-slate-100 p-2 text-sm text-slate-700">{msg}</p>}
    </div>
  );
}
