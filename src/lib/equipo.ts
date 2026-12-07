// Tipo de equipo: celular o tableta (pantalla táctil) o computadora (teclado y mouse).
//
// Importa para medir bien: cada forma de responder tiene su propia demora entre el gesto y el
// registro (latencia), así que se descuenta la que corresponde y la referencia personal se arma
// por separado. Mezclar pruebas hechas en la PC con las del celular haría ver "más lenta" a una
// persona solo por cambiar de equipo.
export type TipoEquipo = "tactil" | "pc";

/** El puntero principal decide: dedo (táctil) o mouse/touchpad (PC). Una laptop con pantalla táctil cuenta como PC. */
export function tipoEquipo(): TipoEquipo {
  if (typeof window === "undefined" || !window.matchMedia) return "tactil";
  return window.matchMedia("(pointer: coarse)").matches ? "tactil" : "pc";
}

export const ES_PC = tipoEquipo() === "pc";

/** Textos que cambian según el equipo. */
export const EQUIPO = ES_PC
  ? { nombre: "equipo", este: "este equipo", pestana: "Este equipo", toques: "pulsaciones", responde: "Presiona la barra espaciadora (o haz clic)", acercar: "Acércate un poco a la cámara" }
  : { nombre: "celular", este: "este celular", pestana: "Celular", toques: "toques", responde: "Toca la pantalla", acercar: "Acerca un poco el celular" };

/** Nombre del tipo de equipo para mostrar junto a una evaluación o una referencia. */
export const nombreEquipo = (t: TipoEquipo) => (t === "pc" ? "computadora" : "celular");

/** Las pruebas sin tipo (anteriores a esta versión) se hicieron todas en celular. */
export const equipoDe = (x: { equipo?: TipoEquipo } | null | undefined): TipoEquipo => x?.equipo ?? "tactil";
