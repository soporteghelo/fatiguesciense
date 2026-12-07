// Primera vez en la app: para qué sirve y cómo funciona, en pocas pantallas.
import { EQUIPO, ES_PC } from "@/lib/equipo";
import { Activity, Brain, ClipboardList, Eye, LineChart, ShieldCheck, Timer, UserRound } from "lucide-react";
import { useState } from "react";
import type { Rol } from "@/lib/types";
import { Boton, Progreso, Tarjeta } from "./ui";

interface Pantalla {
  icono: React.ReactNode;
  titulo: string;
  cuerpo: React.ReactNode;
}

const Item = ({ icono, titulo, texto }: { icono: React.ReactNode; titulo: string; texto: string }) => (
  <div className="flex gap-3">
    <div className="h-fit rounded-xl bg-marca-50 p-2 text-marca-700">{icono}</div>
    <div>
      <p className="font-semibold text-slate-900">{titulo}</p>
      <p className="text-sm text-slate-600">{texto}</p>
    </div>
  </div>
);

function pantallas(rol: Rol): Pantalla[] {
  const base: Pantalla[] = [
    {
      icono: <Brain size={40} />,
      titulo: "¿Para qué sirve?",
      cuerpo: (
        <>
          <p>La fatiga baja la atención y alarga el tiempo de reacción, igual que el alcohol: 17 horas despierto equivalen a 0,5 g/L.</p>
          <p>Esta app te ayuda a saber, <b>en 3 a 5 minutos y antes de tu turno</b>, si estás en condiciones de conducir u operar equipos, y a seguir tu descanso en el tiempo.</p>
          <p className="rounded-xl bg-slate-100 p-3 text-sm">Es una herramienta de tamizaje, no un examen médico. No es para castigar: es para que nadie trabaje en riesgo.</p>
        </>
      ),
    },
    {
      icono: <ClipboardList size={40} />,
      titulo: "¿Cómo funciona?",
      cuerpo: (
        <div className="space-y-3">
          <Item icono={<UserRound size={20} />} titulo="1. Tu turno" texto="Horas de inicio y fin, y si vas a conducir u operar equipos." />
          <Item icono={<Eye size={20} />} titulo="2. Cámara (obligatoria)" texto="Mientras respondes, mide parpadeos, ojos cerrados y bostezos. No graba video." />
          <Item icono={<ClipboardList size={20} />} titulo="3. Cinco preguntas" texto="Cuánto dormiste, cómo te sientes (escala de 1 a 9) y medicamentos." />
          <Item icono={<Timer size={20} />} titulo="4. Prueba de reacción" texto={`${EQUIPO.responde} apenas aparezca un contador. Dura de 1 a 3 minutos.`} />
        </div>
      ),
    },
    {
      icono: <Activity size={40} />,
      titulo: "Te comparamos contigo",
      cuerpo: (
        <>
          <p>No todos reaccionan igual ni usan {ES_PC ? "el teclado o el mouse" : "el celular"} con la misma rapidez. Por eso la app <b>aprende tu ritmo normal</b>:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>La <b>primera prueba</b> es de práctica, para que te acostumbres.</li>
            <li>Las siguientes <b>3 evaluaciones descansado</b> forman tu referencia personal.</li>
            <li>Desde ahí, cada prueba se compara con <b>tu propia normalidad</b>, no con la de otros.</li>
          </ul>
          <p className="rounded-xl bg-slate-100 p-3 text-sm">Hazlas siempre con la misma mano, concentrado y sin distraerte: tu referencia depende de eso.</p>
        </>
      ),
    },
    {
      icono: <ShieldCheck size={40} />,
      titulo: "El semáforo",
      cuerpo: (
        <div className="space-y-2">
          <div className="flex gap-3 rounded-xl bg-green-50 p-3"><span className="mt-1 h-3 w-3 shrink-0 rounded-full bg-verde" /><p><b>Verde · Apto.</b> Inicia tu turno con tus pausas normales.</p></div>
          <div className="flex gap-3 rounded-xl bg-amber-50 p-3"><span className="mt-1 h-3 w-3 shrink-0 rounded-full bg-ambar" /><p><b>Ámbar · Con controles.</b> Avisa a tu supervisor: acordarán pausas, trabajo acompañado o reevaluación.</p></div>
          <div className="flex gap-3 rounded-xl bg-red-50 p-3"><span className="mt-1 h-3 w-3 shrink-0 rounded-full bg-rojo" /><p><b>Rojo · No apto para tarea crítica.</b> No conduzcas ni operes equipos; tu supervisor define el control.</p></div>
          <p className="pt-1 text-sm text-slate-600">Siempre verás el porqué del resultado y qué hacer.</p>
        </div>
      ),
    },
    {
      icono: <LineChart size={40} />,
      titulo: "Tu seguimiento",
      cuerpo: (
        <>
          <p>En <b>Mi seguimiento</b> verás tu historial, tu sueño promedio y si tu reacción se está haciendo más lenta con los días.</p>
          <p>La app te avisa de patrones: varios días durmiendo poco, resultados ámbar repetidos o somnolencia sostenida.</p>
          <p className="rounded-xl bg-slate-100 p-3 text-sm">Funciona sin internet: tus evaluaciones se envían solas al recuperar la conexión.</p>
        </>
      ),
    },
  ];
  if (rol === "supervisor" || rol === "admin") {
    base.push({
      icono: <ShieldCheck size={40} />,
      titulo: rol === "admin" ? "Tu rol: administrador" : "Tu rol: supervisor",
      cuerpo: (
        <ul className="list-disc space-y-1.5 pl-5">
          <li><b>Hoy:</b> quién se evaluó en el turno, quién falta y quién salió en ámbar o rojo.</li>
          <li><b>Equipo:</b> el seguimiento de cada trabajador, sus alertas y su referencia personal.</li>
          <li><b>Controles:</b> registra qué se hizo ante cada ámbar o rojo (descanso, reasignación, reevaluación…) y ciérralos.</li>
          <li><b>Ajustes:</b> umbrales del semáforo para tu empresa, idealmente con el médico ocupacional.</li>
          {rol === "admin" && <li><b>Administración:</b> todos los usuarios, supervisores y empresas; puedes editar cualquier dato y ver la auditoría de cambios.</li>}
        </ul>
      ),
    });
  }
  return base;
}

/** "Quispe Mamani, Ana" → "Ana"; "Ana Quispe" → "Ana". */
const primerNombre = (n: string) => (n.includes(",") ? n.split(",")[1] : n).trim().split(/\s+/)[0] ?? "";

export default function Bienvenida({ rol, nombre, onListo }: { rol: Rol; nombre: string; onListo: () => void }) {
  const lista = pantallas(rol);
  const [i, setI] = useState(0);
  const p = lista[i];
  const ultima = i === lista.length - 1;
  return (
    <div className="flex min-h-[85dvh] flex-col gap-4 pt-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-slate-500">{i === 0 && nombre ? `Hola, ${primerNombre(nombre)}` : `${i + 1} de ${lista.length}`}</p>
        {!ultima && <button type="button" className="text-sm font-semibold text-marca-700" onClick={onListo}>Saltar</button>}
      </div>
      <Progreso valor={(i + 1) / lista.length} />
      <Tarjeta className="flex-1 space-y-4 text-[15px] leading-relaxed text-slate-800">
        <div className="text-marca-700">{p.icono}</div>
        <h1 className="text-2xl font-extrabold text-slate-900">{p.titulo}</h1>
        <div className="space-y-3">{p.cuerpo}</div>
      </Tarjeta>
      <div className="grid grid-cols-3 gap-2">
        {i > 0 ? <Boton tipo="secundario" onClick={() => setI(i - 1)}>Atrás</Boton> : <span />}
        <Boton className="col-span-2" onClick={() => (ultima ? onListo() : setI(i + 1))}>{ultima ? "Comenzar" : "Siguiente"}</Boton>
      </div>
    </div>
  );
}
