import { DateTime } from "luxon";
import type { AgendaRole, Appointment, Assignment } from "./api";
import { agendaDateTime } from "./dates";
import { assignmentName, statusLabels } from "./labels";

export function AppointmentSummary({ appointment, role, assignment, counterpartLabelId }: {
  appointment: Appointment;
  role: AgendaRole;
  assignment: Assignment | undefined;
  counterpartLabelId?: string;
}) {
  const starts = agendaDateTime(appointment.startsAt);
  const ends = agendaDateTime(appointment.endsAt);

  return (
    <>
      <p className="text-sm">
        <time dateTime={appointment.startsAt}>{starts.toLocaleString(DateTime.DATETIME_MED)}</time>
        {" — "}
        <time dateTime={appointment.endsAt}>
          {ends.toLocaleString(starts.hasSame(ends, "day") ? DateTime.TIME_SIMPLE : DateTime.DATETIME_MED)}
        </time>
      </p>
      <p className="text-sm">Estado: <strong>{statusLabels[appointment.status]}</strong></p>
      {assignment && (
        <p id={counterpartLabelId} className="text-sm">
          {role === "patient" ? "Profesional" : "Paciente"}: {assignmentName(assignment)}
        </p>
      )}
    </>
  );
}
