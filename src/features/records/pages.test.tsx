import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { ClinicalRecord } from './api';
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

function mockServer() {
  let assignments = [assignment];
  let current = { ...initialRecord };
  const writes: unknown[] = [];
  const requests: string[] = [];
  let nextCursor: string | null = null;
  vi.stubGlobal('fetch', vi.fn(async (input: string, init: RequestInit) => {
    const url = new URL(input, 'https://app.example');
    const path = url.pathname.replace('/api/v1', '');
    requests.push(`${init.method} ${path}${url.search}`);
    if (path === '/me/assignments') return Response.json(assignments);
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
