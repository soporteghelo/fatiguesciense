// Seguimiento de una persona: resumen, alertas por patrones, tendencias e historial.
// Lo usan el trabajador (Mi seguimiento) y el supervisor (ficha de cada trabajador).
import { ES_PC } from "@/lib/equipo";
import { AlertTriangle, CheckCircle2, OctagonX } from "lucide-react";
import { useMemo, useState } from "react";
import { NIVELES } from "@/config";
import { horaTexto } from "@/lib/decision";
import { resumenPersona, rojosSinControl, TIPOS_CONTROL } from "@/lib/seguimiento";
import type { Control, Evaluacion } from "@/lib/types";
import { Punto, Tarjeta } from "./ui";

const fechaCorta = (t: number) => new Date(t).toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit" });
const coma = (x: number, d = 1) => x.toFixed(d).replace(".", ",");
const ICONO_NIVEL = [CheckCircle2, AlertTriangle, OctagonX];
const COLOR = ["#16a34a", "#f59e0b", "#dc2626"];

export default function Seguimiento({ evs, controles = [], ahora = Date.now(), onAbrir }: {
  evs: Evaluacion[];
  controles?: Control[];
  ahora?: number;
  onAbrir?: (e: Evaluacion) => void;
}) {
  const ordenadas = useMemo(() => [...evs].sort((a, b) => b.fecha - a.fecha), [evs]);
  const r = useMemo(() => resumenPersona(ordenadas, ahora, rojosSinControl(ordenadas, controles, ahora).length), [ordenadas, controles, ahora]);
  const recientes = ordenadas.slice(0, 20).reverse(); // antigua → reciente, para los gráficos
  const ctrlPorEv = new Map(controles.filter((c) => c.evaluacion_id).map((c) => [c.evaluacion_id!, c]));

  if (!ordenadas.length) {
    return <Tarjeta><p className="py-6 text-center text-sm text-slate-500">Aún no hay evaluaciones. Tu seguimiento aparecerá aquí desde la primera.</p></Tarjeta>;
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <Dato titulo="Últimos 7 días" valor={`${r.conteo7[0] + r.conteo7[1] + r.conteo7[2]}`} detalle={<Conteo c={r.conteo7} />} />
        <Dato titulo="Sueño promedio" valor={r.suenoPromedio === null ? "—" : `${coma(r.suenoPromedio)} h`} detalle="en 24 h · últimas 5" />
        <Dato titulo="Reacción" valor={r.velocidadReciente === null ? "—" : `${r.velocidadReciente >= 0 ? "+" : "−"}${Math.abs(Math.round(r.velocidadReciente))} %`} detalle="vs. tu referencia" />
      </div>

      {r.alertas.length > 0 ? (
        <Tarjeta className="space-y-2">
          <p className="text-sm font-bold uppercase tracking-wide text-slate-500">Alertas de seguimiento</p>
          {r.alertas.map((a) => (
            <p key={a.clave} className={`flex gap-2 rounded-lg p-2 text-sm ${a.nivel === 2 ? "bg-red-50 text-red-900" : "bg-amber-50 text-amber-900"}`}>
              {a.nivel === 2 ? <OctagonX size={16} className="mt-0.5 shrink-0" /> : <AlertTriangle size={16} className="mt-0.5 shrink-0" />}
              {a.texto}
            </p>
          ))}
        </Tarjeta>
      ) : (
        <p className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900"><CheckCircle2 size={16} />Sin patrones de fatiga en tus últimas evaluaciones.</p>
      )}

      <Tarjeta className="space-y-1">
        <p className="text-sm font-bold uppercase tracking-wide text-slate-500">Resultados</p>
        <p className="text-xs text-slate-500">Últimas {recientes.length} evaluaciones. {ES_PC ? "Haz clic en" : "Toca"} un punto para ver el detalle.</p>
        <TiraResultados evs={recientes} />
      </Tarjeta>

      <Tarjeta className="space-y-1">
        <p className="text-sm font-bold uppercase tracking-wide text-slate-500">Sueño en las 24 h previas</p>
        <p className="text-xs text-slate-500">Horas. Línea punteada: mínimo de 5 h (Dawson).</p>
        <Grafico
          puntos={recientes.map((e) => ({ t: e.fecha, v: e.sueno.sueno24 }))}
          formato={(v) => `${coma(v)} h`}
          referencia={{ v: 5, texto: "5 h" }}
          barras
          min={0}
          max={Math.max(10, ...recientes.map((e) => e.sueno.sueno24))}
        />
      </Tarjeta>

      {recientes.some((e) => e.pvt && e.lineaBase) && (
        <Tarjeta className="space-y-1">
          <p className="text-sm font-bold uppercase tracking-wide text-slate-500">Reacción frente a tu referencia</p>
          <p className="text-xs text-slate-500">Cambio de velocidad en %. 0 = tu normal; por debajo = más lento. Línea punteada: −10 %, donde empieza el aviso.</p>
          <Grafico
            puntos={recientes.filter((e) => e.pvt && e.lineaBase).map((e) => ({ t: e.fecha, v: (e.pvt!.velocidad / e.lineaBase!.velocidad - 1) * 100 }))}
            formato={(v) => `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))} %`}
            referencia={{ v: -10, texto: "−10 %" }}
            cero
            min={-40}
            max={20}
          />
        </Tarjeta>
      )}

      <Tarjeta className="space-y-1">
        <p className="text-sm font-bold uppercase tracking-wide text-slate-500">Somnolencia declarada (KSS)</p>
        <p className="text-xs text-slate-500">1 = muy alerta, 9 = luchando contra el sueño. Línea punteada: 7, donde empieza el ámbar.</p>
        <Grafico puntos={recientes.map((e) => ({ t: e.fecha, v: e.respuestas.kss }))} formato={(v) => `${v} de 9`} referencia={{ v: 7, texto: "7" }} min={1} max={9} />
      </Tarjeta>

      <Tarjeta>
        <p className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">Historial</p>
        <div className="divide-y divide-slate-100">
          {ordenadas.slice(0, 60).map((e) => {
            const c = ctrlPorEv.get(e.id);
            return (
              <button key={e.id} type="button" onClick={() => onAbrir?.(e)} className="flex w-full items-center gap-3 py-2.5 text-left active:bg-slate-50">
                <Punto nivel={e.nivel} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{NIVELES[e.nivel].corto} · {new Date(e.fecha).toLocaleDateString("es-PE")} {horaTexto(e.fecha)}</p>
                  <p className="truncate text-xs text-slate-500">
                    Sueño {coma(e.sueno.sueno24)} h · KSS {e.respuestas.kss}{e.pvt ? ` · PVT ${Math.round(e.pvt.medianaRt)} ms` : " · sin PVT"}
                    {e.familiarizacion ? " · práctica" : ""}
                  </p>
                  {c && <p className="text-xs text-marca-700">Control: {TIPOS_CONTROL[c.tipo]} ({c.estado})</p>}
                </div>
              </button>
            );
          })}
        </div>
      </Tarjeta>
    </div>
  );
}

function Dato({ titulo, valor, detalle }: { titulo: string; valor: string; detalle: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200">
      <p className="text-[11px] font-semibold text-slate-500">{titulo}</p>
      <p className="cifras text-xl font-bold text-slate-900">{valor}</p>
      <div className="text-[11px] text-slate-500">{detalle}</div>
    </div>
  );
}

function Conteo({ c }: { c: [number, number, number] }) {
  return (
    <span className="flex gap-2">
      {c.map((n, i) => <span key={i} className="flex items-center gap-1"><Punto nivel={i as 0 | 1 | 2} />{n}</span>)}
    </span>
  );
}

/** Tira de resultados: un punto por evaluación, con ícono además del color. */
function TiraResultados({ evs }: { evs: Evaluacion[] }) {
  const [sel, setSel] = useState<number | null>(null);
  const e = evs[Math.min(sel ?? evs.length - 1, evs.length - 1)];
  const Icono = e ? ICONO_NIVEL[e.nivel] : null;
  return (
    <div>
      <p className="flex h-6 items-center gap-1.5 text-sm text-slate-700">
        {e && Icono && <><Icono size={15} style={{ color: COLOR[e.nivel] }} /><b>{NIVELES[e.nivel].corto}</b> · {fechaCorta(e.fecha)} {horaTexto(e.fecha)}</>}
      </p>
      <div className="flex flex-wrap gap-1 pt-1">
        {evs.map((x, i) => (
          <button key={x.id} type="button" aria-label={`${NIVELES[x.nivel].corto} ${fechaCorta(x.fecha)}`} onClick={() => setSel(i)}
            className={`flex h-8 w-8 items-center justify-center rounded-lg ${(sel ?? evs.length - 1) === i ? "ring-2 ring-slate-800" : ""}`}>
            <span className="h-4 w-4 rounded-full" style={{ background: COLOR[x.nivel] }} />
          </button>
        ))}
      </div>
    </div>
  );
}

/** Serie única en el tiempo (línea o barras) con lectura al tocar. */
function Grafico({ puntos, formato, referencia, min, max, barras = false, cero = false }: {
  puntos: { t: number; v: number }[];
  formato: (v: number) => string;
  referencia?: { v: number; texto: string };
  min: number;
  max: number;
  barras?: boolean;
  cero?: boolean;
}) {
  const [sel, setSel] = useState<number | null>(null);
  if (puntos.length < 2) return <p className="py-3 text-center text-xs text-slate-500">Se mostrará con 2 evaluaciones o más.</p>;
  const w = 320;
  const h = 120;
  const iz = 6;
  const de = 6;
  const ar = 8;
  const ab = 16;
  const paso = (w - iz - de) / puntos.length;
  const x = (i: number) => iz + paso * (i + 0.5);
  const y = (v: number) => ar + (1 - (Math.min(max, Math.max(min, v)) - min) / (max - min)) * (h - ar - ab);
  const activo = Math.min(sel ?? puntos.length - 1, puntos.length - 1); // la serie puede acortarse al recargar
  const linea = puntos.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
  const base = y(Math.max(min, 0));
  return (
    <div>
      <p className="cifras h-6 text-sm text-slate-700"><b>{formato(puntos[activo].v)}</b> · {fechaCorta(puntos[activo].t)} {horaTexto(puntos[activo].t)}</p>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full touch-none" role="img" aria-label="Tendencia"
        onPointerDown={(ev) => {
          const r = (ev.currentTarget as SVGSVGElement).getBoundingClientRect();
          const px = ((ev.clientX - r.left) / r.width) * w;
          setSel(Math.max(0, Math.min(puntos.length - 1, Math.floor((px - iz) / paso))));
        }}>
        <line x1={iz} x2={w - de} y1={h - ab} y2={h - ab} stroke="#cbd5e1" />
        {cero && <line x1={iz} x2={w - de} y1={y(0)} y2={y(0)} stroke="#94a3b8" />}
        {referencia && (
          <>
            <line x1={iz} x2={w - de} y1={y(referencia.v)} y2={y(referencia.v)} stroke="#b45309" strokeDasharray="4 4" />
            <text x={w - de} y={y(referencia.v) - 3} fontSize="9" textAnchor="end" fill="#92400e">{referencia.texto}</text>
          </>
        )}
        <line x1={x(activo)} x2={x(activo)} y1={ar} y2={h - ab} stroke="#e2e8f0" strokeWidth={paso} />
        {barras
          ? puntos.map((p, i) => {
              const bw = Math.max(3, paso - 2);
              const yt = y(p.v);
              return <rect key={i} x={x(i) - bw / 2} y={yt} width={bw} height={Math.max(0, base - yt)} rx={Math.min(4, bw / 2)} fill={i === activo ? "#1e40af" : "#3b82f6"} />;
            })
          : (
            <>
              <path d={linea} fill="none" stroke="#1d4ed8" strokeWidth="2" strokeLinejoin="round" />
              {puntos.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.v)} r={i === activo ? 5 : 3.5} fill="#1d4ed8" stroke="#fff" strokeWidth="2" />)}
            </>
          )}
        <text x={iz} y={h - 3} fontSize="9" fill="#64748b">{fechaCorta(puntos[0].t)}</text>
        <text x={w - de} y={h - 3} fontSize="9" textAnchor="end" fill="#64748b">{fechaCorta(puntos[puntos.length - 1].t)}</text>
      </svg>
    </div>
  );
}
