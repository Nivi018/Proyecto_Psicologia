# Playwright local

Con Node 24 y las dependencias del frontend instaladas:

```sh
npx playwright install chromium
npm run test:e2e -- --project mock
```

Playwright arranca el frontend en `http://127.0.0.1:5173`. Ese puerto debe estar libre. El proyecto `mock` intercepta las peticiones HTTP a la API: no necesita iniciar el backend.

## Recorrido con backend aislado

Prepara una instancia local del backend con una base PostgreSQL desechable, migraciones y un administrador ficticio. Añade `http://127.0.0.1:5173` a sus orígenes autorizados, y configura las dos bandejas privadas del backend como directorios absolutos, fuera de ambos repositorios y usados solo por las pruebas. Verifica `/api/v1/health/ready` antes de ejecutar.

Carga estas variables en el proceso o mediante un archivo privado externo al repositorio:

| Variable | Valor |
| --- | --- |
| `E2E_ISOLATED` | `1`; confirma que la API apunta a la base desechable. |
| `E2E_BACKEND_ORIGIN` | Opcional; `http://127.0.0.1:3000` por defecto. |
| `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD` | Credenciales del administrador ficticio. El correo debe terminar en `.test` o `.invalid`. |
| `E2E_STAFF_OUTBOX` | Directorio configurado como `STAFF_INVITATION_OUTBOX_DIR` en el backend. |
| `E2E_RESET_OUTBOX` | Directorio configurado como `PASSWORD_RESET_OUTBOX_DIR` en el backend. |

```sh
npm run test:e2e -- --project real
```

Para cargar un archivo de entorno privado explícitamente, usa `node --env-file=<ruta-privada> node_modules/@playwright/test/cli.js test --project real`, con `E2E_ISOLATED=1` establecido. La suite real crea cuentas con identificadores aleatorios, canjea invitaciones y crea una asignación temporal. Al terminar intenta revocarla si sigue activa. La API conserva historiales, cuentas y archivos de bandeja; deshazte del entorno desechable cuando no se necesite. Ejecuta una sola instancia de la suite por backend y bandejas para no competir por los límites de autenticación ni por los mensajes de recuperación.
