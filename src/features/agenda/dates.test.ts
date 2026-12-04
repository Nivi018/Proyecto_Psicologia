import { describe, expect, it } from "vitest";
import { agendaDateTime, localInputToUtc, overlapsRange, toLocalInput } from "./dates";

describe("horarios de la agenda en Ciudad de México", () => {
  it("convierte la hora local en UTC sin asumir el huso horario del navegador", () => {
    expect(localInputToUtc("2026-07-15T09:30")).toBe("2026-07-15T15:30:00.000Z");
    expect(localInputToUtc("2022-07-15T09:30")).toBe("2022-07-15T14:30:00.000Z");
  });

  it("conserva el día local y la precisión al precargar una cita", () => {
    const iso = "2026-01-01T01:30:45.123Z";
    expect(toLocalInput(iso)).toBe("2025-12-31T19:30:45.123");
    expect(localInputToUtc(toLocalInput(iso))).toBe(iso);
    expect(agendaDateTime("2025-12-31T19:30:45.123-06:00").toUTC().toISO()).toBe(iso);
  });

  it("rechaza días inválidos y horas inexistentes o ambiguas", () => {
    expect(localInputToUtc("2026-02-30T09:30")).toBeNull();
    expect(localInputToUtc("2022-04-03T02:30")).toBeNull();
    expect(localInputToUtc("2022-10-30T01:30")).toBeNull();
    expect(localInputToUtc("2026-12-31T24:00")).toBeNull();
  });

  it("incluye citas que cruzan el inicio del rango y excluye las que solo tocan un límite", () => {
    const sunday = agendaDateTime("2026-05-31");
    const range = { start: sunday.toMillis(), end: sunday.plus({ days: 1 }).toMillis() };
    expect(overlapsRange("2026-05-30T23:30-06:00", "2026-05-31T00:30-06:00", range)).toBe(true);
    expect(overlapsRange("2026-05-30T23:30-06:00", "2026-05-31T00:00-06:00", range)).toBe(false);
    expect(overlapsRange("2026-06-01T00:00-06:00", "2026-06-01T01:00-06:00", range)).toBe(false);
  });
});
