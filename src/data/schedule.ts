import { v5 } from "uuid";
import type { SessionData } from "./model";

export const cycleLength = 14;
const firstMonday = Date.UTC(1970, 0, 5);
const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

// Stored day 1 is Monday, so day 14 is the Sunday that opens the first row.
export const scheduleDays = Array.from({ length: cycleLength }, (_, index) => {
  const weekday = weekdays[index % weekdays.length];
  const week = Math.floor(index / weekdays.length) + 1;
  return {
    day: index === 0 ? cycleLength : index,
    weekday,
    label: `${weekday} · Week ${week}`,
  };
});

export function scheduleDayLabel(day: number) {
  return scheduleDays[day % cycleLength].label;
}

export function cycleDay(date: Date) {
  // Count local calendar dates, including 23- and 25-hour days.
  const midnight = Date.UTC(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  );
  const days = (midnight - firstMonday) / 86_400_000;
  return (((days % cycleLength) + cycleLength) % cycleLength) + 1;
}

export function planDay(s: SessionData, day: number, routineId: string | null) {
  if (!Number.isInteger(day) || day < 1 || day > cycleLength)
    throw Error("Choose a day in the two-week schedule.");
  if (routineId && !s.data.routines[routineId])
    throw Error("This routine was deleted.");
  const plans = s.data.schedule_days;
  const current = Object.values(plans).find((plan) => plan.day === day);
  if (routineId) {
    // Two offline devices assigning the same day must edit the same record.
    const id = current?.id ?? v5(`schedule-day-${day}`, s.owner);
    plans[id] = { id, day, routine_id: routineId };
  } else if (current) delete plans[current.id];
}
