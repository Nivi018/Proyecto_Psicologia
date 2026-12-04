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
      await page.route("**/api/v1/appointments?*", (route) => route.fulfill({ json: {
        items: [{
          id: "ejemplo", patientId: "patient", clinicianId: "clinician", title: "Sesión presencial",
          sessionNumber: 7, status: "confirmed",
          startsAt: "2027-01-05T15:00:00Z", endsAt: "2027-01-05T16:00:00Z",
        }],
        limit: 20, offset: 0, hasMore: false,
      } }));
      await page.goto("/agenda");
      const buttons = page.getByRole("group", { name: "Vista de la agenda" });

      if (role === "patient") {
        await expect(page.getByText("No tienes profesionales asignados para solicitar una cita.")).toBeVisible();
        await expect(page.getByRole("button", { name: "Solicitar cita", exact: true })).toHaveCount(0);
        await expect(buttons.getByRole("button", { name: "Lista" })).toHaveAttribute("aria-pressed", "true");
        await expect(buttons.getByRole("button", { name: "Semana" })).toHaveCount(0);
        await expect(page.getByRole("heading", { name: "Próximas citas" })).toBeVisible();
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
    expect(route.request().postDataJSON()).toMatchObject({
      clinicianId: "clinician", startsAt: "2027-01-06T17:30:00.000Z", endsAt: "2027-01-06T18:30:00.000Z",
      sessionNumber: 3,
    });
    await route.fulfill({ status: 409, json: { code: "APPOINTMENT_OVERLAP" } });
  });

  await page.goto("/agenda");
  const requestButton = page.getByRole("button", { name: "Solicitar cita", exact: true });
  await requestButton.click();
  const dialog = page.getByRole("dialog", { name: "Solicitar cita" });
  const start = dialog.getByLabel("Inicio", { exact: true });
  const end = dialog.getByLabel("Fin", { exact: true });
  const sessionNumber = dialog.getByLabel("Número de sesión");
  await expect(start).toHaveValue("");
  await expect(end).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(requestButton).toBeFocused();

  await page.getByRole("button", { name: "Mes", exact: true }).click();
  const cell = page.getByRole("region", { name: "Calendario de citas" }).locator('[data-date="2027-01-06"]');
  const day = cell.getByRole("link", { name: /^Solicitar cita:/ });
  await cell.click({ position: { x: 5, y: 45 } });
  await expect(start).toHaveValue("2027-01-06T09:00");
  await expect(end).toHaveValue("2027-01-06T10:00");
  await dialog.getByRole("button", { name: "Cerrar" }).click();
  await expect(day).toBeFocused();

  await day.press("Enter");
  await expect(start).toHaveValue("2027-01-06T09:00");
  await start.fill("2027-01-06T11:30");
  await end.fill("2027-01-06T12:30");
  await sessionNumber.fill("3");
  await dialog.getByRole("button", { name: "Enviar solicitud" }).click();
  await expect(dialog.getByRole("alert")).toContainText("El horario se solapa");
  await expect(start).toHaveValue("2027-01-06T11:30");
  await expect(end).toHaveValue("2027-01-06T12:30");
  await expect(sessionNumber).toHaveValue("3");
});
