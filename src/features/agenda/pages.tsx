import { lazy, Suspense, useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DateTime } from "luxon";
import { Button } from "@/components/ui/button";
import {
  agendaError, appointmentKey, assignmentKey, getAppointments, getAssignments, saveAppointment,
  type AgendaRole, type Appointment, type AppointmentChange, type AppointmentStatus, type Assignment,
} from "./api";
import { AgendaField, AgendaSelect, AppointmentEditor, AppointmentRequestDialog, type Editor } from "./appointment-form";
import type { CalendarRange, CalendarView } from "./calendar";
import { agendaDateTime, overlapsRange } from "./dates";
import { assignmentName, statusLabels, visibleTitle } from "./labels";

type ManageAction = Exclude<AppointmentChange["type"], "request">;
type AgendaView = CalendarView | "list";

const AppointmentCalendar = lazy(() => import("./calendar"));
const agendaViews = [
  { id: "timeGridWeek", label: "Semana" },
  { id: "timeGridDay", label: "Día" },
  { id: "dayGridMonth", label: "Mes" },
  { id: "list", label: "Lista" },
] as const satisfies readonly { id: AgendaView; label: string }[];

const actionLabels: Record<ManageAction, string> = {
  confirm: "Confirmar",
  edit: "Editar",
  reschedule: "Reprogramar",
  cancel: "Cancelar cita",
};

const successMessages = {
  request: "Solicitud registrada.",
  confirm: "Cita confirmada.",
  edit: "Cambios guardados.",
  reschedule: "Cita reprogramada.",
  cancel: "Cita cancelada.",
};

function counterpartId(assignment: Assignment) {
  return "clinicianId" in assignment ? assignment.clinicianId : assignment.patientId;
}

function AppointmentRow({ appointment, role, assignment, onManage, editorOpen }: {
  appointment: Appointment;
  role: AgendaRole;
  assignment: Assignment | undefined;
  onManage: (event: MouseEvent<HTMLButtonElement>, editor: Editor) => void;
  editorOpen: boolean;
}) {
  const titleId = useId();
  const starts = agendaDateTime(appointment.startsAt);
  const ends = agendaDateTime(appointment.endsAt);
  const actions: ManageAction[] = [];
  if (role === "clinician" && assignment && appointment.status !== "cancelled") {
    if (appointment.status === "requested") actions.push("confirm");
    actions.push("edit", "reschedule", "cancel");
  }

  return (
    <li
      id={`agenda-appointment-${appointment.id}`}
      tabIndex={-1}
      aria-labelledby={titleId}
      className="grid scroll-m-4 gap-2 rounded-md border p-3 focus-visible:outline-2 focus-visible:outline-primary"
    >
      <h3 id={titleId} className="font-semibold">{visibleTitle(appointment.title)} · Sesión {appointment.sessionNumber}</h3>
      <p className="text-sm">
        <time dateTime={appointment.startsAt}>{starts.toLocaleString(DateTime.DATETIME_MED)}</time>
        {" — "}
        <time dateTime={appointment.endsAt}>
          {ends.toLocaleString(starts.hasSame(ends, "day") ? DateTime.TIME_SIMPLE : DateTime.DATETIME_MED)}
        </time>
      </p>
      <p className="text-sm">Estado: <strong>{statusLabels[appointment.status]}</strong></p>
      {assignment && (
        <p className="text-sm">{role === "patient" ? "Profesional" : "Paciente"}: {assignmentName(assignment)}</p>
      )}
      {actions.length > 0 && (
        <div role="group" aria-labelledby={titleId} className="flex flex-wrap gap-2">
          {actions.map((type) => (
            <Button
              key={type}
              type="button"
              size="sm"
              variant="outline"
              disabled={editorOpen}
              onClick={(event) => onManage(event, { type, appointment })}
            >
              {actionLabels[type]}
            </Button>
          ))}
        </div>
      )}
    </li>
  );
}

function Agenda({ role }: { role: AgendaRole }) {
  const [view, setView] = useState<AgendaView>(role === "patient" ? "list" : "timeGridWeek");
  const [range, setRange] = useState<CalendarRange>();
  const [includePast, setIncludePast] = useState(role === "clinician");
  const [now, setNow] = useState(() => Date.now());
  const [status, setStatus] = useState<AppointmentStatus | "">("");
  const [counterpart, setCounterpart] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [success, setSuccess] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const assignments = useQuery({
    queryKey: [...assignmentKey, role],
    queryFn: ({ signal }) => getAssignments(signal),
  });
  const activeAssignments = assignments.data ?? [];
  const byCounterpart = new Map(activeAssignments.map((assignment) => [counterpartId(assignment), assignment]));
  const selectedCounterpart = byCounterpart.has(counterpart) ? counterpart : "";
  const clinicians = activeAssignments.filter((assignment) => "clinicianId" in assignment);
  const canRequest = role === "patient" && clinicians.length > 0;
  const patientId = role === "clinician" ? selectedCounterpart : "";

  const appointments = useInfiniteQuery({
    queryKey: [...appointmentKey, role, { status, patientId }],
    queryFn: ({ pageParam, signal }) => getAppointments({ offset: pageParam, status, patientId }, signal),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => lastPage.hasMore ? lastPage.offset + lastPage.limit : undefined,
  });

  function refreshQueries() {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: appointmentKey }),
      queryClient.invalidateQueries({ queryKey: assignmentKey }),
    ]);
  }

  const mutation = useMutation({
    mutationFn: saveAppointment,
    onSuccess: refreshQueries,
    onError: (error) => {
      if (typeof error === "object" && error !== null && "status" in error
          && (error.status === 403 || error.status === 404 || error.status === 409)) {
        void refreshQueries();
      }
    },
  });

  function openEditor(next: Editor, source: HTMLElement | null) {
    trigger.current = source;
    mutation.reset();
    setSuccess("");
    setEditor(next);
  }

  function closeEditor() {
    setEditor(null);
    mutation.reset();
    if (editor?.type !== "request") requestAnimationFrame(restoreFocus);
  }

  function restoreFocus() {
    const previous = trigger.current;
    if (previous?.isConnected && !previous.matches(":disabled")) previous.focus();
    else heading.current?.focus();
  }

  async function submit(change: AppointmentChange) {
    try {
      await mutation.mutateAsync(change);
    } catch {
      // Keep the editor mounted with the entered values and show the mutation error.
      return;
    }
    setSuccess(successMessages[change.type]);
    closeEditor();
  }

  const loaded = appointments.data?.pages.flatMap(({ items }) => items) ?? [];
  const unique = [...new Map(loaded.map((appointment) => [appointment.id, appointment])).values()];
  const filtered = role === "patient" && selectedCounterpart
    ? unique.filter(({ clinicianId }) => clinicianId === selectedCounterpart)
    : unique;
  const rows = view === "list"
    ? filtered.filter(({ endsAt }) => includePast || Date.parse(endsAt) > now)
    : range ? filtered.filter(({ startsAt, endsAt }) => overlapsRange(startsAt, endsAt, range)) : [];
  const lastLoaded = loaded.at(-1);
  const rangeCovered = lastLoaded && range && Date.parse(lastLoaded.startsAt) >= range.end;
  const moreForView = appointments.hasNextPage && (view === "list" || !rangeCovered);
  const listLabel = view === "list"
    ? includePast ? "Citas" : "Próximas citas"
    : "Citas del periodo visible";
  const editorProps = {
    submit,
    pending: mutation.isPending,
    error: mutation.isError ? agendaError(mutation.error) : null,
    close: closeEditor,
  };

  return (
    <section className="mx-auto grid w-full min-w-0 max-w-6xl gap-5 px-4 py-6">
      <header className="grid gap-2">
        <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold">Agenda</h1>
        <p className="text-sm text-muted-foreground">Horario de Ciudad de México. La agenda muestra tus citas y conserva el historial de cancelaciones.</p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={appointments.isFetching || assignments.isFetching || mutation.isPending}
            onClick={() => void refreshQueries()}
          >
            Actualizar agenda
          </Button>
          {canRequest && (
            <Button type="button" aria-haspopup="dialog" onClick={(event) => openEditor({ type: "request" }, event.currentTarget)}>
              Solicitar cita
            </Button>
          )}
        </div>
        {assignments.isPending && <p role="status" className="text-sm">Cargando asignaciones…</p>}
        {assignments.isError && <p role="alert" className="text-sm text-destructive">No se pudieron actualizar las asignaciones.</p>}
        {role === "patient" && assignments.isSuccess && clinicians.length === 0 && (
          <p className="text-sm">No tienes profesionales asignados para solicitar una cita.</p>
        )}
      </header>

      <p role="status" className="text-sm empty:hidden">{success}</p>
      {editor?.type === "request" ? (
        <AppointmentRequestDialog
          {...editorProps}
          date={editor.date}
          clinicians={clinicians}
          restoreFocus={restoreFocus}
        />
      ) : editor && (
        <AppointmentEditor {...editorProps} editor={editor} />
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <AgendaField label="Estado">
          {(props) => (
            <AgendaSelect {...props} value={status} onChange={(event) => setStatus(event.target.value as AppointmentStatus | "")}>
              <option value="">Todos los estados</option>
              {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </AgendaSelect>
          )}
        </AgendaField>
        {activeAssignments.length > 0 && (
          <AgendaField label={role === "patient" ? "Profesional asignado" : "Paciente asignado"}>
            {(props) => (
              <AgendaSelect {...props} value={selectedCounterpart} onChange={(event) => setCounterpart(event.target.value)}>
                <option value="">Todas las citas propias</option>
                {activeAssignments.map((assignment) => (
                  <option key={assignment.assignmentId} value={counterpartId(assignment)}>{assignmentName(assignment)}</option>
                ))}
              </AgendaSelect>
            )}
          </AgendaField>
        )}
      </div>

      <div role="group" aria-label="Vista de la agenda" className="flex flex-wrap gap-2">
        {agendaViews.filter(({ id }) => role === "clinician" || id === "dayGridMonth" || id === "list").map(({ id, label }) => (
          <Button key={id} type="button" variant={view === id ? "default" : "outline"} aria-pressed={view === id} onClick={() => setView(id)}>
            {label}
          </Button>
        ))}
      </div>
      {view === "list" && (
        <label className="flex w-fit items-center gap-2 text-sm">
          <input type="checkbox" checked={includePast} onChange={(event) => setIncludePast(event.currentTarget.checked)} />
          Incluir citas pasadas
        </label>
      )}

      {appointments.isPending && <p role="status">Cargando citas…</p>}
      {appointments.isError && (
        <p role="alert" className="text-destructive">
          {appointments.isFetchNextPageError ? "No se pudieron cargar más citas." : "No se pudieron actualizar las citas."}
          {" "}{agendaError(appointments.error)}
        </p>
      )}
      {view !== "list" && (
        <Suspense fallback={<p role="status">Cargando calendario…</p>}>
          <AppointmentCalendar
            key={view}
            view={view}
            date={range?.date}
            appointments={rows}
            onRangeChange={(next) => setRange((previous) => (
              previous?.start === next.start && previous.end === next.end && previous.date === next.date ? previous : next
            ))}
            onRequestDate={canRequest && view === "dayGridMonth"
              ? (date, source) => openEditor({ type: "request", date }, source)
              : undefined}
            onAppointment={(id) => {
              const row = document.getElementById(`agenda-appointment-${id}`);
              row?.focus({ preventScroll: true });
              row?.scrollIntoView({ block: "nearest" });
            }}
          />
        </Suspense>
      )}
      {appointments.data && (
        <div className="grid gap-3">
          <h2 className="text-lg font-semibold" aria-live="polite">{listLabel}</h2>
          {rows.length > 0 ? (
            <ul className="grid gap-2">
              {rows.map((appointment) => (
                <AppointmentRow
                  key={appointment.id}
                  appointment={appointment}
                  role={role}
                  assignment={byCounterpart.get(role === "patient" ? appointment.clinicianId : appointment.patientId)}
                  editorOpen={editor !== null}
                  onManage={(event, next) => openEditor(next, event.currentTarget)}
                />
              ))}
            </ul>
          ) : <p>{moreForView ? "No hay citas para esta vista en las páginas cargadas." : "No hay citas para esta vista."}</p>}
          {moreForView && (
            <>
              <p className="text-sm text-muted-foreground">Hay más páginas por consultar. Las citas visibles corresponden a las páginas cargadas.</p>
              <Button
                type="button"
                variant="outline"
                className="justify-self-start"
                disabled={appointments.isFetching}
                onClick={() => void appointments.fetchNextPage()}
              >
                {appointments.isFetchingNextPage ? "Cargando más citas…" : "Cargar más citas"}
              </Button>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export function AgendaPage({ role }: { role: "patient" | "clinician" }) {
  return <Agenda key={role} role={role} />;
}
