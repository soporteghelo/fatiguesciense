// Copia el motor de visión de MediaPipe (wasm) a public/ y descarga el modelo facial una sola vez,
// para que la app funcione sin conexión y sin depender de un CDN.
import fs from "node:fs";
import path from "node:path";

const raiz = path.resolve(import.meta.dirname, "..");
const origen = path.join(raiz, "node_modules", "@mediapipe", "tasks-vision", "wasm");
const destinoWasm = path.join(raiz, "public", "mediapipe");
const modelo = path.join(raiz, "public", "models", "face_landmarker.task");
const URL_MODELO = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

if (!fs.existsSync(origen)) {
  console.error("Falta @mediapipe/tasks-vision. Ejecuta npm install.");
  process.exit(1);
}
fs.mkdirSync(destinoWasm, { recursive: true });
// La app carga el motor clásico (con o sin SIMD). La variante "module" no se usa: eran 12 MB de más en cada despliegue.
const sobra = (f) => f.includes("_module_");
for (const f of fs.readdirSync(destinoWasm)) if (sobra(f)) fs.rmSync(path.join(destinoWasm, f));
for (const f of fs.readdirSync(origen)) {
  if (sobra(f)) continue;
  const a = path.join(origen, f);
  const b = path.join(destinoWasm, f);
  if (!fs.existsSync(b) || fs.statSync(b).size !== fs.statSync(a).size) fs.copyFileSync(a, b);
}

if (!fs.existsSync(modelo) || fs.statSync(modelo).size < 1_000_000) {
  fs.mkdirSync(path.dirname(modelo), { recursive: true });
  console.log("Descargando modelo facial…");
  const r = await fetch(URL_MODELO);
  if (!r.ok) {
    // La cámara es obligatoria: publicar sin el modelo dejaría a nadie evaluarse. En un despliegue
    // (Vercel u otro CI) la compilación falla; en la PC solo se avisa, para poder seguir programando.
    const enDespliegue = !!(process.env.VERCEL || process.env.CI);
    console.error(`No se pudo descargar el modelo facial (HTTP ${r.status}).${enDespliegue ? "" : " La app funcionará sin análisis facial."}`);
    process.exit(enDespliegue ? 1 : 0);
  }
  fs.writeFileSync(modelo, Buffer.from(await r.arrayBuffer()));
}
console.log(`MediaPipe listo: ${fs.readdirSync(destinoWasm).length} archivos wasm, modelo ${(fs.statSync(modelo).size / 1e6).toFixed(1)} MB`);
