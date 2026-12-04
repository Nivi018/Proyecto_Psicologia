import { useEffect, useId, useRef, type ComponentProps, type ReactNode } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { DateTime } from "luxon";
import { useForm, useWatch, type UseFormRegisterReturn } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Appointment, AppointmentChange, Assignment, ClinicianAssignment } from "./api";
import { AppointmentSummary } from "./appointment-summary";
import { agendaDateTime, localInputToUtc, toLocalInput } from "./dates";
import { appointmentTitle, assignmentName, titles } from "./labels";

const requestDurationMinutes = 60;

export type Editor =
  | { type: "request"; date?: string }
  | { type: "edit" | "reschedule"; appointment: Appointment }
  | { type: "confirm" | "cancel"; appointment: Appointment };

const headings = {
  request: "Solicitar cita",
  edit: "Editar datos de la cita",
  reschedule: "Reprogramar cita",
  confirm: "Confirmar cita",
  cancel: "Cancelar cita",
};

const localTime = z.string().transform((value, ctx) => {
  const iso = localInputToUtc(value);
  if (iso === null) {
    ctx.addIssue({ code: "custom", message: "Ingresa una fecha y hora local válida y sin ambigüedad." });
    return z.NEVER;
  }
  return iso;
});
const slot = z.object({ startsAt: localTime, endsAt: localTime });
function endsAfterStart({ startsAt, endsAt }: z.output<typeof slot>) {
  return Date.parse(endsAt) > Date.parse(startsAt);
}
const orderError = { path: ["endsAt"], message: "El fin debe ser posterior al inicio." };
const rescheduleSchema = slot.refine(endsAfterStart, orderError);
const requestSchema = z.object({
  clinicianId: z.string().min(1, "Elige un profesional asignado."),
  modality: z.enum(["inPerson", "online"]),
  startsAt: localTime.refine((startsAt) => Date.parse(startsAt) > Date.now(), "Elige una fecha y hora futuras."),
});
const editSchema = z.object({
  titleChoice: z.enum(["keep", "general", "inPerson", "online"]),
});

export function AgendaSelect(props: Omit<ComponentProps<"select">, "className">) {
  return <select {...props} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring" />;
}

type FieldProps = {
  label: string;
  error?: string | undefined;
  children: (props: { id: string; "aria-invalid": boolean; "aria-describedby": string | undefined }) => ReactNode;
};

export function AgendaField({ label, error, children }: FieldProps) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children({ id, "aria-invalid": Boolean(error), "aria-describedby": error ? `${id}-error` : undefined })}
      {error && <p id={`${id}-error`} className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

function SlotFields({ start, end, startError, endError, step }: {
  start: UseFormRegisterReturn;
  end: UseFormRegisterReturn;
  startError?: string | undefined;
  endError?: string | undefined;
  step?: "any";
}) {
  return (
    <>
      <p className="text-sm text-muted-foreground">Fecha y hora de Ciudad de México.</p>
      <AgendaField label="Inicio" error={startError}>
        {(props) => <Input {...props} {...start} type="datetime-local" step={step} required />}
      </AgendaField>
      <AgendaField label="Fin" error={endError}>
        {(props) => <Input {...props} {...end} type="datetime-local" step={step} required />}
      </AgendaField>
    </>
  );
}

type FormProps = {
  submit: (change: AppointmentChange) => Promise<void>;
  disabled: boolean;
};

function suggestedStart(date: string | undefined) {
  if (!date) return "";
  const now = Date.now();
  const suggested = `${date}T09:00`;
  const utc = localInputToUtc(suggested);
  if (utc && Date.parse(utc) > now) return suggested;

  const nextMinute = new Date(Math.floor(now / 60_000) * 60_000 + 60_000);
  const nextLocal = agendaDateTime(nextMinute.toISOString());
  return nextLocal.toISODate() === date ? nextLocal.toFormat("yyyy-MM-dd'T'HH:mm") : "";
}

function RequestForm({ clinicians, date, submit, disabled }: FormProps & {
  clinicians: ClinicianAssignment[];
  date: string | undefined;
}) {
  const { control, register, handleSubmit, setError, formState: { errors } } = useForm<
    z.input<typeof requestSchema>, unknown, z.output<typeof requestSchema>
  >({
    resolver: zodResolver(requestSchema),
    defaultValues: {
      clinicianId: clinicians.length === 1 ? clinicians[0]?.clinicianId ?? "" : "",
      modality: "inPerson",
      startsAt: suggestedStart(date),
    },
  });
  const start = useWatch({ control, name: "startsAt" });
  const startUtc = localInputToUtc(start ?? "");
  const estimatedEnd = startUtc ? agendaDateTime(startUtc).plus({ minutes: requestDurationMinutes }) : null;
  const onSubmit = handleSubmit(async ({ clinicianId, modality, startsAt }) => {
    if (!clinicians.some((assignment) => assignment.clinicianId === clinicianId)) {
      setError("clinicianId", { message: "Elige un profesional con asignación vigente." }, { shouldFocus: true });
      return;
    }
    await submit({ type: "request", body: { clinicianId, title: titles[modality], startsAt } });
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <fieldset disabled={disabled} className="grid gap-3">
        <AgendaField label="Profesional" error={errors.clinicianId?.message}>
          {(props) => (
            <AgendaSelect {...props} {...register("clinicianId")} required>
              <option value="">Selecciona un profesional</option>
              {clinicians.map((assignment) => (
                <option key={assignment.assignmentId} value={assignment.clinicianId}>{assignmentName(assignment)}</option>
              ))}
            </AgendaSelect>
          )}
        </AgendaField>
        <AgendaField label="Fecha y hora de inicio" error={errors.startsAt?.message}>
          {(props) => <Input {...props} {...register("startsAt")} type="datetime-local" required />}
        </AgendaField>
        {estimatedEnd && (
          <p className="text-sm text-muted-foreground">
            Fin estimado: <time dateTime={estimatedEnd.toUTC().toISO() ?? undefined}>{estimatedEnd.toLocaleString(DateTime.DATETIME_MED)}</time>
          </p>
        )}
        <AgendaField label="Modalidad" error={errors.modality?.message}>
          {(props) => (
            <AgendaSelect {...props} {...register("modality")}>
              <option value="inPerson">Presencial</option>
              <option value="online">En línea</option>
            </AgendaSelect>
          )}
        </AgendaField>
        <Button type="submit" disabled={clinicians.length === 0}>Enviar solicitud</Button>
      </fieldset>
    </form>
  );
}

function RescheduleForm({ appointment, submit, disabled }: FormProps & { appointment: Appointment }) {
  const { register, handleSubmit, formState: { errors } } = useForm<
    z.input<typeof rescheduleSchema>, unknown, z.output<typeof rescheduleSchema>
  >({
    resolver: zodResolver(rescheduleSchema),
    defaultValues: { startsAt: toLocalInput(appointment.startsAt), endsAt: toLocalInput(appointment.endsAt) },
  });
  return (
    <form onSubmit={handleSubmit((body) => submit({ type: "reschedule", id: appointment.id, body }))} noValidate>
      <fieldset disabled={disabled} className="grid gap-3">
        <SlotFields start={register("startsAt")} end={register("endsAt")} startError={errors.startsAt?.message} endError={errors.endsAt?.message} step="any" />
        <Button type="submit">Guardar nuevo horario</Button>
      </fieldset>
    </form>
  );
}

function EditForm({ appointment, submit, disabled }: FormProps & { appointment: Appointment }) {
  const { register, handleSubmit, setError, formState: { errors } } = useForm<z.infer<typeof editSchema>>({
    resolver: zodResolver(editSchema),
    defaultValues: { titleChoice: "keep" },
  });
  const onSubmit = handleSubmit(async ({ titleChoice }) => {
    if (titleChoice === "keep" || titles[titleChoice] === appointment.title) {
      setError("root", { message: "Elige un título distinto para guardar los cambios." });
      return;
    }
    await submit({ type: "edit", id: appointment.id, body: { title: titles[titleChoice] } });
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <fieldset disabled={disabled} className="grid gap-3">
        <AgendaField label="Título" error={errors.titleChoice?.message}>
          {(props) => (
            <AgendaSelect {...props} {...register("titleChoice")}>
              <option value="keep">Conservar título actual</option>
              <option value="general">{titles.general}</option>
              <option value="inPerson">{titles.inPerson}</option>
              <option value="online">{titles.online}</option>
            </AgendaSelect>
          )}
        </AgendaField>
        {errors.root?.message && <p role="alert" className="text-sm text-destructive">{errors.root.message}</p>}
        <Button type="submit">Guardar cambios</Button>
      </fieldset>
    </form>
  );
}

type EditorProps = {
  submit: FormProps["submit"];
  pending: boolean;
  error: string | null;
  close: () => void;
};

export function AppointmentRequestDialog({ date, clinicians, submit, pending, error, close, restoreFocus }: EditorProps & {
  date: string | undefined;
  clinicians: ClinicianAssignment[];
  restoreFocus: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) close(); }}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
        showCloseButton={false}
        onInteractOutside={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          restoreFocus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{headings.request}</DialogTitle>
          <DialogDescription>
            Elige el inicio en horario de Ciudad de México. La cita dura {requestDurationMinutes} minutos.
            La disponibilidad se comprueba al enviar la solicitud y el número de sesión se asigna al confirmar.
          </DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {pending && <p role="status" className="text-sm">Guardando…</p>}
        <RequestForm clinicians={clinicians} date={date} submit={submit} disabled={pending} />
        <Button type="button" variant="outline" disabled={pending} onClick={close}>Cerrar</Button>
      </DialogContent>
    </Dialog>
  );
}

export function AppointmentEditor({ editor, assignment, submit, pending, error, close }: EditorProps & {
  editor: Exclude<Editor, { type: "request" }>;
  assignment: Assignment | undefined;
}) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { headingRef.current?.focus(); }, []);

  return (
    <section aria-labelledby={headingId} className="grid max-w-lg gap-3 rounded-lg border p-4">
      <h2 ref={headingRef} tabIndex={-1} id={headingId} className="text-xl font-semibold">{headings[editor.type]}</h2>
      <div className="grid gap-1">
        <p className="font-semibold">{appointmentTitle(editor.appointment)}</p>
        <AppointmentSummary appointment={editor.appointment} role="clinician" assignment={assignment} />
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {pending && <p role="status" className="text-sm">Guardando…</p>}
      {editor.type === "reschedule" && <RescheduleForm appointment={editor.appointment} submit={submit} disabled={pending} />}
      {editor.type === "edit" && <EditForm appointment={editor.appointment} submit={submit} disabled={pending} />}
      {(editor.type === "cancel" || editor.type === "confirm") && (
        <>
          <p>{editor.type === "cancel"
            ? "La cita quedará cancelada y seguirá visible en el historial."
            : "La solicitud quedará confirmada con su horario actual."}
            {editor.type === "confirm" && editor.appointment.sessionNumber === null && " Se asignará el número de sesión al confirmar."}
          </p>
          <Button
            type="button"
            variant={editor.type === "cancel" ? "destructive" : "default"}
            disabled={pending}
            onClick={() => void submit({ type: editor.type, id: editor.appointment.id })}
          >
            {headings[editor.type]}
          </Button>
        </>
      )}
      <Button type="button" variant="outline" disabled={pending} onClick={close}>Cerrar</Button>
    </section>
  );
}
