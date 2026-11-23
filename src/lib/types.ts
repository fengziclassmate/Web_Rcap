import type { RecurrenceConfig, RecurrenceInstanceOverride } from "@/lib/recurrence";
import type { EventTag } from "@/lib/event-tags";

export const ROUTINE_CHECKIN_PROJECT_ID = "routine-checkin-task";

export type { EventTag } from "@/lib/event-tags";

export type ScheduleEvent = {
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
  tag: EventTag;
  linkedDailyTaskId?: string;
  linkedProjectTask?: import("./project-boards").ProjectTaskLink;
  recurrence?: RecurrenceConfig | null;
  exceptionDates?: string[];
  recurrenceOverrides?: Record<string, RecurrenceInstanceOverride>;
  recurrenceEndExclusive?: string | null;
};

export type SubTask = {
  id: string;
  name: string;
  done: boolean;
};

export type Priority =
  | "\u7d27\u6025\u4e14\u91cd\u8981"
  | "\u7d27\u6025\u4e0d\u91cd\u8981"
  | "\u4e0d\u7d27\u6025\u91cd\u8981"
  | "\u4e0d\u7d27\u6025\u4e0d\u91cd\u8981";

export type TaskType = "daily" | "long" | "followup";
export type FollowUpStatus = "pending" | "trying" | "verifying" | "paused";
export type DailyTaskSortMode = "time" | "custom";

export type KnowledgeWorkType =
  | "reading"
  | "writing"
  | "coding"
  | "data"
  | "experiment"
  | "meeting"
  | "admin"
  | "other";

export type TaskUncertaintyLevel = "low" | "medium" | "high";

export type TaskUncertaintyProfile = {
  level: TaskUncertaintyLevel;
  workType: KnowledgeWorkType;
  estimateMinMinutes: number | null;
  estimateMaxMinutes: number | null;
  unknowns: string[];
  successCriteria: string;
  minimumValidationStep: string;
  branchOptions: string[];
  stopCondition: string;
};

export type LongTask = {
  id: string;
  name: string;
  dueDate: string;
  plannedTime?: string;
  createdAt?: string;
  completedAt?: string | null;
  abandonedAt?: string | null;
  done: boolean;
  notes: string;
  precautions: string[];
  completionLog: string;
  priority: Priority;
  subtasks: SubTask[];
  taskType: TaskType;
  followUpStatus?: FollowUpStatus;
  isTodayFocus: boolean;
  uncertainty?: TaskUncertaintyProfile | null;
};

export type AnnualTask = {
  id: string;
  name: string;
  done: boolean;
};

export type ShoppingItem = {
  id: string;
  name: string;
  addedAt: string;
  done: boolean;
};

type DailyCheckinSlot = {
  id: string;
  label: string;
  time: string;
};

type DailyCheckinCompletion = {
  date: string;
  slotId: string;
  completedAt: string;
};

type ProjectCheckinEntry = {
  date: string;
  note: string;
};

export type ProjectCheckinArchive = {
  id: string;
  startDate: string;
  endDate: string;
  archivedAt: string;
  checkins: ProjectCheckinEntry[];
};

export type ProjectCheckin = {
  id: string;
  name: string;
  description: string;
  startDate: string;
  checkins: ProjectCheckinEntry[];
  archives?: ProjectCheckinArchive[];
  dailyCheckins: DailyCheckinSlot[];
  dailyCompletions: DailyCheckinCompletion[];
};

export type FootprintItem = {
  id: string;
  name: string;
  lastDate: string;
};

export type DesktopAppearance = { backgroundOpacity: number; cardOpacity: number };
export type WeekDateRange = { beforeDays: number; afterDays: number };

export type DashboardUiPreferences = {
  desktopAppearance?: DesktopAppearance;
  taskConsoleCollapsed: boolean;
  taskConsolePosition: "right" | "bottom";
  visibleWeekdays: number[];
  weekDateRange: WeekDateRange | null;
  confirmDangerousActions: boolean;
  scheduleTemplates?: import("./schedule-templates").ScheduleTemplate[];
  dashboardSectionOrder?: import("./dashboard-sections").DashboardSectionId[];
  projectBoardsSectionOpen?: boolean;
  projectWorkspaceExpandedTasks?: string[];
  executionSectionOpen?: boolean;
  followUpSectionOpen?: boolean;
  capacityStartHour?: number;
  capacityEndHour?: number;
  categoryDefs?: import("./categories").ScheduleCategoryDef[];
  timeGranularity: 5 | 15 | 30 | 60 | "45-15" | "50-10";
  dailyTaskSortMode: DailyTaskSortMode;
  annualSectionOpen: boolean;
  shoppingSectionOpen: boolean;
  longTaskSectionOpen: boolean;
  completedSectionOpen: boolean;
  dailyTaskSectionOpen: boolean;
  deadlineRadarSectionOpen: boolean;
  dailyArchiveSectionOpen: boolean;
  projectSectionOpen: boolean;
  routineCheckinSectionOpen: boolean;
  achievementSectionOpen: boolean;
  footprintSectionOpen: boolean;
  expandedTasks: string[];
  expandedCompletedTasks: string[];
  expandedProjects: string[];
  expandedFootprints: string[];
};

export type QuickNote = {
  id: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  source: "manual";
};
