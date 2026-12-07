// Fallos corregidos en la revisión 1.2.0: cada prueba fija uno para que no vuelva.
import { beforeEach, describe, expect, it } from "vitest";
import { AJUSTES_INICIALES, errorAjustes, LS } from "../src/config";
import { dimRostro } from "../src/lib/decision";
import { curvaKss, evaluar } from "../src/lib/evaluar";
import { calcularPvt } from "../src/lib/pvt";
import { tableroEquipo } from "../src/lib/seguimiento";
import { construirSuenos } from "../src/lib/sueno";
import { predecir } from "../src/lib/tpm";
import type { Control, Evaluacion, EventoPvt, Perfil, Respuestas, RostroResumen } from "../src/lib/types";

const u = AJUSTES_INICIALES.umbrales;
const en = (dia: number, hora: number, min = 0) => new Date(2026, 9, dia, hora, min).getTime();
const respuestas: Respuestas = { dormir: "22:00", despertar: "06:00", horasSuenoAnterior: 8, siestaMin: 0, calidad: "buena", kss: 3, alcohol: false, medicamento: false, enCondiciones: true };

const nueva = (x: Partial<Evaluacion> = {}): Evaluacion => ({
  ...evaluar({
    trabajador: { nombre: "Quispe, Ana", dni: "12345678", empresa: "Demo", cargo: "", area: "" },
    turno: { inicio: en(14, 7), fin: en(14, 19), tareaCritica: true },
    respuestas,
    pvt: null,
    rostro: null,
    historial: [],
    ajustes: AJUSTES_INICIALES,
    ahora: en(14, 6, 30),
  }),
  ...x,
});

describe("ajustes", () => {
  it("los valores recomendados son válidos", () => {
    expect(errorAjustes(AJUSTES_INICIALES)).toBeNull();
    expect(errorAjustes({})).toBeNull();
  });
  it("rechaza un umbral en 0 (campo vacío) y los cortes invertidos", () => {
    expect(errorAjustes({ umbrales: { ...u, kssRojo: 0 } })).toMatch(/mayores que 0/);
    expect(errorAjustes({ umbrales: { ...u, kssAmbar: 9, kssRojo: 7 } })).toMatch(/KSS/);
    expect(errorAjustes({ umbrales: { ...u, perclosAmbar: 0.4 } })).toMatch(/PERCLOS/);
    expect(errorAjustes({ pvtSegundos: 0 })).toMatch(/duración/);
    expect(errorAjustes({ lapsoMs: 50 })).toMatch(/lapso/);
  });
});

describe("curva de KSS", () => {
  it("no se guarda con la evaluación y se recalcula igual que la original", () => {
    const e = nueva();
    expect(e.modelo.curva).toEqual([]);
    const original = predecir(construirSuenos(respuestas, e.fecha), Math.max(e.fecha, e.turno.inicio), e.turno.fin);
    expect(curvaKss(e)).toEqual(original.curva);
    expect(e.modelo.kssMax).toBe(original.kssMax);
  });
  it("las evaluaciones antiguas usan la curva que ya traían", () => {
    const curva = [{ t: 1, kss: 3, despierto: true }, { t: 2, kss: 4, despierto: true }];
    const e = nueva();
    expect(curvaKss({ ...e, modelo: { ...e.modelo, curva } })).toBe(curva);
  });
});

describe("PVT adaptativo", () => {
  const eventos: EventoPvt[] = Array.from({ length: 40 }, (_, i) => ({ tipo: "respuesta", rt: 250, t: i * 3000 }));
  it("\"terminó antes\" se mide contra el máximo configurado, no contra 180 s", () => {
    const base = { latenciaMs: 0, lapsoMs: 355, adaptativo: true };
    expect(calcularPvt(eventos, { ...base, duracionS: 120, maximoS: 120 }).anticipado).toBe(false);
    expect(calcularPvt(eventos, { ...base, duracionS: 60, maximoS: 120 }).anticipado).toBe(true);
    expect(calcularPvt(eventos, { ...base, duracionS: 120 }).anticipado).toBe(true);
  });
});

describe("rostro", () => {
  it("el texto de cierres de ojos concuerda en plural", () => {
    const r: RostroResumen = { segundosValidos: 60, segundosTotales: 60, fps: 30, perclos: 0, parpadeosMin: 15, duracionParpadeoMs: 200, cierresLargos: 0, microsuenos: 2, bostezos: 0, cabeceos: 0, cabeceosOjosCerrados: 0, aperturaOjos: 0.3, luz: 120, calidad: "buena", avisos: [] };
    expect(dimRostro(r, { ...u, microsuenosRojo: 3 }, null).detalle).toContain("2 cierres de ojos");
  });
});

describe("tablero del equipo", () => {
  it("agrupa evaluaciones y controles por trabajador", () => {
    const persona = (id: string): Perfil => ({ id, email: null, nombre: id, dni: null, rol: "usuario", empresa_id: "e", cargo: "", area: "", activo: true, bienvenida_vista: true, referencia_desde: null });
    const ahora = en(14, 8);
    const evs = [nueva({ id: "a1", usuarioId: "ana", nivel: 2, fecha: ahora - 3_600_000 }), nueva({ id: "a2", usuarioId: "ana", nivel: 0, fecha: ahora - 86_400_000 }), nueva({ id: "b1", usuarioId: "beto", nivel: 0, fecha: ahora - 3_600_000 })];
    const ctrl: Control = { id: "c1", evaluacion_id: "a1", usuario_id: "ana", supervisor_id: null, empresa_id: "e", tipo: "descanso", detalle: "", estado: "abierto", reevaluar_en: null, creado_en: "", cerrado_en: null };
    const t = tableroEquipo([persona("ana"), persona("beto"), persona("caro")], evs, [ctrl], ahora);
    expect(t.filas.map((f) => f.perfil.id)).toEqual(["ana", "caro", "beto"]);
    expect(t.filas[0].resumen.total).toBe(2);
    expect(t.filas[0].controlesAbiertos).toBe(1);
    expect(t.filas[0].resumen.alertas.some((a) => a.clave === "sinControl")).toBe(false);
    expect(t.porNivelHoy).toEqual([1, 0, 1]);
    expect(t.pendientesHoy).toBe(1);
  });
});

describe("historial del celular", () => {
  const datos = new Map<string, string>();
  beforeEach(() => {
    datos.clear();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => datos.get(k) ?? null,
      setItem: (k: string, v: string) => void datos.set(k, v),
      removeItem: (k: string) => void datos.delete(k),
    };
  });
  it("al recortar nunca descarta una evaluación que aún no subió a la nube", async () => {
    const { guardarHistorial } = await import("../src/lib/store");
    // 350 evaluaciones, de la más reciente a la más antigua; las 5 más antiguas siguen sin subir.
    const lista = Array.from({ length: 350 }, (_, i) => nueva({ id: `e${i}`, usuarioId: "ana", enNube: i < 345 }));
    const guardadas = guardarHistorial(lista);
    expect(guardadas).toHaveLength(300);
    expect(guardadas.filter((e) => !e.enNube).map((e) => e.id)).toEqual(["e345", "e346", "e347", "e348", "e349"]);
    expect(guardadas[0].id).toBe("e0");
    expect(JSON.parse(datos.get(LS.historial)!)).toHaveLength(300);
  });
});
