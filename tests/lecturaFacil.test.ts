import { describe, expect, it } from "vitest";
import { AJUSTES_INICIALES } from "../src/config";
import { evaluar } from "../src/lib/evaluar";
import { horaFacil, horasFacil, lecturaFacil } from "../src/lib/lecturaFacil";
import { calcularPvt } from "../src/lib/pvt";
import type { Respuestas } from "../src/lib/types";

const u = AJUSTES_INICIALES.umbrales;
const en = (dia: number, hora: number, min = 0) => new Date(2026, 9, dia, hora, min).getTime();
const resp = (x: Partial<Respuestas> = {}): Respuestas => ({
  dormir: "22:00", despertar: "06:00", horasSuenoAnterior: 8, siestaMin: 0, calidad: "buena",
  kss: 3, alcohol: false, medicamento: false, enCondiciones: true, ...x,
});
const pvtBueno = calcularPvt(Array.from({ length: 50 }, (_, i) => ({ tipo: "respuesta" as const, rt: 300 + (i % 5) * 5, t: i })), { latenciaMs: 70, lapsoMs: 355, duracionS: 180 });
const trabajador = { nombre: "Ana Quispe", dni: "40112233", empresa: "Contratista", cargo: "Operadora", area: "Mina" };

// Ninguna frase debe llevar términos técnicos.
const TECNICOS = /KSS|PVT|PERCLOS|Dawson|mediana|ms\b|lapso|referencia|modelo/i;

describe("lectura fácil", () => {
  it("redondea las horas a la media hora", () => {
    expect(horasFacil(7.4)).toBe("7 horas y media");
    expect(horasFacil(5)).toBe("5 horas");
    expect(horasFacil(1)).toBe("1 hora");
    expect(horasFacil(0.4)).toBe("media hora");
  });

  it("dice la hora como se habla", () => {
    expect(horaFacil(en(12, 4, 20))).toBe("4:20 de la madrugada");
    expect(horaFacil(en(12, 9, 5))).toBe("9:05 de la mañana");
    expect(horaFacil(en(12, 16, 0))).toBe("4:00 de la tarde");
    expect(horaFacil(en(12, 21, 30))).toBe("9:30 de la noche");
    expect(horaFacil(en(12, 0, 15))).toBe("12:15 de la madrugada");
  });

  it("verde: puede trabajar, con frases simples", () => {
    const ev = evaluar({ trabajador, turno: { inicio: en(12, 7), fin: en(12, 19), tareaCritica: true }, respuestas: resp(), pvt: pvtBueno, rostro: null, historial: [], ajustes: AJUSTES_INICIALES, ahora: en(12, 6, 40) });
    const l = lecturaFacil(ev, u);
    expect(l.titulo).toBe("Puedes trabajar");
    expect(l.motivos.map((m) => m.texto)).toContain("Dormiste lo suficiente.");
    expect(l.acciones.length).toBeLessThanOrEqual(3);
  });

  it("rojo con poco sueño y sueño declarado: no manejar, máximo 3 motivos, sin tecnicismos", () => {
    const ev = evaluar({ trabajador, turno: { inicio: en(12, 19), fin: en(13, 7), tareaCritica: true }, respuestas: resp({ dormir: "02:00", despertar: "06:00", horasSuenoAnterior: 5, kss: 8, medicamento: true }), pvt: null, rostro: null, historial: [], ajustes: AJUSTES_INICIALES, ahora: en(12, 18, 30) });
    const l = lecturaFacil(ev, u);
    expect(ev.nivel).toBe(2);
    expect(l.titulo).toBe("Hoy no manejes ni operes equipos");
    expect(l.motivos[0].texto).toBe("Dormiste poco: 4 horas. Lo mínimo es 5 horas.");
    expect(l.motivos.length).toBeLessThanOrEqual(3);
    for (const t of [l.titulo, l.subtitulo, ...l.motivos.map((m) => m.texto), ...l.acciones]) expect(t).not.toMatch(TECNICOS);
  });

  it("alcohol va primero; sin tarea crítica dice 'trabajos de riesgo'", () => {
    const ev = evaluar({ trabajador, turno: { inicio: en(12, 7), fin: en(12, 19), tareaCritica: false }, respuestas: resp({ alcohol: true }), pvt: pvtBueno, rostro: null, historial: [], ajustes: AJUSTES_INICIALES, ahora: en(12, 6, 40) });
    const l = lecturaFacil(ev, u);
    expect(l.titulo).toBe("Hoy no hagas trabajos de riesgo");
    expect(l.motivos[0].icono).toBe("alcohol");
  });

  it("ámbar por turno de noche: avisa al supervisor y sugiere siesta", () => {
    const ev = evaluar({ trabajador, turno: { inicio: en(12, 19), fin: en(13, 7), tareaCritica: false }, respuestas: resp({ dormir: "23:00", despertar: "06:30", horasSuenoAnterior: 7 }), pvt: pvtBueno, rostro: null, historial: [], ajustes: AJUSTES_INICIALES, ahora: en(12, 18, 24) });
    const l = lecturaFacil(ev, u);
    expect(ev.nivel).toBe(1);
    expect(l.titulo).toBe("Puedes trabajar, con cuidado");
    expect(l.motivos.some((m) => m.icono === "despierto")).toBe(true);
    expect(l.acciones[0]).toBe("Avisa a tu supervisor antes de empezar.");
    expect(l.acciones).toContain("En tu descanso, duerme una siesta corta (15 minutos).");
  });
});
