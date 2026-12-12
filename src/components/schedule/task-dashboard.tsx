"use client";

import React, { useEffectEvent, useEffect, useMemo, useRef, useState } from "react";
import { ProjectCheckinCalendar } from "./project-checkin-calendar";
import {
  Archive,
  CalendarRange,
  ChevronDown,
  CheckCircle,
  Clock,
  ListTodo,
  Plus,
  RotateCcw,
  Star,
  Trash2,
  AlertTriangle,
  GripVertical,
  Pencil,
  PanelRightClose,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  ROUTINE_CHECKIN_PROJECT_ID,
  type AnnualTask,
  type DashboardUiPreferences,
  type FootprintItem,
  type LongTask,
  type Priority,
  type ProjectCheckin,
  type ScheduleEvent,
  type ShoppingItem,
  type SubTask,
  type TaskType,
} from "@/lib/types";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { TaskDecompositionDialog } from "@/components/llm/task-decomposition-dialog";
import { ContextBadge } from "@/components/llm/context-badge";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { Achievement } from "@/lib/achievements";
import { DailyTaskPanel } from "@/components/schedule/daily-task-panel";
import { ShoppingList } from "@/components/schedule/shopping-list";
import { ResearchProgressPanel } from "@/components/schedule/research-progress-panel";
import { SortableDashboardSections } from "@/components/schedule/sortable-dashboard-sections";
import type { LogComposerInput, LogPostRecord } from "@/lib/logs";
import { cn } from "@/lib/utils";
import { createId } from "@/lib/id";
import { dashboardPanelPreferences, dashboardPanels, readDashboardPanel, type DashboardPanel } from "@/lib/dashboard-sections";

type TaskDashboardProps = {
  layout?: "list" | "masonry";
  onCollapse?: () => void;
  createRequested?: boolean;
  onCreateRequestHandled?: () => void;
  userId?: string;
  logsReady?: boolean;
  openCollectionRequest?: { id: string; kind: "annual" | "project" | "shopping"; token: number };
  onCollectionRequestHandled?: () => void;
  openTaskRequest?: { id: string; token: number };
  onOpenRequestHandled?: () => void;
  tasks: LongTask[];
  events: ScheduleEvent[];
  onToggleTask: (taskId: string) => void;
  onAddTask: (name: string, dueDate: string, taskType?: TaskType) => void;
  onUpdateTask: (taskId: string, patch: Partial<LongTask>) => void;
  onDeleteTask: (taskId: string) => void;
  onReorderTask: (sourceTaskId: string, targetTaskId: string) => void;
  annualTasks: AnnualTask[];
  onAddAnnualTask: (name: string) => void;
  onToggleAnnualTask: (taskId: string) => void;
  onDeleteAnnualTask: (taskId: string) => void;
  onUpdateAnnualTask: (taskId: string, name: string) => void;
  onReorderAnnualTask: (sourceTaskId: string, targetTaskId: string) => void;
  shoppingItems: ShoppingItem[];
  onAddShoppingItem: (name: string) => void;
  onToggleShoppingItem: (itemId: string) => void;
  onDeleteShoppingItem: (itemId: string) => void;
  onReorderShoppingItem: (sourceItemId: string, targetItemId: string) => void;
  logPosts: LogPostRecord[];
  logSaving?: boolean;
  onCreateLogPost: (input: LogComposerInput) => Promise<boolean>;
  onOpenLogs: () => void;
  onCreateDailyTaskTimeBlock: (
    task: LongTask,
    date: string,
    startHour: number,
    durationMinutes: number,
  ) => void;
  projectCheckins: ProjectCheckin[];
  onAddProjectCheckin: (name: string, description: string) => void;
  onCheckinProject: (projectId: string, date: string, note: string) => void;
  onReorderProjectCheckin: (sourceProjectId: string, targetProjectId: string) => void;
  onArchiveProjectCheckin: (projectId: string) => void;
  onDeleteProjectCheckin: (projectId: string) => void;
  onUpdateProjectCheckin: (
    projectId: string,
    patch: Partial<Omit<ProjectCheckin, "id">>,
  ) => void;
  onUpdateRoutineCheckins: (
    patch: Partial<Pick<ProjectCheckin, "dailyCheckins" | "dailyCompletions">>,
  ) => void;
  onUpdateProjectCheckinEntry: (projectId: string, date: string, note: string) => void;
  onDeleteProjectCheckinEntry: (projectId: string, date: string) => void;
  achievements: Achievement[];
  onAddAchievement: (value: Omit<Achievement, "id">) => void;
  onUpdateAchievement: (id: string, patch: Partial<Omit<Achievement, "id">>) => void;
  onDeleteAchievement: (id: string) => void;
  footprints: FootprintItem[];
  onAddFootprint: (name: string) => void;
  onResetFootprint: (itemId: string) => void;
  onDeleteFootprint: (itemId: string) => void;
  onUpdateFootprint: (
    itemId: string,
    patch: Partial<Pick<FootprintItem, "name" | "lastDate">>,
  ) => void;
  confirmDangerousActions: boolean;
  uiPreferences: DashboardUiPreferences;
  onUiPreferencesChange: (value: DashboardUiPreferences) => void;
};

const PRIORITY_ORDER: Priority[] = ["紧急且重要", "紧急不重要", "不紧急重要", "不紧急不重要"];

const PRIORITY_VISUAL_STYLE: Record<
  Priority,
  { barClassName: string; badgeClassName: string }
> = {
  "\u7d27\u6025\u4e14\u91cd\u8981": {
    barClassName: "bg-red-500",
    badgeClassName: "border-red-200 bg-red-50 text-red-700",
  },
  "\u7d27\u6025\u4e0d\u91cd\u8981": {
    barClassName: "bg-amber-500",
    badgeClassName: "border-amber-200 bg-amber-50 text-amber-700",
  },
  "\u4e0d\u7d27\u6025\u91cd\u8981": {
    barClassName: "bg-blue-500",
    badgeClassName: "border-blue-200 bg-blue-50 text-blue-700",
  },
  "\u4e0d\u7d27\u6025\u4e0d\u91cd\u8981": {
    barClassName: "bg-slate-500",
    badgeClassName: "border-slate-200 bg-slate-50 text-slate-700",
  },
};

const fallbackPriority = PRIORITY_ORDER[3];

function getPriorityVisualStyle(priority: Priority) {
  return PRIORITY_VISUAL_STYLE[priority] ?? PRIORITY_VISUAL_STYLE[fallbackPriority];
}

type TaskDraft = {
  id: string;
  name: string;
  dueDate: string;
  notes: string;
  precautionsText: string;
  completionLog: string;
  done: boolean;
  priority: Priority;
  subtasks: SubTask[];
  newSubtaskName: string;
};

function createSubtask(name: string): SubTask {
  return { id: createId("subtask"), name: name.trim(), done: false };
}

type DailyCheckinDraft = {
  label: string;
  time: string;
};

type AchievementForm = {
  date: string;
  title: string;
  note: string;
};

function toggleStoredId(items: string[], id: string) {
  const next = new Set(items);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return [...next];
}

function formatDateToISODate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getTodayISODate() {
  return formatDateToISODate(new Date());
}

function hasProjectCheckinOnDate(project: ProjectCheckin, date: string) {
  return project.checkins.some((entry) => entry.date === date);
}

function isISODateString(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function daysBetweenInclusive(startIso: string, endIso: string) {
  const start = new Date(`${startIso}T00:00:00`);
  const end = new Date(`${endIso}T00:00:00`);
  const ms = Math.max(0, end.getTime() - start.getTime());
  return Math.floor(ms / (24 * 60 * 60 * 1000)) + 1;
}

const HOUR_MS = 60 * 60 * 1000;

function parseDateTime(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getTaskCompletionDateTime(task: LongTask) {
  return parseDateTime(task.completedAt) ?? parseDateTime(`${task.dueDate}T23:59:59`);
}

function getTaskCreatedDateTime(task: LongTask) {
  return parseDateTime(task.createdAt);
}

function getTaskCompletionISODate(task: LongTask) {
  const completedAt = getTaskCompletionDateTime(task);
  return completedAt ? formatDateToISODate(completedAt) : task.dueDate;
}

function getTaskCompletionDurationHours(task: LongTask) {
  const startedAt = getTaskCreatedDateTime(task);
  const completedAt = getTaskCompletionDateTime(task);
  if (!startedAt || !completedAt) return null;
  const duration = completedAt.getTime() - startedAt.getTime();
  if (duration < 0) return null;
  return Math.max(1, Math.ceil(duration / HOUR_MS));
}

function formatDateTimeLabel(date: Date | null) {
  if (!date) return "\u672a\u8bb0\u5f55";
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${formatDateToISODate(date)} ${hours}:${minutes}`;
}

function formatDurationLabel(hours: number | null) {
  if (hours === null) return "\u672a\u8bb0\u5f55";
  if (hours < 24) return `${hours}\u5c0f\u65f6`;
  const days = Math.floor(hours / 24);
  const remainderHours = hours % 24;
  return remainderHours === 0 ? `${days}\u5929` : `${days}\u5929${remainderHours}\u5c0f\u65f6`;
}

function addDaysToISODate(isoDate: string, amount: number) {
  const date = new Date(`${isoDate}T00:00:00`);
  date.setDate(date.getDate() + amount);
  return formatDateToISODate(date);
}

function getWeekStartISODate(isoDate: string) {
  const date = new Date(`${isoDate}T00:00:00`);
  const day = date.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + offset);
  return formatDateToISODate(date);
}

function formatWeekRangeLabel(weekStartIso: string) {
  return `${weekStartIso} - ${addDaysToISODate(weekStartIso, 6)}`;
}
function isValidTime(value: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function TaskDashboard({
  layout = "list",
  onCollapse,
  createRequested,
  onCreateRequestHandled,
  userId,
  logsReady,
  openCollectionRequest,
  onCollectionRequestHandled,
  openTaskRequest,
  onOpenRequestHandled,
  tasks,
  events,
  onToggleTask,
  onAddTask,
  onUpdateTask,
  onDeleteTask,
  onReorderTask,
  annualTasks,
  onAddAnnualTask,
  onToggleAnnualTask,
  onDeleteAnnualTask,
  onUpdateAnnualTask,
  onReorderAnnualTask,
  shoppingItems,
  onAddShoppingItem,
  onToggleShoppingItem,
  onDeleteShoppingItem,
  onReorderShoppingItem,
  logPosts,
  logSaving = false,
  onCreateLogPost,
  onOpenLogs,
  onCreateDailyTaskTimeBlock,
  projectCheckins,
  onAddProjectCheckin,
  onCheckinProject,
  onReorderProjectCheckin,
  onArchiveProjectCheckin,
  onDeleteProjectCheckin,
  onUpdateProjectCheckin,
  onUpdateRoutineCheckins,
  onUpdateProjectCheckinEntry,
  onDeleteProjectCheckinEntry,
  achievements,
  onAddAchievement,
  onUpdateAchievement,
  onDeleteAchievement,
  footprints,
  onAddFootprint,
  onResetFootprint,
  onDeleteFootprint,
  onUpdateFootprint,
  confirmDangerousActions,
  uiPreferences,
  onUiPreferencesChange,
}: TaskDashboardProps) {
  const [taskName, setTaskName] = useState("");
  const [annualTaskName, setAnnualTaskName] = useState("");
  const [dueDate, setDueDate] = useState(getTodayISODate);
  const [todayDate, setTodayDate] = useState(getTodayISODate);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskDraft, setTaskDraft] = useState<TaskDraft | null>(null);
  const [focusNewSubtask, setFocusNewSubtask] = useState(false);
  const [pendingDeleteTaskId, setPendingDeleteTaskId] = useState<string | null>(null);
  const newSubtaskInput = useRef<HTMLInputElement>(null);
  const expandedTasks = useMemo(() => new Set(uiPreferences.expandedTasks), [uiPreferences.expandedTasks]);
  const [taskViewMode, setTaskViewMode] = useState<"order" | "priority">("order");
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectDesc, setNewProjectDesc] = useState("");
  const [projectNoteDraft, setProjectNoteDraft] = useState<Record<string, string>>({});
  const [projectDateDraft, setProjectDateDraft] = useState<Record<string, string>>({});
  const [projectSortAnnouncement, setProjectSortAnnouncement] = useState("");
  const draggingProjectIdRef = useRef<string | null>(null);
  const projectTitleButtonRefs = useRef(new Map<string, HTMLButtonElement>());
  const [dailyCheckinDrafts, setDailyCheckinDrafts] = useState<Record<string, DailyCheckinDraft>>({});
  const [newFootprintName, setNewFootprintName] = useState("");
  const [showAddTaskDialog, setShowAddTaskDialog] = useState(false);
  const [showAddAnnualDialog, setShowAddAnnualDialog] = useState(false);
  const [shoppingAddDialogOpen, setShoppingAddDialogOpen] = useState(false);
  const [editingAnnualTaskId, setEditingAnnualTaskId] = useState<string | null>(null);
  const [editingAnnualTaskName, setEditingAnnualTaskName] = useState("");
  const [draggingAnnualTaskId, setDraggingAnnualTaskId] = useState<string | null>(null);
  const [showAddProjectDialog, setShowAddProjectDialog] = useState(false);
  const [showRoutineCheckinForm, setShowRoutineCheckinForm] = useState(false);
  const [routineArchiveOpen, setRoutineArchiveOpen] = useState(false);
  const [showAchievementDialog, setShowAchievementDialog] = useState(false);
  const [showAddFootprintDialog, setShowAddFootprintDialog] = useState(false);
  const [historyProjectId, setHistoryProjectId] = useState<string | null>(null);
  const [checkinDrafts, setCheckinDrafts] = useState<Record<string, string>>({});
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [editingProjectName, setEditingProjectName] = useState("");
  const [editingProjectDesc, setEditingProjectDesc] = useState("");
  const [editingAchievementId, setEditingAchievementId] = useState<string | null>(null);
  const [achievementForm, setAchievementForm] = useState<AchievementForm>({
    date: getTodayISODate(),
    title: "",
    note: "",
  });
  const [editingFootprintId, setEditingFootprintId] = useState<string | null>(null);
  const [editingFootprintName, setEditingFootprintName] = useState("");
  const [editingFootprintDate, setEditingFootprintDate] = useState(getTodayISODate);
  const activePanel = readDashboardPanel(uiPreferences);
  const expandedCompletedTasks = useMemo(
    () => new Set(uiPreferences.expandedCompletedTasks),
    [uiPreferences.expandedCompletedTasks],
  );
  const [completedLibraryOpen, setCompletedLibraryOpen] = useState(false);
  const expandedProjects = useMemo(
    () => new Set(uiPreferences.expandedProjects),
    [uiPreferences.expandedProjects],
  );
  const expandedFootprints = useMemo(
    () => new Set(uiPreferences.expandedFootprints),
    [uiPreferences.expandedFootprints],
  );
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    onConfirm: () => void;
  } | null>(null);
  const incompleteTasks = useMemo(
    () => tasks.filter((task) => task.taskType === "long" && !task.done),
    [tasks],
  );
  const completedTasks = useMemo(
    () => tasks.filter((task) => task.taskType === "long" && task.done),
    [tasks],
  );
  const editingTask = tasks.find((task) => task.id === editingTaskId) ?? null;
  const invalidSubtask = taskDraft?.subtasks.some((subtask) => !subtask.name.trim());

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setTodayDate((currentDate) => {
        const nextDate = getTodayISODate();
        return currentDate === nextDate ? currentDate : nextDate;
      });
    }, 60 * 1000);

    return () => window.clearInterval(intervalId);
  }, []);

  const orderedIncompleteTasks = useMemo(() => [...incompleteTasks], [incompleteTasks]);
  const visibleProjectCheckins = useMemo(
    () => {
      const pending: ProjectCheckin[] = [];
      const completed: ProjectCheckin[] = [];
      for (const project of projectCheckins) {
        if (project.id === ROUTINE_CHECKIN_PROJECT_ID) continue;
        (hasProjectCheckinOnDate(project, todayDate) ? completed : pending).push(project);
      }
      return [...pending, ...completed];
    },
    [projectCheckins, todayDate],
  );
  const routineProject = useMemo<ProjectCheckin>(
    () =>
      projectCheckins.find((project) => project.id === ROUTINE_CHECKIN_PROJECT_ID) ?? {
        id: ROUTINE_CHECKIN_PROJECT_ID,
        name: "日常时段打卡",
        description: "",
        startDate: todayDate,
        checkins: [],
        archives: [],
        dailyCheckins: [],
        dailyCompletions: [],
      },
    [projectCheckins, todayDate],
  );
  const dailyCheckinEntries = useMemo(
    () =>
      projectCheckins
        .flatMap((project) =>
          (project.dailyCheckins ?? []).map((slot) => ({
            project,
            slot,
          })),
        )
        .sort((a, b) => a.slot.time.localeCompare(b.slot.time)),
    [projectCheckins],
  );
  const completedDailyCheckinCount = dailyCheckinEntries.filter(({ project, slot }) =>
    (project.dailyCompletions ?? []).some(
      (completion) => completion.date === todayDate && completion.slotId === slot.id,
    ),
  ).length;
  const dailyCheckinArchive = useMemo(() => {
    const dates = new Set<string>();
    const startDateCandidates: string[] = [];

    for (const { project } of dailyCheckinEntries) {
      if (isISODateString(project.startDate)) {
        startDateCandidates.push(project.startDate);
      }

      for (const completion of project.dailyCompletions ?? []) {
        if (isISODateString(completion.date)) {
          startDateCandidates.push(completion.date);
          if (completion.date < todayDate) {
            dates.add(completion.date);
          }
        }
      }
    }

    const archiveStartDate = startDateCandidates.sort()[0];
    if (archiveStartDate && archiveStartDate < todayDate) {
      const cursor = new Date(`${archiveStartDate}T00:00:00`);
      const end = new Date(`${todayDate}T00:00:00`);

      while (cursor < end) {
        dates.add(formatDateToISODate(cursor));
        cursor.setDate(cursor.getDate() + 1);
      }
    }

    return [...dates]
      .sort((a, b) => b.localeCompare(a))
      .map((date) => {
        const entries = dailyCheckinEntries.map(({ project, slot }) => {
          const completion = (project.dailyCompletions ?? []).find(
            (item) => item.date === date && item.slotId === slot.id,
          );

          return {
            id: `${project.id}-${slot.id}`,
            label: slot.label,
            time: slot.time,
            projectName: project.id === ROUTINE_CHECKIN_PROJECT_ID ? "" : project.name,
            completed: Boolean(completion),
          };
        });
        const completedCount = entries.filter((entry) => entry.completed).length;

        return {
          date,
          entries,
          completedCount,
          totalCount: entries.length,
        };
      });
  }, [dailyCheckinEntries, todayDate]);

  const groupedIncompleteTasks = useMemo(
    () =>
      PRIORITY_ORDER.map((priority) => ({
        priority,
        items: orderedIncompleteTasks.filter((task) => task.priority === priority),
      })),
    [orderedIncompleteTasks],
  );
  const orderedCompletedTasks = useMemo(
    () =>
      [...completedTasks].sort((a, b) => {
        const aTime = getTaskCompletionDateTime(a)?.getTime() ?? 0;
        const bTime = getTaskCompletionDateTime(b)?.getTime() ?? 0;
        return bTime - aTime;
      }),
    [completedTasks],
  );
  const completedTaskInsights = useMemo(() => {
    const weeklyMap = new Map<
      string,
      { weekStart: string; count: number; totalDurationHours: number; durationCount: number }
    >();
    let totalDurationHours = 0;
    let durationCount = 0;

    for (const task of completedTasks) {
      const completionDate = getTaskCompletionISODate(task);
      const weekStart = getWeekStartISODate(completionDate);
      const current = weeklyMap.get(weekStart) ?? {
        weekStart,
        count: 0,
        totalDurationHours: 0,
        durationCount: 0,
      };
      const durationHours = getTaskCompletionDurationHours(task);
      current.count += 1;
      if (durationHours !== null) {
        current.totalDurationHours += durationHours;
        current.durationCount += 1;
        totalDurationHours += durationHours;
        durationCount += 1;
      }
      weeklyMap.set(weekStart, current);
    }

    const weeklyStats = [...weeklyMap.values()]
      .sort((a, b) => b.weekStart.localeCompare(a.weekStart))
      .slice(0, 8)
      .map((week) => ({
        ...week,
        averageDurationHours:
          week.durationCount > 0 ? Math.round(week.totalDurationHours / week.durationCount) : null,
      }));
    const maxWeeklyCount = Math.max(1, ...weeklyStats.map((week) => week.count));
    const thisWeekStart = getWeekStartISODate(todayDate);
    const priorityStats = PRIORITY_ORDER.map((priority) => {
      const count = completedTasks.filter((task) => task.priority === priority).length;
      return {
        priority,
        count,
        percent: completedTasks.length > 0 ? Math.round((count / completedTasks.length) * 100) : 0,
      };
    });

    return {
      total: completedTasks.length,
      thisWeekCount: weeklyMap.get(thisWeekStart)?.count ?? 0,
      durationSampleCount: durationCount,
      averageDurationHours: durationCount > 0 ? Math.round(totalDurationHours / durationCount) : null,
      maxWeeklyCount,
      priorityStats,
      weeklyStats,
    };
  }, [completedTasks, todayDate]);
  const historyProject = useMemo(
    () => projectCheckins.find((project) => project.id === historyProjectId) ?? null,
    [projectCheckins, historyProjectId],
  );
  const editingFootprint = useMemo(
    () => footprints.find((item) => item.id === editingFootprintId) ?? null,
    [footprints, editingFootprintId],
  );
  const editingAchievement = useMemo(
    () => achievements.find((item) => item.id === editingAchievementId) ?? null,
    [achievements, editingAchievementId],
  );
  const groupedAchievements = useMemo(() => {
    const map = new Map<string, Achievement[]>();
    for (const item of achievements) {
      const items = map.get(item.date) ?? [];
      items.push(item);
      map.set(item.date, items);
    }
    return [...map.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, items]) => [
        date,
        [...items].sort((a, b) => a.title.localeCompare(b.title)),
      ] as const);
  }, [achievements]);

  function patchUiPreferences(patch: Partial<DashboardUiPreferences>) {
    onUiPreferencesChange({ ...uiPreferences, ...patch });
  }

  function setActivePanel(panel: DashboardPanel | null) {
    patchUiPreferences(dashboardPanelPreferences(panel));
  }

  const openRequestedCreate = useEffectEvent(() => {
    setActivePanel("long");
    setShowAddTaskDialog(true);
    onCreateRequestHandled?.();
  });
  useEffect(() => { if (createRequested) openRequestedCreate(); }, [createRequested]);

  function handleAddTask() {
    if (!taskName.trim()) return;
    onAddTask(taskName, dueDate);
    setTaskName("");
    setShowAddTaskDialog(false);
    toast.success("长期任务已添加");
  }

  function handleAddAnnual() {
    if (!annualTaskName.trim()) return;
    onAddAnnualTask(annualTaskName);
    setAnnualTaskName("");
    setShowAddAnnualDialog(false);
    toast.success("已加入年度清单");
  }

  function handleOpenEdit(task: LongTask, addSubtask = false) {
    setEditingTaskId(task.id);
    setFocusNewSubtask(addSubtask);
    setTaskDraft({
      id: task.id,
      name: task.name,
      dueDate: task.dueDate,
      notes: task.notes ?? "",
      precautionsText: (task.precautions ?? []).join("\n"),
      completionLog: task.completionLog ?? "",
      done: task.done,
      priority: task.priority ?? "不紧急不重要",
      subtasks: task.subtasks ?? [],
      newSubtaskName: "",
    });
  }

  function updateTaskDraft(patch: Partial<TaskDraft>) {
    setTaskDraft((previous) => previous ? { ...previous, ...patch } : previous);
  }

  const openRequestedTask = useEffectEvent(() => {
    const task = tasks.find((item) => item.id === openTaskRequest?.id);
    if (task) handleOpenEdit(task);
    onOpenRequestHandled?.();
  });
  useEffect(() => { if (openTaskRequest) openRequestedTask(); }, [openTaskRequest]);

  function handleSaveTask() {
    if (!taskDraft || !taskDraft.name.trim() || invalidSubtask) return;
    const wasDone = editingTask?.done ?? false;
    const completedAt = taskDraft.done
      ? wasDone
        ? editingTask?.completedAt ?? new Date().toISOString()
        : new Date().toISOString()
      : null;
    onUpdateTask(taskDraft.id, {
      name: taskDraft.name.trim(),
      dueDate: taskDraft.dueDate,
      notes: taskDraft.notes.trim(),
      precautions: taskDraft.precautionsText
        .split("\n")
        .map((item) => item.trim())
        .filter(Boolean),
      completionLog: taskDraft.completionLog.trim(),
      done: taskDraft.done,
      completedAt,
      priority: taskDraft.priority,
      subtasks: [
        ...taskDraft.subtasks.map((subtask) => ({ ...subtask, name: subtask.name.trim() })),
        ...(taskDraft.newSubtaskName.trim() ? [createSubtask(taskDraft.newSubtaskName)] : []),
      ],
    });
    setEditingTaskId(null);
    setTaskDraft(null);
    toast.success("任务已保存");
  }

  function handleAddSubtask() {
    if (!taskDraft || !taskDraft.newSubtaskName.trim()) return;
    const subtask = createSubtask(taskDraft.newSubtaskName);
    setTaskDraft((previous) => previous ? {
      ...previous,
      subtasks: [...previous.subtasks, subtask],
      newSubtaskName: "",
    } : previous);
    newSubtaskInput.current?.focus();
  }

  function updateDraftSubtask(subtaskId: string, patch: Partial<Pick<SubTask, "name" | "done">>) {
    setTaskDraft((previous) => previous ? {
      ...previous,
      subtasks: previous.subtasks.map((subtask) => subtask.id === subtaskId ? { ...subtask, ...patch } : subtask),
    } : previous);
  }

  function handleDeleteSubtask(subtaskId: string) {
    setTaskDraft((previous) => previous ? {
      ...previous,
      subtasks: previous.subtasks.filter((subtask) => subtask.id !== subtaskId),
    } : previous);
  }

  function getPriorityIcon(priority: Priority) {
    switch (priority) {
      case "紧急且重要":
        return <AlertTriangle className="h-4 w-4 text-red-500" />;
      case "紧急不重要":
        return <Clock className="h-4 w-4 text-orange-500" />;
      case "不紧急重要":
        return <Star className="h-4 w-4 text-blue-500" />;
      case "不紧急不重要":
        return <CheckCircle className="h-4 w-4 text-stone-500" />;
      default:
        return null;
    }
  }

  function deleteTask(taskId: string) {
    onDeleteTask(taskId);
    setPendingDeleteTaskId(null);
    if (editingTaskId === taskId) {
      setEditingTaskId(null);
      setTaskDraft(null);
    }
    toast.success("任务已删除");
  }

  function requestDeleteTask(taskId: string) {
    if (confirmDangerousActions) setPendingDeleteTaskId(taskId);
    else deleteTask(taskId);
  }

  function handleMoveBackToIncomplete(taskId: string) {
    onToggleTask(taskId);
    toast.success("任务已移回未完成");
  }

  function handleDropTask(targetTaskId: string) {
    if (!draggingTaskId || draggingTaskId === targetTaskId) return;
    onReorderTask(draggingTaskId, targetTaskId);
    setDraggingTaskId(null);
  }

  function handleTaskDragStart(taskId: string, event: React.DragEvent<HTMLButtonElement>) {
    setDraggingTaskId(taskId);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/task-id", taskId);
    const ghost = document.createElement("div");
    ghost.className = "rounded border border-stone-300 bg-white px-2 py-1 text-xs text-stone-700";
    ghost.textContent = "移动任务";
    document.body.appendChild(ghost);
    event.dataTransfer.setDragImage(ghost, 24, 12);
    requestAnimationFrame(() => document.body.removeChild(ghost));
  }

  function handleAddProject() {
    if (!newProjectName.trim()) return;
    onAddProjectCheckin(newProjectName, newProjectDesc);
    setNewProjectName("");
    setNewProjectDesc("");
    setShowAddProjectDialog(false);
  }

  function handleProjectCheckin(projectId: string) {
    const checkinDate = projectDateDraft[projectId] ?? todayDate;
    if (!isISODateString(checkinDate)) {
      toast.error("请选择有效的打卡日期");
      return;
    }
    if (checkinDate > todayDate) {
      toast.error("不能补打未来日期");
      return;
    }

    onCheckinProject(projectId, checkinDate, projectNoteDraft[projectId] ?? "");
    if (checkinDate === todayDate && expandedProjects.has(projectId)) {
      patchUiPreferences({
        expandedProjects: uiPreferences.expandedProjects.filter((id) => id !== projectId),
      });
    }
    if (checkinDate === todayDate) {
      const projectName = visibleProjectCheckins.find((project) => project.id === projectId)?.name;
      setProjectSortAnnouncement(
        `${projectName ?? "项目"}已打卡、已收起并移到下方`,
      );
      window.requestAnimationFrame(() => {
        projectTitleButtonRefs.current.get(projectId)?.focus();
      });
    }
    setProjectNoteDraft((prev) => ({ ...prev, [projectId]: "" }));
    toast.success(checkinDate === todayDate ? "项目已打卡" : `已补打 ${checkinDate}`);
  }

  function handleDropProject(targetProjectId: string) {
    const sourceProjectId = draggingProjectIdRef.current;
    if (!sourceProjectId || sourceProjectId === targetProjectId) return;
    const source = visibleProjectCheckins.find((project) => project.id === sourceProjectId);
    const target = visibleProjectCheckins.find((project) => project.id === targetProjectId);
    if (
      !source ||
      !target ||
      hasProjectCheckinOnDate(source, todayDate) ||
      hasProjectCheckinOnDate(target, todayDate)
    ) {
      return;
    }
    onReorderProjectCheckin(sourceProjectId, targetProjectId);
    const pendingProjects = visibleProjectCheckins.filter(
      (project) => !hasProjectCheckinOnDate(project, todayDate),
    );
    const targetPosition = pendingProjects.findIndex((project) => project.id === target.id) + 1;
    setProjectSortAnnouncement(`${source.name}已移至今日待打卡第 ${targetPosition} 项`);
    draggingProjectIdRef.current = null;
  }

  function moveProjectWithKeyboard(project: ProjectCheckin, direction: -1 | 1) {
    const pendingProjects = visibleProjectCheckins.filter(
      (candidate) => !hasProjectCheckinOnDate(candidate, todayDate),
    );
    const index = pendingProjects.findIndex((candidate) => candidate.id === project.id);
    const target = pendingProjects[index + direction];
    if (!target) {
      setProjectSortAnnouncement(
        `${project.name}已在今日待打卡项目${direction < 0 ? "最上方" : "最下方"}`,
      );
      return;
    }
    onReorderProjectCheckin(project.id, target.id);
    setProjectSortAnnouncement(
      `${project.name}已移至今日待打卡第 ${index + direction + 1} 项`,
    );
  }

  function getDailyCheckinDraft(projectId: string): DailyCheckinDraft {
    return dailyCheckinDrafts[projectId] ?? { label: "", time: "" };
  }

  function patchDailyCheckinDraft(projectId: string, patch: Partial<DailyCheckinDraft>) {
    setDailyCheckinDrafts((prev) => ({
      ...prev,
      [projectId]: { ...(prev[projectId] ?? { label: "", time: "" }), ...patch },
    }));
  }

  function updateDailyCheckinProject(
    project: ProjectCheckin,
    patch: Partial<Pick<ProjectCheckin, "dailyCheckins" | "dailyCompletions">>,
  ) {
    if (project.id === ROUTINE_CHECKIN_PROJECT_ID) {
      onUpdateRoutineCheckins(patch);
      return;
    }
    onUpdateProjectCheckin(project.id, patch);
  }

  function handleAddDailyCheckin(project: ProjectCheckin) {
    const draft = getDailyCheckinDraft(project.id);
    const label = draft.label.trim();
    const time = draft.time.trim();
    if (!label || !time) return;
    if (!isValidTime(time)) {
      toast.error("请输入有效时间，例如 07:50");
      return;
    }

    const nextDailyCheckins = [
      ...(project.dailyCheckins ?? []),
      {
        id: `daily-${Date.now()}`,
        label,
        time,
      },
    ].sort((a, b) => a.time.localeCompare(b.time));

    updateDailyCheckinProject(project, { dailyCheckins: nextDailyCheckins });
    setDailyCheckinDrafts((prev) => ({ ...prev, [project.id]: { label: "", time: "" } }));
    setShowRoutineCheckinForm(false);
  }

  function handleToggleDailyCheckin(project: ProjectCheckin, slotId: string, checked: boolean) {
    const today = getTodayISODate();
    const completions = project.dailyCompletions ?? [];
    const alreadyDone = completions.some(
      (completion) => completion.date === today && completion.slotId === slotId,
    );

    const nextDailyCompletions = checked
      ? alreadyDone
        ? completions
        : [
            ...completions,
            {
              date: today,
              slotId,
              completedAt: new Date().toISOString(),
            },
          ]
      : completions.filter(
          (completion) => !(completion.date === today && completion.slotId === slotId),
        );

    updateDailyCheckinProject(project, { dailyCompletions: nextDailyCompletions });
  }

  function handleDeleteDailyCheckin(project: ProjectCheckin, slotId: string) {
    updateDailyCheckinProject(project, {
      dailyCheckins: (project.dailyCheckins ?? []).filter((slot) => slot.id !== slotId),
      dailyCompletions: (project.dailyCompletions ?? []).filter(
        (completion) => completion.slotId !== slotId,
      ),
    });
  }

  function handleDeleteProject(projectId: string) {
    onDeleteProjectCheckin(projectId);
  }

  function daysSince(startIso: string) {
    const start = new Date(`${startIso}T00:00:00`);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const ms = Math.max(0, today.getTime() - start.getTime());
    return Math.floor(ms / (24 * 60 * 60 * 1000));
  }

  function withOptionalConfirm(message: string, action: () => void) {
    if (!confirmDangerousActions) {
      action();
      return;
    }
    setConfirmState({
      open: true,
      title: "确认操作",
      description: message,
      onConfirm: action,
    });
  }

  function openEditProject(project: ProjectCheckin) {
    setEditingProjectId(project.id);
    setEditingProjectName(project.name);
    setEditingProjectDesc(project.description);
  }

  function saveEditProject() {
    if (!editingProjectId || !editingProjectName.trim()) return;
    onUpdateProjectCheckin(editingProjectId, {
      name: editingProjectName.trim(),
      description: editingProjectDesc.trim(),
    });
    setEditingProjectId(null);
  }

  function openCreateAchievement() {
    setEditingAchievementId(null);
    setAchievementForm({
      date: getTodayISODate(),
      title: "",
      note: "",
    });
    setShowAchievementDialog(true);
  }

  function openEditAchievement(item: Achievement) {
    setEditingAchievementId(item.id);
    setAchievementForm({
      date: item.date,
      title: item.title,
      note: item.note ?? "",
    });
    setShowAchievementDialog(true);
  }

  function handleSaveAchievement() {
    const date = achievementForm.date.trim();
    const title = achievementForm.title.trim();
    const note = achievementForm.note.trim();
    if (!date || !title) return;

    if (editingAchievementId) {
      onUpdateAchievement(editingAchievementId, {
        date,
        title,
        note: note.length > 0 ? note : undefined,
      });
    } else {
      onAddAchievement({
        date,
        title,
        note: note.length > 0 ? note : undefined,
      });
    }

    setShowAchievementDialog(false);
    setEditingAchievementId(null);
  }

  function handleAddFootprint() {
    if (!newFootprintName.trim()) return;
    onAddFootprint(newFootprintName);
    setNewFootprintName("");
    setShowAddFootprintDialog(false);
  }

  function handleResetFootprint(itemId: string) {
    onResetFootprint(itemId);
  }

  function openEditFootprint(item: FootprintItem) {
    setEditingFootprintId(item.id);
    setEditingFootprintName(item.name);
    setEditingFootprintDate(item.lastDate);
  }

  function saveEditFootprint() {
    if (!editingFootprintId || !editingFootprintName.trim() || !editingFootprintDate) return;
    onUpdateFootprint(editingFootprintId, {
      name: editingFootprintName.trim(),
      lastDate: editingFootprintDate,
    });
    setEditingFootprintId(null);
  }

  function handleToggleTaskSubtask(taskId: string, subtaskId: string) {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    const nextSubtasks = task.subtasks.map((subtask) =>
      subtask.id === subtaskId ? { ...subtask, done: !subtask.done } : subtask,
    );
    onUpdateTask(taskId, { subtasks: nextSubtasks });
  }

  function renderLongTaskCard(task: LongTask, sortable: boolean) {
    const expanded = expandedTasks.has(task.id);
    const completedCount = task.subtasks.filter((subtask) => subtask.done).length;
    const subtaskListId = `task-subtasks-${task.id}`;

    return (
      <li key={task.id} className="task-row-card"
        onDragOver={sortable ? (event) => event.preventDefault() : undefined}
        onDrop={sortable ? () => handleDropTask(task.id) : undefined}>
        <div className="flex min-w-0 items-start gap-2">
          {sortable && <button type="button" draggable onDragStart={(event) => handleTaskDragStart(task.id, event)}
            onDragEnd={() => setDraggingTaskId(null)}
            className="cursor-grab rounded-md p-0.5 text-stone-500 hover:bg-stone-100 active:cursor-grabbing"
            aria-label={`拖动排序 ${task.name}`}>
            <GripVertical className="size-4" aria-hidden />
          </button>}
          <Checkbox checked={task.done} onCheckedChange={() => {
            onToggleTask(task.id);
            toast.success("任务已标记为完成");
          }} aria-label={`任务 ${task.name} 的完成状态`} className="mt-2" />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-baseline gap-2">
              <button type="button" onClick={() => handleOpenEdit(task)} title={task.name}
                className="min-w-0 flex-1 truncate py-1 text-left text-sm font-semibold leading-5 text-stone-900 hover:text-emerald-800">
                {task.name}
              </button>
              {task.dueDate && <time dateTime={task.dueDate} className="shrink-0 text-xs tabular-nums text-stone-500">{task.dueDate}</time>}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 text-xs">
              {sortable && <Badge className={`rounded-md border ${getPriorityVisualStyle(task.priority).badgeClassName}`}>{task.priority}</Badge>}
              {task.subtasks.length > 0 ? (
                <button type="button" aria-expanded={expanded} aria-controls={subtaskListId}
                  className="inline-flex min-h-7 items-center gap-1 rounded px-1 text-stone-600 hover:bg-stone-100"
                  onClick={() => patchUiPreferences({ expandedTasks: toggleStoredId(uiPreferences.expandedTasks, task.id) })}>
                  子任务 {completedCount}/{task.subtasks.length}
                  <ChevronDown aria-hidden className={`size-3 ${expanded ? "rotate-180" : ""}`} />
                </button>
              ) : (
                <button type="button" className="min-h-7 rounded px-1 text-stone-600 hover:bg-stone-100" onClick={() => handleOpenEdit(task, true)}>添加子任务</button>
              )}
            </div>
          </div>
          <Button type="button" size="icon" variant="ghost" className="text-muted-foreground hover:text-destructive"
            onClick={() => requestDeleteTask(task.id)} aria-label={`删除任务 ${task.name}`}>
            <Trash2 className="size-4" aria-hidden />
          </Button>
        </div>
        {task.subtasks.length > 0 && <div id={subtaskListId} hidden={!expanded} className="long-task-preview">
          <ul>
            {task.subtasks.map((subtask) => (
              <li key={subtask.id}>
                <Checkbox checked={subtask.done} onCheckedChange={() => handleToggleTaskSubtask(task.id, subtask.id)}
                  aria-label={`完成子任务 ${subtask.name}`} />
                <span className={cn("min-w-0 wrap-anywhere", subtask.done && "text-muted-foreground line-through")}>{subtask.name}</span>
              </li>
            ))}
          </ul>
          <Button type="button" size="sm" variant="ghost" className="mt-1 text-primary" onClick={() => handleOpenEdit(task, true)}>编辑子任务</Button>
        </div>}
      </li>
    );
  }

  function openEditAnnualTask(task: AnnualTask) {
    setEditingAnnualTaskId(task.id);
    setEditingAnnualTaskName(task.name);
  }

  const openRequestedCollection = useEffectEvent(() => {
    if (!openCollectionRequest) return;
    if (openCollectionRequest.kind === "annual") {
      const task = annualTasks.find((item) => item.id === openCollectionRequest.id);
      if (task) openEditAnnualTask(task);
    } else {
      const attribute = openCollectionRequest.kind === "shopping" ? "data-shopping-item-id" : "data-project-checkin-id";
      const element = document.querySelector<HTMLElement>(`[${attribute}="${CSS.escape(openCollectionRequest.id)}"]`);
      element?.scrollIntoView({ block: "center" });
      element?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
    }
    onCollectionRequestHandled?.();
  });
  useEffect(() => { if (openCollectionRequest) openRequestedCollection(); }, [openCollectionRequest]);

  function saveAnnualTaskName() {
    if (!editingAnnualTaskId || !editingAnnualTaskName.trim()) return;
    onUpdateAnnualTask(editingAnnualTaskId, editingAnnualTaskName);
    setEditingAnnualTaskId(null);
  }

  function handleAnnualTaskDrop(targetTaskId: string) {
    if (!draggingAnnualTaskId || draggingAnnualTaskId === targetTaskId) return;
    onReorderAnnualTask(draggingAnnualTaskId, targetTaskId);
    setDraggingAnnualTaskId(null);
  }

  return (
    <aside className="module-shell task-console">
      <div className="module-header flex items-center justify-between gap-2 px-4 py-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-stone-900">
          <ListTodo className="h-5 w-5 text-primary" />
          任务控制台
        </h2>
        {onCollapse && <Button type="button" variant="ghost" size="icon-sm" onClick={onCollapse} aria-label="收起任务控制台" aria-expanded={true} aria-controls="workbench-task-console" title="收起任务控制台"><PanelRightClose /></Button>}
      </div>


      <Dialog open={completedLibraryOpen} onOpenChange={setCompletedLibraryOpen}>
        <DialogContent className="h-[calc(100dvh-1rem)] max-h-[860px] w-[calc(100%-1rem)] max-w-6xl grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden p-0 sm:w-full sm:!max-w-6xl">
          <DialogHeader className="border-b border-stone-200 bg-white px-5 py-4 pr-12 sm:px-6">
            <DialogTitle className="flex items-center gap-2 text-lg text-stone-950">
              <CheckCircle className="h-5 w-5 text-emerald-600" aria-hidden />
              {"\u5df2\u5b8c\u6210\u4efb\u52a1\u5e93"}
            </DialogTitle>
          </DialogHeader>

          <div className="min-h-0 overflow-y-auto bg-stone-50/80 p-4 sm:p-6">
            {completedTasks.length > 0 ? (
              <div className="grid items-start gap-4 xl:grid-cols-[300px_minmax(0,1fr)]">
                <aside className="space-y-4 xl:sticky xl:top-0">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5">
                      <p className="text-xs font-medium text-emerald-700">{"\u5f52\u6863\u4efb\u52a1"}</p>
                      <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-950">{completedTaskInsights.total}</p>
                    </div>
                    <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5">
                      <p className="text-xs font-medium text-blue-700">{"\u672c\u5468\u5b8c\u6210"}</p>
                      <p className="mt-1 text-2xl font-semibold tabular-nums text-blue-950">{completedTaskInsights.thisWeekCount}</p>
                    </div>
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5">
                      <p className="text-xs font-medium text-amber-700">{"\u5e73\u5747\u5b8c\u6210\u65f6\u957f"}</p>
                      <p className="mt-1 text-base font-semibold text-amber-950">
                        {formatDurationLabel(completedTaskInsights.averageDurationHours)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-stone-200 bg-white px-3 py-2.5">
                      <p className="text-xs font-medium text-stone-600">{"\u65f6\u957f\u6837\u672c"}</p>
                      <p className="mt-1 text-2xl font-semibold tabular-nums text-stone-950">
                        {completedTaskInsights.durationSampleCount}
                      </p>
                    </div>
                  </div>

                  <section className="rounded-lg border border-stone-200 bg-white p-4">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <h4 className="flex items-center gap-2 text-sm font-semibold text-stone-900">
                        <CalendarRange className="h-4 w-4 text-emerald-600" />
                        {"\u6bcf\u5468\u5b8c\u6210"}
                      </h4>
                      <span className="text-xs text-stone-500">{"\u6700\u8fd1 8 \u5468"}</span>
                    </div>
                    <div className="space-y-2.5">
                      {completedTaskInsights.weeklyStats.map((week) => (
                        <div key={week.weekStart}>
                          <div className="mb-1 flex items-center justify-between gap-3 text-xs">
                            <span className="truncate text-stone-500" title={formatWeekRangeLabel(week.weekStart)}>
                              {formatWeekRangeLabel(week.weekStart)}
                            </span>
                            <span className="shrink-0 font-semibold tabular-nums text-stone-800">{week.count}</span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-stone-100">
                            <div
                              className="h-full rounded-full bg-emerald-600"
                              style={{
                                width: `${Math.max(8, (week.count / completedTaskInsights.maxWeeklyCount) * 100)}%`,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="rounded-lg border border-stone-200 bg-white p-4">
                    <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-stone-900">
                      <ListTodo className="h-4 w-4 text-blue-600" />
                      {"\u4f18\u5148\u7ea7\u5206\u5e03"}
                    </h4>
                    <div className="space-y-2.5">
                      {completedTaskInsights.priorityStats.map((stat) => (
                        <div key={stat.priority}>
                          <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                            <span className="flex min-w-0 items-center gap-1.5 text-stone-700">
                              {getPriorityIcon(stat.priority)}
                              <span className="truncate">{stat.priority}</span>
                            </span>
                            <span className="shrink-0 font-medium tabular-nums text-stone-800">
                              {stat.count} / {stat.percent}%
                            </span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-stone-100">
                            <div
                              className={`h-full rounded-full ${getPriorityVisualStyle(stat.priority).barClassName}`}
                              style={{ width: `${stat.count > 0 ? Math.max(stat.percent, 6) : 0}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                </aside>

                <section className="min-w-0 rounded-lg border border-stone-200 bg-white">
                  <div className="flex items-center justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3">
                    <p className="text-sm font-semibold text-stone-900">{"\u5f52\u6863\u5217\u8868"}</p>
                    <span className="text-xs text-stone-500">{"\u6309\u5b8c\u6210\u65f6\u95f4\u5012\u5e8f"}</span>
                  </div>
                  <ul className="divide-y divide-stone-100">
                    {orderedCompletedTasks.map((task) => {
                      const completedAt = getTaskCompletionDateTime(task);
                      const createdAt = getTaskCreatedDateTime(task);
                      const durationHours = getTaskCompletionDurationHours(task);
                      const completedSubtasks = task.subtasks.filter((subtask) => subtask.done).length;

                      return (
                        <li key={task.id} className="px-4 py-4">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <button
                              type="button"
                              className="flex min-w-0 flex-1 items-start gap-2 text-left"
                              aria-expanded={expandedCompletedTasks.has(task.id)}
                              onClick={() => patchUiPreferences({
                                expandedCompletedTasks: toggleStoredId(
                                  uiPreferences.expandedCompletedTasks,
                                  task.id,
                                ),
                              })}
                            >
                              <ChevronDown
                                className={`mt-0.5 h-4 w-4 shrink-0 text-stone-500 transition-transform ${
                                  expandedCompletedTasks.has(task.id) ? "" : "-rotate-90"
                                }`}
                              />
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-medium text-stone-900 line-through" title={task.name}>{task.name}</p>
                                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-stone-500">
                                  <Badge className={`rounded-md border ${getPriorityVisualStyle(task.priority).badgeClassName}`}>
                                    {task.priority}
                                  </Badge>
                                  <span className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-stone-50 px-1.5 py-0.5">
                                    <Clock className="h-3 w-3" />
                                    {"\u5b8c\u6210 "}{formatDateTimeLabel(completedAt)}
                                  </span>
                                  <span className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-stone-50 px-1.5 py-0.5">
                                    {"\u65f6\u957f "}{formatDurationLabel(durationHours)}
                                  </span>
                                </div>
                              </div>
                            </button>
                            <div className="flex shrink-0 items-center gap-1 self-end sm:self-start">
                              <Button type="button" size="sm" variant="ghost" onClick={() => handleOpenEdit(task)}>
                                {"\u7f16\u8f91"}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 rounded-md border-stone-300 px-3 text-xs hover:bg-stone-50"
                                onClick={() => handleMoveBackToIncomplete(task.id)}
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                {"\u79fb\u56de\u672a\u5b8c\u6210"}
                              </Button>
                            </div>
                          </div>
                          {expandedCompletedTasks.has(task.id) ? (
                            <div className="mt-3 space-y-3 rounded-md border border-stone-200 bg-stone-50 p-3">
                              <div className="grid gap-2 text-xs text-stone-600 sm:grid-cols-3">
                                <span>{"\u521b\u5efa\u65f6\u95f4\uff1a"}{formatDateTimeLabel(createdAt)}</span>
                                <span>{"\u5b8c\u6210\u65f6\u95f4\uff1a"}{formatDateTimeLabel(completedAt)}</span>
                                <span>{"\u5b8c\u6210\u65f6\u957f\uff1a"}{formatDurationLabel(durationHours)}</span>
                              </div>
                              <p className="text-xs leading-5 text-stone-600">
                                {"\u5b8c\u6210\u8bb0\u5f55\uff1a"}{task.completionLog || "\u6682\u65e0"}
                              </p>
                              <div className="text-xs text-stone-600">
                                {"\u5b50\u4efb\u52a1\u5b8c\u6210\u60c5\u51b5\uff1a"}
                                {task.subtasks.length === 0 ? (
                                  <span className="ml-1">{"\u65e0\u5b50\u4efb\u52a1"}</span>
                                ) : (
                                  <div className="mt-1 space-y-2">
                                    <span className="inline-flex rounded-md border border-stone-200 bg-white px-2 py-1 text-xs text-stone-500">
                                      {completedSubtasks} / {task.subtasks.length}
                                    </span>
                                    <ul className="space-y-1">
                                      {task.subtasks.map((subtask) => (
                                        <li key={subtask.id} className="flex items-center gap-2">
                                          <Checkbox checked={subtask.done} disabled aria-label={`子任务 ${subtask.name} 的完成状态`} className="size-3.5" />
                                          <span className={subtask.done ? "line-through text-stone-500" : "text-stone-700"}>
                                            {subtask.name}
                                          </span>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                              </div>
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              </div>
            ) : (
              <div className="grid min-h-72 place-items-center rounded-lg border border-dashed border-stone-300 bg-white p-6 text-center">
                <div>
                  <CheckCircle className="mx-auto h-8 w-8 text-stone-300" aria-hidden />
                  <p className="mt-3 text-sm font-medium text-stone-900">{"\u6682\u65e0\u5df2\u5f52\u6863\u4efb\u52a1"}</p>
                  <p className="mt-1 text-xs text-stone-500">{"\u5b8c\u6210\u957f\u671f\u4efb\u52a1\u540e\uff0c\u8fd9\u91cc\u4f1a\u81ea\u52a8\u4fdd\u5b58\u5b83\u7684\u5b8c\u6210\u4fe1\u606f\u3002"}</p>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <SortableDashboardSections
        layout={layout}
        order={uiPreferences.dashboardSectionOrder}
        onOrderChange={(dashboardSectionOrder) => patchUiPreferences({ dashboardSectionOrder })}
        sections={[
          { id: "daily", content: (
      <DailyTaskPanel
        tasks={tasks}
        events={events}
        onAddTask={(name, dueDate, taskType) => onAddTask(name, dueDate, taskType)}
        onToggleTask={onToggleTask}
        onUpdateTask={onUpdateTask}
        onRequestDeleteTask={setPendingDeleteTaskId}
        onReorderTask={onReorderTask}
        sortMode={uiPreferences.dailyTaskSortMode}
        onSortModeChange={(dailyTaskSortMode) => patchUiPreferences({ dailyTaskSortMode })}
        onCreateTimeBlock={onCreateDailyTaskTimeBlock}
        sectionOpen={uiPreferences.dailyTaskSectionOpen}
        onSectionOpenChange={(dailyTaskSectionOpen) => patchUiPreferences({ dailyTaskSectionOpen })}
        deadlineRadarOpen={uiPreferences.deadlineRadarSectionOpen}
        onDeadlineRadarOpenChange={(deadlineRadarSectionOpen) => patchUiPreferences({ deadlineRadarSectionOpen })}
        archivedSectionOpen={uiPreferences.dailyArchiveSectionOpen}
        onArchivedSectionOpenChange={(open) => patchUiPreferences({ dailyArchiveSectionOpen: open })}
      />
          ) },
          { id: "research", content: (
      <ResearchProgressPanel
        userId={userId}
        logsReady={logsReady}
        date={todayDate}
        posts={logPosts}
        saving={logSaving}
        onCreatePost={onCreateLogPost}
        onOpenLogs={onOpenLogs}
      />
          ) },
          { id: "taskLists", content: (
      <div className="task-dashboard-section dashboard-section-card utility-panel-grid" data-testid="task-list-panel-group">
        <div className="dashboard-panel-toolbar">
          <div className="dashboard-panel-switch" role="group" aria-label="任务与项目">
            {dashboardPanels.map(({ id, label }) => (
              <button key={id} id={`task-panel-trigger-${id}`} type="button" aria-expanded={activePanel === id}
                aria-controls={`task-panel-${id}`} onClick={() => setActivePanel(activePanel === id ? null : id)}>
                {label}
              </button>
            ))}
          </div>
          {activePanel && <div className="dashboard-panel-actions">
            {activePanel === "long" && <>
              <Button type="button" size="icon-sm" variant="outline" onClick={() => setShowAddTaskDialog(true)} aria-label="添加长期任务" title="添加长期任务"><Plus className="size-4" aria-hidden /></Button>
              <Button type="button" size="icon-sm" variant="outline" onClick={() => setCompletedLibraryOpen(true)} aria-label={`查看已完成任务，共 ${completedTaskInsights.total} 项`} title="已完成任务"><CheckCircle className="size-3.5 text-emerald-700" aria-hidden /></Button>
            </>}
            {activePanel === "annual" && <Button type="button" size="icon-sm" variant="outline" onClick={() => setShowAddAnnualDialog(true)} aria-label="添加年度任务" title="添加年度任务"><Plus className="size-4" aria-hidden /></Button>}
            {activePanel === "shopping" && <Button type="button" size="icon-sm" variant="outline" onClick={() => setShoppingAddDialogOpen(true)} aria-label="添加购物项" title="添加购物项"><Plus className="size-4" aria-hidden /></Button>}
            {activePanel === "project" && <Button type="button" size="icon-sm" variant="outline" onClick={() => setShowAddProjectDialog(true)} aria-label="添加项目" title="添加项目"><Plus className="size-4" aria-hidden /></Button>}
            {activePanel === "routine" && <>
              <Button type="button" size="icon-sm" variant="outline" onClick={() => setShowRoutineCheckinForm((open) => !open)} aria-expanded={showRoutineCheckinForm} aria-controls="routine-checkin-inputs" aria-label={showRoutineCheckinForm ? "收起日常打卡输入" : "添加日常打卡"} title={showRoutineCheckinForm ? "收起添加表单" : "添加日常打卡"}><Plus className={`size-4 ${showRoutineCheckinForm ? "rotate-45" : ""}`} aria-hidden /></Button>
              <Button type="button" size="icon-sm" variant="outline" onClick={() => setRoutineArchiveOpen(true)} aria-label="查看日常打卡归档库" title={`归档库，共 ${dailyCheckinArchive.length} 天`}><Archive className="size-3.5 text-emerald-700" aria-hidden /></Button>
            </>}
            {activePanel === "achievement" && <Button type="button" size="icon-sm" variant="outline" onClick={openCreateAchievement} aria-label="添加成就" title="添加成就"><Plus className="size-4" aria-hidden /></Button>}
            {activePanel === "footprint" && <Button type="button" size="icon-sm" variant="outline" onClick={() => setShowAddFootprintDialog(true)} aria-label="添加足迹" title="添加足迹"><Plus className="size-4" aria-hidden /></Button>}
          </div>}
        </div>
        <section id="task-panel-long" aria-labelledby="task-panel-trigger-long" hidden={activePanel !== "long"} className="utility-panel utility-panel-long-task">
          <div className="utility-panel-content mt-3">
            <div className="mb-3 flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={taskViewMode === "order" ? "default" : "outline"}
                onClick={() => setTaskViewMode("order")}
              >
                常规
              </Button>
              <Button
                type="button"
                size="sm"
                variant={taskViewMode === "priority" ? "default" : "outline"}
                onClick={() => setTaskViewMode("priority")}
              >
                按优先级分组
              </Button>
            </div>

            {taskViewMode === "order" ? (
              <ul className="space-y-2">
                {orderedIncompleteTasks.map((task) => renderLongTaskCard(task, true))}
              </ul>
            ) : (
              <div className="space-y-3">
                {groupedIncompleteTasks.map((group) => (
                  <section key={group.priority} className="border-t border-stone-200/80 py-2">
                    <h3 className="mb-2 flex items-center gap-2 text-sm font-medium text-stone-700">
                      {getPriorityIcon(group.priority)}
                      {group.priority}
                    </h3>
                    {group.items.length > 0 ? (
                      <ul className="space-y-2">{group.items.map((task) => renderLongTaskCard(task, false))}</ul>
                    ) : <p className="text-xs text-stone-500">暂无任务</p>}
                  </section>
                ))}
              </div>
            )}
            {orderedIncompleteTasks.length === 0 && (
              <p className="mt-4 border border-stone-200 rounded-lg p-4 text-sm text-stone-500 text-center">当前没有未完成长期任务</p>
            )}
          </div>
        </section>

        <section id="task-panel-annual" aria-labelledby="task-panel-trigger-annual" hidden={activePanel !== "annual"} className="utility-panel utility-panel-annual">
          <div className="utility-panel-content mt-2 space-y-2">
              {annualTasks.length > 0 ? (
                <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1 text-sm">
                  {annualTasks.map((item) => (
                    <li
                      key={item.id}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={() => handleAnnualTaskDrop(item.id)}
                      className="annual-task-row"
                    >
                      <button
                        type="button"
                        draggable
                        onDragStart={() => setDraggingAnnualTaskId(item.id)}
                        onDragEnd={() => setDraggingAnnualTaskId(null)}
                        className="mt-0.5 shrink-0 rounded p-0.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                        aria-label={`拖动排序年度任务 ${item.name}`}
                      >
                        <GripVertical className="h-4 w-4" />
                      </button>
                      <Checkbox
                        checked={item.done}
                        onCheckedChange={() => onToggleAnnualTask(item.id)}
                        className="mt-0.5"
                        aria-label={`年度任务 ${item.name} 完成状态`}
                      />
                      <button
                        type="button"
                        onClick={() => openEditAnnualTask(item)}
                        className={`min-w-0 flex-1 leading-snug [overflow-wrap:anywhere] break-words ${
                          item.done ? "text-left text-stone-500 line-through" : "text-left text-stone-900"
                        }`}
                      >
                        {item.name}
                      </button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        className="mt-0.5 shrink-0 rounded-md text-stone-500 hover:bg-stone-100"
                        onClick={() => openEditAnnualTask(item)}
                        aria-label={`编辑年度任务 ${item.name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="mt-0.5 h-7 w-7 shrink-0 rounded-md hover:bg-red-50 hover:text-red-500"
                        onClick={() => {
                          onDeleteAnnualTask(item.id);
                          toast.success("已从年度清单移除");
                        }}
                        aria-label={`删除年度任务 ${item.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-center text-sm text-stone-500">尚未添加年度任务。</p>
              )}
            </div>
        </section>


        <section id="task-panel-shopping" aria-labelledby="task-panel-trigger-shopping" hidden={activePanel !== "shopping"} className="utility-panel">
          <ShoppingList
            variant="panel"
            items={shoppingItems}
            open={activePanel === "shopping"}
            onOpenChange={(open) => setActivePanel(open ? "shopping" : null)}
            addDialogOpen={shoppingAddDialogOpen}
            onAddDialogOpenChange={setShoppingAddDialogOpen}
            onAddItem={onAddShoppingItem}
            onToggleItem={onToggleShoppingItem}
            onDeleteItem={onDeleteShoppingItem}
            onReorderItem={onReorderShoppingItem}
          />
        </section>
      <section id="task-panel-project" aria-labelledby="task-panel-trigger-project" hidden={activePanel !== "project"} className="utility-panel utility-panel-project">
          <div className="utility-panel-content mt-2 space-y-2">
            <div className="space-y-2">
              {visibleProjectCheckins.map((project) => {
                const projectExpanded = expandedProjects.has(project.id);
                const checkedInToday = hasProjectCheckinOnDate(project, todayDate);
                const archivedCycles = project.archives ?? [];
            const today = getTodayISODate();
            const doneCount = project.checkins.length;
            const trackedStartDate = project.checkins.reduce(
              (earliestDate, entry) => (entry.date < earliestDate ? entry.date : earliestDate),
              project.startDate,
            );
            const totalDays = daysBetweenInclusive(trackedStartDate, today);
            const percent = Math.min(100, Math.round((doneCount / Math.max(1, totalDays)) * 100));
            const recentCheckins = [...project.checkins]
              .sort((a, b) => b.date.localeCompare(a.date))
              .slice(0, 5);
            return (
              <div
                key={project.id}
                data-testid="project-checkin-card"
                data-project-checkin-id={project.id}
                className={`rounded-lg border border-l-[3px] p-2.5 transition-colors ${
                  checkedInToday
                    ? "border-stone-100 bg-stone-50/70"
                    : "border-stone-200 border-l-emerald-700 bg-white"
                }`}
                onDragOver={(event) => {
                  const source = visibleProjectCheckins.find(
                    (candidate) => candidate.id === draggingProjectIdRef.current,
                  );
                  if (
                    source &&
                    !checkedInToday &&
                    !hasProjectCheckinOnDate(source, todayDate) &&
                    source.id !== project.id
                  ) {
                    event.preventDefault();
                  }
                }}
                onDrop={() => handleDropProject(project.id)}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  {!checkedInToday ? (
                    <button
                      type="button"
                      draggable
                      onDragStart={(event) => {
                        draggingProjectIdRef.current = project.id;
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("text/project-checkin-id", project.id);
                      }}
                      onDragEnd={() => {
                        draggingProjectIdRef.current = null;
                      }}
                      onKeyDown={(event) => {
                        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                        event.preventDefault();
                        moveProjectWithKeyboard(project, event.key === "ArrowUp" ? -1 : 1);
                      }}
                      className="rounded-md p-0.5 text-stone-300 transition-colors hover:bg-emerald-50 hover:text-emerald-700"
                      aria-label={`移动项目 ${project.name}，可使用上下方向键排序`}
                      aria-keyshortcuts="ArrowUp ArrowDown"
                      title="拖动或使用方向键调整今日待打卡项目顺序"
                    >
                      <GripVertical className="h-4 w-4" aria-hidden />
                    </button>
                  ) : (
                    <CheckCircle className="h-4 w-4 shrink-0 text-emerald-600" aria-label="今日已打卡" />
                  )}
                  <button
                    type="button"
                    ref={(node) => {
                      if (node) projectTitleButtonRefs.current.set(project.id, node);
                      else projectTitleButtonRefs.current.delete(project.id);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    aria-label={`${projectExpanded ? "折叠" : "展开"}项目 ${project.name}`}
                    onClick={() => patchUiPreferences({
                      expandedProjects: toggleStoredId(uiPreferences.expandedProjects, project.id),
                    })}
                  >
                    <ChevronDown className={`h-4 w-4 text-stone-500 transition-transform ${projectExpanded ? "" : "-rotate-90"}`} />
                    <p className="truncate text-sm font-medium" title={project.name}>
                      {project.name}
                    </p>
                    {checkedInToday ? (
                      <Badge className="shrink-0 border border-emerald-100 bg-emerald-50 text-xs font-normal text-emerald-700">
                        今日已打卡
                      </Badge>
                    ) : null}
                  </button>
                  <div className="flex items-center gap-1">
                    <Button type="button" size="sm" variant="ghost" onClick={() => openEditProject(project)}>
                      编辑
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`删除打卡项：${project.name}`}
                      onClick={() =>
                        withOptionalConfirm("确认删除这个项目以及其全部打卡记录吗？", () =>
                          handleDeleteProject(project.id),
                        )
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                {projectExpanded ? (
                  <>
                    <ProjectCheckinCalendar project={project} today={todayDate} />
                    {project.description ? <p className="mb-2 text-xs text-stone-500">{project.description}</p> : null}
                    <div className="mb-2 h-1 rounded bg-stone-100">
                      <div className="h-1 rounded bg-emerald-700" style={{ width: `${percent}%` }} />
                    </div>
                    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-stone-600">
                      <span>本阶段：{doneCount}/{totalDays}（{percent}%）</span>
                      {archivedCycles.length > 0 ? (
                        <Badge variant="outline" className="h-5 bg-white text-xs font-normal text-stone-600">
                          已存档 {archivedCycles.length} 期
                        </Badge>
                      ) : null}
                    </div>
                    <div className="project-checkin-entry grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-t border-stone-100 pt-2 items-end">
                      <div className="space-y-1">
                        <Label className="text-xs font-medium text-stone-600">打卡日期</Label>
                        <Input
                          type="date"
                          value={projectDateDraft[project.id] ?? todayDate}
                          min={project.startDate}
                          max={todayDate}
                          onChange={(event) =>
                            setProjectDateDraft((prev) => ({ ...prev, [project.id]: event.target.value }))
                          }
                          aria-label={`${project.name} 打卡日期`}
                          className="h-8 w-40 max-w-full bg-white"
                        />
                      </div>
                      <div className="col-span-2 row-start-2 space-y-1">
                        <Label className="text-xs font-medium text-stone-600">打卡描述</Label>
                        <Textarea
                          value={projectNoteDraft[project.id] ?? ""}
                          onChange={(event) =>
                            setProjectNoteDraft((prev) => ({ ...prev, [project.id]: event.target.value }))
                          }
                          placeholder="可选"
                          rows={1}
                          aria-label={`${project.name} 打卡描述`}
                          className="min-h-10 field-sizing-fixed resize-y bg-white text-xs leading-5"
                        />
                      </div>
                      <Button type="button" size="sm" className="h-8" onClick={() => handleProjectCheckin(project.id)}>
                        {(projectDateDraft[project.id] ?? todayDate) === todayDate ? "打卡" : "补打"}
                      </Button>
                    </div>

                    <details className="mt-2 border-t border-stone-100 pt-2">
                      <summary className="cursor-pointer text-xs text-stone-600">最近记录 · {recentCheckins.length}</summary><div className="mt-2">
                      {recentCheckins.length === 0 ? (
                        <p className="text-xs text-stone-500">暂无记录</p>
                      ) : (
                        <ul className="space-y-1">
                          {recentCheckins.map((entry) => (
                            <li key={`${project.id}-${entry.date}`} className="text-xs text-stone-700">
                              <span className="font-medium">{entry.date}</span>
                              <span className="mx-1">·</span>
                              <span className="block whitespace-pre-wrap break-words leading-5" title={entry.note || "（无描述）"}>
                                {entry.note || "（无描述）"}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div></details>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setHistoryProjectId(project.id)}
                      >
                        查看记录与存档
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="gap-1.5 border-amber-200 bg-amber-50/60 text-amber-800 hover:bg-amber-100"
                        disabled={project.checkins.length === 0}
                        onClick={() =>
                          withOptionalConfirm(
                            `将当前阶段的 ${project.checkins.length} 条打卡存档，并从今天重新计数吗？`,
                            () => onArchiveProjectCheckin(project.id),
                          )
                        }
                      >
                        <Archive className="h-3.5 w-3.5" />
                        存档并重新开始
                      </Button>
                    </div>
                  </>
                ) : null}
              </div>
            );
              })}
              {visibleProjectCheckins.length === 0 ? <p className="text-xs text-stone-500">暂无项目打卡项</p> : null}
              <p
                className="sr-only"
                role="status"
                aria-live="polite"
                data-testid="project-sort-status"
              >
                {projectSortAnnouncement}
              </p>
            </div>
          </div>
      </section>

      <section id="task-panel-routine" aria-labelledby="task-panel-trigger-routine" hidden={activePanel !== "routine"} className="utility-panel utility-panel-routine" data-project-checkin-id={ROUTINE_CHECKIN_PROJECT_ID}>
          <div className="utility-panel-content mt-2 space-y-2">
            <div className="routine-checkin-list">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-stone-600">
                  今日打卡
                </p>
                <span className="text-xs font-medium tabular-nums text-emerald-800">
                  {completedDailyCheckinCount}/{dailyCheckinEntries.length}
                </span>
              </div>
                <div id="routine-checkin-inputs" hidden={!showRoutineCheckinForm} className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_104px_auto]">
                  <Input
                    value={getDailyCheckinDraft(routineProject.id).label}
                    onChange={(event) =>
                      patchDailyCheckinDraft(routineProject.id, { label: event.target.value })
                    }
                    placeholder="喝水 / 站立"
                    aria-label="新日常打卡名称"
                  />
                  <Input
                    type="time"
                    value={getDailyCheckinDraft(routineProject.id).time}
                    onChange={(event) =>
                      patchDailyCheckinDraft(routineProject.id, { time: event.target.value })
                    }
                    aria-label="新日常打卡时间"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleAddDailyCheckin(routineProject)}
                    disabled={
                      !getDailyCheckinDraft(routineProject.id).label.trim() ||
                      !getDailyCheckinDraft(routineProject.id).time.trim()
                    }
                  >
                    保存
                  </Button>
                </div>
              {dailyCheckinEntries.length > 0 ? (
                <div className="mt-2 grid max-h-80 overflow-y-auto">
                  {dailyCheckinEntries.map(({ project, slot }) => {
                    const checked = (project.dailyCompletions ?? []).some(
                      (completion) => completion.date === todayDate && completion.slotId === slot.id,
                    );
                    const fromProject = project.id !== ROUTINE_CHECKIN_PROJECT_ID;
                    return (
                      <div
                        key={`${project.id}-${slot.id}`}
                        className="flex items-center gap-2 border-b border-stone-100 py-2"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(value) =>
                            handleToggleDailyCheckin(project, slot.id, value === true)
                          }
                          aria-label={`${slot.time} ${slot.label} 打卡状态`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start gap-2"><p className="min-w-0 flex-1 break-words text-sm font-medium text-stone-900">{slot.label}</p><time className="shrink-0 text-xs leading-5 tabular-nums text-stone-500">{slot.time}</time></div>
                          {fromProject && <p className="truncate text-[11px] text-stone-500" title={project.name}>{project.name}</p>}
                        </div>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 shrink-0 rounded-md text-stone-400 hover:bg-red-50 hover:text-red-600"
                          onClick={() =>
                            withOptionalConfirm("确认删除这个日常打卡时间点吗？", () =>
                              handleDeleteDailyCheckin(project, slot.id),
                            )
                          }
                          aria-label={`删除 ${slot.time} ${slot.label}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="py-3 text-xs text-stone-500">
                  暂无打卡任务
                </p>
              )}
            </div>


          </div>
      </section>

      <section id="task-panel-achievement" aria-labelledby="task-panel-trigger-achievement" hidden={activePanel !== "achievement"} className="utility-panel utility-panel-achievement">
          <div className="utility-panel-content mt-2 space-y-2">
            {groupedAchievements.length === 0 ? (
              <p className="py-3 text-xs text-stone-500">
                暂无成就记录
              </p>
            ) : (
              <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                {groupedAchievements.map(([date, items]) => (
                  <div key={date} className="achievement-day-group">
                    <div className="border-b border-stone-200 pb-1.5 text-[11px] font-medium tabular-nums text-stone-500">
                      {date}
                    </div>
                    <ul className="divide-y divide-gray-100">
                      {items.map((item) => (
                        <li key={item.id} className="flex items-start justify-between gap-2 py-2">
                          <div className="min-w-0 flex-1">
                            <p className="break-words text-sm font-medium text-stone-900">
                              {item.title}
                            </p>
                            {item.note ? (
                              <p className="mt-1 whitespace-pre-wrap break-words text-xs text-stone-600">
                                {item.note}
                              </p>
                            ) : null}
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 rounded-md hover:bg-stone-100"
                              onClick={() => openEditAchievement(item)}
                              aria-label={`编辑成就 ${item.title}`}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 rounded-md hover:bg-red-50 hover:text-red-600"
                              onClick={() =>
                                withOptionalConfirm("确认删除这条成就记录吗？", () =>
                                  onDeleteAchievement(item.id),
                                )
                              }
                              aria-label={`删除成就 ${item.title}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
      </section>

      <section id="task-panel-footprint" aria-labelledby="task-panel-trigger-footprint" hidden={activePanel !== "footprint"} className="utility-panel utility-panel-footprint">
          <div className="utility-panel-content mt-2 space-y-2">
            {footprints.length === 0 ? (
              <p className="py-3 text-xs text-stone-500">
                暂无足迹项目
              </p>
            ) : (
              <div className="footprint-list divide-y divide-stone-100">
                {footprints.map((item) => {
                  const itemExpanded = expandedFootprints.has(item.id);
                  const days = daysSince(item.lastDate);
                  const dayLabel = days === 0 ? "今天" : `${days} 天`;
                  return (
                    <div key={item.id} className="footprint-row py-2">
                      <button
                        type="button"
                        aria-expanded={itemExpanded}
                        className="flex w-full items-center justify-between gap-2 text-left"
                        onClick={() => patchUiPreferences({
                          expandedFootprints: toggleStoredId(uiPreferences.expandedFootprints, item.id),
                        })}
                      >
                        <p className="min-w-0 flex-1 truncate text-sm font-medium" title={item.name}>{item.name}</p><span className="shrink-0 text-xs tabular-nums text-emerald-800" title={`上次记录 ${item.lastDate}`}>{dayLabel}</span>
                        <ChevronDown className={`h-4 w-4 shrink-0 text-stone-500 transition-transform ${itemExpanded ? "" : "-rotate-90"}`} />
                      </button>
                      {itemExpanded ? (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <time className="mr-auto text-xs tabular-nums text-stone-500">{item.lastDate}</time>
                          <div className="flex flex-wrap gap-1">
                            <Button type="button" size="sm" variant="outline" onClick={() => handleResetFootprint(item.id)}>今天重置</Button>
                            <Button type="button" size="sm" variant="ghost" onClick={() => openEditFootprint(item)}>编辑</Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="text-red-500 hover:text-red-600"
                              onClick={() => withOptionalConfirm("确认删除这个足迹项吗？", () => onDeleteFootprint(item.id))}
                            >
                              删除
                            </Button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
      </section>
      </div>
          ) },
        ]}
      />
      <Dialog open={routineArchiveOpen} onOpenChange={setRoutineArchiveOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Archive className="h-4 w-4 text-emerald-700" aria-hidden />日常打卡归档库</DialogTitle>
            <DialogDescription>按日期查看往日的打卡记录和完成情况，共 {dailyCheckinArchive.length} 天。</DialogDescription>
          </DialogHeader>
          {dailyCheckinArchive.length > 0 ? (
                <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
                  {dailyCheckinArchive.map((day) => (
                    <div key={day.date} className="rounded-lg border border-stone-200 bg-stone-50/70 p-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-medium text-stone-800">{day.date}</p>
                        <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-stone-600">
                          {day.completedCount}/{day.totalCount}
                        </span>
                      </div>
                      <div className="mt-2 space-y-1">
                        {day.entries.map((entry) => (
                          <div
                            key={entry.id}
                            className="flex items-center justify-between gap-2 rounded-md bg-white px-2 py-1.5"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-xs font-medium text-stone-800">{entry.label}</p>
                              <p className="text-xs tabular-nums text-stone-500">
                                {entry.time}
                                {entry.projectName ? ` · 来自 ${entry.projectName}` : ""}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                                entry.completed
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-stone-100 text-stone-400"
                              }`}
                            >
                              {entry.completed ? "已打卡" : "未打卡"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 rounded-lg border border-dashed border-stone-200 bg-stone-50 px-3 py-2 text-xs leading-5 text-stone-500">
                  暂无过往归档
                </p>
              )}
        </DialogContent>
      </Dialog>

      <Dialog open={showAddTaskDialog} onOpenChange={setShowAddTaskDialog}>
        <DialogContent className="rounded-sm border-stone-200">
          <DialogHeader>
            <DialogTitle className="text-sm">新增长期任务</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              value={taskName}
              onChange={(event) => setTaskName(event.target.value)}
              placeholder="输入任务名称"
            />
            <Input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
            <Button type="button" className="w-full" onClick={handleAddTask}>
              添加任务
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showAddAnnualDialog} onOpenChange={setShowAddAnnualDialog}>
        <DialogContent className="rounded-sm border-stone-200">
          <DialogHeader>
            <DialogTitle className="text-sm">新增年度任务</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              value={annualTaskName}
              onChange={(event) => setAnnualTaskName(event.target.value)}
              placeholder="输入本年度目标或大事（如：考证、旅行计划）"
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  handleAddAnnual();
                }
              }}
            />
            <Button type="button" className="w-full" onClick={handleAddAnnual}>
              添加年度任务
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(editingAnnualTaskId)}
        onOpenChange={(open) => !open && setEditingAnnualTaskId(null)}
      >
        <DialogContent>
          <DialogHeader><DialogTitle>编辑年度任务</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <Input
              value={editingAnnualTaskName}
              onChange={(event) => setEditingAnnualTaskName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") saveAnnualTaskName();
              }}
              aria-label="年度任务名称"
            />
            <Button type="button" className="w-full" onClick={saveAnnualTaskName}>保存修改</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showAddProjectDialog} onOpenChange={setShowAddProjectDialog}>
        <DialogContent className="rounded-sm border-stone-200">
          <DialogHeader>
            <DialogTitle className="text-sm">新增项目打卡项</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              value={newProjectName}
              onChange={(event) => setNewProjectName(event.target.value)}
              placeholder="项目名（如：每天喝水）"
            />
            <Textarea
              value={newProjectDesc}
              onChange={(event) => setNewProjectDesc(event.target.value)}
              placeholder="项目描述（可选）"
              className="min-h-20"
            />
            <Button type="button" className="w-full" onClick={handleAddProject}>
              添加项目
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={showAchievementDialog}
        onOpenChange={(open) => {
          setShowAchievementDialog(open);
          if (!open) setEditingAchievementId(null);
        }}
      >
        <DialogContent className="rounded-sm border-stone-200">
          <DialogHeader>
            <DialogTitle className="text-sm">
              {editingAchievement ? "编辑成就" : "新增成就"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="task-dashboard-achievement-date">日期</Label>
              <Input
                id="task-dashboard-achievement-date"
                type="date"
                value={achievementForm.date}
                onChange={(event) =>
                  setAchievementForm((prev) => ({ ...prev, date: event.target.value }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="task-dashboard-achievement-title">成就内容</Label>
              <Input
                id="task-dashboard-achievement-title"
                value={achievementForm.title}
                onChange={(event) =>
                  setAchievementForm((prev) => ({ ...prev, title: event.target.value }))
                }
                placeholder="输入成就"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="task-dashboard-achievement-note">备注（可选）</Label>
              <Textarea
                id="task-dashboard-achievement-note"
                value={achievementForm.note}
                onChange={(event) =>
                  setAchievementForm((prev) => ({ ...prev, note: event.target.value }))
                }
                placeholder="补充说明、感受、证据链接等"
                className="min-h-24"
              />
            </div>
            <Button type="button" className="w-full" onClick={handleSaveAchievement}>
              保存
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showAddFootprintDialog} onOpenChange={setShowAddFootprintDialog}>
        <DialogContent className="rounded-sm border-stone-200">
          <DialogHeader>
            <DialogTitle className="text-sm">新增足迹项</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              value={newFootprintName}
              onChange={(event) => setNewFootprintName(event.target.value)}
              placeholder="足迹名（如：换牙刷）"
            />
            <Button type="button" className="w-full" onClick={handleAddFootprint}>
              添加足迹
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(historyProject)} onOpenChange={(open) => !open && setHistoryProjectId(null)}>
        {historyProject ? (
          <DialogContent className="rounded-sm border-stone-200">
            <DialogHeader>
              <DialogTitle className="text-sm">
                {historyProject.name} · 记录与存档
              </DialogTitle>
            </DialogHeader>
            <div className="max-h-[520px] space-y-4 overflow-y-auto pr-1">
              <section className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-stone-800">当前阶段</p>
                  <span className="text-xs text-stone-500">{historyProject.startDate} 至今</span>
                </div>
              {[...historyProject.checkins]
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((entry, index) => (
                  <div
                    key={`${historyProject.id}-${entry.date}-${index}`}
                    className="rounded-md border border-stone-200 bg-stone-50 px-3 py-2"
                  >
                    <p className="text-xs font-medium text-stone-700">{entry.date}</p>
                    <div className="mt-1 flex gap-2">
                      <Textarea
                        value={checkinDrafts[`${historyProject.id}__${entry.date}`] ?? entry.note}
                        onChange={(event) =>
                          setCheckinDrafts((prev) => ({
                            ...prev,
                            [`${historyProject.id}__${entry.date}`]: event.target.value,
                          }))
                        }
                        placeholder="打卡描述"
                        rows={2}
                        className="min-h-[60px] field-sizing-fixed resize-y text-xs leading-5"
                      />
                      <Button
                        type="button"
                        size="sm"
                        onClick={() =>
                          onUpdateProjectCheckinEntry(
                            historyProject.id,
                            entry.date,
                            checkinDrafts[`${historyProject.id}__${entry.date}`] ?? entry.note,
                          )
                        }
                      >
                        保存
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="text-red-600"
                        onClick={() =>
                          withOptionalConfirm("确认删除这条打卡记录吗？", () =>
                            onDeleteProjectCheckinEntry(historyProject.id, entry.date),
                          )
                        }
                      >
                        删除
                      </Button>
                    </div>
                  </div>
                ))}
              {historyProject.checkins.length === 0 ? (
                <p className="rounded-md border border-stone-200 p-3 text-sm text-stone-500">
                  当前阶段暂无打卡记录
                </p>
              ) : null}
              </section>

              <section className="space-y-2 border-t border-stone-200 pt-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-stone-800">历史阶段</p>
                  <span className="text-xs text-stone-500">{(historyProject.archives ?? []).length} 期</span>
                </div>
                {(historyProject.archives ?? []).map((archive, index) => (
                  <details key={archive.id} className="group rounded-lg border border-amber-100 bg-amber-50/45 px-3 py-2">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-xs text-stone-700">
                      <span className="font-medium">第 {(historyProject.archives ?? []).length - index} 期 · {archive.checkins.length} 次打卡</span>
                      <span className="shrink-0 text-xs text-stone-500">{archive.startDate} 至 {archive.endDate}</span>
                    </summary>
                    <ul className="mt-2 space-y-1.5 border-t border-amber-100 pt-2">
                      {[...archive.checkins].sort((a, b) => b.date.localeCompare(a.date)).map((entry, entryIndex) => (
                        <li key={`${archive.id}-${entry.date}-${entryIndex}`} className="flex gap-2 text-xs text-stone-600">
                          <span className="shrink-0 font-medium text-stone-700">{entry.date}</span>
                          <span>{entry.note || "（无描述）"}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                ))}
                {(historyProject.archives ?? []).length === 0 ? (
                  <p className="rounded-md border border-dashed border-stone-200 p-3 text-xs text-stone-500">
                    暂无历史存档
                  </p>
                ) : null}
              </section>
            </div>
          </DialogContent>
        ) : null}
      </Dialog>

      <Dialog open={Boolean(editingProjectId)} onOpenChange={(open) => !open && setEditingProjectId(null)}>
        <DialogContent className="rounded-sm border-stone-200">
          <DialogHeader>
            <DialogTitle className="text-sm">编辑项目</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              value={editingProjectName}
              onChange={(event) => setEditingProjectName(event.target.value)}
              placeholder="项目名称"
            />
            <Textarea
              value={editingProjectDesc}
              onChange={(event) => setEditingProjectDesc(event.target.value)}
              placeholder="项目描述"
              className="min-h-20"
            />
            <Button type="button" className="w-full" onClick={saveEditProject}>
              保存修改
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(editingFootprint)}
        onOpenChange={(open) => !open && setEditingFootprintId(null)}
      >
        <DialogContent className="rounded-sm border-stone-200">
          <DialogHeader>
            <DialogTitle className="text-sm">编辑足迹</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              value={editingFootprintName}
              onChange={(event) => setEditingFootprintName(event.target.value)}
              placeholder="足迹名称"
            />
            <Input
              type="date"
              value={editingFootprintDate}
              onChange={(event) => setEditingFootprintDate(event.target.value)}
            />
            <Button type="button" className="w-full" onClick={saveEditFootprint}>
              保存修改
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(editingTask)} onOpenChange={(open) => {
        if (!open) {
          setEditingTaskId(null);
          setTaskDraft(null);
        }
      }}>
        {editingTask && taskDraft && (
          <DialogContent className="long-task-editor flex max-h-[calc(100dvh-1.5rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl"
            initialFocus={focusNewSubtask ? newSubtaskInput : undefined}>
            <DialogHeader className="long-task-editor-header">
              <DialogTitle className="text-base font-semibold">{editingTask.taskType === "daily" ? "编辑日常任务详情" : "编辑长期任务详情"}</DialogTitle>
              <DialogDescription className="sr-only">编辑任务资料和子任务</DialogDescription>
            </DialogHeader>
            <form className="flex min-h-0 flex-col" onSubmit={(event) => { event.preventDefault(); handleSaveTask(); }}>
              <div className="long-task-editor-body">
                <div className="long-task-editor-fields">
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="task-edit-name">任务名称</Label>
                    <Input id="task-edit-name" value={taskDraft.name} onChange={(event) => updateTaskDraft({ name: event.target.value })} />
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="task-edit-date">截止日期</Label>
                    <Input id="task-edit-date" type="date" value={taskDraft.dueDate} onChange={(event) => updateTaskDraft({ dueDate: event.target.value })} />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p id="task-editor-priority-label" className="text-sm font-medium">任务优先级</p>
                    <ContextBadge source={{ kind: "task", id: taskDraft.id, title: taskDraft.name, priority: taskDraft.priority, dueDate: taskDraft.dueDate, done: taskDraft.done }} />
                  </div>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby="task-editor-priority-label">
                    {PRIORITY_ORDER.map((priority) => (
                      <Button key={priority} type="button" size="sm" variant={taskDraft.priority === priority ? "default" : "outline"}
                        aria-pressed={taskDraft.priority === priority} onClick={() => updateTaskDraft({ priority })}>
                        {priority}
                      </Button>
                    ))}
                  </div>
                </div>

                <section className="long-task-editor-subtasks" aria-labelledby="task-editor-subtasks-heading">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-baseline gap-2">
                      <h3 id="task-editor-subtasks-heading" className="text-sm font-semibold">子任务</h3>
                      {taskDraft.subtasks.length > 0 && <span className="text-xs tabular-nums text-muted-foreground">
                        {taskDraft.subtasks.filter((subtask) => subtask.done).length}/{taskDraft.subtasks.length} 已完成
                      </span>}
                    </div>
                    <TaskDecompositionDialog
                      task={{
                        id: taskDraft.id,
                        name: taskDraft.name,
                        dueDate: taskDraft.dueDate,
                        done: taskDraft.done,
                        notes: taskDraft.notes,
                        precautions: taskDraft.precautionsText.split("\n").map((line) => line.trim()).filter(Boolean),
                        completionLog: taskDraft.completionLog,
                        priority: taskDraft.priority,
                        subtasks: taskDraft.subtasks,
                        taskType: editingTask.taskType,
                        isTodayFocus: editingTask.isTodayFocus,
                      }}
                      onImport={(names) => {
                        const imported = names.filter((name) => name.trim()).map(createSubtask);
                        setTaskDraft((previous) => previous ? { ...previous, subtasks: [...previous.subtasks, ...imported] } : previous);
                      }}
                    />
                  </div>
                  <div className="long-task-subtask-add">
                    <Input ref={newSubtaskInput} aria-label="新子任务名称" placeholder="输入子任务名称" value={taskDraft.newSubtaskName}
                      onChange={(event) => updateTaskDraft({ newSubtaskName: event.target.value })}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                        event.preventDefault();
                        handleAddSubtask();
                      }} />
                    <Button type="button" onClick={handleAddSubtask} disabled={!taskDraft.newSubtaskName.trim()}>
                      <Plus aria-hidden className="size-4" />添加子任务
                    </Button>
                  </div>
                  {taskDraft.subtasks.length > 0 ? (
                    <ul className="long-task-subtask-rows" aria-label="子任务">
                      {taskDraft.subtasks.map((subtask) => (
                        <li key={subtask.id}>
                          <Checkbox checked={subtask.done} aria-label={`完成子任务 ${subtask.name}`}
                            onCheckedChange={(done) => updateDraftSubtask(subtask.id, { done })} />
                          <Input value={subtask.name} aria-label="子任务名称" aria-invalid={!subtask.name.trim() || undefined}
                            className={cn("long-task-subtask-name", subtask.done && "text-muted-foreground line-through focus:decoration-transparent")}
                            onChange={(event) => updateDraftSubtask(subtask.id, { name: event.target.value })} />
                          <Button type="button" size="icon" variant="ghost" className="text-muted-foreground hover:text-destructive"
                            aria-label={`删除子任务 ${subtask.name}`} onClick={() => handleDeleteSubtask(subtask.id)}>
                            <Trash2 className="size-4" aria-hidden />
                          </Button>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="py-2 text-xs text-muted-foreground">暂无子任务</p>}
                  {invalidSubtask && <p role="alert" className="text-xs text-destructive">请填写子任务名称，或删除该空白项。</p>}
                </section>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="task-edit-notes">记录情况</Label>
                    <Textarea id="task-edit-notes" value={taskDraft.notes} onChange={(event) => updateTaskDraft({ notes: event.target.value })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="task-edit-precautions">注意事项（每行一条）</Label>
                    <Textarea id="task-edit-precautions" value={taskDraft.precautionsText}
                      onChange={(event) => updateTaskDraft({ precautionsText: event.target.value })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="task-edit-completion-log">完成记录</Label>
                    <Textarea id="task-edit-completion-log" value={taskDraft.completionLog}
                      onChange={(event) => updateTaskDraft({ completionLog: event.target.value })} />
                  </div>
                </div>
              </div>
              <footer className="long-task-editor-footer">
                <Button type="button" variant="ghost" className="text-destructive hover:text-destructive"
                  onClick={() => requestDeleteTask(editingTask.id)}>删除该任务</Button>
                <div className="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
                  <div className="flex items-center gap-2">
                    <Label htmlFor="task-edit-done" className="text-xs">标记为完成</Label>
                    <Switch id="task-edit-done" checked={taskDraft.done} onCheckedChange={(done) => updateTaskDraft({ done })} />
                  </div>
                  <Button type="submit" disabled={!taskDraft.name.trim() || invalidSubtask}>保存任务</Button>
                </div>
              </footer>
            </form>
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={pendingDeleteTaskId !== null} onOpenChange={(open) => { if (!open) setPendingDeleteTaskId(null); }}>
        <DialogContent className="rounded-sm border-stone-200">
          <DialogHeader>
            <DialogTitle className="text-sm">确认删除任务？</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-stone-600">删除后将无法恢复，请确认是否继续。</p>
          <div className="mt-2 flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="flex-1 rounded-sm border-stone-300"
              onClick={() => setPendingDeleteTaskId(null)}
            >
              取消
            </Button>
            <Button
              type="button"
              className="flex-1 rounded-sm bg-black text-white hover:bg-black/90"
              onClick={() => { if (pendingDeleteTaskId) deleteTask(pendingDeleteTaskId); }}
            >
              确认删除
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {confirmState ? (
        <ConfirmDialog
          open={confirmState.open}
          onOpenChange={(open) => setConfirmState(open ? confirmState : null)}
          title={confirmState.title}
          description={confirmState.description}
          confirmLabel="确认"
          onConfirm={confirmState.onConfirm}
        />
      ) : null}
    </aside>
  );
}
