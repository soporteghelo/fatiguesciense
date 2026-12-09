// Ojos durante la prueba de reacción: cruce de lapsos con la cámara y su efecto en el semáforo.
import { describe, expect, it } from "vitest";
import { AJUSTES_INICIALES } from "../src/config";
import { dimRostro, nivelFinal } from "../src/lib/decision";
import { AnalizadorRostro } from "../src/lib/face/analyzer";
import type { Muestra } from "../src/lib/face/features";
import { lapsosConOjos, ojosEnVentana, type PuntoOjo, VIGILANCIA } from "../src/lib/face/vigilancia";
import type { EventoPvt, OjosPvt } from "../src/lib/types";

const u = AJUSTES_INICIALES.umbrales;

/** Línea de tiempo a 10 cuadros/s con los ojos cerrados en los tramos dados (ms), sin cuadros en los huecos. */
function linea(hastaMs: number, cerrados: [number, number][], huecos: [number, number][] = []): PuntoOjo[] {
  const out: PuntoOjo[] = [];
  for (let t = 0; t <= hastaMs; t += VIGILANCIA.intervaloMs) {
    if (huecos.some(([a, b]) => t > a && t < b)) continue;
    out.push({ t, c: cerrados.some(([a, b]) => t >= a && t <= b) ? 0.95 : 0.05 });
  }
  return out;
}

const ojos = (x: Partial<OjosPvt> = {}): OjosPvt => ({
  segundosValidos: 90, fps: 10, perclos: 0.02, cierresLargos: 0, microsuenos: 0,
  lapsos: 3, lapsosMedidos: 3, lapsosOjosCerrados: 0, calidad: "buena", ...x,
});

describe("lapsos con los ojos cerrados", () => {
  // Estímulos a los 5 s, 10 s y 15 s; latencia 70 ms y lapso 355 ms.
  const eventos: EventoPvt[] = [
    { tipo: "respuesta", rt: 300, t: 5000 }, // normal
    { tipo: "respuesta", rt: 900, t: 10000 }, // lapso
    { tipo: "respuesta", rt: 1500, t: 15000 }, // lapso
  ];

  it("cuenta como microsueño el lapso con los ojos cerrados, no el que tuvo los ojos abiertos", () => {
    const l = linea(20000, [[14800, 16200]]); // ojos cerrados 1,4 s alrededor del 3.er estímulo
    expect(lapsosConOjos(eventos, 0, 70, 355, l)).toEqual({ lapsos: 2, medidos: 2, cerrados: 1 });
  });

  it("un parpadeo normal durante un lapso no lo convierte en microsueño", () => {
    const l = linea(20000, [[10200, 10350]]);
    expect(lapsosConOjos(eventos, 0, 70, 355, l).cerrados).toBe(0);
  });

  it("los ojos cerrados que pasan por encima del estímulo cuentan aunque ahí no se analicen cuadros", () => {
    // Sin cuadros entre 9,85 y 10,15 s (ventana reservada al estímulo): el cierre sigue antes y después.
    const l = linea(20000, [[9500, 10900]], [[9850, 10150]]);
    expect(ojosEnVentana(l, 9500, 10900).vistoMs).toBeGreaterThan(1300);
    expect(lapsosConOjos(eventos, 0, 70, 355, l).cerrados).toBe(1);
  });

  it("un lapso que la cámara no vio (rostro fuera de cuadro) no se juzga", () => {
    const l: PuntoOjo[] = linea(20000, []).map((p) => (p.t > 9000 && p.t < 11500 ? { ...p, c: null } : p));
    expect(lapsosConOjos(eventos, 0, 70, 355, l)).toEqual({ lapsos: 2, medidos: 1, cerrados: 0 });
  });

  it("usa la hora de inicio de la prueba para ubicar cada estímulo", () => {
    const inicio = 123456;
    const l = linea(20000, [[14800, 16200]]).map((p) => ({ ...p, t: p.t + inicio }));
    expect(lapsosConOjos(eventos, inicio, 70, 355, l).cerrados).toBe(1);
  });

  it("una omisión de 30 s con parpadeos normales (suman >1 s cerrados, pero ninguno seguido) no es microsueño", () => {
    // 20 parpadeos de 150 ms repartidos en la omisión: 3 s en total con los ojos cerrados.
    const parpadeos: [number, number][] = Array.from({ length: 20 }, (_, i) => [10500 + i * 1400, 10650 + i * 1400]);
    const l = linea(45000, parpadeos);
    expect(ojosEnVentana(l, 10000, 40000).cerradoMs).toBeGreaterThan(1000);
    expect(lapsosConOjos([{ tipo: "timeout", t: 10000 }], 0, 70, 355, l)).toEqual({ lapsos: 1, medidos: 1, cerrados: 0 });
  });

  it("una omisión (30 s sin responder) con los ojos cerrados también cuenta", () => {
    const l = linea(45000, [[12000, 14000]]);
    expect(lapsosConOjos([{ tipo: "timeout", t: 10000 }], 0, 70, 355, l)).toEqual({ lapsos: 1, medidos: 1, cerrados: 1 });
  });
});

describe("analizador durante la prueba", () => {
  it("con la tolerancia de la prueba, un cierre de 1,4 s cortado por la ventana del estímulo es un microsueño", () => {
    const ref = { earAbierto: 0.3, bsAbierto: 0.08, bsCerrado: 0.5, mandibula: 0.03 };
    const muestra = (t: number, c: number): Muestra => ({ t, rostro: true, ear: 0.3 * (1 - 0.8 * c), parpadeo: 0.08 + 0.75 * c, mandibula: 0.03, pitch: -10, yaw: 2, tamano: 0.2, luz: 120 });
    const correr = (dtMax?: number) => {
      const a = new AnalizadorRostro({ ref, dtMax });
      for (let t = 0; t <= 30000; t += 100) {
        if (t > 10000 && t < 10350) continue; // sin cuadros alrededor del estímulo
        a.agregar(muestra(t, t >= 9500 && t <= 10900 ? 1 : 0));
      }
      return a.resumen();
    };
    expect(correr(VIGILANCIA.dtMax).microsuenos).toBe(1);
    expect(correr().microsuenos).toBe(0); // con la tolerancia normal (250 ms) el cierre se perdía
  });
});

describe("semáforo con los ojos de la prueba", () => {
  it("un solo lapso con ojos cerrados no se suma con el ámbar de la prueba (ya está dentro de ese ámbar)", () => {
    const pvtAmbar = { clave: "pvt" as const, titulo: "Tiempo de reacción", nivel: 1 as const, valor: "", detalle: "" };
    const d = dimRostro(null, u, null, ojos({ lapsosOjosCerrados: 1 }));
    expect(d.nivel).toBe(1);
    expect(nivelFinal([pvtAmbar, d])).toBe(1);
    // Con otro signo del rostro distinto del lapso, sí es un segundo hallazgo.
    const r = {
      segundosValidos: 60, segundosTotales: 60, fps: 30, perclos: 0.2, parpadeosMin: 15, duracionParpadeoMs: 150,
      cierresLargos: 0, microsuenos: 0, bostezos: 0, cabeceos: 0, cabeceosOjosCerrados: 0, aperturaOjos: 0.3, luz: 120,
      calidad: "buena" as const, avisos: [],
    };
    expect(nivelFinal([pvtAmbar, dimRostro(r, u, null, ojos({ lapsosOjosCerrados: 1 }))])).toBe(2);
  });

  it("2 lapsos con los ojos cerrados dan rojo; 1 da ámbar; ninguno no cambia nada", () => {
    expect(dimRostro(null, u, null, ojos({ lapsosOjosCerrados: 2 })).nivel).toBe(2);
    const uno = dimRostro(null, u, null, ojos({ lapsosOjosCerrados: 1 }));
    expect(uno.nivel).toBe(1);
    expect(uno.detalle).toMatch(/ojos cerrados durante la prueba de reacción/);
    expect(dimRostro(null, u, null, ojos()).nivel).toBe(0);
  });

  it("suma los cierres de 1 s o más del cuestionario y de la prueba", () => {
    const r = {
      segundosValidos: 60, segundosTotales: 60, fps: 30, perclos: 0.02, parpadeosMin: 15, duracionParpadeoMs: 150,
      cierresLargos: 0, microsuenos: 1, bostezos: 0, cabeceos: 0, cabeceosOjosCerrados: 0, aperturaOjos: 0.3, luz: 120,
      calidad: "buena" as const, avisos: [],
    };
    expect(dimRostro(r, u, null).nivel).toBe(1);
    const d = dimRostro(r, u, null, ojos({ microsuenos: 1 }));
    expect(d.nivel).toBe(2);
    expect(d.detalle).toMatch(/1 en el cuestionario y 1 en la prueba/);
  });

  it("si la cámara no vio bien los ojos durante la prueba, no se usa", () => {
    expect(dimRostro(null, u, null, ojos({ lapsosOjosCerrados: 3, calidad: "insuficiente" })).nivel).toBeNull();
  });
});
