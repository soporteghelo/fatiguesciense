// Servidor Apps Script (apps-script-backend/Code.gs) corriendo en el emulador de tools/gas_fake.cjs.
// Replica los casos de supabase/tests/rls.sql: lo que cada rol puede ver y cambiar.
import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { cargarCodeGs } = require("../tools/gas_fake.cjs");

type Resp = { ok: boolean; datos?: any; error?: string; codigo?: string; token?: string };

let env: any;
const llamar = (accion: string, datos: any = {}, token?: string): Resp =>
  JSON.parse(JSON.stringify(env.sandbox.atender_({ accion, token, datos })));
const ok = (r: Resp) => {
  if (!r.ok) throw new Error(r.error);
  return r.datos;
};

const T: Record<string, string> = {};
const ID: Record<string, string> = {};
let empA = "";
let empB = "";

function evaluacion(id: string, usuario: string, nivel = 0, fecha = "2026-12-01T08:00:00.000Z") {
  return { id, usuario_id: usuario, empresa_id: "falsa", fecha, nivel, tarea_critica: false, kss: 3, sueno24: 7, sueno48: 14, datos: { pvt: { n: 1 } } };
}

beforeAll(() => {
  env = cargarCodeGs();
  // El primero queda como admin.
  const adm = ok(llamar("registrarse", { email: "Admin@Demo.pe", clave: "secreta1", nombre: "Ana Admin", dni: "10000001" }));
  T.admin = adm.token;
  ID.admin = adm.usuario.id;
  ok(llamar("guardar_empresa", { nombre: "Minera A", codigo: "min-a" }, T.admin));
  ok(llamar("guardar_empresa", { nombre: "Minera B", codigo: "MIN-B" }, T.admin));
  const emps = ok(llamar("empresas", {}, T.admin));
  empA = emps.find((e: any) => e.codigo === "MIN-A").id;
  empB = emps.find((e: any) => e.codigo === "MIN-B").id;
  const DNIS: Record<string, string> = { sup: "20000002", u1: "44556677", u2: "20000003", otro: "20000004", suelto: "20000005" };
  for (const [k, cod] of [["sup", "MIN-A"], ["u1", "min-a"], ["u2", "MIN-A"], ["otro", "MIN-B"], ["suelto", ""]]) {
    // "suelto" se registra sin correo: es opcional.
    const r = ok(llamar("registrarse", { email: k === "suelto" ? "" : `${k}@demo.pe`, clave: "secreta1", nombre: `Persona ${k}`, codigo_empresa: cod, dni: DNIS[k] }));
    T[k] = r.token;
    ID[k] = r.usuario.id;
  }
  ok(llamar("editar_perfil", { id: ID.sup, cambios: { rol: "supervisor" } }, T.admin));
  ok(llamar("subir_evaluaciones", { filas: [evaluacion("e1", ID.u1, 2), evaluacion("e1b", ID.u1, 0, "2026-12-02T08:00:00.000Z")], referencias: [{ id: "r1", usuario_id: ID.u1, fecha: "2026-12-01", sesion: { mediana: 300 } }] }, T.u1));
  ok(llamar("subir_evaluaciones", { filas: [evaluacion("e2", ID.u2, 1)] }, T.u2));
  ok(llamar("subir_evaluaciones", { filas: [evaluacion("e3", ID.otro, 0)] }, T.otro));
});

describe("cuentas y sesiones", () => {
  it("el primero es admin, los demás usuario, con la empresa del código", () => {
    expect(ok(llamar("perfil", {}, T.admin)).rol).toBe("admin");
    const p = ok(llamar("perfil", {}, T.u1));
    expect(p.rol).toBe("usuario");
    expect(p.empresa_id).toBe(empA);
    expect(p.empresa.nombre).toBe("Minera A");
    expect(p.clave_hash).toBeUndefined();
    expect(p.version_sesion).toBeUndefined();
    const suelto = ok(llamar("perfil", {}, T.suelto));
    expect(suelto.empresa_id).toBeNull();
    expect([suelto.cargo, suelto.area]).toEqual(["", ""]); // texto vacío, no null (los campos del formulario)
  });

  it("DNI obligatorio y único; correo opcional pero único", () => {
    const base = { clave: "secreta1", nombre: "Nueva Persona" };
    expect(llamar("registrarse", { ...base, email: "ADMIN@demo.pe", dni: "30000001" }).error).toMatch(/correo/);
    expect(llamar("registrarse", { ...base, dni: "44556677" }).error).toMatch(/ya tiene una cuenta/);
    expect(llamar("registrarse", { ...base, dni: "" }).error).toMatch(/DNI/);
    expect(llamar("registrarse", { ...base, dni: "12" }).error).toMatch(/DNI/);
    expect(llamar("registrarse", { ...base, dni: "30000001", clave: "123" }).error).toMatch(/al menos/);
    expect(llamar("registrarse", { ...base, dni: "30000001", nombre: "" }).error).toMatch(/nombres/);
    expect(ok(llamar("perfil", {}, T.suelto)).email).toBeNull();
  });

  it("ingresar con DNI y contraseña, contraseña incorrecta y bloqueo tras 5 fallos", () => {
    expect(ok(llamar("ingresar", { dni: "20000003", clave: "secreta1" })).usuario.id).toBe(ID.u2);
    expect(ok(llamar("ingresar", { dni: " 20000005 ", clave: "secreta1" })).usuario.id).toBe(ID.suelto); // sin correo
    expect(llamar("ingresar", { dni: "20000003", clave: "otra" }).error).toMatch(/DNI o contraseña incorrectos/);
    for (let i = 0; i < 5; i++) expect(llamar("ingresar", { dni: "99999999", clave: "x" }).error).toMatch(/incorrectos/);
    expect(llamar("ingresar", { dni: "99999999", clave: "x" }).error).toMatch(/15 minutos/);
  });

  it("el admin pone una contraseña nueva a quien no tiene correo; los demás no pueden", () => {
    const r = ok(llamar("registrarse", { dni: "30000009", clave: "secreta1", nombre: "Sin Correo" }));
    expect(llamar("restablecer_clave", { id: r.usuario.id, clave: "nueva123" }, T.sup).codigo).toBe("permiso");
    expect(llamar("restablecer_clave", { id: r.usuario.id, clave: "123" }, T.admin).error).toMatch(/al menos/);
    ok(llamar("restablecer_clave", { id: r.usuario.id, clave: "nueva123" }, T.admin));
    expect(llamar("perfil", {}, r.token).codigo).toBe("sesion"); // su sesión anterior se cerró
    expect(llamar("ingresar", { dni: "30000009", clave: "nueva123" }).ok).toBe(true);
  });

  it("sin ficha, con ficha alterada o de recuperación: sesión vencida", () => {
    expect(llamar("perfil").codigo).toBe("sesion");
    const [c, f] = T.u1.split(".");
    expect(llamar("perfil", {}, c + "x." + f).codigo).toBe("sesion");
    expect(llamar("perfil", {}, c + "." + f.slice(1)).codigo).toBe("sesion");
    expect(llamar("nada", {}, T.u1).error).toMatch(/desconocida/);
  });

  it("cambiar la contraseña anula las demás sesiones y entrega una ficha nueva", () => {
    const r = ok(llamar("registrarse", { email: "cambia@demo.pe", clave: "secreta1", nombre: "Cambia Clave", dni: "30000002" }));
    const resp = llamar("cambiar_clave", { clave: "nueva123" }, r.token);
    expect(resp.ok).toBe(true);
    expect(resp.token).toBeTruthy();
    expect(llamar("perfil", {}, r.token).codigo).toBe("sesion");
    expect(llamar("perfil", {}, resp.token).ok).toBe(true);
    expect(llamar("ingresar", { dni: "30000002", clave: "secreta1" }).ok).toBe(false);
    expect(llamar("ingresar", { dni: "30000002", clave: "nueva123" }).ok).toBe(true);
  });

  it("recuperar contraseña: enlace por correo que se canjea por una sesión", () => {
    expect(llamar("recuperar_clave", { dni: "20000003" }).error).toMatch(/no está configurada/);
    env.props.URL_APP = "https://app.ejemplo.pe/";
    expect(ok(llamar("recuperar_clave", { dni: "20000003" })).enviado).toBe(true);
    expect(ok(llamar("recuperar_clave", { dni: "88888888" })).enviado).toBe(true); // no existe: misma respuesta
    expect(ok(llamar("recuperar_clave", { dni: "20000005" })).enviado).toBe(true); // sin correo: misma respuesta
    expect(env.estado.correos).toHaveLength(1);
    expect(env.estado.correos[0].to).toBe("u2@demo.pe");
    const enlace = /https:\/\/app\.ejemplo\.pe\/\?recuperar=(\S+)/.exec(env.estado.correos[0].body)!;
    const ficha = decodeURIComponent(enlace[1]);
    expect(llamar("perfil", {}, ficha).codigo).toBe("sesion"); // una ficha de recuperación no es sesión
    const s = ok(llamar("canjear_recuperacion", { token: ficha }));
    expect(s.usuario.id).toBe(ID.u2);
    T.u2 = llamar("cambiar_clave", { clave: "otra1234" }, s.token).token!;
    expect(llamar("canjear_recuperacion", { token: ficha }).ok).toBe(false); // ya no sirve
  });

  it("un texto que empieza con = no se vuelve fórmula", () => {
    const r = ok(llamar("registrarse", { email: "formula@demo.pe", clave: "secreta1", nombre: "=HYPERLINK(1)", dni: "30000003" }));
    expect(ok(llamar("perfil", {}, r.token)).nombre).toBe("=HYPERLINK(1)");
  });
});

describe("alcance de lectura", () => {
  const ids = (r: Resp) => ok(r).map((x: any) => x.id).sort();

  it("el trabajador solo ve lo suyo", () => {
    expect(ids(llamar("evaluaciones", {}, T.u1))).toEqual(["e1", "e1b"]);
    expect(ids(llamar("evaluaciones", { usuario_id: ID.u2 }, T.u1))).toEqual([]);
    expect(ids(llamar("perfiles", {}, T.u1))).toEqual([ID.u1]);
    expect(ok(llamar("empresas", {}, T.u1)).map((e: any) => e.id)).toEqual([empA]);
    expect(ok(llamar("referencias", { usuario_id: ID.u1 }, T.u1))).toEqual([{ mediana: 300 }]);
    expect(ok(llamar("referencias", { usuario_id: ID.u1 }, T.u2))).toEqual([]);
  });

  it("el supervisor ve su empresa y no la otra", () => {
    expect(ids(llamar("evaluaciones", {}, T.sup))).toEqual(["e1", "e1b", "e2"]);
    expect(ids(llamar("perfiles", {}, T.sup))).toEqual([ID.sup, ID.u1, ID.u2].sort());
    expect(ok(llamar("referencias", { usuario_id: ID.u1 }, T.sup))).toHaveLength(1);
  });

  it("el admin ve todo, ordenado por fecha y con datos", () => {
    const r = ok(llamar("evaluaciones", {}, T.admin));
    expect(r.map((x: any) => x.id)).toEqual(["e1b", "e1", "e2", "e3"]);
    expect(r[1].datos).toEqual({ pvt: { n: 1 } });
    expect(ok(llamar("evaluaciones", { nivel: 2 }, T.admin)).map((x: any) => x.id)).toEqual(["e1"]);
    expect(ok(llamar("evaluaciones", { desde: "2026-12-02" }, T.admin)).map((x: any) => x.id)).toEqual(["e1b"]);
  });
});

describe("escrituras", () => {
  it("la evaluación queda con la empresa del trabajador y no se duplica", () => {
    const e = ok(llamar("evaluaciones", { usuario_id: ID.u1 }, T.u1)).find((x: any) => x.id === "e1");
    expect(e.empresa_id).toBe(empA);
    expect(ok(llamar("subir_evaluaciones", { filas: [evaluacion("e1", ID.u1)] }, T.u1))).toEqual({ evaluaciones: 0, referencias: 0 });
  });

  it("no se sube a nombre de otro", () => {
    expect(llamar("subir_evaluaciones", { filas: [evaluacion("x", ID.u2)] }, T.u1).codigo).toBe("permiso");
  });

  it("el trabajador no se cambia rol, empresa ni estado; sí su nombre", () => {
    ok(llamar("actualizar_mi_perfil", { nombre: " Uno ", rol: "admin", empresa_id: empB, activo: false }, T.u1));
    const p = ok(llamar("perfil", {}, T.u1));
    expect([p.nombre, p.rol, p.empresa_id, p.activo]).toEqual(["Uno", "usuario", empA, true]);
    expect(llamar("editar_perfil", { id: ID.u2, cambios: { nombre: "x" } }, T.u1).codigo).toBe("permiso");
    // El DNI ya fijado no lo cambia el usuario.
    ok(llamar("actualizar_mi_perfil", { dni: "99999999" }, T.u1));
    expect(ok(llamar("perfil", {}, T.u1)).dni).toBe("44556677");
  });

  it("el supervisor anota y crea controles solo en su empresa", () => {
    ok(llamar("anotar_evaluacion", { id: "e1", nota: "Conversado" }, T.sup));
    expect(llamar("anotar_evaluacion", { id: "e3", nota: "x" }, T.sup).codigo).toBe("permiso");
    expect(llamar("anotar_evaluacion", { id: "e1", nota: "x" }, T.u1).codigo).toBe("permiso");
    ok(llamar("crear_control", { usuario_id: ID.u1, evaluacion_id: "e1", tipo: "descanso", detalle: "30 min" }, T.sup));
    expect(llamar("crear_control", { usuario_id: ID.otro, tipo: "descanso" }, T.sup).codigo).toBe("permiso");
    expect(llamar("crear_control", { usuario_id: ID.u1, tipo: "siesta" }, T.sup).error).toMatch(/inválido/);
    const c = ok(llamar("controles", {}, T.u1));
    expect(c).toHaveLength(1);
    expect(c[0].supervisor_id).toBe(ID.sup);
    expect(ok(llamar("controles", {}, T.otro))).toHaveLength(0);
    ok(llamar("editar_control", { id: c[0].id, cambios: { estado: "cerrado" } }, T.sup));
    const cerrado = ok(llamar("controles", {}, T.sup))[0];
    expect(cerrado.estado).toBe("cerrado");
    expect(cerrado.cerrado_en).toBeTruthy();
    expect(llamar("editar_control", { id: c[0].id, cambios: { estado: "abierto" } }, T.u1).codigo).toBe("permiso");
    expect(llamar("borrar_control", { id: c[0].id }, T.sup).codigo).toBe("permiso");
    // La nota llegó y la columna pesada se conservó.
    const e1 = ok(llamar("evaluaciones", { usuario_id: ID.u1 }, T.sup)).find((x: any) => x.id === "e1");
    expect(e1.nota).toBe("Conversado");
    expect(e1.datos).toEqual({ pvt: { n: 1 } });
  });

  it("el supervisor cambia solo los ajustes de su empresa", () => {
    ok(llamar("guardar_empresa", { id: empA, nombre: "Hackeada", codigo: "HACK", ajustes: { kss: 7 } }, T.sup));
    const e = ok(llamar("empresas", {}, T.sup))[0];
    expect([e.nombre, e.codigo, e.ajustes]).toEqual(["Minera A", "MIN-A", { kss: 7 }]);
    expect(llamar("guardar_empresa", { id: empB, ajustes: {} }, T.sup).codigo).toBe("permiso");
    expect(llamar("guardar_empresa", { nombre: "Nueva", codigo: "NUEVA" }, T.sup).codigo).toBe("permiso");
    // El admin guardando solo ajustes conserva nombre y código.
    ok(llamar("guardar_empresa", { id: empA, ajustes: { kss: 8 } }, T.admin));
    const e2 = ok(llamar("empresas", {}, T.admin)).find((x: any) => x.id === empA);
    expect([e2.nombre, e2.codigo, e2.ajustes]).toEqual(["Minera A", "MIN-A", { kss: 8 }]);
    expect(llamar("guardar_empresa", { nombre: "Minera A", codigo: "x" }, T.admin).error).toMatch(/código/);
  });

  it("reiniciar referencia: el supervisor de la empresa sí, el trabajador no", () => {
    expect(llamar("reiniciar_referencia", { usuario_id: ID.u1 }, T.u1).codigo).toBe("permiso");
    expect(llamar("reiniciar_referencia", { usuario_id: ID.otro }, T.sup).codigo).toBe("permiso");
    ok(llamar("reiniciar_referencia", { usuario_id: ID.u1 }, T.sup));
    expect(ok(llamar("referencias", { usuario_id: ID.u1 }, T.u1))).toEqual([]);
    expect(ok(llamar("perfil", {}, T.u1)).referencia_desde).toBeTruthy();
  });

  it("solo el admin edita y borra evaluaciones y ve la auditoría", () => {
    expect(llamar("editar_evaluacion", { id: "e2", cambios: { nivel: 0 } }, T.sup).codigo).toBe("permiso");
    expect(llamar("borrar_evaluacion", { id: "e2" }, T.sup).codigo).toBe("permiso");
    expect(llamar("auditoria", {}, T.sup).codigo).toBe("permiso");
    ok(llamar("editar_evaluacion", { id: "e2", cambios: { nivel: 0 } }, T.admin));
    expect(llamar("editar_evaluacion", { id: "e2", cambios: { nivel: 5 } }, T.admin).error).toMatch(/Nivel/);
    ok(llamar("borrar_evaluacion", { id: "e1" }, T.admin));
    expect(ok(llamar("controles", {}, T.admin))).toHaveLength(0); // en cascada
    const ev = ok(llamar("evaluaciones", {}, T.admin));
    expect(ev.map((x: any) => x.id)).toEqual(["e1b", "e2", "e3"]);
    expect(ev.every((x: any) => x.datos?.pvt?.n === 1)).toBe(true); // la reescritura conserva "datos"
    const a = ok(llamar("auditoria", {}, T.admin));
    expect(a[0].accion).toBe("delete");
    expect(a.map((x: any) => x.id)).toEqual([...a.map((x: any) => x.id)].sort((x: number, y: number) => y - x));
  });

  it("el admin no se quita el rol ni se desactiva; un desactivado no sube evaluaciones", () => {
    expect(llamar("editar_perfil", { id: ID.admin, cambios: { rol: "usuario" } }, T.admin).error).toMatch(/admin/);
    expect(llamar("editar_perfil", { id: ID.admin, cambios: { activo: false } }, T.admin).error).toMatch(/desactivar/);
    ok(llamar("editar_perfil", { id: ID.u2, cambios: { activo: false } }, T.admin));
    expect(llamar("subir_evaluaciones", { filas: [evaluacion("e9", ID.u2)] }, T.u2).codigo).toBe("permiso");
    ok(llamar("editar_perfil", { id: ID.sup, cambios: { activo: false } }, T.admin));
    expect(ok(llamar("evaluaciones", {}, T.sup))).toEqual([]); // un supervisor desactivado no supervisa
    ok(llamar("editar_perfil", { id: ID.sup, cambios: { activo: true } }, T.admin));
  });

  it("borrar empresa deja a su gente sin empresa; borrar persona se lleva sus datos", () => {
    ok(llamar("borrar_empresa", { id: empB }, T.admin));
    expect(ok(llamar("perfil", {}, T.otro)).empresa_id).toBeNull();
    ok(llamar("borrar_perfil", { id: ID.otro }, T.admin));
    expect(llamar("perfil", {}, T.otro).codigo).toBe("sesion");
    expect(ok(llamar("evaluaciones", {}, T.admin)).map((x: any) => x.id)).toEqual(["e1b", "e2"]);
    expect(llamar("borrar_perfil", { id: ID.admin }, T.admin).error).toMatch(/propia/);
  });

  it("la sesión se renueva cuando quedan menos de 25 días", () => {
    expect(llamar("perfil", {}, T.admin).token).toBeUndefined(); // recién emitida
    env.ejecutar("var __ahora = Date.now; Date.now = function () { return __ahora() + 6 * 86400000; };");
    try {
      const r = llamar("perfil", {}, T.admin);
      expect(r.ok).toBe(true);
      expect(r.token).toBeTruthy();
    } finally {
      env.ejecutar("Date.now = __ahora;");
    }
  });
});
