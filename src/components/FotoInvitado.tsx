// Foto del invitado: se toma con la cámara frontal dentro de la app (sin galería, para que sea de
// ese momento). Si la cámara no está disponible, se puede elegir un archivo.
import { Camera, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { reducirFoto } from "@/lib/invitado";
import { Boton } from "./ui";

export default function FotoInvitado({ foto, onFoto }: { foto: string; onFoto: (f: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const flujo = useRef<MediaStream | null>(null);
  const [estado, setEstado] = useState<"apagada" | "encendiendo" | "lista" | "error">("apagada");
  const [error, setError] = useState("");

  const apagar = () => {
    flujo.current?.getTracks().forEach((t) => t.stop());
    flujo.current = null;
  };
  useEffect(() => apagar, []);

  const encender = async () => {
    setError("");
    setEstado("encendiendo");
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Este navegador no permite usar la cámara (se necesita HTTPS).");
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 640 } }, audio: false });
      flujo.current = s;
      if (video.current) {
        video.current.srcObject = s;
        await video.current.play();
      }
      setEstado("lista");
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setError(/Permission|NotAllowed|denied/i.test(m) ? "No diste permiso para usar la cámara. Actívalo en el navegador o elige una foto." : `No se pudo abrir la cámara: ${m}`);
      setEstado("error");
    }
  };

  const capturar = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    const ctx = c.getContext("2d")!;
    // La vista previa va en espejo; la foto se guarda igual que se vio.
    ctx.translate(c.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(v, 0, 0);
    c.toBlob(async (b) => {
      if (!b) return;
      onFoto(await reducirFoto(b));
      apagar();
      setEstado("apagada");
    }, "image/jpeg", 0.9);
  };

  const desdeArchivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      onFoto(await reducirFoto(f));
      setError("");
    } catch (x) {
      setError(x instanceof Error ? x.message : String(x));
    }
  };

  const enVivo = estado === "encendiendo" || estado === "lista";
  return (
    <div className="space-y-2">
      <div className="mx-auto h-40 w-40 overflow-hidden rounded-full bg-slate-200 ring-2 ring-white shadow">
        <video ref={video} className={`espejo h-full w-full object-cover ${enVivo ? "" : "hidden"}`} muted playsInline />
        {!enVivo && (foto
          ? <img src={foto} alt="Foto del invitado" className="h-full w-full object-cover" />
          : <div className="flex h-full w-full items-center justify-center text-slate-400"><Camera size={44} /></div>)}
      </div>
      {estado === "lista" && <Boton onClick={capturar} icono={<Camera size={20} />}>Tomar foto</Boton>}
      {!enVivo && (
        <Boton tipo="secundario" onClick={encender} icono={foto ? <RefreshCw size={18} /> : <Camera size={18} />}>{foto ? "Tomar otra foto" : "Abrir cámara para la foto"}</Boton>
      )}
      {estado === "encendiendo" && <p className="text-center text-sm text-slate-500">Abriendo la cámara…</p>}
      {error && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-800">{error}</p>}
      {estado === "error" && (
        <label className="block cursor-pointer text-center text-sm font-semibold text-marca-700">
          Elegir una foto
          <input type="file" accept="image/*" capture="user" className="hidden" onChange={desdeArchivo} />
        </label>
      )}
    </div>
  );
}
