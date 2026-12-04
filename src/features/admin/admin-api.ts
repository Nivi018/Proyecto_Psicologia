import { useQuery } from "@tanstack/react-query";

import { api, ApiError } from "@/api/client";

export type Account = {
  id: string;
  email: string;
  role: "patient" | "clinician" | "admin";
  givenName: string;
  familyName: string;
  controlNumber: string | null;
};

export function accountLabel(account: Account) {
  const identifier = account.controlNumber ? `control ${account.controlNumber}` : account.email;
  return `${account.givenName} ${account.familyName} (${identifier})`;
}

export function assignmentPerson(directory: ReadonlyMap<string, Account>, id: string, role: "patient" | "clinician") {
  const account = directory.get(id);
  return account?.role === role ? accountLabel(account) : `ID de cuenta: ${id}`;
}

export type Assignment = {
  id: string;
  patientId: string;
  clinicianId: string;
  assignedAt: string;
  revokedAt: string | null;
};

type AdminPageResult<T> = {
  items: T[];
  limit: number;
  offset: number;
  hasMore: boolean;
};

export type AdminList = "patients" | "staff" | "assignments";
export const assignmentsKey = ["admin", "assignments"] as const;
export const pageSize = 10;
export const maxOffset = 1_000_000;

export function useAdminList<T>(list: AdminList, offset: number, filters?: Record<string, string>) {
  const params = new URLSearchParams({ ...filters, offset: String(offset), limit: String(pageSize) });

  return useQuery({
    queryKey: ["admin", list, params.toString()],
    queryFn: ({ signal }) => api<AdminPageResult<T>>(`/admin/${list}?${params}`, { signal }),
    retry: false,
  });
}

export function adminError(error: unknown, overrides: Record<number, string> = {}) {
  if (error instanceof ApiError) {
    if (error.code === "REQUEST_TIMEOUT") return "El servidor tardó en responder. No se pudo confirmar el resultado.";
    if (error.code === "NETWORK_ERROR") return "No se pudo conectar con el servidor.";
    if (error.status === 401) return "La sesión ya no es válida. Vuelve a iniciar sesión.";
    return overrides[error.status] ?? error.message;
  }
  return "No se pudo completar la operación. Vuelve a intentar.";
}

const dateFormatter = new Intl.DateTimeFormat("es-MX", {
  dateStyle: "medium",
  timeStyle: "short",
});

export function formatAdminDate(iso: string) {
  return dateFormatter.format(new Date(iso));
}
