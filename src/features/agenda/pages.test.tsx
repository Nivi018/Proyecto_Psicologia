import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { BrowserRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgendaRole } from "./api";
import { AgendaPage } from "./pages";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderAgenda(role: AgendaRole) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <BrowserRouter><AgendaPage role={role} /></BrowserRouter>
    </QueryClientProvider>,
  );
}

describe("reprogramación", () => {
  it("mantiene el horario guardado y conserva el intento tras un conflicto de solapamiento", async () => {
    const appointment = {
      id: "6335bc30-0230-476b-8cb1-943acd18f878",
      patientId: "patient",
      clinicianId: "clinician",
      title: "Sesión de orientación · En línea",
      sessionNumber: 2,
      startsAt: "2026-12-10T15:00:00.000Z",
      endsAt: "2026-12-10T16:00:00.000Z",
      status: "confirmed",
    };
    const fetchMock = vi.fn(async (path: string, options?: RequestInit) => {
      if (path === "/api/v1/me/assignments") {
        return Response.json([{ assignmentId: "assignment", patientId: "patient", givenName: "Paciente", familyName: "Prueba", controlNumber: null }]);
      }
      if (path === `/api/v1/appointments/${appointment.id}/reschedule` && options?.method === "POST") {
        return Response.json({ error: { code: "APPOINTMENT_OVERLAP" } }, { status: 409 });
      }
      if (path === "/api/v1/appointments?limit=20&offset=0") {
        return Response.json({ items: [appointment], limit: 20, offset: 0, hasMore: false });
      }
      throw new Error(`Petición inesperada: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderAgenda("clinician");

    fireEvent.click(screen.getByRole("button", { name: "Lista" }));
    fireEvent.click(await screen.findByRole("button", { name: "Reprogramar" }));
    const editor = within(screen.getByRole("region", { name: "Reprogramar cita" }));
    const start = editor.getByLabelText<HTMLInputElement>("Inicio");
    const end = editor.getByLabelText<HTMLInputElement>("Fin");
    fireEvent.change(start, { target: { value: "2026-12-10T11:00" } });
    fireEvent.change(end, { target: { value: "2026-12-10T12:00" } });
    fireEvent.click(editor.getByRole("button", { name: "Guardar nuevo horario" }));

    expect((await editor.findByRole("alert")).textContent).toContain("El horario se solapa");
    expect(start.value).toBe("2026-12-10T11:00");
    expect(end.value).toBe("2026-12-10T12:00");
    expect(document.querySelector("time")?.getAttribute("datetime")).toBe(appointment.startsAt);
    expect(fetchMock).toHaveBeenCalledWith(`/api/v1/appointments/${appointment.id}/reschedule`, expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ startsAt: "2026-12-10T17:00:00.000Z", endsAt: "2026-12-10T18:00:00.000Z" }),
    }));
  });
});

it("pagina próximas citas con los mismos filtros y muestra la respuesta de una solicitud aunque quede fuera de ellos", async () => {
  const appointment = {
    id: "appointment",
    patientId: "patient",
    clinicianId: "clinician",
    title: "Sesión de orientación · Presencial",
    sessionNumber: null,
    startsAt: "2099-01-05T19:30:00.000Z",
    endsAt: "2099-01-05T20:30:00.000Z",
    status: "requested",
  };
  let upcomingCutoff: string | null = null;
  const fetchMock = vi.fn(async (path: string, options?: RequestInit) => {
    if (path === "/api/v1/me/assignments") {
      return Response.json([
        { assignmentId: "assignment-1", clinicianId: "clinician", givenName: "Ofelia", familyName: "Profesional" },
        { assignmentId: "assignment-2", clinicianId: "other", givenName: "Otro", familyName: "Profesional" },
      ]);
    }
    if (path === "/api/v1/appointments" && options?.method === "POST") {
      return Response.json(appointment, { status: 201 });
    }
    if (path.startsWith("/api/v1/appointments?")) {
      const params = new URL(path, "https://agenda.test").searchParams;
      const offset = Number(params.get("offset"));
      if (params.get("clinicianId") === "other" && params.get("status") === "confirmed") {
        if (offset === 0) upcomingCutoff = params.get("rangeStart");
        return Response.json({
          items: offset === 0 ? [] : [{ ...appointment, id: "legacy", clinicianId: "other", status: "confirmed", sessionNumber: 7 }],
          limit: 20, offset, hasMore: offset === 0,
        });
      }
      return Response.json({ items: [], limit: 20, offset, hasMore: false });
    }
    throw new Error(`Petición inesperada: ${path}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  renderAgenda("patient");

  fireEvent.change(await screen.findByLabelText("Profesional asignado"), { target: { value: "other" } });
  fireEvent.change(screen.getByLabelText("Estado"), { target: { value: "confirmed" } });
  fireEvent.click(await screen.findByRole("button", { name: "Cargar más citas" }));
  expect(await screen.findByRole("heading", { name: /Sesión 7$/ })).toBeTruthy();
  expect(upcomingCutoff).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  expect(fetchMock).toHaveBeenCalledWith(
    `/api/v1/appointments?limit=20&offset=20&status=confirmed&clinicianId=other&rangeStart=${encodeURIComponent(upcomingCutoff ?? "")}`,
    expect.objectContaining({ method: "GET" }),
  );

  fireEvent.click(screen.getByRole("button", { name: "Solicitar cita" }));
  const dialog = within(screen.getByRole("dialog", { name: "Solicitar cita" }));
  fireEvent.change(dialog.getByLabelText("Profesional"), { target: { value: "clinician" } });
  fireEvent.change(dialog.getByLabelText("Fecha y hora de inicio"), { target: { value: "2099-01-05T13:30" } });
  fireEvent.click(dialog.getByRole("button", { name: "Enviar solicitud" }));

  const receipt = await screen.findByRole("region", { name: "Solicitud registrada" });
  expect(receipt.textContent).toContain("Estado: Solicitada");
  expect(receipt.textContent).toContain("Ofelia Profesional");
  expect(receipt.textContent).not.toContain("Sesión null");
  expect(receipt.querySelector("time:last-of-type")?.getAttribute("datetime")).toBe(appointment.endsAt);
  await waitFor(() => expect(document.activeElement).toBe(within(receipt).getByRole("heading")));
  expect(screen.getByLabelText<HTMLSelectElement>("Estado").value).toBe("confirmed");
  expect(screen.getByLabelText<HTMLSelectElement>("Profesional asignado").value).toBe("other");
  expect(fetchMock).toHaveBeenCalledWith("/api/v1/appointments", expect.objectContaining({
    method: "POST",
    body: JSON.stringify({ clinicianId: "clinician", title: appointment.title, startsAt: appointment.startsAt }),
  }));
});

it("envía únicamente el título al editar y conserva el número de una cita existente", async () => {
  let appointment = {
    id: "appointment",
    patientId: "patient",
    clinicianId: "clinician",
    title: "Sesión de orientación · En línea",
    sessionNumber: 8,
    startsAt: "2026-12-10T15:00:00.000Z",
    endsAt: "2026-12-10T16:00:00.000Z",
    status: "confirmed",
  };
  const path = "/api/v1/appointments/appointment";
  const fetchMock = vi.fn(async (requestedPath: string, options?: RequestInit) => {
    if (requestedPath === "/api/v1/me/assignments") {
      return Response.json([{ assignmentId: "assignment", patientId: "patient", givenName: "Paciente", familyName: "Prueba" }]);
    }
    if (requestedPath === path && options?.method === "PATCH") {
      appointment = { ...appointment, title: "Sesión de orientación · Presencial" };
      return Response.json(appointment);
    }
    if (requestedPath === "/api/v1/appointments?limit=20&offset=0") {
      return Response.json({ items: [appointment], limit: 20, offset: 0, hasMore: false });
    }
    throw new Error(`Petición inesperada: ${requestedPath}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  renderAgenda("clinician");

  fireEvent.click(screen.getByRole("button", { name: "Lista" }));
  fireEvent.click(await screen.findByRole("button", { name: "Editar" }));
  const editor = within(screen.getByRole("region", { name: "Editar datos de la cita" }));
  expect(editor.getByText("Paciente: Paciente Prueba")).toBeTruthy();
  expect(editor.queryByLabelText("Número de sesión")).toBeNull();
  fireEvent.change(editor.getByLabelText("Título"), { target: { value: "inPerson" } });
  fireEvent.click(editor.getByRole("button", { name: "Guardar cambios" }));

  await waitFor(() => expect(screen.queryByRole("region", { name: "Editar datos de la cita" })).toBeNull());
  expect(screen.getByRole("heading", { name: "Sesión de orientación · Presencial · Sesión 8" })).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledWith(path, expect.objectContaining({
    method: "PATCH",
    body: JSON.stringify({ title: "Sesión de orientación · Presencial" }),
  }));
});
