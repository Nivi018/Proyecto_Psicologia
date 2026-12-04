import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

import type { ApiOptions } from "@/api/client";

import { AdminPage } from "./pages";

const { apiMock } = vi.hoisted(() => ({
  apiMock: vi.fn<(path: string, options?: ApiOptions) => Promise<unknown>>(),
}));

vi.mock("@/api/client", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/api/client")>(),
  api: apiMock,
}));

const patient = {
  id: "patient-1",
  role: "patient",
  givenName: "José",
  familyName: "López",
  email: "jose@example.test",
  controlNumber: "001",
};
const clinician = {
  id: "clinician-1",
  role: "clinician",
  givenName: "Eva",
  familyName: "Cruz",
  email: "eva@example.test",
  controlNumber: null,
};
const date = "2026-12-01T01:23:00.000Z";

function renderAdmin() {
  const client = new QueryClient();
  return {
    client,
    user: userEvent.setup(),
    ...render(<QueryClientProvider client={client}><AdminPage /></QueryClientProvider>),
  };
}

function page(items: unknown[] = [], offset = 0, hasMore = false) {
  return { items, offset, limit: 10, hasMore };
}

beforeEach(() => {
  apiMock.mockReset();
});

it("filtra solo la página visible y navega sin enviar un criterio de búsqueda al servidor", async () => {
  apiMock.mockImplementation(async (path) => {
    if (path === "/admin/patients?offset=0&limit=10") return page([patient], 0, true);
    if (path === "/admin/patients?offset=10&limit=10") return page([{
      ...patient, id: "patient-2", givenName: "Iris",
    }], 10);
    return page();
  });
  const { user } = renderAdmin();
  const patients = screen.getByRole("region", { name: "Pacientes" });
  const search = within(patients).getByRole("searchbox", { name: "Buscar pacientes en esta página" });
  expect(await within(patients).findByText("José López")).toBeVisible();
  await user.type(search, "jose lopez");
  expect(within(patients).getByText("José López")).toBeVisible();
  await user.clear(search);
  await user.type(search, "iris");
  expect(within(patients).getByText("No hay coincidencias en esta página.")).toBeVisible();
  await user.click(within(patients).getByRole("button", { name: "Siguiente" }));
  expect(await within(patients).findByText("Iris López")).toBeVisible();
  expect(within(patients).getByText("Página 2")).toBeVisible();
  expect(within(patients).getByRole("button", { name: "Siguiente" })).toBeDisabled();
  expect(apiMock).toHaveBeenCalledWith("/admin/patients?offset=10&limit=10", { signal: expect.any(AbortSignal) });
});

it("solo muestra el código de paciente hasta ocultarlo, sin conservarlo en TanStack Query", async () => {
  apiMock.mockImplementation(async (path, options) => {
    if (options?.method === "POST") {
      return { token: path === "/admin/staff" ? "staff-secret" : "patient-secret", expiresAt: date };
    }
    return page();
  });
  const { user, client } = renderAdmin();
  const patientInvite = screen.getByRole("button", { name: "Crear invitación de paciente" });
  await user.click(patientInvite);
  expect(await screen.findByText("Introduce un correo válido.")).toBeVisible();
  expect(apiMock).not.toHaveBeenCalledWith("/admin/patient-invitations", expect.anything());
  await user.type(screen.getByLabelText("Correo del paciente"), "patient@example.test");
  await user.type(screen.getByLabelText("Número de control del paciente"), "0001");
  await user.click(patientInvite);
  expect(await screen.findByText("patient-secret")).toBeVisible();
  expect(apiMock).toHaveBeenCalledWith("/admin/patient-invitations", {
    method: "POST",
    body: { email: "patient@example.test", controlNumber: "0001" },
  });
  expect(client.getMutationCache().getAll().map((mutation) => mutation.state.data)).toEqual([undefined]);
  await user.click(screen.getByRole("button", { name: "Copiar código" }));
  expect(await screen.findByText("Código copiado.")).toBeVisible();
  expect(await navigator.clipboard.readText()).toBe("patient-secret");
  await user.click(screen.getByRole("button", { name: "Ocultar código de invitación" }));
  expect(screen.queryByText("patient-secret")).not.toBeInTheDocument();

  await user.type(screen.getByLabelText("Correo del profesional"), "staff@example.test");
  await user.click(screen.getByRole("button", { name: "Invitar profesional" }));
  expect(await screen.findByText(/Invitación de profesional entregada al canal privado/)).toBeVisible();
  expect(screen.queryByText("staff-secret")).not.toBeInTheDocument();
  expect(client.getMutationCache().getAll().map((mutation) => mutation.state.data)).toEqual([undefined, { expiresAt: date }]);
  expect(apiMock).toHaveBeenCalledWith("/admin/staff", { method: "POST", body: { email: "staff@example.test" } });
});

it("pide los filtros de asignaciones al servidor y vuelve a la primera página", async () => {
  const revokedAt = "2026-12-02T01:23:00.000Z";
  apiMock.mockImplementation(async (path) => {
    const url = new URL(path, "http://localhost");
    if (url.pathname !== "/admin/assignments") return page();
    const offset = Number(url.searchParams.get("offset"));
    if (url.searchParams.get("includeRevoked") === "true") {
      return page([{
        id: "revoked-assignment",
        patientId: patient.id,
        clinicianId: clinician.id,
        assignedAt: date,
        revokedAt,
      }], offset);
    }
    return page([], offset, offset === 0);
  });
  const { user } = renderAdmin();
  const pagination = screen.getByRole("navigation", { name: "Paginación de asignaciones" });
  const next = within(pagination).getByRole("button", { name: "Siguiente" });
  await waitFor(() => expect(next).toBeEnabled());
  await user.click(next);
  expect(within(pagination).getByText("Página 2")).toBeVisible();
  await user.type(screen.getByLabelText("Filtrar por ID de paciente"), patient.id);
  await user.click(screen.getByLabelText("Incluir asignaciones revocadas"));
  await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));
  expect(await screen.findByText("Revocada")).toBeVisible();
  expect(within(pagination).getByText("Página 1")).toBeVisible();
  expect(apiMock).toHaveBeenCalledWith(
    `/admin/assignments?patientId=${patient.id}&includeRevoked=true&offset=0&limit=10`,
    { signal: expect.any(AbortSignal) },
  );
});

it("crea desde las cuentas elegidas y confirma las revocaciones", async () => {
  const assignment = {
    id: "assignment-1",
    patientId: patient.id,
    clinicianId: clinician.id,
    assignedAt: date,
    revokedAt: null,
  };
  let assignments: unknown[] = [];
  apiMock.mockImplementation(async (path, options) => {
    if (options?.method === "POST" && path === "/admin/assignments") assignments = [assignment];
    if (options?.method === "POST" && path === "/admin/assignments/assignment-1/revoke") assignments = [];
    if (options?.method === "POST" || options?.method === "DELETE") return {};
    if (path.startsWith("/admin/patients?")) return page([patient]);
    if (path.startsWith("/admin/staff?")) return page([clinician, { ...clinician, id: "admin-1", role: "admin", givenName: "Ana" }]);
    return page(assignments);
  });
  const { user } = renderAdmin();
  await user.click(await screen.findByRole("button", { name: /Elegir para asignación: José López/ }));
  await user.click(screen.getByRole("button", { name: /Elegir para asignación: Eva Cruz/ }));
  expect(screen.getByLabelText("ID de cuenta del paciente")).toHaveAccessibleDescription("José López (control 001)");
  expect(screen.getByLabelText("ID de cuenta del profesional")).toHaveAccessibleDescription("Eva Cruz (eva@example.test)");
  expect(screen.queryByRole("button", { name: /Revocar sesiones: Ana Cruz/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Crear asignación" }));
  expect(await screen.findByText(/Asignación creada/)).toBeVisible();
  expect(apiMock).toHaveBeenCalledWith("/admin/assignments", {
    method: "POST",
    body: { patientId: patient.id, clinicianId: clinician.id },
  });

  await user.click(screen.getByRole("button", { name: /Revocar asignación:/ }));
  let dialog = screen.getByRole("alertdialog");
  expect(dialog).toHaveAccessibleName(/José López \(control 001\).*Eva Cruz \(eva@example\.test\)/);
  expect(within(dialog).getByText(/Se cancelarán sus citas solicitadas o confirmadas/)).toBeVisible();
  await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));
  expect(apiMock).not.toHaveBeenCalledWith("/admin/assignments/assignment-1/revoke", expect.anything());
  await user.click(screen.getByRole("button", { name: /Revocar asignación:/ }));
  dialog = screen.getByRole("alertdialog");
  await user.click(within(dialog).getByRole("button", { name: "Confirmar revocación" }));
  expect(await screen.findByText(/Asignación revocada/)).toBeVisible();
  expect(screen.queryByRole("button", { name: /Revocar asignación:/ })).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: /Revocar sesiones: Eva Cruz/ }));
  await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Confirmar revocación" }));
  await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/admin/staff/clinician-1/sessions", { method: "DELETE" }));
  expect(await screen.findByText(/Sesiones del profesional revocadas/)).toBeVisible();
});
