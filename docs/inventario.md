# Inventario funcional del frontend

Fuente: `git show master:src/router/MisRutas.js` (`4514ddb`), más las operaciones de los componentes y enlaces de esa misma revisión. El inventario incluye las **14 rutas con `path`**: 10 públicas (incluidas la raíz y la ruta parametrizada), 3 privadas y el comodín. La declaración sin `path` agrupaba las rutas privadas.

## Pantallas y enlaces

| Ruta o entrada anterior | Función anterior | Decisión y destino |
| --- | --- | --- |
| `/` | Entrada; redirigía a `/inicio`. | **Conservar** la redirección a `/inicio`. |
| `/inicio` | Presentación institucional, recursos y accesos a servicios. | **Conservar** `/inicio` y revisar contenido y enlaces. |
| `/contacto` | Formulario independiente con EmailJS. | **Reemplazar** por un formulario único en `/contacto`, con validación local y aviso de que no se envió correo. |
| `/curriculum` | Pantalla de experiencia y afecciones tratadas. | **Reemplazar** por `/conocenos`; conservar solo información institucional validada. |
| `/portafolio` | «Servicios» enlazaba proyectos de muestra. | **Retirar** el catálogo genérico; los servicios de psicología viven en `/servicios`. |
| `/login` | Selector de tipo, credenciales y almacenamiento de JWT y rol. | **Reemplazar** en `/login` por un único acceso con cookie revocable y perfil consultado al servidor. |
| `/register` | Alta pública y captura de datos del paciente. | **Reemplazar** por `/activar/paciente` y `/activar/profesional`, con invitación personal de un solo uso. |
| `/Info` | Experiencia, orientación y preguntas frecuentes. | **Reemplazar** por `/conocenos`; `/Info#Preguntas` redirige a `/conocenos#preguntas-frecuentes`. |
| `/Servicios` | Información de servicios y un segundo formulario. | **Conservar** los servicios institucionales en `/servicios`; `/Servicios#Contacto` corresponde a `/contacto`. |
| `/agenda` | Calendario y consulta/alta/edición/borrado de citas. | **Reemplazar** en `/agenda` por calendario y lista según el rol, con transiciones de estado autorizadas. |
| `/expediente` | Alta de expediente por número de control, visible al «admin» anterior; también enlazada desde `/agenda#Expediente`. | **Reemplazar** por alta en `/expedientes`, con selección limitada a pacientes asignados. |
| `/mostrarExpediente` | Búsqueda por número de control, listado, edición, borrado y PDF; también enlazada desde `/agenda#MostrarExpediente`. | **Reemplazar** por lista, consulta, edición con versión, archivo y PDF en `/expedientes`, para profesionales autorizados. |
| `/proyecto/:id` | Detalle de proyecto de portfolio con datos de muestra. | **Retirar** el detalle. El alias dirige `agendar` y `consultar` a `/servicios` y otros IDs a `/conocenos`. |
| `*` | Página de error 404. | **Conservar** la página de ruta desconocida con regreso a `/inicio`. |

La cuenta añade `/cuenta` (perfil, cambio de contraseña, sesiones y cierre); `/recuperar` y `/restablecer` añaden recuperación local. `/panel` lleva al espacio del rol autenticado. `/admin` sustituye las responsabilidades administrativas antes mezcladas con agenda y expedientes.

## Matriz de pantallas, acciones y permisos

Rutas HTTP relativas a `/api/v1`. «Asignado» se refiere al paciente de la operación; en agenda, «propia» significa que el actor es participante, incluso para leer el historial posterior a una revocación. «—» significa que la acción no se ofrece a ese perfil. Las decisiones de acceso de la interfaz se respaldan con autorización en la API.

| Pantalla · acción | Sin sesión | Paciente | Profesional asignado | Profesional no asignado | Admin técnico | Endpoint / destino |
| --- | --- | --- | --- | --- | --- | --- |
| `/inicio`, `/conocenos`, `/servicios`, `/contacto` · navegar, leer FAQ, validar consulta | Sí | Sí | Sí | Sí | Sí | Contenido local y formulario sin correo externo |
| `/login` · autenticarse | Sí | — | — | — | — | `POST /auth/sign-in/email`; `GET /me` |
| `/activar/paciente` y `/activar/profesional` · canjear invitación | Válida para el destinatario | — | — | — | — | `POST /patients/register`, `POST /staff/register` |
| `/recuperar`, `/restablecer` · solicitar y canjear enlace | Sí; restablecimiento con token válido | Flujo público | Flujo público | Flujo público | Flujo público | `POST /auth/request-password-reset`, `POST /auth/reset-password` |
| `/cuenta` · cargar perfil y cerrar sesión | — | Propia | Propia | Propia | Propia | `GET /me`, `POST /auth/sign-out` |
| `/cuenta` · cambiar contraseña, listar y revocar sesiones | — | Propias | Propias | Propias | Propias | `POST /auth/change-password`, `GET /me/sessions`, `DELETE /me/sessions/{id}`, `POST /auth/revoke-sessions`, `POST /auth/revoke-other-sessions` |
| `/admin` · listar pacientes y personal, emitir invitaciones | — | — | — | — | Sí | `GET /admin/patients`, `GET` y `POST /admin/staff`, `POST /admin/patient-invitations` |
| `/admin` · listar, crear y revocar asignaciones; revocar sesiones del personal clínico | — | — | — | — | Sí | `GET` y `POST /admin/assignments`, `POST /admin/assignments/{id}/revoke`, `DELETE /admin/staff/{id}/sessions` |
| `/agenda` · listar, filtrar por estado, consultar una cita | — | Propias | Propias; filtro por paciente dentro de su agenda | Propias históricas; no citas de terceros | — | `GET /appointments`, `GET /appointments/{id}` |
| `/agenda` · solicitar cita | — | Para sí con profesional asignado | — | — | — | `GET /me/assignments`, `POST /appointments` |
| `/agenda` · corregir título/número, confirmar, reprogramar, cancelar | — | — | Propia; según estado | — | — | `PATCH /appointments/{id}`, `POST /appointments/{id}/confirm`, `/reschedule` y `/cancel` |
| `/expedientes` · seleccionar paciente, listar, consultar, crear | — | — | Pacientes asignados | Sin ese paciente | — | `GET /me/assignments`, `GET` y `POST /records`, `GET /records/{id}` |
| `/expedientes` · editar o archivar | — | — | Pacientes asignados; con versión vigente | — | — | `PATCH /records/{id}`, `POST /records/{id}/archive` |
| `/expedientes` · descargar PDF | — | — | Contenido autorizado del expediente | — | — | Generación local a partir de `GET /records/{id}` y datos autorizados de la asignación |

Las citas conservan un historial (`requested`, `confirmed`, `cancelled`). La cancelación sustituye al borrado; el archivado con versión sustituye al borrado del expediente. Los campos clínicos `motivo_consulta`, `desencadenantes_motivo`, `plan_orientacion`, `seguimiento` y `numero_sesiones` pasan a `consultationReason`, `triggers`, `orientationPlan`, `followUp` y `sessionCount`. El PDF no debe rellenar datos demográficos que el contrato no devuelve. La protección de la sesión sustituye al rol editable de `localStorage`, y el cierre deja de ser solo local.

## Contenido pendiente de validación institucional

| Contenido legado | Tratamiento |
| --- | --- |
| Teléfono `+52 123 456 7890`, correo `psicologia@libres.edu.mx`, dirección y mapa de Libres | El teléfono es un ejemplo; confirmar los canales, dirección y ubicación exacta antes de publicarlos. |
| Horario anunciado: lunes a viernes 9:00–17:00, sábados 9:00–13:00 | Confirmar días, horarios y atención durante periodos no lectivos. |
| Catálogo de servicios y respuestas sobre terapia grupal, evaluaciones y atención en crisis | Confirmar oferta, alcance y vías de acceso; evitar prometer servicios o tiempos de respuesta sin confirmar. |
| Logotipo, imágenes y materiales de presentación | Conservar los recursos institucionales útiles tras verificar vigencia, derechos y descripciones alternativas. Retirar imágenes y fichas de portfolio ajenas al departamento. |
