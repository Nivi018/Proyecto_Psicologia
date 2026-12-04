import type { Appointment, AppointmentStatus, Assignment } from "./api";

export const statusLabels: Record<AppointmentStatus, string> = {
  requested: "Solicitada",
  confirmed: "Confirmada",
  cancelled: "Cancelada",
};

export const titles = {
  general: "Sesión de orientación",
  inPerson: "Sesión de orientación · Presencial",
  online: "Sesión de orientación · En línea",
};

export function visibleTitle(title: string) {
  return Object.values(titles).find((allowed) => allowed === title) ?? titles.general;
}

export function appointmentTitle({ title, sessionNumber }: Appointment) {
  return sessionNumber === null ? visibleTitle(title) : `${visibleTitle(title)} · Sesión ${sessionNumber}`;
}

export function assignmentName(assignment: Assignment) {
  const name = `${assignment.givenName} ${assignment.familyName}`;
  return "patientId" in assignment && assignment.controlNumber ? `${name} · ${assignment.controlNumber}` : name;
}
