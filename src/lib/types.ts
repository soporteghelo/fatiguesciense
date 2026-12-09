// Tipos compartidos del Test de Fatiga.
import type { TipoEquipo } from "./equipo";

/** 0 = verde, 1 = ámbar, 2 = rojo. null = no evaluado o no concluyente. */
export type Nivel = 0 | 1 | 2;

export interface Trabajador {
  nombre: string;
  dni: string;
  empresa: string;
  cargo: string;
  area: string;
  invitado?: boolean; // se evaluó en modo invitado (sin cuenta; su foto está en lib/invitado)
}

export interface Turno {
  inicio: number; // epoch ms
  fin: number;
  tareaCritica: boolean;
}

export interface Respuestas {
  dormir: string; // "HH:MM" del último sueño principal
  despertar: string; // "HH:MM"
  // Las tres siguientes ya no se preguntan; quedan opcionales para leer evaluaciones antiguas.
  horasSuenoAnterior?: number; // sueño principal anterior a ese (si falta, se supone igual al último)
  siestaMin?: number; // siestas en las últimas 24 h (si falta, 0)
  calidad: "buena" | "regular" | "mala";
  kss: number; // 1-9
  alcohol?: boolean;
  medicamento: boolean;
  enCondiciones: boolean;
}

export interface Intervalo {
  inicio: number;
  fin: number;
}

/** Evento crudo del PVT. rt en ms medido por el navegador, sin corregir latencia. */
export type EventoPvt =
  | { tipo: "respuesta"; rt: number; t: number }
  | { tipo: "anticipacion"; t: number } // toque sin estímulo en pantalla
  | { tipo: "timeout"; t: number };

/** Categoría del PVT-B según fallas (lapsos + falsos inicios) en 3 min: ≤6 alta, 7-16 media, >16 baja. */
export type CategoriaPvt = "alta" | "media" | "baja";

export interface PvtResultado {
  duracionS: number; // duración real de la prueba
  estimulos: number;
  validos: number;
  mediaRt: number;
  medianaRt: number;
  sdRt: number;
  velocidad: number; // media de 1/RT (1/s)
  lentos10: number; // media de 1/RT del 10 % más lento (1/s)
  rapidos10Rt: number; // media del 10 % más rápido (ms)
  lapsos: number;
  falsos: number;
  timeouts: number;
  puntaje: number; // 1 - (lapsos + falsos) / (validos + falsos)
  tasaFallas: number; // (lapsos + falsos) por minuto
  categoria: CategoriaPvt;
  adaptativo: boolean;
  anticipado: boolean; // terminó antes del máximo porque el resultado ya era claro
  latenciaMs: number;
  lapsoMs: number; // umbral de lapso usado hoy (con prueba base, el personal de ese día)
  rts: number[]; // RT corregidos de las respuestas válidas, en orden
  /** Prueba base hecha justo antes (solo quien aún no tiene referencia personal). */
  base?: BasePvt;
  /** Ojos durante la prueba (cámara analizando a ~10 cuadros/s, sin tocar la medición del tiempo). */
  ojos?: OjosPvt;
  /** Dónde se hizo: celular/tableta (táctil) o computadora. Sin dato = táctil (versiones anteriores). */
  equipo?: TipoEquipo;
}

/**
 * Ojos durante la prueba de reacción. La prueba es monótona (mirar fijo y esperar): es donde una
 * persona con sueño cierra los ojos. Un lapso con los ojos cerrados es casi seguro un microsueño.
 */
export interface OjosPvt {
  segundosValidos: number;
  fps: number;
  perclos: number;
  cierresLargos: number; // 0,5 a 1 s
  microsuenos: number; // ≥1 s
  lapsos: number; // lapsos y omisiones de la prueba
  lapsosMedidos: number; // de esos, con la cámara viendo los ojos
  lapsosOjosCerrados: number; // de esos, con los ojos cerrados (≥0,4 s al 80 %)
  calidad: "buena" | "regular" | "insuficiente";
  /** Por qué no se analizó o se dejó de analizar (equipo lento, sin calibración). */
  desactivado?: string;
}

/** Prueba base: velocidad de la persona con el celular, medida antes de la prueba real. */
export interface BasePvt {
  medianaRt: number; // ms, ya descontada la latencia táctil
  validos: number;
  falsos: number;
}

export interface RostroResumen {
  segundosValidos: number;
  segundosTotales: number;
  fps: number;
  perclos: number; // fracción 0-1 del tiempo con ojos ≥80 % cerrados (P80)
  parpadeosMin: number;
  duracionParpadeoMs: number;
  cierresLargos: number; // 500-999 ms
  microsuenos: number; // ≥1000 ms
  bostezos: number;
  cabeceos: number;
  cabeceosOjosCerrados: number;
  aperturaOjos: number; // EAR de ojo abierto (calibración)
  luz: number; // luminancia media 0-255
  calidad: "buena" | "regular" | "insuficiente";
  avisos: string[];
}

export interface DawsonResultado {
  sueno24: number;
  sueno48: number;
  vigiliaFin: number; // horas despierto al terminar el turno
  ok24: boolean;
  ok48: boolean;
  okVigilia: boolean;
}

export interface PuntoKss {
  t: number;
  kss: number;
  despierto: boolean;
}

export interface TpmResultado {
  kssAhora: number;
  kssFin: number;
  kssMax: number;
  horaMax: number;
  curva: PuntoKss[];
}

export interface Dimension {
  clave: "sueno" | "kss" | "pvt" | "rostro" | "modelo" | "declaraciones";
  titulo: string;
  nivel: Nivel | null;
  valor: string;
  detalle: string;
  /**
   * El ámbar es solo una previsión para el final del turno (no un estado medido ahora): como el
   * modelo, no se suma con otro ámbar para llegar a rojo.
   */
  prevision?: boolean;
  /**
   * Ámbar provisional: el PVT sin referencia personal (invitado, primera prueba o referencia en
   * formación) se juzga con cortes generales. Cuenta como ámbar, pero no se suma con otro ámbar
   * para llegar a rojo; el desempeño bajo sí sigue siendo rojo.
   */
  provisional?: boolean;
}

/** Referencia personal de cada trabajador, a partir de sus evaluaciones en buenas condiciones. */
export interface LineaBase {
  sesiones: number;
  desde: number; // fecha de la evaluación más antigua usada
  velocidad: number; // mediana de 1/RT medio (1/s)
  cvVelocidad: number; // variación entre sesiones (desviación / media)
  medianaRt: number;
  mediaRt: number;
  lapsoPersonal: number; // umbral de lapso equivalente para esta persona (ms)
  tasaFallas: number; // mediana de fallas por minuto, con su umbral personal
  perclos: number | null;
  duracionParpadeoMs: number | null;
  aperturaOjos: number | null;
  avisos?: string[]; // para el supervisor: referencia atípicamente lenta o variable
}

/**
 * Evaluación que forma parte de la referencia, guardada aparte del historial para que no se pierda
 * cuando este se recorta. rts ya corregidos con latenciaMs (la del momento de la prueba).
 */
export interface SesionRef {
  id: string;
  fecha: number;
  latenciaMs: number;
  duracionS: number;
  rts: number[];
  timeouts: number;
  falsos: number;
  rostro: { perclos: number; duracionParpadeoMs: number; aperturaOjos: number } | null;
  /** La referencia se arma por separado en celular y en computadora. Sin dato = táctil. */
  equipo?: TipoEquipo;
}

export interface Evaluacion {
  id: string;
  fecha: number;
  trabajador: Trabajador;
  turno: Turno;
  respuestas: Respuestas;
  sueno: DawsonResultado;
  modelo: TpmResultado;
  pvt: PvtResultado | null;
  rostro: RostroResumen | null;
  lineaBase: LineaBase | null;
  familiarizacion?: boolean; // primera prueba de este DNI en el celular: no entra en la referencia
  dimensiones: Dimension[];
  nivel: Nivel;
  recomendaciones: string[];
  sincronizado: boolean; // enviada a Google Sheets
  dispositivo: string;
  usuarioId?: string; // cuenta de Supabase que la hizo
  enNube?: boolean; // ya está en Supabase
  nota?: string | null; // observación del supervisor o del admin (viene de la nube)
}

export interface Umbrales {
  kssAmbar: number;
  kssRojo: number;
  pvtFallasAlta: number; // máximo de fallas en 3 min para categoría alta
  pvtFallasMedia: number; // máximo para categoría media; más es baja
  pvtCaidaVelocidad: number; // caída frente a la referencia personal para ámbar
  pvtCaidaVelocidadRojo: number;
  perclosAmbar: number;
  perclosRojo: number;
  cierresLargosAmbar: number;
  microsuenosRojo: number;
  bostezosAmbar: number;
  cabeceosAmbar: number;
  modeloKssAmbar: number;
  sueno24: number;
  sueno48: number;
}

export interface Ajustes {
  empresa: string;
  pin: string;
  urlAppsScript: string;
  claveSheets: string; // clave compartida con el Apps Script (propiedad CLAVE)
  latenciaMs: number;
  lapsoMs: number;
  pvtModo: "adaptativo" | "fijo";
  pvtSegundos: number; // máximo (adaptativo) o duración (fijo)
  camara: boolean;
  umbrales: Umbrales;
}

// ---------- Nube (Supabase) ----------

export type Rol = "usuario" | "supervisor" | "admin";

export interface Empresa {
  id: string;
  nombre: string;
  codigo: string;
  ajustes: Partial<Ajustes> | null;
  creado_en?: string;
}

export interface Perfil {
  id: string;
  email: string | null;
  nombre: string;
  dni: string | null;
  rol: Rol;
  empresa_id: string | null;
  cargo: string;
  area: string;
  activo: boolean;
  bienvenida_vista: boolean;
  referencia_desde: string | null;
  creado_en?: string;
  empresa?: Pick<Empresa, "id" | "nombre" | "codigo" | "ajustes"> | null;
}

/** Fila de evaluaciones en Supabase: columnas para filtrar + la evaluación completa en datos. */
export interface FilaEvaluacion {
  id: string;
  usuario_id: string;
  empresa_id: string | null;
  fecha: string;
  nivel: Nivel;
  tarea_critica: boolean;
  kss: number | null;
  sueno24: number | null;
  sueno48: number | null;
  pvt_mediana: number | null;
  pvt_velocidad: number | null;
  pvt_vs_referencia: number | null;
  perclos: number | null;
  familiarizacion: boolean;
  datos: Evaluacion;
  nota: string | null;
}

export type TipoControl = "descanso" | "reasignacion" | "acompanamiento" | "pausas" | "reevaluacion" | "retiro" | "otro";

export interface Control {
  id: string;
  evaluacion_id: string | null;
  usuario_id: string;
  supervisor_id: string | null;
  empresa_id: string | null;
  tipo: TipoControl;
  detalle: string;
  estado: "abierto" | "cerrado";
  reevaluar_en: string | null;
  creado_en: string;
  cerrado_en: string | null;
}

export interface RegistroAuditoria {
  id: number;
  tabla: string;
  registro: string;
  accion: string;
  usuario_id: string | null;
  antes: Record<string, unknown> | null;
  despues: Record<string, unknown> | null;
  fecha: string;
}
