import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { useRecordAction } from './action';
import { AppointmentHistory } from './appointment-history';
import {
  accessDenied, assignmentKey, createRecord, getPatientAssignments, listPatientRecords, patientName,
  recordDate, recordListPrefix, type PatientAssignment,
} from './api';
import { RecordDetail } from './detail';
import { useDraftGuard, type DraftGuard } from './draft';
import { RecordFields } from './form';
import { clinicalFields, useRecordForm } from './form-state';

export function RecordsPage({ initialPatientId = '' }: { initialPatientId?: string }) {
  const pickerId = useId();
  const draftGuard = useRef<(() => boolean) | null>(null);
  const [patientId, setPatientId] = useState(initialPatientId);
  const [notice, setNotice] = useState('');
  const assignments = useQuery({
    queryKey: assignmentKey,
    queryFn: ({ signal }) => getPatientAssignments(signal),
    gcTime: 0,
    retry: false,
    refetchInterval: 30_000,
    refetchOnWindowFocus: 'always',
  });
  const { data, error, isFetching, isPending, refetch } = assignments;
  const canUseAssignments = !accessDenied(error);
  const patient = canUseAssignments ? data?.find((item) => item.patientId === patientId) : undefined;
  const assignmentLost = Boolean(patientId) && (!canUseAssignments || (data !== undefined && !patient));

  const closeOnDenial = useCallback(() => {
    setPatientId('');
    setNotice('El expediente ya no está disponible. Verifica las asignaciones vigentes.');
    void refetch();
  }, [refetch]);

  if (assignmentLost) {
    setPatientId('');
    setNotice('La asignación dejó de estar disponible.');
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Expedientes clínicos</h1>
        <p className="text-muted-foreground">
          Selecciona un paciente asignado para abrir su expediente y consultar sus citas.
        </p>
      </header>
      {notice && <p role="alert">{notice}</p>}
      {isPending && <p role="status">Cargando asignaciones…</p>}
      {error && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert">{canUseAssignments
            ? 'No se pudieron verificar las asignaciones.'
            : 'No tienes acceso a los expedientes clínicos.'}</p>
          <Button variant="outline" disabled={isFetching} onClick={() => void refetch()}>Reintentar</Button>
        </div>
      )}
      {canUseAssignments && data && (
        data.length === 0 ? <p>No tienes pacientes asignados.</p> : (
          <div className="space-y-2">
            <Label htmlFor={pickerId}>Paciente</Label>
            <select
              id={pickerId}
              className="block w-full rounded-md border bg-background px-3 py-2 text-sm sm:max-w-md"
              value={patient?.patientId ?? ''}
              disabled={!patient && isFetching}
              onChange={(event) => {
                if (draftGuard.current?.() === false) return;
                setPatientId(event.currentTarget.value);
                setNotice('');
              }}
            >
              <option value="">Selecciona un paciente</option>
              {data.map((item) => (
                <option key={item.assignmentId} value={item.patientId}>
                  {patientName(item)}{item.controlNumber ? ` (${item.controlNumber})` : ''}
                </option>
              ))}
            </select>
          </div>
        )
      )}
      {patient && (
        <div key={patient.assignmentId} className="space-y-6">
          <PatientRecords patient={patient} onDenied={closeOnDenial} draftGuard={draftGuard} />
          <AppointmentHistory patientId={patient.patientId} onDenied={closeOnDenial} />
        </div>
      )}
    </div>
  );
}

function PatientRecords({ patient, onDenied, draftGuard }: {
  patient: PatientAssignment;
  onDenied: () => void;
  draftGuard: DraftGuard;
}) {
  const client = useQueryClient();
  const [includeArchived, setIncludeArchived] = useState(false);
  const [screen, setScreen] = useState<{ kind: 'list' | 'create' } | { kind: 'detail'; id: string }>({ kind: 'list' });
  const listPrefix = recordListPrefix(patient.patientId);
  const records = useInfiniteQuery({
    queryKey: [...listPrefix, includeArchived],
    queryFn: ({ pageParam, signal }) => listPatientRecords(patient.patientId, includeArchived, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: ({ nextCursor }) => nextCursor ?? undefined,
    gcTime: 0,
    retry: false,
  });
  const denied = accessDenied(records.error);
  useEffect(() => {
    if (denied) onDenied();
  }, [denied, onDenied]);

  if (denied) return null;
  if (screen.kind === 'detail') {
    return (
      <RecordDetail
        id={screen.id}
        patient={patient}
        onDenied={onDenied}
        onClose={() => setScreen({ kind: 'list' })}
        draftGuard={draftGuard}
      />
    );
  }
  if (screen.kind === 'create') {
    return (
      <CreateRecordForm
        patient={patient}
        onDenied={onDenied}
        onCancel={() => setScreen({ kind: 'list' })}
        draftGuard={draftGuard}
        onCreated={(id) => {
          void client.invalidateQueries({ queryKey: listPrefix });
          setScreen({ kind: 'detail', id });
        }}
      />
    );
  }

  const items = records.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <section className="space-y-4" aria-label="Lista de expedientes">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Expedientes de {patientName(patient)}</h2>
          <p className="text-sm text-muted-foreground">
            Aquí aparece el expediente que se abre con la primera asignación. Abre un expediente activo para editar sus notas clínicas.
          </p>
        </div>
        <Button onClick={() => setScreen({ kind: 'create' })}>Nuevo expediente</Button>
      </div>
      <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={includeArchived}
          onChange={(event) => setIncludeArchived(event.currentTarget.checked)}
          className="size-4"
        />
        Incluir archivados
      </label>
      {records.isPending && <p role="status">Cargando expedientes…</p>}
      {records.isError && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert">{records.isFetchNextPageError
            ? 'No se pudo cargar la siguiente página.'
            : 'No se pudo actualizar la lista de expedientes.'}</p>
          {!records.isFetchNextPageError && (
            <Button variant="outline" disabled={records.isFetching} onClick={() => void records.refetch()}>Reintentar</Button>
          )}
        </div>
      )}
      {records.isSuccess && items.length === 0 && (
        <div className="space-y-1">
          <p>No hay expedientes con este filtro.</p>
          {!includeArchived && <p className="text-sm text-muted-foreground">Puedes incluir los archivados o crear un expediente.</p>}
        </div>
      )}
      {items.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {items.map((record) => (
            <li key={record.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <p className="font-medium">Creado el {recordDate.format(new Date(record.createdAt))}</p>
                <p className="text-sm text-muted-foreground">
                  Versión {record.version} · {record.archivedAt ? 'Archivado' : 'Activo'}
                </p>
              </div>
              <Button
                variant="outline"
                aria-label={`Abrir expediente creado el ${recordDate.format(new Date(record.createdAt))}`}
                onClick={() => setScreen({ kind: 'detail', id: record.id })}
              >
                Abrir expediente
              </Button>
            </li>
          ))}
        </ul>
      )}
      {records.hasNextPage && (
        <Button variant="outline" disabled={records.isFetching} onClick={() => void records.fetchNextPage()}>
          {records.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
        </Button>
      )}
    </section>
  );
}

function CreateRecordForm({
  patient, onDenied, onCancel, onCreated, draftGuard,
}: {
  patient: PatientAssignment;
  onDenied: () => void;
  onCancel: () => void;
  onCreated: (id: string) => void;
  draftGuard: DraftGuard;
}) {
  const form = useRecordForm();
  const { busy, run } = useRecordAction();
  const canLeave = useDraftGuard(draftGuard, form.formState.isDirty, busy);
  const [failed, setFailed] = useState(false);
  const submit = form.handleSubmit((values) => run(async (signal) => {
    setFailed(false);
    try {
      const created = await createRecord(patient.patientId, clinicalFields(values), signal);
      if (!signal.aborted) onCreated(created.id);
    } catch (error) {
      if (signal.aborted) return;
      if (accessDenied(error)) onDenied();
      else setFailed(true);
    }
  }));

  return (
    <section className="space-y-4 rounded-lg border p-4 sm:p-6">
      <h2 className="text-xl font-semibold">Nuevo expediente de {patientName(patient)}</h2>
      {failed && <p role="alert" className="text-destructive">No se pudo confirmar la creación. Tu borrador se conserva.</p>}
      <form className="space-y-4" noValidate onSubmit={submit}>
        <RecordFields form={form} readOnly={busy} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy}>{busy ? 'Creando…' : 'Crear expediente'}</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => {
            if (canLeave()) onCancel();
          }}>Cancelar</Button>
        </div>
      </form>
    </section>
  );
}
