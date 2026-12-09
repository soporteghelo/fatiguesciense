// Combina las seis dimensiones en un semáforo y arma las recomendaciones.
//
// Regla: ROJO si alguna dimensión está en rojo, o si dos o más de las dimensiones medidas
// (sueño, somnolencia, PVT, rostro) están en ámbar. ÁMBAR si alguna está en ámbar.
// Un ámbar de sueño que es solo previsión (horas despierto al final del turno) no se suma para rojo,
// ni un ámbar del PVT sin referencia personal (cortes generales: puede ser su forma de usar el celular).
// La predicción del modelo de tres procesos solo puede llegar a ámbar (es un promedio poblacional).
import { EQUIPO } from "./equipo";
import { KSS, REFERENCIA } from "@/config";
import { categoriaPorFallas, PVT_BASE } from "./pvt";
import { cortesPersonales, fallasCon, lentoParejo } from "./referencia";
import type { DawsonResultado, Dimension, LineaBase, Nivel, OjosPvt, PvtResultado, Respuestas, RostroResumen, TpmResultado, Umbrales } from "./types";

const h = (x: number) => `${x.toFixed(1).replace(/\.0$/, "")} h`;
const pct = (x: number) => `${(x * 100).toFixed(0)} %`;
const n = (k: number, uno: string, varios: string) => `${k} ${k === 1 ? uno : varios}`;
export const horaTexto = (t: number) => new Date(t).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false });

export const duracionTexto = (s: number) => {
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return m ? (r ? `${m} min ${r} s` : `${m} min`) : `${r} s`;
};

export function dimSueno(d: DawsonResultado, u: Umbrales): Dimension {
  const fallas: string[] = [];
  if (!d.ok24) fallas.push(`durmió ${h(d.sueno24)} en las últimas 24 h (mínimo ${u.sueno24} h)`);
  if (!d.ok48) fallas.push(`durmió ${h(d.sueno48)} en las últimas 48 h (mínimo ${u.sueno48} h)`);
  if (!d.okVigilia) fallas.push(`al terminar el turno llevará ${h(d.vigiliaFin)} despierto, más que lo dormido en 48 h (${h(d.sueno48)})`);
  // Si solo falla la regla de vigilia, es una previsión para el final del turno (hoy durmió lo
  // suficiente): ámbar con controles (pausa, siesta), pero no se suma con otro ámbar para dar rojo.
  const soloVigilia = d.ok24 && d.ok48 && !d.okVigilia;
  return {
    clave: "sueno",
    titulo: "Sueño previo",
    nivel: (fallas.length === 0 ? 0 : fallas.length === 1 ? 1 : 2) as Nivel,
    ...(soloVigilia ? { prevision: true } : {}),
    valor: `${h(d.sueno24)} en 24 h · ${h(d.sueno48)} en 48 h`,
    detalle: fallas.length ? `Según el modelo de Dawson: ${fallas.join("; ")}.` : `Cumple las tres reglas de Dawson (≥${u.sueno24} h/24 h, ≥${u.sueno48} h/48 h y vigilia ≤ sueño de 48 h).`,
  };
}

export function dimKss(kss: number, u: Umbrales): Dimension {
  return {
    clave: "kss",
    titulo: "Somnolencia declarada (KSS)",
    nivel: kss >= u.kssRojo ? 2 : kss >= u.kssAmbar ? 1 : 0,
    valor: `${kss} de 9`,
    detalle: KSS[kss - 1] ?? "",
  };
}

const CATEGORIA = { alta: "alto", media: "medio", baja: "bajo" } as const;

/**
 * Tiempo de reacción.
 * - Sin referencia personal (la primera prueba de familiarización y luego 3 evaluaciones en buenas
 *   condiciones): cortes generales del PVT-B (desempeño alto = verde, medio = ámbar, bajo = rojo).
 *   Si es lento pero parejo (pocas fallas frente a su propio ritmo), el desempeño bajo queda en ámbar:
 *   puede ser su ritmo normal y se confirmará con la referencia.
 * - Con referencia: se compara la velocidad (1/RT) con la propia mediana, tolerando la variación
 *   normal de la persona. El desempeño bajo frente a su propio ritmo sigue siendo rojo siempre.
 */
export function dimPvt(p: PvtResultado | null, u: Umbrales, lb: LineaBase | null, sesionesRef = 0, familiarizacion = false): Dimension {
  const titulo = "Tiempo de reacción (PVT-B)";
  // Omitir la única medición objetiva no puede dar verde: queda en ámbar para que el supervisor confirme.
  if (!p || p.validos < 5)
    return { clave: "pvt", titulo, nivel: 1, valor: "No realizado", detalle: "No se completó la prueba de reacción: sin una medición objetiva, el supervisor debe confirmar la aptitud antes de iniciar." };
  const cortesU = { alta: u.pvtFallasAlta, media: u.pvtFallasMedia };
  const resumen = (fallas: number, lapso: number, cat: keyof typeof CATEGORIA) =>
    `${n(fallas - p.falsos, "lapso", "lapsos")} (≥${lapso} ms) y ${n(p.falsos, "falso inicio", "falsos inicios")} en ${p.validos} estímulos, ${duracionTexto(p.duracionS)}${p.anticipado ? " (terminó antes: resultado claro)" : ""}; desempeño ${CATEGORIA[cat]}`;
  if (!lb || lb.velocidad <= 0) {
    const fallas = p.lapsos + p.falsos;
    const categoria = p.categoria ?? "alta";
    let nivel: Nivel = categoria === "baja" ? 2 : categoria === "media" ? 1 : 0;
    const parejo = nivel === 2 && lentoParejo(p, cortesU);
    if (parejo) nivel = 1;
    // La prueba base da el umbral de lapso personal de hoy; a cambio, si en la prueba real se fue
    // haciendo bastante más lento que en la base, eso mismo es un signo de fatiga.
    const enlentecio = !!p.base && p.medianaRt >= p.base.medianaRt * (1 + PVT_BASE.enlentecimiento);
    if (enlentecio && nivel === 0) nivel = 1;
    const notaBase = p.base
      ? ` Prueba base de hoy: mediana ${Math.round(p.base.medianaRt)} ms, así que cuenta como lapso lo que pase de ${p.lapsoMs} ms.` +
        (enlentecio ? ` En la prueba real te hiciste ${pct(p.medianaRt / p.base.medianaRt - 1)} más lento que en la base: puede ser fatiga.` : "")
      : "";
    const formacion = familiarizacion
      ? `Es tu primera prueba en ${EQUIPO.este}: sirve para familiarizarte y no cuenta para tu referencia personal`
      : `Tu referencia personal se está formando (${Math.min(sesionesRef, REFERENCIA.minimo)} de ${REFERENCIA.minimo} evaluaciones en buenas condiciones)`;
    const notaParejo = parejo
      ? ` Tus tiempos son lentos pero parejos (mediana ${Math.round(p.medianaRt)} ms, casi sin respuestas mucho más lentas que tu propio ritmo): puede ser tu ritmo normal, por eso queda en ámbar y no en rojo hasta tener tu referencia.`
      : "";
    return {
      clave: "pvt",
      titulo,
      nivel,
      // Hacerse más lento que en su propia prueba base sí es un signo medido contra sí mismo: suma.
      ...(nivel === 1 && !enlentecio ? { provisional: true } : {}),
      valor: `Mediana ${Math.round(p.medianaRt)} ms · ${n(fallas, "falla", "fallas")}`,
      detalle: `${resumen(fallas, p.lapsoMs, categoria)}. ${formacion}; mientras tanto se usan los cortes generales del PVT-B.${notaBase}${notaParejo}`,
    };
  }
  const caida = 1 - p.velocidad / lb.velocidad;
  const cortes = cortesPersonales(lb, u);
  // Lapsos contados con su umbral personal: el desempeño bajo sigue siendo rojo siempre.
  const fallasP = fallasCon(p, lb.lapsoPersonal);
  const catP = categoriaPorFallas(fallasP, p.duracionS, cortesU);
  const tasaP = fallasP / Math.max(0.5, p.duracionS / 60);
  let nivel: Nivel = catP === "baja" || caida >= cortes.rojo ? 2 : caida >= cortes.ambar ? 1 : 0;
  const masFallas = catP === "media" && tasaP >= lb.tasaFallas + 2;
  if (nivel === 0 && masFallas) nivel = 1;
  const cambio = caida >= 0 ? `${pct(caida)} más lenta` : `${pct(-caida)} más rápida`;
  const notas = [
    `Comparado con tu referencia (${n(lb.sesiones, "evaluación", "evaluaciones")}): velocidad ${cambio} que tu normal; tu variación habitual es ±${(lb.cvVelocidad * 100).toFixed(1).replace(".", ",")} % y el aviso empieza en −${pct(cortes.ambar)}`,
    `mediana habitual ${Math.round(lb.medianaRt)} ms, hoy ${Math.round(p.medianaRt)} ms`,
  ];
  if (masFallas) notas.push(`${tasaP.toFixed(1)} fallas por minuto frente a ${lb.tasaFallas.toFixed(1)} habituales`);
  if (catP === "baja") notas.push("desempeño bajo incluso frente a tu propio ritmo");
  return {
    clave: "pvt",
    titulo,
    nivel,
    valor: `Mediana ${Math.round(p.medianaRt)} ms · ${caida >= 0 ? "−" : "+"}${pct(Math.abs(caida))} vs. tu normal`,
    detalle: `${notas.join("; ")}. ${resumen(fallasP, lb.lapsoPersonal, catP)}.`,
  };
}

/**
 * Rostro: lo medido durante el cuestionario y, si la cámara pudo mirar los ojos durante la prueba de
 * reacción, también lo de la prueba. Un lapso de la prueba con los ojos cerrados es casi seguro un
 * microsueño: 2 o más dan rojo, igual que 2 cierres de 1 s o más.
 */
export function dimRostro(r: RostroResumen | null, u: Umbrales, lb: LineaBase | null, ojos?: OjosPvt | null): Dimension {
  const titulo = "Signos en el rostro";
  const o = ojos && ojos.calidad !== "insuficiente" ? ojos : null;
  const rr = r && r.calidad !== "insuficiente" ? r : null;
  if (!rr && !o) {
    if (!r) return { clave: "rostro", titulo, nivel: null, valor: "Sin cámara", detalle: "No se usó la cámara en esta evaluación." };
    return { clave: "rostro", titulo, nivel: null, valor: "No concluyente", detalle: r.avisos.join(" ") };
  }
  const rojo: string[] = [];
  const ambar: string[] = [];
  const enPrueba = " durante la prueba de reacción";
  let unLapso = 0; // posición (1-based) del ámbar que viene de un solo lapso con ojos cerrados
  if (rr) {
    if (rr.perclos >= u.perclosRojo) rojo.push(`ojos cerrados el ${pct(rr.perclos)} del tiempo (PERCLOS)`);
    else if (rr.perclos >= u.perclosAmbar) ambar.push(`ojos cerrados el ${pct(rr.perclos)} del tiempo (PERCLOS)`);
    if (rr.cabeceosOjosCerrados >= 1) rojo.push(`${rr.cabeceosOjosCerrados} cabeceo${rr.cabeceosOjosCerrados > 1 ? "s" : ""} con los ojos cerrados`);
    if (rr.bostezos >= u.bostezosAmbar) ambar.push(n(rr.bostezos, "bostezo", "bostezos"));
    if (rr.cabeceos >= u.cabeceosAmbar) ambar.push(n(rr.cabeceos, "cabeceo", "cabeceos"));
  }
  if (o) {
    if (o.lapsosOjosCerrados >= 2) rojo.push(`${o.lapsosOjosCerrados} respuestas lentas o sin respuesta con los ojos cerrados${enPrueba} (microsueños)`);
    else if (o.lapsosOjosCerrados === 1) {
      ambar.push(`1 respuesta lenta o sin respuesta con los ojos cerrados${enPrueba}`);
      unLapso = ambar.length;
    }
    if (o.perclos >= u.perclosRojo) rojo.push(`ojos cerrados el ${pct(o.perclos)} del tiempo${enPrueba}`);
    else if (o.perclos >= u.perclosAmbar) ambar.push(`ojos cerrados el ${pct(o.perclos)} del tiempo${enPrueba}`);
  }
  // Cierres de ojos: se suman los del cuestionario y los de la prueba.
  const donde = (a: number, b: number) => (a && b ? ` (${a} en el cuestionario y ${b} en la prueba)` : b ? enPrueba : "");
  const micro = [rr?.microsuenos ?? 0, o?.microsuenos ?? 0];
  const largos = [rr?.cierresLargos ?? 0, o?.cierresLargos ?? 0];
  const totalMicro = micro[0] + micro[1];
  const totalLargos = largos[0] + largos[1];
  const textoMicro = n(totalMicro, "cierre de ojos de 1 s o más", "cierres de ojos de 1 s o más") + donde(micro[0], micro[1]);
  if (totalMicro >= u.microsuenosRojo) rojo.push(textoMicro);
  else if (totalMicro >= 1) ambar.push(textoMicro);
  if (totalLargos + totalMicro >= u.cierresLargosAmbar && totalLargos > 0) ambar.push(n(totalLargos, "parpadeo largo (≥0,5 s)", "parpadeos largos (≥0,5 s)") + donde(largos[0], largos[1]));
  if (lb && rr) {
    if (lb.duracionParpadeoMs && rr.duracionParpadeoMs >= lb.duracionParpadeoMs * 1.4) ambar.push(`parpadeos ${pct(rr.duracionParpadeoMs / lb.duracionParpadeoMs - 1)} más largos que tu referencia`);
    if (lb.perclos !== null && rr.perclos >= lb.perclos + 0.1 && rr.perclos < u.perclosAmbar) ambar.push(`PERCLOS 10 puntos sobre tu referencia`);
    if (lb.aperturaOjos && rr.aperturaOjos > 0 && rr.aperturaOjos < lb.aperturaOjos * 0.85) ambar.push(`párpados ${pct(1 - rr.aperturaOjos / lb.aperturaOjos)} más caídos que tu referencia`);
  }
  const nivel: Nivel = rojo.length ? 2 : ambar.length ? 1 : 0;
  // Un solo lapso con los ojos cerrados ya está dentro de las fallas de la prueba de reacción: si es
  // lo único que vio el rostro, es ámbar pero no se suma con otro ámbar para llegar a rojo.
  const soloUnLapso = nivel === 1 && ambar.length === 1 && unLapso === 1;
  const signos = [...rojo, ...ambar];
  const valor = [
    rr ? `PERCLOS ${pct(rr.perclos)} · ${Math.round(rr.parpadeosMin)} parpadeos/min` : "",
    o ? (o.lapsos ? `prueba: ${o.lapsosOjosCerrados} de ${o.lapsosMedidos} lapsos con ojos cerrados` : "prueba: ojos abiertos") : "",
  ].filter(Boolean).join(" · ");
  const avisos = [...(rr?.avisos ?? []), ...(r && !rr ? ["El cuestionario no tuvo una lectura del rostro suficiente."] : [])];
  return {
    clave: "rostro",
    titulo,
    nivel,
    ...(soloUnLapso ? { provisional: true } : {}),
    valor,
    detalle: (signos.length ? `Se observó: ${signos.join("; ")}.` : "Sin signos de somnolencia en el rostro.") + (avisos.length ? ` ${avisos.join(" ")}` : ""),
  };
}

export function dimModelo(m: TpmResultado, u: Umbrales): Dimension {
  const alto = m.kssMax >= u.modeloKssAmbar;
  return {
    clave: "modelo",
    titulo: "Somnolencia prevista en el turno",
    nivel: alto ? 1 : 0,
    valor: `KSS ${m.kssAhora.toFixed(1)} ahora → ${m.kssFin.toFixed(1)} al final`,
    detalle: alto
      ? `El modelo de tres procesos prevé su punto más bajo de alerta hacia las ${horaTexto(m.horaMax)} (KSS ${m.kssMax.toFixed(1)}).`
      : `El modelo de tres procesos no prevé somnolencia alta durante el turno (máximo KSS ${m.kssMax.toFixed(1)}).`,
  };
}

export function dimDeclaraciones(r: Respuestas): Dimension {
  const rojo: string[] = [];
  const ambar: string[] = [];
  if (r.alcohol) rojo.push("consumo de alcohol en las últimas 12 h");
  if (!r.enCondiciones) rojo.push("no se siente en condiciones de trabajar con seguridad");
  if (r.medicamento) ambar.push("medicamento que puede causar sueño");
  const nivel: Nivel = rojo.length ? 2 : ambar.length ? 1 : 0;
  return {
    clave: "declaraciones",
    titulo: "Declaraciones",
    nivel,
    valor: nivel ? "Requiere atención" : "Sin observaciones",
    detalle: nivel ? `Declaró: ${[...rojo, ...ambar].join("; ")}.` : r.alcohol === false
      ? "Sin alcohol, sin medicamentos que den sueño y se siente en condiciones."
      : "Sin medicamentos que den sueño y se siente en condiciones.",
  };
}

const MEDIDAS = ["sueno", "kss", "pvt", "rostro"];

export function nivelFinal(dims: Dimension[]): Nivel {
  if (dims.some((d) => d.nivel === 2)) return 2;
  if (dims.filter((d) => MEDIDAS.includes(d.clave) && d.nivel === 1 && !d.prevision && !d.provisional).length >= 2) return 2;
  if (dims.some((d) => d.nivel === 1)) return 1;
  return 0;
}

export function recomendaciones(nivel: Nivel, dims: Dimension[], ev: { sueno: DawsonResultado; modelo: TpmResultado; respuestas: Respuestas; tareaCritica: boolean }): string[] {
  const d = Object.fromEntries(dims.map((x) => [x.clave, x])) as Record<Dimension["clave"], Dimension>;
  const r: string[] = [];
  if (nivel === 2) {
    r.push(ev.tareaCritica ? "No inicies la conducción ni la operación de equipos. Comunica este resultado a tu supervisor." : "Comunica este resultado a tu supervisor antes de iniciar cualquier tarea de riesgo.");
    r.push("El supervisor define el control: descanso, reasignación a tarea no crítica o retiro. Repite la evaluación después del descanso.");
  } else if (nivel === 1) {
    r.push("Informa a tu supervisor y acuerden controles para el turno (trabajo acompañado, pausas programadas, reevaluación a mitad de turno).");
  }
  if (d.declaraciones?.nivel && ev.respuestas.alcohol) r.push("Declaraste consumo de alcohol: se aplica el procedimiento de la empresa.");
  if (ev.respuestas.medicamento) r.push("Consulta al médico ocupacional si tu medicamento puede causar somnolencia.");
  if (!ev.sueno.ok24 || !ev.sueno.ok48) r.push("Prioriza dormir 7 a 9 horas antes de tu próximo turno, en un lugar oscuro y silencioso.");
  if (!ev.sueno.okVigilia) r.push("Llevarás muchas horas despierto: aprovecha tu descanso para una siesta corta (10 a 20 min).");
  if ((d.kss?.nivel ?? 0) >= 1 || (d.rostro?.nivel ?? 0) >= 1) r.push("Haz una pausa activa de 5 minutos cada hora, hidrátate y no conduzcas solo.");
  if ((d.pvt?.nivel ?? 0) >= 1) r.push("Tu tiempo de reacción está más lento de lo esperado: evita tareas que exijan reacción rápida sin supervisión directa.");
  if (d.modelo?.nivel) r.push(`Programa una pausa antes de las ${horaTexto(ev.modelo.horaMax)}, cuando el modelo prevé menor alerta.`);
  if (nivel === 0) r.push("Mantén tus pausas e hidratación. Si durante el turno sientes sueño, detente y avisa.");
  return [...new Set(r)];
}
