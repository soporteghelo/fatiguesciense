// Función "instalar" de apps-script-backend/Code.gs: crea las pestañas y encabezados en la hoja
// y la carpeta que indica el usuario. Corre en el emulador de tools/gas_fake.cjs.
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { cargarCodeGs } = require("../tools/gas_fake.cjs");

const PESTANAS = ["Empresas", "Perfiles", "Evaluaciones", "Referencias", "Controles", "Auditoria"];
const plano = (x: unknown) => JSON.parse(JSON.stringify(x));

function encabezados(libro: any, nombre: string): string[] {
  const sh = libro.getSheetByName(nombre);
  return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
}
function columnas(env: any, nombre: string): string[] {
  return Object.keys(env.sandbox.ESQUEMA[nombre]);
}

describe("instalar", () => {
  it("sin carpeta no hace nada y explica qué falta", () => {
    const env = cargarCodeGs(undefined, { sinHojaActiva: true });
    expect(() => env.sandbox.instalar()).toThrow(/Falta ID_CARPETA/);
    expect(env.props.ID_HOJA).toBeUndefined();
  });

  it("script suelto y sin hoja: crea la hoja dentro de la carpeta con todas las pestañas", () => {
    const env = cargarCodeGs(undefined, { sinHojaActiva: true });
    const carpeta = env.nuevaCarpeta("SSOMA Fatiga");
    env.sandbox.INSTALACION.ID_CARPETA = carpeta.getId();
    const r = plano(env.sandbox.instalar());

    expect(r.creada).toBe(true);
    expect(r.carpeta).toBe("SSOMA Fatiga");
    const libro = env.libros[r.idHoja];
    expect(env.archivos[r.idHoja].padres).toEqual([carpeta.getId()]);
    // Solo las pestañas del sistema: la "Hoja 1" vacía se borra.
    expect(libro.getSheets().map((h: any) => h.getName())).toEqual(PESTANAS);
    for (const p of PESTANAS) {
      expect(encabezados(libro, p)).toEqual(columnas(env, p));
      expect(libro.getSheetByName(p).getFrozenRows()).toBe(1);
    }
    expect(encabezados(libro, "Evaluaciones").at(-1)).toBe("datos");
    expect(env.props.ID_HOJA).toBe(r.idHoja);
    expect(env.props.ID_CARPETA).toBe(carpeta.getId());
    expect(env.props.SECRETO).toMatch(/^[0-9a-f]{64}$/);
    expect(r.informe.join("\n")).toMatch(/Perfiles: creada con 15 columnas/);
  });

  it("acepta las direcciones completas de la hoja y de la carpeta, y la app escribe ahí", () => {
    const env = cargarCodeGs(undefined, { sinHojaActiva: true });
    const carpeta = env.nuevaCarpeta("Fatiga");
    const libro = env.nuevoLibro("Datos de fatiga", carpeta);
    Object.assign(env.sandbox.INSTALACION, {
      ID_HOJA: `https://docs.google.com/spreadsheets/d/${libro.getId()}/edit#gid=0`,
      ID_CARPETA: `https://drive.google.com/drive/folders/${carpeta.getId()}?usp=sharing`,
      URL_APP: "https://fatiga.vercel.app/",
    });
    const r = plano(env.sandbox.instalar());
    expect(r.creada).toBe(false);
    expect(r.idHoja).toBe(libro.getId());
    expect(env.props.URL_APP).toBe("https://fatiga.vercel.app");

    const alta = env.sandbox.atender_({ accion: "registrarse", datos: { email: "", clave: "secreta1", nombre: "Ana", dni: "10000001" } });
    expect(alta.ok).toBe(true);
    expect(libro.getSheetByName("Perfiles").getLastRow()).toBe(2);
  });

  it("carpeta u hoja que no existen: error claro", () => {
    const env = cargarCodeGs(undefined, { sinHojaActiva: true });
    env.sandbox.INSTALACION.ID_CARPETA = "carpeta-que-no-existe";
    expect(() => env.sandbox.instalar()).toThrow(/No encuentro la carpeta "carpeta-que-no-existe"/);
    env.sandbox.INSTALACION.ID_CARPETA = env.nuevaCarpeta("x").getId();
    env.sandbox.INSTALACION.ID_HOJA = "hoja-que-no-existe";
    expect(() => env.sandbox.instalar()).toThrow(/No encuentro la hoja de cálculo "hoja-que-no-existe"/);
    expect(env.props.ID_HOJA).toBeUndefined();
  });

  it("se puede repetir: no borra datos ni cambia la clave de las sesiones", () => {
    const env = cargarCodeGs(undefined, { sinHojaActiva: true });
    env.sandbox.INSTALACION.ID_CARPETA = env.nuevaCarpeta("x").getId();
    const r1 = plano(env.sandbox.instalar());
    const alta = env.sandbox.atender_({ accion: "registrarse", datos: { email: "", clave: "secreta1", nombre: "Ana", dni: "10000001" } });
    const secreto = env.props.SECRETO;
    env.sandbox.INSTALACION.ID_HOJA = r1.idHoja;
    const r2 = plano(env.sandbox.instalar());
    expect(r2.idHoja).toBe(r1.idHoja);
    expect(r2.informe.every((l: string) => l.endsWith("ya estaba lista"))).toBe(true);
    expect(env.props.SECRETO).toBe(secreto);
    expect(env.libros[r1.idHoja].getSheetByName("Perfiles").getLastRow()).toBe(2);
    expect(env.sandbox.atender_({ accion: "perfil", datos: {}, token: alta.datos.token }).ok).toBe(true);
  });

  it("completa una pestaña de una versión anterior y no toca una ajena", () => {
    const env = cargarCodeGs(undefined, { sinHojaActiva: true });
    const libro = env.nuevoLibro("Datos");
    const viejos = columnas(env, "Perfiles").slice(0, -2);
    const perfiles = libro.insertSheet("Perfiles");
    perfiles.getRange(1, 1, 1, viejos.length).setValues([viejos]);
    perfiles.getRange(2, 1, 1, 2).setValues([["u1", "a@b.pe"]]);
    const ajena = libro.insertSheet("Controles");
    ajena.getRange(1, 1, 2, 2).setValues([["Fecha", "Monto"], ["hoy", "10"]]);

    Object.assign(env.sandbox.INSTALACION, { ID_HOJA: libro.getId(), ID_CARPETA: env.nuevaCarpeta("x").getId() });
    const informe = plano(env.sandbox.instalar()).informe.join("\n");
    expect(informe).toMatch(/Perfiles: se agregaron las columnas clave_hash, version_sesion/);
    expect(informe).toMatch(/Controles: REVISAR/);
    expect(encabezados(libro, "Perfiles")).toEqual(columnas(env, "Perfiles"));
    expect(libro.getSheetByName("Perfiles").getRange(2, 1, 1, 2).getValues()[0]).toEqual(["u1", "a@b.pe"]);
    expect(encabezados(libro, "Controles")).toEqual(["Fecha", "Monto"]);
  });
});

describe("desde el menú de la hoja", () => {
  it("al abrir la hoja aparece el menú Test de Fatiga", () => {
    const env = cargarCodeGs(undefined, { respuestas: [] });
    env.sandbox.onOpen();
    expect(env.estado.menu.nombre).toBe("Test de Fatiga");
    expect(plano(env.estado.menu.items).map((x: string[]) => x[1])).toEqual(["instalar", "respaldar", "programarRespaldoDiario"]);
  });

  it("pide hoja, carpeta y dirección en ventanas; hoja vacía = esta misma hoja", () => {
    const env = cargarCodeGs(undefined, { respuestas: [] });
    const carpeta = env.nuevaCarpeta("Fatiga");
    env.respuestas.push("", `https://drive.google.com/drive/folders/${carpeta.getId()}`, "https://app.ejemplo.pe/");
    const r = plano(env.sandbox.instalar());
    expect(env.estado.ventanas.filter((v: any) => v.tipo === "prompt")).toHaveLength(3);
    expect(r.idHoja).toBe(env.SpreadsheetApp.getActiveSpreadsheet().getId());
    expect(env.props.ID_CARPETA).toBe(carpeta.getId());
    expect(env.props.URL_APP).toBe("https://app.ejemplo.pe");
    const aviso = env.estado.ventanas.at(-1);
    expect(aviso.tipo).toBe("alert");
    expect(aviso.texto).toMatch(/Evaluaciones: creada/);
  });

  it("Cancelar no instala nada", () => {
    const env = cargarCodeGs(undefined, { respuestas: [null] });
    expect(env.sandbox.instalar()).toBeNull();
    expect(env.props.ID_HOJA).toBeUndefined();
    expect(env.estado.ventanas).toHaveLength(1);
  });
});

describe("respaldos", () => {
  it("copia la hoja en Respaldos y guarda solo las 30 más recientes", () => {
    const env = cargarCodeGs(undefined, { sinHojaActiva: true });
    const carpeta = env.nuevaCarpeta("Fatiga");
    env.sandbox.INSTALACION.ID_CARPETA = carpeta.getId();
    env.sandbox.instalar();
    const respaldos = carpeta.createFolder("Respaldos");
    for (let d = 1; d <= 30; d++) {
      env.archivos[env.props.ID_HOJA].makeCopy(`Respaldo Test de Fatiga 2026-11-${String(d).padStart(2, "0")} 03.00`, respaldos);
    }
    const nombre = env.sandbox.respaldar();
    expect(nombre).toMatch(/^Respaldo Test de Fatiga \d{4}-\d{2}-\d{2} \d{2}\.\d{2}$/);
    const vivos: string[] = [];
    const it = respaldos.getFiles();
    while (it.hasNext()) vivos.push(it.next().getName());
    expect(vivos).toHaveLength(30);
    expect(vivos).toContain(nombre);
    expect(vivos).not.toContain("Respaldo Test de Fatiga 2026-11-01 03.00");
  });

  it("sin instalar, respaldar avisa; el respaldo diario no se duplica", () => {
    const env = cargarCodeGs(undefined, { sinHojaActiva: true });
    expect(() => env.sandbox.respaldar()).toThrow(/Primero ejecuta "instalar"/);
    env.sandbox.programarRespaldoDiario();
    env.sandbox.programarRespaldoDiario();
    expect(env.disparadores).toHaveLength(1);
    expect(env.disparadores[0].hora).toBe(3);
  });
});
