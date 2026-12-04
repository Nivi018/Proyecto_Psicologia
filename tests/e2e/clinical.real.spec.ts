import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, type Locator, type Page } from '@playwright/test';
import { DateTime } from 'luxon';
import { backendOrigin, frontendOrigin } from './environment';
import { outboxFiles, privateOutbox, privateRequest, requireStatus, test } from './isolated-fixture';

async function fillPrivate(input: Locator, value: string) {
  try {
    await input.fill(value);
  } catch {
    throw new Error('No se pudo completar un campo de credenciales E2E.');
  }
}

async function login(page: Page, credentials: { email: string; password: string }) {
  // Un cierre desde una ruta protegida puede dejar un destino de retorno en /login.
  await page.goto('/inicio');
  await page.goto('/login');
  await fillPrivate(page.getByLabel('Correo electrónico'), credentials.email);
  await fillPrivate(page.getByLabel('Contraseña', { exact: true }), credentials.password);
  const signedIn = page.waitForResponse((response) =>
    new URL(response.url()).pathname === '/api/v1/auth/sign-in/email' && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  expect((await signedIn).status(), 'Estado HTTP del inicio de sesión').toBe(200);
  await expect(page.getByRole('heading', { name: 'Mi cuenta' })).toBeVisible();
  await expect(page.getByText('Sesión actual', { exact: true })).toBeVisible();
  const hasHttpOnlySession = (await page.context().cookies()).some(({ name, httpOnly }) =>
    name.endsWith('session_token') && httpOnly);
  expect(hasHttpOnlySession, 'La cookie de sesión es HttpOnly').toBe(true);
}

async function logout(page: Page) {
  await page.getByRole('navigation', { name: 'Cuenta' }).getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByRole('navigation', { name: 'Cuenta' }).getByRole('link', { name: 'Iniciar sesión' })).toBeVisible();
}

const origin = { headers: { Origin: frontendOrigin }, maxRedirects: 0 };
test('tres roles: agenda propia, conflicto, expediente versionado y revocación', async ({ page, world }) => {
  test.setTimeout(120_000);
  const { admin, adminApi, patient, clinician, otherClinician } = world;
  const day = DateTime.now().setZone('America/Mexico_City').plus({ days: 3 }).startOf('day');
  const slot = (hour: number) => day.set({ hour });
  const local = (hour: number) => slot(hour).toFormat("yyyy-MM-dd'T'HH:mm");
  const start = local(10);
  const end = local(11);
  const reason = 'Motivo completamente ficticio para Playwright.';
  let appointmentId = '';
  let recordId = '';

  await test.step('El paciente solicita una cita y no puede gestionarla ni acceder al contenido clínico', async () => {
    await login(page, patient);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Mi cuenta' })).toBeVisible();
    await page.goto('/agenda');
    await page.getByRole('button', { name: 'Lista', exact: true }).click();
    await page.getByRole('button', { name: 'Solicitar cita' }).click();
    const requestForm = page.getByRole('dialog', { name: 'Solicitar cita' });
    const professionals = requestForm.getByLabel('Profesional', { exact: true });
    await expect(professionals.getByRole('option')).toHaveCount(2);
    await professionals.selectOption(clinician.id);
    await requestForm.getByLabel('Inicio', { exact: true }).fill(start);
    await requestForm.getByLabel('Fin', { exact: true }).fill(end);
    await requestForm.getByLabel('Número de sesión').fill('17');
    const createResponse = page.waitForResponse((response) =>
      new URL(response.url()).pathname === '/api/v1/appointments' && response.request().method() === 'POST');
    await requestForm.getByRole('button', { name: 'Enviar solicitud' }).click();
    const created = await createResponse;
    expect(created.status()).toBe(201);
    const appointment = await created.json() as { id: string; startsAt: string };
    appointmentId = appointment.id;
    expect(appointment.startsAt).toBe(slot(10).toUTC().toISO());
    await expect(page.getByRole('heading', { name: /Sesión 17/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirmar', exact: true })).toHaveCount(0);
    await requireStatus(await page.request.post(`/api/v1/appointments/${appointmentId}/confirm`, origin), 403, 'Denegar confirmación al paciente');
    await requireStatus(await page.request.get('/api/v1/records', origin), 403, 'Denegar expedientes al paciente');
    await requireStatus(await page.request.get('/api/v1/admin/patients', origin), 403, 'Denegar administración al paciente');
    const overlapping = { clinicianId: clinician.id, title: 'Solapamiento ficticio', sessionNumber: 18,
      startsAt: slot(10).toISO(), endsAt: slot(11).toISO() };
    await requireStatus(await page.request.post('/api/v1/appointments', { ...origin, data: {
      ...overlapping, clinicianId: otherClinician.id,
    } }), 403, 'Denegar cita sin asignación');
    await page.getByRole('button', { name: 'Solicitar cita' }).click();
    await requestForm.getByLabel('Inicio', { exact: true }).fill(start);
    await requestForm.getByLabel('Fin', { exact: true }).fill(end);
    await requestForm.getByRole('button', { name: 'Enviar solicitud' }).click();
    await expect(requestForm.getByRole('alert')).toContainText(/horario.+(?:ocupado|solapa)/i);
    await expect(requestForm.getByLabel('Inicio', { exact: true })).toHaveValue(start);
    await expect(requestForm.getByLabel('Fin', { exact: true })).toHaveValue(end);
    await requireStatus(await page.request.post('/api/v1/appointments', { ...origin, data: {
      ...overlapping, title: 'Segunda cita ficticia', startsAt: slot(12).toISO(), endsAt: slot(13).toISO(),
    } }), 201, 'Reservar segundo horario ficticio');
    await page.goto('/expedientes');
    await expect(page.getByRole('heading', { name: 'No tienes acceso a esta sección' })).toBeVisible();
    await logout(page);
  });

  await test.step('El profesional asignado filtra y confirma la cita, y resuelve una edición concurrente', async () => {
    await login(page, clinician);
    await page.goto('/agenda');
    await page.getByRole('button', { name: 'Lista', exact: true }).click();
    await page.getByLabel('Paciente asignado').selectOption(patient.id);
    await page.getByLabel('Estado', { exact: true }).selectOption('confirmed');
    await expect(page.getByText('No hay citas para esta vista.')).toBeVisible();
    await page.getByLabel('Estado', { exact: true }).selectOption('requested');
    const row = page.getByRole('group', { name: /Sesión 17/ });
    await row.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await page.getByRole('region', { name: 'Confirmar cita' }).getByRole('button', { name: 'Confirmar cita' }).click();
    await expect(page.getByText('Cita confirmada.', { exact: true })).toBeVisible();
    await expect(row).toHaveCount(0);
    await page.getByLabel('Estado', { exact: true }).selectOption('confirmed');
    await expect(row).toBeVisible();
    await expect(page.getByRole('button', { name: 'Solicitar cita' })).toHaveCount(0);
    await row.getByRole('button', { name: 'Reprogramar' }).click();
    const reschedule = page.getByRole('region', { name: 'Reprogramar cita' });
    const rescheduleStart = reschedule.getByLabel('Inicio', { exact: true });
    const rescheduleEnd = reschedule.getByLabel('Fin', { exact: true });
    await rescheduleStart.fill(local(12));
    await rescheduleEnd.fill(local(13));
    await reschedule.getByRole('button', { name: 'Guardar nuevo horario' }).click();
    await expect(reschedule.getByRole('alert')).toContainText(/horario.+solapa/i);
    await expect(rescheduleStart).toHaveValue(local(12));
    const original = await page.request.get(`/api/v1/appointments/${appointmentId}`, origin);
    await requireStatus(original, 200, 'Leer horario anterior');
    expect((await original.json()).startsAt).toBe(slot(10).toUTC().toISO());
    await rescheduleStart.fill(local(14));
    await rescheduleEnd.fill(local(15));
    await reschedule.getByRole('button', { name: 'Guardar nuevo horario' }).click();
    await expect(page.getByText('Cita reprogramada.', { exact: true })).toBeVisible();

    await page.goto('/expedientes');
    await page.getByLabel('Paciente', { exact: true }).selectOption(patient.id);
    await page.getByRole('button', { name: 'Nuevo expediente' }).click();
    await page.getByLabel('Motivo de consulta').fill(reason);
    const createResponse = page.waitForResponse((response) =>
      new URL(response.url()).pathname === '/api/v1/records' && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Crear expediente' }).click();
    const created = await createResponse;
    expect(created.status()).toBe(201);
    const record = await created.json() as { id: string; version: number };
    recordId = record.id;
    await expect(page.getByText(reason, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Editar', exact: true }).click();
    await page.getByLabel('Motivo de consulta').fill('Borrador ficticio que debe conservarse.');
    await requireStatus(await page.request.patch(`/api/v1/records/${recordId}`, { ...origin, data: {
      version: record.version, followUp: 'Edición ficticia concurrente.',
    } }), 200, 'Editar expediente desde otra petición');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByRole('alert')).toContainText('Tu borrador se conserva');
    await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
    await page.getByRole('button', { name: 'Cargar versión actual' }).click();
    await expect(page.getByLabel('Motivo de consulta')).toHaveValue('Borrador ficticio que debe conservarse.');
    await expect(page.getByLabel('Seguimiento')).toHaveValue('Edición ficticia concurrente.');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByText('Cambios guardados.', { exact: true })).toBeVisible();

    const downloaded = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Descargar PDF' }).click();
    const pdf = await downloaded;
    expect(pdf.suggestedFilename()).toBe('expediente-clinico.pdf');
    expect((await readFile(await pdf.path())).subarray(0, 5).toString()).toBe('%PDF-');
    await pdf.delete();
    await page.getByRole('button', { name: 'Archivar', exact: true }).click();
    await page.getByRole('button', { name: 'Confirmar archivo' }).click();
    await expect(page.getByText('Expediente archivado.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Volver a la lista' }).click();
    await expect(page.getByText('No hay expedientes con este filtro.')).toBeVisible();
    await page.getByRole('checkbox', { name: 'Incluir archivados' }).check();
    await expect(page.getByRole('button', { name: /Abrir expediente creado/ })).toBeVisible();
    await logout(page);
  });

  await test.step('El profesional sin asignación no ve citas ni expedientes de otro paciente', async () => {
    await login(page, otherClinician);
    await requireStatus(await page.request.get(`/api/v1/records/${recordId}`, origin), 404, 'Ocultar expediente sin asignación');
    await requireStatus(await page.request.get(`/api/v1/appointments/${appointmentId}`, origin), 404, 'Ocultar cita ajena');
    await page.goto('/agenda');
    await expect(page.getByText('No hay citas para esta vista.')).toBeVisible();
    await page.goto('/expedientes');
    await expect(page.getByText('No tienes pacientes asignados.')).toBeVisible();
    await logout(page);
  });

  await test.step('El administrador gestiona asignaciones sin entrar a expedientes', async () => {
    await login(page, admin);
    await page.goto('/admin');
    await expect(page.getByRole('heading', { level: 1, name: 'Administración' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Asignaciones clínicas' })).toBeVisible();
    const assignments = page.getByRole('region', { name: 'Asignaciones clínicas' });
    await assignments.getByLabel('Filtrar por ID de paciente').fill(patient.id);
    await assignments.getByLabel('Filtrar por ID de profesional').fill(otherClinician.id);
    await assignments.getByRole('button', { name: 'Aplicar filtros' }).click();
    await expect(assignments.getByText(/No hay asignaciones en esta página/)).toBeVisible();
    await assignments.getByLabel('Filtrar por ID de profesional').fill(clinician.id);
    await assignments.getByRole('button', { name: 'Aplicar filtros' }).click();
    await assignments.getByRole('button', { name: `Revocar asignación: paciente ${patient.id} y profesional ${clinician.id}` }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Confirmar revocación' }).click();
    await expect(assignments.getByText('Asignación revocada.', { exact: true })).toBeVisible();
    await assignments.getByRole('checkbox', { name: 'Incluir asignaciones revocadas' }).check();
    await assignments.getByRole('button', { name: 'Aplicar filtros' }).click();
    await expect(assignments.getByText('Revocada', { exact: true })).toBeVisible();
    await requireStatus(await page.request.get('/api/v1/records', origin), 403, 'Denegar contenido clínico al administrador');
    await page.goto('/expedientes');
    await expect(page.getByRole('heading', { name: 'No tienes acceso a esta sección' })).toBeVisible();

    await logout(page);
    await login(page, clinician);
    await requireStatus(await page.request.get(`/api/v1/records/${recordId}`, origin), 404, 'Retirar acceso tras revocación');
    await page.goto('/agenda');
    await page.getByRole('button', { name: 'Lista', exact: true }).click();
    await page.getByLabel('Estado', { exact: true }).selectOption('cancelled');
    await expect(page.getByRole('heading', { name: /Sesión 17/ })).toBeVisible();
    await requireStatus(await adminApi.delete(`/api/v1/admin/staff/${clinician.id}/sessions`), 200, 'Revocar sesión del profesional');
    await page.reload();
    await expect(page).toHaveURL(/\/login$/);
  });
});

test('recuperación desde la bandeja local invalida la sesión del paciente de prueba', async ({ page, world, actorApi }) => {
  const directory = await privateOutbox('E2E_RESET_OUTBOX');
  const before = new Set(await outboxFiles(directory));
  await login(page, world.patient);
  await page.goto('/recuperar');
  await fillPrivate(page.getByLabel('Correo electrónico'), world.patient.email);
  await page.getByRole('button', { name: 'Solicitar enlace' }).click();
  await expect(page.getByRole('status')).toContainText('Si existe una cuenta con ese correo');
  let message: string | undefined;
  await expect.poll(async () => {
    const arrivals = (await outboxFiles(directory)).filter((file) => !before.has(file));
    if (arrivals.length === 1) message = (await readFile(join(directory, arrivals[0]), 'utf8')).trim();
    return arrivals.length;
  }).toBe(1);

  const link = new URL(message ?? '', backendOrigin);
  const callback = link.searchParams.get('callbackURL');
  if (link.origin !== backendOrigin || !/^\/api\/v1\/auth\/reset-password\/[A-Za-z0-9_-]+$/.test(link.pathname)
      || callback !== `${frontendOrigin}/restablecer`) {
    throw new Error('La bandeja E2E no devolvió un enlace de recuperación local válido.');
  }
  const redirect = await privateRequest(() => actorApi.get(link.href), 'Validar enlace de recuperación');
  await requireStatus(redirect, 302, 'Validar enlace de recuperación');
  const reset = new URL(redirect.headers().location ?? '', frontendOrigin);
  const token = reset.searchParams.get('token');
  if (reset.origin !== frontendOrigin || reset.pathname !== '/restablecer' || !token) {
    throw new Error('El enlace de recuperación E2E no devolvió un token local.');
  }

  const password = `${randomBytes(20).toString('base64url')}!`;
  await page.goto('/restablecer');
  await fillPrivate(page.getByLabel('Código de recuperación'), token);
  await fillPrivate(page.getByLabel('Nueva contraseña'), password);
  await fillPrivate(page.getByLabel('Confirma la contraseña'), password);
  await page.getByRole('button', { name: 'Restablecer contraseña' }).click();
  await expect(page.getByRole('status')).toContainText('las sesiones anteriores se cerraron');
  await requireStatus(await page.request.get('/api/v1/me', origin), 401, 'Invalidar sesión anterior');
  await login(page, { email: world.patient.email, password });
  await logout(page);
  await requireStatus(await page.request.get('/api/v1/me', origin), 401, 'Confirmar cierre de sesión');
});
