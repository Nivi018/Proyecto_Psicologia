import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { assignmentKey, type ClinicalRecord } from './api';
import { RecordsPage } from './pages';

const { renderRecordPdf } = vi.hoisted(() => ({
  renderRecordPdf: vi.fn(() => Promise.resolve(new Blob())),
}));
vi.mock('./pdf', () => ({ renderRecordPdf }));

const assignment = {
  assignmentId: 'assignment-1',
  patientId: 'patient-1',
  givenName: 'Lucía',
  familyName: 'García',
  controlNumber: '12345',
};
const initialRecord: ClinicalRecord = {
  id: 'd5e49eed-313b-49e0-8865-bcb699a4c695',
  patientId: assignment.patientId,
  version: 2,
  sessionCount: 1,
  consultationReason: 'Texto inicial',
  triggers: null,
  orientationPlan: null,
  followUp: null,
  createdAt: '2026-01-01T12:00:00Z',
  updatedAt: '2026-01-01T12:00:00Z',
  archivedAt: null,
};
const anotherAssignment = {
  ...assignment,
  assignmentId: 'assignment-2',
  patientId: 'patient-2',
  givenName: 'Jorge',
};
const appointment = {
  id: 'appointment-1',
  title: 'Sesión de orientación',
  startsAt: '2026-01-02T02:30:00Z',
  endsAt: '2026-01-02T03:30:00Z',
  patientId: assignment.patientId,
  clinicianId: 'clinician-1',
  status: 'confirmed',
  sessionNumber: null,
};

function mockServer(initialAssignments = [assignment]) {
  let assignments = initialAssignments;
  let current = { ...initialRecord };
  const writes: unknown[] = [];
  const requests: string[] = [];
  let nextCursor: string | null = null;
  let showAppointments = false;
  vi.stubGlobal('fetch', vi.fn(async (input: string, init: RequestInit) => {
    const url = new URL(input, 'https://app.example');
    const path = url.pathname.replace('/api/v1', '');
    requests.push(`${init.method} ${path}${url.search}`);
    if (path === '/me/assignments') return Response.json(assignments);
    if (path === '/appointments') {
      const offset = Number(url.searchParams.get('offset'));
      const hasAppointments = showAppointments && url.searchParams.get('patientId') === assignment.patientId;
      const items = !hasAppointments ? [] : offset === 0 ? [
        appointment,
        { ...appointment, id: 'other-patient', patientId: anotherAssignment.patientId, sessionNumber: 99 },
      ] : [{ ...appointment, id: 'appointment-2', status: 'cancelled', sessionNumber: 4 }];
      return Response.json({ items, offset, limit: 20, hasMore: hasAppointments && offset === 0 });
    }
    if (path === '/records') {
      const cursor = url.searchParams.get('cursor');
      if (init.method === 'POST') {
        const body = JSON.parse(String(init.body));
        writes.push(body);
        current = { ...initialRecord, ...body, version: 1 };
        return Response.json(current, { status: 201 });
      }
      const visible = !current.archivedAt || url.searchParams.get('includeArchived') === 'true';
      return Response.json({ items: visible && !cursor ? [current] : [], nextCursor: cursor ? null : nextCursor });
    }
    if (path === `/records/${initialRecord.id}` || path === `/records/${initialRecord.id}/archive`) {
      if (init.method === 'GET') return Response.json(current);
      const { version, ...fields } = JSON.parse(String(init.body));
      writes.push({ version, ...fields });
      if (version !== current.version || current.archivedAt) return Response.json({}, { status: 409 });
      current = { ...current, ...fields, version: version + 1 };
      if (path.endsWith('/archive')) current.archivedAt = '2026-01-02T12:00:00Z';
      return Response.json(current);
    }
    return Response.json({}, { status: 404 });
  }));

  const client = new QueryClient();
  const user = userEvent.setup();
  render(<QueryClientProvider client={client}><RecordsPage /></QueryClientProvider>);
  return {
    user,
    client,
    assignments: (value: typeof assignments) => { assignments = value; },
    update: (value: Partial<ClinicalRecord>) => { current = { ...current, ...value }; },
    cursor: (value: string) => { nextCursor = value; },
    showHistory: () => { showAppointments = true; },
    requests,
    writes,
  };
}

async function selectPatient(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByRole('option', { name: 'Lucía García (12345)' });
  await user.selectOptions(screen.getByLabelText('Paciente'), assignment.patientId);
}

async function openRecord(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: /Abrir expediente/ }));
  await screen.findByText('Texto inicial');
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it('muestra el expediente inicial separado de las citas, con paginación y horario de Ciudad de México', async () => {
  const server = mockServer();
  server.update({ version: 1, sessionCount: 0, consultationReason: null });
  server.showHistory();
  await selectPatient(server.user);
  const history = within(screen.getByRole('region', { name: 'Historial de citas' }));
  const confirmed = await history.findByText('Confirmada · Sesión sin número asignado');
  const starts = confirmed.closest('li')?.querySelector('time');
  expect(starts).toHaveAttribute('datetime', '2026-01-02T02:30:00Z');
  expect(starts).toHaveTextContent('1 ene 2026');
  expect(history.queryByText(/Sesión 99/)).not.toBeInTheDocument();
  expect(server.requests).toContain('GET /appointments?limit=20&offset=0&patientId=patient-1');

  await server.user.click(history.getByRole('button', { name: 'Cargar más citas' }));
  expect(await history.findByText('Cancelada · Sesión 4')).toBeVisible();
  expect(history.queryByRole('button', { name: 'Cargar más citas' })).not.toBeInTheDocument();
  expect(server.requests).toContain('GET /appointments?limit=20&offset=20&patientId=patient-1');

  await server.user.click(screen.getByRole('button', { name: /Abrir expediente/ }));
  const detail = within(screen.getByRole('region', { name: 'Detalle del expediente' }));
  expect(await detail.findByRole('heading', { name: 'Notas clínicas' })).toBeVisible();
  expect(detail.getByText('Número de sesiones').nextElementSibling).toHaveTextContent('0');
  await server.user.click(detail.getByRole('button', { name: 'Editar' }));
  expect(detail.getByRole('heading', { name: 'Editar notas clínicas' })).toBeVisible();
  expect(history.getByText('Cancelada · Sesión 4')).toBeVisible();
  expect(server.writes).toEqual([]);
});

it('protege el borrador ante cambios voluntarios y lo retira si se revoca la asignación', async () => {
  const server = mockServer([assignment, anotherAssignment]);
  const confirmDiscard = vi.spyOn(window, 'confirm').mockReturnValue(false);
  await selectPatient(server.user);
  await openRecord(server.user);
  await server.user.click(screen.getByRole('button', { name: 'Editar' }));
  const reason = screen.getByLabelText('Motivo de consulta');
  await server.user.clear(reason);
  await server.user.type(reason, 'Borrador clínico');
  const picker = screen.getByLabelText('Paciente');
  await server.user.selectOptions(picker, anotherAssignment.patientId);
  expect(picker).toHaveValue(assignment.patientId);
  expect(reason).toHaveValue('Borrador clínico');
  await server.user.click(screen.getByRole('button', { name: 'Volver a la lista' }));
  expect(reason).toHaveValue('Borrador clínico');
  const agenda = document.createElement('a');
  agenda.href = '/agenda';
  document.body.append(agenda);
  try {
    expect(agenda.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))).toBe(false);
  } finally {
    agenda.remove();
  }
  expect(reason).toHaveValue('Borrador clínico');
  expect(confirmDiscard).toHaveBeenCalledTimes(3);
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);

  server.assignments([anotherAssignment]);
  await act(async () => {
    await server.client.invalidateQueries({ queryKey: assignmentKey });
  });
  expect(await screen.findByText('La asignación dejó de estar disponible.')).toBeVisible();
  expect(screen.queryByLabelText('Motivo de consulta')).not.toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Historial de citas' })).not.toBeInTheDocument();
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  expect(confirmDiscard).toHaveBeenCalledTimes(3);
});

it('pide confirmar el descarte de una creación solo cuando hay cambios', async () => {
  const server = mockServer();
  const confirmDiscard = vi.spyOn(window, 'confirm').mockReturnValue(false);
  await selectPatient(server.user);
  await server.user.click(await screen.findByRole('button', { name: 'Nuevo expediente' }));
  await server.user.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(confirmDiscard).not.toHaveBeenCalled();

  await server.user.click(screen.getByRole('button', { name: 'Nuevo expediente' }));
  const reason = screen.getByLabelText('Motivo de consulta');
  await server.user.type(reason, 'Creación en curso');
  await server.user.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(reason).toHaveValue('Creación en curso');
  confirmDiscard.mockReturnValue(true);
  await server.user.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(await screen.findByRole('button', { name: 'Nuevo expediente' })).toBeVisible();
  expect(server.writes).toEqual([]);
});

it('conserva el borrador en un 409 y solo guarda tras revisar y confirmar la versión vigente', async () => {
  const server = mockServer();
  await selectPatient(server.user);
  await openRecord(server.user);
  await server.user.click(screen.getByRole('button', { name: 'Editar' }));
  const reason = screen.getByLabelText('Motivo de consulta');
  await server.user.clear(reason);
  await server.user.type(reason, 'Borrador local');
  server.update({ version: 3, consultationReason: 'Texto remoto', followUp: 'Seguimiento remoto' });
  await server.user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Tu borrador se conserva');
  expect(reason).toHaveValue('Borrador local');
  expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
  expect(server.writes).toEqual([{ version: 2, consultationReason: 'Borrador local' }]);

  await server.user.click(screen.getByRole('button', { name: 'Cargar versión actual' }));
  expect(await screen.findByText('Texto remoto')).toBeVisible();
  expect(reason).toHaveValue('Borrador local');
  expect(screen.getByLabelText('Seguimiento')).toHaveValue('Seguimiento remoto');
  expect(server.writes).toHaveLength(1);
  await server.user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect(await screen.findByText('Cambios guardados.')).toBeVisible();
  expect(server.writes[1]).toEqual({ version: 3, consultationReason: 'Borrador local' });
});

it('crea, pagina, archiva con la versión y vuelve a mostrar el expediente al incluir archivados', async () => {
  const server = mockServer();
  server.cursor(initialRecord.id);
  await selectPatient(server.user);
  await server.user.click(await screen.findByRole('button', { name: 'Cargar más' }));
  await waitFor(() => expect(server.requests).toContain(
    `GET /records?patientId=patient-1&includeArchived=false&cursor=${initialRecord.id}`,
  ));
  await server.user.click(screen.getByRole('button', { name: 'Nuevo expediente' }));
  await server.user.click(screen.getByRole('button', { name: 'Crear expediente' }));
  await server.user.click(await screen.findByRole('button', { name: 'Archivar' }));
  await server.user.click(screen.getByRole('button', { name: 'Confirmar archivo' }));
  await screen.findByText('Expediente archivado.');
  expect(server.writes).toEqual([
    { patientId: 'patient-1', sessionCount: 0, consultationReason: null, triggers: null, orientationPlan: null, followUp: null },
    { version: 1 },
  ]);
  await server.user.click(screen.getByRole('button', { name: 'Volver a la lista' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: /Abrir expediente/ })).not.toBeInTheDocument());
  await server.user.click(screen.getByLabelText('Incluir archivados'));
  await server.user.click(await screen.findByRole('button', { name: /Abrir expediente/ }));
  expect(await screen.findByText(/Versión 2 · Archivado/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
});

it('prepara el PDF con la lectura fresca y retira el detalle si la asignación se revoca', async () => {
  const server = mockServer();
  vi.stubGlobal('URL', Object.assign(class extends URL {}, {
    createObjectURL: vi.fn(() => 'blob:expediente'),
    revokeObjectURL: vi.fn(),
  }));
  const downloads: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this.download);
  });
  await selectPatient(server.user);
  await openRecord(server.user);
  expect(renderRecordPdf).not.toHaveBeenCalled();
  server.update({ version: 3, consultationReason: 'Texto autorizado vigente' });
  await server.user.click(screen.getByRole('button', { name: 'Descargar PDF' }));
  expect(await screen.findByText('PDF generado con la versión 3.')).toBeVisible();
  expect(server.requests.slice(-2)).toEqual([`GET /records/${initialRecord.id}`, 'GET /me/assignments']);
  expect(renderRecordPdf).toHaveBeenCalledWith(expect.objectContaining({
    version: 3, consultationReason: 'Texto autorizado vigente',
  }), assignment);
  expect(downloads).toEqual(['expediente-clinico.pdf']);

  server.assignments([]);
  await server.user.click(screen.getByRole('button', { name: 'Descargar PDF' }));
  expect(await screen.findByText('El expediente ya no está disponible. Verifica las asignaciones vigentes.')).toBeVisible();
  expect(screen.queryByText('Texto autorizado vigente')).not.toBeInTheDocument();
  expect(renderRecordPdf).toHaveBeenCalledTimes(1);
  await act(async () => {
    await waitFor(() => expect(server.client.getQueryData(['records', 'detail', initialRecord.id])).toBeUndefined());
  });
});
