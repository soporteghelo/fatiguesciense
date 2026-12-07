// Cámara frontal + MediaPipe Face Landmarker en el navegador del celular.
// El video nunca se graba ni sale del equipo: cada cuadro se convierte en números y se descarta.
import type { FaceLandmarker } from "@mediapipe/tasks-vision";
import type { RostroResumen } from "../types";
import { AnalizadorRostro, type EstadoVivo } from "./analyzer";
import { muestraDesde } from "./features";

let cargando: Promise<FaceLandmarker> | null = null;
let telemetriaBloqueada = false;

/**
 * MediaPipe envía cada minuto estadísticas de uso (tipo de tarea, latencias; nunca imágenes) a
 * odml.pa.googleapis.com. Se responden localmente para que la app no se comunique con terceros;
 * ante una respuesta distinta de 200, MediaPipe deja de intentarlo.
 */
function bloquearTelemetria() {
  if (telemetriaBloqueada || typeof window === "undefined") return;
  telemetriaBloqueada = true;
  const original = window.fetch.bind(window);
  window.fetch = (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    if (url.includes("odml.pa.googleapis.com")) return Promise.resolve(new Response(null, { status: 204 }));
    return original(entrada, init);
  };
}

/** Carga el modelo una sola vez. Intenta GPU (WebGL) y, si falla, CPU. */
export function cargarLandmarker(): Promise<FaceLandmarker> {
  bloquearTelemetria();
  cargando ??= (async () => {
    // Import dinámico: el motor de visión (~130 kB) solo se descarga y analiza si se usa la cámara.
    const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
    const base = import.meta.env.BASE_URL;
    const archivos = await FilesetResolver.forVisionTasks(`${base}mediapipe`);
    const crear = (delegate: "GPU" | "CPU") =>
      FaceLandmarker.createFromOptions(archivos, {
        baseOptions: { modelAssetPath: `${base}models/face_landmarker.task`, delegate },
        runningMode: "VIDEO",
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      });
    try {
      return await crear("GPU");
    } catch {
      return await crear("CPU");
    }
  })();
  cargando.catch(() => {
    cargando = null;
  });
  return cargando;
}

// Módulo mínimo con una instrucción SIMD: es la misma detección que usa MediaPipe para elegir su wasm.
const WASM_SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

/**
 * Descarga en segundo plano el motor y el modelo facial (~15 MB) para que la cámara funcione sin
 * internet desde el primer uso (en mina la primera evaluación suele hacerse sin señal).
 * Los guarda el service worker (caché "vision"); no hace nada si ya están, si no hay service worker
 * o si el celular pide ahorrar datos.
 */
export async function precargarVision(): Promise<void> {
  try {
    if (typeof caches === "undefined" || !("serviceWorker" in navigator) || !navigator.onLine) return;
    const con = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (con?.saveData || /2g/.test(con?.effectiveType ?? "")) return;
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) return; // sin control de la página, la descarga no quedaría guardada
    const base = new URL(import.meta.env.BASE_URL, location.href).href;
    const motor = `mediapipe/vision_wasm${WebAssembly.validate(WASM_SIMD) ? "" : "_nosimd"}_internal`;
    for (const ruta of ["models/face_landmarker.task", `${motor}.js`, `${motor}.wasm`]) {
      const url = base + ruta;
      if (await caches.match(url)) continue;
      const r = await fetch(url);
      // El service worker guarda su propia copia: aquí no hace falta leer el cuerpo.
      await r.body?.cancel();
    }
  } catch {
    /* es solo una optimización: si falla, se descarga al activar la cámara */
  }
}

/** "vista": cámara prendida mostrando el rostro, sin analizar (durante la prueba de reacción). */
export type FaseMonitor = "apagado" | "cargando" | "calibrando" | "midiendo" | "vista" | "error";

const INTERVALO_MS = 1000 / 30;
const INTERVALO_LUZ_MS = 500;

export class MonitorRostro {
  analizador = new AnalizadorRostro();
  fase: FaseMonitor = "apagado";
  error = "";
  progresoCalibracion = 0;
  onCambio?: () => void;

  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private lm: FaceLandmarker | null = null;
  private activo = false;
  private ultimoT = -Infinity;
  private ultimaLuzT = -Infinity;
  private luz: number | undefined;
  private lienzo: HTMLCanvasElement | null = null;
  /** Cambia en cada iniciar/detener: un inicio que quedó esperando no debe encender la cámara después. */
  private turno = 0;

  private cambiar(f: FaseMonitor) {
    this.fase = f;
    this.onCambio?.();
  }

  async iniciar(video: HTMLVideoElement): Promise<void> {
    const turno = ++this.turno;
    this.video = video;
    this.analizador = new AnalizadorRostro();
    this.progresoCalibracion = 0;
    this.error = "";
    this.cambiar("cargando");
    let camara: Promise<MediaStream> | null = null;
    const apagar = (s: MediaStream) => s.getTracks().forEach((t) => t.stop());
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Este navegador no permite usar la cámara (se necesita HTTPS).");
      camara = navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }, audio: false });
      const [stream, lm] = await Promise.all([camara, cargarLandmarker()]);
      if (turno !== this.turno) return apagar(stream); // se canceló mientras cargaba
      this.stream = stream;
      this.lm = lm;
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      await video.play();
      if (turno !== this.turno) return;
      this.activo = true;
      this.cambiar("calibrando");
      this.programar();
    } catch (e) {
      // Si falló el motor pero la cámara sí abrió (o abre después), hay que apagarla: quedaría encendida.
      if (!this.stream) camara?.then(apagar).catch(() => {});
      if (turno !== this.turno) return;
      this.detener();
      const msg = e instanceof Error ? e.message : String(e);
      this.error = /Permission|NotAllowed|denied/i.test(msg)
        ? "No diste permiso para usar la cámara. Actívalo en la configuración del navegador (ícono del candado junto a la dirección) y vuelve a intentar: la cámara es obligatoria."
        : /NotFound|DevicesNotFound/i.test(msg)
          ? "No se encontró una cámara frontal."
          : `No se pudo iniciar la cámara: ${msg}`;
      this.cambiar("error");
    }
  }

  private programar() {
    if (!this.activo || !this.video || this.fase === "vista") return; // en "vista" el video se ve solo
    const v = this.video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(() => this.cuadro());
    else requestAnimationFrame(() => this.cuadro());
  }

  private medirLuz(v: HTMLVideoElement): number | undefined {
    try {
      this.lienzo ??= Object.assign(document.createElement("canvas"), { width: 32, height: 24 });
      const ctx = this.lienzo.getContext("2d", { willReadFrequently: true });
      if (!ctx) return undefined;
      ctx.drawImage(v, 0, 0, 32, 24);
      const d = ctx.getImageData(0, 0, 32, 24).data;
      let s = 0;
      for (let i = 0; i < d.length; i += 4) s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      return s / (d.length / 4);
    } catch {
      return undefined;
    }
  }

  private cuadro() {
    if (!this.activo || !this.video || !this.lm) return;
    const v = this.video;
    const t = performance.now();
    if (v.readyState >= 2 && t - this.ultimoT >= INTERVALO_MS - 2 && (this.fase === "calibrando" || this.fase === "midiendo")) {
      this.ultimoT = t;
      try {
        const res = this.lm.detectForVideo(v, t);
        const m = muestraDesde(res, t, v.videoWidth, v.videoHeight);
        if (t - this.ultimaLuzT >= INTERVALO_LUZ_MS) {
          this.ultimaLuzT = t;
          this.luz = this.medirLuz(v);
        }
        m.luz = this.luz;
        if (this.fase === "calibrando") {
          this.progresoCalibracion = this.analizador.calibrar(m);
          if (this.progresoCalibracion >= 1 && this.analizador.terminarCalibracion()) this.cambiar("midiendo");
        } else {
          this.analizador.agregar(m);
        }
      } catch (e) {
        console.warn("Fallo al analizar un cuadro:", e);
      }
    }
    this.programar();
  }

  vivo(): EstadoVivo {
    return this.analizador.vivo(performance.now());
  }

  /**
   * Termina la medición pero deja la cámara prendida mostrando el rostro (fase "vista").
   * Ya no se analizan cuadros: la prueba de reacción conserva todo el procesador para medir con precisión.
   */
  cerrarMedicion(): RostroResumen | null {
    const r = this.fase === "midiendo" ? this.analizador.resumen() : null;
    if (this.activo) this.cambiar("vista");
    else this.detener();
    return r;
  }

  /** Termina la medición, apaga la cámara y devuelve el resumen (null si no llegó a medir). */
  terminar(): RostroResumen | null {
    const r = this.fase === "midiendo" ? this.analizador.resumen() : null;
    this.detener();
    return r;
  }

  detener() {
    this.turno++;
    this.activo = false;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.video) this.video.srcObject = null;
    if (this.fase !== "error") this.cambiar("apagado");
  }
}
