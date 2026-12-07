import { describe, expect, it } from "vitest";
import { AJUSTES_INICIALES } from "../src/config";
import { dimPvt } from "../src/lib/decision";
import { evaluar } from "../src/lib/evaluar";
import { calcularPvt, categoriaPorFallas, evaluarAdaptativo, PVT_BA } from "../src/lib/pvt";
import { cortesPersonales, lineaBase, sesionRef, sesionesReferencia } from "../src/lib/referencia";
import type { CategoriaPvt, Evaluacion, EventoPvt, Respuestas } from "../src/lib/types";

const u = AJUSTES_INICIALES.umbrales;

/** Generador pseudoaleatorio con semilla (resultados repetibles). */
function rng(semilla: number) {
  let s = semilla >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Simula una prueba de 3 min: cada estímulo es falla con probabilidad pFalla. */
function simular(pFalla: number, azar: () => number, rtBase = 260): EventoPvt[] {
  const ev: EventoPvt[] = [];
  let t = 1000 + azar() * 3000;
  while (t < 180_000) {
    const falla = azar() < pFalla;
    const rt = falla ? (azar() < 0.15 ? 60 : 380 + azar() * 500) : rtBase - 40 + azar() * 80;
    ev.push({ tipo: "respuesta", rt, t });
    t += rt + 1000 + azar() * 3000;
  }
  return ev;
}

/** Aplica la regla adaptativa como lo hace la app: revisa después de cada respuesta. */
function adaptativa(ev: EventoPvt[]): { categoria: CategoriaPvt; ms: number } {
  for (let i = 0; i < ev.length; i++) {
    const hasta = ev.slice(0, i + 1);
    const e = ev[i];
    const ms = e.t + (e.tipo === "respuesta" ? e.rt : 0);
    const d = evaluarAdaptativo(hasta, 0, 355).decision;
    if (d && ms >= PVT_BA.minimoMs) return { categoria: d, ms };
  }
  const fallas = ev.filter((e) => e.tipo !== "respuesta" || e.rt < 100 || e.rt >= 355).length;
  return { categoria: categoriaPorFallas(fallas, 180), ms: 180_000 };
}

describe("PVT adaptativo (PVT-BA)", () => {
  it("usa los cortes que configura la empresa, no siempre 6 y 16", () => {
    // 7 fallas en los primeros 70 s: con el corte por defecto (6) ya no puede ser "alta".
    const ev: EventoPvt[] = Array.from({ length: 30 }, (_, i) => ({ tipo: "respuesta" as const, rt: i % 4 === 0 && i < 28 ? 420 : 250, t: i * 2500 }));
    expect(evaluarAdaptativo(ev, 0, 355).pAlta).toBe(0);
    expect(evaluarAdaptativo(ev, 0, 355, { alta: 9, media: 20 }).pAlta).toBeGreaterThan(0);
  });

  it("termina antes y coincide con la prueba completa de 3 min en la gran mayoría de casos", () => {
    const azar = rng(42);
    let iguales = 0;
    let total = 0;
    let duracion = 0;
    let cruzadas = 0; // alta ↔ baja: el error grave
    for (let i = 0; i < 600; i++) {
      const p = azar() * 0.4;
      const ev = simular(p, azar);
      const completa = calcularPvt(ev, { latenciaMs: 0, lapsoMs: 355, duracionS: 180 }).categoria;
      const a = adaptativa(ev);
      total++;
      duracion += a.ms;
      if (a.categoria === completa) iguales++;
      if ((a.categoria === "alta" && completa === "baja") || (a.categoria === "baja" && completa === "alta")) cruzadas++;
    }
    const acuerdo = iguales / total;
    const media = duracion / total / 1000;
    console.log(`acuerdo ${(acuerdo * 100).toFixed(1)} % · duración media ${media.toFixed(0)} s · cruzadas ${cruzadas}`);
    expect(acuerdo).toBeGreaterThan(0.85);
    expect(media).toBeLessThan(120); // la prueba completa dura 180 s
    expect(cruzadas).toBe(0);
  });

  it("una persona descansada termina en alrededor de un minuto y medio", () => {
    const azar = rng(7);
    const durs = Array.from({ length: 50 }, () => adaptativa(simular(0.02, azar)));
    expect(durs.every((d) => d.categoria === "alta")).toBe(true);
    const media = durs.reduce((a, d) => a + d.ms, 0) / durs.length / 1000;
    console.log(`descansado: duración media ${media.toFixed(0)} s`);
    expect(media).toBeGreaterThan(45);
    expect(media).toBeLessThan(110);
  });

  it("muchas fallas terminan pronto en desempeño bajo", () => {
    const r = adaptativa(simular(0.6, rng(3)));
    expect(r.categoria).toBe("baja");
    expect(r.ms).toBeLessThan(90_000);
  });
});

// ---------- Referencia personal ----------

const resp = (x: Partial<Respuestas> = {}): Respuestas => ({
  dormir: "22:00", despertar: "06:00", horasSuenoAnterior: 8, siestaMin: 0, calidad: "buena",
  kss: 3, alcohol: false, medicamento: false, enCondiciones: true, ...x,
});
const trabajador = { nombre: "Persona Lenta", dni: "45000001", empresa: "Demo", cargo: "Operador", area: "Mina" };
const dia = (d: number, h = 6) => new Date(2026, 9, d, h, 30).getTime();

function pvtCon(rtMedio: number, semilla: number, equipo?: "tactil" | "pc") {
  const azar = rng(semilla);
  // Corregidos sin latencia; ~45 estímulos en ~110 s
  const ev: EventoPvt[] = Array.from({ length: 45 }, (_, i) => ({ tipo: "respuesta" as const, rt: rtMedio - 30 + azar() * 60, t: i * 2500 }));
  return calcularPvt(ev, { latenciaMs: 0, lapsoMs: 355, duracionS: 110, adaptativo: true, equipo });
}

function sesion(historial: Evaluacion[], d: number, rt: number, x: Partial<Respuestas> = {}, equipo?: "tactil" | "pc"): Evaluacion {
  return evaluar({
    trabajador,
    turno: { inicio: dia(d, 7), fin: dia(d, 19), tareaCritica: true },
    respuestas: resp(x),
    pvt: pvtCon(rt, d, equipo),
    rostro: null,
    historial,
    ajustes: AJUSTES_INICIALES,
    ahora: dia(d),
  });
}

describe("referencia personal", () => {
  it("la primera es de familiarización; se forma con 3 evaluaciones en buenas condiciones y descarta las que no califican", () => {
    let h: Evaluacion[] = [];
    h = [sesion(h, 1, 300), ...h];
    expect(h[0].familiarizacion).toBe(true);
    expect(h[0].dimensiones.find((d) => d.clave === "pvt")!.detalle).toMatch(/familiarizarte/);
    h = [sesion(h, 2, 300), ...h];
    expect(h[0].familiarizacion).toBe(false);
    h = [sesion(h, 3, 305, { kss: 7 }), ...h]; // somnoliento: no cuenta
    h = [sesion(h, 4, 298, { alcohol: true }), ...h]; // no cuenta
    h = [sesion(h, 5, 302), ...h];
    expect(sesionesReferencia(h, trabajador.dni).length).toBe(2);
    expect(lineaBase(h, trabajador.dni)).toBeNull();
    h = [sesion(h, 6, 299), ...h];
    const lb = lineaBase(h, trabajador.dni)!;
    expect(lb.sesiones).toBe(3);
    expect(lb.medianaRt).toBeGreaterThan(285);
    expect(lb.medianaRt).toBeLessThan(315);
  });

  it("una persona naturalmente lenta queda en verde frente a su propia referencia", () => {
    // Mediana ~330 ms: con cortes generales tendría lapsos frecuentes; con su referencia es su normal.
    let h: Evaluacion[] = [];
    for (let d = 1; d <= 4; d++) h = [sesion(h, d, 330), ...h];
    const hoy = sesion(h, 5, 335);
    const pvt = hoy.dimensiones.find((x) => x.clave === "pvt")!;
    expect(hoy.lineaBase).not.toBeNull();
    expect(pvt.nivel).toBe(0);
    expect(pvt.detalle).toMatch(/referencia/);
  });

  it("una persona rápida que hoy está 25 % más lenta sale en rojo aunque su tiempo sea 'normal' para otros", () => {
    let h: Evaluacion[] = [];
    for (let d = 1; d <= 4; d++) h = [sesion(h, d, 220), ...h];
    const lb = lineaBase(h, trabajador.dni)!;
    const hoy = pvtCon(295, 99); // −25 % de velocidad, sin lapsos
    expect(dimPvt(hoy, u, lb, 4).nivel).toBe(2);
    const leve = pvtCon(250, 98); // ~−12 %
    expect(dimPvt(leve, u, lb, 4).nivel).toBe(1);
    expect(dimPvt(pvtCon(225, 97), u, lb, 4).nivel).toBe(0);
  });

  it("arma la referencia por separado en el celular y en la computadora", () => {
    // Referencia formada en el celular (~300 ms).
    let h: Evaluacion[] = [];
    for (let d = 1; d <= 4; d++) h = [sesion(h, d, 300), ...h];
    expect(lineaBase(h, trabajador.dni)).not.toBeNull();
    // Primera prueba en la computadora: no usa la referencia del celular y es de familiarización.
    const pc1 = sesion(h, 5, 250, {}, "pc");
    expect(pc1.pvt!.equipo).toBe("pc");
    expect(pc1.lineaBase).toBeNull();
    expect(pc1.familiarizacion).toBe(true);
    h = [pc1, ...h];
    for (let d = 6; d <= 8; d++) h = [sesion(h, d, 250, {}, "pc"), ...h];
    // Cada equipo tiene la suya y no se mezclan.
    const lbPc = lineaBase(h, trabajador.dni, { equipo: "pc" })!;
    const lbCel = lineaBase(h, trabajador.dni, { equipo: "tactil" })!;
    expect(lbPc.sesiones).toBe(3);
    expect(lbPc.medianaRt).toBeLessThan(270);
    expect(lbCel.sesiones).toBe(3);
    expect(lbCel.medianaRt).toBeGreaterThan(285);
    // Sin tipo (evaluaciones antiguas) cuenta como celular.
    expect(lineaBase(h, trabajador.dni)!.medianaRt).toBe(lbCel.medianaRt);
    // De vuelta en el celular, la referencia del celular sigue igual y la prueba no es de familiarización.
    const cel = sesion(h, 9, 300);
    expect(cel.familiarizacion).toBe(false);
    expect(cel.lineaBase!.medianaRt).toBeGreaterThan(285);
  });

  it("sin referencia usa los cortes generales del PVT-B", () => {
    const p = calcularPvt(
      Array.from({ length: 60 }, (_, i) => ({ tipo: "respuesta" as const, rt: i % 6 === 0 ? 420 : 260, t: i * 3000 })),
      { latenciaMs: 0, lapsoMs: 355, duracionS: 180 },
    );
    expect(p.categoria).toBe("media"); // 10 lapsos
    const d = dimPvt(p, u, null, 1);
    expect(d.nivel).toBe(1);
    expect(d.detalle).toMatch(/1 de 3/);
  });
});

// ---------- Personas lentas, familiarización, latencia y persistencia ----------

/**
 * Prueba realista de 3 min (como corre mientras se forma la referencia): RT con distribución casi normal
 * alrededor de `mediana` (ms, ya corregidos), más una fracción `pLapso` de respuestas muy lentas
 * (500-1500 ms, lapsos de atención típicos de la fatiga). Latencia táctil incluida en el RT crudo.
 */
function pvtReal(mediana: number, semilla: number, pLapso = 0, latenciaMs = 70) {
  const a = rng(semilla);
  const ev: EventoPvt[] = [];
  let t = 1500;
  while (t < 180_000) {
    const g = (a() + a() + a() + a() - 2) * 1.7;
    const rt = (a() < pLapso ? 500 + a() * 1000 : mediana + g * 40) + latenciaMs;
    ev.push({ tipo: "respuesta", rt, t });
    t += rt + 1000 + a() * 3000;
  }
  return calcularPvt(ev, { latenciaMs, lapsoMs: 355, duracionS: 180 });
}

function sesionReal(historial: Evaluacion[], d: number, pvt: ReturnType<typeof pvtReal>, extra: Partial<Parameters<typeof evaluar>[0]> = {}) {
  return evaluar({
    trabajador, turno: { inicio: dia(d, 7), fin: dia(d, 19), tareaCritica: true }, respuestas: resp(), pvt, rostro: null,
    historial, ajustes: AJUSTES_INICIALES, ahora: dia(d), ...extra,
  });
}
const nivelPvt = (e: Evaluacion) => e.dimensiones.find((x) => x.clave === "pvt")!.nivel;

describe("referencia de personas lentas o poco hábiles con el celular", () => {
  it("lenta pero pareja (mediana 350 ms): ámbar mientras se forma, forma su referencia y luego queda en verde", () => {
    let h: Evaluacion[] = [];
    for (let d = 1; d <= 4; d++) {
      const ev = sesionReal(h, d, pvtReal(350, d));
      expect(ev.pvt!.categoria).toBe("baja"); // con el corte general de 355 ms sería rojo
      expect(nivelPvt(ev)).toBe(1); // ...pero es pareja: ámbar, no rojo
      h = [ev, ...h];
    }
    expect(lineaBase(h, trabajador.dni)).not.toBeNull(); // 1 de familiarización + 3
    const hoy = sesionReal(h, 5, pvtReal(352, 77));
    expect(nivelPvt(hoy)).toBe(0);
    // Y si un día esa misma persona tiene lapsos de atención, se detecta frente a su propio ritmo.
    expect(nivelPvt(sesionReal(h, 5, pvtReal(350, 78, 0.35)))).toBe(2);
  });

  it("lenta y con muchos lapsos (patrón de fatiga) sigue en rojo y no forma referencia", () => {
    let h: Evaluacion[] = [];
    for (let d = 1; d <= 5; d++) {
      const ev = sesionReal(h, d, pvtReal(340, d, 0.3));
      expect(nivelPvt(ev)).toBe(2);
      h = [ev, ...h];
    }
    expect(sesionesReferencia(h, trabajador.dni).length).toBe(0);
  });

  it("una mediana no plausible (> 450 ms) no forma referencia", () => {
    let h: Evaluacion[] = [];
    for (let d = 1; d <= 5; d++) h = [sesionReal(h, d, pvtReal(480, d)), ...h];
    expect(sesionesReferencia(h, trabajador.dni).length).toBe(0);
  });

  it("la referencia se guarda aparte y no se pierde cuando el historial se recorta", () => {
    let h: Evaluacion[] = [];
    for (let d = 1; d <= 4; d++) h = [sesionReal(h, d, pvtReal(300, d)), ...h];
    const guardadas = h.filter((e) => sesionesReferencia([e], trabajador.dni).length).map(sesionRef);
    expect(guardadas.length).toBe(3);
    const lb = lineaBase([], trabajador.dni, { guardadas })!; // historial vacío
    expect(lb.sesiones).toBe(3);
    const hoy = sesionReal([], 5, pvtReal(300, 55), { referenciasGuardadas: guardadas });
    expect(hoy.familiarizacion).toBe(false);
    expect(hoy.lineaBase?.sesiones).toBe(3);
  });

  it("cambiar la latencia táctil en Ajustes no descuadra la referencia", () => {
    let h: Evaluacion[] = [];
    for (let d = 1; d <= 4; d++) h = [sesionReal(h, d, pvtReal(260, d)), ...h];
    // Misma persona, mismo celular: el supervisor baja la latencia de 70 a 40 ms.
    const ajustes = { ...AJUSTES_INICIALES, latenciaMs: 40 };
    const crudo = pvtReal(260, 91); // RT crudo = 260 + 70
    const ev = calcularPvt(crudo.rts.map((rt, i) => ({ tipo: "respuesta" as const, rt: rt + 70, t: i * 3000 })), { latenciaMs: 40, lapsoMs: 355, duracionS: 180 });
    const lb = lineaBase(h, trabajador.dni, { latenciaMs: 40 })!;
    expect(Math.round(lb.medianaRt)).toBeGreaterThan(280); // recalculada a la nueva latencia
    expect(dimPvt(ev, ajustes.umbrales, lb, 3).nivel).toBe(0);
    // Sin recalcular habría salido como 10 % más lenta:
    const vieja = lineaBase(h, trabajador.dni)!;
    expect(1 - ev.velocidad / vieja.velocidad).toBeGreaterThan(0.08);
  });

  it("los cortes personales tienen tope aunque la referencia sea muy variable", () => {
    const lb = { cvVelocidad: 0.15 } as Parameters<typeof cortesPersonales>[0];
    const c = cortesPersonales(lb, u);
    expect(c.ambar).toBeCloseTo(0.2);
    expect(c.rojo).toBeCloseTo(0.3);
  });
});

describe("prueba de reacción omitida", () => {
  it("no puede dar verde", () => {
    const ev = evaluar({
      trabajador, turno: { inicio: dia(1, 7), fin: dia(1, 19), tareaCritica: false }, respuestas: resp(), pvt: null, rostro: null,
      historial: [], ajustes: AJUSTES_INICIALES, ahora: dia(1),
    });
    expect(nivelPvt(ev)).toBe(1);
    expect(ev.nivel).toBe(1);
  });
});
