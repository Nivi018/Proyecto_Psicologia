# Portal de Psicología — frontend

Aplicación web del Departamento de Psicología del Instituto Tecnológico Superior de Libres. Incluye el sitio público y espacios privados para pacientes, profesionales clínicos y administración.

El frontend consume la API REST `/api/v1` del [repositorio del backend](https://github.com/Nivi018/Backend_Psicologia). La interfaz no es una frontera de autorización: la API vuelve a comprobar identidad, rol y asignaciones en cada operación.

## Contenido

- [Funciones por perfil](#funciones-por-perfil)
- [Requisitos y arranque local](#requisitos-y-arranque-local)
- [Cuentas y datos ficticios](#cuentas-y-datos-ficticios)
- [Rutas](#rutas)
- [Verificación](#verificación)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Despliegue y datos](#despliegue-y-datos)
- [Ramas y contribuciones](#ramas-y-contribuciones)

## Funciones por perfil

| Perfil | Espacio y operaciones |
| --- | --- |
| **Paciente / estudiante** | Activa su cuenta mediante invitación; consulta sus próximas citas; propone citas con un profesional asignado; revisa su estado y administra su propia contraseña y sesiones. |
| **Profesional clínico** | Revisa su agenda y solicitudes pendientes; confirma, reprograma o cancela las citas de su agenda; desde una cita abre el expediente del paciente asignado, consulta sus propias citas con ese paciente, actualiza notas, archiva y descarga el PDF autorizado. |
| **Administración** | Invita pacientes y profesionales, consulta cuentas y crea o revoca asignaciones. No puede abrir citas ni contenido clínico. |

El primer acceso requiere una invitación. La primera asignación abre un expediente inicial si no existe; no duplica expedientes manuales ni archivados. El profesional puede crear expedientes adicionales.

### Citas y expedientes

- El paciente empieza en **Próximas citas**. Puede usar **Solicitar cita** o elegir un día en la vista mensual; ambos accesos abren el mismo formulario.
- El paciente propone la hora de inicio en `America/Mexico_City`. La cita dura 60 minutos y el profesional asigna el número de sesión al confirmarla.
- Los espacios en blanco del calendario no indican disponibilidad. La API valida solapamientos al enviar; si hay conflicto, el formulario conserva los datos.
- El historial distingue solicitudes, citas confirmadas y canceladas. Cancelar conserva el registro; archivar conserva el expediente y sus versiones.
- El PDF se genera en el navegador después de volver a comprobar el permiso del expediente. Una copia descargada permanece en el dispositivo donde se guardó.

## Requisitos y arranque local

Requiere **Node.js 24 LTS**, npm y una instancia local del backend conectada a PostgreSQL. Sigue la guía de [Backend Psicología](https://github.com/Nivi018/Backend_Psicologia/blob/develop/README.md) para crear la base de desarrollo, configurar la API y crear una cuenta de administración. Para trabajar con este frontend en `develop`, usa la versión de backend de la rama `develop` que contiene los mismos contratos.

1. Instala las dependencias desde la raíz de este repositorio:

   ```sh
   npm ci
   ```

2. En la configuración del backend, autoriza el origen del frontend:

   ```dotenv
   TRUSTED_ORIGINS=http://127.0.0.1:3000,http://127.0.0.1:5173
   ```

   Conserva también el origen configurado para la API en `BETTER_AUTH_URL`. La API y el navegador deben usar `127.0.0.1` de forma consistente para que coincidan el origen y las cookies.

3. En una terminal, inicia el backend y comprueba su disponibilidad:

   ```sh
   npm run dev
   ```

   Comprueba `http://127.0.0.1:3000/api/v1/health/ready`.

4. En otra terminal, desde la raíz del frontend, inicia Vite:

   ```sh
   npm run dev
   ```

5. Abre <http://127.0.0.1:5173>.

Vite escucha exclusivamente en `127.0.0.1:5173`, exige que el puerto esté libre y reenvía `/api` a `http://127.0.0.1:3000` sin cambiar el origen de la petición. El frontend no necesita credenciales de PostgreSQL, secretos de sesión ni claves de correo. `.env.example` solo documenta variables opcionales de Playwright.

### Windows y solución de problemas

- Si `localhost:5173` muestra otra aplicación, usa la URL exacta `127.0.0.1:5173`. En Windows, `localhost` puede resolver a `::1`, que es una dirección distinta de `127.0.0.1`.
- Si Vite informa que el puerto `5173` está ocupado, detén el proceso que lo usa antes de iniciar otro; la configuración no cambia de puerto automáticamente.
- Si VS Code o Windsurf muestra `TS2307` para dependencias como TanStack Query, abre este repositorio como carpeta, ejecuta `npm ci` con Node 24 y selecciona **TypeScript: Use Workspace Version**. Luego ejecuta **TypeScript: Restart TS Server** y confirma con `npm run typecheck`.

## Cuentas y datos ficticios

Los usuarios y datos integrales se crean desde el **backend**, no desde el navegador. Después de migrar la base local, en una terminal del backend ejecuta:

```sh
npm run db:migrate
npm run seed:demo
```

El seed solo admite `NODE_ENV=development` y PostgreSQL en `127.0.0.1/psicologia_dev`. Restaura únicamente sus cuentas reservadas; no modifica las cuentas demo preexistentes ni otras filas. Puedes volver a ejecutarlo para restaurar el escenario conocido. La contraseña individual de cada cuenta habilitada y los códigos de invitación pendientes aparecen en la terminal y están documentados en el README del backend. **No se crean archivos `.txt` con credenciales.**

El escenario permite probar las tres clases de rol, dos profesionales, varios pacientes, un paciente sin asignación, asignaciones activas y revocadas, citas solicitadas/confirmadas/canceladas, expedientes versionados y archivados, historial y auditoría.

> Ejecuta este seed únicamente en la base local de desarrollo con datos ficticios; no lo conectes a una base institucional o de producción.

## Rutas

| Ruta | Acceso | Propósito |
| --- | --- | --- |
| `/inicio`, `/conocenos`, `/servicios`, `/contacto` | Público | Información institucional y formulario de contacto demostrativo. |
| `/login` | Público | Inicio de sesión único; la API determina el rol. |
| `/activar/paciente`, `/activar/profesional` | Público con invitación válida | Activación de cuentas. |
| `/recuperar`, `/restablecer` | Público con enlace válido | Recuperación de contraseña. |
| `/panel` | Sesión activa | Envía a cada perfil a su espacio de trabajo; respeta enlaces privados permitidos después del login. |
| `/agenda` | Paciente y profesional | Agenda y lista propias, según rol. |
| `/expedientes` | Profesional | Expedientes de pacientes con asignación vigente. |
| `/admin` | Administración | Cuentas, invitaciones y asignaciones. |
| `/cuenta` | Cualquier perfil autenticado | Perfil, contraseña y sesiones activas. |

Las rutas antiguas compatibles redirigen, entre otras, `/register` a la activación del paciente y `/expediente` y `/mostrarExpediente` a `/expedientes`. Las reglas visibles en la interfaz complementan, pero no reemplazan, los permisos del backend.

## Verificación

### Calidad local

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

Comandos disponibles:

| Comando | Función |
| --- | --- |
| `npm run dev` | Servidor de desarrollo en `127.0.0.1:5173`. |
| `npm run start` | Alias de Vite para desarrollo. |
| `npm run typecheck` | Comprueba los proyectos TypeScript. |
| `npm run lint` | Ejecuta ESLint. |
| `npm test` | Pruebas unitarias con Vitest y Testing Library. |
| `npm run test:watch` | Vitest en modo interactivo. |
| `npm run test:e2e` | Pruebas Playwright con API simulada. |
| `npm run build` | Typecheck seguido del build de producción. |
| `npm run preview` | Sirve localmente el build para inspección; no es un servidor de producción. |

### Navegador y API aislada

Instala Chromium para Playwright una vez:

```sh
npx playwright install chromium
```

`npm run test:e2e` ejecuta la suite con API simulada y arranca Vite automáticamente. Necesita el puerto `5173` libre.

Los recorridos contra la API se habilitan con `E2E_ISOLATED=1` y requieren una **base de pruebas separada y desechable**, una API en `127.0.0.1` en un puerto distinto de `5173`, un administrador ficticio y bandejas privadas para invitaciones y recuperación. Configura `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD`, `E2E_STAFF_OUTBOX` y `E2E_RESET_OUTBOX`; para otro puerto, define también `E2E_BACKEND_ORIGIN`. El backend debe autorizar `http://127.0.0.1:5173` y usar las mismas bandejas privadas. Consulta `.env.example` y el README del backend para preparar las pruebas aisladas. **Nunca uses datos institucionales, credenciales reales ni una base de producción en Playwright.**

## Estructura del proyecto

```text
src/
  app/                 Rutas, protección por rol y estructura general
  api/                 Cliente HTTP y tipos compartidos de la API
  features/
    auth/              Sesión, activación, recuperación y cuenta
    admin/             Cuentas, invitaciones y asignaciones
    agenda/            Agenda, solicitudes y acciones de citas
    records/           Expedientes, historial y PDF
    portal/            Páginas públicas
  components/ui/       Componentes compartidos de interfaz
tests/e2e/             Recorridos de navegador simulados y aislados
docs/                  Inventario funcional y contenido por validar
```

La aplicación obtiene la identidad con la API y usa cookies de sesión; no almacena un JWT ni un rol editable como autorización en `localStorage`. Los formularios y el estado remoto permanecen en la aplicación. La API y PostgreSQL son independientes de este repositorio.

## Despliegue y datos

Este repositorio no tiene un despliegue de producción configurado. Para una instalación futura, sirve el build estático y la API bajo el **mismo origen HTTPS**, conserva las cookies seguras y configura `TRUSTED_ORIGINS` en el backend. El hosting debe entregar `index.html` para rutas SPA que no pertenezcan a `/api`. No publiques secretos, `.env`, datos reales ni artefactos de Playwright.

El formulario de `/contacto` es una demostración: no envía ni almacena mensajes. La entrega de invitaciones y recuperación depende de los canales que configure el backend; no existe servicio de correo en este frontend. La institución todavía debe validar sus datos de contacto, horarios, oferta y recursos antes de publicarlos. Consulta el [inventario de contenido pendiente](docs/contenido.md) y el [inventario funcional](docs/inventario.md).

## Ramas y contribuciones

- `main` es la rama predeterminada y protegida.
- El trabajo funcional entra por PR a `develop`.
- Los cambios validados se promueven de `develop` a `main` mediante PR.
- `master` conserva la versión frontend anterior; no se usa para nuevos cambios.

El frontend y el [backend](https://github.com/Nivi018/Backend_Psicologia) son repositorios separados. Mantén compatibles sus contratos y migra primero el backend si una funcionalidad lo requiere. El [plan de refactorización](PLAN.md) y la [guía de transición API del backend](https://github.com/Nivi018/Backend_Psicologia/blob/develop/docs/transicion.md) aportan contexto técnico adicional.
