/**
 * Test de Fatiga — servidor completo en Google Apps Script + Google Sheets.
 * =========================================================================
 * Alternativa a Supabase: la app hace exactamente lo mismo (cuentas, roles, evaluaciones,
 * referencias, controles, panel del supervisor, administración y auditoría), pero los datos
 * quedan en una hoja de cálculo de Google.
 *
 * Instalación (ver README de esta carpeta):
 *   1. Crea una hoja de cálculo nueva → Extensiones → Apps Script → pega este archivo.
 *   2. Completa INSTALACION (aquí abajo) con el id de la hoja y de la carpeta y ejecuta
 *      la función "instalar" (▶). Crea todas las pestañas con sus encabezados.
 *      También puedes abrir la hoja y usar el menú "Test de Fatiga → Instalar": te pide los datos.
 *   3. Implementar → Nueva implementación → Aplicación web
 *        Ejecutar como: Yo   ·   Quién tiene acceso: Cualquier usuario
 *   4. Compila la app con VITE_BACKEND=appsscript y VITE_APPS_SCRIPT_URL=<URL /exec>.
 *      El primero que se registra queda como admin.
 *
 * Seguridad: la hoja NO se comparte con nadie. Todo pasa por este script, que decide qué ve y
 * qué cambia cada rol con las mismas reglas que las políticas RLS y los triggers de Supabase
 * (supabase/migrations). Las contraseñas se guardan con sal y HMAC iterado; las sesiones son
 * fichas firmadas (30 días) que se invalidan al cambiar la contraseña.
 *
 * Protocolo: POST (Content-Type text/plain, para evitar el preflight CORS) con
 *   {accion, token, datos}  →  {ok: true, datos, token?} | {ok: false, error, codigo?}
 * =========================================================================
 */

// =========================================================================
//  0. INSTALACIÓN: completa estos datos y ejecuta la función "instalar" (▶ Ejecutar)
// =========================================================================
// Puedes pegar el id o la dirección completa: el script saca el id solo.
//   ID_HOJA     Hoja de cálculo donde quedan los datos:
//                 https://docs.google.com/spreadsheets/d/<ESTE ES EL ID>/edit
//               Si lo dejas vacío, usa la hoja donde está pegado este script; si el script
//               no está dentro de una hoja, crea una nueva dentro de la carpeta.
//   ID_CARPETA  Carpeta de Drive del sistema (obligatoria). Ahí se guardan los respaldos
//               y la hoja nueva, si no indicas una:
//                 https://drive.google.com/drive/folders/<ESTE ES EL ID>
//   URL_APP     (opcional) Dirección pública de la app, por ejemplo https://fatiga.vercel.app.
//               La usa el enlace del correo "Olvidé mi contraseña".
// Si los dejas vacíos y usas el menú "Test de Fatiga → Instalar" de la hoja, te los pide en ventanas.
var INSTALACION = {
  ID_HOJA: '',
  ID_CARPETA: '',
  URL_APP: '',
};

var VERSION = '1.1.0';
var DIAS_SESION = 30;
var MINUTOS_RECUPERACION = 60;
var RONDAS_HASH = 300;
var CLAVE_MIN = 6;
var INTENTOS_MAX = 5;

// Columnas de cada hoja: s texto, n número, b sí/no, j JSON. El orden es el de la hoja.
var ESQUEMA = {
  Empresas: { id: 's', nombre: 's', codigo: 's', ajustes: 'j', creado_en: 's' },
  Perfiles: {
    id: 's', email: 's', nombre: 's', dni: 's', rol: 's', empresa_id: 's', cargo: 's', area: 's', activo: 'b',
    bienvenida_vista: 'b', referencia_desde: 's', creado_en: 's', actualizado_en: 's', clave_hash: 's', version_sesion: 'n',
  },
  Evaluaciones: {
    id: 's', usuario_id: 's', empresa_id: 's', fecha: 's', nivel: 'n', tarea_critica: 'b', kss: 'n', sueno24: 'n', sueno48: 'n',
    pvt_mediana: 'n', pvt_velocidad: 'n', pvt_vs_referencia: 'n', perclos: 'n', familiarizacion: 'b', nota: 's', creado_en: 's',
    datos: 'j', // siempre la última columna: es la pesada y se lee solo para las filas pedidas
  },
  Referencias: { id: 's', usuario_id: 's', empresa_id: 's', fecha: 's', sesion: 'j' },
  Controles: {
    id: 's', evaluacion_id: 's', usuario_id: 's', supervisor_id: 's', empresa_id: 's', tipo: 's', detalle: 's', estado: 's',
    reevaluar_en: 's', creado_en: 's', cerrado_en: 's',
  },
  Auditoria: { id: 'n', tabla: 's', registro: 's', accion: 's', usuario_id: 's', antes: 'j', despues: 'j', fecha: 's' },
};
var PRIVADOS_PERFIL = ['clave_hash', 'version_sesion'];
// Textos que en Supabase son "not null default ''": una celda vacía vuelve como '' y no como null.
var TEXTOS_NO_NULOS = { Perfiles: ['nombre', 'cargo', 'area'], Controles: ['detalle'] };
var TIPOS_CONTROL = ['descanso', 'reasignacion', 'acompanamiento', 'pausas', 'reevaluacion', 'retiro', 'otro'];
var ROLES = ['usuario', 'supervisor', 'admin'];

// =========================================================================
//  1. ENTRADA
// =========================================================================
function doGet() {
  return json_({ ok: true, datos: { servicio: 'Test de Fatiga', version: VERSION } });
}

function doPost(e) {
  var cuerpo;
  try {
    cuerpo = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ ok: false, error: 'Solicitud inválida.' });
  }
  return json_(atender_(cuerpo));
}

/** Atiende una solicitud ya leída (también lo usan las pruebas y el servidor local). */
function atender_(cuerpo) {
  _MEMO = {};
  var accion = String(cuerpo.accion || '');
  var datos = cuerpo.datos || {};
  try {
    if (PUBLICAS[accion]) return { ok: true, datos: PUBLICAS[accion](datos) };
    var fn = ACCIONES[accion];
    if (!fn) return { ok: false, error: 'Acción desconocida: ' + accion };
    var s = sesion_(cuerpo.token);
    if (!s) return { ok: false, codigo: 'sesion', error: 'Tu sesión venció. Vuelve a ingresar.' };
    var r = { ok: true, datos: fn(s, datos) };
    if (s.tokenNuevo) r.token = s.tokenNuevo;
    return r;
  } catch (err) {
    var m = String((err && err.message) || err);
    if (!err || !err.usuario) console.error(accion + ': ' + m + (err && err.stack ? '\n' + err.stack : ''));
    return { ok: false, error: err && err.usuario ? m : 'Error en el servidor: ' + m, codigo: err && err.codigo };
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** Error que se muestra tal cual al usuario. */
function falla_(m, codigo) {
  var e = new Error(m);
  e.usuario = true;
  if (codigo) e.codigo = codigo;
  return e;
}
function sinPermiso_() { return falla_('No tienes permiso para esta acción.', 'permiso'); }

// =========================================================================
//  2. HOJAS COMO TABLAS
// =========================================================================
var _MEMO = {};

function libro_() {
  var id = PropertiesService.getScriptProperties().getProperty('ID_HOJA');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

function hoja_(nombre) {
  if (_MEMO['h:' + nombre]) return _MEMO['h:' + nombre];
  var ss = libro_();
  var sh = ss.getSheetByName(nombre);
  if (!sh) {
    prepararPestana_(ss, nombre); // si no se ejecutó "instalar", la pestaña se crea al primer uso
    sh = ss.getSheetByName(nombre);
  }
  _MEMO['h:' + nombre] = sh;
  return sh;
}

function aCelda_(v, tipo) {
  if (v === null || v === undefined) return '';
  if (tipo === 'j') v = JSON.stringify(v);
  else if (tipo === 'b') return v ? 'true' : 'false';
  else v = String(v);
  // Un texto que empieza con = + - @ sería una fórmula: el apóstrofo lo deja como texto.
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

function deCelda_(v, tipo) {
  if (v === '' || v === null || v === undefined) return tipo === 'b' ? false : null;
  if (tipo === 'n') { var n = Number(v); return isNaN(n) ? null : n; }
  if (tipo === 'b') return v === true || String(v).toLowerCase() === 'true';
  if (tipo === 'j') { try { return JSON.parse(String(v)); } catch (e) { return null; } }
  if (v instanceof Date) return v.toISOString();
  return String(v);
}

/**
 * Lee una hoja completa como objetos. En Evaluaciones no lee la columna "datos" (la pesada):
 * se pide aparte, solo para las filas que se van a devolver (datosDe_).
 */
function tabla_(nombre) {
  if (_MEMO[nombre]) return _MEMO[nombre];
  var sh = hoja_(nombre);
  var cols = Object.keys(ESQUEMA[nombre]);
  var ligera = nombre === 'Evaluaciones' ? cols.slice(0, -1) : cols;
  var n = sh.getLastRow() - 1;
  var valores = n > 0 ? sh.getRange(2, 1, n, ligera.length).getValues() : [];
  var filas = [];
  for (var i = 0; i < valores.length; i++) {
    if (valores[i][0] === '' || valores[i][0] === null) continue; // fila vacía
    var o = { _fila: i + 2 };
    for (var c = 0; c < ligera.length; c++) o[ligera[c]] = deCelda_(valores[i][c], ESQUEMA[nombre][ligera[c]]);
    (TEXTOS_NO_NULOS[nombre] || []).forEach(function (k) { if (o[k] === null) o[k] = ''; });
    filas.push(o);
  }
  _MEMO[nombre] = { nombre: nombre, hoja: sh, cols: cols, filas: filas };
  return _MEMO[nombre];
}

/** Columna "datos" de las evaluaciones pedidas, en tramos contiguos para no hacer cientos de lecturas. */
function datosDe_(filas) {
  if (!filas.length) return;
  var t = tabla_('Evaluaciones');
  var col = t.cols.length;
  var numeros = filas.map(function (f) { return f._fila; }).sort(function (a, b) { return a - b; });
  var tramos = [];
  numeros.forEach(function (r) {
    var u = tramos[tramos.length - 1];
    if (u && r - u[1] <= 25) u[1] = r; else tramos.push([r, r]);
  });
  // Muchos tramos sueltos: una sola lectura del rango que los cubre es más rápida.
  if (tramos.length > 12) tramos = [[numeros[0], numeros[numeros.length - 1]]];
  var porFila = {};
  tramos.forEach(function (tr) {
    var v = t.hoja.getRange(tr[0], col, tr[1] - tr[0] + 1, 1).getValues();
    for (var i = 0; i < v.length; i++) porFila[tr[0] + i] = v[i][0];
  });
  filas.forEach(function (f) { f.datos = deCelda_(porFila[f._fila], 'j') || {}; });
}

function filaAValores_(t, o) {
  return t.cols.map(function (c) { return aCelda_(o[c], ESQUEMA[t.nombre][c]); });
}

function asegurarFilas_(sh, hasta) {
  if (hasta > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), Math.max(hasta - sh.getMaxRows(), 200));
}

/** Solo la columna id: para no duplicar sin leer la hoja entera (rápido aun con miles de filas). */
function ids_(nombre) {
  var sh = hoja_(nombre);
  var n = sh.getLastRow() - 1;
  var r = {};
  if (n > 0) sh.getRange(2, 1, n, 1).getValues().forEach(function (f) { if (f[0] !== '') r[String(f[0])] = true; });
  return r;
}

/** Agrega al final sin leer la hoja (si ya estaba en memoria, también la actualiza). */
function insertar_(nombre, objetos) {
  if (!objetos.length) return;
  var t = { nombre: nombre, cols: Object.keys(ESQUEMA[nombre]) };
  var sh = hoja_(nombre);
  var desde = sh.getLastRow() + 1;
  asegurarFilas_(sh, desde + objetos.length - 1);
  var rango = sh.getRange(desde, 1, objetos.length, t.cols.length);
  rango.setNumberFormat('@');
  rango.setValues(objetos.map(function (o) { return filaAValores_(t, o); }));
  objetos.forEach(function (o, i) {
    o._fila = desde + i;
    if (_MEMO[nombre]) _MEMO[nombre].filas.push(o);
  });
}

function actualizar_(nombre, o) {
  var t = tabla_(nombre);
  var rango = t.hoja.getRange(o._fila, 1, 1, t.cols.length);
  if (nombre === 'Evaluaciones' && o.datos === undefined) {
    // Sin la columna pesada en memoria: se escriben solo las columnas ligeras.
    rango = t.hoja.getRange(o._fila, 1, 1, t.cols.length - 1);
    rango.setNumberFormat('@');
    rango.setValues([filaAValores_(t, o).slice(0, -1)]);
    return;
  }
  rango.setNumberFormat('@');
  rango.setValues([filaAValores_(t, o)]);
}

/** Borra las filas que cumplen la condición reescribiendo la tabla (una sola escritura). */
function borrarDonde_(nombre, condicion) {
  var t = tabla_(nombre);
  var quedan = [], borradas = [];
  t.filas.forEach(function (f) { (condicion(f) ? borradas : quedan).push(f); });
  if (!borradas.length) return borradas;
  if (nombre === 'Evaluaciones') datosDe_(quedan);
  var total = t.hoja.getLastRow() - 1;
  if (total > 0) t.hoja.getRange(2, 1, total, t.cols.length).clearContent();
  if (quedan.length) {
    var rango = t.hoja.getRange(2, 1, quedan.length, t.cols.length);
    rango.setNumberFormat('@');
    rango.setValues(quedan.map(function (o) { return filaAValores_(t, o); }));
  }
  quedan.forEach(function (o, i) { o._fila = i + 2; });
  t.filas = quedan;
  return borradas;
}

/** Escribe con el candado del script: dos escrituras a la vez se pisarían la última fila. */
function conCandado_(fn) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
  } catch (e) {
    throw falla_('El servidor está ocupado. Se volverá a intentar en un momento.', 'ocupado');
  }
  try {
    _MEMO = {}; // relee: otra ejecución pudo escribir mientras esperábamos
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function ahora_() { return new Date().toISOString(); }
function uuid_() { return Utilities.getUuid(); }
function limpio_(o) {
  var r = {};
  Object.keys(o).forEach(function (k) { if (k.charAt(0) !== '_' && PRIVADOS_PERFIL.indexOf(k) === -1) r[k] = o[k]; });
  return r;
}
function buscar_(nombre, id) {
  var f = tabla_(nombre).filas;
  for (var i = 0; i < f.length; i++) if (f[i].id === id) return f[i];
  return null;
}

// =========================================================================
//  3. SESIONES Y CONTRASEÑAS
// =========================================================================
function secreto_() {
  var p = PropertiesService.getScriptProperties();
  var s = p.getProperty('SECRETO');
  if (!s) {
    s = (uuid_() + uuid_()).replace(/-/g, '');
    p.setProperty('SECRETO', s);
  }
  return s;
}

function b64_(texto) { return Utilities.base64EncodeWebSafe(texto).replace(/=+$/, ''); }
function firma_(texto) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(texto, secreto_())).replace(/=+$/, ''); }
function hex_(bytes) { return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join(''); }

function iguales_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  var d = 0;
  for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Ficha firmada: {u: usuario, v: versión de sesión, t: s (sesión) | r (recuperación), e: vence}. */
function ficha_(p, tipo, segundos) {
  var cuerpo = b64_(JSON.stringify({ u: p.id, v: p.version_sesion || 0, t: tipo, e: Date.now() + segundos * 1000 }));
  return cuerpo + '.' + firma_(cuerpo);
}

function leerFicha_(token, tipo) {
  if (!token || typeof token !== 'string' || token.length > 600) return null;
  var partes = token.split('.');
  if (partes.length !== 2 || !iguales_(firma_(partes[0]), partes[1])) return null;
  var d;
  try {
    var b = Utilities.base64DecodeWebSafe(partes[0] + '==='.slice((partes[0].length + 3) % 4));
    d = JSON.parse(Utilities.newBlob(b).getDataAsString());
  } catch (e) { return null; }
  if (d.t !== tipo || !(d.e > Date.now())) return null;
  var p = buscar_('Perfiles', d.u);
  // Cambiar la contraseña sube la versión: las sesiones y enlaces anteriores dejan de servir.
  if (!p || (p.version_sesion || 0) !== d.v) return null;
  return { perfil: p, vence: d.e };
}

/** Sesión de la solicitud. El rol, la empresa y el estado se leen de la hoja en cada llamada. */
function sesion_(token) {
  var f = leerFicha_(token, 's');
  if (!f) return null;
  var p = f.perfil;
  var s = { id: p.id, rol: p.rol, empresa_id: p.empresa_id, activo: p.activo };
  // Renovación deslizante: si quedan menos de 25 días, viaja una ficha nueva con la respuesta.
  if (f.vence - Date.now() < (DIAS_SESION - 5) * 86400000) s.tokenNuevo = ficha_(p, 's', DIAS_SESION * 86400);
  return s;
}

function hashClave_(clave, sal) {
  sal = sal || uuid_().replace(/-/g, '');
  var x = String(clave);
  for (var n = 0; n < RONDAS_HASH; n++) x = hex_(Utilities.computeHmacSha256Signature(x, sal));
  return 'v1$' + sal + '$' + x;
}

function claveCorrecta_(clave, guardado) {
  var partes = String(guardado || '').split('$');
  return partes.length === 3 && iguales_(hashClave_(clave, partes[1]), guardado);
}

function validarClave_(clave) {
  clave = String(clave || '');
  if (clave.length < CLAVE_MIN) throw falla_('La contraseña debe tener al menos ' + CLAVE_MIN + ' caracteres.');
  if (clave.length > 72) throw falla_('La contraseña no puede superar 72 caracteres.');
}

function normEmail_(e) { return String(e || '').trim().toLowerCase(); }
function normDni_(d) { return String(d || '').replace(/\s/g, '').toUpperCase(); }
function dniValido_(d) { return /^[0-9A-Z]{8,12}$/.test(d); }

function perfilPorEmail_(email) {
  if (!email) return null;
  var f = tabla_('Perfiles').filas;
  for (var i = 0; i < f.length; i++) if (normEmail_(f[i].email) === email) return f[i];
  return null;
}

function perfilPorDni_(dni) {
  if (!dni) return null;
  var f = tabla_('Perfiles').filas;
  for (var i = 0; i < f.length; i++) if (f[i].dni === dni) return f[i];
  return null;
}

/** Se ingresa con el DNI (o, por compatibilidad, con el correo). */
function perfilPorUsuario_(d) {
  return d.dni ? perfilPorDni_(normDni_(d.dni)) : perfilPorEmail_(normEmail_(d.email));
}

function respuestaSesion_(p) {
  return { token: ficha_(p, 's', DIAS_SESION * 86400), usuario: { id: p.id, email: p.email, dni: p.dni } };
}

// Roles: igual que mi_rol(), es_admin() y supervisa() de Supabase (un desactivado no tiene rol).
function esAdmin_(s) { return !!s.activo && s.rol === 'admin'; }
function supervisa_(s, empresa) {
  return esAdmin_(s) || (!!s.activo && s.rol === 'supervisor' && !!empresa && empresa === s.empresa_id);
}
function ve_(s, f) { return f.usuario_id === s.id || supervisa_(s, f.empresa_id); }

// =========================================================================
//  4. ACCIONES SIN SESIÓN
// =========================================================================
var PUBLICAS = {
  ping: function () { return { servicio: 'Test de Fatiga', version: VERSION }; },

  /** Cuenta nueva: DNI, nombre y contraseña. El correo es opcional (solo sirve para recuperar la contraseña). */
  registrarse: function (d) {
    var dni = normDni_(d.dni);
    if (!dniValido_(dni)) throw falla_('Escribe tu DNI o carné de extranjería (8 a 12 letras o números).');
    if (String(d.nombre || '').trim().length < 3) throw falla_('Escribe tus apellidos y nombres.');
    var email = normEmail_(d.email);
    if (email && !/^\S+@\S+\.\S+$/.test(email)) throw falla_('Ese correo no es válido.');
    validarClave_(d.clave);
    var hash = hashClave_(d.clave);
    return conCandado_(function () {
      if (perfilPorDni_(dni)) throw falla_('Ese DNI ya tiene una cuenta. Ingresa con tu contraseña.');
      if (email && perfilPorEmail_(email)) throw falla_('Ya existe una cuenta con ese correo.');
      var codigo = String(d.codigo_empresa || '').trim().toUpperCase();
      var emp = codigo ? tabla_('Empresas').filas.filter(function (x) { return x.codigo === codigo; })[0] : null;
      // El primero en registrarse queda como admin (puesta en marcha); los demás, usuario.
      var hayAdmin = tabla_('Perfiles').filas.some(function (p) { return p.rol === 'admin'; });
      var p = {
        id: uuid_(), email: email || null, nombre: String(d.nombre || '').trim(), dni: dni, rol: hayAdmin ? 'usuario' : 'admin',
        empresa_id: emp ? emp.id : null, cargo: String(d.cargo || '').trim(), area: String(d.area || '').trim(), activo: true,
        bienvenida_vista: false, referencia_desde: null, creado_en: ahora_(), actualizado_en: ahora_(), clave_hash: hash, version_sesion: 0,
      };
      insertar_('Perfiles', [p]);
      return respuestaSesion_(p);
    });
  },

  /** Ingreso con DNI y contraseña ({dni, clave}; también acepta {email, clave}). */
  ingresar: function (d) {
    var quien = d.dni ? 'dni:' + normDni_(d.dni) : 'email:' + normEmail_(d.email);
    var cache = CacheService.getScriptCache();
    var fallos = parseInt(cache.get('fallos_' + quien) || '0', 10);
    if (fallos >= INTENTOS_MAX) throw falla_('Demasiados intentos seguidos. Espera 15 minutos y vuelve a intentar.');
    var p = perfilPorUsuario_(d);
    if (!p || !claveCorrecta_(d.clave, p.clave_hash)) {
      cache.put('fallos_' + quien, String(fallos + 1), 900);
      throw falla_(d.dni ? 'DNI o contraseña incorrectos.' : 'Correo o contraseña incorrectos.');
    }
    cache.remove('fallos_' + quien);
    return respuestaSesion_(p);
  },

  /**
   * Envía un enlace de un solo uso (1 h) al correo de la cuenta del DNI. Siempre responde igual, para
   * no revelar qué DNI tienen cuenta o correo.
   */
  recuperar_clave: function (d) {
    var url = PropertiesService.getScriptProperties().getProperty('URL_APP');
    if (!url) throw falla_('La recuperación por correo no está configurada. Pide al administrador que cambie tu contraseña.');
    var quien = d.dni ? 'dni:' + normDni_(d.dni) : 'email:' + normEmail_(d.email);
    var cache = CacheService.getScriptCache();
    if (cache.get('recup_' + quien)) return { enviado: true }; // como mucho un correo cada 2 minutos
    cache.put('recup_' + quien, '1', 120);
    var p = perfilPorUsuario_(d);
    if (p && p.activo && p.email) {
      var enlace = url.replace(/\/$/, '') + '/?recuperar=' + encodeURIComponent(ficha_(p, 'r', MINUTOS_RECUPERACION * 60));
      MailApp.sendEmail({
        to: p.email,
        subject: 'Test de Fatiga: cambia tu contraseña',
        body: 'Hola ' + (p.nombre || '') + ',\n\nPara crear una contraseña nueva abre este enlace (vale ' + MINUTOS_RECUPERACION +
          ' minutos y sirve una sola vez):\n\n' + enlace + '\n\nSi no lo pediste, ignora este correo.',
      });
    }
    return { enviado: true };
  },

  /** El enlace del correo abre la app con ?recuperar=…; aquí se cambia por una sesión. */
  canjear_recuperacion: function (d) {
    var f = leerFicha_(d.token, 'r');
    if (!f) throw falla_('El enlace venció o ya se usó. Pide uno nuevo.');
    return respuestaSesion_(f.perfil);
  },
};

// =========================================================================
//  5. ACCIONES CON SESIÓN
// =========================================================================
var ACCIONES = {
  // ---------- Perfil propio ----------
  perfil: function (s) {
    var p = buscar_('Perfiles', s.id);
    return conEmpresa_(s, limpio_(p));
  },

  marcar_bienvenida: function (s) {
    return conCandado_(function () {
      var p = buscar_('Perfiles', s.id);
      p.bienvenida_vista = true;
      p.actualizado_en = ahora_();
      actualizar_('Perfiles', p);
      return true;
    });
  },

  actualizar_mi_perfil: function (s, d) {
    return conCandado_(function () { return editarPerfil_(s, s.id, d); });
  },

  cambiar_clave: function (s, d) {
    validarClave_(d.clave);
    var hash = hashClave_(d.clave);
    return conCandado_(function () {
      var p = buscar_('Perfiles', s.id);
      p.clave_hash = hash;
      p.version_sesion = (p.version_sesion || 0) + 1; // cierra las demás sesiones y anula los enlaces
      p.actualizado_en = ahora_();
      actualizar_('Perfiles', p);
      auditar_(s, 'perfiles', p.id, 'cambiar_clave', null, null);
      s.tokenNuevo = ficha_(p, 's', DIAS_SESION * 86400);
      return true;
    });
  },

  // ---------- Evaluaciones y referencias ----------
  /** Sube evaluaciones propias y sus referencias, sin duplicar (como ON CONFLICT DO NOTHING). */
  subir_evaluaciones: function (s, d) {
    var filas = d.filas || [], refs = d.referencias || [];
    filas.concat(refs).forEach(function (f) { if (f.usuario_id !== s.id) throw sinPermiso_(); });
    if (filas.length && !s.activo) throw falla_('Tu cuenta está desactivada.', 'permiso');
    return conCandado_(function () {
      var yo = buscar_('Perfiles', s.id);
      var ya = filas.length ? ids_('Evaluaciones') : {};
      var nuevas = [];
      filas.forEach(function (f) {
        if (!f.id || ya[f.id]) return;
        ya[f.id] = true;
        var o = {};
        Object.keys(ESQUEMA.Evaluaciones).forEach(function (c) { o[c] = f[c] === undefined ? null : f[c]; });
        o.usuario_id = s.id;
        o.empresa_id = yo.empresa_id; // siempre la del trabajador, no la que mande el celular
        o.nota = null;
        o.creado_en = ahora_();
        if (!(o.nivel >= 0 && o.nivel <= 2)) throw falla_('Nivel inválido en la evaluación ' + f.id);
        nuevas.push(o);
      });
      insertar_('Evaluaciones', nuevas);
      var yaRef = refs.length ? ids_('Referencias') : {};
      var nuevasRef = refs.filter(function (r) { return r.id && !yaRef[r.id] && (yaRef[r.id] = true); }).map(function (r) {
        return { id: r.id, usuario_id: s.id, empresa_id: yo.empresa_id, fecha: r.fecha, sesion: r.sesion };
      });
      insertar_('Referencias', nuevasRef);
      return { evaluaciones: nuevas.length, referencias: nuevasRef.length };
    });
  },

  referencias: function (s, d) {
    return tabla_('Referencias').filas
      .filter(function (f) { return f.usuario_id === d.usuario_id && ve_(s, f); })
      .sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; })
      .slice(0, Math.min(d.limite || 10, 100))
      .map(function (f) { return f.sesion; });
  },

  evaluaciones: function (s, d) {
    var r = tabla_('Evaluaciones').filas.filter(function (f) {
      return ve_(s, f) && (!d.usuario_id || f.usuario_id === d.usuario_id) && (!d.desde || f.fecha >= d.desde) &&
        (!d.hasta || f.fecha < d.hasta) && (d.nivel === undefined || d.nivel === null || f.nivel === d.nivel);
    });
    r.sort(function (a, b) { return a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : a.id < b.id ? -1 : 1; });
    r = r.slice(0, Math.min(d.limite || 500, 5000));
    datosDe_(r);
    return r.map(limpio_);
  },

  anotar_evaluacion: function (s, d) {
    return conCandado_(function () {
      var f = buscar_('Evaluaciones', d.id);
      if (!f || !supervisa_(s, f.empresa_id)) throw sinPermiso_();
      var antes = limpio_(f);
      f.nota = d.nota == null ? null : String(d.nota);
      actualizar_('Evaluaciones', f);
      auditar_(s, 'evaluaciones', f.id, 'update', antes, limpio_(f));
      return true;
    });
  },

  editar_evaluacion: function (s, d) {
    if (!esAdmin_(s)) throw sinPermiso_();
    return conCandado_(function () {
      var f = buscar_('Evaluaciones', d.id);
      if (!f) throw falla_('La evaluación ya no existe.');
      var antes = limpio_(f);
      var c = d.cambios || {};
      ['nivel', 'nota', 'tarea_critica', 'kss', 'familiarizacion'].forEach(function (k) { if (c[k] !== undefined) f[k] = c[k]; });
      if (!(f.nivel >= 0 && f.nivel <= 2)) throw falla_('Nivel inválido.');
      actualizar_('Evaluaciones', f);
      auditar_(s, 'evaluaciones', f.id, 'update', antes, limpio_(f));
      return true;
    });
  },

  borrar_evaluacion: function (s, d) {
    if (!esAdmin_(s)) throw sinPermiso_();
    return conCandado_(function () {
      var f = buscar_('Evaluaciones', d.id);
      if (!f) return true;
      borrarDonde_('Controles', function (c) { return c.evaluacion_id === d.id; }).forEach(function (c) { auditar_(s, 'controles', c.id, 'delete', limpio_(c), null); });
      borrarDonde_('Evaluaciones', function (x) { return x.id === d.id; });
      auditar_(s, 'evaluaciones', d.id, 'delete', limpio_(f), null);
      return true;
    });
  },

  /** El supervisor reinicia la referencia personal de un trabajador de su empresa. */
  reiniciar_referencia: function (s, d) {
    return conCandado_(function () {
      var p = buscar_('Perfiles', d.usuario_id);
      if (!p || !supervisa_(s, p.empresa_id)) throw falla_('Sin permiso para reiniciar esta referencia', 'permiso');
      p.referencia_desde = ahora_();
      p.actualizado_en = ahora_();
      actualizar_('Perfiles', p);
      borrarDonde_('Referencias', function (r) { return r.usuario_id === p.id; });
      auditar_(s, 'perfiles', p.id, 'reiniciar_referencia', null, { referencia_desde: p.referencia_desde });
      return true;
    });
  },

  // ---------- Personas ----------
  perfiles: function (s) {
    return tabla_('Perfiles').filas
      .filter(function (p) { return p.id === s.id || supervisa_(s, p.empresa_id); })
      .sort(function (a, b) { return String(a.nombre).localeCompare(String(b.nombre)); })
      .map(function (p) { return conEmpresa_(s, limpio_(p)); });
  },

  editar_perfil: function (s, d) {
    return conCandado_(function () { return editarPerfil_(s, d.id, d.cambios || {}); });
  },

  /** Solo admin: pone una contraseña nueva a otra persona (quien no tiene correo para recuperarla). */
  restablecer_clave: function (s, d) {
    if (!esAdmin_(s)) throw sinPermiso_();
    validarClave_(d.clave);
    var hash = hashClave_(d.clave);
    return conCandado_(function () {
      var p = buscar_('Perfiles', d.id);
      if (!p) throw falla_('La persona ya no existe.');
      p.clave_hash = hash;
      p.version_sesion = (p.version_sesion || 0) + 1; // cierra sus sesiones abiertas
      p.actualizado_en = ahora_();
      actualizar_('Perfiles', p);
      auditar_(s, 'perfiles', p.id, 'restablecer_clave', null, null);
      if (p.id === s.id) s.tokenNuevo = ficha_(p, 's', DIAS_SESION * 86400);
      return true;
    });
  },

  borrar_perfil: function (s, d) {
    if (!esAdmin_(s)) throw sinPermiso_();
    if (d.id === s.id) throw falla_('No puedes borrar tu propia cuenta.');
    return conCandado_(function () {
      var p = buscar_('Perfiles', d.id);
      if (!p) return true;
      // Como "on delete cascade" en Supabase: se van sus evaluaciones, referencias y controles.
      borrarDonde_('Evaluaciones', function (f) { return f.usuario_id === p.id; });
      borrarDonde_('Referencias', function (f) { return f.usuario_id === p.id; });
      borrarDonde_('Controles', function (f) { return f.usuario_id === p.id; });
      var t = tabla_('Controles');
      t.filas.forEach(function (c) { if (c.supervisor_id === p.id) { c.supervisor_id = null; actualizar_('Controles', c); } });
      borrarDonde_('Perfiles', function (f) { return f.id === p.id; });
      auditar_(s, 'perfiles', p.id, 'delete', limpio_(p), null);
      return true;
    });
  },

  // ---------- Empresas ----------
  empresas: function (s) {
    return tabla_('Empresas').filas
      .filter(function (e) { return esAdmin_(s) || e.id === s.empresa_id; })
      .sort(function (a, b) { return String(a.nombre).localeCompare(String(b.nombre)); })
      .map(limpio_);
  },

  guardar_empresa: function (s, d) {
    return conCandado_(function () {
      var nombre = String(d.nombre || '').trim();
      var codigo = String(d.codigo || '').trim().toUpperCase();
      var t = tabla_('Empresas');
      var e = d.id ? buscar_('Empresas', d.id) : null;
      if (d.id && !e) throw falla_('La empresa ya no existe.');
      if (!d.id && !esAdmin_(s)) throw sinPermiso_();
      if (e && !supervisa_(s, e.id)) throw sinPermiso_();
      if (!esAdmin_(s)) {
        // El supervisor solo cambia los ajustes de su empresa (proteger_empresa).
        if (d.ajustes === undefined) return true;
        var antesS = limpio_(e);
        e.ajustes = d.ajustes;
        actualizar_('Empresas', e);
        auditar_(s, 'empresas', e.id, 'update', antesS, limpio_(e));
        return true;
      }
      // Solo ajustes (desde el panel): se conservan el nombre y el código.
      if (e && d.nombre === undefined) nombre = e.nombre;
      if (e && d.codigo === undefined) codigo = e.codigo;
      if (!nombre) throw falla_('Escribe el nombre de la empresa.');
      if (!/^[A-Z0-9-]{3,20}$/.test(codigo)) throw falla_('El código debe tener de 3 a 20 letras, números o guiones.');
      t.filas.forEach(function (x) {
        if (e && x.id === e.id) return;
        if (x.codigo === codigo) throw falla_('Ya existe una empresa con ese código.');
        if (String(x.nombre).toLowerCase() === nombre.toLowerCase()) throw falla_('Ya existe una empresa con ese nombre.');
      });
      if (!e) {
        e = { id: uuid_(), nombre: nombre, codigo: codigo, ajustes: d.ajustes === undefined ? null : d.ajustes, creado_en: ahora_() };
        insertar_('Empresas', [e]);
        auditar_(s, 'empresas', e.id, 'insert', null, limpio_(e));
        return true;
      }
      var antes = limpio_(e);
      e.nombre = nombre;
      e.codigo = codigo;
      if (d.ajustes !== undefined) e.ajustes = d.ajustes;
      actualizar_('Empresas', e);
      auditar_(s, 'empresas', e.id, 'update', antes, limpio_(e));
      return true;
    });
  },

  borrar_empresa: function (s, d) {
    if (!esAdmin_(s)) throw sinPermiso_();
    return conCandado_(function () {
      var e = buscar_('Empresas', d.id);
      if (!e) return true;
      // Como "on delete set null": las personas y sus registros quedan sin empresa.
      ['Perfiles', 'Evaluaciones', 'Referencias', 'Controles'].forEach(function (n) {
        tabla_(n).filas.forEach(function (f) { if (f.empresa_id === e.id) { f.empresa_id = null; actualizar_(n, f); } });
      });
      borrarDonde_('Empresas', function (x) { return x.id === e.id; });
      auditar_(s, 'empresas', e.id, 'delete', limpio_(e), null);
      return true;
    });
  },

  // ---------- Controles ----------
  controles: function (s, d) {
    return tabla_('Controles').filas
      .filter(function (c) { return ve_(s, c) && (!d.usuario_id || c.usuario_id === d.usuario_id) && (!d.estado || c.estado === d.estado); })
      .sort(function (a, b) { return a.creado_en < b.creado_en ? 1 : -1; })
      .slice(0, Math.min(d.limite || 300, 2000))
      .map(limpio_);
  },

  crear_control: function (s, d) {
    if (TIPOS_CONTROL.indexOf(d.tipo) === -1) throw falla_('Tipo de control inválido.');
    return conCandado_(function () {
      var p = buscar_('Perfiles', d.usuario_id);
      // La empresa es la del trabajador (fijar_empresa) y el supervisor debe supervisarla.
      if (!p || !supervisa_(s, p.empresa_id)) throw sinPermiso_();
      if (d.evaluacion_id && !buscar_('Evaluaciones', d.evaluacion_id)) throw falla_('La evaluación ya no existe.');
      var c = {
        id: uuid_(), evaluacion_id: d.evaluacion_id || null, usuario_id: p.id, supervisor_id: s.id, empresa_id: p.empresa_id,
        tipo: d.tipo, detalle: String(d.detalle || ''), estado: 'abierto', reevaluar_en: d.reevaluar_en || null, creado_en: ahora_(), cerrado_en: null,
      };
      insertar_('Controles', [c]);
      auditar_(s, 'controles', c.id, 'insert', null, limpio_(c));
      return true;
    });
  },

  editar_control: function (s, d) {
    return conCandado_(function () {
      var c = buscar_('Controles', d.id);
      if (!c || !supervisa_(s, c.empresa_id)) throw sinPermiso_();
      var antes = limpio_(c);
      var k = d.cambios || {};
      if (k.tipo !== undefined) { if (TIPOS_CONTROL.indexOf(k.tipo) === -1) throw falla_('Tipo de control inválido.'); c.tipo = k.tipo; }
      if (k.detalle !== undefined) c.detalle = String(k.detalle);
      if (k.reevaluar_en !== undefined) c.reevaluar_en = k.reevaluar_en || null;
      if (k.estado !== undefined) {
        if (k.estado !== 'abierto' && k.estado !== 'cerrado') throw falla_('Estado inválido.');
        c.estado = k.estado;
        c.cerrado_en = k.estado === 'cerrado' ? (k.cerrado_en || ahora_()) : null;
      }
      actualizar_('Controles', c);
      auditar_(s, 'controles', c.id, 'update', antes, limpio_(c));
      return true;
    });
  },

  borrar_control: function (s, d) {
    if (!esAdmin_(s)) throw sinPermiso_();
    return conCandado_(function () {
      borrarDonde_('Controles', function (c) { return c.id === d.id; }).forEach(function (c) { auditar_(s, 'controles', c.id, 'delete', limpio_(c), null); });
      return true;
    });
  },

  // ---------- Auditoría ----------
  auditoria: function (s, d) {
    if (!esAdmin_(s)) throw sinPermiso_();
    return tabla_('Auditoria').filas.slice().reverse().slice(0, Math.min(d.limite || 200, 2000)).map(limpio_);
  },
};

/** Empresa embebida como en Supabase (perfiles + empresa:empresas(...)), solo si quien pide la puede ver. */
function conEmpresa_(s, p) {
  var e = p.empresa_id ? buscar_('Empresas', p.empresa_id) : null;
  p.empresa = e && (esAdmin_(s) || e.id === s.empresa_id) ? { id: e.id, nombre: e.nombre, codigo: e.codigo, ajustes: e.ajustes } : null;
  return p;
}

/** Edición de perfiles con las reglas de proteger_perfil: cada uno lo suyo, el admin todo. */
function editarPerfil_(s, id, cambios) {
  var p = buscar_('Perfiles', id);
  if (!p) throw falla_('La persona ya no existe.');
  var antes = limpio_(p);
  var c = cambios || {};
  if (esAdmin_(s)) {
    ['nombre', 'cargo', 'area', 'activo', 'bienvenida_vista'].forEach(function (k) { if (c[k] !== undefined) p[k] = c[k]; });
    if (c.rol !== undefined) {
      if (ROLES.indexOf(c.rol) === -1) throw falla_('Rol inválido.');
      if (id === s.id && c.rol !== 'admin') throw falla_('No puedes quitarte el rol de admin.');
      p.rol = c.rol;
    }
    if (c.empresa_id !== undefined) {
      if (c.empresa_id && !buscar_('Empresas', c.empresa_id)) throw falla_('La empresa no existe.');
      p.empresa_id = c.empresa_id || null;
    }
    if (c.activo === false && id === s.id) throw falla_('No puedes desactivar tu propia cuenta.');
    if (c.referencia_desde !== undefined) p.referencia_desde = c.referencia_desde;
    if (c.dni !== undefined) p.dni = dniLibre_(c.dni, id);
  } else if (id === s.id) {
    // El propio usuario: datos personales. No su rol, empresa, estado ni un DNI ya fijado.
    ['nombre', 'cargo', 'area', 'bienvenida_vista'].forEach(function (k) { if (c[k] !== undefined) p[k] = c[k]; });
    if (c.dni !== undefined && !p.dni) p.dni = dniLibre_(c.dni, id);
  } else {
    throw sinPermiso_();
  }
  ['nombre', 'cargo', 'area'].forEach(function (k) { p[k] = String(p[k] == null ? '' : p[k]).trim(); });
  p.actualizado_en = ahora_();
  actualizar_('Perfiles', p);
  auditar_(s, 'perfiles', p.id, 'update', antes, limpio_(p));
  return true;
}

/** El DNI es con lo que se ingresa: siempre válido y único. */
function dniLibre_(dni, id) {
  dni = normDni_(dni);
  if (!dniValido_(dni)) throw falla_('El DNI debe tener de 8 a 12 letras o números.');
  if (tabla_('Perfiles').filas.some(function (x) { return x.dni === dni && x.id !== id; })) throw falla_('Ese DNI ya está registrado en otra cuenta.');
  return dni;
}

/** Siempre dentro del candado: el número de registro es el de la fila (sin leer la hoja). */
function auditar_(s, tabla, registro, accion, antes, despues) {
  var id = hoja_('Auditoria').getLastRow();
  insertar_('Auditoria', [{ id: id, tabla: tabla, registro: String(registro), accion: accion, usuario_id: s ? s.id : null, antes: antes, despues: despues, fecha: ahora_() }]);
}

// =========================================================================
//  6. MANTENIMIENTO (ejecutar a mano desde el editor)
// =========================================================================
/** Crea las hojas con sus encabezados en la hoja actual (también se crean solas al primer uso). */
function prepararHojas() {
  Object.keys(ESQUEMA).forEach(hoja_);
}

/** Menú en la hoja (solo si el script está pegado dentro de ella). */
function onOpen() {
  var ui = ui_();
  if (!ui) return;
  ui.createMenu('Test de Fatiga')
    .addItem('Instalar o reparar las pestañas', 'instalar')
    .addItem('Respaldar ahora', 'respaldar')
    .addItem('Respaldar todos los días (3 a. m.)', 'programarRespaldoDiario')
    .addToUi();
}

/**
 * Instala o repara el sistema: pide (o lee de INSTALACION) el id de la hoja y de la carpeta,
 * comprueba que existan, guarda los id en las propiedades del script y crea todas las pestañas
 * con sus encabezados. Se puede ejecutar las veces que quieras: no borra datos.
 */
function instalar() {
  var datos = { ID_HOJA: INSTALACION.ID_HOJA, ID_CARPETA: INSTALACION.ID_CARPETA, URL_APP: INSTALACION.URL_APP };
  var ui = ui_();
  if (ui && !String(datos.ID_CARPETA || '').trim()) {
    var p = PropertiesService.getScriptProperties();
    datos.ID_HOJA = preguntar_(ui, 'ID de la hoja de cálculo',
      'Pega el id o la dirección de la hoja donde se guardarán los datos.\nDéjalo vacío para usar esta misma hoja.', p.getProperty('ID_HOJA'));
    if (datos.ID_HOJA === null) return null;
    datos.ID_CARPETA = preguntar_(ui, 'ID de la carpeta de Drive',
      'Pega el id o la dirección de la carpeta del sistema. Ahí se guardan los respaldos.', p.getProperty('ID_CARPETA'));
    if (datos.ID_CARPETA === null) return null;
    datos.URL_APP = preguntar_(ui, 'Dirección de la app (opcional)',
      'Por ejemplo https://fatiga.vercel.app. Sirve para el correo de "Olvidé mi contraseña". Puedes dejarlo vacío.', p.getProperty('URL_APP'));
    if (datos.URL_APP === null) return null;
  }
  var r = instalarCon_(datos);
  var texto = [
    r.creada ? 'Se creó la hoja "' + r.nombre + '" en la carpeta "' + r.carpeta + '".' : 'Hoja: "' + r.nombre + '".',
    'Carpeta: "' + r.carpeta + '".',
    '',
  ].concat(r.informe, ['', 'Dirección de la hoja: ' + r.url]).join('\n');
  console.log(texto);
  if (ui) ui.alert('Test de Fatiga: instalación', texto, ui.ButtonSet.OK);
  return r;
}

function instalarCon_(datos) {
  var idCarpeta = extraerId_(datos.ID_CARPETA);
  if (!idCarpeta) throw new Error('Falta ID_CARPETA: completa INSTALACION al inicio del script con el id de la carpeta de Drive y vuelve a ejecutar "instalar".');
  var carpeta;
  try {
    carpeta = DriveApp.getFolderById(idCarpeta);
    carpeta.getName();
  } catch (e) {
    throw new Error('No encuentro la carpeta "' + idCarpeta + '". Revisa el id y que tu cuenta tenga acceso a ella.');
  }
  var idHoja = extraerId_(datos.ID_HOJA);
  var libro = null;
  var creada = false;
  if (idHoja) {
    try {
      libro = SpreadsheetApp.openById(idHoja);
    } catch (e) {
      throw new Error('No encuentro la hoja de cálculo "' + idHoja + '". Revisa el id y que tu cuenta pueda editarla.');
    }
  } else {
    libro = SpreadsheetApp.getActiveSpreadsheet();
    if (!libro) {
      libro = SpreadsheetApp.create('Test de Fatiga — datos');
      DriveApp.getFileById(libro.getId()).moveTo(carpeta);
      creada = true;
    }
  }
  var p = PropertiesService.getScriptProperties();
  p.setProperty('ID_HOJA', libro.getId());
  p.setProperty('ID_CARPETA', carpeta.getId());
  var url = String(datos.URL_APP || '').trim().replace(/\/+$/, '');
  if (url) p.setProperty('URL_APP', url);
  _MEMO = {};

  var informe = Object.keys(ESQUEMA).map(function (n) { return '• ' + n + ': ' + prepararPestana_(libro, n); });
  // Toda hoja nueva trae una pestaña vacía ("Hoja 1" o "Sheet1"): sobra.
  libro.getSheets().forEach(function (sh) {
    if (!ESQUEMA[sh.getName()] && sh.getLastRow() === 0 && libro.getSheets().length > 1) {
      informe.push('• Se borró la pestaña vacía "' + sh.getName() + '".');
      libro.deleteSheet(sh);
    }
  });
  secreto_(); // la clave que firma las sesiones queda creada desde ya
  return { idHoja: libro.getId(), nombre: libro.getName(), url: libro.getUrl(), idCarpeta: carpeta.getId(), carpeta: carpeta.getName(), creada: creada, informe: informe };
}

/**
 * Crea la pestaña con sus encabezados, o la completa si es de una versión anterior (le faltan
 * columnas al final). Si los encabezados no coinciden, no la toca y lo avisa: tiene datos.
 */
function prepararPestana_(libro, nombre) {
  var cols = Object.keys(ESQUEMA[nombre]);
  var sh = libro.getSheetByName(nombre);
  var nueva = !sh;
  if (nueva) sh = libro.insertSheet(nombre);
  if (sh.getMaxColumns() < cols.length) sh.insertColumnsAfter(sh.getMaxColumns(), cols.length - sh.getMaxColumns());
  var actuales = sh.getLastColumn() ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String) : [];
  while (actuales.length && actuales[actuales.length - 1] === '') actuales.pop();
  var estado;
  if (!actuales.length) {
    estado = nueva ? 'creada con ' + cols.length + ' columnas' : 'se escribieron los encabezados';
  } else if (actuales.join('|') === cols.slice(0, actuales.length).join('|')) {
    estado = actuales.length === cols.length ? 'ya estaba lista' : 'se agregaron las columnas ' + cols.slice(actuales.length).join(', ');
  } else {
    return 'REVISAR: sus encabezados no son los esperados (' + cols.join(', ') + '). No se modificó.';
  }
  sh.getRange(1, 1, 1, cols.length).setNumberFormat('@').setValues([cols])
    .setFontWeight('bold').setBackground('#111a33').setFontColor('#ffffff');
  sh.setFrozenRows(1);
  return estado;
}

/** Copia la hoja de datos en "Respaldos", dentro de la carpeta del sistema. Guarda las últimas 30. */
function respaldar() {
  var idCarpeta = PropertiesService.getScriptProperties().getProperty('ID_CARPETA');
  if (!idCarpeta) throw new Error('Primero ejecuta "instalar": falta la carpeta del sistema.');
  var carpeta = DriveApp.getFolderById(idCarpeta);
  var it = carpeta.getFoldersByName('Respaldos');
  var destino = it.hasNext() ? it.next() : carpeta.createFolder('Respaldos');
  var nombre = 'Respaldo Test de Fatiga ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH.mm');
  DriveApp.getFileById(libro_().getId()).makeCopy(nombre, destino);
  var copias = [];
  var f = destino.getFiles();
  while (f.hasNext()) copias.push(f.next());
  // El nombre lleva la fecha: ordenarlo de mayor a menor deja primero las más recientes.
  copias.sort(function (a, b) { return a.getName() < b.getName() ? 1 : -1; });
  copias.slice(30).forEach(function (x) { x.setTrashed(true); });
  var ui = ui_();
  if (ui) ui.alert('Test de Fatiga', 'Respaldo guardado: "' + nombre + '" en la carpeta "' + carpeta.getName() + '/Respaldos".', ui.ButtonSet.OK);
  return nombre;
}

/** Programa un respaldo diario a las 3 a. m. (reemplaza uno anterior, si lo había). */
function programarRespaldoDiario() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'respaldar') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('respaldar').timeBased().everyDays(1).atHour(3).create();
  var ui = ui_();
  if (ui) ui.alert('Test de Fatiga', 'Listo: la hoja se respaldará todos los días a las 3 a. m.', ui.ButtonSet.OK);
}

/** Saca el id de una dirección de Google (hoja o carpeta); si ya es un id, lo deja igual. */
function extraerId_(texto) {
  var t = String(texto || '').trim();
  var m = t.match(/\/d\/([\w-]{10,})/) || t.match(/\/folders\/([\w-]{10,})/) || t.match(/[?&]id=([\w-]{10,})/);
  return m ? m[1] : t;
}

/** La interfaz de la hoja, o null si el script se ejecuta desde el editor o como aplicación web. */
function ui_() {
  try { return SpreadsheetApp.getUi(); } catch (e) { return null; }
}

/** Pide un dato en una ventana. null si se cancela; vacío conserva el valor actual. */
function preguntar_(ui, titulo, texto, actual) {
  var r = ui.prompt(titulo, texto + (actual ? '\n\nValor actual: ' + actual + '\n(déjalo vacío para conservarlo)' : ''), ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return null;
  return r.getResponseText().trim() || actual || '';
}
