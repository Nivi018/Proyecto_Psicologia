import { lazy, Suspense, useId, useRef, useState, type MouseEvent } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  agendaError, appointmentKey, assignmentKey, getAppointments, getAssignments, saveAppointment,
  type AgendaRole, type Appointment, type AppointmentChange, type AppointmentFilters, type AppointmentStatus, type Assignment,
} from "./api";
import { AgendaField, AgendaSelect, AppointmentEditor, AppointmentRequestDialog, type Editor } from "./appointment-form";
import { AppointmentSummary } from "./appointment-summary";
import type { CalendarRange, CalendarView } from "./calendar";
import { appointmentTitle, assignmentName, statusLabels } from "./labels";

type ManageAction = Exclude<AppointmentChange["type"], "request">;
type AgendaView = CalendarView | "list" | "pending";

const AppointmentCalendar = lazy(() => import("./calendar"));
const agendaViews = [
  { id: "timeGridWeek", label: "Semana" },
  { id: "timeGridDay", label: "Día" },
  { id: "dayGridMonth", label: "Mes" },
  { id: "list", label: "Lista" },
  { id: "pending", label: "Solicitudes pendientes" },
] as const satisfies readonly { id: AgendaView; label: string }[];

const actionLabels: Record<ManageAction, string> = {
  confirm: "Confirmar",
  edit: "Editar",
  reschedule: "Reprogramar",
  cancel: "Cancelar cita",
};

const successMessages = {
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
  const counterpartLabelId = useId();
  const actions: ManageAction[] = [];
  const canOpenRecord = role === "clinician" && assignment !== undefined && !editorOpen;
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
      <h3 id={titleId} className="font-semibold">{appointmentTitle(appointment)}</h3>
      <AppointmentSummary appointment={appointment} role={role} assignment={assignment} counterpartLabelId={counterpartLabelId} />
      {(actions.length > 0 || canOpenRecord) && (
        <div role="group" aria-labelledby={`${titleId} ${counterpartLabelId}`} className="flex flex-wrap gap-2">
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
          {canOpenRecord && (
            <Button asChild size="sm" variant="outline">
              <Link to="/expedientes" state={{ patientId: appointment.patientId }}>
                Ver expediente
              </Link>
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

function Agenda({ role }: { role: AgendaRole }) {
  const [view, setView] = useState<AgendaView>(role === "patient" ? "list" : "timeGridWeek");
  const [range, setRange] = useState<(CalendarRange & { view: CalendarView })>();
  const [includePast, setIncludePast] = useState(role === "clinician");
  const [upcomingFrom, setUpcomingFrom] = useState(() => new Date().toISOString());
  const [status, setStatus] = useState<AppointmentStatus | "">("");
  const [counterpart, setCounterpart] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [success, setSuccess] = useState("");
  const [requestedAppointment, setRequestedAppointment] = useState<Appointment | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const receiptHeading = useRef<HTMLHeadingElement>(null);
  const focusReceipt = useRef(false);
  const trigger = useRef<HTMLElement | null>(null);
  const queryClient = useQueryClient();

  const assignments = useQuery({
    queryKey: [...assignmentKey, role],
    queryFn: ({ signal }) => getAssignments(signal),
  });
  const activeAssignments = assignments.data ?? [];
  const byCounterpart = new Map(activeAssignments.map((assignment) => [counterpartId(assignment), assignment]));
  const selectedCounterpart = byCounterpart.has(counterpart) ? counterpart : "";
  const clinicians = activeAssignments.filter((assignment) => "clinicianId" in assignment);
  const canRequest = role === "patient" && clinicians.length > 0;
  const pendingView = view === "pending";
  const calendarView = view === "list" || pendingView ? null : view;
  const activeRange = calendarView && range?.view === calendarView ? range : undefined;
  const appointmentsEnabled = !calendarView || !!activeRange;
  // Keep the upcoming cutoff fixed while paging through the same list.
  const upcoming = view === "list" && !includePast;
  const filters: AppointmentFilters = {
    status: pendingView ? "requested" : status,
    patientId: role === "clinician" && !pendingView ? selectedCounterpart : "",
    ...(role === "patient" && selectedCounterpart ? { clinicianId: selectedCounterpart } : {}),
    ...(activeRange ? {
      rangeStart: new Date(activeRange.start).toISOString(),
      rangeEnd: new Date(activeRange.end).toISOString(),
    } : upcoming ? { rangeStart: upcomingFrom } : {}),
  };

  const appointments = useInfiniteQuery({
    queryKey: [...appointmentKey, role, filters],
    enabled: appointmentsEnabled,
    queryFn: ({ pageParam, signal }) => getAppointments({ offset: pageParam, ...filters }, signal),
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
    onSuccess: (_saved, change) => {
      const refresh = refreshQueries();
      if (change.type !== "request") return refresh;
    },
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
    if (focusReceipt.current && receiptHeading.current) {
      focusReceipt.current = false;
      receiptHeading.current.focus();
      return;
    }
    const previous = trigger.current;
    if (previous?.isConnected && !previous.matches(":disabled")) previous.focus();
    else heading.current?.focus();
  }

  async function submit(change: AppointmentChange) {
    try {
      const saved = await mutation.mutateAsync(change);
      if (change.type === "request") {
        focusReceipt.current = true;
        setRequestedAppointment(saved);
      } else {
        setSuccess(successMessages[change.type]);
      }
    } catch {
      // Keep the editor mounted with the entered values and show the mutation error.
      return;
    }
    closeEditor();
  }

  const loaded = appointments.data?.pages.flatMap(({ items }) => items) ?? [];
  const rows = appointmentsEnabled ? [...new Map(loaded.map((appointment) => [appointment.id, appointment])).values()] : [];
  const listLabel = pendingView ? "Solicitudes pendientes" : calendarView ? "Citas del periodo visible" : upcoming ? "Próximas citas" : "Citas";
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
            onClick={() => {
              if (upcoming) setUpcomingFrom(new Date().toISOString());
              void refreshQueries();
            }}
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
          <p className="text-sm">No tienes profesionales asignados. Acude al Departamento de Psicología para solicitar una asignación.</p>
        )}
      </header>

      <p role="status" className="text-sm empty:hidden">{success}</p>
      {requestedAppointment && (
        <section aria-labelledby="agenda-request-receipt" className="grid gap-1 rounded-md border p-3">
          <h2 ref={receiptHeading} tabIndex={-1} id="agenda-request-receipt" className="font-semibold">Solicitud registrada</h2>
          <p>{appointmentTitle(requestedAppointment)}</p>
          <AppointmentSummary
            appointment={requestedAppointment}
            role={role}
            assignment={byCounterpart.get(requestedAppointment.clinicianId)}
          />
          {requestedAppointment.status === "requested" && requestedAppointment.sessionNumber === null && (
            <p className="text-sm">Se asignará el número de sesión al confirmar.</p>
          )}
        </section>
      )}
      {editor?.type === "request" ? (
        <AppointmentRequestDialog
          {...editorProps}
          date={editor.date}
          clinicians={clinicians}
          restoreFocus={restoreFocus}
        />
      ) : editor && (
        <AppointmentEditor {...editorProps} editor={editor} assignment={byCounterpart.get(editor.appointment.patientId)} />
      )}

      {!pendingView && (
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
      )}

      <div role="group" aria-label="Vista de la agenda" className="flex flex-wrap gap-2">
        {agendaViews.filter(({ id }) => role === "clinician" || id === "dayGridMonth" || id === "list").map(({ id, label }) => (
          <Button
            key={id}
            type="button"
            variant={view === id ? "default" : "outline"}
            aria-pressed={view === id}
            onClick={() => {
              if (id === "list" && view !== "list" && !includePast) setUpcomingFrom(new Date().toISOString());
              setView(id);
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      {view === "list" && (
        <label className="flex w-fit items-center gap-2 text-sm">
          <input type="checkbox" checked={includePast} onChange={(event) => {
            if (!event.currentTarget.checked) setUpcomingFrom(new Date().toISOString());
            setIncludePast(event.currentTarget.checked);
          }} />
          Incluir citas pasadas
        </label>
      )}

      {appointmentsEnabled && appointments.isPending && <p role="status">Cargando citas…</p>}
      {appointmentsEnabled && appointments.isError && (
        <p role="alert" className="text-destructive">
          {appointments.isFetchNextPageError ? "No se pudieron cargar más citas." : "No se pudieron actualizar las citas."}
          {" "}{agendaError(appointments.error)}
        </p>
      )}
      {calendarView && appointments.hasNextPage && (
        <p role="status" className="text-sm text-muted-foreground">
          El calendario muestra las citas cargadas. Usa «Cargar más citas» para completar este periodo.
        </p>
      )}
      {calendarView && (
        <Suspense fallback={<p role="status">Cargando calendario…</p>}>
          <AppointmentCalendar
            key={calendarView}
            view={calendarView}
            date={range?.date}
            appointments={rows}
            onRangeChange={(next) => setRange((previous) => (
              previous?.view === calendarView && previous.start === next.start && previous.end === next.end && previous.date === next.date
                ? previous : { ...next, view: calendarView }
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
      {appointmentsEnabled && appointments.data && (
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
          ) : <p>{pendingView ? "No hay solicitudes pendientes." : "No hay citas para esta vista."}</p>}
          {appointments.hasNextPage && (
            <>
              {!calendarView && <p className="text-sm text-muted-foreground">Hay más citas por consultar.</p>}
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
