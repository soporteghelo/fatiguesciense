import { describe, expect, it } from "vitest";
import { resumenPersona, rojosSinControl, tableroEquipo } from "../src/lib/seguimiento";
import type { Control, Evaluacion, Nivel, Perfil } from "../src/lib/types";

const AHORA = new Date(2026, 9, 14, 8, 0).getTime();
const DIA = 86_400_000;

/** Evaluación mínima para el seguimiento: solo lo que usa (nivel, sueño, KSS, PVT vs. referencia). */
function ev(diasAtras: number, nivel: Nivel, x: { sueno?: number; kss?: number; vel?: number; usuario?: string } = {}): Evaluacion {
  return {
    id: `e${diasAtras}-${x.usuario ?? "a"}`,
    fecha: AHORA - diasAtras * DIA - 3_600_000,
    nivel,
    usuarioId: x.usuario ?? "a",
    sueno: { sueno24: x.sueno ?? 7.5, sueno48: 15, vigiliaFin: 14, ok24: true, ok48: true, okVigilia: true },
    respuestas: { kss: x.kss ?? 3 },
    pvt: x.vel === undefined ? null : { velocidad: 4 * (1 + x.vel / 100) },
    lineaBase: x.vel === undefined ? null : { velocidad: 4 },
  } as unknown as Evaluacion;
}

const persona = (id: string, nombre: string): Perfil => ({
  id, nombre, email: null, dni: id, rol: "usuario", empresa_id: "x", cargo: "", area: "", activo: true, bienvenida_vista: true, referencia_desde: null,
});

describe("seguimiento por persona", () => {
  it("sin patrones no hay alertas", () => {
    const r = resumenPersona([0, 1, 2, 3, 4].map((d) => ev(d, 0)), AHORA);
    expect(r.alertas).toEqual([]);
    expect(r.conteo7).toEqual([5, 0, 0]);
    expect(r.suenoPromedio).toBeCloseTo(7.5);
  });

  it("detecta racha de ámbar o rojo y rojo de hoy", () => {
    const r = resumenPersona([ev(0, 2), ev(1, 1), ev(2, 1), ev(3, 0)], AHORA);
    expect(r.racha).toBe(3);
    expect(r.alertas.map((a) => a.clave)).toEqual(expect.arrayContaining(["rojo", "racha"]));
    expect(r.alertas[0].nivel).toBe(2);
  });

  it("detecta deuda de sueño, somnolencia sostenida y reacción más lenta que la referencia", () => {
    const r = resumenPersona([0, 1, 2, 3, 4].map((d) => ev(d, 0, { sueno: 4.5, kss: 6, vel: -8 })), AHORA);
    const claves = r.alertas.map((a) => a.clave);
    expect(claves).toEqual(expect.arrayContaining(["sueno", "kss", "lento"]));
    expect(r.alertas.find((a) => a.clave === "sueno")!.nivel).toBe(2); // < 5 h
    expect(Math.round(r.velocidadReciente!)).toBe(-8);
  });

  it("marca los rojos sin control registrado", () => {
    const evs = [ev(0, 2), ev(2, 2)];
    const ctrls = [{ evaluacion_id: evs[1].id }] as Pick<Control, "evaluacion_id">[];
    expect(rojosSinControl(evs, ctrls, AHORA).map((e) => e.id)).toEqual([evs[0].id]);
    expect(resumenPersona(evs, AHORA, 1).alertas.some((a) => a.clave === "sinControl")).toBe(true);
  });
});

describe("tablero del equipo", () => {
  it("cuenta evaluados del turno, pendientes y ordena por prioridad", () => {
    const gente = [persona("a", "Ana"), persona("b", "Beto"), persona("c", "Carla")];
    const evs = [ev(0, 2, { usuario: "a" }), ev(0, 0, { usuario: "b" }), ev(3, 0, { usuario: "c" })];
    const ctrls: Control[] = [];
    const t = tableroEquipo(gente, evs, ctrls, AHORA);
    expect(t.evaluadosHoy).toBe(2);
    expect(t.pendientesHoy).toBe(1);
    expect(t.porNivelHoy).toEqual([1, 0, 1]);
    expect(t.filas[0].perfil.nombre).toBe("Ana"); // rojo hoy, primero
    expect(t.filas[t.filas.length - 1].perfil.nombre).toBe("Beto"); // verde, al final
  });
});
