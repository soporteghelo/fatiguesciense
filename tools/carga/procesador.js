/**
 * tools/carga/procesador.js — ganchos de servidor.yml (Artillery, motor HTTP)
 *
 * Cada usuario virtual es un trabajador o un supervisor que abre la app al inicio del turno y
 * hace las mismas llamadas que ella (nube.ts), con la sesión ya guardada en el celular:
 *   Trabajador: perfil → referencias → sube su evaluación (+ referencia) → Mi seguimiento
 *   Supervisor: perfil → personas → evaluaciones de 60 días → controles → registra un control
 *               ante un rojo y anota una evaluación
 *
 * Además de los tiempos, cuenta lo que importa para detectar errores:
 *   fatiga.subida.ok / rechazada            — qué pasó con cada evaluación enviada
 *   fatiga.fuga                             — alguien recibió filas que no le corresponden (RLS)
 *   fatiga.truncado                         — la consulta pidió más filas de las que entregó el servidor
 *   fatiga.error.<paso>                     — respuestas HTTP que no son 2xx
 * Cada evaluación enviada se apunta en resultados/registros.jsonl para verificar.js.
 */
const C = require('./comun');

const usuarios = C.leerUsuarios();
const cola = { usuario: usuarios.filter((u) => u.rol === 'usuario'), supervisor: usuarios.filter((u) => u.rol === 'supervisor') };
const turno = { usuario: 0, supervisor: 0 };
const PERFIL = 'select=*,empresa:empresas(id,nombre,codigo,ajustes)';

function cuenta(rol) {
  const lista = cola[rol];
  return lista[turno[rol]++ % lista.length];
}

function leer(res) {
  try { return JSON.parse(res.body); } catch { return null; }
}

function revisar(nombre) {
  return (req, res, ctx, ee, next) => {
    if (res.statusCode >= 300) {
      ee.emit('counter', 'fatiga.error.' + nombre, 1);
      C.apuntar({ tipo: 'error', paso: nombre, status: res.statusCode, email: ctx.vars.email, msg: String(res.body).slice(0, 200) });
    }
    next();
  };
}

/** Panel completo (1 o 2 páginas): fugas entre empresas, filas perdidas y un rojo para atender. */
function cerrarPanel(ctx, ee, next) {
  const filas = ctx.vars.panel;
  const ajenas = filas.filter((f) => f.empresa_id !== ctx.vars.empresa_id);
  if (ajenas.length) {
    ee.emit('counter', 'fatiga.fuga', ajenas.length);
    C.apuntar({ tipo: 'fuga', email: ctx.vars.email, que: 'evaluaciones de otra empresa', ids: ajenas.slice(0, 3).map((f) => f.id) });
  }
  ee.emit('histogram', 'fatiga.panel_filas', filas.length);
  ee.emit('histogram', 'fatiga.panel_kb', Math.round(ctx.vars.panelKb));
  // La app pide hasta 2000: si el servidor tiene más filas de las que llegaron (y menos de 2000), el panel quedó incompleto.
  if (ctx.vars.panelTotal > filas.length && filas.length < 2000) {
    ee.emit('counter', 'fatiga.truncado', 1);
    C.apuntar({ tipo: 'truncado', email: ctx.vars.email, recibidas: filas.length, total: ctx.vars.panelTotal });
  }
  const rojo = filas.find((f) => f.nivel === 2 && !String(f.id).startsWith('h-')) || filas.find((f) => f.nivel === 2);
  ctx.vars.rojo = rojo ? rojo.id : null;
  ctx.vars.rojoUsuario = rojo ? rojo.usuario_id : null;
  next();
}

function base(rol) {
  return (ctx, ee, next) => {
    const u = cuenta(rol);
    Object.assign(ctx.vars, { email: u.email, uid: u.uid, empresa_id: u.empresa_id, token: u.token, anon: C.ANON, perfil: PERFIL,
      desde: new Date(Date.now() - 60 * 86_400_000).toISOString() });
    ctx.vars.cuenta = u;
    next();
  };
}

module.exports = {
  trabajador: base('usuario'),
  supervisor: base('supervisor'),

  resPerfil: revisar('perfil'),
  resReferencias: revisar('referencias'),
  resControles: revisar('controles'),

  // ── Trabajador: sube su evaluación igual que subirEvaluaciones (upsert sin duplicar) ──
  reqSubir(req, ctx, ee, next) {
    const ev = C.evaluacionDe(ctx.vars.cuenta);
    ctx.vars.ultima = ev.id;
    ctx.vars.t0 = Date.now();
    req.json = [C.filaDe(ev)];
    next();
  },
  resSubir(req, res, ctx, ee, next) {
    const ok = res.statusCode < 300;
    ee.emit('counter', 'fatiga.subida.' + (ok ? 'ok' : 'rechazada'), 1);
    C.apuntar({ tipo: 'subida', origen: 'servidor', estado: ok ? 'ok' : 'rechazada', id: ctx.vars.ultima, uid: ctx.vars.uid, empresa_id: ctx.vars.empresa_id,
      status: res.statusCode, msg: ok ? undefined : String(res.body).slice(0, 200) });
    next();
  },
  reqReferencia(req, ctx, ee, next) {
    req.json = [{ id: ctx.vars.ultima, usuario_id: ctx.vars.uid, fecha: new Date().toISOString(), sesion: { id: ctx.vars.ultima, fecha: Date.now(), latenciaMs: 70, duracionS: 180, rts: [250, 260, 270], timeouts: 0, falsos: 0, rostro: null } }];
    next();
  },
  resReferencia: revisar('subir_referencia'),

  // Mi seguimiento (como la app: filtrado por el propio usuario). Debe incluir la recién subida.
  resSeguimiento(req, res, ctx, ee, next) {
    if (res.statusCode >= 300) return revisar('seguimiento')(req, res, ctx, ee, next);
    const filas = leer(res) || [];
    if (!filas.some((f) => f.id === ctx.vars.ultima)) ee.emit('counter', 'fatiga.seguimiento_sin_la_recien_subida', 1);
    next();
  },
  // Pide a propósito lo de otros: la base (RLS) debe devolver una lista vacía.
  resSonda(req, res, ctx, ee, next) {
    if (res.statusCode >= 300) return revisar('sonda_fuga')(req, res, ctx, ee, next);
    const ajenas = leer(res) || [];
    if (ajenas.length) {
      ee.emit('counter', 'fatiga.fuga', ajenas.length);
      C.apuntar({ tipo: 'fuga', email: ctx.vars.email, que: 'evaluaciones ajenas', ids: ajenas.slice(0, 3).map((f) => f.id) });
    }
    next();
  },

  // ── Supervisor ──
  resPersonas(req, res, ctx, ee, next) {
    if (res.statusCode >= 300) return revisar('personas')(req, res, ctx, ee, next);
    const ajenas = (leer(res) || []).filter((p) => p.id !== ctx.vars.uid && p.empresa_id !== ctx.vars.empresa_id);
    if (ajenas.length) {
      ee.emit('counter', 'fatiga.fuga', ajenas.length);
      C.apuntar({ tipo: 'fuga', email: ctx.vars.email, que: 'personas de otra empresa', ids: ajenas.slice(0, 3).map((p) => p.email) });
    }
    next();
  },
  resPanel(req, res, ctx, ee, next) {
    if (res.statusCode >= 300) return revisar('panel_60_dias')(req, res, ctx, ee, next);
    const filas = leer(res) || [];
    const total = parseInt(String(res.headers['content-range'] || '').split('/')[1], 10);
    ctx.vars.panel = filas;
    ctx.vars.panelTotal = Number.isFinite(total) ? total : filas.length;
    ctx.vars.panelKb = Buffer.byteLength(res.body || '') / 1024;
    ctx.vars.otraPagina = filas.length === 1000;
    if (!ctx.vars.otraPagina) return cerrarPanel(ctx, ee, next);
    next();
  },
  resPanel2(req, res, ctx, ee, next) {
    if (res.statusCode >= 300) return revisar('panel_60_dias_p2')(req, res, ctx, ee, next);
    ctx.vars.panel = ctx.vars.panel.concat(leer(res) || []);
    ctx.vars.panelKb += Buffer.byteLength(res.body || '') / 1024;
    cerrarPanel(ctx, ee, next);
  },
  hayRojo(ctx, next) { return next(!!ctx.vars.rojo); },
  reqControl(req, ctx, ee, next) {
    if (!ctx.vars.rojo) { req.json = []; return next(); }
    req.json = { usuario_id: ctx.vars.rojoUsuario, evaluacion_id: ctx.vars.rojo, tipo: 'descanso', detalle: 'Prueba de carga', reevaluar_en: null };
    next();
  },
  resControl: revisar('crear_control'),
  reqNota(req, ctx, ee, next) {
    req.url = req.url.replace('ID_ROJO', encodeURIComponent(ctx.vars.rojo || 'ninguna'));
    req.json = { nota: 'Revisado en prueba de carga ' + new Date().toISOString() };
    next();
  },
  resNota: revisar('anotar'),
};
