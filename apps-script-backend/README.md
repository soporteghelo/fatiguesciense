# Test de Fatiga con Google Apps Script + Sheets

Este es el servidor alternativo a Supabase. La app funciona igual con cualquiera de los dos: cuentas con correo y contraseña, roles (usuario, supervisor y admin), evaluaciones, referencia personal en la nube, controles, panel del supervisor, administración y auditoría. Con Apps Script, los datos quedan en una hoja de cálculo de Google, en tu propio Drive.

> No confundir con [`apps-script/Code.gs`](../apps-script/Code.gs). Ese otro script solo **copia** las evaluaciones a una hoja (*Modo supervisor → Ajustes → Google Sheets*) y se puede usar con cualquiera de los dos servidores.

## Puesta en marcha (10 minutos)

1. En Google Drive, crea una **carpeta** para el sistema (por ejemplo "Test de Fatiga") y, dentro, una **hoja de cálculo** nueva (por ejemplo "Test de Fatiga — datos"). **No compartas la hoja con nadie**: todo pasa por el script. Si no creas la hoja, el paso 4 la crea dentro de la carpeta.
2. En la hoja, ve a *Extensiones → Apps Script*. Borra el contenido y pega [`Code.gs`](Code.gs). También sirve un proyecto suelto en [script.google.com](https://script.google.com).
3. Activa *Configuración del proyecto → Mostrar el archivo de manifiesto "appsscript.json"* y reemplázalo por [`appsscript.json`](appsscript.json). Fija la zona horaria de Lima y los permisos.
4. **Instala las pestañas.** Al inicio de `Code.gs` está el bloque `INSTALACION`. Pega ahí:
   - `ID_HOJA`: el id de la hoja, o su dirección completa. Es lo que va entre `/d/` y `/edit` en `https://docs.google.com/spreadsheets/d/ESTE-ES-EL-ID/edit`. Si lo dejas vacío, usa la hoja donde pegaste el script; en un proyecto suelto, crea una hoja nueva dentro de la carpeta.
   - `ID_CARPETA` (obligatorio): el id de la carpeta, o su dirección completa. Es lo que sigue a `/folders/` en `https://drive.google.com/drive/folders/ESTE-ES-EL-ID`.
   - `URL_APP` (opcional): la dirección pública de la app, por ejemplo `https://fatiga.vercel.app`. Es necesaria para el correo de *Olvidé mi contraseña*. Sin ella, la app avisa que pidan al admin el cambio de contraseña.

   Guarda (💾), elige la función **`instalar`** en la barra de arriba y pulsa ▶ *Ejecutar*. La primera vez Google pide los permisos: hoja, Drive (para la carpeta y los respaldos), correo y menú. El registro de ejecución muestra el resultado:
   ```
   • Empresas: creada con 5 columnas
   • Perfiles: creada con 15 columnas
   • Evaluaciones: creada con 17 columnas
   • Referencias: creada con 5 columnas
   • Controles: creada con 11 columnas
   • Auditoria: creada con 8 columnas
   • Se borró la pestaña vacía "Hoja 1".
   ```
   **Otra forma:** si el script está dentro de la hoja, recarga la hoja y usa el menú *Test de Fatiga → Instalar o reparar las pestañas*. Pide los tres datos en ventanas.

   `instalar` se puede repetir cuando quieras, porque no borra datos. Si una pestaña es de una versión anterior, le agrega las columnas que le faltan. Si una pestaña tiene otros encabezados, no la toca y lo avisa con **REVISAR**. Guarda los id en las *Propiedades del script* (`ID_HOJA`, `ID_CARPETA`, `URL_APP`) y crea la clave `SECRETO`, que firma las sesiones. No cambies `SECRETO`: si lo cambias, todas las sesiones se cierran.
5. Ve a *Implementar → Nueva implementación → Tipo: Aplicación web* y configura:
   - **Ejecutar como:** Yo
   - **Quién tiene acceso:** Cualquier usuario

   Al terminar, copia la URL que termina en `/exec`.
6. Compila la app con estas variables. En Vercel van en *Settings → Environment Variables*; en tu PC, en `.env`:
   ```
   VITE_BACKEND=appsscript
   VITE_APPS_SCRIPT_URL=https://script.google.com/macros/s/XXXXXXXX/exec
   ```
   Luego ejecuta `npm run build` y publica `dist/`. Si usas Vercel, basta con volver a desplegar.
7. **Respaldos** (recomendado): en el menú *Test de Fatiga*, *Respaldar ahora* copia la hoja a `Respaldos`, dentro de la carpeta. *Respaldar todos los días (3 a. m.)* lo deja automático. Se guardan las 30 copias más recientes.
8. Abre la app y regístrate con tu DNI, tus apellidos y nombres y una contraseña. El correo es opcional. **La primera cuenta queda como admin**. Crea la empresa en *Administración → Empresas*; su código es el que escriben los trabajadores al registrarse. Desde *Personas* puedes asignar supervisores.

**Al cambiar `Code.gs`**, ve a *Implementar → Gestionar implementaciones → ✏️ → Versión: Nueva versión*. Así la URL no cambia. Si en cambio creas una implementación nueva, la URL cambia y tienes que recompilar la app.

## Qué hay en la hoja

| Hoja | Contenido |
|---|---|
| Perfiles | Personas: correo, nombre, DNI, rol, empresa y estado. La contraseña se guarda como `clave_hash` (sal + HMAC-SHA256 iterado), nunca en texto. |
| Empresas | Nombre, código y ajustes de la empresa (umbrales y prueba) |
| Evaluaciones | Una fila por evaluación con las columnas para filtrar. La columna `datos` guarda la evaluación completa en JSON. |
| Referencias | Sesiones que forman la referencia personal de cada trabajador |
| Controles | Medidas tomadas ante un ámbar o un rojo |
| Auditoría | Cada cambio hecho por un supervisor o el admin: quién lo hizo, cuándo, y los valores antes y después |

No edites la hoja a mano mientras la app está en uso. Si necesitas corregir algo, hazlo desde *Administración*, que además lo deja en la auditoría.

## Ingreso y modo invitado

- **Se ingresa con DNI y contraseña.** Al crear la cuenta se piden el DNI (único), los apellidos y nombres y la contraseña. El correo es opcional y solo sirve para *Olvidé mi contraseña*.
- Si alguien olvida su contraseña y no registró correo, el admin le pone una nueva en *Administración → Personas → Contraseña nueva*. Al hacerlo se cierran las sesiones abiertas de esa persona.
- **Modo invitado:** el trabajador se evalúa sin cuenta, solo con su DNI, sus apellidos y nombres y una foto tomada con la cámara.
  - El resultado y la foto quedan **solo en ese celular**; nunca se suben al servidor.
  - El supervisor los ve en *Panel → Celular*, con la marca "Invitado" y la foto.
  - Si está configurada la copia a Google Sheets, también llegan allí, con la columna "Tipo = Invitado" y sin la foto.

## Seguridad

- El script aplica las mismas reglas que las políticas RLS y los triggers de Supabase:
  - el usuario ve solo lo suyo;
  - el supervisor ve solo su empresa y no puede cambiar resultados;
  - el admin ve y cambia todo;
  - nadie que no sea admin cambia su propio rol, su empresa ni su estado;
  - la empresa de una evaluación es siempre la del trabajador, no la que mande el celular.

  Las pruebas están en [`tests/apps-script.test.ts`](../tests/apps-script.test.ts).
- Las sesiones son fichas firmadas que duran 30 días y se renuevan solas con el uso. Cambiar la contraseña cierra las demás sesiones y anula los enlaces de recuperación.
- Tras 5 intentos fallidos de ingreso, ese DNI queda bloqueado 15 minutos. El enlace de recuperación vale 1 hora, y se envía como mucho un correo cada 2 minutos.
- Un texto que empiece con `=`, `+`, `-` o `@` se guarda como texto, nunca como fórmula.
- Borrar una persona en *Administración* también borra su acceso. Con Supabase, en cambio, el acceso se borra aparte en *Authentication*.

## Límites: ¿Apps Script o Supabase?

Apps Script es gratis y queda en tu Google Drive, pero tiene techos:

| | Apps Script + Sheets | Supabase |
|---|---|---|
| Usuarios a la vez | ~30 solicitudes simultáneas por script; las escrituras van de una en una (con candado) | cientos |
| Respuesta típica | 0,5–2 s (más la primera del día, "en frío") | 50–200 ms |
| Volumen cómodo | hasta ~20 000 evaluaciones (la hoja admite 10 millones de celdas) | sin límite práctico |
| Correos de recuperación | 100 al día (cuenta gratuita) o 1500 al día (Workspace) | según el SMTP |
| Costo | gratis | gratis hasta 500 MB, después de pago |

Apps Script sirve para una empresa o una contrata de hasta unos cientos de trabajadores que se evalúan al inicio del turno. Para varias empresas grandes, o miles de evaluaciones al día, usa Supabase.

La evaluación nunca depende del servidor: se hace y se guarda en el celular aunque no haya internet, y se sube después. Si el script está ocupado, la app reintenta sola.

## Probar sin publicar nada

`tools/gas-local/servidor.cjs` corre este mismo `Code.gs` en tu PC, con hojas en memoria, y lo expone como si fuera la URL `/exec`:

```bash
npm run gas:local                     # http://127.0.0.1:4610/exec (los correos se muestran en la consola)
# en otra terminal:
VITE_BACKEND=appsscript VITE_APPS_SCRIPT_URL=http://127.0.0.1:4610/exec npm run dev
```

La prueba de punta a punta en Chromium cubre:
- registro del admin, de la supervisora y del trabajador;
- la evaluación completa y su llegada a la hoja;
- el panel del supervisor, la administración y la auditoría;
- "Olvidé mi contraseña" con el enlace del correo, y el cierre de sesión.

Para correrla:

```bash
VITE_BACKEND=appsscript VITE_APPS_SCRIPT_URL=http://127.0.0.1:4620/exec npx vite build --outDir /tmp/app-gas
# la cámara es obligatoria: Chromium usa como cámara un video con un rostro
ffmpeg -loop 1 -t 60 -i rostro.png -r 30 -vf scale=480:-2 -pix_fmt yuv420p /tmp/rostro.y4m
node tools/gas-local/e2e.cjs /tmp/app-gas --video=/tmp/rostro.y4m
```
