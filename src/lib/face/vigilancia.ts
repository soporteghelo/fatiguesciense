// Ojos durante la prueba de reacción.
//
// La prueba de reacción es monótona (mirar fijo y esperar): es justo donde una persona con sueño
// cierra los ojos. Si un lapso ocurre con los ojos cerrados, es casi seguro un microsueño y no una
// distracción. Aquí se cruza cada lapso con lo que vio la cámara en ese momento.
//
// Para no afectar la medición del tiempo de reacción:
//  - Se analizan ~10 cuadros por segundo (no 30), suficiente para cierres de 0,4 s o más.
//  - Nunca se analiza un cuadro poco antes de que aparezca el estímulo ni en sus primeros ms en
//    pantalla: la prueba avisa cuándo hay una "ventana libre" (ventanaLibre).
//  - La respuesta se mide con el timeStamp del evento (hora en que se tocó o se presionó la tecla),
//    que no cambia aunque el procesador esté ocupado.
//  - Si el equipo tarda demasiado en analizar cada cuadro, se deja de analizar y la prueba sigue
//    igual que antes.
import { PVT } from "@/config";
import type { EventoPvt } from "../types";

/** Muestra de la línea de tiempo: cierre ocular 0-1, o null si no se vio el rostro. */
export interface PuntoOjo {
  t: number; // performance.now()
  c: number | null;
}

export const VIGILANCIA = {
  intervaloMs: 100, // ~10 cuadros por segundo
  antesDelEstimuloMs: 120, // no se analiza si el próximo estímulo puede aparecer antes de esto
  despuesDelEstimuloMs: 100, // ni en los primeros ms del estímulo (mientras se pinta)
  lentoMs: 60, // si analizar un cuadro tarda más que esto (mediana), se deja de analizar
  cierreP80: 0.8,
  // Alrededor de cada estímulo no se analiza (~250-350 ms sin cuadros): ese hueco se integra igual,
  // así un cierre que pasa por encima del estímulo no se corta en dos.
  dtMax: 600,
  ojosCerradosMs: 400, // cierre SEGUIDO con ojos ≥80 % cerrados que convierte un lapso en "con ojos cerrados"
  antesDelLapsoMs: 500, // los ojos pueden cerrarse un poco antes de que aparezca el estímulo
  coberturaMin: 0.6, // fracción del lapso que la cámara debe haber visto para juzgarlo
  validosMinS: 20, // segundos con el rostro visible para usar lo medido en la prueba
};

// ---------- Ventana libre: la prueba de reacción dice cuándo se puede analizar ----------

let libre: () => boolean = () => true;
/** La prueba de reacción fija la función que dice si ahora se puede analizar un cuadro sin riesgo. */
export function fijarVentanaLibre(f: (() => boolean) | null) {
  libre = f ?? (() => true);
}
export const ventanaLibre = () => libre();

// ---------- Cruce de lapsos con la línea de tiempo de los ojos ----------

/**
 * Dentro de [desde, hasta]: tiempo con ojos ≥80 % cerrados (suma), el cierre seguido más largo y el
 * tiempo visto. Para decidir si hubo un microsueño importa el cierre seguido: en una omisión de 30 s,
 * los parpadeos normales suman más de 1 s sin que haya habido un solo cierre largo.
 */
export function ojosEnVentana(linea: PuntoOjo[], desde: number, hasta: number): { cerradoMs: number; seguidoMs: number; vistoMs: number } {
  let cerradoMs = 0;
  let seguidoMs = 0;
  let vistoMs = 0;
  let racha = 0; // cierre seguido en curso
  const cerrar = () => {
    seguidoMs = Math.max(seguidoMs, racha);
    racha = 0;
  };
  for (let i = 1; i < linea.length; i++) {
    const a = linea[i - 1];
    const b = linea[i];
    if (b.t <= desde) continue;
    if (a.t >= hasta) break;
    if (a.c === null || b.c === null || b.t - a.t > VIGILANCIA.dtMax) {
      cerrar();
      continue;
    }
    const ini = Math.max(a.t, desde);
    const fin = Math.min(b.t, hasta);
    if (fin <= ini) continue;
    const tramo = fin - ini;
    vistoMs += tramo;
    const ca = a.c >= VIGILANCIA.cierreP80;
    const cb = b.c >= VIGILANCIA.cierreP80;
    if (ca && cb) {
      cerradoMs += tramo;
      racha += tramo;
    } else if (ca !== cb) {
      // Cruce del 80 %: se interpola dónde ocurrió y se cuenta la parte cerrada dentro de la ventana.
      const tx = a.t + ((VIGILANCIA.cierreP80 - a.c) / (b.c - a.c)) * (b.t - a.t);
      const [cIni, cFin] = ca ? [a.t, tx] : [tx, b.t];
      const parte = Math.max(0, Math.min(cFin, fin) - Math.max(cIni, ini));
      cerradoMs += parte;
      if (ca) {
        racha += parte; // termina el cierre
        cerrar();
      } else {
        cerrar(); // empieza uno nuevo
        racha = parte;
      }
    } else {
      cerrar();
    }
  }
  cerrar();
  return { cerradoMs, seguidoMs, vistoMs };
}

/**
 * Lapsos (RT corregido ≥ lapso) y omisiones de la prueba, y cuántos ocurrieron con los ojos cerrados.
 * `inicio` es el performance.now() en que empezó la prueba (los eventos traen t relativo a él).
 */
export function lapsosConOjos(eventos: EventoPvt[], inicio: number, latenciaMs: number, lapsoMs: number, linea: PuntoOjo[]) {
  let lapsos = 0;
  let medidos = 0;
  let cerrados = 0;
  for (const e of eventos) {
    if (e.tipo === "anticipacion") continue;
    const duracion = e.tipo === "timeout" ? PVT.timeoutMs : e.rt;
    if (e.tipo === "respuesta" && e.rt - latenciaMs < lapsoMs) continue;
    lapsos++;
    const onset = inicio + e.t;
    const desde = onset - VIGILANCIA.antesDelLapsoMs;
    const hasta = onset + duracion;
    const { seguidoMs, vistoMs } = ojosEnVentana(linea, desde, hasta);
    if (vistoMs < (hasta - desde) * VIGILANCIA.coberturaMin) continue;
    medidos++;
    if (seguidoMs >= VIGILANCIA.ojosCerradosMs) cerrados++;
  }
  return { lapsos, medidos, cerrados };
}
