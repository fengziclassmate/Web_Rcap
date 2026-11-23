import { normalizeEventTag } from "@/lib/event-tags";
import { maxWeekRangeDays } from "@/lib/date-utils";
import { normalizeScheduleTemplates } from "./schedule-templates";
import { normalizeProjectTaskLink } from "./project-schedule";
import { getScheduleEventDurationHour } from "./schedule-layout";
import { defaultDashboardSectionOrder, normalizeDashboardSectionOrder } from "@/lib/dashboard-sections";
import { normalizeFollowUpStatus } from "@/lib/follow-up";
import { format } from "date-fns";
import { normalizeCategoryDefList } from "./categories";
import { pickRecurrenceOverridePatch, type RecurrenceConfig } from "@/lib/recurrence";
import type {
  AnnualTask,
  DashboardUiPreferences,
  FootprintItem,
  LongTask,
  KnowledgeWorkType,
  Priority,
  ProjectCheckin,
  ProjectCheckinArchive,
  ScheduleEvent,
  ShoppingItem,
  TaskUncertaintyLevel,
  TaskUncertaintyProfile,
} from "@/lib/types";
import type { Achievement } from "@/lib/achievements";
import { DEFAULT_SCHEDULE_CATEGORY, normalizeScheduleCategory } from "@/lib/categories";

export const defaultDashboardUiPreferences: DashboardUiPreferences = {
  taskConsoleCollapsed: false,
  taskConsolePosition: "right",
  visibleWeekdays: [1, 2, 3, 4, 5, 6, 0],
  weekDateRange: null,
  confirmDangerousActions: true,
  dashboardSectionOrder: defaultDashboardSectionOrder,
  projectBoardsSectionOpen: true,
  projectWorkspaceExpandedTasks: [],
  executionSectionOpen: true,
  followUpSectionOpen: true,
  capacityStartHour: 9,
  capacityEndHour: 22,
  scheduleTemplates: normalizeScheduleTemplates(undefined),
  timeGranularity: 60,
  dailyTaskSortMode: "time",
  annualSectionOpen: false,
  shoppingSectionOpen: false,
  longTaskSectionOpen: false,
  completedSectionOpen: true,
  dailyTaskSectionOpen: true,
  deadlineRadarSectionOpen: true,
  dailyArchiveSectionOpen: false,
  projectSectionOpen: false,
  routineCheckinSectionOpen: false,
  achievementSectionOpen: false,
  footprintSectionOpen: false,
  expandedTasks: [],
  expandedCompletedTasks: [],
  expandedProjects: [],
  expandedFootprints: [],
};

const validTimeGranularities = new Set<DashboardUiPreferences["timeGranularity"]>([
  5,
  15,
  30,
  60,
  "45-15",
  "50-10",
]);

export const defaultTasks: LongTask[] = [];

export const defaultEvents: ScheduleEvent[] = [];

const defaultPriority: Priority = "不紧急不重要";
const validPriorities = new Set<Priority>([
  "紧急且重要",
  "紧急不重要",
  "不紧急重要",
  "不紧急不重要",
]);

function normalizePriority(value: unknown): Priority {
  return typeof value === "string" && validPriorities.has(value as Priority)
    ? (value as Priority)
    : defaultPriority;
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function normalizeDateTime(value: unknown) {
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

const knowledgeWorkTypes = new Set<KnowledgeWorkType>([
  "reading",
  "writing",
  "coding",
  "data",
  "experiment",
  "meeting",
  "admin",
  "other",
]);

const uncertaintyLevels = new Set<TaskUncertaintyLevel>(["low", "medium", "high"]);

function normalizeNullableMinutes(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : null;
}

function normalizeTaskUncertainty(value: unknown): TaskUncertaintyProfile | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Partial<TaskUncertaintyProfile>;
  const minimum = normalizeNullableMinutes(input.estimateMinMinutes);
  const maximum = normalizeNullableMinutes(input.estimateMaxMinutes);
  return {
    level: uncertaintyLevels.has(input.level as TaskUncertaintyLevel)
      ? input.level as TaskUncertaintyLevel
      : "medium",
    workType: knowledgeWorkTypes.has(input.workType as KnowledgeWorkType)
      ? input.workType as KnowledgeWorkType
      : "other",
    estimateMinMinutes: minimum,
    estimateMaxMinutes: maximum !== null && minimum !== null
      ? Math.max(minimum, maximum)
      : maximum,
    unknowns: Array.isArray(input.unknowns)
      ? input.unknowns.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      : [],
    successCriteria: typeof input.successCriteria === "string" ? input.successCriteria : "",
    minimumValidationStep: typeof input.minimumValidationStep === "string" ? input.minimumValidationStep : "",
    branchOptions: Array.isArray(input.branchOptions)
      ? input.branchOptions.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      : [],
    stopCondition: typeof input.stopCondition === "string" ? input.stopCondition : "",
  };
}

function isTimeString(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function normalizeAnnualTasks(payload: unknown): AnnualTask[] {
  if (!Array.isArray(payload)) return [];
  return payload.filter(isRecord).map((item, index) => {
    const value = item as Partial<AnnualTask>;
    return {
      id: value.id ?? `annual-restored-${index}`,
      name: typeof value.name === "string" ? value.name : "\u672a\u547d\u540d\u5e74\u5ea6\u4efb\u52a1",
      done: Boolean(value.done),
    };
  });
}

export function normalizeShoppingItems(payload: unknown): ShoppingItem[] {
  if (!Array.isArray(payload)) return [];
  return payload.flatMap((item, index) => {
    if (!item || typeof item !== "object") return [];
    const value = item as Partial<ShoppingItem>;
    const name = typeof value.name === "string" ? value.name.trim() : "";
    if (!name) return [];
    return [{
      id: typeof value.id === "string" && value.id.length > 0
        ? value.id
        : `shopping-restored-${index}`,
      name,
      addedAt: typeof value.addedAt === "string" ? value.addedAt : "",
      done: Boolean(value.done),
    }];
  });
}

export function normalizeProjectCheckins(payload: unknown): ProjectCheckin[] {
  if (!Array.isArray(payload)) return [];
  return payload.filter(isRecord).map((item, index) => {
    const value = item as Partial<ProjectCheckin>;
    const checkins = Array.isArray(value.checkins)
      ? value.checkins
          .filter(isRecord)
          .map((checkin) => ({
            date: typeof checkin.date === "string" ? checkin.date : "",
            note: typeof checkin.note === "string" ? checkin.note : "",
          }))
          .filter((checkin) => checkin.date.length > 0)
      : [];
    const dailyCheckins = Array.isArray(value.dailyCheckins)
      ? value.dailyCheckins
          .filter(isRecord)
          .map((slot, slotIndex) => ({
            id:
              typeof slot.id === "string" && slot.id.length > 0
                ? slot.id
                : `daily-slot-${index}-${slotIndex}`,
            label:
              typeof slot.label === "string" && slot.label.trim().length > 0
                ? slot.label.trim()
                : "\u65e5\u5e38\u6253\u5361",
            time: isTimeString(slot.time) ? slot.time : "09:00",
          }))
          .sort((a, b) => a.time.localeCompare(b.time))
      : [];
    const dailyCompletions = Array.isArray(value.dailyCompletions)
      ? value.dailyCompletions
          .filter(isRecord)
          .map((completion) => ({
            date: typeof completion.date === "string" ? completion.date : "",
            slotId: typeof completion.slotId === "string" ? completion.slotId : "",
            completedAt:
              typeof completion.completedAt === "string" ? completion.completedAt : "",
          }))
          .filter((completion) => completion.date.length > 0 && completion.slotId.length > 0)
      : [];
    const archives = Array.isArray(value.archives)
      ? value.archives.flatMap((archive, archiveIndex) => {
          if (!archive || typeof archive !== "object") return [];
          const archived = archive as Partial<ProjectCheckinArchive>;
          const archivedCheckins = Array.isArray(archived.checkins)
            ? archived.checkins
                .filter(isRecord)
                .map((checkin) => ({
                  date: typeof checkin.date === "string" ? checkin.date : "",
                  note: typeof checkin.note === "string" ? checkin.note : "",
                }))
                .filter((checkin) => checkin.date.length > 0)
            : [];
          return [{
            id: typeof archived.id === "string" && archived.id.length > 0
              ? archived.id
              : `project-archive-${index}-${archiveIndex}`,
            startDate: typeof archived.startDate === "string" ? archived.startDate : todayIso(),
            endDate: typeof archived.endDate === "string" ? archived.endDate : todayIso(),
            archivedAt: typeof archived.archivedAt === "string" ? archived.archivedAt : "",
            checkins: archivedCheckins,
          }];
        })
      : [];
    return {
      id: value.id ?? `project-restored-${index}`,
      name: typeof value.name === "string" ? value.name : "\u672a\u547d\u540d\u9879\u76ee",
      description: typeof value.description === "string" ? value.description : "",
      startDate: typeof value.startDate === "string" ? value.startDate : todayIso(),
      checkins,
      archives,
      dailyCheckins,
      dailyCompletions,
    };
  });
}

export function normalizeFootprints(payload: unknown): FootprintItem[] {
  if (!Array.isArray(payload)) return [];
  return payload.filter(isRecord).map((item, index) => {
    const value = item as Partial<FootprintItem>;
    return {
      id: value.id ?? `footprint-restored-${index}`,
      name: typeof value.name === "string" ? value.name : "\u672a\u547d\u540d\u8db3\u8ff9",
      lastDate: typeof value.lastDate === "string" ? value.lastDate : todayIso(),
    };
  });
}

export function normalizeAchievements(payload: unknown): Achievement[] {
  if (!Array.isArray(payload)) return [];
  return payload
    .filter(isRecord)
    .map((item, index) => {
      const value = item as Partial<Achievement>;
      const title = typeof value.title === "string" ? value.title.trim() : "";
      if (!title) return null;
      const note =
        typeof value.note === "string" && value.note.trim().length > 0 ? value.note.trim() : undefined;
      return {
        id: value.id ?? `achievement-restored-${index}`,
        date: typeof value.date === "string" && value.date.length > 0 ? value.date : todayIso(),
        title,
        ...(note ? { note } : {}),
      } satisfies Achievement;
    })
    .filter((x): x is Achievement => x !== null);
}

export function normalizeDashboardUiPreferences(payload: unknown): DashboardUiPreferences {
  if (!payload || typeof payload !== "object") return defaultDashboardUiPreferences;
  const value = payload as Partial<DashboardUiPreferences>;
  const appearance = value.desktopAppearance;
  const visibleWeekdays = [1, 2, 3, 4, 5, 6, 0].filter((day) => Array.isArray(value.visibleWeekdays) && value.visibleWeekdays.includes(day));
  const range = value.weekDateRange;
  const weekDateRange = range && [range.beforeDays, range.afterDays].every((days) => Number.isInteger(days) && days >= 0 && days <= maxWeekRangeDays)
    ? { beforeDays: range.beforeDays, afterDays: range.afterDays } : null;
  // Only a single open panel represents a saved choice; older layouts opened all panels.
  const taskPanels = (["longTaskSectionOpen", "annualSectionOpen", "shoppingSectionOpen"] as const).filter((key) => value[key] === true);
  const utilityPanels = (["projectSectionOpen", "routineCheckinSectionOpen", "achievementSectionOpen", "footprintSectionOpen"] as const).filter((key) => value[key] === true);
  const capacityStartHour = Number.isInteger(value.capacityStartHour) && value.capacityStartHour! >= 0 && value.capacityStartHour! < 24 ? value.capacityStartHour! : 9;
  return {
    taskConsoleCollapsed: value.taskConsoleCollapsed === true,
    taskConsolePosition: value.taskConsolePosition === "bottom" ? "bottom" : "right",
    visibleWeekdays: visibleWeekdays.length ? visibleWeekdays : defaultDashboardUiPreferences.visibleWeekdays,
    weekDateRange,
    ...(appearance && [appearance.backgroundOpacity, appearance.cardOpacity].every((number) => typeof number === "number" && Number.isFinite(number) && number >= 20 && number <= 100)
      ? { desktopAppearance: { backgroundOpacity: appearance.backgroundOpacity, cardOpacity: appearance.cardOpacity } } : {}),
    confirmDangerousActions: value.confirmDangerousActions !== false,
    dashboardSectionOrder: normalizeDashboardSectionOrder(value.dashboardSectionOrder),
    projectBoardsSectionOpen: value.projectBoardsSectionOpen !== false,
    projectWorkspaceExpandedTasks: Array.isArray(value.projectWorkspaceExpandedTasks)
      ? [...new Set(value.projectWorkspaceExpandedTasks.filter((item): item is string => typeof item === "string" && item.length > 0))].sort()
      : [],
    executionSectionOpen: value.executionSectionOpen !== false,
    followUpSectionOpen: value.followUpSectionOpen !== false,
    capacityStartHour,
    capacityEndHour: Number.isInteger(value.capacityEndHour) && value.capacityEndHour! > capacityStartHour && value.capacityEndHour! <= 24 ? value.capacityEndHour : Math.max(22, capacityStartHour + 1),
    ...(Array.isArray(value.categoryDefs) ? { categoryDefs: normalizeCategoryDefList(value.categoryDefs) } : {}),
    scheduleTemplates: normalizeScheduleTemplates(value.scheduleTemplates),
    timeGranularity: validTimeGranularities.has(value.timeGranularity as DashboardUiPreferences["timeGranularity"])
      ? value.timeGranularity as DashboardUiPreferences["timeGranularity"]
      : 60,
    dailyTaskSortMode: value.dailyTaskSortMode === "custom" ? "custom" : "time",
    annualSectionOpen:
      taskPanels.length === 1 && value.annualSectionOpen === true,
    shoppingSectionOpen:
      taskPanels.length === 1 && value.shoppingSectionOpen === true,
    longTaskSectionOpen:
      taskPanels.length === 1 && value.longTaskSectionOpen === true,
    completedSectionOpen:
      typeof value.completedSectionOpen === "boolean" ? value.completedSectionOpen : true,
    dailyTaskSectionOpen:
      typeof value.dailyTaskSectionOpen === "boolean" ? value.dailyTaskSectionOpen : true,
    deadlineRadarSectionOpen:
      typeof value.deadlineRadarSectionOpen === "boolean" ? value.deadlineRadarSectionOpen : true,
    dailyArchiveSectionOpen:
      typeof value.dailyArchiveSectionOpen === "boolean" ? value.dailyArchiveSectionOpen : false,
    projectSectionOpen:
      utilityPanels.length === 1 && value.projectSectionOpen === true,
    routineCheckinSectionOpen:
      utilityPanels.length === 1 && value.routineCheckinSectionOpen === true,
    achievementSectionOpen:
      utilityPanels.length === 1 && value.achievementSectionOpen === true,
    footprintSectionOpen:
      utilityPanels.length === 1 && value.footprintSectionOpen === true,
    expandedTasks: Array.isArray(value.expandedTasks)
      ? value.expandedTasks.filter((item): item is string => typeof item === "string")
      : [],
    expandedCompletedTasks: Array.isArray(value.expandedCompletedTasks)
      ? value.expandedCompletedTasks.filter((item): item is string => typeof item === "string")
      : [],
    expandedProjects: Array.isArray(value.expandedProjects)
      ? value.expandedProjects.filter((item): item is string => typeof item === "string")
      : [],
    expandedFootprints: Array.isArray(value.expandedFootprints)
      ? value.expandedFootprints.filter((item): item is string => typeof item === "string")
      : [],
  };
}

export function normalizeTasks(payload: unknown): LongTask[] {
  if (!Array.isArray(payload)) return [];
  return payload.filter(isRecord).map((task, index) => {
    const value = task as Partial<LongTask>;
    const dueDate =
      typeof value.dueDate === "string" && value.dueDate.length > 0 ? value.dueDate : todayIso();
    const createdAt = normalizeDateTime(value.createdAt);
    const completedAt =
      normalizeDateTime(value.completedAt) ?? (Boolean(value.done) ? `${dueDate}T23:59:59` : null);
    const abandonedAt = normalizeDateTime(value.abandonedAt) ?? null;

    return {
      id: value.id ?? `task-restored-${index}`,
      name: typeof value.name === "string" ? value.name : "未命名任务",
      dueDate: value.taskType === "followup" ? "" : dueDate,
      ...(typeof value.plannedTime === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value.plannedTime) ? { plannedTime: value.plannedTime } : {}),
      createdAt,
      completedAt,
      abandonedAt,
      done: Boolean(value.done),
      notes: typeof value.notes === "string" ? value.notes : "",
      precautions: Array.isArray(value.precautions)
        ? value.precautions.filter((item): item is string => typeof item === "string")
        : [],
      completionLog: typeof value.completionLog === "string" ? value.completionLog : "",
      priority: normalizePriority(value.priority),
      subtasks: Array.isArray(value.subtasks)
        ? value.subtasks.filter(isRecord).map((subtask, subIndex) => ({
            id: subtask.id ?? `subtask-${index}-${subIndex}`,
            name: typeof subtask.name === "string" ? subtask.name : `子任务 ${subIndex + 1}`,
            done: Boolean(subtask.done),
          }))
        : [],
      taskType: value.taskType === "followup" ? "followup" : value.taskType === "daily" ? "daily" : "long",
      ...(value.taskType === "followup" ? { followUpStatus: normalizeFollowUpStatus(value.followUpStatus) } : {}),
      isTodayFocus: Boolean(value.isTodayFocus),
      uncertainty: normalizeTaskUncertainty(value.uncertainty),
    };
  });
}

function normalizeRecurrence(value: unknown): RecurrenceConfig | undefined {
  if (!value || typeof value !== "object") return undefined;
  const r = value as { kind?: string; weekdays?: unknown };
  if (r.kind === "daily") return { kind: "daily" };
  if (r.kind === "weekly") {
    const weekdays = Array.isArray(r.weekdays)
      ? r.weekdays.filter((d): d is number => typeof d === "number" && d >= 0 && d <= 6)
      : [];
    return { kind: "weekly", weekdays };
  }
  return undefined;
}

export function normalizeEvents(payload: unknown): ScheduleEvent[] {
  if (!Array.isArray(payload)) return [];
  return payload.filter(isRecord).map((event, index) => {
    const value = event as Partial<ScheduleEvent>;
    const recurrence = normalizeRecurrence(value.recurrence);
    const overridesRaw = value.recurrenceOverrides;
    const recurrenceOverrides =
      overridesRaw && typeof overridesRaw === "object" && !Array.isArray(overridesRaw)
        ? Object.fromEntries(Object.entries(overridesRaw).filter(([, patch]) => isRecord(patch)).map(([date, patch]) => [date, pickRecurrenceOverridePatch(patch)]))
        : {};
    return {
      id: value.id ?? `event-restored-${index}`,
      date: value.date ?? format(new Date(), "yyyy-MM-dd"),
      ...(typeof value.endDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.endDate) && value.endDate >= (value.date ?? "") ? { endDate: value.endDate } : {}),
      startHour: typeof value.startHour === "number" ? value.startHour : 9,
      endHour: typeof value.endHour === "number" ? value.endHour : 10,
      title: typeof value.title === "string" ? value.title : "未命名行程",
      notes: typeof value.notes === "string" ? value.notes : "",
      requirements: Array.isArray(value.requirements)
        ? value.requirements.filter((item): item is string => typeof item === "string")
        : [],
      isCompleted: Boolean(value.isCompleted),
      category: normalizeScheduleCategory(value.category ?? DEFAULT_SCHEDULE_CATEGORY),
      tag: normalizeEventTag(value.tag),
      linkedProjectTask: normalizeProjectTaskLink(value.linkedProjectTask),
      linkedDailyTaskId:
        typeof value.linkedDailyTaskId === "string" && value.linkedDailyTaskId.length > 0
          ? value.linkedDailyTaskId
          : undefined,
      recurrence: recurrence ?? undefined,
      exceptionDates: Array.isArray(value.exceptionDates)
        ? value.exceptionDates.filter((item): item is string => typeof item === "string")
        : [],
      recurrenceOverrides,
      recurrenceEndExclusive:
        typeof value.recurrenceEndExclusive === "string" ? value.recurrenceEndExclusive : null,
    };
  }).filter((event) => Boolean(event.recurrence) || Math.round(getScheduleEventDurationHour(event) * 60) !== 0);
}
