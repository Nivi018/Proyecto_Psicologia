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
      const event = calendar.getByRole("button", { name: /(?:^|\s)0?9:00.*Sesión de orientación.*Confirmada/i });
      await expect(event).toBeVisible();
      await event.press("Enter");
      await expect(page.getByRole("listitem").filter({ hasText: "Sesión 7" })).toBeFocused();
    } finally {
      await context.close();
    }
  });
}
