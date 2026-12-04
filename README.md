# Portal de Psicología

Interfaz del Departamento de Psicología del Instituto Tecnológico Superior de Libres. Incluye un sitio público informativo y espacios privados para pacientes, profesionales clínicos y administración. Usa React, TypeScript, Vite, Tailwind CSS, shadcn/ui y TanStack Query. La API y PostgreSQL viven en el [repositorio del backend](https://github.com/Nivi018/Backend_Psicologia).

## Arrancar en local

1. Usa **Node.js 24 LTS**. Instala las dependencias desde este repositorio:

   ```sh
   npm ci
   ```

2. Usa la versión correspondiente del [backend](https://github.com/Nivi018/Backend_Psicologia) que incorpora la apertura automática de expedientes y la numeración de citas al confirmar. Sigue su README para preparar PostgreSQL local, migrar y crear una cuenta administrativa. Añade `http://127.0.0.1:5173` a `TRUSTED_ORIGINS` de ese backend, conservando `http://127.0.0.1:3000`. Para probar invitaciones clínicas y recuperación, configura sus directorios privados de entrega.
3. Inicia el backend en `http://127.0.0.1:3000` y verifica `/api/v1/health/ready`.
4. En este repositorio ejecuta `npm run dev` y abre [http://127.0.0.1:5173](http://127.0.0.1:5173). Usa `127.0.0.1` de manera consistente para que coincidan el origen y las cookies. Vite reenvía `/api` al backend sin reescribir el origen de las solicitudes.

Si aparece otra página o fallan los recursos al abrir `localhost:5173`, abre la URL exacta que imprime Vite. En Windows, `localhost` puede resolver a `::1` y llegar a otro proceso aunque el portal esté escuchando en `127.0.0.1`.

Si Windsurf o VS Code marca `TS2307` en `@tanstack/react-query`, abre `Proyecto_Psicologia` como carpeta del proyecto y ejecuta `npm ci` ahí con Node.js 24. En un archivo `.tsx`, ejecuta **TypeScript: Select TypeScript Version → Use Workspace Version** y, si el aviso sigue visible, **TypeScript: Restart TS Server**. El proyecto configura el TypeScript de `node_modules` en [`.vscode/settings.json`](.vscode/settings.json). Confirma el resultado con `npm run typecheck`; los avisos `TS7006` sobre `error` y `query` pueden aparecer en cascada cuando el editor no resuelve TanStack Query.

El frontend no necesita credenciales de PostgreSQL, secretos de sesión ni claves de correo. En un futuro despliegue, sirve la SPA y `/api` bajo el mismo origen HTTPS y devuelve `index.html` para las rutas del navegador que no correspondan a la API. `npm run preview` permite inspeccionar el build local; no es un servidor de producción.

## Recorrido con datos ficticios

| Perfil | Recorrido |
| --- | --- |
| Administración | Iniciar sesión para ir al panel, invitar al paciente con su correo y número de control, invitar al profesional por correo y asignarlo al paciente cuando ambas cuentas estén activas. La primera asignación abre el expediente si todavía no existe. El token del profesional solo se entrega por el canal privado del backend. |
| Paciente | Activar la cuenta con una invitación e iniciar sesión para ver las próximas citas. Una vez asignado un profesional, proponer una fecha y hora y consultar el estado de la solicitud en Agenda. Si falta la invitación o la asignación, acudir al Departamento de Psicología. |
| Profesional | Activar la cuenta e iniciar sesión para ver Agenda y las solicitudes pendientes. Usar **Ver expediente** desde la cita para abrir los expedientes del paciente asignado, anotar el seguimiento, consultar las citas que comparte con ese paciente y descargar el PDF clínico. |

Para comprobar la revocación, desde administración revoca una asignación con una cita que no haya terminado. La cita debe aparecer cancelada y el profesional debe perder el acceso al expediente. La API verifica los permisos; ocultar un enlace en el frontend no otorga ni revoca acceso.

El PDF contiene la versión consultada, los campos clínicos y datos mínimos de identificación. La descarga revalida el acceso contra la API. Una copia ya descargada queda en el equipo que la guardó.

El personal clínico empieza en la vista semanal y puede cambiar a día, mes o lista. Los pacientes empiezan en la lista de próximas citas y pueden abrir el mes o incluir citas pasadas. **Solicitar cita** y seleccionar un día del mes abren el mismo formulario. El paciente propone el inicio; el sistema calcula una hora de duración y asigna el número de sesión cuando el profesional confirma. Todas las vistas muestran el horario de Ciudad de México. Los espacios en blanco del calendario no indican disponibilidad.

El formulario público de contacto es demostrativo: no envía, almacena ni comparte mensajes. Las bandejas de invitación y recuperación son locales; no hay servicio de correo ni despliegue configurado. Consulta [el inventario editorial](docs/contenido.md) para saber qué información institucional requiere validación.

## Verificación

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm audit
```

Para las pruebas de navegador, instala Chromium con `npx playwright install chromium`. `npm run test:e2e` ejecuta los escenarios con respuestas simuladas. Para sumar los recorridos reales, usa una API local conectada a una **base de pruebas separada**, con los dos orígenes indicados arriba y bandejas privadas dedicadas. Configura en el entorno `E2E_ISOLATED=1`, `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD`, `E2E_STAFF_OUTBOX` y `E2E_RESET_OUTBOX`; consulta [`.env.example`](.env.example). Ejecuta `npm run test:e2e` con la API de pruebas en marcha y el puerto `5173` libre.

## Estructura

- `src/app/`: navegación, estructura pública y reglas de entrada a las vistas privadas.
- `src/api/`: contrato HTTP y cliente de `/api/v1`.
- `src/features/`: portal público, cuentas, administración, agenda y expedientes.
- `src/components/ui/`: componentes de interfaz de shadcn/ui.
- `tests/`: recorridos del portal y pruebas de integración.

Consulta el [plan de refactorización](PLAN.md) y el [inventario de transición](docs/inventario.md).
