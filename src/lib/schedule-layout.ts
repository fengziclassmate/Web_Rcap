import type { ScheduleEvent } from "@/lib/types";

type ScheduleEventSegmentRole = "single" | "starts" | "continues";

export type ScheduleEventSegment<TEvent extends ScheduleEvent = ScheduleEvent> = TEvent & {
  segmentId: string;
  sourceId: string;
  sourceDate: string;
  sourceStartHour: number;
  sourceEndHour: number;
  displayDate: string;
  segmentRole: ScheduleEventSegmentRole;
  continuesFromPreviousDay: boolean;
  continuesToNextDay: boolean;
};

export type PositionedScheduleEvent<TEvent extends ScheduleEvent = ScheduleEvent> = TEvent & {
  lane: number;
  laneCount: number;
  conflictGroupId: string;
};

const dayHourCount = 24;
const minutesPerHour = 60;
const minutesPerDay = dayHourCount * minutesPerHour;
const millisecondsPerDay = 86_400_000;

export function getCenteredScrollTop({
  currentScrollTop,
  containerTop,
  containerHeight,
  itemTop,
  itemHeight,
}: {
  currentScrollTop: number;
  containerTop: number;
  containerHeight: number;
  itemTop: number;
  itemHeight: number;
}) {
  return Math.max(
    0,
    currentScrollTop + itemTop - containerTop - (containerHeight - itemHeight) / 2,
  );
}

function scheduleMinute(hour: number) {
  // The grid displays whole minutes. Binary fractions of an hour can otherwise make adjacent times overlap.
  return Math.round(hour * minutesPerHour);
}

export function doScheduleEventsOverlap(a: ScheduleEvent, b: ScheduleEvent) {
  return scheduleMinute(a.startHour) < scheduleMinute(b.endHour)
    && scheduleMinute(b.startHour) < scheduleMinute(a.endHour);
}

function isCrossDayScheduleEvent(event: Pick<ScheduleEvent, "startHour" | "endHour">) {
  return event.endHour < event.startHour;
}

export function getScheduleEventDurationHour(
  event: Pick<ScheduleEvent, "startHour" | "endHour"> & Partial<Pick<ScheduleEvent, "date" | "endDate">>,
) {
  if (event.date && event.endDate) return (isoDateToDayNumber(event.endDate) - isoDateToDayNumber(event.date)) * 24 + event.endHour - event.startHour;
  if (event.endHour > event.startHour) return event.endHour - event.startHour;
  if (event.endHour < event.startHour) return dayHourCount - event.startHour + event.endHour;
  return 0;
}

function isoDateToDayNumber(dateIso: string) {
  const [year, month, day] = dateIso.split("-").map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / millisecondsPerDay);
}

function dayNumberToIsoDate(dayNumber: number) {
  return new Date(dayNumber * millisecondsPerDay).toISOString().slice(0, 10);
}

/** Moves the whole event relative to the grabbed segment, including overnight tails. */
export function moveScheduleEvent(
  event: ScheduleEvent,
  segmentDate: string,
  targetDate: string,
  targetSegmentStartHour: number,
): Pick<ScheduleEvent, "date" | "endDate" | "startHour" | "endHour"> {
  const segmentStartHour = segmentDate === event.date ? event.startHour : 0;
  const shiftMinutes = (isoDateToDayNumber(targetDate) - isoDateToDayNumber(segmentDate)) * minutesPerDay
    + Math.round((targetSegmentStartHour - segmentStartHour) * minutesPerHour);
  const start = isoDateToDayNumber(event.date) * minutesPerDay + Math.round(event.startHour * minutesPerHour) + shiftMinutes;
  const durationMinutes = Math.round(getScheduleEventDurationHour(event) * minutesPerHour);
  const end = start + durationMinutes;
  const startDay = Math.floor(start / minutesPerDay);
  const endWithinStartDay = end - startDay * minutesPerDay;
  const explicitEnd = Boolean(event.endDate) || durationMinutes >= minutesPerDay;
  return {
    date: dayNumberToIsoDate(startDay),
    ...(explicitEnd ? { endDate: dayNumberToIsoDate(Math.floor(end / minutesPerDay)) } : {}),
    startHour: (start - startDay * minutesPerDay) / minutesPerHour,
    endHour: (explicitEnd ? end % minutesPerDay : endWithinStartDay <= minutesPerDay ? endWithinStartDay : end % minutesPerDay) / minutesPerHour,
  };
}

/** Applies one snapped offset to the group, preserving durations and spacing. */
export function moveScheduleEvents(
  events: ScheduleEvent[],
  anchorEventId: string,
  segmentDate: string,
  targetDate: string,
  targetSegmentStartHour: number,
): ScheduleEvent[] {
  const anchor = events.find((event) => event.id === anchorEventId);
  if (!anchor) return [];
  const segmentStartHour = segmentDate === anchor.date ? anchor.startHour : 0;
  const shiftMinutes = (isoDateToDayNumber(targetDate) - isoDateToDayNumber(segmentDate)) * minutesPerDay
    + Math.round((targetSegmentStartHour - segmentStartHour) * minutesPerHour);
  return events.map((event) => ({
    ...event,
    ...moveScheduleEvent(event, event.date, event.date, event.startHour + shiftMinutes / minutesPerHour),
  }));
}

/**
 * Finds the first interval at or after the requested drop position that does
 * not overlap another event. Minute-based arithmetic keeps adjacent 15-minute
 * cards exact and also lets the search continue across midnight.
 */
export function findNextAvailableScheduleSlot({
  events,
  excludeEventId,
  targetDate,
  targetStartHour,
  durationHour,
  searchThroughDate = targetDate,
}: {
  events: ScheduleEvent[];
  excludeEventId: string;
  targetDate: string;
  targetStartHour: number;
  durationHour: number;
  searchThroughDate?: string;
}) {
  const durationMinutes = Math.max(1, Math.round(durationHour * minutesPerHour));
  const searchEndExclusive =
    (isoDateToDayNumber(searchThroughDate) + 1) * minutesPerDay;
  let candidateStart =
    isoDateToDayNumber(targetDate) * minutesPerDay +
    Math.round(targetStartHour * minutesPerHour);

  const occupiedIntervals = events
    .filter((event) => event.id !== excludeEventId)
    .map((event) => {
      const start =
        isoDateToDayNumber(event.date) * minutesPerDay +
        Math.round(event.startHour * minutesPerHour);
      const duration = Math.round(getScheduleEventDurationHour(event) * minutesPerHour);
      return { start, end: start + duration };
    })
    .filter((interval) => interval.end > interval.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  for (const interval of occupiedIntervals) {
    if (interval.end <= candidateStart) continue;
    if (interval.start >= candidateStart + durationMinutes) break;
    candidateStart = interval.end;
  }

  const candidateEnd = candidateStart + durationMinutes;
  if (candidateEnd > searchEndExclusive) return null;

  const startDayNumber = Math.floor(candidateStart / minutesPerDay);
  const startMinuteOfDay = candidateStart - startDayNumber * minutesPerDay;
  const endMinuteOfDay = candidateEnd - startDayNumber * minutesPerDay;

  return {
    date: dayNumberToIsoDate(startDayNumber),
    ...(durationHour >= 24 ? { endDate: dayNumberToIsoDate(Math.floor(candidateEnd / minutesPerDay)) } : {}),
    startHour: startMinuteOfDay / minutesPerHour,
    endHour:
      durationHour >= 24 ? (candidateEnd % minutesPerDay) / minutesPerHour : endMinuteOfDay <= minutesPerDay
        ? endMinuteOfDay / minutesPerHour
        : (endMinuteOfDay - minutesPerDay) / minutesPerHour,
  };
}

export function getScheduleEventVisualMetrics(
  event: Pick<ScheduleEvent, "startHour" | "endHour">,
  hourCellHeight: number,
) {
  const rawHeight = Math.max(0, event.endHour - event.startHour) * hourCellHeight;
  const verticalInset = rawHeight >= 32 ? 4 : rawHeight >= 16 ? 1 : 0.5;

  return {
    top: event.startHour * hourCellHeight + verticalInset,
    height: Math.max(1, rawHeight - verticalInset * 2),
  };
}

function addDaysToIsoDate(dateIso: string, amount: number) {
  const [year, month, day] = dateIso.split("-").map(Number);
  const date = new Date(year, month - 1, day + amount);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function getSegmentBase<TEvent extends ScheduleEvent>(event: TEvent) {
  return {
    sourceId: event.id,
    sourceDate: event.date,
    sourceStartHour: event.startHour,
    sourceEndHour: event.endHour,
  };
}

export function splitScheduleEventByDay<TEvent extends ScheduleEvent>(
  event: TEvent,
): ScheduleEventSegment<TEvent>[] {
  // Minute precision excludes zero-length remnants caused by floating-point time edits.
  if (Math.round(getScheduleEventDurationHour(event) * minutesPerHour) <= 0) return [];
  const segmentBase = getSegmentBase(event);
  if (event.endDate && event.endDate > event.date) {
    const segments: ScheduleEventSegment<TEvent>[] = [];
    for (let date = event.date; date <= event.endDate; date = addDaysToIsoDate(date, 1)) {
      const startHour = date === event.date ? event.startHour : 0;
      const endHour = date === event.endDate ? event.endHour : 24;
      if (endHour <= startHour) continue;
      segments.push({ ...event, ...segmentBase, startHour, endHour,
        segmentId: `${event.id}::${date}::${date === event.date ? "starts" : "continues"}`,
        displayDate: date, segmentRole: date === event.date ? "starts" : "continues",
        continuesFromPreviousDay: date !== event.date, continuesToNextDay: date < event.endDate && !(event.endHour === 0 && addDaysToIsoDate(date, 1) === event.endDate),
      });
    }
    return segments;
  }
  if (!isCrossDayScheduleEvent(event)) {
    return [
      {
        ...event,
        ...segmentBase,
        segmentId: `${event.id}::${event.date}::single`,
        displayDate: event.date,
        segmentRole: "single",
        continuesFromPreviousDay: false,
        continuesToNextDay: false,
      },
    ];
  }

  const segments: ScheduleEventSegment<TEvent>[] = [];
  if (event.startHour < dayHourCount) {
    segments.push({
      ...event,
      ...segmentBase,
      segmentId: `${event.id}::${event.date}::starts`,
      displayDate: event.date,
      startHour: event.startHour,
      endHour: dayHourCount,
      segmentRole: "starts",
      continuesFromPreviousDay: false,
      continuesToNextDay: true,
    });
  }

  if (event.endHour > 0) {
    const nextDate = addDaysToIsoDate(event.date, 1);
    segments.push({
      ...event,
      ...segmentBase,
      segmentId: `${event.id}::${nextDate}::continues`,
      displayDate: nextDate,
      startHour: 0,
      endHour: event.endHour,
      segmentRole: "continues",
      continuesFromPreviousDay: true,
      continuesToNextDay: false,
    });
  }

  return segments;
}

export function toSourceScheduleEvent<TEvent extends ScheduleEvent>(
  segment: ScheduleEventSegment<TEvent>,
): TEvent {
  const event = { ...segment } as TEvent & Partial<ScheduleEventSegment<TEvent>>;
  delete event.segmentId;
  delete event.sourceId;
  delete event.sourceDate;
  delete event.sourceStartHour;
  delete event.sourceEndHour;
  delete event.displayDate;
  delete event.segmentRole;
  delete event.continuesFromPreviousDay;
  delete event.continuesToNextDay;

  return {
    ...event,
    id: segment.sourceId,
    date: segment.sourceDate,
    startHour: segment.sourceStartHour,
    endHour: segment.sourceEndHour,
  } as TEvent;
}

function sortScheduleEvents<TEvent extends ScheduleEvent>(events: TEvent[]) {
  return [...events].sort((a, b) => {
    return scheduleMinute(a.startHour) - scheduleMinute(b.startHour)
      || scheduleMinute(b.endHour) - scheduleMinute(a.endHour)
      || a.id.localeCompare(b.id);
  });
}

function splitConflictGroups<TEvent extends ScheduleEvent>(sortedEvents: TEvent[]) {
  const groups: TEvent[][] = [];
  let currentGroup: TEvent[] = [];
  let currentGroupEndMinute = -Infinity;

  sortedEvents.forEach((event) => {
    const endMinute = scheduleMinute(event.endHour);
    if (currentGroup.length === 0 || scheduleMinute(event.startHour) < currentGroupEndMinute) {
      currentGroup.push(event);
      currentGroupEndMinute = Math.max(currentGroupEndMinute, endMinute);
      return;
    }

    groups.push(currentGroup);
    currentGroup = [event];
    currentGroupEndMinute = endMinute;
  });

  if (currentGroup.length > 0) {
    groups.push(currentGroup);
  }

  return groups;
}

export function layoutOverlappingScheduleEvents<TEvent extends ScheduleEvent>(
  dayEvents: TEvent[],
): PositionedScheduleEvent<TEvent>[] {
  return splitConflictGroups(sortScheduleEvents(dayEvents)).flatMap((group, groupIndex) => {
    const laneEndMinutes: number[] = [];
    const positioned = group.map((event) => {
      const startMinute = scheduleMinute(event.startHour);
      let lane = laneEndMinutes.findIndex((endMinute) => startMinute >= endMinute);
      if (lane === -1) {
        lane = laneEndMinutes.length;
      }

      laneEndMinutes[lane] = scheduleMinute(event.endHour);
      return { event, lane };
    });
    const laneCount = Math.max(1, laneEndMinutes.length);
    const conflictGroupId = `group-${groupIndex}`;

    return positioned.map(({ event, lane }) => ({
      ...event,
      lane,
      laneCount,
      conflictGroupId,
    }));
  });
}
