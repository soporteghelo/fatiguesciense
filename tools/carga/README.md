# Pruebas de carga — Test de Fatiga

Adaptado de `MOTOR/tools/carga` (skill de pruebas simultáneas). Allí el emulador es Apps Script
sobre un Sheets en memoria; aquí es un **Supabase local en Docker** con las mismas migraciones
del proyecto (Postgres, RLS, triggers, PostgREST y Auth reales). **Nunca contra la base de un
cliente:** contra un Supabase en la nube hay que pedirlo con `CARGA_REAL=1` y debe ser un
proyecto de pruebas.

## Preparar (una vez)

```bash
cd tools/carga
npm install
npx playwright install chromium
npx supabase@2 start            # desde la raíz del proyecto (requiere Docker Desktop)
node local.js                   # guarda claves en local.json y compila la app contra el local
node preparar.js 200 --historia=30   # 200 cuentas (2 empresas) + 30 días de historia
```

## Pruebas

| Comando | Qué simula | Qué mirar |
|---|---|---|
| `npx artillery run servidor.yml` | 640 trabajadores/supervisores en 2 min (pico 8 nuevos/s): perfil, referencias, subir evaluación, Mi seguimiento, panel de 60 días, controles | `http.response_time` p95, `vusers.failed`, `fatiga.fuga`, `fatiga.truncado` |
| `node acceso.js 60 60` | 60 inicios de sesión en 60 s desde la misma IP (antena/NAT de la mina) | rechazos 429 |
| `node servir.js` + `node navegador.js 20` | 20 personas haciendo la evaluación completa en navegadores reales | cambio de pantalla, tareas largas, cuadros perdidos, precisión del PVT, errores JS |
| `node navegador.js 1 --cpu=4 --historial=300` | celular de gama baja compartido por una cuadrilla | lo mismo, en el peor celular |
| `node verificar.js` | — | nada perdido, nada duplicado, nadie vio lo ajeno |

`navegador.js` mide la precisión del PVT con un "dedo robot" dentro de la página que toca
exactamente N ms después de que aparece el contador: la diferencia con lo que registra la app es
el error que introduce el celular.

## Limpiar

```bash
node preparar.js 2 --historia=0 --limpiar   # borra las cuentas @carga.test
npx supabase stop                            # apaga el Supabase local
```
