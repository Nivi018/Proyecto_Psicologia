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
  for (const path of ['/admin', '/expedientes', '/agenda', '/cuenta']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  }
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
