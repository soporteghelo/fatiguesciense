// Administración: todos los usuarios, supervisores y admins; empresas; evaluaciones y auditoría.
// El admin puede editar cualquier dato. La base registra cada cambio en la auditoría.
import { Building2, ClipboardList, History, RefreshCw, Trash2, Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { errorAjustes, NIVELES } from "@/config";
import { BACKEND } from "@/lib/backend";
import { aEvaluacion, auditoria as cargarAuditoria, borrarEmpresa, borrarEvaluacion, borrarPerfil, editarEvaluacion, editarPerfil, empresas as cargarEmpresas, evaluaciones as cargarEvaluaciones, guardarEmpresa, perfiles as cargarPerfiles, reiniciarReferenciaNube, restablecerClave } from "@/lib/nube";
import type { Empresa, FilaEvaluacion, Nivel, Perfil, RegistroAuditoria, Rol } from "@/lib/types";
import Resultado from "./Resultado";
import { Boton, Campo, claseEntrada, Encabezado, Opcion, Punto, Tarjeta } from "./ui";

type Pestana = "usuarios" | "empresas" | "evaluaciones" | "auditoria";
const ROLES: Record<Rol, string> = { usuario: "Usuario", supervisor: "Supervisor", admin: "Admin" };
const fechaHora = (s: string) => new Date(s).toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short" });
const error = (e: unknown) => alert(e instanceof Error ? e.message : String(e));

export default function Admin({ yo, onSalir }: { yo: Perfil; onSalir: () => void }) {
  const [pestana, setPestana] = useState<Pestana>("usuarios");
  const [gente, setGente] = useState<Perfil[]>([]);
  const [emps, setEmps] = useState<Empresa[]>([]);
  const [cargando, setCargando] = useState(false);
  const [msg, setMsg] = useState("");

  const recargar = useCallback(async () => {
    setCargando(true);
    setMsg("");
    try {
      const [p, e] = await Promise.all([cargarPerfiles(), cargarEmpresas()]);
      setGente(p);
      setEmps(e);
    } catch (x) {
      setMsg(x instanceof Error ? x.message : String(x));
    } finally {
      setCargando(false);
    }
  }, []);
  useEffect(() => { recargar(); }, [recargar]);

  const pestanas: [Pestana, string, React.ReactNode][] = [
    ["usuarios", "Personas", <Users size={18} />],
    ["empresas", "Empresas", <Building2 size={18} />],
    ["evaluaciones", "Evaluaciones", <ClipboardList size={18} />],
    ["auditoria", "Auditoría", <History size={18} />],
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between">
        <Encabezado titulo="Administración" subtitulo={`${gente.length} ${gente.length === 1 ? "persona" : "personas"} · ${emps.length} ${emps.length === 1 ? "empresa" : "empresas"}`} onAtras={onSalir} />
        <button type="button" onClick={recargar} aria-label="Actualizar" className="rounded-lg p-2 text-marca-700 active:bg-slate-200"><RefreshCw size={20} className={cargando ? "animate-spin" : ""} /></button>
      </div>
      <div className="grid grid-cols-4 gap-1.5 md:gap-2 lg:max-w-3xl">
        {pestanas.map(([k, t, i]) => <Opcion key={k} activo={pestana === k} onClick={() => setPestana(k)} className="px-0.5 text-[11px] md:text-sm"><span className="flex flex-col items-center gap-0.5 md:flex-row md:justify-center md:gap-2">{i}{t}</span></Opcion>)}
      </div>
      {msg && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{msg}</p>}
      {pestana === "usuarios" && <Personas yo={yo} gente={gente} emps={emps} onCambio={recargar} />}
      {pestana === "empresas" && <Empresas emps={emps} gente={gente} onCambio={recargar} />}
      {pestana === "evaluaciones" && <Evaluaciones gente={gente} emps={emps} />}
      {pestana === "auditoria" && <Auditoria gente={gente} />}
    </div>
  );
}

// ---------- Personas ----------

function Personas({ yo, gente, emps, onCambio }: { yo: Perfil; gente: Perfil[]; emps: Empresa[]; onCambio: () => void }) {
  const [q, setQ] = useState("");
  const [rol, setRol] = useState<Rol | "">("");
  const [sel, setSel] = useState<Perfil | null>(null);
  const k = q.trim().toLowerCase();
  const lista = gente.filter((p) => (!rol || p.rol === rol) && (!k || `${p.nombre} ${p.dni} ${p.email} ${p.empresa?.nombre ?? ""}`.toLowerCase().includes(k)));
  const cuenta = (r: Rol) => gente.filter((p) => p.rol === r).length;
  if (sel) return <EditarPersona p={sel} yo={yo} emps={emps} onListo={() => { setSel(null); onCambio(); }} onCancelar={() => setSel(null)} />;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-4 gap-1.5 lg:max-w-3xl">
        <Opcion activo={rol === ""} onClick={() => setRol("")} className="px-1 text-xs">Todos ({gente.length})</Opcion>
        {(Object.keys(ROLES) as Rol[]).map((r) => <Opcion key={r} activo={rol === r} onClick={() => setRol(r)} className="px-1 text-xs">{ROLES[r]} ({cuenta(r)})</Opcion>)}
      </div>
      <input className={`${claseEntrada} lg:max-w-xl`} placeholder="Buscar por nombre, DNI, correo o empresa" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="grid gap-2 lg:grid-cols-2">
        {lista.map((p) => (
          <button key={p.id} type="button" onClick={() => setSel(p)} className="flex w-full items-center gap-3 rounded-xl bg-white p-3 text-left ring-1 ring-slate-200 active:bg-slate-50">
            <div className="min-w-0 flex-1">
              <p className={`truncate font-semibold ${p.activo ? "" : "text-slate-400 line-through"}`}>{p.nombre || "(sin nombre)"}</p>
              <p className="truncate text-xs text-slate-500">{p.email} · DNI {p.dni ?? "—"} · {p.empresa?.nombre ?? "sin empresa"}</p>
            </div>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${p.rol === "admin" ? "bg-purple-50 text-purple-700" : p.rol === "supervisor" ? "bg-marca-50 text-marca-700" : "bg-slate-100 text-slate-600"}`}>{ROLES[p.rol]}</span>
          </button>
        ))}
        {!lista.length && <p className="py-6 text-center text-sm text-slate-500">Sin resultados.</p>}
      </div>
      <p className="text-xs text-slate-500">Las personas se registran solas desde la app (con el código de su empresa). Aquí les asignas rol, empresa y estado.</p>
    </div>
  );
}

/** Ingresan con DNI y contraseña: si alguien la olvida y no tiene correo, el admin le pone una nueva. */
function NuevaClavePersona({ p }: { p: Perfil }) {
  const [clave, setClave] = useState("");
  const [ok, setOk] = useState(false);
  const poner = async () => {
    if (!confirm(`¿Poner esta contraseña a ${p.nombre}? Se cerrarán sus sesiones abiertas.`)) return;
    try {
      await restablecerClave(p.id, clave);
      setClave("");
      setOk(true);
    } catch (e) {
      error(e);
    }
  };
  return (
    <Tarjeta className="space-y-2">
      <Campo etiqueta="Contraseña nueva" ayuda={`Ingresa con su DNI${p.dni ? ` (${p.dni})` : ""} y esta contraseña. Mínimo 6 caracteres.`}>
        <input className={claseEntrada} type="text" autoComplete="off" value={clave} onChange={(e) => { setClave(e.target.value); setOk(false); }} />
      </Campo>
      <Boton tipo="secundario" disabled={clave.length < 6} onClick={poner}>Poner contraseña nueva</Boton>
      {ok && <p className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800">Listo. Dale la contraseña nueva a la persona.</p>}
    </Tarjeta>
  );
}

function EditarPersona({ p, yo, emps, onListo, onCancelar }: { p: Perfil; yo: Perfil; emps: Empresa[]; onListo: () => void; onCancelar: () => void }) {
  const [d, setD] = useState({ nombre: p.nombre, dni: p.dni ?? "", rol: p.rol, empresa_id: p.empresa_id ?? "", cargo: p.cargo, area: p.area, activo: p.activo, bienvenida_vista: p.bienvenida_vista });
  const yoMismo = p.id === yo.id;
  const guardar = async () => {
    try {
      await editarPerfil(p.id, { ...d, nombre: d.nombre.trim(), dni: d.dni.trim().toUpperCase() || null, empresa_id: d.empresa_id || null });
      onListo();
    } catch (e) {
      error(e);
    }
  };
  const borrar = async () => {
    if (!confirm(`¿Borrar a ${p.nombre} y todas sus evaluaciones, referencias y controles? No se puede deshacer.`)) return;
    try {
      await borrarPerfil(p.id);
      onListo();
    } catch (e) {
      error(e);
    }
  };
  return (
    <div className="space-y-3 lg:max-w-2xl">
      <Encabezado titulo="Editar persona" subtitulo={[p.dni && `DNI ${p.dni}`, p.email].filter(Boolean).join(" · ")} />
      <Tarjeta className="space-y-3">
        <Campo etiqueta="Apellidos y nombres"><input className={claseEntrada} value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} /></Campo>
        <Campo etiqueta="DNI"><input className={claseEntrada} value={d.dni} onChange={(e) => setD({ ...d, dni: e.target.value.replace(/\s/g, "") })} /></Campo>
        <div>
          <p className="mb-1 text-sm font-semibold text-slate-700">Rol</p>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(ROLES) as Rol[]).map((r) => <Opcion key={r} activo={d.rol === r} onClick={() => setD({ ...d, rol: r })} className="text-sm">{ROLES[r]}</Opcion>)}
          </div>
          {yoMismo && d.rol !== "admin" && <p className="mt-1 text-xs text-red-700">Te quitarás el rol de admin a ti mismo.</p>}
        </div>
        <Campo etiqueta="Empresa">
          <select className={claseEntrada} value={d.empresa_id} onChange={(e) => setD({ ...d, empresa_id: e.target.value })}>
            <option value="">Sin empresa</option>
            {emps.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
          </select>
        </Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Cargo"><input className={claseEntrada} value={d.cargo} onChange={(e) => setD({ ...d, cargo: e.target.value })} /></Campo>
          <Campo etiqueta="Área"><input className={claseEntrada} value={d.area} onChange={(e) => setD({ ...d, area: e.target.value })} /></Campo>
        </div>
        <label className="flex items-center justify-between"><span className="text-sm font-semibold text-slate-700">Cuenta activa</span><input type="checkbox" className="h-6 w-6 accent-marca-700" checked={d.activo} onChange={(e) => setD({ ...d, activo: e.target.checked })} /></label>
        <label className="flex items-center justify-between"><span className="text-sm font-semibold text-slate-700">Ya vio la bienvenida</span><input type="checkbox" className="h-6 w-6 accent-marca-700" checked={d.bienvenida_vista} onChange={(e) => setD({ ...d, bienvenida_vista: e.target.checked })} /></label>
        <p className="text-xs text-slate-500">Registrado el {p.creado_en ? fechaHora(p.creado_en) : "—"}{p.referencia_desde ? ` · referencia reiniciada el ${fechaHora(p.referencia_desde)}` : ""}</p>
      </Tarjeta>
      <Boton onClick={guardar}>Guardar cambios</Boton>
      {BACKEND === "appsscript" && <NuevaClavePersona p={p} />}
      <Boton tipo="secundario" onClick={async () => { if (confirm("¿Reiniciar su referencia personal?")) { try { await reiniciarReferenciaNube(p.id); alert("Referencia reiniciada."); } catch (e) { error(e); } } }}>Reiniciar referencia personal</Boton>
      {!yoMismo && <Boton tipo="peligro" onClick={borrar} icono={<Trash2 size={18} />}>Borrar persona y sus datos</Boton>}
      <Boton tipo="fantasma" onClick={onCancelar}>Cancelar</Boton>
      {BACKEND === "supabase" && <p className="text-xs text-slate-500">Para borrar también su cuenta de acceso: Supabase → Authentication → Users.</p>}
    </div>
  );
}

// ---------- Empresas ----------

function Empresas({ emps, gente, onCambio }: { emps: Empresa[]; gente: Perfil[]; onCambio: () => void }) {
  const [sel, setSel] = useState<Partial<Empresa> | null>(null);
  if (sel) {
    const valido = (sel.nombre ?? "").trim().length >= 2 && /^[A-Z0-9-]{3,20}$/.test((sel.codigo ?? "").trim().toUpperCase());
    return (
      <div className="space-y-3 lg:max-w-2xl">
        <Encabezado titulo={sel.id ? "Editar empresa" : "Nueva empresa"} />
        <Tarjeta className="space-y-3">
          <Campo etiqueta="Nombre"><input className={claseEntrada} value={sel.nombre ?? ""} onChange={(e) => setSel({ ...sel, nombre: e.target.value })} /></Campo>
          <Campo etiqueta="Código de registro" ayuda="3 a 20 letras, números o guiones. Los trabajadores lo escriben al crear su cuenta.">
            <input className={`${claseEntrada} uppercase`} value={sel.codigo ?? ""} onChange={(e) => setSel({ ...sel, codigo: e.target.value.toUpperCase() })} />
          </Campo>
          <Campo etiqueta="Ajustes (JSON, vacío = valores recomendados)">
            <textarea className={`${claseEntrada} min-h-28 font-mono text-xs`} defaultValue={sel.ajustes ? JSON.stringify(sel.ajustes, null, 2) : ""}
              onBlur={(e) => { try { setSel({ ...sel, ajustes: e.target.value.trim() ? JSON.parse(e.target.value) : null }); } catch { alert("JSON no válido"); } }} />
          </Campo>
        </Tarjeta>
        <Boton disabled={!valido} onClick={async () => {
          const problema = sel.ajustes && errorAjustes(sel.ajustes);
          if (problema) return alert(`Ajustes no válidos: ${problema}`);
          try { await guardarEmpresa(sel as Empresa); setSel(null); onCambio(); } catch (e) { error(e); }
        }}>Guardar</Boton>
        <Boton tipo="fantasma" onClick={() => setSel(null)}>Cancelar</Boton>
        {sel.id && (
          <Boton tipo="peligro" icono={<Trash2 size={18} />} onClick={async () => {
            if (!confirm("¿Borrar la empresa? Sus personas quedan sin empresa; sus evaluaciones se conservan.")) return;
            try { await borrarEmpresa(sel.id!); setSel(null); onCambio(); } catch (e) { error(e); }
          }}>Borrar empresa</Boton>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="lg:max-w-xs"><Boton onClick={() => setSel({ nombre: "", codigo: "", ajustes: null })} icono={<Building2 size={18} />}>Nueva empresa</Boton></div>
      {emps.map((e) => {
        const n = gente.filter((p) => p.empresa_id === e.id);
        return (
          <button key={e.id} type="button" onClick={() => setSel(e)} className="w-full rounded-xl bg-white p-3 text-left ring-1 ring-slate-200 active:bg-slate-50">
            <p className="font-semibold">{e.nombre}</p>
            <p className="text-xs text-slate-500">Código <b className="cifras">{e.codigo}</b> · {n.filter((p) => p.rol === "usuario").length} trabajadores · {n.filter((p) => p.rol === "supervisor").length} supervisores{e.ajustes ? " · ajustes propios" : ""}</p>
          </button>
        );
      })}
      {!emps.length && <p className="py-6 text-center text-sm text-slate-500">Crea la primera empresa para que los trabajadores se registren con su código.</p>}
    </div>
  );
}

// ---------- Evaluaciones ----------

function Evaluaciones({ gente, emps }: { gente: Perfil[]; emps: Empresa[] }) {
  const [filas, setFilas] = useState<FilaEvaluacion[]>([]);
  const [empresa, setEmpresa] = useState("");
  const [nivel, setNivel] = useState<number | undefined>(undefined);
  const [q, setQ] = useState("");
  const [dias, setDias] = useState(30);
  const [sel, setSel] = useState<FilaEvaluacion | null>(null);
  const [ver, setVer] = useState(false);
  const cargar = useCallback(async () => {
    try {
      setFilas(await cargarEvaluaciones({ desde: new Date(Date.now() - dias * 86_400_000), nivel, limite: 1000 }));
    } catch (e) {
      error(e);
    }
  }, [dias, nivel]);
  useEffect(() => { cargar(); }, [cargar]);
  const persona = useMemo(() => new Map(gente.map((p) => [p.id, p])), [gente]);
  const k = q.trim().toLowerCase();
  const lista = filas.filter((f) => (!empresa || f.empresa_id === empresa) && (!k || `${persona.get(f.usuario_id)?.nombre ?? ""} ${persona.get(f.usuario_id)?.dni ?? ""}`.toLowerCase().includes(k)));

  if (sel && ver) return <div><Encabezado titulo="Evaluación" /><Resultado ev={aEvaluacion(sel)} acciones={<Boton tipo="fantasma" onClick={() => setVer(false)}>Volver</Boton>} /></div>;
  if (sel) return <EditarEvaluacion f={sel} nombre={persona.get(sel.usuario_id)?.nombre ?? ""} onVer={() => setVer(true)} onListo={() => { setSel(null); cargar(); }} onCancelar={() => setSel(null)} />;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 lg:max-w-3xl">
        <select className={claseEntrada} value={empresa} onChange={(e) => setEmpresa(e.target.value)}>
          <option value="">Todas las empresas</option>
          {emps.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
        </select>
        <select className={claseEntrada} value={dias} onChange={(e) => setDias(Number(e.target.value))}>
          {[7, 30, 90, 365].map((d) => <option key={d} value={d}>Últimos {d} días</option>)}
        </select>
      </div>
      <div className="grid grid-cols-4 gap-1.5 lg:max-w-3xl">
        <Opcion activo={nivel === undefined} onClick={() => setNivel(undefined)} className="px-1 text-xs">Todos</Opcion>
        {[0, 1, 2].map((n) => <Opcion key={n} activo={nivel === n} onClick={() => setNivel(n)} className="px-1 text-xs">{NIVELES[n].corto}</Opcion>)}
      </div>
      <input className={claseEntrada} placeholder="Buscar por nombre o DNI" value={q} onChange={(e) => setQ(e.target.value)} />
      <p className="text-xs text-slate-500">{lista.length} evaluaciones</p>
      <div className="grid gap-2 lg:grid-cols-2">
        {lista.map((f) => (
          <button key={f.id} type="button" onClick={() => setSel(f)} className="flex w-full items-center gap-3 rounded-xl bg-white p-3 text-left ring-1 ring-slate-200 active:bg-slate-50">
            <Punto nivel={f.nivel} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{persona.get(f.usuario_id)?.nombre ?? "—"}</p>
              <p className="text-xs text-slate-500">{fechaHora(f.fecha)} · KSS {f.kss ?? "—"} · sueño {f.sueno24?.toFixed(1).replace(".", ",") ?? "—"} h{f.nota ? " · con nota" : ""}</p>
            </div>
            <span className="text-xs font-bold">{NIVELES[f.nivel].corto}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function EditarEvaluacion({ f, nombre, onVer, onListo, onCancelar }: { f: FilaEvaluacion; nombre: string; onVer: () => void; onListo: () => void; onCancelar: () => void }) {
  const [d, setD] = useState({ nivel: f.nivel, nota: f.nota ?? "", tarea_critica: f.tarea_critica, kss: f.kss ?? 1, familiarizacion: f.familiarizacion });
  return (
    <div className="space-y-3 lg:max-w-2xl">
      <Encabezado titulo="Editar evaluación" subtitulo={`${nombre} · ${fechaHora(f.fecha)}`} />
      <Tarjeta className="space-y-3">
        <div>
          <p className="mb-1 text-sm font-semibold text-slate-700">Resultado</p>
          <div className="grid grid-cols-3 gap-2">{[0, 1, 2].map((n) => <Opcion key={n} activo={d.nivel === n} onClick={() => setD({ ...d, nivel: n as Nivel })} className="text-sm">{NIVELES[n].corto}</Opcion>)}</div>
          {d.nivel !== f.nivel && <p className="mt-1 text-xs text-amber-700">Cambias el resultado calculado: deja el motivo en la nota (queda en la auditoría).</p>}
        </div>
        <Campo etiqueta="KSS declarado (1-9)"><input className={claseEntrada} type="number" min={1} max={9} value={d.kss} onChange={(e) => setD({ ...d, kss: Number(e.target.value) })} /></Campo>
        <label className="flex items-center justify-between"><span className="text-sm font-semibold text-slate-700">Tarea crítica</span><input type="checkbox" className="h-6 w-6 accent-marca-700" checked={d.tarea_critica} onChange={(e) => setD({ ...d, tarea_critica: e.target.checked })} /></label>
        <label className="flex items-center justify-between"><span className="text-sm font-semibold text-slate-700">Prueba de familiarización</span><input type="checkbox" className="h-6 w-6 accent-marca-700" checked={d.familiarizacion} onChange={(e) => setD({ ...d, familiarizacion: e.target.checked })} /></label>
        <Campo etiqueta="Nota"><textarea className={`${claseEntrada} min-h-20`} value={d.nota} onChange={(e) => setD({ ...d, nota: e.target.value })} /></Campo>
      </Tarjeta>
      <Boton onClick={async () => { try { await editarEvaluacion(f.id, { ...d, nota: d.nota.trim() || null }); onListo(); } catch (e) { error(e); } }}>Guardar cambios</Boton>
      <Boton tipo="secundario" onClick={onVer}>Ver evaluación completa</Boton>
      <Boton tipo="fantasma" onClick={onCancelar}>Cancelar</Boton>
      <Boton tipo="peligro" icono={<Trash2 size={18} />} onClick={async () => { if (confirm("¿Borrar esta evaluación? No se puede deshacer.")) { try { await borrarEvaluacion(f.id); onListo(); } catch (e) { error(e); } } }}>Borrar evaluación</Boton>
    </div>
  );
}

// ---------- Auditoría ----------

function Auditoria({ gente }: { gente: Perfil[] }) {
  const [regs, setRegs] = useState<RegistroAuditoria[]>([]);
  const [abierto, setAbierto] = useState<number | null>(null);
  useEffect(() => { cargarAuditoria(300).then(setRegs).catch(error); }, []);
  const nombre = (id: string | null) => (id ? gente.find((p) => p.id === id)?.nombre ?? id.slice(0, 8) : "sistema");
  const cambios = (r: RegistroAuditoria) => {
    if (!r.antes || !r.despues) return [];
    return Object.keys(r.despues).filter((k) => k !== "actualizado_en" && k !== "datos" && JSON.stringify(r.antes![k]) !== JSON.stringify(r.despues![k]));
  };
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">Últimos {regs.length} cambios en personas, empresas, evaluaciones y controles.</p>
      {regs.map((r) => {
        const c = cambios(r);
        return (
          <button key={r.id} type="button" onClick={() => setAbierto(abierto === r.id ? null : r.id)} className="w-full rounded-xl bg-white p-3 text-left text-sm ring-1 ring-slate-200">
            <p><b>{r.accion}</b> en {r.tabla} · {nombre(r.usuario_id)}</p>
            <p className="text-xs text-slate-500">{fechaHora(r.fecha)}{c.length ? ` · ${c.join(", ")}` : ""}</p>
            {abierto === r.id && (
              <pre className="mt-2 max-h-60 overflow-auto rounded-lg bg-slate-50 p-2 text-[10px]">{JSON.stringify(c.length ? Object.fromEntries(c.map((k) => [k, { antes: r.antes![k], despues: r.despues![k] }])) : r.despues ?? r.antes, null, 1)}</pre>
            )}
          </button>
        );
      })}
    </div>
  );
}
