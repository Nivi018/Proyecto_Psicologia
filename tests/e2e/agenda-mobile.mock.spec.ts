import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });

test("una solicitud cabe en móvil y se puede completar por toque", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-01-05T18:00:00Z"));
  await page.route("**/api/v1/me", (route) => route.fulfill({ json: {
    id: "patient", role: "patient", email: "paciente@fixture.test", givenName: "Cuenta", familyName: "Ficticia",
  } }));
  await page.route("**/api/v1/me/assignments", (route) => route.fulfill({ json: [{
    assignmentId: "assignment", clinicianId: "clinician", givenName: "Profesional", familyName: "Asignado",
  }] }));
  await page.route("**/api/v1/appointments?*", (route) => route.fulfill({ json: {
    items: [], limit: 20, offset: 0, hasMore: false,
  } }));
  await page.route("**/api/v1/appointments", async (route) => {
    const body = route.request().postDataJSON();
    expect(body).toEqual({
      title: expect.any(String), clinicianId: "clinician", startsAt: "2027-01-06T17:30:00.000Z",
    });
    await route.fulfill({ status: 201, json: {
      ...body, id: "cita-movil", patientId: "patient", sessionNumber: null, status: "requested",
      endsAt: "2027-01-06T18:30:00.000Z",
      createdAt: "2027-01-05T18:00:00.000Z", updatedAt: "2027-01-05T18:00:00.000Z",
    } });
  });

  await page.goto("/agenda");
  await page.getByRole("button", { name: "Solicitar cita", exact: true }).tap();
  const dialog = page.getByRole("dialog", { name: "Solicitar cita" });
  await expect(dialog).toBeVisible();
  const fits = await dialog.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    const viewport = element.ownerDocument.documentElement;
    return bounds.left >= 0 && bounds.right <= viewport.clientWidth
      && viewport.scrollWidth === viewport.clientWidth;
  });
  expect(fits).toBe(true);
  await dialog.locator('input[type="datetime-local"]').fill("2027-01-06T11:30");
  await dialog.getByRole("button", { name: "Enviar solicitud" }).tap();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Solicitud registrada" })).toBeVisible();
});
