# Test de Fatiga: funcionamiento y fundamento científico

**Evaluación de la fatiga antes del turno, en el celular, en 3 a 5 minutos**

Versión de la app: 1.2 · Documento: diciembre de 2026

---

## 1. Resumen ejecutivo

La fatiga es un riesgo crítico en minería, construcción y transporte. Una persona que lleva entre 17 y 19 horas despierta rinde, en varias pruebas de desempeño, igual o peor que con 0,5 g/L de alcohol en la sangre ([Williamson y Feyer, 2000](#ref-19); [Dawson y Reid, 1997](#ref-18)). A diferencia del alcohol, la fatiga no se detecta con un aparato en la garita.

**Test de Fatiga** es una aplicación para celular que evalúa a cada trabajador **antes de iniciar el turno**. Al final entrega un semáforo:

| Resultado | Significado | Qué se hace |
|---|---|---|
| 🟢 **APTO** | Sin señales de fatiga | Inicia el turno con sus pausas habituales |
| 🟡 **APTO CON CONTROLES** | Hay una señal de alerta | Informa al supervisor y se acuerdan controles: pausas, trabajo acompañado, reevaluación a mitad de turno |
| 🔴 **NO APTO PARA TAREA CRÍTICA** | Fatiga probable | No conduce ni opera equipos. El supervisor decide el control: descanso, reasignación o retiro |

**En qué se diferencia de un cuestionario o de una sola prueba:**

1. **Combina seis fuentes de información**, cada una respaldada por literatura científica:
   - historial de sueño;
   - somnolencia declarada;
   - prueba de tiempo de reacción;
   - signos de somnolencia en el rostro;
   - un modelo matemático de alerta durante el turno;
   - declaraciones de condición.
2. **Compara a cada trabajador consigo mismo.** Aprende su tiempo de reacción normal en condiciones de descanso, porque las personas difieren mucho en su velocidad y en cuánto les afecta dormir poco ([Van Dongen y cols., 2004](#ref-17)).
3. **Explica cada resultado.** El trabajador y el supervisor ven el motivo de cada color y qué hacer.
4. **Funciona sin internet.** El video de la cámara nunca se graba ni sale del celular.

> **Qué es y qué no es.** Es una **herramienta de tamizaje** para la gestión del riesgo de fatiga, dentro del IPERC y del programa de seguridad de la empresa. **No es un diagnóstico médico** ni reemplaza el control de alcohol o drogas, ni el criterio del supervisor y del médico ocupacional. Cada componente usa métodos publicados y validados, pero ningún método tiene un punto de corte universal para declarar aptitud por fatiga. Por eso los umbrales son configurables, y se recomienda un piloto en campo (sección 11).

---

## 2. El problema: por qué medir la fatiga

- **La fatiga deteriora el desempeño de forma comparable al alcohol.** Tras 17 a 19 horas sin dormir, la mayoría de las pruebas de desempeño cognitivo y motor caen al nivel de 0,5 g/L de alcohol. Con más horas despierto llegan al nivel de 1 g/L ([Williamson y Feyer, 2000](#ref-19)). Antes, Dawson y Reid (1997) ya habían mostrado en *Nature* que la fatiga moderada deteriora el desempeño más que el límite legal de alcohol ([ref. 18](#ref-18)).
- **La fatiga se asocia con accidentes y lesiones.** Una revisión amplia del vínculo entre fatiga y seguridad lo documenta en el transporte y en el trabajo por turnos ([Williamson y cols., 2011](#ref-20)).
- **En minería, el riesgo se concentra en el turno noche y en los equipos pesados.** Un estudio del Sustainable Minerals Institute de la Universidad de Queensland, encargado por el regulador minero de Queensland (Australia), concluyó que los conductores de camiones en minas a tajo abierto que trabajan de noche tienen el mayor riesgo de un incidente por fatiga ([RSHQ, ref. 21](#ref-21)). Queensland exige además una evaluación del riesgo de fatiga en sus minas y publica una guía específica, la QGN 16 ([ref. 22](#ref-22)).
- **Ni la persona ni el supervisor detectan bien la fatiga a simple vista.** Quien está fatigado tiende a subestimar su deterioro. Por eso conviene combinar lo que la persona declara con mediciones objetivas: tiempo de reacción y signos en el rostro.

---

## 3. Cómo funciona

### 3.1 La evaluación (3 a 5 minutos)

| Paso | Qué hace el trabajador | Qué mide la app |
|---|---|---|
| 1. **Datos y turno** | Confirma sus datos, la hora del turno y si conducirá u operará equipos | Contexto para los modelos de sueño y alerta |
| 2. **Cámara** (obligatoria) | Mira la pantalla 6 segundos | Calibra la apertura normal de sus ojos y la posición de su cabeza |
| 3. **Cuestionario** (5 preguntas) | Responde a qué hora durmió y despertó, la calidad del sueño, su somnolencia (escala de 1 a 9), si tomó medicamentos que dan sueño y si se siente en condiciones | Mientras responde, la cámara mide parpadeos, cierres de ojos, bostezos y cabeceos (al menos 25 segundos de rostro visible) |
| 4. **Prueba de reacción** | Toca la pantalla apenas aparece un contador, durante 30 segundos a 3 minutos | Tiempo de reacción, lapsos de atención y respuestas anticipadas |
| 5. **Resultado** | Ve su semáforo, los motivos y qué hacer, y puede enviarlo al supervisor | Combina las seis dimensiones |

### 3.2 Para el supervisor

- **Hoy:** quién se evaluó en el turno, quién falta, y los rojos y ámbar.
- **Equipo:** ficha de cada trabajador con su historial, su referencia personal y su tendencia.
- **Controles:** registro de lo que se hizo ante cada ámbar o rojo, con reevaluación y cierre. Esto queda como evidencia para auditorías.
- **Alertas de seguimiento** automáticas:
  - rojo en el turno;
  - rojos sin control registrado;
  - 3 evaluaciones seguidas en ámbar o rojo;
  - 2 o más en 7 días;
  - deuda de sueño (menos de 6 h en 24 h en promedio de las últimas 5 evaluaciones);
  - somnolencia alta sostenida;
  - reacción más lenta que su referencia en las últimas 3 evaluaciones.
- **Roles:** el trabajador ve solo lo suyo y el supervisor solo su empresa. El administrador lo ve todo, y cada cambio queda en una auditoría. Un supervisor puede anotar observaciones, pero **no puede cambiar resultados**.
- **Exportación** a Excel/CSV y a Google Sheets.

### 3.3 Modalidades de uso

- **Con cuenta:** cada trabajador ingresa con su DNI y su contraseña. Su historial y su referencia personal se guardan en la nube de la empresa.
- **Modo invitado:** para visitas o personal eventual. Se evalúa sin cuenta, solo con su DNI, sus apellidos y nombres y una foto. El resultado queda solo en ese celular.
- **Sin internet:** la evaluación completa funciona sin conexión. Los resultados se suben solos cuando vuelve la señal.

---

## 4. Las seis dimensiones y su sustento científico

| Dimensión | Método | Nivel máximo que puede dar |
|---|---|---|
| Sueño previo | Modelo previo de sueño y vigilia (Dawson y McCulloch) | Rojo |
| Somnolencia declarada | Escala de Somnolencia de Karolinska (KSS) | Rojo |
| Tiempo de reacción | PVT-B de duración adaptativa, comparado con la referencia personal | Rojo |
| Signos en el rostro | PERCLOS, parpadeos, cierres largos, bostezos y cabeceos (visión por computadora) | Rojo |
| Somnolencia prevista en el turno | Modelo de tres procesos de la alerta (Åkerstedt y Folkard) | Ámbar |
| Declaraciones | Medicamentos que dan sueño y "¿te sientes en condiciones?" | Rojo |

### 4.1 Sueño previo: modelo de Dawson y McCulloch

**Fundamento.** Dawson y McCulloch (2005) propusieron un método práctico, basado en las horas dormidas, para decidir si una persona está en condiciones de trabajar ([ref. 8](#ref-8)). Se usa en sistemas de gestión del riesgo de fatiga de la aviación, la minería y la salud. Al terminar el turno, la persona debería cumplir tres reglas:

1. haber dormido **al menos 5 horas en las últimas 24 horas**;
2. haber dormido **al menos 12 horas en las últimas 48 horas**;
3. **no llevar despierta más horas que las que durmió en las últimas 48 horas**.

**Cómo lo aplica la app:**
- Calcula el sueño a partir de la hora en que la persona se durmió y despertó, contando hacia atrás desde el inicio del turno.
- Una regla incumplida da ámbar; dos o más dan rojo.
- La tercera regla describe el estado de la persona **al final del turno**. Si es la única incumplida, queda en ámbar y no se suma con otros ámbar para dar rojo. Así no se califica como no apto a alguien que hoy durmió bien, pero se le indican controles, por ejemplo una siesta en el descanso.

**Supuestos (lado seguro):**
- El sueño de la noche anterior no se pregunta, para acortar el cuestionario. Se supone igual al último sueño: quien durmió poco anoche probablemente arrastra la misma rutina.
- Las siestas no se preguntan y cuentan como 0. Eso nunca favorece al trabajador.

### 4.2 Somnolencia declarada: Escala de Karolinska (KSS)

**Fundamento.** La KSS es una escala de 9 puntos, de "extremadamente alerta" a "muy somnoliento, luchando contra el sueño" ([Åkerstedt y Gillberg, 1990](#ref-9)). Es la escala de somnolencia más usada en investigación. Una revisión de 2014 concluyó que es un indicador de somnolencia **tan sensible y válido como las medidas objetivas**, especialmente apropiado para el trabajo de campo ([Åkerstedt y cols., 2014](#ref-10)). Esa misma revisión asocia los valores sobre 6 con deterioro de la conducción y con intrusiones de sueño en el electroencefalograma.

**Cómo lo aplica la app:**
- KSS de 7 ("somnoliento, sin esfuerzo para mantenerse despierto"): ámbar.
- KSS de 8 o más ("con esfuerzo para mantenerse despierto"): rojo.

### 4.3 Tiempo de reacción: PVT-B adaptativo

**Fundamento.** El *Psychomotor Vigilance Test* (PVT) es la prueba de referencia para medir la pérdida de vigilancia por falta de sueño. No tiene un efecto de aprendizaje relevante y es sensible tanto a la privación total como a la parcial de sueño.

| Variante | Qué aporta | Fuente |
|---|---|---|
| **PVT-B** (3 min) | Versión breve validada frente al PVT de 10 minutos con 74 personas: 31 en privación total de sueño y 43 en restricción parcial. Dura 70 % menos y pierde en promedio un 23 % del tamaño del efecto, lo que los autores consideraron un costo aceptable. Define el **lapso** (respuesta de 355 ms o más) y un intervalo de 1 a 4 s entre estímulos | [Basner, Mollicone y Dinges, 2011](#ref-1) |
| **PVT-BA** (adaptativo) | La prueba **termina sola cuando el resultado ya es claro**. En el estudio original duró en promedio 1 min 43 s, con **92 % de sensibilidad y 96 % de especificidad** frente a la prueba completa (concordancia kappa de 0,85 a 0,92) | [Basner, 2022](#ref-2); [Basner y Dinges, 2012](#ref-3) |
| **PVT en pantalla táctil** | La pantalla y el dedo agregan un retraso. NASA midió unos 77 ms en equipos táctiles. Las versiones para celular y tableta mantienen la sensibilidad a la falta de sueño | [Arsintescu y cols., 2017](#ref-5); [Grant y cols., 2017](#ref-6); [Kay y cols., 2013](#ref-7) |

**Cómo lo aplica la app:**

- **Medición precisa.** El inicio del estímulo se marca al dibujarlo en pantalla y la respuesta con la marca de tiempo del toque, en la misma base de tiempo y con precisión de fracciones de milisegundo. Se descuenta la latencia de la pantalla táctil (70 ms por defecto, ajustable por modelo de celular).
- **Verificación.** En pruebas automáticas, un robot respondió siempre entre 240 y 280 ms. La app registró **cero lapsos falsos**, con la cámara encendida.
- **Duración adaptativa (PVT-BA).** Después de cada respuesta, el teorema de Bayes actualiza la probabilidad de que el desempeño sea alto, medio o bajo. La prueba termina cuando una de las tres supera 99,6 %. En una simulación interna de 600 pruebas, la versión adaptativa coincidió con la de 3 minutos en el 96,2 % de los casos y **nunca confundió "alto" con "bajo"**. Una persona descansada termina en promedio en unos 75 segundos.
- **Desempeño general** (fallas = lapsos + respuestas anticipadas, en 3 min):
  - 6 o menos: alto (verde);
  - de 7 a 16: medio (ámbar);
  - más de 16: bajo (rojo).
- **Referencia personal (línea base).** Hay personas naturalmente rápidas y otras naturalmente lentas, y la vulnerabilidad a la falta de sueño es un rasgo estable de cada persona ([Van Dongen y cols., 2004](#ref-17)). Por eso, después de **3 evaluaciones en buenas condiciones**, la app compara a cada trabajador **consigo mismo**:
  - Buenas condiciones significa: KSS de 5 o menos, cumple las reglas de sueño, sin medicamentos que den sueño y se siente en condiciones.
  - **Ámbar** si su velocidad cae un 10 % o más frente a su normal, y **rojo** si cae un 20 % o más. Si la persona es naturalmente variable, los cortes se amplían hasta 2 o 3 veces su variación habitual, con tope.
  - Las sesiones en mal estado no entran en la referencia, para que un mal día no la arrastre.
- **Prueba base para usuarios nuevos e invitados.** Quien todavía no tiene referencia hace antes 15 toques (unos 40 segundos). Los 3 primeros son de calentamiento. Con el resto se calcula su velocidad ese día con ese celular, y su umbral de lapso pasa a ser 1,45 veces su mediana, entre 355 y 500 ms.
  - Así, quien es poco hábil con el celular o naturalmente lento no acumula lapsos por su ritmo normal.
  - **Protección:** si en la prueba real se vuelve un 20 % o más lento que en su base, queda en ámbar. El enlentecimiento durante la prueba es un signo de fatiga.
- **Integridad de la prueba:**
  - si el trabajador sale de la app (por una llamada o una notificación), la prueba se invalida y hay que repetirla;
  - los toques anticipados se cuentan como error;
  - la pantalla se mantiene encendida;
  - omitir la prueba nunca da verde: queda en ámbar para que el supervisor confirme.

### 4.4 Signos en el rostro: PERCLOS y comportamiento ocular

**Fundamento.** **PERCLOS** es el porcentaje del tiempo con los ojos cerrados en 80 % o más. En los estudios de la administración federal de carreteras de EE. UU., fue la medida ocular más confiable de la pérdida de alerta, por su relación con los lapsos del PVT ([Dinges y Grace, 1998](#ref-14)). Los parpadeos largos, los cierres de 1 segundo o más (tipo microsueño), los bostezos y los cabeceos son signos conductuales clásicos de somnolencia. Un cierre solo se cuenta si los ojos estuvieron cerrados en 80 % o más durante al menos la mitad de él; así, entrecerrar los ojos al mirar la pantalla no se confunde con un microsueño.

**Cómo lo aplica la app:**
- **Detección facial** con MediaPipe Face Landmarker, un modelo de Google que ubica 478 puntos del rostro y reconoce expresiones ([ref. 16](#ref-16)). Corre **dentro del celular**.
- **Cierre de los ojos:** combina dos medidas para mayor robustez. Una es la geometría del ojo (*Eye Aspect Ratio*, [Soukupová y Čech, 2016](#ref-15)); la otra es la expresión de parpadeo que reconoce el modelo.
- **Calibración personal:** antes de medir, registra 6 segundos de los ojos abiertos de esa persona en su postura real, mirando el celular.
- **Mediciones:** PERCLOS medido sobre el tiempo real (no sobre el número de imágenes); duración de cada parpadeo; cierres de 0,5 a 1 s y de 1 s o más; bostezos (boca abierta de 1 a 10 s, lo que excluye el habla); cabeceos (caída de la cabeza de más de 15° con retorno rápido, lo que excluye un cambio de postura).
- **Semáforo:**
  - **Rojo:** PERCLOS de 30 % o más, 2 o más cierres de 1 s, o un cabeceo con los ojos cerrados.
  - **Ámbar:** PERCLOS de 15 % o más, un cierre de 1 s, 2 parpadeos largos, 2 bostezos o 2 cabeceos.
  - **Ámbar frente a su referencia personal:** parpadeos 40 % más largos, PERCLOS 10 puntos más alto o párpados 15 % más caídos que lo habitual.
- **Control de calidad:** si hubo poca luz, el rostro estuvo lejos o de costado, o la cámara tuvo menos de 5 imágenes por segundo, el resultado facial es **"no concluyente" y no penaliza**. La app también avisa si no detecta ningún parpadeo, lo que puede indicar que se usó una foto.

### 4.5 Somnolencia prevista en el turno: modelo de tres procesos

**Fundamento.** El modelo de tres procesos de la alerta ([Åkerstedt y Folkard, 1997](#ref-11)) predice la somnolencia (en escala KSS) a partir de tres componentes:
- la **presión de sueño**, que aumenta con las horas despierto y se recupera al dormir;
- el **ritmo circadiano**, cuyo punto más bajo de alerta está en la madrugada;
- la **inercia del sueño**, el aturdimiento al despertar.

Fue validado en tripulaciones de aerolíneas con datos reales de turnos, sueño y KSS ([Ingre y cols., 2014](#ref-12)). La app usa los parámetros de la implementación de código abierto FIPS ([ref. 13](#ref-13)).

**Cómo lo aplica la app:**
- Proyecta la somnolencia hora a hora hasta el final del turno y muestra la curva.
- Da ámbar si la somnolencia prevista llega a KSS 7.
- Indica **la hora de menor alerta** para programar una pausa.
- Como es un promedio de la población, **solo puede dar ámbar** y no se suma con otros ámbar para dar rojo.

### 4.6 Declaraciones

- Medicamento que puede dar sueño (antialérgicos, antigripales, relajantes, pastillas para dormir): **ámbar**, con la recomendación de consultar al médico ocupacional.
- No se siente en condiciones de trabajar con seguridad: **rojo**.
- El **alcohol** no se pregunta en la app: se controla con el procedimiento de la empresa (alcoholímetro), que es más confiable que una declaración.

---

## 5. Cómo se decide el semáforo

1. **ROJO** si cualquiera de las dimensiones está en rojo.
2. **ROJO** también si **dos o más** de las mediciones del estado actual (sueño, somnolencia declarada, tiempo de reacción y rostro) están en ámbar. Dos señales independientes de alerta, al mismo tiempo, indican fatiga probable.
3. **ÁMBAR** si cualquiera está en ámbar.
4. **VERDE** en otro caso.

**Excepciones que evitan falsas alarmas:**
- Las **previsiones para el final del turno** no se suman para dar rojo: el modelo de tres procesos y el sueño que solo incumple la regla de horas despierto al final del turno. Tampoco se suma el ámbar del tiempo de reacción mientras no hay referencia personal (invitados y primeras pruebas): se juzga con cortes generales, y un desempeño medio puede deberse a la forma de usar el celular. Un desempeño bajo sigue siendo rojo.
- Una dimensión **no evaluada**, como el rostro con calidad insuficiente, **no penaliza**.
- **Omitir la prueba de reacción da ámbar**, para que nadie obtenga verde sin una medición objetiva.

**Por qué combinar varias dimensiones.** Ninguna medida aislada es perfecta:
- el cuestionario se puede responder mal a propósito;
- la cámara depende de la luz;
- el tiempo de reacción depende del esfuerzo.

Combinar fuentes independientes, unas declaradas y otras medidas, reduce tanto las falsas alarmas como los casos no detectados. Es el principio de "defensa en profundidad" que recomiendan las guías de gestión del riesgo de fatiga ([QGN 16, ref. 22](#ref-22)).

Cada resultado muestra **el motivo de cada color y las acciones recomendadas**, así que el supervisor sabe qué control aplicar.

---

## 6. Calidad de la medición y verificación del software

- **87 pruebas automáticas** verifican los cálculos:
  - PVT-B y su versión adaptativa (con una simulación de 600 pruebas);
  - prueba base y referencia personal;
  - reglas de Dawson;
  - modelo de tres procesos;
  - semáforo;
  - análisis facial;
  - permisos por rol.
- **Prueba completa automatizada en el navegador, con cámara simulada:** registro, evaluación, panel del supervisor, administración, recuperación de contraseña y modo invitado. Pasó sus 21 pasos sin errores.
- **Validación del análisis facial con video simulado:** se usaron parpadeos de 150 ms y cierres de 0,7 a 1,4 s. Duración media de parpadeo medida: 153 ms; se detectaron los cierres largos y los de 1 segundo.
- **Modo diagnóstico** para el equipo técnico: muestra en vivo las mediciones del rostro, para ajustar umbrales con los celulares reales de la operación.

---

## 7. Privacidad y protección de datos

- **El video de la cámara nunca se graba ni sale del celular.** Se procesa en el momento y solo se guardan números, como el PERCLOS o el número de parpadeos.
- **No se comparten datos con terceros.** La app bloquea las estadísticas de uso que el motor de visión envía a Google por defecto, y los modelos se descargan del propio servidor de la app, no de servicios externos.
- **Los datos quedan en la infraestructura del cliente:** su proyecto de base de datos (Supabase) o su propia hoja de cálculo en su Google Drive (Apps Script).
- **Acceso por roles con auditoría.** Cada persona ve solo lo que le corresponde según su rol, y cada cambio queda registrado con quién lo hizo, cuándo, y los valores antes y después.
- **Modo invitado:** la foto se reduce a unos 8 KB y queda solo en el celular donde se tomó. Se conservan las últimas 100.
- El cliente debe incluir el tratamiento de estos datos en su política de protección de datos personales (Ley N.º 29733) e informar al trabajador para qué se usan.

---

## 8. Encaje con la gestión de seguridad y salud en el trabajo

- **Perú:**
  - El Reglamento de Seguridad y Salud Ocupacional en Minería (D.S. N.º 024-2016-EM y sus modificatorias) exige identificar peligros, evaluar riesgos y aplicar controles (**IPERC**, capítulo IX, artículos 95 a 97) y considera los factores psicosociales (artículos 115 y 116) ([ref. 23](#ref-23)).
  - La fatiga es un peligro que debe estar en el IPERC de las tareas críticas: conducción, operación de equipos pesados y trabajos en altura. La app es un **control administrativo verificable**: se evalúa a cada persona antes de cada turno y queda evidencia de las acciones tomadas.
  - La Ley N.º 29783 de Seguridad y Salud en el Trabajo establece el principio de prevención y la obligación del empleador de identificar y controlar los riesgos.
  - *Se recomienda que el área legal del cliente confirme los artículos aplicables a su operación.*
- **ISO 45001:** apoya los requisitos de identificación de peligros, controles operacionales, seguimiento y medición, y evidencia documentada.
- **Referentes internacionales:** la guía QGN 16 de Queensland (Australia) para minas pide evaluar el riesgo de fatiga y combinar controles: horarios, transporte, detección y respuesta ([ref. 22](#ref-22)).

---

## 9. Limitaciones y uso responsable

Conocer los límites de la herramienta es parte de su sustento. Para presentarla con honestidad al cliente:

1. **Es tamizaje, no diagnóstico.** Un resultado rojo indica fatiga probable y activa un control. No diagnostica trastornos del sueño ni enfermedades: los casos repetidos deben derivarse al médico ocupacional.
2. **No existe un punto de corte universal** para declarar aptitud por fatiga. Los umbrales de la app vienen de la literatura citada y se pueden **ajustar por empresa** con el médico ocupacional.
3. **Cada componente está validado por separado. La combinación es un diseño propio** que todavía no tiene un estudio de validación publicado. Por eso se recomienda un piloto (sección 11).
4. **La versión de 3 minutos del PVT es menos sensible que la de 10 minutos.** Un estudio de 2022 encontró una concordancia limitada entre ambas ([Antler y cols., 2022](#ref-4)). La app lo compensa con la duración adaptativa, la referencia personal y la combinación con otras dimensiones.
5. **El modelo de tres procesos describe a la persona promedio.** Por eso solo da ámbar. En la validación con aerolíneas, el componente de inercia del sueño no mejoró las predicciones ([Ingre y cols., 2014](#ref-12)).
6. **Lo declarado puede falsearse**: las horas de sueño y la KSS. Las mediciones objetivas (tiempo de reacción y rostro) y el seguimiento de patrones ayudan a detectar inconsistencias, pero no las eliminan.
7. **La cámara depende de la luz y del celular.** Con mala calidad de imagen, el resultado facial es "no concluyente" y no penaliza, pero esa evaluación pierde una dimensión.
8. **La latencia de la pantalla varía entre modelos de celular.** Conviene medirla en los equipos de la operación durante el piloto.
9. Se evalúa **antes del turno**. La fatiga que aparece durante el turno se maneja con la hora de menor alerta prevista, las pausas y la reevaluación a mitad de turno cuando el resultado es ámbar.

---

## 10. Preguntas frecuentes

**¿Cuánto demora?** Entre 3 y 5 minutos. La prueba de reacción termina sola cuando el resultado ya es claro.

**¿Qué pasa con un trabajador mayor o poco hábil con el celular?** No se le castiga por su velocidad normal. La prueba base ajusta el umbral de lapso a su ritmo y, después de 3 evaluaciones en buenas condiciones, se le compara con su propia referencia.

**¿Se puede engañar?**
- Responder rápido a propósito no se puede sostener: un toque antes del estímulo cuenta como error.
- Salir de la app invalida la prueba.
- Sin parpadeos, la app avisa que puede ser una foto.
- Las declaraciones sí pueden falsearse; por eso se combinan con mediciones objetivas y con el seguimiento de patrones.

**¿Reemplaza al alcoholímetro?** No. Son controles complementarios.

**¿Necesita internet?** No para evaluar. Los resultados se sincronizan al volver la conexión.

**¿Se graba al trabajador?** No. El video no se graba ni sale del celular.

**¿Qué celular se necesita?** Un celular Android o iPhone de los últimos años con cámara frontal y navegador actualizado. Se instala desde el navegador, sin tienda de aplicaciones.

---

## 11. Propuesta de validación en campo (piloto)

Se recomienda un piloto de **2 a 4 semanas** con un grupo de trabajadores de tareas críticas, idealmente de los turnos día y noche, antes del despliegue general:

| Semana | Actividad | Resultado esperado |
|---|---|---|
| 1 | Medir la latencia táctil de los modelos de celular de la operación. Evaluar a todos en cada turno | Latencia ajustada por equipo. Referencias personales formadas |
| 2–3 | Uso normal. El supervisor registra los controles y sus observaciones de campo | Distribución de verdes, ámbar y rojos por turno. Concordancia con lo que observa el supervisor |
| 4 | Revisión con el médico ocupacional y SSOMA | Umbrales ajustados a la operación. Procedimiento de respuesta al ámbar y al rojo aprobado |

**Indicadores del piloto:**
- porcentaje de cobertura (evaluados sobre programados);
- duración media de la evaluación;
- porcentaje de cada color por turno;
- porcentaje de rojos con control registrado y cerrado;
- porcentaje de evaluaciones con rostro "no concluyente";
- percepción de los trabajadores y supervisores.

---

## 12. Referencias

<a id="ref-1"></a>1. Basner M, Mollicone D, Dinges DF. [Validity and sensitivity of a brief psychomotor vigilance test (PVT-B) to total and partial sleep deprivation](https://pmc.ncbi.nlm.nih.gov/articles/PMC3197786/). *Acta Astronautica*. 2011;69(11-12):949-959.

<a id="ref-2"></a>2. Basner M. [Versión de duración adaptativa del PVT-B (PVT-BA)](https://academic.oup.com/sleepadvances/article/3/1/zpac038/6764767). *Sleep Advances*. 2022;3(1):zpac038.

<a id="ref-3"></a>3. Basner M, Dinges DF. [An adaptive-duration version of the PVT accurately tracks changes in psychomotor vigilance induced by sleep restriction](https://pmc.ncbi.nlm.nih.gov/articles/PMC3250358/). *Sleep*. 2012;35(2):193-202.

<a id="ref-4"></a>4. Antler CA, y cols. [The 3-minute PVT demonstrates inadequate convergent validity relative to the 10-minute PVT](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC8885985/). 2022.

<a id="ref-5"></a>5. Arsintescu L, y cols. [Validation of a touchscreen psychomotor vigilance task](https://ntrs.nasa.gov/api/citations/20170009855/downloads/20170009855.pdf). NASA Ames Research Center, 2017.

<a id="ref-6"></a>6. Grant DA, Honn KA, Layton ME, Riedy SM, Van Dongen HPA. [3-minute smartphone-based and tablet-based psychomotor vigilance tests for the assessment of reduced alertness due to sleep deprivation](https://dx.doi.org/10.3758/s13428-016-0763-8). *Behavior Research Methods*. 2017.

<a id="ref-7"></a>7. Kay M, y cols. [PVT-Touch: adapting a reaction time test for touchscreen devices](https://eudl.eu/pdf/10.4108/icst.pervasivehealth.2013.252078). *PervasiveHealth*, 2013.

<a id="ref-8"></a>8. Dawson D, McCulloch K. Managing fatigue: it's about sleep. *Sleep Medicine Reviews*. 2005;9(5):365-380.

<a id="ref-9"></a>9. Åkerstedt T, Gillberg M. Subjective and objective sleepiness in the active individual. *International Journal of Neuroscience*. 1990;52(1-2):29-37.

<a id="ref-10"></a>10. Åkerstedt T, Anund A, Axelsson J, Kecklund G. [Subjective sleepiness is a sensitive indicator of insufficient sleep and impaired waking function](https://read.qxmd.com/read/24750198/subjective-sleepiness-is-a-sensitive-indicator-of-insufficient-sleep-and-impaired-waking-function). *Journal of Sleep Research*. 2014;23(3):242-254.

<a id="ref-11"></a>11. Åkerstedt T, Folkard S. The three-process model of alertness and its extension to performance, sleep latency, and sleep length. *Chronobiology International*. 1997;14(2):115-123.

<a id="ref-12"></a>12. Ingre M, Van Leeuwen W, Klemets T, y cols. [Validating and extending the three process model of alertness in airline operations](https://pmc.ncbi.nlm.nih.gov/articles/PMC4203690/). *PLoS ONE*. 2014;9(10):e108679.

<a id="ref-13"></a>13. Wilson MD, Strickland L, Ballard T. [FIPS: Fatigue Impairment Prediction Suite](https://github.com/humanfactors/FIPS) (implementación de código abierto del modelo de tres procesos).

<a id="ref-14"></a>14. Dinges DF, Grace R. [PERCLOS: A valid psychophysiological measure of alertness as assessed by psychomotor vigilance](https://rosap.ntl.bts.gov/view/dot/14304). Federal Highway Administration (EE. UU.), FHWA-MCRT-98-006, 1998.

<a id="ref-15"></a>15. Soukupová T, Čech J. Real-time eye blink detection using facial landmarks. *21st Computer Vision Winter Workshop*, 2016.

<a id="ref-16"></a>16. Google. [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker).

<a id="ref-17"></a>17. Van Dongen HPA, Baynard MD, Maislin G, Dinges DF. [Systematic interindividual differences in neurobehavioral impairment from sleep loss: evidence of trait-like differential vulnerability](https://www.med.upenn.edu/uep/assets/user-content/documents/Van_Dongen_Sleep_27_3_2004.pdf). *Sleep*. 2004;27(3):423-433.

<a id="ref-18"></a>18. Dawson D, Reid K. [Fatigue, alcohol and performance impairment](https://www.nature.com/articles/40775). *Nature*. 1997;388:235.

<a id="ref-19"></a>19. Williamson AM, Feyer AM. [Moderate sleep deprivation produces impairments in cognitive and motor performance equivalent to legally prescribed levels of alcohol intoxication](https://pmc.ncbi.nlm.nih.gov/articles/PMC1739867/). *Occupational and Environmental Medicine*. 2000;57(10):649-655.

<a id="ref-20"></a>20. Williamson A, Lombardi DA, Folkard S, Stutts J, Courtney TK, Connor JL. The link between fatigue and safety. *Accident Analysis & Prevention*. 2011;43(2):498-515.

<a id="ref-21"></a>21. Resources Safety and Health Queensland / Sustainable Minerals Institute (Universidad de Queensland). [Fatigue management in the Queensland mining industry and its relationship with mental health](https://publications.qld.gov.au/dataset/fatigue-management-in-the-queensland-mining-industry-and-its-relationship-with-mental-health).

<a id="ref-22"></a>22. Resources Safety and Health Queensland. [Risk management of fatigue (QGN 16, guía de gestión del riesgo de fatiga en minas)](https://rshq.qld.gov.au/safety-notices/mines/risk-management-of-fatigue).

<a id="ref-23"></a>23. [Decreto Supremo N.º 024-2016-EM, Reglamento de Seguridad y Salud Ocupacional en Minería](https://busquedas.elperuano.pe/normaslegales/aprueban-reglamento-de-seguridad-y-salud-ocupacional-en-mine-decreto-supremo-n-024-2016-em-1409579-1/). *El Peruano*, 28 de julio de 2016, y modificatorias.

---

## Anexo A. Parámetros por defecto (configurables por empresa)

| Parámetro | Valor | Fuente o criterio |
|---|---|---|
| Sueño mínimo en 24 h / 48 h | 5 h / 12 h | Dawson y McCulloch, 2005 |
| KSS ámbar / rojo | 7 / 8 | Åkerstedt y cols., 2014 |
| Lapso del PVT-B | 355 ms o más | Basner y cols., 2011 |
| Fallas del PVT-B (3 min): verde / ámbar / rojo | 6 o menos / 7 a 16 / más de 16 | Basner, 2022 |
| Umbral de decisión de la versión adaptativa | 99,619 % | Basner, 2022 |
| Latencia táctil descontada | 70 ms | NASA midió unos 77 ms (Arsintescu y cols., 2017) |
| Caída de velocidad frente a la referencia: ámbar / rojo | 10 % / 20 % (se amplía según la variación de la persona, con tope de 20 % / 30 %) | Criterio de la app, basado en la variación normal entre sesiones |
| Evaluaciones para formar la referencia | 3 en buenas condiciones (se usa la mediana de las últimas 10) | Criterio de la app |
| Prueba base | 15 toques (3 de calentamiento). Umbral = 1,45 × mediana, entre 355 y 500 ms | 355 ms ≈ 1,45 × la mediana de una persona descansada típica |
| PERCLOS ámbar / rojo | 15 % / 30 % | Dinges y Grace, 1998 (criterio de la app para los cortes) |
| Cierres de 1 s o más | 1 → ámbar; 2 → rojo | Criterio de la app |
| Bostezos / cabeceos / parpadeos largos | 2 → ámbar | Criterio de la app |
| Somnolencia prevista al final del turno | KSS 7 → ámbar | Åkerstedt y Folkard, 1997; Ingre y cols., 2014 |
| Rostro mínimo para un resultado válido | 20 s útiles, 50 % del tiempo con rostro, 5 imágenes por segundo | Control de calidad de la app |

## Anexo B. Fórmulas principales

**Tiempo de reacción**
- RT corregido = RT medido − latencia táctil.
- Velocidad = promedio de 1/RT.
- Puntaje = 1 − (lapsos + anticipaciones) / (estímulos válidos + anticipaciones).

**PVT-BA:** después de cada respuesta, para cada categoría (alto y bajo), *odds* = *odds* × razón de verosimilitud. Termina cuando P(categoría) ≥ 99,619 %.

**Modelo de tres procesos** (parámetros FIPS)
- Presión de sueño despierto: S(t) = 2,4 + (S₀ − 2,4) · e^(−0,0353·t)
- Ritmo circadiano: C(h) = 2,5 · cos(2π/24 · (h − 16,8))
- Componente de 12 horas: U(h) = −0,5 + 0,5 · cos(2π/12 · (h − 19,8))
- Inercia del sueño: W(t) = −5,72 · e^(−1,51·t)
- KSS previsto = 10,6 − 0,6 · (S + C + U + W)

**Rostro**
- EAR = (|p2 − p6| + |p3 − p5|) / (2 · |p1 − p4|).
- PERCLOS = fracción del tiempo con un cierre del 80 % o más.
