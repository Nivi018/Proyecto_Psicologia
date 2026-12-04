import { useEffect, useId } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { appointmentKey, getAppointments } from '@/features/agenda/api';
import { AGENDA_ZONE } from '@/features/agenda/dates';
import { statusLabels, visibleTitle } from '@/features/agenda/labels';
import { hasStatus } from './api';

const appointmentDate = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: AGENDA_ZONE,
});

export function AppointmentHistory({ patientId, onDenied }: { patientId: string; onDenied: () => void }) {
  const headingId = useId();
  const history = useInfiniteQuery({
    queryKey: [...appointmentKey, 'record-history', patientId],
    queryFn: async ({ pageParam, signal }) => {
      const page = await getAppointments({ offset: pageParam, status: '', patientId }, signal);
      const items = page.items
        .filter((item) => item.patientId === patientId)
        .map(({ id, title, startsAt, endsAt, status, sessionNumber }) => (
          { id, title, startsAt, endsAt, status, sessionNumber }
        ));
      return { ...page, items };
    },
    initialPageParam: 0,
    getNextPageParam: ({ hasMore, offset, limit }) => hasMore ? offset + limit : undefined,
    gcTime: 0,
    retry: false,
  });
  const denied = hasStatus(history.error, 401, 403);
  useEffect(() => {
    if (denied) onDenied();
  }, [denied, onDenied]);

  if (denied) return null;
  const loaded = history.data?.pages.flatMap((page) => page.items) ?? [];
  const items = [...new Map(loaded.map((appointment) => [appointment.id, appointment])).values()];

  return (
    <section aria-labelledby={headingId} className="space-y-3 rounded-lg border p-4 sm:p-6">
      <div>
        <h2 id={headingId} className="text-xl font-semibold">Historial de citas</h2>
        <p className="text-sm text-muted-foreground">
          Citas de este paciente en tu agenda. Horario de Ciudad de México.
        </p>
      </div>
      {history.isPending && <p role="status">Cargando historial de citas…</p>}
      {history.isError && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert">{history.isFetchNextPageError
            ? 'No se pudo cargar la siguiente página de citas.'
            : 'No se pudo consultar el historial de citas.'}</p>
          {!history.isFetchNextPageError && (
            <Button variant="outline" disabled={history.isFetching} onClick={() => void history.refetch()}>
              Reintentar historial
            </Button>
          )}
        </div>
      )}
      {history.isSuccess && items.length === 0 && <p>No hay citas registradas en tu agenda para este paciente.</p>}
      {items.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {items.map((item) => (
            <li key={item.id} className="space-y-1 p-3 text-sm">
              <p className="font-medium">{visibleTitle(item.title)}</p>
              <p>
                <time dateTime={item.startsAt}>{appointmentDate.format(new Date(item.startsAt))}</time>
                {' — '}
                <time dateTime={item.endsAt}>{appointmentDate.format(new Date(item.endsAt))}</time>
              </p>
              <p>
                {statusLabels[item.status]} · {item.sessionNumber == null
                  ? 'Sesión sin número asignado' : `Sesión ${item.sessionNumber}`}
              </p>
            </li>
          ))}
        </ul>
      )}
      {history.hasNextPage && (
        <Button variant="outline" disabled={history.isFetching} onClick={() => void history.fetchNextPage()}>
          {history.isFetchingNextPage ? 'Cargando citas…' : 'Cargar más citas'}
        </Button>
      )}
    </section>
  );
}
