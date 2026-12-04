import { expect, test, type Page } from '@playwright/test';
import { frontendOrigin } from './environment';

const apiError = (code: string) => ({ error: { code, message: 'Respuesta ficticia' }, requestId: 'e2e' });
const profile = {
  id: 'patient-e2e', role: 'patient', email: 'paciente@e2e.invalid',
  givenName: 'Paciente', familyName: 'E2E', controlNumber: 'E2E',
  createdAt: '2026-01-02T15:00:00.000Z',
  phone: null, sex: null, age: null, maritalStatus: null, address: null, program: null, modality: null, semester: null,
};

test.beforeEach(async ({ page }) => {
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== frontendOrigin || url.pathname.startsWith('/api/')) {
      await route.abort('blockedbyclient');
      return;
    }
    await route.continue();
  });
  await page.route('**/api/v1/me', (route) => route.fulfill({ status: 401, json: apiError('UNAUTHENTICATED') }));
});

test('portal en móvil: navegación por teclado y contacto de demostración', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page).toHaveURL(/\/inicio$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Departamento de Psicología' })).toBeVisible();
  const images = page.locator('img');
  await expect(images.first()).toBeVisible();
  const logo = page.getByRole('banner').locator('img');
  await expect(logo).toHaveAttribute('src', '/images/ITSL_1.png');
  const logoResponse = await page.request.get('/images/ITSL_1.png');
  expect(logoResponse.ok()).toBe(true);
  expect(logoResponse.headers()['content-type']).toMatch(/^image\/png\b/);
  for (const image of await images.all()) {
    await expect(image).not.toHaveJSProperty('naturalWidth', 0);
  }
  const faviconUrl = await page.locator('link[rel="icon"]').getAttribute('href');
  expect(faviconUrl).toBe('/favicon.ico');
  const favicon = await page.request.get('/favicon.ico');
  expect(favicon.ok()).toBe(true);
  expect(favicon.headers()['content-type']).toMatch(/^image\//);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Saltar al contenido' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();

  const menu = page.getByRole('navigation', { name: 'Portal' });
  await menu.getByRole('link', { name: 'Conócenos' }).click();
  await expect(page.getByRole('heading', { name: 'Preguntas frecuentes' })).toBeVisible();
  await menu.getByRole('link', { name: 'Servicios' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Servicios' })).toBeVisible();
  await menu.getByRole('link', { name: 'Contacto' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Contacto' })).toBeVisible();
  const form = page.getByRole('form', { name: 'Formulario de demostración' });
  await form.getByRole('button', { name: 'Validar demostración' }).click();
  await expect(form.getByLabel(/correo de ejemplo/i)).toHaveAttribute('aria-invalid', 'true');
  await expect(form.getByLabel(/mensaje de ejemplo/i)).toHaveAttribute('aria-invalid', 'true');
  const outgoing: string[] = [];
  page.on('request', (request) => {
    if (!['GET', 'HEAD'].includes(request.method())) outgoing.push(request.method());
  });
  await form.getByLabel(/correo de ejemplo/i).fill('prueba@e2e.invalid');
  await form.getByLabel(/mensaje de ejemplo/i).fill('Consulta ficticia de Playwright.');
  await form.getByRole('button', { name: 'Validar demostración' }).click();
  await expect(form.getByRole('status')).toHaveText(/no se envió ni se guardó ningún mensaje/i);
  expect(outgoing).toEqual([]);
});

test('un rol en localStorage no abre pantallas privadas', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('role', 'admin');
    localStorage.setItem('token', 'fixture-ficticia');
  });
  for (const path of ['/panel', '/admin', '/expedientes', '/agenda', '/cuenta']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  }
});

async function mockSignIn(page: Page, role: 'patient' | 'clinician' | 'admin') {
  let signedIn = false;
  const user = { ...profile, role };
  const session = { id: 'session-e2e', createdAt: profile.createdAt, expiresAt: '2027-01-02T15:00:00.000Z' };
  const emptyPage = { items: [], offset: 0, limit: 10, hasMore: false };
  await page.route('**/api/v1/me', (route) => signedIn
    ? route.fulfill({ json: user })
    : route.fulfill({ status: 401, json: apiError('UNAUTHENTICATED') }));
  await page.route('**/api/v1/auth/sign-in/email', (route) => {
    signedIn = true;
    return route.fulfill({ json: { user, redirect: false } });
  });
  await page.route('**/api/v1/auth/get-session', (route) => route.fulfill({ json: { user, session } }));
  await page.route('**/api/v1/me/sessions', (route) => route.fulfill({ json: [session] }));
  await page.route('**/api/v1/me/assignments', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/v1/appointments?*', (route) => route.fulfill({ json: emptyPage }));
  await page.route('**/api/v1/admin/*?*', (route) => route.fulfill({ json: emptyPage }));
  return () => { signedIn = false; };
}

async function signIn(page: Page) {
  await page.getByLabel('Correo electrónico').fill(profile.email);
  await page.getByLabel('Contraseña', { exact: true }).fill('Demo-Password-123');
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
}

test('administración puede identificar a ambas personas al asignar y al revisar una revocación', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockSignIn(page, 'admin');
  const staff = { ...profile, id: 'staff-e2e', role: 'clinician', givenName: 'Profesional',
    email: 'profesional@e2e.invalid', controlNumber: null };
  const assignment = { id: 'assignment-e2e', patientId: profile.id, clinicianId: staff.id,
    assignedAt: profile.createdAt, revokedAt: null };
  let created = false;
  for (const [endpoint, account] of [['patients', profile], ['staff', staff]] as const) {
    await page.route(`**/api/v1/admin/${endpoint}?*`, (route) =>
      route.fulfill({ json: { items: [account], offset: 0, limit: 10, hasMore: false } }));
  }
  await page.route('**/api/v1/admin/assignments?*', (route) =>
    route.fulfill({ json: { items: created ? [assignment] : [], offset: 0, limit: 10, hasMore: false } }));
  await page.route('**/api/v1/admin/assignments', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ patientId: profile.id, clinicianId: staff.id });
    created = true;
    await route.fulfill({ status: 201, json: assignment });
  });

  await page.goto('/login');
  await signIn(page);
  await page.getByRole('button', { name: /Elegir para asignación: Paciente E2E/ }).click();
  await page.getByRole('button', { name: /Elegir para asignación: Profesional E2E/ }).click();
  const assignments = page.getByRole('region', { name: 'Asignaciones clínicas' });
  await expect(assignments.getByLabel('ID de cuenta del paciente')).toHaveAccessibleDescription('Paciente E2E (control E2E)');
  await expect(assignments.getByLabel('ID de cuenta del profesional')).toHaveAccessibleDescription('Profesional E2E (profesional@e2e.invalid)');
  await assignments.getByRole('button', { name: 'Crear asignación' }).click();
  await expect(assignments.getByRole('status').filter({ hasText: 'Asignación creada' })).toBeVisible();

  const revoke = assignments.getByRole('button', { name: /Revocar asignación:.*Paciente E2E.*Profesional E2E/ });
  await revoke.click();
  await expect(page.getByRole('alertdialog')).toContainText(/Paciente E2E.*Profesional E2E/);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(revoke).toBeFocused();
});

for (const role of ['patient', 'clinician', 'admin'] as const) {
  test(`el acceso directo de ${role} abre su espacio en /panel`, async ({ page }) => {
    await mockSignIn(page, role);
    await page.goto('/login');
    await expect(page.getByText(/acude al Departamento de Psicología/)).toBeVisible();
    await signIn(page);
    await expect(page).toHaveURL(/\/panel$/);
    await expect(page.getByRole('heading', { level: 1, name: role === 'admin' ? 'Administración' : 'Agenda' })).toBeVisible();
    if (role === 'patient') {
      await expect(page.getByRole('heading', { name: 'Próximas citas' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Expedientes' })).toHaveCount(0);
      await page.getByRole('link', { name: 'Servicios', exact: true }).click();
      await page.getByRole('link', { name: 'Ir a mi agenda' }).click();
      await expect(page.getByRole('heading', { name: 'Próximas citas' })).toBeVisible();
    }
  });
}

test('vuelve a un enlace privado permitido y envía al panel si el rol no tiene acceso', async ({ page }) => {
  const endSession = await mockSignIn(page, 'patient');
  const accountLink = '/cuenta?seccion=sesiones#account-sessions';
  await page.goto(accountLink);
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page);
  await expect(page).toHaveURL(`${frontendOrigin}${accountLink}`);
  await expect(page.getByRole('heading', { name: 'Mi cuenta' })).toBeVisible();
  endSession();
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page);
  await expect(page).toHaveURL(/\/panel$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Agenda' })).toBeVisible();
});

test('el cierre de todas las sesiones exige confirmación y permite reintentar ante un error', async ({ page }) => {
  const endSession = await mockSignIn(page, 'patient');
  let attempts = 0;
  await page.route('**/api/v1/auth/revoke-sessions', (route) => {
    attempts += 1;
    if (attempts === 1) return route.fulfill({ status: 503, json: apiError('SERVICE_UNAVAILABLE') });
    endSession();
    return route.fulfill({ json: { status: true } });
  });

  await page.goto('/cuenta');
  await signIn(page);
  const closeAll = page.getByRole('button', { name: 'Cerrar todas las sesiones', exact: true });
  const confirmation = page.getByRole('alertdialog', { name: '¿Cerrar todas las sesiones?' });
  await closeAll.click();
  await expect(confirmation).toContainText('También se cerrará la sesión en este navegador');
  await confirmation.getByRole('button', { name: 'Cancelar' }).click();
  expect(attempts).toBe(0);

  await closeAll.click();
  await confirmation.getByRole('button', { name: 'Confirmar cierre de todas las sesiones' }).click();
  await expect(confirmation.getByRole('alert')).toContainText('No se pudo confirmar el cierre');
  await confirmation.getByRole('button', { name: 'Confirmar cierre de todas las sesiones' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('status')).toHaveText('Tu sesión se cerró.');
  await expect(page.getByRole('link', { name: 'Mi cuenta' })).toHaveCount(0);
  expect(attempts).toBe(2);
});

test('los enlaces legados conservan sus destinos útiles y las rutas desconocidas muestran el 404', async ({ page }) => {
  const destinations = [
    ['/curriculum', '/conocenos'],
    ['/Info#Preguntas', '/conocenos#preguntas-frecuentes'],
    ['/Servicios#Contacto', '/contacto'],
    ['/portafolio', '/servicios'],
    ['/proyecto/agendar', '/servicios'],
    ['/proyecto/no-vigente', '/conocenos'],
    ['/register', '/activar/paciente'],
    ['/expediente', '/login'],
    ['/mostrarExpediente', '/login'],
  ];
  for (const [legacy, current] of destinations) {
    await page.goto(legacy);
    await expect(page).toHaveURL(`${frontendOrigin}${current}`);
  }
  await page.goto('/pagina-no-existe');
  await expect(page.getByRole('heading', { name: 'Página no encontrada' })).toBeVisible();
  await page.getByRole('link', { name: 'Volver al inicio' }).click();
  await expect(page).toHaveURL(/\/inicio$/);
});

test('una sesión expirada y una caída muestran resultados distintos y permiten reintento', async ({ page }) => {
  let session: 'valid' | 'outage' | 'expired' = 'valid';
  await page.route('**/api/v1/me', async (route) => {
    if (session === 'outage') return route.abort('connectionrefused');
    if (session === 'expired') return route.fulfill({ status: 401, json: apiError('UNAUTHENTICATED') });
    return route.fulfill({ json: profile });
  });

  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'No tienes acceso a esta sección' })).toBeVisible();
  session = 'outage';
  await page.reload();
  await expect(page.getByRole('heading', { name: 'No pudimos comprobar tu sesión' })).toBeVisible();
  await expect(page).toHaveURL(/\/admin$/);
  session = 'expired';
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('link', { name: 'Administración' })).toHaveCount(0);
});

test('la recuperación orienta sobre el enlace y retira el código de la URL', async ({ page }) => {
  const token = 'f'.repeat(43);
  await page.route('**/api/v1/auth/request-password-reset', (route) =>
    route.fulfill({ json: { status: true, message: 'Solicitud recibida' } }));
  await page.route('**/api/v1/auth/reset-password', (route) =>
    route.fulfill({ json: { status: true } }));

  await page.goto('/login');
  await page.getByRole('link', { name: 'Olvidé mi contraseña' }).click();
  await expect(page.getByRole('heading', { name: 'Recuperar contraseña' })).toBeVisible();
  const email = page.getByLabel('Correo electrónico');
  await email.fill(profile.email);
  await expect(email).toHaveValue(profile.email);
  await page.getByRole('button', { name: 'Solicitar enlace' }).click();
  await expect(page.getByRole('status')).toContainText('Si existe una cuenta con ese correo');

  await page.goto(`/restablecer?token=${token}`);
  await expect(page).toHaveURL(/\/restablecer$/);
  await expect(page.getByLabel('Código de recuperación')).toHaveValue(token);
  await page.getByLabel('Nueva contraseña', { exact: true }).fill('Nueva-Password-123');
  await page.getByLabel('Confirma la contraseña').fill('Nueva-Password-123');
  await page.getByRole('button', { name: 'Restablecer contraseña' }).click();
  await expect(page.getByRole('status')).toContainText('Inicia sesión con tu nueva contraseña');
  await expect(page.getByLabel('Código de recuperación')).toHaveCount(0);
});

async function fillActivation(page: Page, kind: 'paciente' | 'profesional') {
  await page.getByLabel('Correo electrónico').fill('invitacion@e2e.invalid');
  await page.getByLabel('Nombre(s)').fill('Persona ficticia');
  await page.getByLabel('Apellidos').fill('E2E');
  if (kind === 'paciente') await page.getByLabel('Número de control').fill('E2E-001');
  await page.getByLabel('Código de invitación').fill('f'.repeat(43));
  await page.getByLabel('Contraseña', { exact: true }).fill('Demo-Password-123');
  await page.getByLabel('Confirma la contraseña').fill('Demo-Password-123');
}

for (const [kind, endpoint] of [['paciente', 'patients'], ['profesional', 'staff']] as const) {
  test(`activar ${kind}: rechaza invitación vencida y conserva la entrada`, async ({ page }) => {
    let attempts = 0;
    await page.route(`**/api/v1/${endpoint}/register`, (route) => {
      attempts += 1;
      return attempts === 1
        ? route.fulfill({ status: 403, json: apiError('FORBIDDEN') })
        : route.fulfill({ status: 201, json: { status: true } });
    });
    await page.goto(`/activar/${kind}`);
    await fillActivation(page, kind);
    const submit = page.getByRole('button', { name: 'Activar cuenta' });
    await submit.click();
    await expect(page.getByRole('alert')).toContainText('venció');
    await expect(page.getByLabel('Correo electrónico')).toHaveValue('invitacion@e2e.invalid');
    await submit.click();
    await expect(page.getByRole('status')).toContainText('Tu cuenta está activa');
    expect(attempts).toBe(2);
  });
}
