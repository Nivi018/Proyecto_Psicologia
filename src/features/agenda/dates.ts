import { DateTime } from "luxon";

export const AGENDA_ZONE = "America/Mexico_City";
const agendaLocale = "es-MX";

export function agendaDateTime(iso: string) {
  return DateTime.fromISO(iso, { zone: AGENDA_ZONE, locale: agendaLocale });
}

export function toLocalInput(iso: string) {
  const dateTime = agendaDateTime(iso);
  return dateTime.toISO({ includeOffset: false, suppressMilliseconds: true }) ?? "";
}

export function localInputToUtc(input: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/.test(input)) {
    return null;
  }
  const local = agendaDateTime(input);
  // Luxon moves nonexistent wall times forward and can choose either offset when ambiguous.
  if (!local.isValid || local.toFormat("yyyy-MM-dd'T'HH:mm") !== input.slice(0, 16)
      || local.getPossibleOffsets().length !== 1) {
    return null;
  }
  const utc = local.toUTC();
  return utc.year >= 1 && utc.year <= 9999 ? utc.toISO() : null;
}

export function overlapsRange(startsAt: string, endsAt: string, range: { start: number; end: number }) {
  return Date.parse(startsAt) < range.end && Date.parse(endsAt) > range.start;
}
