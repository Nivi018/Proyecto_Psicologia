import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { useRecordAction } from './action';
import {
  accessDenied, archiveRecord, clinicalNoteFields, getPatientAssignments, getRecord, hasStatus,
  patientName, recordDate, recordKey, recordListPrefix, updateRecord, type ClinicalFields, type ClinicalRecord,
  type PatientAssignment,
} from './api';
import { useDraftGuard, type DraftGuard } from './draft';
import { RecordFields } from './form';
import { clinicalFields, recordFormValues, useRecordForm } from './form-state';

type Mode =
  | { kind: 'view' }
  | { kind: 'edit'; base: ClinicalRecord; conflict?: 'detected' | 'reviewed' }
  | { kind: 'archive'; version: number }
  | { kind: 'archive-conflict' };

export function RecordDetail({
  id, patient, onClose, onDenied, draftGuard,
}: {
  id: string;
  patient: PatientAssignment;
  onClose: () => void;
  onDenied: () => void;
  draftGuard: DraftGuard;
}) {
  const client = useQueryClient();
  const detail = useQuery({
    queryKey: recordKey(id),
    queryFn: ({ signal }) => getRecord(id, signal),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const record = detail.data;
  const denied = accessDenied(detail.error) || (record && record.patientId !== patient.patientId);
  const form = useRecordForm();
  const { busy, run } = useRecordAction();
  const [mode, setMode] = useState<Mode>({ kind: 'view' });
  const [feedback, setFeedback] = useState<{ message: string; error: boolean }>();
  const canLeave = useDraftGuard(draftGuard, mode.kind === 'edit' && form.formState.isDirty, busy);

  useEffect(() => {
    if (denied) onDenied();
  }, [denied, onDenied]);

  if (denied) return null;
  if (!record) {
    return (
      <section className="space-y-3 rounded-lg border p-4">
        {detail.isError
          ? <p role="alert">No se pudo consultar el expediente.</p>
          : <p role="status">Cargando expediente…</p>}
        <div className="flex flex-wrap gap-2">
          {detail.isError && <Button onClick={() => void detail.refetch()}>Reintentar</Button>}
          <Button variant="outline" onClick={onClose}>Volver a la lista</Button>
        </div>
      </section>
    );
  }

  function perform(
    action: (signal: AbortSignal) => Promise<void>,
    failureMessage: string,
    onConflict?: () => void,
  ) {
    return run(async (signal) => {
      setFeedback(undefined);
      try {
        await action(signal);
      } catch (error) {
        if (signal.aborted) return;
        if (accessDenied(error)) onDenied();
        else if (onConflict && hasStatus(error, 409)) onConflict();
        else setFeedback({ message: failureMessage, error: true });
      }
    });
  }

  function acceptWrite(updated: ClinicalRecord, message: string) {
    client.setQueryData(recordKey(id), updated);
    void client.invalidateQueries({ queryKey: recordListPrefix(patient.patientId) });
    form.reset();
    setMode({ kind: 'view' });
    setFeedback({ message, error: false });
  }

  const save = form.handleSubmit(async (values) => {
    if (mode.kind !== 'edit' || mode.conflict === 'detected' || mode.base.archivedAt) return;
    const fields = clinicalFields(values);
    const changes: Partial<ClinicalFields> = {};
    if (fields.sessionCount !== mode.base.sessionCount) changes.sessionCount = fields.sessionCount;
    for (const [name] of clinicalNoteFields) {
      if ((fields[name] ?? '') !== (mode.base[name] ?? '')) changes[name] = fields[name];
    }
    if (Object.keys(changes).length === 0) {
      setFeedback({ message: 'No hay cambios clínicos para guardar.', error: false });
      return;
    }
    await perform(async (signal) => {
      const updated = await updateRecord(id, mode.base.version, changes, signal);
      if (!signal.aborted) acceptWrite(updated, 'Cambios guardados.');
    }, 'No se pudo guardar el expediente. Tu borrador se conserva.', () => {
      setMode({ ...mode, conflict: 'detected' });
    });
  });

  function loadCurrent() {
    void perform(async (signal) => {
      const latest = await getRecord(id, signal);
      if (signal.aborted) return;
      if (latest.patientId !== patient.patientId) {
        onDenied();
        return;
      }
      client.setQueryData(recordKey(id), latest);
      void client.invalidateQueries({ queryKey: recordListPrefix(patient.patientId) });
      if (mode.kind !== 'edit') {
        setMode({ kind: 'view' });
        return;
      }

      if (!latest.archivedAt) {
        const draft = form.getValues();
        const previous = recordFormValues(mode.base);
        form.reset(recordFormValues(latest));
        if (!Object.is(draft.sessionCount, previous.sessionCount)) {
          form.setValue('sessionCount', draft.sessionCount, { shouldDirty: true });
        }
        for (const [name] of clinicalNoteFields) {
          if (draft[name] !== previous[name]) form.setValue(name, draft[name], { shouldDirty: true });
        }
      }
      setMode({ kind: 'edit', base: latest, conflict: 'reviewed' });
    }, 'No se pudo cargar la versión actual. Inténtalo de nuevo.');
  }

  function confirmArchive() {
    if (mode.kind !== 'archive') return;
    void perform(async (signal) => {
      const updated = await archiveRecord(id, mode.version, signal);
      if (!signal.aborted) acceptWrite(updated, 'Expediente archivado.');
    }, 'No se pudo archivar el expediente.', () => setMode({ kind: 'archive-conflict' }));
  }

  function downloadPdf() {
    void perform(async (signal) => {
      const { renderRecordPdf } = await import('./pdf');
      if (signal.aborted) return;
      const current = await getRecord(id, signal);
      const assignments = await getPatientAssignments(signal);
      if (signal.aborted) return;
      const assigned = assignments.find(({ patientId }) => patientId === current.patientId);
      if (!assigned || current.patientId !== patient.patientId) {
        onDenied();
        return;
      }
      const blob = await renderRecordPdf(current, assigned);
      if (signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'expediente-clinico.pdf';
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      }
      client.setQueryData(recordKey(id), current);
      setFeedback({ message: `PDF generado con la versión ${current.version}.`, error: false });
    }, 'No se pudo generar el PDF del expediente.');
  }

  function returnToDetail() {
    form.reset();
    setMode({ kind: 'view' });
    setFeedback(undefined);
  }

  return (
    <section className="space-y-4 rounded-lg border p-4 sm:p-6" aria-label="Detalle del expediente">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Expediente clínico de {patientName(patient)}</h2>
          <p className="text-sm text-muted-foreground">
            Versión {record.version} · {record.archivedAt ? 'Archivado' : 'Activo'}
            {' · '}Actualizado el {recordDate.format(new Date(record.updatedAt))}
          </p>
        </div>
        <Button variant="outline" disabled={busy} onClick={() => {
          if (canLeave()) onClose();
        }}>
          Volver a la lista
        </Button>
      </div>
      {feedback && (
        <p className={feedback.error ? 'text-destructive' : undefined} role={feedback.error ? 'alert' : 'status'}>
          {feedback.message}
        </p>
      )}
      {mode.kind !== 'edit' && (
        <div className="space-y-3">
          <h3 className="font-semibold">Notas clínicas</h3>
          <RecordReadout record={record} />
        </div>
      )}
      {mode.kind === 'view' && (
        <div className="flex flex-wrap gap-2">
          {!record.archivedAt && (
            <>
              <Button disabled={busy} onClick={() => {
                form.reset(recordFormValues(record));
                setFeedback(undefined);
                setMode({ kind: 'edit', base: record });
              }}>Editar</Button>
              <Button variant="outline" disabled={busy} onClick={() => {
                setFeedback(undefined);
                setMode({ kind: 'archive', version: record.version });
              }}>Archivar</Button>
            </>
          )}
          <Button variant="secondary" disabled={busy} onClick={downloadPdf}>
            {busy ? 'Generando PDF…' : 'Descargar PDF'}
          </Button>
        </div>
      )}
      {mode.kind === 'edit' && (
        <form className="space-y-4" noValidate onSubmit={save}>
          {mode.conflict === 'detected' && (
            <div className="space-y-2 rounded-md border p-3">
              <p role="alert">El expediente cambió. Tu borrador se conserva. Carga la versión actual antes de guardar.</p>
              <Button type="button" variant="outline" disabled={busy} onClick={loadCurrent}>Cargar versión actual</Button>
            </div>
          )}
          {mode.conflict === 'reviewed' && (
            <div className="space-y-2 rounded-md border p-3">
              <h3 className="font-semibold">Versión guardada: {mode.base.version}</h3>
              <RecordReadout record={mode.base} />
              <p role="status">{mode.base.archivedAt
                ? 'El expediente fue archivado. Puedes consultar tu borrador, pero ya no es posible guardarlo.'
                : 'Conservamos tus cambios en el borrador. Compáralos con la versión guardada antes de volver a guardar.'}</p>
            </div>
          )}
          <h3 className="font-semibold">Editar notas clínicas</h3>
          <RecordFields form={form} readOnly={busy || Boolean(mode.base.archivedAt)} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy || mode.conflict === 'detected' || Boolean(mode.base.archivedAt)}>
              Guardar cambios
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => {
              if (canLeave()) returnToDetail();
            }}>Descartar borrador</Button>
          </div>
        </form>
      )}
      {mode.kind === 'archive' && (
        <div className="space-y-2 border-t pt-4">
          <p>¿Archivar la versión {mode.version}? Podrás consultarla, pero no editarla.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" disabled={busy} onClick={confirmArchive}>Confirmar archivo</Button>
            <Button variant="outline" disabled={busy} onClick={returnToDetail}>Cancelar</Button>
          </div>
        </div>
      )}
      {mode.kind === 'archive-conflict' && (
        <div className="space-y-2 border-t pt-4">
          <p role="alert">El expediente cambió. Carga la versión actual antes de volver a intentar archivarlo.</p>
          <Button variant="outline" disabled={busy} onClick={loadCurrent}>Cargar versión actual</Button>
        </div>
      )}
    </section>
  );
}

function RecordReadout({ record }: { record: ClinicalRecord }) {
  return (
    <dl className="space-y-3">
      <div>
        <dt className="font-medium">Número de sesiones</dt>
        <dd>{record.sessionCount}</dd>
      </div>
      {clinicalNoteFields.map(([name, label]) => (
        <div key={name}>
          <dt className="font-medium">{label}</dt>
          <dd className="whitespace-pre-wrap break-words">{record[name] || 'Sin registrar'}</dd>
        </div>
      ))}
    </dl>
  );
}
