import { expect, test } from "@playwright/test";

for (const role of ["patient", "clinician"] as const) {
  test(`FullCalendar respeta las vistas y la zona horaria de ${role}`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, timezoneId: "UTC" });
    try {
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date("2027-01-05T18:00:00Z"));
      await page.route("**/api/v1/me", (route) => route.fulfill({ json: {
        id: role, role, email: "agenda@fixture.test", givenName: "Cuenta", familyName: "Ficticia",
      } }));
      await page.route("**/api/v1/me/assignments", (route) => route.fulfill({ json: [] }));
      const appointment = {
        id: "ejemplo", patientId: "patient", clinicianId: "clinician", title: "Sesión presencial",
        sessionNumber: 7, status: "confirmed",
        startsAt: "2027-01-05T15:00:00Z", endsAt: "2027-01-05T16:00:00Z",
      };
      await page.route("**/api/v1/appointments?*", (route) => {
        const filters = new URL(route.request().url()).searchParams;
        const start = filters.get("rangeStart");
        const end = filters.get("rangeEnd");
        const overlaps = (!start || Date.parse(appointment.endsAt) > Date.parse(start))
          && (!end || Date.parse(appointment.startsAt) < Date.parse(end));
        return route.fulfill({ json: { items: overlaps ? [appointment] : [], limit: 20, offset: 0, hasMore: false } });
      });
      await page.goto("/agenda");
      const buttons = page.getByRole("group", { name: "Vista de la agenda" });

      if (role === "patient") {
        await expect(page.getByText(/Acude al Departamento de Psicología/)).toBeVisible();
        await expect(page.getByRole("button", { name: "Solicitar cita", exact: true })).toHaveCount(0);
        await expect(buttons.getByRole("button", { name: "Lista" })).toHaveAttribute("aria-pressed", "true");
        await expect(buttons.getByRole("button", { name: "Semana" })).toHaveCount(0);
        await expect(page.getByRole("heading", { name: "Próximas citas" })).toBeVisible();
        await expect(page.getByText("No hay citas para esta vista.")).toBeVisible();
        await buttons.getByRole("button", { name: "Mes", exact: true }).click();
      } else {
        await expect(buttons.getByRole("button", { name: "Semana" })).toHaveAttribute("aria-pressed", "true");
        await buttons.getByRole("button", { name: "Día", exact: true }).click();
        await expect(buttons.getByRole("button", { name: "Día", exact: true })).toHaveAttribute("aria-pressed", "true");
      }

      const calendar = page.getByRole("region", { name: "Calendario de citas" });
      await expect(calendar.getByRole("link", { name: /^Solicitar cita:/ })).toHaveCount(0);
      if (role === "patient") {
        await calendar.locator('[data-date="2027-01-06"]').click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
      }
      const event = calendar.getByRole("button", { name: /(?:^|\s)0?9:00.*Sesión de orientación.*Confirmada/i });
      await expect(event).toBeVisible();
      await event.press("Enter");
      await expect(page.getByRole("listitem").filter({ hasText: "Sesión 7" })).toBeFocused();
    } finally {
      await context.close();
    }
  });
}

test("el estudiante abre la solicitud desde ambos accesos y conserva los cambios tras un conflicto", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-01-05T18:00:00Z"));
  await page.route("**/api/v1/me", (route) => route.fulfill({ json: {
    id: "patient", role: "patient", email: "agenda@fixture.test", givenName: "Cuenta", familyName: "Ficticia",
  } }));
  await page.route("**/api/v1/me/assignments", (route) => route.fulfill({ json: [{
    assignmentId: "assignment", clinicianId: "clinician", givenName: "Profesional", familyName: "Asignado",
  }] }));
  await page.route("**/api/v1/appointments?*", (route) => route.fulfill({ json: {
    items: [], limit: 20, offset: 0, hasMore: false,
  } }));
  await page.route("**/api/v1/appointments", async (route) => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().postDataJSON()).toEqual({
      clinicianId: "clinician", startsAt: "2027-01-05T19:30:00.000Z", title: "Sesión de orientación · En línea",
    });
    await route.fulfill({ status: 409, json: { code: "APPOINTMENT_OVERLAP" } });
  });

  await page.goto("/agenda");
  const requestButton = page.getByRole("button", { name: "Solicitar cita", exact: true });
  await requestButton.click();
  const dialog = page.getByRole("dialog", { name: "Solicitar cita" });
  const start = dialog.getByLabel("Fecha y hora de inicio");
  const modality = dialog.getByLabel("Modalidad");
  await expect(start).toHaveValue("");
  await expect(dialog.getByLabel("Fin", { exact: true })).toHaveCount(0);
  await expect(dialog.getByLabel("Número de sesión")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(requestButton).toBeFocused();

  await page.getByRole("button", { name: "Mes", exact: true }).click();
  const cell = page.getByRole("region", { name: "Calendario de citas" }).locator('[data-date="2027-01-06"]');
  const day = cell.getByRole("link", { name: /^Solicitar cita:/ });
  await cell.click({ position: { x: 5, y: 45 } });
  await expect(start).toHaveValue("2027-01-06T09:00");
  await dialog.getByRole("button", { name: "Cerrar" }).click();
  await expect(day).toBeFocused();

  await day.press("Enter");
  await expect(start).toHaveValue("2027-01-06T09:00");
  await start.fill("2027-01-05T11:30");
  await dialog.getByRole("button", { name: "Enviar solicitud" }).click();
  await expect(dialog.getByText("Elige una fecha y hora futuras.")).toBeVisible();
  await start.fill("2027-01-05T13:30");
  await modality.selectOption("online");
  await dialog.getByRole("button", { name: "Enviar solicitud" }).click();
  await expect(dialog.getByRole("alert")).toContainText("El horario se solapa");
  await expect(start).toHaveValue("2027-01-05T13:30");
  await expect(modality).toHaveValue("online");
});

test("la semana consulta y pagina el periodo visible en el servidor; pendientes no hereda ese rango", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-01-05T18:00:00Z"));
  await page.route("**/api/v1/me", (route) => route.fulfill({ json: {
    id: "clinician", role: "clinician", email: "agenda@fixture.test", givenName: "Profesional", familyName: "Ficticio",
  } }));
  await page.route("**/api/v1/me/assignments", (route) => route.fulfill({ json: [{
    assignmentId: "assignment", patientId: "patient", givenName: "Estudiante", familyName: "Ficticio",
  }] }));
  await page.route("**/api/v1/appointments?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    const offset = Number(params.get("offset"));
    const pending = params.get("status") === "requested";
    const appointment = {
      id: `cita-${offset}`, patientId: "patient", clinicianId: "clinician", title: "Sesión de orientación · En línea",
      sessionNumber: pending ? null : offset === 0 ? 7 : 8,
      status: pending ? "requested" : "confirmed",
      startsAt: pending ? "2027-02-05T15:00:00Z" : "2027-01-05T15:00:00Z",
      endsAt: pending ? "2027-02-05T16:00:00Z" : "2027-01-05T16:00:00Z",
    };
    if (pending) {
      expect(params.has("rangeStart")).toBe(false);
      expect(params.has("rangeEnd")).toBe(false);
      expect(params.has("patientId")).toBe(false);
    } else {
      expect(params.get("rangeStart")).toBe("2027-01-04T06:00:00.000Z");
      expect(params.get("rangeEnd")).toBe("2027-01-11T06:00:00.000Z");
    }
    return route.fulfill({ json: { items: [appointment], limit: 20, offset, hasMore: !pending && offset === 0 } });
  });

  await page.goto("/agenda");
  await expect(page.getByRole("heading", { name: /Sesión 7$/ })).toBeVisible();
  await page.getByRole("button", { name: "Cargar más citas" }).click();
  await expect(page.getByRole("heading", { name: /Sesión 8$/ })).toBeVisible();
  await page.getByLabel("Paciente asignado").selectOption("patient");
  await page.getByLabel("Estado").selectOption("confirmed");
  await page.getByRole("button", { name: "Solicitudes pendientes" }).click();
  const request = page.getByRole("listitem").filter({ hasText: "Solicitada" });
  await expect(request).toBeVisible();
  await expect(request.getByText("Estudiante Ficticio", { exact: false })).toBeVisible();
  await expect(request.getByRole("heading")).not.toContainText(/Sesión \d|Sesión null/);

  await request.getByRole("button", { name: "Confirmar", exact: true }).click();
  const editor = page.getByRole("region", { name: "Confirmar cita" });
  await expect(editor).toContainText("Estudiante Ficticio");
  await expect(editor.locator("time").first()).toHaveAttribute("datetime", "2027-02-05T15:00:00Z");
  await expect(editor).toContainText("Se asignará el número de sesión al confirmar.");
});
