// Resultado en lectura fácil para el trabajador: frases cortas, palabras de uso diario y pocas cifras.
// Se arma con lo medido (no con los textos técnicos), así sirve también para evaluaciones antiguas.
import type { Evaluacion, Umbrales } from "./types";

export type IconoFacil = "sueno" | "despierto" | "somnolencia" | "reaccion" | "rostro" | "hora" | "alcohol" | "malestar" | "medicina" | "bien";

export interface LecturaFacil {
  titulo: string;
  subtitulo: string;
  motivos: { icono: IconoFacil; texto: string }[];
  acciones: string[];
}

const MAX = 3; // más de tres ideas ya no se leen

/** 7,4 → "7 horas y media" (redondea a la media hora). */
export function horasFacil(x: number): string {
  const m = Math.round(x * 2) / 2;
  const enteras = Math.floor(m);
  const media = m - enteras === 0.5;
  if (!enteras) return media ? "media hora" : "nada";
  return `${enteras} ${enteras === 1 ? "hora" : "horas"}${media ? " y media" : ""}`;
}

/** 04:20 → "4:20 de la madrugada"; 16:05 → "4:05 de la tarde". */
export function horaFacil(t: number): string {
  const d = new Date(t);
  const h = d.getHours();
  const parte = h < 6 ? "de la madrugada" : h < 12 ? "de la mañana" : h < 19 ? "de la tarde" : "de la noche";
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${parte}`;
}

export function lecturaFacil(ev: Evaluacion, u: Umbrales): LecturaFacil {
  const nivelDe = (clave: string) => ev.dimensiones.find((d) => d.clave === clave)?.nivel ?? 0;
  const r = ev.respuestas;
  const s = ev.sueno;
  const critica = ev.turno.tareaCritica;
  const hizoPvt = !!ev.pvt && ev.pvt.validos >= 5;
  const horaBaja = horaFacil(ev.modelo.horaMax);

  // Motivos, de lo más grave a lo menos grave.
  const motivos: LecturaFacil["motivos"] = [];
  if (r.alcohol) motivos.push({ icono: "alcohol", texto: "Tomaste alcohol en las últimas 12 horas." });
  if (!r.enCondiciones) motivos.push({ icono: "malestar", texto: "Dijiste que no te sientes bien para trabajar." });
  if (!s.ok24) motivos.push({ icono: "sueno", texto: `Dormiste poco: ${horasFacil(s.sueno24)}. Lo mínimo es ${horasFacil(u.sueno24)}.` });
  else if (!s.ok48) motivos.push({ icono: "sueno", texto: "Dormiste poco en los últimos 2 días." });
  if (!s.okVigilia) motivos.push({ icono: "despierto", texto: `Al terminar el turno llevarás ${Math.round(s.vigiliaFin)} horas sin dormir.` });
  if (nivelDe("kss") >= 1) motivos.push({ icono: "somnolencia", texto: "Dijiste que tienes sueño." });
  if (nivelDe("pvt") >= 1) motivos.push({ icono: "reaccion", texto: hizoPvt ? "Reaccionaste más lento de lo normal." : "No hiciste la prueba de reacción." });
  if (nivelDe("rostro") >= 1) motivos.push({ icono: "rostro", texto: "La cámara vio señales de sueño en tu cara." });
  if (r.medicamento) motivos.push({ icono: "medicina", texto: "Tomaste una medicina que puede dar sueño." });
  if (nivelDe("modelo") >= 1) motivos.push({ icono: "hora", texto: `Te puede dar más sueño cerca de las ${horaBaja}.` });
  if (!motivos.length) {
    motivos.push({ icono: "bien", texto: "Dormiste lo suficiente." });
    if (hizoPvt) motivos.push({ icono: "bien", texto: "Reaccionaste bien en la prueba." });
  }

  if (ev.nivel === 2) {
    return {
      titulo: critica ? "Hoy no manejes ni operes equipos" : "Hoy no hagas trabajos de riesgo",
      subtitulo: "Avisa a tu supervisor ahora.",
      motivos: motivos.slice(0, MAX),
      acciones: [
        critica ? "No manejes ni operes equipos." : "No hagas trabajos de riesgo.",
        "Avisa a tu supervisor ahora.",
        "Descansa y vuelve a hacer el test.",
      ],
    };
  }
  if (ev.nivel === 1) {
    const acciones = ["Avisa a tu supervisor antes de empezar."];
    if (!s.okVigilia) acciones.push("En tu descanso, duerme una siesta corta (15 minutos).");
    if (nivelDe("modelo") >= 1) acciones.push(`Haz una pausa antes de las ${horaBaja}.`);
    if (nivelDe("kss") >= 1 || nivelDe("rostro") >= 1 || nivelDe("pvt") >= 1) acciones.push("Haz una pausa cada hora y toma agua.");
    if (!s.ok24 || !s.ok48) acciones.push("Hoy, al salir, duerme de 7 a 9 horas.");
    if (r.medicamento) acciones.push("Pregunta al médico por tu medicina.");
    return {
      titulo: "Puedes trabajar, con cuidado",
      subtitulo: "Antes de empezar, avisa a tu supervisor.",
      motivos: motivos.slice(0, MAX),
      acciones: [...new Set(acciones)].slice(0, MAX),
    };
  }
  return {
    titulo: "Puedes trabajar",
    subtitulo: "Estás bien para empezar tu turno.",
    motivos: motivos.slice(0, MAX),
    acciones: ["Toma agua y haz tus pausas.", "Si te da sueño, para y avisa a tu supervisor."],
  };
}

/** Texto para leer en voz alta. */
export function textoParaEscuchar(l: LecturaFacil): string {
  return [l.titulo + ".", l.subtitulo, "Por qué:", ...l.motivos.map((m) => m.texto), "Qué hacer:", ...l.acciones].join(" ");
}
