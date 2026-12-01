import { addDays, format, parseISO } from "date-fns";
import { expandScheduleEvents } from "@/lib/recurrence";
import type { ScheduleEvent } from "@/lib/types";

export function eventTiming(event: ScheduleEvent) {
  const day = parseISO(event.date);
  const start = new Date(day);
  start.setMinutes(Math.round(event.startHour * 60));
  const end = event.endDate ? parseISO(event.endDate) : addDays(day, event.endHour < event.startHour ? 1 : 0);
  end.setMinutes(Math.round(event.endHour * 60));
  return { event, start, end };
}

export function eventTimingsInRange(events: ScheduleEvent[], from: string, to: string) {
  // Include overnight occurrences and ongoing multi-day events.
  return expandScheduleEvents(events, format(addDays(parseISO(from), -1), "yyyy-MM-dd"), to).map((event) => eventTiming(event as ScheduleEvent));
}

export function nextEventTiming(events: ScheduleEvent[], now: Date) {
  const timings = eventTimingsInRange(events, format(now, "yyyy-MM-dd"), format(addDays(now, 366), "yyyy-MM-dd"))
    .filter((item) => !item.event.isCompleted && item.end > item.start && item.end > now);
  const active = timings.filter((item) => item.start <= now).sort((a, b) => +a.end - +b.end)[0];
  const upcoming = timings.filter((item) => item.start > now).sort((a, b) => +a.start - +b.start)[0];
  const next = active ?? upcoming;
  if (!next) return null;
  return { ...next, phase: active ? "进行中" : "待开始", conflicts: timings.filter((item) => item.event.id !== next.event.id && item.start < next.end && item.end > next.start).length };
}

export function remainingScheduleMinutes(events: ScheduleEvent[], now: Date, startHour: number, endHour: number) {
  const date = format(now, "yyyy-MM-dd");
  const startMinute = Math.max(startHour * 60, now.getHours() * 60 + now.getMinutes());
  const endMinute = endHour * 60;
  if (startMinute >= endMinute) return 0;

  const midnight = parseISO(date).getTime();
  const intervals = eventTimingsInRange(events, date, date).map(({ start, end }) => ({
    start: Math.max(startMinute, (start.getTime() - midnight) / 60000),
    end: Math.min(endMinute, (end.getTime() - midnight) / 60000),
  })).filter(({ start, end }) => start < end).sort((a, b) => a.start - b.start);
  let occupied = 0;
  let coveredUntil = startMinute;
  for (const { start, end } of intervals) {
    occupied += Math.max(0, end - Math.max(start, coveredUntil));
    coveredUntil = Math.max(coveredUntil, end);
  }
  return Math.max(0, endMinute - startMinute - occupied);
}
