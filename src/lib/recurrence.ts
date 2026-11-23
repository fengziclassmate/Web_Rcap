import { addDays, differenceInCalendarDays } from "date-fns";

export { updateEventsLinkedToDailyTask } from "../../supabase/functions/_shared/linked-daily-task-events";

type RecurrenceKind = "daily" | "weekly";

export type RecurrenceConfig = {
  kind: RecurrenceKind;
  /** JS getDay(): 0=周日 … 6=周六 */
  weekdays?: number[];
};

export type RecurrenceInstanceOverride = Partial<{
  title: string;
  startHour: number;
  endHour: number;
  notes: string;
  requirements: string[];
  isCompleted: boolean;
  category: string;
  tag: string | null;
  linkedDailyTaskId: string;
}>;

/** 与 page 中 ScheduleEvent 对齐，供展开逻辑使用（避免引用 app） */
export type ExpandableScheduleEvent = {
  endDate?: string;
  id: string;
  date: string;
  startHour: number;
  endHour: number;
  title: string;
  notes: string;
  requirements: string[];
  isCompleted: boolean;
  category: string;
  tag: string | null;
  linkedDailyTaskId?: string;
  recurrence?: RecurrenceConfig | null;
  exceptionDates?: string[];
  recurrenceOverrides?: Record<string, RecurrenceInstanceOverride>;
  /** 不生成此日及之后的实例（ISO yyyy-MM-dd，含当日不生成） */
  recurrenceEndExclusive?: string | null;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function parseSyntheticEventId(id: string): { masterId: string; occurrenceDate: string } | null {
  if (!id.includes("__")) return null;
  const i = id.lastIndexOf("__");
  const masterId = id.slice(0, i);
  const occurrenceDate = id.slice(i + 2);
  if (!ISO_DATE.test(occurrenceDate)) return null;
  return { masterId, occurrenceDate };
}

/**
 * 将移动到其他日期或需要明确跨日结束日期的单次循环实例从系列中拆出。
 * 原日期加入例外列表，实例已有覆盖内容会继承到新的普通行程中。
 */
export function moveRecurrenceOccurrence<T extends ExpandableScheduleEvent>(
  events: T[],
  occurrenceId: string,
  patch: Partial<T>,
  detachedId: string,
): T[] {
  const parsed = parseSyntheticEventId(occurrenceId);
  const targetDate = patch.date;
  if (!parsed || !targetDate || (targetDate === parsed.occurrenceDate && !(patch.endDate && patch.endDate > targetDate))) return events;

  let detachedEvent: T | null = null;
  const nextEvents = events.map((event) => {
    if (event.id !== parsed.masterId || !event.recurrence?.kind) return event;

    const currentOverride = event.recurrenceOverrides?.[parsed.occurrenceDate] ?? {};
    const nextOverrides = { ...(event.recurrenceOverrides ?? {}) };
    delete nextOverrides[parsed.occurrenceDate];

    detachedEvent = {
      ...event,
      ...currentOverride,
      ...patch,
      id: detachedId,
      date: targetDate,
      recurrence: null,
      exceptionDates: [],
      recurrenceOverrides: {},
      recurrenceEndExclusive: null,
    } as T;

    return {
      ...event,
      exceptionDates: [
        ...new Set([...(event.exceptionDates ?? []), parsed.occurrenceDate]),
      ],
      recurrenceOverrides: nextOverrides,
    };
  });

  return detachedEvent ? [...nextEvents, detachedEvent] : events;
}

export function updateRecurrenceFuture<T extends ExpandableScheduleEvent>(
  events: T[],
  occurrenceId: string,
  patch: Partial<T>,
  futureSeriesId: string,
): T[] {
  const parsed = parseSyntheticEventId(occurrenceId);
  if (!parsed) return events;

  let futureSeries: T | null = null;
  const nextEvents = events.map((event) => {
    if (event.id !== parsed.masterId || !event.recurrence?.kind) return event;

    const splitDate = parsed.occurrenceDate;
    const targetDate = patch.date ?? splitDate;
    const shift = differenceInCalendarDays(parseISODateLocal(targetDate), parseISODateLocal(splitDate));
    const shifted = (date: string) => formatISODateLocal(addDays(parseISODateLocal(date), shift));
    const selectedOverride = event.recurrenceOverrides?.[splitDate] ?? {};
    const appliedPatch = pickRecurrenceOverridePatch(patch);
    const selectedRemainder = { ...selectedOverride };
    for (const key of Object.keys(appliedPatch) as Array<keyof RecurrenceInstanceOverride>) {
      delete selectedRemainder[key];
    }

    const pastOverrides: Record<string, RecurrenceInstanceOverride> = {};
    const futureOverrides: Record<string, RecurrenceInstanceOverride> = {};
    for (const [date, override] of Object.entries(event.recurrenceOverrides ?? {})) {
      if (date < splitDate) pastOverrides[date] = override;
      if (date > splitDate) futureOverrides[shifted(date)] = override;
    }
    if (Object.keys(selectedRemainder).length > 0) {
      futureOverrides[targetDate] = selectedRemainder;
    }

    const pastExceptions = (event.exceptionDates ?? []).filter((date) => date < splitDate);
    const futureExceptions = (event.exceptionDates ?? []).filter((date) => date >= splitDate).map(shifted);
    const nextFutureSeries = {
      ...event,
      ...patch,
      id: splitDate === event.date ? event.id : futureSeriesId,
      date: targetDate,
      ...(event.endDate && !Object.hasOwn(patch, "endDate") ? { endDate: formatISODateLocal(addDays(parseISODateLocal(targetDate), differenceInCalendarDays(parseISODateLocal(event.endDate), parseISODateLocal(event.date)))) } : {}),
      recurrence: event.recurrence.kind === "weekly" && shift ? { ...event.recurrence, weekdays: (event.recurrence.weekdays?.length ? event.recurrence.weekdays : [parseISODateLocal(event.date).getDay()]).map((day) => ((day + shift) % 7 + 7) % 7).sort((a, b) => a - b) } : event.recurrence,
      exceptionDates: futureExceptions,
      recurrenceOverrides: futureOverrides,
      recurrenceEndExclusive: patch.recurrenceEndExclusive !== undefined
        ? patch.recurrenceEndExclusive
        : event.recurrenceEndExclusive && shifted(event.recurrenceEndExclusive),
    } as T;

    if (splitDate === event.date) return nextFutureSeries;
    futureSeries = nextFutureSeries;
    return {
      ...event,
      exceptionDates: pastExceptions,
      recurrenceOverrides: pastOverrides,
      recurrenceEndExclusive: splitDate,
    } as T;
  });

  return futureSeries ? [...nextEvents, futureSeries] : nextEvents;
}

function parseISODateLocal(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function formatISODateLocal(d: Date): string {
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${mo}-${day}`;
}

function maxDateStr(a: string, b: string): string {
  return a > b ? a : b;
}

function matchesRecurrenceDay(rule: RecurrenceConfig, date: Date) {
  return rule.kind === "daily" || (rule.kind === "weekly" && Boolean(rule.weekdays?.includes(date.getDay())));
}

export const maxRecurrenceCount = 999;

export function getLastRecurrenceDate(startDate: string, rule: RecurrenceConfig, exceptionDates: string[], count: number): string | null {
  if (!Number.isInteger(count) || count < 1 || count > maxRecurrenceCount) return null;
  if (rule.kind === "weekly" && !rule.weekdays?.some((day) => Number.isInteger(day) && day >= 0 && day <= 6)) return null;
  if (!ISO_DATE.test(startDate)) return null;

  let date = parseISODateLocal(startDate);
  if (formatISODateLocal(date) !== startDate) return null;
  const exceptions = new Set(exceptionDates);
  let remaining = count;
  // The stored exclusive cutoff also needs to fit the four-digit ISO date format.
  const latestCutoff = new Date(9999, 11, 31);
  while (date < latestCutoff) {
    const occurrenceDate = formatISODateLocal(date);
    if (matchesRecurrenceDay(rule, date) && !exceptions.has(occurrenceDate)) {
      remaining -= 1;
      if (remaining === 0) return occurrenceDate;
    }
    date = addDays(date, 1);
  }
  return null;
}

function enumerateOccurrenceDates(
  master: ExpandableScheduleEvent,
  rangeStartStr: string,
  rangeEndStr: string,
): string[] {
  const anchor = master.date;
  const start = maxDateStr(anchor, rangeStartStr);
  const result: string[] = [];
  let cur = parseISODateLocal(start);
  const end = parseISODateLocal(rangeEndStr);
  const rule = master.recurrence;
  if (!rule?.kind) return result;

  while (cur <= end) {
    const d = formatISODateLocal(cur);
    if (master.recurrenceEndExclusive && d >= master.recurrenceEndExclusive) {
      break;
    }
    if (d >= anchor && matchesRecurrenceDay(rule, cur)) result.push(d);
    cur = addDays(cur, 1);
  }
  return result;
}

/**
 * 将存储中的主事件（含循环定义）展开为当前视图范围内的展示用事件。
 * 循环实例的 id 为 `${masterId}__${yyyy-MM-dd}`，且不携带 recurrence 字段。
 */
export function expandScheduleEvents(
  events: ExpandableScheduleEvent[],
  rangeStartStr: string,
  rangeEndStr: string,
): ExpandableScheduleEvent[] {
  const out: ExpandableScheduleEvent[] = [];
  for (const e of events) {
    if (!e.recurrence?.kind) {
      if ((e.endDate ?? e.date) >= rangeStartStr && e.date <= rangeEndStr) {
        out.push(e);
      }
      continue;
    }
    for (const d of enumerateOccurrenceDates(e, rangeStartStr, rangeEndStr)) {
      if (e.exceptionDates?.includes(d)) continue;
      const ov = e.recurrenceOverrides?.[d] ?? {};
      out.push({
        ...e,
        ...ov,
        date: d,
        ...(e.endDate ? { endDate: formatISODateLocal(addDays(parseISODateLocal(d), differenceInCalendarDays(parseISODateLocal(e.endDate), parseISODateLocal(e.date)))) } : {}),
        id: `${e.id}__${d}`,
        recurrence: undefined,
        exceptionDates: undefined,
        recurrenceOverrides: undefined,
        recurrenceEndExclusive: undefined,
      });
    }
  }
  return out;
}

const RECURRENCE_INSTANCE_OVERRIDE_KEYS = [
  "title",
  "startHour",
  "endHour",
  "notes",
  "requirements",
  "isCompleted",
  "category",
  "tag",
  "linkedDailyTaskId",
] as const;


export function pickRecurrenceOverridePatch(
  patch: Partial<ExpandableScheduleEvent>,
): RecurrenceInstanceOverride {
  const o: RecurrenceInstanceOverride = {};
  for (const key of RECURRENCE_INSTANCE_OVERRIDE_KEYS) {
    if (key in patch && patch[key] !== undefined) {
      (o as Record<string, unknown>)[key] = patch[key];
    }
  }
  return o;
}

export function getLinkedDailyTaskIdsForEventUpdate(
  events: ExpandableScheduleEvent[],
  eventId: string,
  scope: "occurrence" | "future" = "occurrence",
): string[] {
  const parsed = parseSyntheticEventId(eventId);
  if (!parsed) {
    const linkedDailyTaskId = events.find((event) => event.id === eventId)?.linkedDailyTaskId;
    return linkedDailyTaskId ? [linkedDailyTaskId] : [];
  }

  const master = events.find((event) => event.id === parsed.masterId);
  if (!master) return [];
  if (scope === "future") {
    return [
      ...new Set([
        master.linkedDailyTaskId,
        ...Object.entries(master.recurrenceOverrides ?? {})
          .filter(([date]) => date >= parsed.occurrenceDate)
          .map(([, override]) => override.linkedDailyTaskId),
      ].filter((taskId): taskId is string => Boolean(taskId))),
    ];
  }

  const linkedDailyTaskId =
    master.recurrenceOverrides?.[parsed.occurrenceDate]?.linkedDailyTaskId
    ?? master.linkedDailyTaskId;
  return linkedDailyTaskId ? [linkedDailyTaskId] : [];
}

export function unlinkDailyTaskFromEvents<T extends ExpandableScheduleEvent>(
  events: T[],
  taskId: string,
): T[] {
  return events.map((event) => {
    const baseChanged = event.linkedDailyTaskId === taskId;
    let overridesChanged = false;
    const nextOverrides = Object.fromEntries(
      Object.entries(event.recurrenceOverrides ?? {}).map(([date, override]) => {
        if (override.linkedDailyTaskId !== taskId) return [date, override];
        overridesChanged = true;
        const unlinkedOverride = { ...override };
        delete unlinkedOverride.linkedDailyTaskId;
        return [date, unlinkedOverride];
      }),
    );

    if (!baseChanged && !overridesChanged) return event;
    const unlinkedEvent = { ...event };
    delete unlinkedEvent.linkedDailyTaskId;
    return {
      ...(baseChanged ? unlinkedEvent : event),
      ...(overridesChanged ? { recurrenceOverrides: nextOverrides } : {}),
    } as T;
  });
}

type LinkedScheduleTask = {
  id: string;
  name: string;
  dueDate: string;
  done: boolean;
  completedAt?: string | null;
};

export function updateTasksLinkedToScheduleEvent<T extends LinkedScheduleTask>(
  tasks: T[],
  linkedTaskIds: ReadonlySet<string>,
  patch: Partial<Pick<ExpandableScheduleEvent, "title" | "date" | "isCompleted">> & { dateShift?: { from: string; days: number } },
  completedAt: string,
): T[] {
  const hasTitleUpdate = typeof patch.title === "string";
  const hasDateUpdate = typeof patch.date === "string";
  const hasCompletionUpdate = typeof patch.isCompleted === "boolean";
  if (!hasTitleUpdate && !hasDateUpdate && !hasCompletionUpdate) return tasks;

  return tasks.map((task) => {
    if (!linkedTaskIds.has(task.id)) return task;
    return {
      ...task,
      ...(hasTitleUpdate ? { name: patch.title } : {}),
      ...(hasDateUpdate ? { dueDate: patch.dateShift
        ? task.dueDate >= patch.dateShift.from && ISO_DATE.test(task.dueDate) ? formatISODateLocal(addDays(parseISODateLocal(task.dueDate), patch.dateShift.days)) : task.dueDate
        : patch.date } : {}),
      ...(hasCompletionUpdate
        ? {
            done: patch.isCompleted,
            completedAt: patch.isCompleted
              ? task.completedAt ?? completedAt
              : null,
          }
        : {}),
    } as T;
  });
}

/** 周一=1 … 周日=0，用于 UI 展示顺序 */
export const WEEKDAY_UI_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export const WEEKDAY_SHORT_LABEL: Record<number, string> = {
  0: "日",
  1: "一",
  2: "二",
  3: "三",
  4: "四",
  5: "五",
  6: "六",
};

export function parseExceptionDateList(text: string): string[] {
  const raw = text
    .split(/[\s,，;；]+/g)
    .map((s) => s.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const s of raw) {
    if (ISO_DATE.test(s)) out.push(s);
  }
  return [...new Set(out)];
}
