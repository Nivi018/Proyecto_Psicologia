import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, type Locator, type Page } from '@playwright/test';
import { DateTime } from 'luxon';
import { backendOrigin, frontendOrigin } from './environment';
import { outboxFiles, privateOutbox, privateRequest, requireStatus, signInApi, test } from './isolated-fixture';

async function fillPrivate(input: Locator, value: string) {
  try {
    await input.fill(value);
  } catch {
    throw new Error('No se pudo completar un campo de credenciales E2E.');
  }
}

async function login(page: Page, credentials: { email: string; password: string }, destination: 'agenda' | 'admin') {
  // Un cierre desde una ruta protegida puede dejar un destino de retorno en /login.
  await page.goto('/inicio');
  await page.goto('/login');
  await fillPrivate(page.getByLabel('Correo electrónico'), credentials.email);
  await fillPrivate(page.getByLabel('Contraseña', { exact: true }), credentials.password);
  const signedIn = page.waitForResponse((response) =>
    new URL(response.url()).pathname === '/api/v1/auth/sign-in/email' && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  expect((await signedIn).status(), 'Estado HTTP del inicio de sesión').toBe(200);
  await expect(page).toHaveURL(`${frontendOrigin}/panel`);
  await expect(page.getByRole('heading', {
    level: 1, name: destination === 'admin' ? 'Administración' : 'Agenda',
  })).toBeVisible();
  const hasHttpOnlySession = (await page.context().cookies()).some(({ name, httpOnly }) =>
    name.endsWith('session_token') && httpOnly);
  expect(hasHttpOnlySession, 'La cookie de sesión es HttpOnly').toBe(true);
}

async function logout(page: Page) {
  await page.getByRole('navigation', { name: 'Cuenta' }).getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByRole('navigation', { name: 'Cuenta' }).getByRole('link', { name: 'Iniciar sesión' })).toBeVisible();
}

const origin = { headers: { Origin: frontendOrigin }, maxRedirects: 0 };
const appointmentsPath = '/api/v1/appointments';

test('tres roles: agenda propia, conflicto, expediente versionado y revocación', async ({ page, world, actorApi }) => {
  test.setTimeout(120_000);
  const { admin, adminApi, patient, clinician, otherClinician } = world;
  const day = DateTime.now().setZone('America/Mexico_City').plus({ days: 3 }).startOf('day');
  const slot = (hour: number) => day.set({ hour });
  const local = (hour: number) => slot(hour).toFormat("yyyy-MM-dd'T'HH:mm");
  const utc = (hour: number) => new Date(slot(hour).toMillis()).toISOString();
  const onlineTitle = 'Sesión de orientación · En línea';
  const inPersonTitle = 'Sesión de orientación · Presencial';
  const draft = 'Borrador ficticio que debe conservarse.';
  const concurrentFollowUp = 'Edición ficticia concurrente.';
  let appointmentId = '';

  const record = await test.step('La asignación ya tiene un expediente inicial antes de solicitar citas', async () => {
    await signInApi(actorApi, clinician);
    const records = await actorApi.get('/api/v1/records', { params: { patientId: patient.id } });
    await requireStatus(records, 200, 'Consultar el expediente inicial');
    const { items } = await records.json() as {
      items: { id: string; patientId: string; consultationReason: string | null; version: number }[];
    };
    expect(items).toHaveLength(1);
    const [initial] = items;
    expect(initial).toMatchObject({ patientId: patient.id, consultationReason: null, version: 1 });
    return initial;
  });
  const recordId = record.id;

  await test.step('El paciente solicita una cita y no puede gestionarla ni acceder al contenido clínico', async () => {
    await login(page, patient, 'agenda');
    await page.getByRole('link', { name: 'Mi cuenta' }).click();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Mi cuenta' })).toBeVisible();
    await expect(page.getByText('Sesión actual', { exact: true })).toBeVisible();
    await page.goto('/agenda');
    await page.getByRole('button', { name: 'Solicitar cita' }).click();
    const requestForm = page.getByRole('dialog', { name: 'Solicitar cita' });
    const professionals = requestForm.getByLabel('Profesional', { exact: true });
    await professionals.selectOption(clinician.id);
    const start = requestForm.getByLabel('Fecha y hora de inicio');
    const end = requestForm.locator('time');
    const modality = requestForm.getByLabel('Modalidad', { exact: true });
    await expect(requestForm.getByLabel('Número de sesión')).toHaveCount(0);
    await expect(requestForm.locator('input[type="datetime-local"]')).toHaveCount(1);

    async function submitRequest(hour: number, title: string, status: number) {
      const responsePromise = page.waitForResponse((response) =>
        new URL(response.url()).pathname === appointmentsPath && response.request().method() === 'POST');
      await requestForm.getByRole('button', { name: 'Enviar solicitud' }).click();
      const response = await responsePromise;
      expect(response.request().postDataJSON()).toEqual({ clinicianId: clinician.id, title, startsAt: utc(hour) });
      expect(response.status()).toBe(status);
      return response;
    }

    await modality.selectOption({ label: 'Presencial' });
    await start.fill(local(10));
    await expect(end).toHaveAttribute('datetime', utc(11));
    const created = await submitRequest(10, inPersonTitle, 201);
    const appointment = await created.json() as { id: string };
    appointmentId = appointment.id;
    expect(appointment).toMatchObject({
      clinicianId: clinician.id, title: inPersonTitle, startsAt: utc(10), endsAt: utc(11),
      status: 'requested', sessionNumber: null,
    });
    await expect(requestForm).toBeHidden();
    const receipt = page.getByRole('region', { name: 'Solicitud registrada' });
    await expect(receipt.getByText('Solicitada', { exact: true })).toBeVisible();
    await expect(receipt).toContainText(/se asignará el número de sesión al confirmar/i);
    const pending = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: /Presencial/ }) });
    await expect(pending.getByText('Solicitada', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirmar', exact: true })).toHaveCount(0);
    await requireStatus(await page.request.post(`${appointmentsPath}/${appointmentId}/confirm`, origin), 403, 'Denegar confirmación al paciente');
    await requireStatus(await page.request.get('/api/v1/records', origin), 403, 'Denegar expedientes al paciente');
    await requireStatus(await page.request.get('/api/v1/admin/patients', origin), 403, 'Denegar administración al paciente');
    await requireStatus(await page.request.post(appointmentsPath, { ...origin, data: {
      clinicianId: otherClinician.id, title: inPersonTitle, startsAt: utc(12),
    } }), 403, 'Denegar cita sin asignación');

    await page.getByRole('button', { name: 'Solicitar cita' }).click();
    await professionals.selectOption(clinician.id);
    await modality.selectOption({ label: 'En línea' });
    await start.fill(local(10));
    await submitRequest(10, onlineTitle, 409);
    await expect(requestForm.getByRole('alert')).toContainText(/horario.+(?:ocupado|solapa)/i);
    await expect(start).toHaveValue(local(10));
    await expect(end).toHaveAttribute('datetime', utc(11));
    await expect(professionals).toHaveValue(clinician.id);
    await expect(modality).toHaveValue('online');
    await start.fill(local(12));
    await expect(end).toHaveAttribute('datetime', utc(13));
    await submitRequest(12, onlineTitle, 201);
    await expect(requestForm).toBeHidden();
    await expect(receipt).toContainText(onlineTitle);
    await page.goto('/expedientes');
    await expect(page.getByRole('heading', { name: 'No tienes acceso a esta sección' })).toBeVisible();
    await logout(page);
  });

  await test.step('El profesional asignado filtra y confirma la cita, y resuelve una edición concurrente', async () => {
    await login(page, clinician, 'agenda');
    await page.getByRole('button', { name: 'Lista', exact: true }).click();
    await page.getByLabel('Paciente asignado').selectOption(patient.id);
    await page.getByLabel('Estado', { exact: true }).selectOption('confirmed');
    await expect(page.getByText('No hay citas para esta vista.')).toBeVisible();
    await page.getByLabel('Estado', { exact: true }).selectOption('requested');
    const row = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: /Presencial/ }) });
    await row.getByRole('button', { name: 'Confirmar', exact: true }).click();
    const confirmationResponse = page.waitForResponse((response) =>
      new URL(response.url()).pathname === `${appointmentsPath}/${appointmentId}/confirm`
      && response.request().method() === 'POST');
    await page.getByRole('region', { name: 'Confirmar cita' }).getByRole('button', { name: 'Confirmar cita' }).click();
    const confirmed = await confirmationResponse;
    expect(confirmed.status()).toBe(200);
    expect(await confirmed.json()).toMatchObject({ id: appointmentId, status: 'confirmed', sessionNumber: 1 });
    await expect(page.getByText('Cita confirmada.', { exact: true })).toBeVisible();
    await expect(row).toHaveCount(0);
    await page.getByLabel('Estado', { exact: true }).selectOption('confirmed');
    await expect(row).toBeVisible();
    await expect(row.getByRole('heading')).toContainText(/Sesión 1\b/);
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
    const original = await page.request.get(`${appointmentsPath}/${appointmentId}`, origin);
    await requireStatus(original, 200, 'Leer horario anterior');
    expect(await original.json()).toMatchObject({ startsAt: utc(10), endsAt: utc(11) });
    await rescheduleStart.fill(local(14));
    await rescheduleEnd.fill(local(15));
    await reschedule.getByRole('button', { name: 'Guardar nuevo horario' }).click();
    await expect(page.getByText('Cita reprogramada.', { exact: true })).toBeVisible();

    const assignment = await adminApi.post('/api/v1/admin/assignments', {
      data: { patientId: patient.id, clinicianId: otherClinician.id },
    });
    await requireStatus(assignment, 201, 'Asignar otro profesional para comprobar el historial');
    const { id: otherAssignmentId } = await assignment.json() as { id: string };
    try {
      await signInApi(actorApi, patient);
      const foreignTitle = 'Sesión de orientación';
      const foreign = await actorApi.post(appointmentsPath, { data: {
        clinicianId: otherClinician.id, title: foreignTitle, startsAt: utc(16),
      } });
      await requireStatus(foreign, 201, 'Crear cita del mismo paciente con otro profesional');
      const { id: foreignAppointmentId } = await foreign.json() as { id: string };
      await signInApi(actorApi, otherClinician);
      await requireStatus(await actorApi.post(`${appointmentsPath}/${foreignAppointmentId}/confirm`),
        200, 'Confirmar la cita del otro profesional');

      await row.getByRole('link', { name: 'Ver expediente' }).click();
      await expect(page.getByLabel('Paciente', { exact: true })).toHaveValue(patient.id);
      await page.getByRole('button', { name: /Abrir expediente/ }).click();
      const history = page.getByRole('region', { name: 'Historial de citas' });
      const ownAppointments = history.getByRole('listitem');
      await expect(ownAppointments).toHaveCount(2);
      await expect(ownAppointments.filter({ hasText: inPersonTitle })).toContainText(/Confirmada.*Sesión 1\b/);
      await expect(ownAppointments.filter({ hasText: onlineTitle })).toContainText(/Solicitada.*sin número asignado/i);
      await expect(history.getByText(foreignTitle, { exact: true })).toHaveCount(0);
    } finally {
      await requireStatus(await adminApi.post(`/api/v1/admin/assignments/${otherAssignmentId}/revoke`),
        200, 'Revocar la asignación temporal del otro profesional');
    }

    await page.getByRole('button', { name: 'Editar', exact: true }).click();
    await expect(page.getByLabel('Motivo de consulta')).toHaveValue('');
    await page.getByLabel('Motivo de consulta').fill(draft);
    page.once('dialog', (dialog) => dialog.dismiss());
    await page.getByRole('navigation', { name: 'Cuenta' }).getByRole('link', { name: 'Agenda' }).click();
    await expect(page).toHaveURL(`${frontendOrigin}/expedientes`);
    await expect(page.getByLabel('Motivo de consulta')).toHaveValue(draft);
    const concurrent = await page.request.patch(`/api/v1/records/${recordId}`, { ...origin, data: {
      version: record.version, followUp: concurrentFollowUp,
    } });
    await requireStatus(concurrent, 200, 'Editar expediente desde otra petición');
    expect(await concurrent.json()).toMatchObject({ id: recordId, version: record.version + 1 });
    const staleResponse = page.waitForResponse((response) =>
      new URL(response.url()).pathname === `/api/v1/records/${recordId}` && response.request().method() === 'PATCH');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    expect((await staleResponse).status()).toBe(409);
    await expect(page.getByRole('alert')).toContainText('Tu borrador se conserva');
    await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
    await page.getByRole('button', { name: 'Cargar versión actual' }).click();
    await expect(page.getByLabel('Motivo de consulta')).toHaveValue(draft);
    await expect(page.getByLabel('Seguimiento')).toHaveValue(concurrentFollowUp);
    const savedResponse = page.waitForResponse((response) =>
      new URL(response.url()).pathname === `/api/v1/records/${recordId}` && response.request().method() === 'PATCH');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    const saved = await savedResponse;
    expect(saved.status()).toBe(200);
    expect(await saved.json()).toMatchObject({
      id: recordId, version: record.version + 2, consultationReason: draft, followUp: concurrentFollowUp,
    });
    await expect(page.getByText('Cambios guardados.', { exact: true })).toBeVisible();
    await expect(page.getByText(draft, { exact: true })).toBeVisible();

    const downloaded = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Descargar PDF' }).click();
    const pdf = await downloaded;
    expect(pdf.suggestedFilename()).toBe('expediente-clinico.pdf');
    expect((await readFile(await pdf.path())).subarray(0, 5).toString()).toBe('%PDF-');
    await pdf.delete();
    await page.getByRole('button', { name: 'Archivar', exact: true }).click();
    const archiveResponse = page.waitForResponse((response) =>
      new URL(response.url()).pathname === `/api/v1/records/${recordId}/archive` && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Confirmar archivo' }).click();
    const archived = await archiveResponse;
    expect(archived.status()).toBe(200);
    expect(archived.request().postDataJSON()).toEqual({ version: record.version + 2 });
    expect(await archived.json()).toMatchObject({ id: recordId, version: record.version + 3 });
    await expect(page.getByText('Expediente archivado.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Volver a la lista' }).click();
    await expect(page.getByText('No hay expedientes con este filtro.')).toBeVisible();
    await page.getByRole('checkbox', { name: 'Incluir archivados' }).check();
    await expect(page.getByRole('button', { name: /Abrir expediente creado/ })).toBeVisible();
    await logout(page);
  });

  await test.step('El profesional sin asignación no ve citas ni expedientes de otro paciente', async () => {
    await login(page, otherClinician, 'agenda');
    await requireStatus(await page.request.get(`/api/v1/records/${recordId}`, origin), 404, 'Ocultar expediente sin asignación');
    await requireStatus(await page.request.get(`${appointmentsPath}/${appointmentId}`, origin), 404, 'Ocultar cita ajena');
    await page.getByRole('button', { name: 'Lista', exact: true }).click();
    await page.getByLabel('Estado', { exact: true }).selectOption('confirmed');
    await expect(page.getByText('No hay citas para esta vista.')).toBeVisible();
    await page.goto('/expedientes');
    await expect(page.getByText('No tienes pacientes asignados.')).toBeVisible();
    await logout(page);
  });

  await test.step('El administrador gestiona asignaciones sin entrar a expedientes', async () => {
    await login(page, admin, 'admin');
    await expect(page.getByRole('heading', { name: 'Asignaciones clínicas' })).toBeVisible();
    const assignments = page.getByRole('region', { name: 'Asignaciones clínicas' });
    await assignments.getByLabel('Filtrar por ID de paciente').fill(patient.id);
    await assignments.getByLabel('Filtrar por ID de profesional').fill(otherClinician.id);
    await assignments.getByRole('button', { name: 'Aplicar filtros' }).click();
    await expect(assignments.getByText(/No hay asignaciones en esta página/)).toBeVisible();
    await assignments.getByLabel('Filtrar por ID de profesional').fill(clinician.id);
    await assignments.getByRole('button', { name: 'Aplicar filtros' }).click();
    await assignments.getByRole('button', { name: /^Revocar asignación:/ }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Confirmar revocación' }).click();
    await expect(assignments.getByRole('status').filter({ hasText: /^Asignación revocada\./ })).toBeVisible();
    await assignments.getByRole('checkbox', { name: 'Incluir asignaciones revocadas' }).check();
    await assignments.getByRole('button', { name: 'Aplicar filtros' }).click();
    await expect(assignments.getByText('Revocada', { exact: true })).toBeVisible();
    await requireStatus(await page.request.get('/api/v1/records', origin), 403, 'Denegar contenido clínico al administrador');
    await page.goto('/expedientes');
    await expect(page.getByRole('heading', { name: 'No tienes acceso a esta sección' })).toBeVisible();

    await logout(page);
    await login(page, clinician, 'agenda');
    await requireStatus(await page.request.get(`/api/v1/records/${recordId}`, origin), 404, 'Retirar acceso tras revocación');
    await page.getByRole('button', { name: 'Lista', exact: true }).click();
    await page.getByLabel('Estado', { exact: true }).selectOption('cancelled');
    const cancelled = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: /Presencial.*Sesión 1\b/ }) });
    await expect(cancelled.getByText('Cancelada', { exact: true })).toBeVisible();
    await requireStatus(await adminApi.delete(`/api/v1/admin/staff/${clinician.id}/sessions`), 200, 'Revocar sesión del profesional');
    await page.reload();
    await expect(page).toHaveURL(/\/login$/);
  });
});

test('una invitación permite activar la cuenta en el navegador y explica el siguiente paso', async ({ page, world }) => {
  const suffix = randomBytes(6).toString('hex');
  const email = `activacion-${suffix}@e2e.invalid`;
  const controlNumber = `ACT-${suffix}`;
  const password = `${randomBytes(20).toString('base64url')}!`;
  const invitation = await world.adminApi.post('/api/v1/admin/patient-invitations', { data: { email, controlNumber } });
  await requireStatus(invitation, 201, 'Emitir invitación para activación en navegador');
  const { token } = await invitation.json() as { token: string };

  await page.goto('/activar/paciente');
  await fillPrivate(page.getByLabel('Correo electrónico'), email);
  await page.getByLabel('Nombre(s)').fill('Cuenta ficticia');
  await page.getByLabel('Apellidos').fill('Playwright');
  await page.getByLabel('Número de control').fill(controlNumber);
  await fillPrivate(page.getByLabel('Código de invitación'), token);
  await fillPrivate(page.getByLabel('Contraseña', { exact: true }), password);
  await fillPrivate(page.getByLabel('Confirma la contraseña'), password);
  const activation = page.waitForResponse((response) =>
    new URL(response.url()).pathname === '/api/v1/patients/register' && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Activar cuenta' }).click();
  expect((await activation).status()).toBe(201);
  await expect(page.getByRole('link', { name: 'Iniciar sesión con mi cuenta' })).toBeVisible();

  await login(page, { email, password }, 'agenda');
  await expect(page.getByText(/No tienes profesionales asignados.*Departamento de Psicología/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Solicitar cita' })).toHaveCount(0);
  await logout(page);
});

test('recuperación desde la bandeja local invalida la sesión del paciente de prueba', async ({ page, world, actorApi }) => {
  const directory = await privateOutbox('E2E_RESET_OUTBOX');
  const before = new Set(await outboxFiles(directory));
  await login(page, world.patient, 'agenda');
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
  await login(page, { email: world.patient.email, password }, 'agenda');
  await logout(page);
  await requireStatus(await page.request.get('/api/v1/me', origin), 401, 'Confirmar cierre de sesión');
});
