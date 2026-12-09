// Paso 4: PVT-B (Psychomotor Vigilance Test, versión breve de 3 min) con duración adaptativa:
// termina sola cuando el resultado ya es claro (PVT-BA, Basner 2022; en promedio ~1 min 45 s).
// Si ya existe la referencia personal y la velocidad está fuera de ese rango, la prueba sigue hasta
// el máximo para confirmar. Durante la prueba real la cámara mira los ojos (~10 cuadros/s) solo en las
// ventanas que deja libres el motor (nunca justo antes ni al aparecer el estímulo): ver face/vigilancia.ts.
// Medición: el inicio del estímulo se toma con performance.now() al pintarlo (requestAnimationFrame)
// y la respuesta con el timeStamp del evento pointerdown o keydown (misma base de tiempo, resolución sub-ms).
import { EQUIPO, ES_PC } from "@/lib/equipo";
import { Timer, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PVT } from "@/config";
import { duracionTexto } from "@/lib/decision";
import { fijarVentanaLibre, VIGILANCIA } from "@/lib/face/vigilancia";
import { calcularPvt, evaluarAdaptativo, medirBase, nuevoIsi, PVT_BA, PVT_BASE } from "@/lib/pvt";
import { lapsoPersonal } from "@/lib/referencia";
import type { BasePvt, EventoPvt } from "@/lib/types";
import { Boton, Encabezado, Tarjeta } from "./ui";

interface Elementos {
  area: HTMLElement;
  caja: HTMLElement;
  texto: HTMLElement;
  barra: HTMLElement;
}

const CLASE_CAJA = {
  espera: "border-slate-700",
  estimulo: "border-amber-500",
  feedback: "border-slate-700",
};

/** Motor de la prueba, fuera de React para no introducir retrasos de renderizado. */
class MotorPvt {
  eventos: EventoPvt[] = [];
  private estado: "espera" | "estimulo" | "feedback" | "fin" = "espera";
  /** performance.now() al empezar (los eventos traen t relativo a esto). */
  inicio = 0;
  /** Lo más pronto que puede aparecer el próximo estímulo (performance.now()). */
  private proximo = 0;
  private onset = 0;
  private estimulos = 0;
  private timer = 0;
  private raf = 0;
  private rafBarra = 0;
  private parar = false;

  constructor(
    private el: Elementos,
    private limite: { segundos?: number; estimulos?: number },
    private op: { latenciaMs: number; lapsoMs: number; adaptativo: boolean; referencia: Referencia | null; minimoMs?: number; cortes?: { alta: number; media: number } },
    private alTerminar: (duracionS: number) => void,
  ) {}

  /** Regla de parada adaptativa, revisada después de cada respuesta. */
  private revisarParada() {
    if (!this.op.adaptativo || !this.limite.segundos) return;
    const transcurrido = performance.now() - this.inicio;
    // Con referencia personal, la parada usa su umbral de lapso propio.
    const lapso = this.op.referencia?.lapso ?? this.op.lapsoMs;
    const est = evaluarAdaptativo(this.eventos, this.op.latenciaMs, lapso, this.op.cortes);
    if (!est.decision || transcurrido < (this.op.minimoMs ?? PVT_BA.minimoMs)) return;
    const ref = this.op.referencia;
    if (est.decision === "alta" && ref) {
      // Sin lapsos, pero más lento que su normal: se sigue midiendo para confirmar.
      const v = calcularPvt(this.eventos, { latenciaMs: this.op.latenciaMs, lapsoMs: this.op.lapsoMs, duracionS: transcurrido / 1000 }).velocidad;
      if (v < ref.velocidad * (1 - ref.caida)) return;
    }
    this.parar = true;
  }

  /**
   * ¿Se puede analizar un cuadro de la cámara ahora sin afectar la medición? No, si el próximo
   * estímulo puede aparecer pronto ni en los primeros ms del estímulo en pantalla.
   */
  libre = () => {
    const ahora = performance.now();
    if (this.estado === "estimulo") return ahora - this.onset >= VIGILANCIA.despuesDelEstimuloMs;
    if (this.estado === "fin") return true;
    return ahora < this.proximo - VIGILANCIA.antesDelEstimuloMs;
  };

  arrancar() {
    this.inicio = performance.now();
    this.el.area.addEventListener("pointerdown", this.toque, { passive: false });
    document.addEventListener("keydown", this.tecla);
    this.esperar(nuevoIsi() + PVT.feedbackMs);
    const barra = () => {
      if (this.estado === "fin") return;
      const p = this.limite.segundos ? (performance.now() - this.inicio) / (this.limite.segundos * 1000) : this.estimulos / (this.limite.estimulos || 1);
      this.el.barra.style.width = `${Math.min(100, p * 100)}%`;
      this.rafBarra = requestAnimationFrame(barra);
    };
    barra();
  }

  private terminado() {
    if (this.parar) return true;
    if (this.limite.segundos) return performance.now() - this.inicio >= this.limite.segundos * 1000;
    return this.estimulos >= (this.limite.estimulos || 0);
  }

  private pintar(estado: keyof typeof CLASE_CAJA, texto: string, color = "text-amber-400") {
    this.el.caja.className = `flex h-40 w-[80vw] max-w-sm items-center md:h-56 md:max-w-xl justify-center rounded-2xl border-4 ${CLASE_CAJA[estado]}`;
    this.el.texto.className = `cifras font-bold ${texto.length > 6 ? "text-2xl text-center px-3" : "text-7xl"} ${color}`;
    this.el.texto.textContent = texto;
  }

  /** Espera hasta el próximo estímulo. El intervalo (1-4 s) incluye 1 s de retroalimentación. */
  private esperar(isi: number) {
    this.estado = "espera";
    this.pintar("espera", "");
    if (this.terminado()) return this.finalizar();
    this.proximo = performance.now() + Math.max(0, isi - PVT.feedbackMs);
    this.timer = window.setTimeout(() => {
      this.raf = requestAnimationFrame(() => this.mostrar());
    }, Math.max(0, isi - PVT.feedbackMs));
  }

  private mostrar() {
    if (this.estado !== "espera") return;
    this.estado = "estimulo";
    this.pintar("estimulo", "0");
    this.onset = performance.now();
    const contar = () => {
      if (this.estado !== "estimulo") return;
      const ms = performance.now() - this.onset;
      if (ms >= PVT.timeoutMs) {
        this.estimulos++;
        this.eventos.push({ tipo: "timeout", t: this.onset - this.inicio });
        this.revisarParada();
        navigator.vibrate?.(300);
        return this.retro(ES_PC ? "¡Responde apenas veas el contador!" : "¡Toca apenas veas el contador!", "text-red-400");
      }
      this.el.texto.textContent = String(Math.floor(ms));
      this.raf = requestAnimationFrame(contar);
    };
    this.raf = requestAnimationFrame(contar);
  }

  private toque = (e: PointerEvent) => {
    e.preventDefault();
    this.responder(e.timeStamp);
  };

  /** En la computadora: barra espaciadora o Enter. Mantener la tecla apretada no cuenta (repite sola). */
  private tecla = (e: KeyboardEvent) => {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault(); // la barra espaciadora haría bajar la página
    if (e.repeat) return;
    this.responder(e.timeStamp);
  };

  private responder(timeStamp: number) {
    const p = performance.now();
    // timeStamp es de alta resolución en navegadores modernos; si no lo parece, se usa el reloj actual.
    const t = timeStamp > 0 && timeStamp <= p + 5 && p - timeStamp < 1000 ? timeStamp : p;
    if (this.estado === "estimulo") {
      cancelAnimationFrame(this.raf);
      const rt = Math.max(0, t - this.onset);
      this.estimulos++;
      this.eventos.push({ tipo: "respuesta", rt, t: this.onset - this.inicio });
      this.revisarParada();
      // Se muestra ya descontada la latencia del equipo, igual que en el resultado.
      this.retro(`${Math.max(0, Math.round(rt - this.op.latenciaMs))}`, "text-slate-100");
    } else if (this.estado === "espera") {
      clearTimeout(this.timer);
      cancelAnimationFrame(this.raf);
      this.eventos.push({ tipo: "anticipacion", t: t - this.inicio });
      this.revisarParada();
      this.retro("¡Muy pronto! Espera el contador", "text-red-400");
    }
  }

  private retro(texto: string, color: string) {
    this.estado = "feedback";
    this.pintar("feedback", texto, color);
    // Después de la retroalimentación el estímulo puede aparecer enseguida (intervalo de 1 s).
    this.proximo = performance.now() + PVT.feedbackMs;
    this.timer = window.setTimeout(() => this.esperar(nuevoIsi()), PVT.feedbackMs);
  }

  private finalizar() {
    const duracionS = (performance.now() - this.inicio) / 1000;
    this.detener();
    this.alTerminar(duracionS);
  }

  detener() {
    this.estado = "fin";
    clearTimeout(this.timer);
    cancelAnimationFrame(this.raf);
    cancelAnimationFrame(this.rafBarra);
    this.el.area.removeEventListener("pointerdown", this.toque);
    document.removeEventListener("keydown", this.tecla);
  }
}

type Fase = "intro" | "practica" | "base" | "prueba" | "interrumpida";

/** Referencia personal para la regla de extensión: velocidad habitual y caída que dispara el aviso. */
export interface Referencia {
  velocidad: number;
  lapso: number;
  caida: number;
  medianaRt: number;
  sesiones: number;
}

export default function PruebaPvt({ duracionS, adaptativo, formando, latenciaMs, lapsoMs, cortes, referencia, sesionesRef, primeraVez, onFin, onOmitir, onComienza, onSale }: {
  duracionS: number;
  adaptativo: boolean;
  formando: boolean;
  latenciaMs: number;
  lapsoMs: number;
  /** Fallas máximas (en 3 min) para desempeño alto y medio: los mismos cortes del resultado. */
  cortes: { alta: number; media: number };
  referencia: Referencia | null;
  sesionesRef: number;
  primeraVez: boolean;
  /** `inicio`: performance.now() al empezar la prueba real (para cruzar los lapsos con la cámara). */
  onFin: (eventos: EventoPvt[], duracionS: number, base: BasePvt | null, inicio: number) => void;
  /** Empieza la prueba real (la cámara empieza a mirar los ojos). */
  onComienza?: () => void;
  /** La prueba real terminó o se interrumpió (la cámara deja de mirar los ojos). */
  onSale?: () => void;
  onOmitir: () => void;
}) {
  // La familiarización no entra en la referencia: basta el mínimo corto. Mientras se forma, 90 s.
  const minimoMs = formando && !primeraVez ? PVT_BA.minimoFormandoMs : PVT_BA.minimoMs;
  // Sin referencia personal (usuario nuevo o invitado) primero se mide su velocidad con este equipo.
  const conBase = !referencia;
  const [fase, setFase] = useState<Fase>("intro");
  const [practica, setPractica] = useState<number | null>(null);
  const [base, setBase] = useState<BasePvt | null>(null);
  const [baseFallida, setBaseFallida] = useState(false);
  // Umbral de lapso de hoy: con prueba base, el personal (1,45 × su mediana, entre 355 y 500 ms).
  const lapsoHoy = base ? lapsoPersonal(base.medianaRt, lapsoMs) : lapsoMs;
  const area = useRef<HTMLDivElement>(null);
  const caja = useRef<HTMLDivElement>(null);
  const texto = useRef<HTMLSpanElement>(null);
  const barra = useRef<HTMLDivElement>(null);
  const motor = useRef<MotorPvt | null>(null);

  useEffect(() => {
    if (fase !== "practica" && fase !== "base" && fase !== "prueba") return;
    let bloqueo: { release: () => Promise<void> } | null = null;
    let cerrado = false;
    (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock
      ?.request("screen").then((l) => {
        // Si la prueba terminó antes de obtener el bloqueo, se suelta: la pantalla quedaría siempre encendida.
        if (cerrado) l.release().catch(() => {});
        else bloqueo = l;
      }).catch(() => {});
    const m = new MotorPvt(
      { area: area.current!, caja: caja.current!, texto: texto.current!, barra: barra.current! },
      fase === "prueba" ? { segundos: duracionS } : { estimulos: fase === "base" ? PVT_BASE.estimulos : 5 },
      { latenciaMs, lapsoMs: lapsoHoy, adaptativo, referencia, minimoMs, cortes },
      (real) => {
        if (fase === "prueba") onFin(m.eventos, real, base, m.inicio);
        else if (fase === "base") {
          const b = medirBase(m.eventos, latenciaMs);
          setBase(b);
          setBaseFallida(!b);
          setFase("intro");
        } else {
          const rts = m.eventos.filter((e): e is Extract<EventoPvt, { tipo: "respuesta" }> => e.tipo === "respuesta").map((e) => Math.max(0, e.rt - latenciaMs));
          setPractica(rts.length ? rts.reduce((a, b) => a + b, 0) / rts.length : 0);
          setFase("intro");
        }
      },
    );
    motor.current = m;
    // Si la persona sale de la app (llamada, notificación), la prueba ya no es válida.
    const visibilidad = () => {
      if (document.hidden) {
        m.detener();
        setFase(fase === "prueba" ? "interrumpida" : "intro");
        if (fase === "base") setBaseFallida(true);
      }
    };
    document.addEventListener("visibilitychange", visibilidad);
    if (fase === "prueba") {
      fijarVentanaLibre(m.libre);
      onComienza?.();
    }
    m.arrancar();
    return () => {
      cerrado = true;
      m.detener();
      fijarVentanaLibre(null);
      if (fase === "prueba") onSale?.();
      document.removeEventListener("visibilitychange", visibilidad);
      bloqueo?.release().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fase]);

  if (fase === "practica" || fase === "base" || fase === "prueba") {
    return (
      <div ref={area} className="pvt fixed inset-0 z-50 flex flex-col bg-[#05070d] text-white" onContextMenu={(e) => e.preventDefault()}>
        <div className="h-1.5 w-full bg-slate-800"><div ref={barra} className="h-full bg-marca-500" style={{ width: 0 }} /></div>
        <p className="pt-4 text-center text-sm text-slate-400">{fase === "practica" ? "Práctica · 5 estímulos" : fase === "base" ? `Prueba base · ${PVT_BASE.estimulos} ${EQUIPO.toques}` : "Prueba de reacción"}</p>
        <div className="flex flex-1 items-center justify-center">
          <div ref={caja} className="flex h-40 w-[80vw] max-w-sm items-center md:h-56 md:max-w-xl justify-center rounded-2xl border-4 border-slate-700">
            <span ref={texto} className="cifras text-7xl font-bold text-amber-400" />
          </div>
        </div>
        <p className="pb-10 text-center text-sm text-slate-500">{ES_PC ? "Presiona la barra espaciadora (o haz clic) apenas aparezca el contador" : "Toca en cualquier parte apenas aparezca el contador"}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Encabezado titulo="Prueba de reacción" subtitulo="Paso 4 de 4 · PVT-B" />
      {fase === "interrumpida" && (
        <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">La prueba se interrumpió porque saliste de la app. Hay que repetirla completa.</div>
      )}
      <Tarjeta className="space-y-3">
        <div className="flex items-center justify-center py-2">
          <div className="flex h-24 w-48 items-center justify-center rounded-2xl border-4 border-amber-500 bg-[#05070d]">
            <span className="cifras text-5xl font-bold text-amber-400">243</span>
          </div>
        </div>
        <ol className="list-decimal space-y-1.5 pl-5 text-[15px] text-slate-800">
          <li>Aparecerá un <b>contador amarillo</b> en el recuadro, en momentos al azar.</li>
          <li><b>{EQUIPO.responde} lo más rápido que puedas</b> apenas lo veas.</li>
          <li><b>{ES_PC ? "No respondas antes" : "No toques antes"}</b>: cuenta como error.</li>
          <li>{ES_PC ? "Usa siempre la misma mano (y el mismo dedo o botón) y no cambies de ventana." : "Usa siempre la misma mano y no salgas de la app."}</li>
        </ol>
        <p className="rounded-xl bg-slate-100 p-3 text-sm text-slate-700">
          {adaptativo
            ? <>Dura <b>entre {minimoMs / 1000} s y {duracionTexto(duracionS)}</b>: termina sola cuando el resultado ya es claro (en promedio {formando && !primeraVez ? "1 min 40 s" : "1 min 20 s"}).</>
            : <>Dura <b>{duracionTexto(duracionS)}</b>{formando && " completos mientras aprendemos tu ritmo"}.</>}
          <br />
          {referencia
            ? <>Se compara con <b>tu propia referencia</b> ({referencia.sesiones} evaluaciones, mediana {Math.round(referencia.medianaRt)} ms).</>
            : primeraVez
              ? <>Es tu <b>primera prueba</b>: sirve para que te familiarices con ella y con {EQUIPO.este}. Desde la próxima empezamos a aprender tu ritmo normal.</>
              : <>Estamos aprendiendo <b>tu tiempo de reacción normal</b>: {Math.min(sesionesRef, 3)} de 3 evaluaciones en buenas condiciones.</>}
        </p>
        {conBase && !base && (
          <p className="rounded-xl bg-marca-50 p-3 text-sm text-marca-900">
            Primero haremos una <b>prueba base</b> de {PVT_BASE.estimulos} {EQUIPO.toques} (unos 40 s) para conocer tu velocidad con {EQUIPO.este}.
            Así la prueba real te compara contigo mismo y no castiga a quien es menos ágil con {ES_PC ? "el teclado o el mouse" : "la pantalla"}.
          </p>
        )}
        {baseFallida && !base && (
          <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">La prueba base no se completó (muchas respuestas antes de tiempo o saliste de la app). Hazla otra vez con calma.</p>
        )}
        {base && (
          <p className="rounded-xl bg-marca-50 p-3 text-center text-sm text-marca-900">
            Tu tiempo base: <b>{Math.round(base.medianaRt)} ms</b>. Contará como lapso lo que pase de <b>{lapsoHoy} ms</b>. ¡Ahora la prueba real!
          </p>
        )}
        {practica !== null && (
          <p className="rounded-xl bg-marca-50 p-3 text-center text-sm text-marca-900">Práctica terminada · promedio <b>{Math.round(practica)} ms</b>. ¡Ahora la prueba real!</p>
        )}
      </Tarjeta>
      {conBase && !base ? (
        // Usuario nuevo o invitado: la prueba base es obligatoria y además sirve para aprender el gesto.
        <Boton onClick={() => { setBaseFallida(false); setFase("base"); }} icono={<Zap size={20} />}>Hacer prueba base ({PVT_BASE.estimulos} {EQUIPO.toques})</Boton>
      ) : conBase ? (
        <Boton onClick={() => setFase("prueba")} icono={<Timer size={20} />}>Comenzar prueba</Boton>
      ) : (
        <>
          <Boton onClick={() => setFase("prueba")} icono={<Timer size={20} />}>Comenzar prueba</Boton>
          <Boton tipo="secundario" onClick={() => setFase("practica")} icono={<Zap size={20} />}>{practica === null ? "Practicar primero" : "Practicar otra vez"}</Boton>
        </>
      )}
      <Boton tipo="fantasma" onClick={onOmitir}>No puedo hacer la prueba ahora</Boton>
    </div>
  );
}
