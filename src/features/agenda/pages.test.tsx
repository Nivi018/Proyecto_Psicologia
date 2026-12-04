import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgendaPage } from "./pages";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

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
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><AgendaPage role="clinician" /></QueryClientProvider>);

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
