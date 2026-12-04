import { expect, it } from 'vitest';
import { renderRecordPdf } from './pdf';

it('genera un PDF con notas extensas y nombres en español', async () => {
  const blob = await renderRecordPdf({
    id: 'record-1',
    patientId: 'patient-1',
    version: 4,
    sessionCount: 3,
    consultationReason: 'Una línea de información clínica.\n'.repeat(100),
    triggers: null,
    orientationPlan: 'Orientación y seguimiento.',
    followUp: null,
    archivedAt: null,
    createdAt: '2026-01-01T12:00:00Z',
    updatedAt: '2026-01-02T12:00:00Z',
  }, {
    assignmentId: 'assignment-1',
    patientId: 'patient-1',
    givenName: 'Lucía',
    familyName: 'García',
    controlNumber: '12345',
  });

  const header = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob.slice(0, 5));
  });

  expect(blob.type).toBe('application/pdf');
  expect(header).toBe('%PDF-');
});
