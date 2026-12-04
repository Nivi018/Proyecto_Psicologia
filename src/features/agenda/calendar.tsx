import FullCalendar, { type DatesSetInfo, type EventInput } from "@fullcalendar/react";
import dayGrid from "@fullcalendar/react/daygrid";
import timeGrid from "@fullcalendar/react/timegrid";
import spanish from "@fullcalendar/react/locales/es";
import classicTheme from "@fullcalendar/react/themes/classic";
import "@fullcalendar/react/skeleton.css";
import "@fullcalendar/react/themes/classic/theme.css";
import "@fullcalendar/react/themes/classic/palette.css";
import type { Appointment } from "./api";
import { AGENDA_ZONE } from "./dates";
import { statusLabels, visibleTitle } from "./labels";

export type CalendarView = "dayGridMonth" | "timeGridWeek" | "timeGridDay";
export type CalendarRange = { start: number; end: number; date: string };

const plugins = [dayGrid, timeGrid, classicTheme];
const colors = {
  requested: "#835016",
  confirmed: "#146350",
  cancelled: "#535b65",
};

export default function AppointmentCalendar({ view, date, appointments, onRangeChange, onAppointment }: {
  view: CalendarView;
  date: string | undefined;
  appointments: Appointment[];
  onRangeChange: (range: CalendarRange) => void;
  onAppointment: (id: string) => void;
}) {
  const events: EventInput[] = appointments.map((appointment) => ({
    id: appointment.id,
    start: appointment.startsAt,
    end: appointment.endsAt,
    title: `${visibleTitle(appointment.title)} · ${statusLabels[appointment.status]}`,
    color: colors[appointment.status],
    textColor: "#fff",
  }));

  function datesChanged({ start, end, view: currentView }: DatesSetInfo) {
    onRangeChange({
      start: start.getTime(),
      end: end.getTime(),
      date: currentView.calendar.getDate().toISOString(),
    });
  }

  return (
    <div className="min-w-0 space-y-2">
      <p className="text-sm text-muted-foreground">
        Los espacios en blanco no indican disponibilidad. Selecciona una cita para ver su detalle en la lista.
      </p>
      <div role="region" aria-label="Calendario de citas" tabIndex={0} className="overflow-x-auto rounded-md border p-2">
        <div className={view === "timeGridWeek" ? "min-w-[44rem]" : view === "dayGridMonth" ? "min-w-[34rem]" : undefined}>
          <FullCalendar
            plugins={plugins}
            locale={spanish}
            timeZone={AGENDA_ZONE}
            firstDay={1}
            initialView={view}
            initialDate={date}
            headerToolbar={{ start: "title", end: "today prev,next" }}
            height={view === "dayGridMonth" ? "auto" : 580}
            allDaySlot={false}
            scrollTime="07:00:00"
            slotHeaderFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
            eventTimeFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
            events={events}
            editable={false}
            selectable={false}
            eventInteractive
            datesSet={datesChanged}
            eventClick={({ event }) => onAppointment(event.id)}
          />
        </div>
      </div>
    </div>
  );
}
