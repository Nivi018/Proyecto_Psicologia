import { api } from "@/api/client";

export type AgendaRole = "patient" | "clinician";
export type AppointmentStatus = "requested" | "confirmed" | "cancelled";
export type TimeSlot = { startsAt: string; endsAt: string };
export type Appointment = TimeSlot & {
  id: string;
  patientId: string;
  clinicianId: string;
  title: string;
  sessionNumber: number | null;
  status: AppointmentStatus;
  createdAt: string;
  updatedAt: string;
};

export type AppointmentPage = {
  items: Appointment[];
  limit: number;
  offset: number;
  hasMore: boolean;
};

type AssignmentDetails = { assignmentId: string; givenName: string; familyName: string };
export type ClinicianAssignment = AssignmentDetails & { clinicianId: string };
type PatientAssignment = AssignmentDetails & { patientId: string; controlNumber: string | null };
export type Assignment = ClinicianAssignment | PatientAssignment;

export type AppointmentChange =
  | { type: "request"; body: { clinicianId: string; title: string; startsAt: string } }
  | { type: "edit"; id: string; body: { title: string } }
  | { type: "reschedule"; id: string; body: TimeSlot }
  | { type: "confirm" | "cancel"; id: string };

export const appointmentKey = ["agenda", "appointments"] as const;
export const assignmentKey = ["agenda", "assignments"] as const;

export type AppointmentFilters = {
  status: AppointmentStatus | "";
  patientId: string;
  clinicianId?: string;
  rangeStart?: string;
  rangeEnd?: string;
};

export function getAppointments(
  { offset, status, patientId, clinicianId, rangeStart, rangeEnd }: AppointmentFilters & { offset: number },
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ limit: "20", offset: String(offset) });
  if (status) params.set("status", status);
  if (patientId) params.set("patientId", patientId);
  if (clinicianId) params.set("clinicianId", clinicianId);
  if (rangeStart) params.set("rangeStart", rangeStart);
  if (rangeEnd) params.set("rangeEnd", rangeEnd);
  return api<AppointmentPage>(`/appointments?${params}`, { signal });
}

export function getAssignments(signal: AbortSignal) {
  return api<Assignment[]>("/me/assignments", { signal });
}

export function saveAppointment(change: AppointmentChange) {
  if (change.type === "request") {
    return api<Appointment>("/appointments", { method: "POST", body: change.body });
  }
  const path = `/appointments/${encodeURIComponent(change.id)}`;
  if (change.type === "edit") {
    return api<Appointment>(path, { method: "PATCH", body: change.body });
  }
  if (change.type === "reschedule") {
    return api<Appointment>(`${path}/reschedule`, { method: "POST", body: change.body });
  }
  return api<Appointment>(`${path}/${change.type}`, { method: "POST" });
}

export function agendaError(error: unknown) {
  if (typeof error === "object" && error !== null) {
    const { status, code } = error as { status?: number; code?: string };
    if (code === "ASSIGNMENT_REQUIRED") return "La asignación ya no está vigente. Si necesitas ayuda, acude al Departamento de Psicología.";
    if (code === "APPOINTMENT_START_NOT_FUTURE") return "La hora elegida ya pasó. Elige una fecha y hora futuras.";
    if (code === "SESSION_NUMBER_EXHAUSTED") return "No se puede asignar otro número de sesión a este paciente.";
    if (code === "REQUEST_TIMEOUT") return "El servidor tardó en responder. Actualiza la agenda para comprobar el resultado.";
    if (code === "NETWORK_ERROR") return "No se pudo conectar. Comprueba tu conexión y actualiza la agenda.";
    if (status === 429) return "Se hicieron demasiados intentos. Espera un momento antes de volver a intentarlo.";
    if (status === 409) {
      if (code === "APPOINTMENT_OVERLAP") return "El horario se solapa con otra cita activa. Elige otro horario.";
      if (code === "INVALID_APPOINTMENT_STATE") return "La cita cambió de estado y esta acción ya no está disponible.";
      return "Hubo un cambio concurrente en la agenda. Revisa los datos e inténtalo de nuevo.";
    }
    if (status === 404) return "La cita ya no está disponible.";
    if (status === 403) return "Tu cuenta no tiene permiso para realizar esta acción.";
    if (status === 401) return "Tu sesión ya no está activa.";
    if (status === 422) return "La agenda no aceptó estos datos. Revísalos e inténtalo de nuevo.";
  }
  return "No se pudo completar la operación. Inténtalo de nuevo.";
}
