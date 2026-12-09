# Test de Fatiga

App web para celular y computadora (PWA, funciona sin internet) que evalúa la fatiga de un trabajador antes del turno en 3 a 5 minutos y da un semáforo **Verde / Ámbar / Rojo** con los motivos y las recomendaciones.

Combina seis dimensiones:

| Dimensión | Cómo se mide | Puede llegar a |
|---|---|---|
| Sueño previo | Modelo previo de sueño-vigilia de Dawson (horas en 24 h y 48 h, vigilia al final del turno) | Rojo |
| Somnolencia declarada | Escala de Karolinska (KSS 1–9) | Rojo |
| Tiempo de reacción | PVT-B **adaptativo** (30 s a 3 min, ~1 min 15 s si está descansado) comparado con la **referencia personal** de cada trabajador | Rojo |
| Signos en el rostro | Cámara frontal **mientras responde el cuestionario** (PERCLOS, parpadeos, cierres largos, bostezos, cabeceos) y **durante la prueba de reacción** (lapsos con los ojos cerrados, cierres largos) | Rojo |
| Somnolencia prevista | Modelo de tres procesos de la alerta (KSS estimado hasta el final del turno) | Ámbar |
| Declaraciones | Medicamentos que dan sueño y "¿te sientes en condiciones?" (el alcohol se controla con el procedimiento de la empresa) | Rojo |

**Regla del semáforo:** ROJO si alguna dimensión está en rojo o si dos o más de las medidas (sueño, KSS, PVT, rostro) están en ámbar; ÁMBAR si alguna está en ámbar; VERDE en otro caso. Un ámbar de sueño que es solo previsión (la persona durmió lo suficiente, pero al final del turno llevará más horas despierta que las dormidas en 48 h) no se suma con otro ámbar para dar rojo, igual que el modelo de tres procesos: describe el final del turno, no su estado de ahora. Tampoco se suma el ámbar del PVT sin referencia personal (invitado, primera prueba o referencia en formación): se juzga con cortes generales y un desempeño medio puede deberse a la forma de usar el celular; el desempeño bajo sigue siendo rojo, y hacerse 20 % más lento que en la prueba base sí se suma. Una dimensión no evaluada (sin cámara, calidad insuficiente) no penaliza; la prueba de reacción omitida sí (ámbar).

> Funcionamiento y sustento científico explicados para el cliente: [docs/Fundamento_cientifico_Test_de_Fatiga.md](docs/Fundamento_cientifico_Test_de_Fatiga.md).
>
> Es una herramienta de tamizaje, no un diagnóstico médico. **No existe un punto de corte validado universalmente para declarar aptitud por fatiga.** Los umbrales vienen con valores de referencia y se ajustan en *Modo supervisor → Ajustes*, idealmente con el médico ocupacional.

## Flujo en el celular

1. **Datos y turno** (nombre, DNI, empresa, horas del turno, si conducirá u operará equipos).
2. **Cámara (obligatoria):** 6 s de calibración personal mirando la pantalla. Sin cámara no se puede continuar; si falla o falta el permiso, la app explica cómo activarlo y deja volver a intentar.
3. **Cuestionario** de 5 preguntas, una por pantalla: último sueño, calidad del sueño, somnolencia (KSS), medicamentos y si se siente en condiciones. La cámara sigue midiendo en una burbuja; si al final hay menos de 25 s de rostro visible, pide mirar la pantalla unos segundos más.
4. **PVT-B adaptativo:** la cámara sigue prendida y el rostro se ve en una burbuja ("● cámara"). Durante la prueba real mira los ojos a ~10 cuadros/s, sin tocar la medición del tiempo (ver *Ojos durante la prueba de reacción*). Termina solo cuando el resultado ya es claro. Quien aún no tiene referencia personal (usuario nuevo o invitado) hace antes una **prueba base** obligatoria; quien ya la tiene puede practicar 5 estímulos si quiere.
5. **Resultado:** semáforo, motivos, qué hacer, curva de somnolencia prevista para el turno, detalle del PVT y del rostro. Botón *Enviar al supervisor* (WhatsApp / compartir).

En la pestaña *Celular* del panel, el supervisor ve el historial del celular con filtros por color, la **referencia personal de cada trabajador** (y puede reiniciarla), exporta CSV, envía a Google Sheets y ajusta umbrales.

## Matemática

### PVT-B (Basner, Mollicone y Dinges, 2011)

- Intervalo entre estímulos uniforme de 1 a 4 s (incluye 1 s de retroalimentación).
- Inicio del estímulo con `performance.now()` al pintarlo (`requestAnimationFrame`); respuesta con el `timeStamp` del evento `pointerdown` (misma base de tiempo).
- **Corrección de latencia del equipo:** RT = RT medido − latencia del equipo: 70 ms en pantalla táctil (NASA midió ~77 ms) y 50 ms en computadora (teclado o mouse, estimado). Cada equipo guarda la suya; conviene medirla en el piloto.
- **Versión PC:** en una computadora (puntero principal = mouse o touchpad) se responde con la **barra espaciadora**, Enter o un clic (respuesta con el `timeStamp` del `keydown`); mantener la tecla apretada no cuenta. Los textos y el recuadro del estímulo se adaptan, y el inicio, el resultado y los paneles se abren en columnas.
- Falso inicio: toque sin estímulo o RT < 100 ms. Lapso: RT ≥ 355 ms. Omisión: 30 s sin respuesta (cuenta como lapso).
- Métricas: mediana y media de RT, **velocidad media = media(1/RT)**, **10 % más lento = media del 10 % menor de 1/RT**, lapsos, falsos inicios y **puntaje = 1 − (lapsos + falsos) / (estímulos válidos + falsos)**.
- Desempeño por fallas (lapsos + falsos inicios) en 3 min: ≤ 6 **alto**, 7–16 **medio**, > 16 **bajo** (Basner 2022). En una prueba más corta los cortes se escalan a su duración.

### Duración adaptativa (PVT-BA, Basner 2022)

Acortar la prueba a una duración fija pierde sensibilidad (la de 3 min ya se correlaciona poco con la de 10 min, Antler 2022). La alternativa validada es que **la prueba termine sola cuando el resultado ya es claro**:

- Después de cada respuesta, el teorema de Bayes actualiza la probabilidad de que el resultado de la prueba completa sea alto, medio o bajo. Partiendo de 1/3 cada uno: `odds = odds · LR`, con LR según haya o no falla y según el tramo de 30 s.
- La prueba termina cuando una categoría supera **99,619 %** (y han pasado al menos 30 s), o con más de 16 fallas. Si no, sigue hasta 3 min.
- **Mientras se forma la referencia personal** (evaluaciones 2 a 4), el mínimo es **90 s** en lugar de 30 s. Antes estas pruebas duraban 3 min fijos. En una simulación de 400 personas descansadas, el error de la referencia (p95) pasa de 2,6 % con 3 min a 3,4 % con este mínimo, muy por debajo de la caída del 10 % que da ámbar. La prueba dura en promedio 1 min 36 s. La primera prueba es de familiarización y no entra en la referencia, por eso usa el mínimo de 30 s.
- Razones de verosimilitud usadas (dentro de los rangos publicados; el artículo las da solo en un gráfico): primeros 30 s, falla → alto ×0,25 y bajo ×3; sin falla → alto ×1,22 y bajo ×0,78. Desde 30 s, falla → alto ×0,18 y bajo ×4,5; sin falla → alto ×1,35 y bajo ×0,62.
- Basner reportó un promedio de 1 min 44 s, con ~92 % de sensibilidad y ~96 % de especificidad frente a la prueba completa. En nuestra simulación de 600 pruebas, la versión adaptativa coincidió con la prueba de 3 min en **96,2 %** de los casos, sin confundir nunca alto con bajo. Duraron **73 s en promedio** si la persona estaba descansada y 112 s en la mezcla de todos los niveles.
- En *Ajustes* se puede volver a una duración fija.

### Ojos durante la prueba de reacción

La prueba de reacción es monótona (mirar fijo y esperar): es donde una persona con sueño cierra los ojos, más que en el cuestionario, donde está activa leyendo y tocando. Un lapso con los ojos cerrados es casi seguro un **microsueño** y no una distracción.

- Se analizan ~10 cuadros por segundo con la misma calibración del inicio. Basta para cierres de 0,4 s o más; los parpadeos cortos se escapan (los parpadeos por minuto siguen saliendo del cuestionario).
- **Sin afectar el tiempo de reacción:** nunca se analiza un cuadro 120 ms antes de que pueda aparecer el estímulo ni en sus primeros 100 ms en pantalla, y la respuesta se mide con la hora del propio evento (toque o tecla). Si analizar un cuadro tarda más de 60 ms (mediana), el equipo no da para las dos cosas: se deja de analizar y la prueba sigue igual. Probado de punta a punta con un robot que responde en 240-280 ms: con el análisis encendido, 0 lapsos y máximo 236 ms (sin analizar, 240 ms).
- Cada lapso (y cada omisión) se cruza con los ojos desde 0,5 s antes del estímulo hasta la respuesta: si estuvieron ≥ 80 % cerrados **0,4 s seguidos**, es un **lapso con los ojos cerrados**. Un parpadeo normal no alcanza, ni muchos parpadeos sumados en una omisión de 30 s (se exige un cierre seguido, no el total). Si la cámara no vio ese momento (rostro fuera de cuadro), el lapso no se juzga.
- En el semáforo (dimensión rostro): **2 o más lapsos con los ojos cerrados = rojo**, 1 = ámbar. Ese único lapso ya está dentro de las fallas de la prueba de reacción, así que si es lo único que vio el rostro no se suma con otro ámbar para llegar a rojo. Los cierres de 1 s o más se suman con los del cuestionario (2 = rojo). El PERCLOS de la prueba usa los mismos cortes.
- Hace falta ver el rostro al menos 20 s y la mitad de la prueba; si no, lo de la prueba no se usa. El control "ningún parpadeo = foto" se hace en el cuestionario.

### Referencia personal (línea base)

Cada persona tiene su propio tiempo de reacción (edad, mano, costumbre, celular). Como hacen las herramientas industriales de aptitud (Aware4Duty, ARRB Fatigue Monitor), la app compara a cada trabajador **consigo mismo**:

- **Prueba base (sin referencia todavía: usuario nuevo o invitado).** Antes de la prueba real se hacen 15 toques (~40 s). Los 3 primeros son de calentamiento; con la mediana del resto se fija el umbral de lapso de ese día: 1,45 × su mediana, entre 355 y 500 ms (la misma regla de la referencia personal). Así una persona lenta pero pareja, o poco hábil con el celular, no acumula "lapsos" por su ritmo normal. Se usa la mediana para que un despiste en la base no afloje el umbral, y a cambio, si en la prueba real se hace ≥ 20 % más lenta que en su base, queda en ámbar (enlentecimiento durante la prueba, signo de fatiga). La prueba base no reemplaza la referencia: una base hecha con fatiga sería más lenta, por eso tiene tope y la comparación con la propia referencia sigue mandando desde la 3.ª evaluación en buenas condiciones.
- **Primera prueba = familiarización.** La primera vez que un DNI hace la prueba en el celular, esa evaluación no entra en la referencia: quien no está acostumbrado al celular responde más lento las primeras veces, y esa lentitud "ablandaría" la referencia y ocultaría la fatiga después.
- **Se forma sola** con las siguientes **3 evaluaciones en buenas condiciones** de ese DNI: KSS ≤ 5, cumple las reglas de sueño de Dawson, sin alcohol ni medicamentos que den sueño, se siente en condiciones, PVT completo (≥ 15 estímulos), mediana ≤ 450 ms y tiempo de reacción no rojo. Usa la **mediana de las últimas 10** que califican. Mientras se forma, la app avisa "1 de 3", usa los cortes generales y la prueba dura **al menos 90 s** (con menos, la sesión no tendría datos suficientes para la referencia).
- **Lento pero parejo ≠ fatigado.** Mientras se forma la referencia, si el desempeño general es bajo pero casi no hay respuestas mucho más lentas que su propio ritmo (lapsos con 1,45 × su mediana del día), queda en **ámbar** y no en rojo: puede ser su ritmo normal. Si además tiene lapsos frente a su propio ritmo (el signo típico de la fatiga), sigue en rojo y esa sesión no entra en la referencia. Antes de este cambio, una persona descansada con mediana ≥ 340 ms salía roja siempre y nunca formaba su referencia.
- Las evaluaciones que salen fuera de su rango no entran en la referencia, para que un mal día no la vaya arrastrando.
- **Velocidad personal:** caída = 1 − velocidad de hoy / velocidad habitual. Ámbar desde la mayor de 10 % o 2 veces su variación habitual entre sesiones (tope 20 %). Rojo desde la mayor de 20 % o 3 veces esa variación (tope 30 %). Los topes evitan que una referencia muy variable, o hecha "a propósito" lenta, apague el aviso.
- **Umbral de lapso personal:** 355 ms equivale a ~1,45 veces la mediana de una persona descansada típica. Se aplica la misma proporción a la mediana propia, nunca menos de 355 ms ni más de 500 ms. Así, una persona naturalmente lenta (por ejemplo, 330 ms) no acumula "lapsos" por responder a su ritmo normal. El desempeño bajo con su propio umbral sigue siendo rojo siempre.
- Si con la referencia ya formada la prueba indica desempeño alto, pero la velocidad está fuera del rango personal, la prueba **no se corta antes**: sigue midiendo hasta 3 min para confirmar.
- **Se guarda aparte del historial** (`tf_referencias`, las últimas 10 sesiones de cada DNI con sus tiempos), así no se pierde cuando el historial se recorta a 300 evaluaciones, que en un celular compartido por 50 trabajadores dura menos de una semana. Borrar el historial no borra las referencias.
- **Latencia táctil:** si el supervisor cambia la latencia en Ajustes, las referencias se recalculan con la latencia de la prueba de hoy (antes, todos habrían salido "más lentos" de golpe).
- **Avisos al supervisor** en *Referencias*: referencia lenta (mediana > 400 ms, verificar que se hizo con esfuerzo real y que el celular responde bien) o poco estable (variación > 8 %, conviene reiniciarla).
- La referencia se arma **por separado en celular y en computadora**: cada evaluación guarda en qué tipo de equipo se hizo (las antiguas cuentan como celular). Responder con el dedo, el teclado o el mouse no tiene la misma demora, y cambiar de equipo no debe verse como "más lento". La primera prueba en cada tipo de equipo es de familiarización.
- La referencia vive en el equipo donde se hizo la prueba (la latencia cambia entre equipos). El supervisor puede **reiniciarla** si el trabajador cambió de celular o de mano, o volvió de un descanso médico.

### Modelo de tres procesos (parámetros del paquete FIPS, Ingre et al. 2014)

```
Despierto:  S(t) = la + (S_despertar − la) · e^(d·t)            la = 2.4, d = −0.0353
Durmiendo:  S(t) = S_dormir + t · g·(bl − ha)   hasta llegar a bl = 12.2
            S(t) = ha − (ha − bl) · e^(g·(t − t_quiebre))      ha = 14.3, g = ln(0.3/6.34)/8 ≈ −0.381
C(h) = 2.5 · cos(2π/24 · (h − 16.8))         ritmo circadiano (pico 16:48)
U(h) = −0.5 + 0.5 · cos(2π/12 · (h − 19.8))  componente de 12 h
W(t) = −5.72 · e^(−1.51·t)                   inercia del sueño al despertar
KSS = 10.6 − 0.6 · (S + C + U + W)
```

Se simula con el último sueño (horas exactas), el anterior (ya no se pregunta: se supone de la misma duración que el último) y tres días previos de sueño habitual (7,5 h) para estabilizar S. Ámbar si el KSS previsto llega a 7 durante el turno; la app indica la hora de menor alerta para programar una pausa.

### Sueño previo (Dawson y McCulloch, 2005)

Contado hacia atrás desde el inicio del turno: ≥ 5 h de sueño en 24 h, ≥ 12 h en 48 h, y las horas despierto al terminar el turno no deben superar las horas dormidas en 48 h. El sueño de 48 h se estima con el último sueño repetido; las siestas no se preguntan (cuentan como 0, lo que deja el cálculo del lado seguro). El alcohol tampoco se pregunta: se controla con el procedimiento de la empresa. Una regla incumplida = ámbar; dos o más = rojo.

### Rostro (MediaPipe Face Landmarker, 478 puntos + blendshapes + matriz de pose)

- **EAR** (Soukupová y Čech): `(|p2−p6| + |p3−p5|) / (2·|p1−p4|)` en píxeles reales, promedio de ambos ojos.
- **Cierre ocular 0–1** = promedio de `(1 − EAR/EAR_abierto) / 0.65` y del blendshape `eyeBlink` normalizado entre el valor abierto personal y el cerrado (abierto + 0,4; mínimo 0,45).
- **PERCLOS P80**: fracción del **tiempo** (no de cuadros) con cierre ≥ 0,8; los cruces se interpolan entre cuadros.
- **Parpadeo**: sube al cruzar 0,5 y termina bajo 0,3 (histéresis); la duración se mide al 50 % de cierre. < 0,5 s parpadeo; 0,5–1 s cierre largo; ≥ 1 s cierre tipo microsueño. Un cierre largo o microsueño solo cuenta si al menos la mitad de ese tiempo los ojos estuvieron cerrados en 80 % o más (el criterio del PERCLOS); si no, son ojos entrecerrados, por ejemplo al mirar la pantalla, y no se cuentan.
- **Referencia móvil de ojo abierto**: al leer el cuestionario la mirada baja y los párpados también. La referencia de la calibración se recalcula con los últimos 10 s (percentil 85 del EAR y mediana de eyeBlink), con límites (el EAR de referencia no baja de 70 % del calibrado, eyeBlink no sube más de 0,25) para que una caída real de párpados por sueño no se normalice. Antes, con la mirada baja, el ojo ya parecía medio cerrado y los parpadeos no se contaban.
- **Bostezo**: `jawOpen` ≥ 0,5 sostenido 1–10 s (el habla no llega a 1 s). Los cierres de ojos durante el bostezo no se cuentan aparte.
- **Cabeceo**: desvío de pitch > 15° respecto a la mediana móvil de 10 s y retorno (< 6°) en 0,15–2,5 s. Un cambio de postura sostenido no cuenta.
- **Calidad**: se excluyen cuadros mirando a un costado (yaw > 30°). Con menos de 20 s útiles, menos del 50 % del tiempo con rostro o < 5 cuadros/s, el resultado facial es *no concluyente* y no penaliza. Avisa poca luz, rostro lejos y FPS bajos.
- Semáforo: rojo con PERCLOS ≥ 30 %, 2 o más cierres ≥ 1 s o un cabeceo con ojos cerrados; ámbar con PERCLOS ≥ 15 %, un cierre ≥ 1 s, 2 cierres largos, 2 bostezos, 2 cabeceos, o frente a la línea base personal: parpadeos 40 % más largos, PERCLOS +10 puntos o párpados 15 % más caídos.

### Mejoras frente a los repositorios de referencia

[driving-monitor-python](https://github.com/danielsousaoliveira/driving-monitor-python) usa umbrales fijos (EAR 0,28, MAR, 6° de cabeza) y [driver-fatigue-detection](https://github.com/javronich1/driver-fatigue-detection) una heurística de blendshapes por percentiles. Esta app:

1. Corre **en el navegador del celular**, sin Python ni servidor, y offline.
2. Se **calibra con cada persona** en la postura real de uso (mirar el celular cierra un poco los párpados) y además compara contra su **historial personal**.
3. **Fusiona** geometría (EAR) y el blendshape del modelo, en lugar de depender de uno solo.
4. Mide PERCLOS y duraciones con el **tiempo real entre cuadros**, así no depende de los FPS del equipo.
5. Distingue parpadeo, cierre largo y microsueño; bostezo frente a habla; cabeceo frente a cambio de postura.
6. **Controla la calidad** y declara "no concluyente" en vez de dar falsas alarmas.
7. Integra el rostro con sueño, KSS, PVT y modelos matemáticos en una sola decisión explicada.
8. **Privacidad:** el video nunca se graba ni sale del celular; solo se guardan números. La app además bloquea la telemetría de uso que MediaPipe envía a Google por defecto.

## Cuentas, roles y seguimiento (Supabase)

Cada persona entra con su correo y contraseña. La primera vez ve una bienvenida de 5 o 6 pantallas (para qué sirve, cómo funciona, la referencia personal, el semáforo, el seguimiento y, si corresponde, su rol); después puede volver a verla con *Cómo funciona*.

| Rol | Qué puede hacer |
|---|---|
| **Usuario** | Hacer sus evaluaciones y ver *Mi seguimiento*: historial, sueño promedio, reacción frente a su referencia, KSS y alertas de patrones. |
| **Supervisor** | Panel de su empresa: *Hoy* (quién se evaluó en el turno, quién falta, rojos y ámbar), *Equipo* (ficha y seguimiento de cada trabajador, reinicio de referencia), *Controles* (qué se hizo ante cada ámbar o rojo, con reevaluación y cierre), *Ajustes* (umbrales de la empresa) y *Celular* (historial local, CSV y Google Sheets). Puede anotar evaluaciones, pero no cambiar resultados. |
| **Admin** | Todo lo del supervisor, en todas las empresas, más *Administración*: edita cualquier dato de personas (rol, empresa, DNI, estado), empresas y evaluaciones, y ve la auditoría de cambios. |

**Alertas de seguimiento:** rojo en el turno, rojos sin control registrado, 3 evaluaciones seguidas en ámbar o rojo, 2 o más en 7 días, deuda de sueño (< 6 h en 24 h en promedio de las últimas 5), KSS promedio ≥ 6 y reacción más lenta que la referencia en las últimas 3.

**Seguridad en la base:** cada tabla tiene RLS. El usuario ve solo lo suyo; el supervisor, solo su empresa; el admin, todo. Los triggers impiden que alguien que no sea admin cambie su propio rol, su empresa o los resultados de una evaluación, y registran cada cambio en `auditoria`. La referencia personal también se guarda en la nube, así sirve aunque el trabajador cambie de celular.

**Puesta en marcha:**

1. Crea un proyecto en Supabase y aplica [supabase/migrations/20261014120000_inicial.sql](supabase/migrations/20261014120000_inicial.sql) (con el MCP de Supabase, `supabase db push` o pegándolo en *SQL Editor*).
2. Copia `.env.example` como `.env` con la URL y la clave pública (*Project Settings → API*) y compila.
3. Regístrate en la app: **la primera cuenta queda como admin**. Crea la empresa en *Administración → Empresas*; su código es el que escriben los trabajadores al registrarse. Asigna el rol de supervisor desde *Personas*.
4. Si los trabajadores no tienen correo propio para confirmar la cuenta, desactiva *Confirm email* en *Authentication → Providers → Email*.

La evaluación sigue funcionando sin internet: se guarda en el celular y se sube a Supabase al volver la conexión.

### Alternativa: Google Apps Script + Sheets

La app también puede funcionar sin Supabase, con [apps-script-backend/Code.gs](apps-script-backend/Code.gs) como servidor y una hoja de Google como base de datos. Hace lo mismo y con las mismas reglas por rol: cuentas, panel del supervisor, administración, auditoría y recuperación de contraseña por correo. Se elige al compilar:

```
VITE_BACKEND=appsscript
VITE_APPS_SCRIPT_URL=https://script.google.com/macros/s/XXXXXXXX/exec
```

Con Apps Script **se ingresa con DNI y contraseña** (el correo es opcional). Además hay un **modo invitado**: la persona se evalúa sin cuenta, solo con su DNI, sus apellidos y nombres y una foto, y el resultado queda solo en el celular. Los pasos de instalación y los límites están en [apps-script-backend/README.md](apps-script-backend/README.md). Conviene para una empresa de hasta unos cientos de trabajadores; para más, usa Supabase.

## Instalación y uso

```bash
npm install
npm run dev          # http://localhost:3000 (en la PC; la cámara funciona en localhost)
npm run dev:https    # https://IP-de-tu-PC:3443 para probar en el celular de la misma red
npm run build        # genera dist/ (PWA lista para publicar)
```

`npm run preparar` (se ejecuta solo con dev y build) copia el motor de visión de MediaPipe a `public/mediapipe/` y descarga el modelo facial (3,8 MB) a `public/models/`, para no depender de un CDN.

**Publicar:** sube `dist/` a cualquier hosting con HTTPS (Vercel, Netlify, GitHub Pages, Firebase Hosting). En el celular, ábrela en Chrome o Safari y usa *Agregar a pantalla de inicio*. La primera vez que se activa la cámara descarga ~15 MB; después funciona sin internet.

**Vercel:** el repositorio ya trae [vercel.json](vercel.json). Define la compilación, los permisos de cámara y la caché: la app se actualiza al instante y el motor facial se guarda en caché.
1. En Vercel, *Add New → Project* e importa el repositorio de GitHub. Detecta Vite solo; no cambies nada de *Build*.
2. En *Environment Variables*, según el servidor elegido:
   - Apps Script: `VITE_BACKEND=appsscript` y `VITE_APPS_SCRIPT_URL=<URL /exec>`.
   - Supabase: `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
3. *Deploy*. Si la descarga del modelo facial falla, la compilación se detiene en vez de publicar una app sin cámara.
4. Copia el dominio que te da Vercel (por ejemplo `https://fatiga.vercel.app`):
   - con Apps Script, va en `URL_APP` (vuelve a ejecutar `instalar`);
   - con Supabase, va en *Authentication → URL Configuration* (Site URL y Redirect URLs).

Las variables `VITE_*` se graban al compilar. Si las cambias, vuelve a desplegar (*Deployments → Redeploy*).

**Google Sheets:** en tu hoja, *Extensiones → Apps Script*, pega [apps-script/Code.gs](apps-script/Code.gs), *Implementar → Aplicación web* (Ejecutar como: Yo; Acceso: Cualquier usuario) y copia la URL `/exec` en *Modo supervisor → Ajustes*. Recomendado: en *Configuración del proyecto → Propiedades del script* crea `CLAVE` con un valor secreto y escribe el mismo en *Ajustes → Clave de Google Sheets*; sin ella, cualquiera que conozca la URL podría escribir en la hoja. Cada evaluación llega como una fila de 53 columnas en la hoja *Evaluaciones*, con el resultado coloreado y sin duplicados. Sin internet quedan en cola y se envían al volver la conexión.

**Modo diagnóstico:** agrega `?diagnostico` a la URL para ver en vivo EAR, eyeBlink, cierre, jawOpen, pitch, yaw, luz y conteos. Sirve para ajustar umbrales con celulares reales.

## Pruebas

```bash
npm test     # 116 pruebas: PVT-B, prueba base, PVT adaptativo (simulación de 600 pruebas), referencia personal, modelo de tres procesos, Dawson, semáforo, analizador facial, permisos e instalación del servidor Apps Script
npm run lint # verificación de tipos
```

De punta a punta con el servidor Apps Script local (registro, evaluación con cámara simulada, panel, administración, recuperación de contraseña e invitado). Con `--pc` corre como computadora (ventana ancha, sin pantalla táctil, PVT con la barra espaciadora):

```bash
# compilar con VITE_BACKEND=appsscript y VITE_APPS_SCRIPT_URL=http://127.0.0.1:4620/exec
npx vite build --outDir <carpeta>
node tools/gas-local/e2e.cjs <carpeta> --video=<rostro.y4m> [--pc] [--gpu]
# solo una evaluación con el robot respondiendo tarde (todo son lapsos), para cruzarlos con los ojos:
node tools/gas-local/e2e.cjs <carpeta> --video=<rostro.y4m> --gpu --lento [--ojos-cerrados]
```

`--gpu` usa la tarjeta gráfica (sin ella MediaPipe tarda ~95 ms por cuadro y la app apaga sola el análisis de ojos en la prueba). Con `--lento --ojos-cerrados` y un video de alguien que cierra los ojos 1,6 s cada 5 s, 5-6 de 8-9 lapsos salieron con ojos cerrados y el rostro en rojo; con una persona descansada, 0 de 9-10.

Además se probó de punta a punta en Chrome con emulación de celular y una cámara simulada (rostro real de muestra de MediaPipe con parpadeos de 150 ms y cierres de 0,7 a 1,4 s): duración media de parpadeo medida 153 ms, cierre largo y cierre ≥ 1 s detectados, PERCLOS 10 %, PVT, semáforo y envío a Sheets correctos, sin errores. Falta validarla con trabajadores reales en distintos celulares y condiciones de luz: se recomienda un piloto de 2 a 4 semanas para fijar la latencia táctil de los equipos y los umbrales.

## Estructura

| Archivo | Qué hace |
|---|---|
| [src/config.ts](src/config.ts) | Parámetros del PVT, umbrales por defecto, textos de KSS y del semáforo |
| [src/lib/pvt.ts](src/lib/pvt.ts) | Métricas del PVT-B y regla de parada adaptativa (PVT-BA) |
| [src/lib/referencia.ts](src/lib/referencia.ts) | Referencia personal: sesiones que califican, mediana, variación y lapso personal |
| [src/lib/tpm.ts](src/lib/tpm.ts) | Modelo de tres procesos (FIPS) |
| [src/lib/sueno.ts](src/lib/sueno.ts) | Historial de sueño y reglas de Dawson |
| [src/lib/face/features.ts](src/lib/face/features.ts) | EAR, pose y lectura de blendshapes por cuadro |
| [src/lib/face/analyzer.ts](src/lib/face/analyzer.ts) | Calibración, PERCLOS, parpadeos, bostezos, cabeceos, calidad |
| [src/lib/face/monitor.ts](src/lib/face/monitor.ts) | Cámara + MediaPipe en el navegador |
| [src/lib/decision.ts](src/lib/decision.ts) | Semáforo, línea base personal y recomendaciones |
| [src/components/PruebaPvt.tsx](src/components/PruebaPvt.tsx) | Motor de la prueba de reacción |
| [apps-script/Code.gs](apps-script/Code.gs) | Receptor para Google Sheets (copia de las evaluaciones) |
| [src/lib/nube.ts](src/lib/nube.ts) | Acceso al servidor: elige Supabase ([nube-supabase.ts](src/lib/nube-supabase.ts)) o Apps Script ([nube-gas.ts](src/lib/nube-gas.ts)) |
| [apps-script-backend/Code.gs](apps-script-backend/Code.gs) | Servidor completo en Apps Script + Sheets (alternativa a Supabase) |
| [tools/gas-local/](tools/gas-local/) | Ese servidor corriendo en la PC, para desarrollo y la prueba de punta a punta |

## Fuentes

- Basner M, Mollicone D, Dinges DF. [Validity and sensitivity of a brief psychomotor vigilance test (PVT-B) to total and partial sleep deprivation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3197786/). Acta Astronautica, 2011.
- Basner M. [An adaptive-duration version of the PVT-B (PVT-BA)](https://academic.oup.com/sleepadvances/article/3/1/zpac038/6764767). Sleep Advances, 2022.
- Basner M, Dinges DF. [An adaptive-duration version of the PVT accurately tracks changes in psychomotor vigilance induced by sleep restriction](https://pmc.ncbi.nlm.nih.gov/articles/PMC3250358/). Sleep, 2012.
- Antler CA et al. [The 3-minute PVT demonstrates inadequate convergent validity relative to the 10-minute PVT](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC8885985/), 2022.
- Arsintescu L. et al. [Validation of a touchscreen psychomotor vigilance task](https://ntrs.nasa.gov/api/citations/20170009855/downloads/20170009855.pdf). NASA, 2017 (latencia táctil).
- Wilson MD, Strickland L, Ballard T. [FIPS: Fatigue Impairment Prediction Suite](https://github.com/humanfactors/FIPS) (implementación del modelo de tres procesos).
- Dawson D, McCulloch K. *Managing fatigue: It's about sleep*. Sleep Medicine Reviews, 2005 (modelo previo de sueño-vigilia).
- Åkerstedt T, Gillberg M. *Subjective and objective sleepiness in the active individual*, 1990 (KSS).
- Dinges DF, Grace R. [PERCLOS: A valid psychophysiological measure of alertness](https://rosap.ntl.bts.gov/view/dot/14304). FHWA, 1998.
- Soukupová T, Čech J. *Real-time eye blink detection using facial landmarks*, 2016 (EAR).
- [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker).
