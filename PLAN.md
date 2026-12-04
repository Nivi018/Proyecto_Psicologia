# Plan integral de refactorización — Frontend Psicología

## Meta y alcance

Refactorizar todo el portal: Inicio, Conócenos, Servicios, preguntas frecuentes y contacto; login, activación por invitación, recuperación y gestión de sesiones; agenda, expedientes, administración y descarga de PDF. La interfaz será accesible y adaptable a móvil, con un rediseño conservador que conserve la identidad institucional y sus recursos visuales útiles.

El nuevo frontend consume `/api/v1` del backend local ya refactorizado. El backend sigue en su propio repositorio. La implementación se realiza en `refactor/frontend`, creada desde la versión legada porque el frontend todavía solo tenía `master`. No se modifica ni se publica `master`; la integración futura se decidirá por separado.

No se desplegará ni se conectará a servicios de correo externos en esta entrega. Los contactos tendrán un flujo local claro, y las invitaciones y recuperaciones se comprobarán mediante las bandejas locales del backend. Los datos provisionales se revisarán con responsables, no se presentarán como información confirmada.

## Diagnóstico del frontend actual

| Prioridad | Hallazgo | Mejora |
| --- | --- | --- |
| Crítica | JWT y rol en `localStorage`; rutas privadas basadas en esos valores. | Sesión con cookies HttpOnly, comprobación del rol en el backend y revocación real. |
| Crítica | Agenda legada consulta todas las citas y ajusta horas restando seis horas. | Rehacer agenda por rol, asignaciones y acciones explícitas, con zona horaria correcta. |
| Crítica | Expedientes sin autenticación, edición/borrado libres y PDF con datos obtenidos del contrato anterior. | Permisos por asignación vigente, versiones, archivo y PDF limitado a datos autorizados. |
| Alta | Registro abierto y sin invitaciones, recuperación, sesiones ni asignaciones. | Incorporar los flujos completos de la nueva API. |
| Alta | URLs del backend anterior dispersas y llamadas duplicadas; errores solo en consola. | Cliente HTTP, tipos, caché y tratamiento de errores centralizados. |
| Alta | Prueba obsoleta que busca “learn react” y falla al transformar Axios. | Migrar la suite a Vitest y cubrir flujos reales. |
| Alta | Auditoría: 79 entradas afectadas, 5 críticas, 40 altas, 20 moderadas y 14 bajas. Build con advertencias y JS principal cercano a 600 kB gzip. | Retirar CRA y dependencias heredadas y cargar PDF/vistas privadas bajo demanda. |
| Media | Contenido de portfolio mezclado con servicios; accesibilidad y metadatos incompletos. | Reorganizar el portal psicológico, accesibilidad, responsive e identidad institucional. |
| Media | Dos formularios con EmailJS y contacto provisional. | Un solo formulario local demostrable e inventario de contenido para validar. |

## Stack elegido

| Capa | Tecnología |
| --- | --- |
| Base | Node.js 24 LTS, TypeScript estricto, npm y lockfile |
| Aplicación | React 19.3.1, Vite 8.4.1 y React Router DOM 7.18.7 |
| Interfaz | Tailwind CSS 4 y shadcn/ui 4.24 |
| Datos | TanStack Query 5 y `fetch`; sin Axios ni JWT en `localStorage` |
| Formularios | React Hook Form, Zod y `@hookform/resolvers/zod` |
| Calidad | Vitest, Testing Library, ESLint, Playwright y `tsc` |
| Exportación | PDF bajo demanda, separado del bundle inicial |

Consultar y fijar las versiones compatibles al implementar, conservando el lockfile y comprobando la documentación vigente. Usar el perfil Full-stack TypeScript de la skill como referencia de frontend, sin duplicar el backend ni convertir el proyecto en monorepo.

## Arquitectura y conexión local

- Organizar por dominio: `app`, `auth`, `agenda`, `expedientes`, `administración`, `portal`, `componentes compartidos` y `api`.
- Mantener los contratos y adaptadores de API separados de las vistas. Usar TanStack Query para el estado remoto y estado local para los formularios y componentes visuales; no añadir Zustand sin necesidad.
- Ejecutar Vite solo en `127.0.0.1:5173`. Usar el proxy local `/api/v1` hacia Hono, preservar `Origin` y añadir el origen de Vite a `TRUSTED_ORIGINS` del backend. Usar cookies con credenciales.
- Construir la interfaz con shadcn/ui como biblioteca de componentes, incorporando componentes oficiales cuando se necesiten y usándolos en la base técnica.
- La UI no es una frontera de autorización: oculta acciones según el perfil, mientras el backend aplica permisos en cada petición.

## Etapa 0 — Inventario y mapa funcional

**Objetivo:** que toda pantalla y operación actual tenga un destino definido.

- Inventariar páginas públicas, contacto, login, registro, agenda, creación, consulta, edición y descarga de expedientes y rutas de portfolio.
- Revisar con responsables el contenido institucional. Marcar teléfono, horarios y servicios provisionales.
- Retirar portfolio genérico y datos de ejemplo, excepto el contenido institucional que se decida conservar.
- Crear una matriz de pantalla, rol, acción y endpoint para sin sesión, paciente, profesional asignado, profesional no asignado y administrador técnico.

**Criterio de salida:** el 100 % de las pantallas y operaciones actuales está clasificado como conservado, reemplazado o retirado por una razón explícita.

## Etapa 1 — Base técnica y arquitectura

**Objetivo:** sustituir CRA por una base mantenible, reproducible y compatible con la nueva API.

- Trabajar en `refactor/frontend`; mantener `master` y el código del backend separados.
- Configurar TypeScript estricto, Vite, Tailwind, shadcn/ui, React Router, TanStack Query, React Hook Form, Zod, ESLint y Vitest.
- Configurar variables de entorno, `.env.example`, `.gitignore`, metadatos HTML en español y recursos institucionales.
- Separar rutas públicas, privadas y por rol, así como el portal público del espacio autenticado.

**Criterio de salida:** una instalación limpia pasa tipos, lint y build. Vite escucha en `127.0.0.1:5173` y el backend permite exactamente ese origen local.

## Etapa 2 — Contrato con el backend y sesión

**Objetivo:** reemplazar la autenticación anterior sin exponer tokens al JavaScript.

- Crear cliente HTTP con base `/api/v1`, cookies, límites y errores uniformes. Usar OpenAPI para mantener tipos del contrato.
- Implementar login único sin selector de tipo de usuario, consulta de sesión, perfil, cierre y restauración tras recargar.
- Implementar activación de pacientes y profesionales mediante `invitationToken`, recuperación y cambio de contraseña. En el alta se solicitan solo nombre, apellidos, correo, código de invitación, contraseña y, para pacientes, número de control.
- Implementar perfil, sesiones activas y revocación individual o colectiva. Manejar sesiones inválidas con redirección segura.
- Añadir carga, éxito, error y reintento sin imprimir datos clínicos, contraseñas o tokens en consola.

**Criterio de salida:** login, recarga y cierre funcionan con cookies. Una sesión revocada deja de dar acceso y ninguna ruta decide permisos leyendo un rol editable de `localStorage`.

## Etapa 3 — Portal público y accesibilidad

**Objetivo:** conservar el contenido útil sin arrastrar el portfolio genérico.

- Reconstruir Inicio, Conócenos, Servicios, preguntas frecuentes y contacto.
- Reemplazar los formularios duplicados por uno accesible y validado. En local indicará que no hubo entrega de correo, sin presentar un mensaje como enviado.
- Añadir navegación móvil, foco visible, etiquetas, textos alternativos y jerarquía de títulos.
- Revisar el contenido con responsables y conservar un listado de datos pendientes de validar.

**Criterio de salida:** el portal se puede recorrer con teclado en móvil, tableta y escritorio. El formulario no expone credenciales ni afirma que envió un correo externo.

## Etapa 4 — Administración e invitaciones

**Objetivo:** implementar los flujos que no existían en el frontend anterior.

- Listar pacientes y personal con paginación, estados vacíos y búsqueda local dentro del alcance autorizado.
- Emitir invitaciones de paciente por correo y número de control y mostrar el token una sola vez.
- Invitar profesionales por correo sin mostrar su token ni su contraseña al administrador.
- Crear, consultar y revocar asignaciones, explicando su efecto sobre las citas activas.
- Ofrecer revocación de sesiones del personal cuando sea necesaria.

**Criterio de salida:** el administrador puede invitar, asignar y revocar sin acceder a contenido clínico. Pacientes y profesionales no pueden abrir vistas administrativas.

## Etapa 5 — Agenda completa por rol

**Objetivo:** que cada rol pueda realizar exactamente las operaciones permitidas por la API.

- Usar FullCalendar para las vistas de semana, día y mes del profesional, y para la vista mensual opcional del paciente. Mantener una lista accesible con `requested`, `confirmed`, `cancelled`, paginación y filtros. Los pacientes ven primero sus próximas citas; las vistas del calendario no prometen disponibilidad ni permiten arrastrar citas.
- Para pacientes, consultar `GET /me/assignments`, elegir profesional, fecha, horario, modalidad y número de sesión, y solicitar la cita.
- Para profesionales, consultar su agenda y confirmar, corregir título o número de sesión, reprogramar y cancelar.
- Tratar fechas en `America/Mexico_City`, enviando ISO con desplazamiento o UTC sin restar horas manualmente.
- Mostrar conflictos `409` sin perder los datos introducidos e invalidar consultas al completar cambios.
- Reflejar revocación de asignaciones: cancelar citas activas y conservar su historial.

**Criterio de salida:** el paciente solo solicita citas con su profesional asignado y solo el profesional gestiona sus citas. Los conflictos de horario se muestran como tales y conservan el horario anterior.

## Etapa 6 — Expedientes y PDF

**Objetivo:** rehacer el flujo clínico con permisos y control de versiones.

- Seleccionar pacientes desde `GET /me/assignments`, sin búsqueda clínica libre por cualquier número de control.
- Crear, listar, consultar, editar y archivar expedientes de pacientes asignados, conservando los cinco campos clínicos.
- Enviar la versión actual en edición y archivo. Ante conflicto, permitir recargar sin sobrescribir silenciosamente.
- Adaptar `consultationReason`, `triggers`, `orientationPlan`, `followUp` y `sessionCount`.
- **Decisión aprobada:** limitar el PDF al nombre, apellido y número de control devueltos para el paciente asignado, más los cinco campos clínicos. Revalidar el expediente directamente al descargar para aplicar permisos vigentes y la auditoría de lectura existente. No ampliar el contrato del backend ni añadir teléfono, carrera o semestre.

**Criterio de salida:** paciente, administrador y profesional sin asignación no pueden acceder al contenido clínico. El PDF no contiene datos inventados ni consulta información fuera de los permisos.

## Etapa 7 — Pruebas y entrega

**Objetivo:** verificar el frontend con la API local real, no solo compilarlo.

- Probar contratos, adaptadores, formularios, fechas y navegación por permisos.
- Probar componentes para login, invitaciones, agenda, edición concurrente y expedientes.
- Ejecutar Playwright con backend local y datos ficticios para paciente, profesional y administrador.
- Incluir sesión caducada o revocada, backend inaccesible, horarios ocupados, denegaciones y edición obsoleta.
- Revisar accesibilidad, carga por rutas, dependencias y tamaño del bundle.
- Documentar arranque conjunto, variables y datos ficticios en README.

**Criterio de salida:** los tres recorridos funcionan de punta a punta contra la API local. Tipos, lint, pruebas, build y Playwright pasan; no quedan hallazgos críticos o altos de dependencias sin resolver. La entrega queda verificada en `refactor/frontend`.

## Orden de ejecución

Inventario → base técnica → contrato y sesión → portal público → administración → agenda → expedientes y PDF → pruebas e integración. No conectar expedientes a datos reales mientras no estén verificados los permisos y la protección de la sesión.
