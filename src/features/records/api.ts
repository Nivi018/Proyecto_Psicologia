import { api } from '@/api/client';

export type PatientAssignment = {
  assignmentId: string;
  patientId: string;
  givenName: string;
  familyName: string;
  controlNumber: string | null;
};

export const clinicalNoteFields = [
  ['consultationReason', 'Motivo de consulta'],
  ['triggers', 'Desencadenantes'],
  ['orientationPlan', 'Plan de orientación'],
  ['followUp', 'Seguimiento'],
] as const;

type ClinicalNote = (typeof clinicalNoteFields)[number][0];

export type ClinicalFields = Record<ClinicalNote, string | null> & {
  sessionCount: number;
};

type RecordSummary = {
  id: string;
  patientId: string;
  version: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ClinicalRecord = RecordSummary & ClinicalFields;

type RecordsList = {
  items: ClinicalRecord[];
  nextCursor: string | null;
};

export const assignmentKey = ['records', 'assignments'] as const;
export const recordListPrefix = (patientId: string) => ['records', 'list', patientId] as const;
export const recordKey = (id: string) => ['records', 'detail', id] as const;

export function getPatientAssignments(signal: AbortSignal) {
  return api<PatientAssignment[]>('/me/assignments', { signal });
}

export async function listPatientRecords(
  patientId: string,
  includeArchived: boolean,
  cursor: string | null,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ patientId, includeArchived: String(includeArchived) });
  if (cursor) params.set('cursor', cursor);
  const page = await api<RecordsList>(`/records?${params}`, { signal });
  return {
    nextCursor: page.nextCursor,
    items: page.items.map(({ id, patientId, version, archivedAt, createdAt, updatedAt }) => ({
      id, patientId, version, archivedAt, createdAt, updatedAt,
    })),
  };
}

export function getRecord(id: string, signal: AbortSignal) {
  return api<ClinicalRecord>(`/records/${encodeURIComponent(id)}`, { signal });
}

export function createRecord(patientId: string, fields: ClinicalFields, signal: AbortSignal) {
  return api<ClinicalRecord>('/records', { method: 'POST', body: { patientId, ...fields }, signal });
}

export function updateRecord(
  id: string,
  version: number,
  fields: Partial<ClinicalFields>,
  signal: AbortSignal,
) {
  return api<ClinicalRecord>(`/records/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { version, ...fields },
    signal,
  });
}

export function archiveRecord(id: string, version: number, signal: AbortSignal) {
  return api<ClinicalRecord>(`/records/${encodeURIComponent(id)}/archive`, {
    method: 'POST',
    body: { version },
    signal,
  });
}

export function hasStatus(error: unknown, ...statuses: number[]) {
  return typeof error === 'object' && error !== null && 'status' in error
    && typeof error.status === 'number' && statuses.includes(error.status);
}

export function accessDenied(error: unknown) {
  return hasStatus(error, 401, 403, 404);
}

export function patientName(patient: PatientAssignment) {
  return `${patient.givenName} ${patient.familyName}`;
}

export const recordDate = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium',
  timeStyle: 'medium',
});
