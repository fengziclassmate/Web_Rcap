"use client";

import { useAccountId } from "@/components/account-scope";

import React, { useEffectEvent, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { addDays, differenceInCalendarDays, format, isMatch, parse, startOfWeek } from "date-fns";
import { zhCN } from "date-fns/locale";
import {
  Check,
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Coffee,
  Droplets,
  Dumbbell,
  FlaskConical,
  Gamepad2,
  GraduationCap,
  House,
  Moon,
  Palette,
  Pencil,
  Plus,
  Pause,
  Repeat,
  ShieldCheck,
  Stamp,
  Trash2,
  Undo2,
  Utensils,
  Users,
  Video,
  BookOpen,
  Car,
  Circle,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import type { EventTag, LongTask, ScheduleEvent, WeekDateRange } from "@/lib/types";
import type { ProjectBoard, ProjectTaskLink } from "@/lib/project-boards";
import { resolveProjectTask } from "@/lib/project-schedule";
import { ProjectTaskPicker } from "@/components/projects/project-task-picker";
import { eventTagOptions, getEventTagInfo as getTagInfo, normalizeEventTag } from "@/lib/event-tags";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DailyExpensePanel } from "@/components/schedule/daily-expense-panel";
import { DailyReflectionPanel } from "@/components/schedule/daily-reflection-panel";
import { ScheduleEventContent } from "@/components/schedule/schedule-event-content";
import { WeekColumnPicker } from "@/components/schedule/week-column-picker";
import { WeekDayChecklist } from "@/components/schedule/week-day-checklist";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { createId } from "@/lib/id";
import type { LogComposerInput, LogPostRecord } from "@/lib/logs";
import { supabase } from "@/lib/supabase";
import {
  getCenteredScrollTop,
  getScheduleEventDurationHour,
  getScheduleEventVisualMetrics,
  layoutOverlappingScheduleEvents,
  moveScheduleEvents,
  type PositionedScheduleEvent,
  type ScheduleEventSegment,
  splitScheduleEventByDay,
  toSourceScheduleEvent,
} from "@/lib/schedule-layout";
import {
  CATEGORY_VISUALS,
  CATEGORY_COLOR_OPTIONS,
  DEFAULT_SCHEDULE_CATEGORY,
  SCHEDULE_CATEGORY_GROUP_LABELS,
  SCHEDULE_CATEGORY_GROUP_ORDER,
  UNCATEGORIZED_SCHEDULE_CATEGORY,
  createCategoryId,
  resolveCategoryVisual,
  categoryCardStyle,
  getCategoryVisualByName,
  getScheduleCategoryColor,
  isBuiltInCategory,
  isCategoryNameTaken,
  loadCategoryDefs,
  normalizeScheduleCategory,
  saveCategoryDefs,
} from "@/lib/categories";
import type {
  ScheduleCategoryDef,
  ScheduleCategoryIcon,
  ScheduleCategoryVisual,
} from "@/lib/categories";
import {
  expandScheduleEvents,
  getLastRecurrenceDate,
  maxRecurrenceCount,
  parseExceptionDateList,
  parseSyntheticEventId,
  WEEKDAY_SHORT_LABEL,
  WEEKDAY_UI_ORDER,
} from "@/lib/recurrence";
import {
  buildSplitTailPlacements,
  defaultScheduleTemplates,
  loadScheduleTemplates,
  saveScheduleTemplates,
  type ScheduleTemplate,
  type SplitScheduleGranularity,
} from "@/lib/schedule-templates";

type Category = {
  hex?: string;
  icon?: ScheduleCategoryIcon;
  id: string;
  name: string;
  color: string;
};

type GridCell = {
  date: string;
  startHour: number;
};

type EventFormState = {
  title: string;
  startHour: number;
  endHour: number;
  notes: string;
  requirements: string;
  isCompleted: boolean;
  category: string;
  tag: EventTag;
};

type ResizeState = {
  date: string;
  endDate?: string;
  multiDay: boolean;
  eventId: string;
  startY: number;
  initialHour: number;
  startHour: number;
  endHour: number;
  crossesMidnight: boolean;
  direction: "start" | "end";
};

type ResizePreview = {
  date?: string;
  endDate?: string;
  eventId: string;
  startHour: number;
  endHour: number;
};

type SelectionRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

type SelectionDrag = {
  pointerId: number;
  startX: number;
  startY: number;
  initialIds: Set<string>;
  moved: boolean;
};

type WeeklyTimeGridProps = {
  createRequested?: boolean;
  onCreateRequestHandled?: () => void;
  openEventRequest?: { id: string; token: number };
  onOpenRequestHandled?: () => void;
  savedCategoryDefs?: ScheduleCategoryDef[];
  onCategoryDefsChange?: (defs: ScheduleCategoryDef[]) => void;
  currentWeekStart: Date;
  weekRange: string;
  events: ScheduleEvent[];
  tasks?: readonly LongTask[];
  projectBoards?: ProjectBoard[];
  onCreateEvent: (event: ScheduleEvent) => void;
  onCreateEvents?: (events: ScheduleEvent[]) => void;
  onCreateDailyTask: (name: string, dueDate: string) => string | null;
  onToggleDailyTask?: (id: string) => void;
  onUpdateEvent: (
    eventId: string,
    patch: Partial<ScheduleEvent>,
    options?: { scope?: "occurrence" | "future" },
  ) => void;
  onDeleteEvent: (eventId: string, options?: { mode?: "single" | "future" | "all" }) => void;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  onToday?: () => void;
  onViewModeChange?: (mode: ViewMode) => void;
  onTimeGranularityChange?: (granularity: TimeGranularity) => void;
  onCreateLogPost?: (input: LogComposerInput) => Promise<boolean>;
  logPosts?: LogPostRecord[];
  onOpenLogs?: () => void;
  onOpenProjectTask?: (link: ProjectTaskLink) => void;
  logSaving?: boolean;
  toolbarContent?: React.ReactNode;
  savedScheduleTemplates?: ScheduleTemplate[];
  onScheduleTemplatesChange?: (templates: ScheduleTemplate[]) => void;
  viewMode?: ViewMode;
  timeGranularity?: TimeGranularity;
  visibleWeekdays?: number[];
  onVisibleWeekdaysChange?: (weekdays: number[]) => void;
  weekDateRange?: WeekDateRange | null;
  weekRangeAnchor?: Date | null;
  onWeekDateRangeChange?: (range: WeekDateRange | null) => void;
};

type ContextMenuState = {
  x: number;
  y: number;
  eventId: string;
  eventIds: string[];
};

type TimelineDayLayout = {
  date: Date;
  dateIso: string;
  events: PositionedScheduleEvent<TimelineEventSegment>[];
  completedCount: number;
};

type TimelineEventSegment = ScheduleEventSegment<ScheduleEvent>;

export type ViewMode = "day" | "week" | "month";
export type TimeGranularity = 5 | 15 | 30 | 60 | "45-15" | "50-10";

type TimeGridSlot = {
  startHour: number;
  durationMinutes: number;
};

type MonthlyExpenseSummary = {
  totalExpense: number;
  dailyBudget: number | null;
};

type ExpenseSummaryRow = {
  amount: number | string;
  expense_date: string;
};

type DailyBudgetSummaryRow = {
  amount: number | string;
  budget_date: string;
};

const hourCellHeight = 72;
const minutesPerHour = 60;
const hoursPerDay = 24;
const minutesPerDay = hoursPerDay * minutesPerHour;
const maxStartMinute = minutesPerDay - 1;
const minimumDurationHour = 1 / minutesPerHour;
const contextMenuWidth = 208;
const contextMenuHeight = 280;
const contextMenuViewportPadding = 12;
const hourOptions = Array.from({ length: 24 }, (_, hour) => hour);
const endHourOptions = Array.from({ length: 25 }, (_, hour) => hour);
const minuteOptions = Array.from({ length: 60 }, (_, minute) => minute);
const quickMinuteOptions = Array.from({ length: 12 }, (_, index) => index * 5);
const emptySelectedEventIds = new Set<string>();
const emptyLogPosts: LogPostRecord[] = [];
const emptyTasks: readonly LongTask[] = [];
const allWeekdays = [1, 2, 3, 4, 5, 6, 0];
const compactMoneyFormatter = new Intl.NumberFormat("zh-CN", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function getTimeGridSlots(granularity: TimeGranularity): TimeGridSlot[] {
  const splitMinutes =
    granularity === "45-15" ? [45, 15] : granularity === "50-10" ? [50, 10] : null;
  const numericGranularity = typeof granularity === "number" ? granularity : null;

  return Array.from({ length: hoursPerDay }, (_, hour) => {
    const durations =
      splitMinutes ??
      Array.from(
        { length: minutesPerHour / (numericGranularity ?? minutesPerHour) },
        () => numericGranularity ?? minutesPerHour,
      );
    let elapsedMinutes = 0;

    return durations.map((durationMinutes) => {
      const slot = {
        startHour: hour + elapsedMinutes / minutesPerHour,
        durationMinutes,
      };
      elapsedMinutes += durationMinutes;
      return slot;
    });
  }).flat();
}

function isWholeHour(value: number) {
  return Math.abs(value - Math.round(value)) < 0.0001;
}

const defaultForm: EventFormState = {
  title: "",
  startHour: 8,
  endHour: 9,
  notes: "",
  requirements: "",
  isCompleted: false,
  category: DEFAULT_SCHEDULE_CATEGORY,
  tag: null,
};

function formatHour(hour: number) {
  const totalMinutes = Math.max(0, Math.min(minutesPerDay, Math.round(hour * minutesPerHour)));
  const hours = Math.floor(totalMinutes / minutesPerHour);
  const minutes = totalMinutes % minutesPerHour;
  return `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}`;
}

function formatEventTimeRange(event: Pick<ScheduleEvent, "startHour" | "endHour"> & Partial<Pick<ScheduleEvent, "date" | "endDate">>) {
  if (event.endDate && event.endDate !== event.date) return `${event.date} ${formatHour(event.startHour)} – ${event.endDate} ${formatHour(event.endHour)}`;
  const endLabel =
    event.endHour < event.startHour ? `次日 ${formatHour(event.endHour)}` : formatHour(event.endHour);
  return `${formatHour(event.startHour)}-${endLabel}`;
}

function formatTimelineSegmentTimeRange(event: TimelineEventSegment) {
  if (event.segmentRole === "starts") return `${formatHour(event.startHour)}-${formatHour(24)}`;
  if (event.segmentRole === "continues") return `${formatHour(0)}-${formatHour(event.endHour)}`;
  return formatEventTimeRange(event);
}

function normalizeStartTimeValue(value: number) {
  return Math.max(0, Math.min(maxStartMinute / minutesPerHour, value));
}

function normalizeEndTimeValue(value: number) {
  return Math.max(0, Math.min(hoursPerDay, value));
}

function resolveFormTimeRange(startValue: number, endValue: number) {
  const startHour = normalizeStartTimeValue(startValue);
  const rawEndHour = normalizeEndTimeValue(endValue);
  const endHour =
    rawEndHour === startHour
      ? Math.min(hoursPerDay, startHour + minimumDurationHour)
      : rawEndHour;
  return { startHour, endHour };
}

function getEndHourFromStartAndDuration(startHour: number, durationHour: number) {
  const boundedDuration = Math.max(
    minimumDurationHour,
    Math.min(hoursPerDay - minimumDurationHour, durationHour),
  );
  const absoluteEndHour = startHour + boundedDuration;
  if (absoluteEndHour < hoursPerDay) return absoluteEndHour;
  if (absoluteEndHour === hoursPerDay) return hoursPerDay;
  return absoluteEndHour - hoursPerDay;
}

function getCategoryColor(categories: Category[], categoryName: string) {
  const normalized = normalizeCategoryName(categoryName);
  return (
    categories.find((category) => category.name === normalized)?.color ??
    getScheduleCategoryColor(normalized)
  );
}

function normalizeCategoryName(categoryName: string) {
  return normalizeScheduleCategory(categoryName);
}

const categoryIconMap: Record<ScheduleCategoryIcon, LucideIcon> = {
  moon: Moon,
  droplets: Droplets,
  coffee: Coffee,
  utensils: Utensils,
  pause: Pause,
  users: Users,
  gamepad: Gamepad2,
  video: Video,
  book: BookOpen,
  graduation: GraduationCap,
  flask: FlaskConical,
  dumbbell: Dumbbell,
  car: Car,
  house: House,
  circle: Circle,
};

function groupCategoriesByScheduleGroup<T extends { name: string }>(items: T[]) {
  return SCHEDULE_CATEGORY_GROUP_ORDER.map((group) => ({
    group,
    categories: items.filter((item) => getCategoryVisualByName(item.name).group === group),
  })).filter((item) => item.categories.length > 0);
}

function CategoryIcon({
  visual,
  className = "",
}: {
  visual: ScheduleCategoryVisual;
  className?: string;
}) {
  const Icon = categoryIconMap[visual.icon];
  return <Icon className={className} aria-hidden />;
}

function ColorSwatch({
  visual,
  selected,
  onClick,
  size = "md",
}: {
  visual: ScheduleCategoryVisual;
  selected: boolean;
  onClick: () => void;
  size?: "sm" | "md";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg border-2 transition ${
        size === "sm" ? "h-6 w-6" : "h-8 w-8"
      } ${selected ? "scale-105 border-stone-950 ring-2 ring-stone-200" : "border-white hover:border-stone-300"}`}
      style={{ backgroundColor: visual.hex }}
      title={visual.name}
    />
  );
}

function CategorySelectLabel({ category }: { category: Category }) {
  const visual = resolveCategoryVisual(category);
  return (
    <span className="flex items-center gap-2">
      <span
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-black/10 bg-white"
        style={{ color: visual.hex }}
      >
        <CategoryIcon visual={visual} className="h-3.5 w-3.5" />
      </span>
      <span>{category.name}</span>
    </span>
  );
}

function EventTagSelect({ value, onChange }: { value: EventTag; onChange: (tag: EventTag) => void }) {
  const selected = getTagInfo(value);
  return <Select value={value ?? "none"} onValueChange={(next) => {
    onChange(normalizeEventTag(next));
  }}>
    <SelectTrigger aria-label="标记" className="w-full min-w-0 justify-between">
      <SelectValue><span className={`min-w-0 truncate ${selected.color}`}>{selected.label}</span></SelectValue>
    </SelectTrigger>
    <SelectContent align="end" alignItemWithTrigger={false} sideOffset={6}>
      <SelectItem value="none">无标记</SelectItem>
      {(["时间安排", "生活与状态"] as const).map((group) => <SelectGroup key={group}>
        <SelectLabel>{group}</SelectLabel>
        {eventTagOptions.filter((info) => info.group === group).map((info) => <SelectItem key={info.value} value={info.value}>
          <span className={`flex items-center gap-2 ${info.color}`}><span aria-hidden className="w-3 text-center">{info.icon || "—"}</span>{info.label}</span>
        </SelectItem>)}
      </SelectGroup>)}
    </SelectContent>
  </Select>;
}

function getTimeSelectParts(value: number, allowEndBoundary = false) {
  const maxMinute = allowEndBoundary ? minutesPerDay : maxStartMinute;
  const totalMinutes = Math.max(0, Math.min(maxMinute, Math.round(value * minutesPerHour)));
  return {
    hours: Math.floor(totalMinutes / minutesPerHour),
    minutes: totalMinutes % minutesPerHour,
  };
}

function getTimeValueFromParts(hours: number, minutes: number, allowEndBoundary = false) {
  if (allowEndBoundary && hours === hoursPerDay) return hoursPerDay;
  return hours + minutes / minutesPerHour;
}

function monthWeekdayHeaders() {
  return ["日", "一", "二", "三", "四", "五", "六"];
}

function normalizeMoneyValue(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function formatCompactMoney(value: number) {
  return `¥${compactMoneyFormatter.format(normalizeMoneyValue(value))}`;
}

function getMonthlyExpenseLabel(summary: MonthlyExpenseSummary) {
  if (summary.dailyBudget === null) {
    return formatCompactMoney(summary.totalExpense);
  }

  return `${formatCompactMoney(summary.totalExpense)} / ${formatCompactMoney(summary.dailyBudget)}`;
}

function buildRequirementLines(value: string) {
  return value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
}

/** 结束日期为最后允许发生的日期，存储层使用排他边界。 */
function toRecurrenceEndExclusive(date: string): string | null {
  return date ? format(addDays(parse(date, "yyyy-MM-dd", new Date()), 1), "yyyy-MM-dd") : null;
}

export function WeeklyTimeGrid({
  createRequested,
  onCreateRequestHandled,
  openEventRequest,
  onOpenRequestHandled,
  savedCategoryDefs,
  onCategoryDefsChange,
  currentWeekStart,
  weekRange,
  events,
  tasks = emptyTasks,
  projectBoards = [],
  onCreateEvent,
  onCreateEvents,
  onCreateDailyTask,
  onToggleDailyTask,
  onUpdateEvent,
  onDeleteEvent,
  onPrevWeek,
  onNextWeek,
  onToday,
  onViewModeChange,
  onTimeGranularityChange,
  onCreateLogPost,
  logPosts,
  onOpenLogs,
  onOpenProjectTask,
  logSaving = false,
  toolbarContent,
  savedScheduleTemplates,
  onScheduleTemplatesChange,
  viewMode = "week",
  timeGranularity = 60,
  visibleWeekdays = allWeekdays,
  onVisibleWeekdaysChange,
  weekDateRange,
  weekRangeAnchor,
  onWeekDateRangeChange,
}: WeeklyTimeGridProps) {
  const userId = useAccountId();
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editingCardEventId, setEditingCardEventId] = useState<string | null>(null);
  const [selectedCell, setSelectedCell] = useState<GridCell | null>(null);
  const [createEndDate, setCreateEndDate] = useState("");
  const [editEndDate, setEditEndDate] = useState("");
  const [editStartDate, setEditStartDate] = useState("");
  const [createForm, setCreateForm] = useState<EventFormState>(defaultForm);
  const [createProjectTask, setCreateProjectTask] = useState<ProjectTaskLink>();
  const [createDetailsOpen, setCreateDetailsOpen] = useState(false);
  const [editForm, setEditForm] = useState<EventFormState>(defaultForm);
  const [editDetailsOpen, setEditDetailsOpen] = useState(false);
  const [editScope, setEditScope] = useState<"occurrence" | "future">("occurrence");
  const [editRecurrenceEndDraft, setEditRecurrenceEndDraft] = useState<string | null>(null);
  const [editRecurrenceCount, setEditRecurrenceCount] = useState<string | null>(null);
  const draggingEventIdRef = useRef<string | null>(null);
  const draggingSegmentDateRef = useRef<string | null>(null);
  const dragGrabRef = useRef<{ segmentId: string; offsetHour: number } | null>(null);
  const draggingOffsetHourRef = useRef(0);
  const draggingEventsRef = useRef<ScheduleEvent[]>([]);
  const [dragPreview, setDragPreview] = useState<ScheduleEvent[]>([]);
  const [resizeState, setResizeState] = useState<ResizeState | null>(null);
  const [resizePreview, setResizePreview] = useState<ResizePreview | null>(null);
  const resizePreviewRef = useRef<ResizePreview | null>(null);
  const timelineBodyRef = useRef<HTMLDivElement | null>(null);
  const timelineHeaderScrollRef = useRef<HTMLDivElement | null>(null);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);
  const selectionDragRef = useRef<SelectionDrag | null>(null);
  const suppressSlotClickRef = useRef(false);
  const [selectionRect, setSelectionRect] = useState<SelectionRect | null>(null);
  const [eventSelection, setEventSelection] = useState<{
    rangeKey: string | null;
    ids: Set<string>;
  }>(() => ({ rangeKey: null, ids: new Set() }));
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[]>([]);
  const [showCategoryManager, setShowCategoryManager] = useState(false);
  const [templateDialogOpen, setTemplateDialogOpen] = useState(false);
  const [returnToCreateAfterTemplate, setReturnToCreateAfterTemplate] = useState(false);
  const [localScheduleTemplates, setLocalScheduleTemplates] = useState<ScheduleTemplate[]>(() =>
    loadScheduleTemplates(userId),
  );
  const scheduleTemplates = savedScheduleTemplates ?? localScheduleTemplates;
  function setScheduleTemplates(update: ScheduleTemplate[] | ((previous: ScheduleTemplate[]) => ScheduleTemplate[])) {
    const next = typeof update === "function" ? update(scheduleTemplates) : update;
    if (onScheduleTemplatesChange) onScheduleTemplatesChange(next);
    else setLocalScheduleTemplates(next);
  }
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [templateForm, setTemplateForm] = useState({
    title: "",
    category: DEFAULT_SCHEDULE_CATEGORY,
    tag: null as EventTag,
    notes: "",
    requirements: "",
  });
  const [templateWeekdays, setTemplateWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [templateStartHour, setTemplateStartHour] = useState(9);
  const [templateEndHour, setTemplateEndHour] = useState(18);
  const [localCategoryDefs, setLocalCategoryDefs] = useState<ScheduleCategoryDef[]>(() => loadCategoryDefs(userId));
  const categoryDefs = savedCategoryDefs ?? localCategoryDefs;
  function setCategoryDefs(update: (previous: ScheduleCategoryDef[]) => ScheduleCategoryDef[]) {
    const next = update(categoryDefs);
    setLocalCategoryDefs(next);
    onCategoryDefsChange?.(next);
  }
  const categories = useMemo<Category[]>(
    () =>
      categoryDefs
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((item) => ({ ...item })),
    [categoryDefs],
  );
  const groupedCategories = useMemo(() => groupCategoriesByScheduleGroup(categories), [categories]);
  const groupedCategoryDefs = useMemo(
    () =>
      groupCategoriesByScheduleGroup(
        categoryDefs.slice().sort((a, b) => a.sortOrder - b.sortOrder),
      ),
    [categoryDefs],
  );
  const defaultCreateCategory = useMemo(
    () =>
      categories.some((category) => category.name === DEFAULT_SCHEDULE_CATEGORY)
        ? DEFAULT_SCHEDULE_CATEGORY
        : categories[0]?.name ?? defaultForm.category,
    [categories],
  );
  const [newCategory, setNewCategory] = useState<{ name: string; color: string }>({
    name: "",
    color: CATEGORY_VISUALS[0].twClass,
  });
  const [dateExpenseSummaries, setDateExpenseSummaries] = useState<
    Record<string, MonthlyExpenseSummary>
  >({});
  const [selectedExpenseDateIso, setSelectedExpenseDateIso] = useState(() =>
    format(new Date(), "yyyy-MM-dd"),
  );
  const [expenseSummaryRefreshKey, setExpenseSummaryRefreshKey] = useState(0);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState("");
  const [editingCategoryColor, setEditingCategoryColor] = useState(CATEGORY_VISUALS[0].twClass);
  const [editingCategoryHex, setEditingCategoryHex] = useState("#6366f1");
  const [editingCategoryIcon, setEditingCategoryIcon] = useState<ScheduleCategoryIcon>("moon");
  const [confirmDeleteCategoryId, setConfirmDeleteCategoryId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [taggingEventIds, setTaggingEventIds] = useState<string[]>([]);
  const [createRecurrence, setCreateRecurrence] = useState<{
    enabled: boolean;
    kind: "daily" | "weekly";
    weekdays: number[];
    exceptionText: string;
    endDate: string;
    endCount: string | null;
  }>({
    enabled: false,
    kind: "daily",
    weekdays: [],
    exceptionText: "",
    endDate: "",
    endCount: null,
  });
  const [editRecurrenceOpen, setEditRecurrenceOpen] = useState(false);

  const quickEventTemplates = useMemo(() => {
    const restTemplate = defaultScheduleTemplates[0];
    return scheduleTemplates.some((item) => item.id === restTemplate.id) ? scheduleTemplates : [restTemplate, ...scheduleTemplates];
  }, [scheduleTemplates]);
  const draggingTemplateRef = useRef<string | null>(null);

  const timeGridSlots = useMemo(() => getTimeGridSlots(timeGranularity), [timeGranularity]);

  useEffect(() => {
    saveCategoryDefs(categoryDefs, userId);
  }, [categoryDefs, userId]);

  useEffect(() => {
    if (savedScheduleTemplates !== undefined) return;
    saveScheduleTemplates(scheduleTemplates, userId);
  }, [scheduleTemplates, userId, savedScheduleTemplates]);

  const [todayIso, setTodayIso] = useState("");
  const relativeRange = viewMode === "week" ? weekDateRange : null;
  const relativeAnchor = relativeRange
    ? (weekRangeAnchor ? format(weekRangeAnchor, "yyyy-MM-dd") : todayIso)
    : "";
  const displayDates = useMemo(() => {
    if (viewMode === "day") return [currentWeekStart];
    if (viewMode === "week") {
      const monday = relativeAnchor ? startOfWeek(parse(relativeAnchor, "yyyy-MM-dd", currentWeekStart), { weekStartsOn: 1 }) : currentWeekStart;
      return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
    }
    return Array.from({ length: 35 }, (_, index) => addDays(currentWeekStart, index));
  }, [currentWeekStart, relativeAnchor, viewMode]);
  const timelineDates = useMemo(() => {
    if (viewMode !== "week") return displayDates;
    if (relativeRange && relativeAnchor) {
      const { beforeDays, afterDays } = relativeRange;
      const anchor = parse(relativeAnchor, "yyyy-MM-dd", currentWeekStart);
      return Array.from({ length: beforeDays + 1 + afterDays }, (_, index) => addDays(anchor, index - beforeDays));
    }
    return displayDates.filter((date) => visibleWeekdays.includes(date.getDay()));
  }, [currentWeekStart, displayDates, relativeAnchor, relativeRange, viewMode, visibleWeekdays]);
  const timelineDateKeys = useMemo(() => new Set(timelineDates.map((date) => format(date, "yyyy-MM-dd"))), [timelineDates]);
  const visibleDateRangeKey = useMemo(
    () => timelineDates.map((date) => format(date, "yyyy-MM-dd")).join("|"),
    [timelineDates],
  );
  if (eventSelection.rangeKey !== visibleDateRangeKey) {
    setEventSelection({ rangeKey: visibleDateRangeKey, ids: new Set() });
  }
  useEffect(() => {
    if ((viewMode !== "month" && viewMode !== "week") || displayDates.length === 0) {
      return;
    }

    let cancelled = false;
    const rangeStart = format(displayDates[0], "yyyy-MM-dd");
    const rangeEnd = format(displayDates[displayDates.length - 1], "yyyy-MM-dd");

    async function loadVisibleExpenseSummaries() {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (cancelled) return;
      if (sessionError || !session?.user) {
        setDateExpenseSummaries({});
        return;
      }

      const [expensesResult, budgetsResult] = await Promise.all([
        supabase
          .from("expenses")
          .select("amount,expense_date")
          .eq("user_id", session.user.id)
          .eq("excluded_from_budget", false)
          .gte("expense_date", rangeStart)
          .lte("expense_date", rangeEnd),
        supabase
          .from("daily_budgets")
          .select("amount,budget_date")
          .eq("user_id", session.user.id)
          .gte("budget_date", rangeStart)
          .lte("budget_date", rangeEnd),
      ]);

      if (cancelled) return;
      if (expensesResult.error || budgetsResult.error) {
        console.error("Failed to load visible expense summaries", {
          expensesError: expensesResult.error,
          budgetsError: budgetsResult.error,
        });
        setDateExpenseSummaries({});
        return;
      }

      const nextSummaries: Record<string, MonthlyExpenseSummary> = {};

      for (const row of (expensesResult.data ?? []) as ExpenseSummaryRow[]) {
        const current = nextSummaries[row.expense_date] ?? {
          totalExpense: 0,
          dailyBudget: null,
        };
        current.totalExpense = normalizeMoneyValue(current.totalExpense + Number(row.amount));
        nextSummaries[row.expense_date] = current;
      }

      for (const row of (budgetsResult.data ?? []) as DailyBudgetSummaryRow[]) {
        const current = nextSummaries[row.budget_date] ?? {
          totalExpense: 0,
          dailyBudget: null,
        };
        current.dailyBudget = normalizeMoneyValue(Number(row.amount));
        nextSummaries[row.budget_date] = current;
      }

      setDateExpenseSummaries(nextSummaries);
    }

    void loadVisibleExpenseSummaries();

    return () => {
      cancelled = true;
    };
  }, [displayDates, expenseSummaryRefreshKey, viewMode]);

  const expandedEvents = useMemo(() => {
    const timelineFirst = timelineDates[0];
    const timelineLast = timelineDates[timelineDates.length - 1];
    const calendarLast = displayDates[displayDates.length - 1];
    const start = timelineFirst < displayDates[0] ? timelineFirst : displayDates[0];
    const end = timelineLast > calendarLast ? timelineLast : calendarLast;
    const first = format(addDays(start, -2), "yyyy-MM-dd");
    const last = format(addDays(end, 1), "yyyy-MM-dd");
    return expandScheduleEvents(events, first, last) as ScheduleEvent[];
  }, [displayDates, events, timelineDates]);

  const displayDateKeys = useMemo(
    () => new Set(displayDates.map((date) => format(date, "yyyy-MM-dd"))),
    [displayDates],
  );

  const displayEventSegments = useMemo(
    () =>
      expandedEvents
        .flatMap((event) => splitScheduleEventByDay(event))
        .filter((segment) => displayDateKeys.has(segment.displayDate) || timelineDateKeys.has(segment.displayDate)),
    [displayDateKeys, expandedEvents, timelineDateKeys],
  );
  const visibleEventIds = useMemo(() => new Set(displayEventSegments.filter((event) => timelineDateKeys.has(event.displayDate)).map((event) => event.id)), [displayEventSegments, timelineDateKeys]);
  const selectedEventIds = useMemo(() => eventSelection.rangeKey === visibleDateRangeKey
    ? new Set([...eventSelection.ids].filter((id) => visibleEventIds.has(id)))
    : emptySelectedEventIds, [eventSelection, visibleDateRangeKey, visibleEventIds]);
  const selectedIncompleteEvents = expandedEvents.filter((event) => selectedEventIds.has(event.id) && !event.isCompleted);
  const selectedCompletedEvents = expandedEvents.filter((event) => selectedEventIds.has(event.id) && event.isCompleted);

  function setSelectedEventIds(action: React.SetStateAction<Set<string>>) {
    setEventSelection((previous) => {
      const current = previous.rangeKey === visibleDateRangeKey
        ? new Set([...previous.ids].filter((id) => visibleEventIds.has(id)))
        : emptySelectedEventIds;
      const next = typeof action === "function" ? action(current) : action;
      return { rangeKey: visibleDateRangeKey, ids: next };
    });
  }

  const splitTemplateGranularity: SplitScheduleGranularity | null =
    timeGranularity === "45-15" || timeGranularity === "50-10" ? timeGranularity : null;
  const templatePlacementPreview = useMemo(() => {
    if (!splitTemplateGranularity || viewMode === "month") {
      return { placements: [], skipped: 0 };
    }

    return buildSplitTailPlacements({
      dates: displayDates.map((date) => ({
        date: format(date, "yyyy-MM-dd"),
        weekday: date.getDay(),
      })),
      weekdays: templateWeekdays,
      startHour: templateStartHour,
      endHour: templateEndHour,
      granularity: splitTemplateGranularity,
      busyIntervals: displayEventSegments.filter((event) => displayDateKeys.has(event.displayDate)).map((event) => ({
        date: event.displayDate,
        startHour: event.startHour,
        endHour: event.endHour,
      })),
    });
  }, [
    displayDates,
    displayDateKeys,
    displayEventSegments,
    splitTemplateGranularity,
    templateEndHour,
    templateStartHour,
    templateWeekdays,
    viewMode,
  ]);

  const timelineDayLayouts = useMemo<TimelineDayLayout[]>(() => {
    if (viewMode === "month") return [];

    const eventsByDate = new Map<string, TimelineEventSegment[]>();
    const resizingSource = resizePreview?.endDate ? expandedEvents.find((event) => event.id === resizePreview.eventId) : undefined;
    const visibleSegments = resizingSource && resizePreview
      ? [...displayEventSegments.filter((event) => event.id !== resizingSource.id), ...splitScheduleEventByDay({ ...resizingSource, ...resizePreview }).filter((event) => timelineDateKeys.has(event.displayDate))]
      : displayEventSegments;
    visibleSegments.forEach((event) => {
      const dayEvents = eventsByDate.get(event.displayDate) ?? [];
      dayEvents.push(event);
      eventsByDate.set(event.displayDate, dayEvents);
    });

    return timelineDates.map((date) => {
      const dateIso = format(date, "yyyy-MM-dd");
      const positionedEvents = layoutOverlappingScheduleEvents(eventsByDate.get(dateIso) ?? []);
      return {
        date,
        dateIso,
        events: positionedEvents,
        completedCount: positionedEvents.filter((event) => event.isCompleted).length,
      };
    });
  }, [timelineDates, timelineDateKeys, displayEventSegments, expandedEvents, resizePreview, viewMode]);

  const dragPreviewSegments = useMemo(() => dragPreview.flatMap((event) => splitScheduleEventByDay(event)), [dragPreview]);
  const dragAnchorPreview = dragPreviewSegments.find((segment) => segment.id === dragPreview[0]?.id && timelineDateKeys.has(segment.displayDate));
  const dragPreviewIds = useMemo(() => new Set(dragPreview.map((event) => event.id)), [dragPreview]);
  const positionedDragPreviews = useMemo(() => {
    if (dragPreviewIds.size === 0) return new Map<string, PositionedScheduleEvent<TimelineEventSegment>[]>();
    return new Map(timelineDayLayouts.map((day) => [day.dateIso,
      layoutOverlappingScheduleEvents([
        ...day.events.filter((event) => !dragPreviewIds.has(event.id)),
        ...dragPreviewSegments.filter((segment) => segment.displayDate === day.dateIso),
      ]).filter((event) => dragPreviewIds.has(event.id)),
    ]));
  }, [timelineDayLayouts, dragPreviewSegments, dragPreviewIds]);

  const showWeekChecklist = viewMode === "week" && Boolean(onToggleDailyTask);
  const checklistTasksByDate = useMemo(() => {
    const byDate = new Map<string, LongTask[]>();
    if (!showWeekChecklist) return byDate;
    for (const task of tasks) {
      if (task.taskType !== "daily" || task.abandonedAt || !timelineDateKeys.has(task.dueDate)) continue;
      const dayTasks = byDate.get(task.dueDate);
      if (dayTasks) dayTasks.push(task);
      else byDate.set(task.dueDate, [task]);
    }
    return byDate;
  }, [showWeekChecklist, tasks, timelineDateKeys]);

  const timelineDayWidths = useMemo(() => timelineDayLayouts.map((day) => {
    const lanes = day.events.reduce((count, event) => Math.max(count, event.laneCount), 1);
    return Math.max(showWeekChecklist ? 156 : 88, lanes > 1 ? lanes * 112 : 0);
  }), [showWeekChecklist, timelineDayLayouts]);
  const timelineMinWidth = (viewMode === "day" ? 72 : 56) + timelineDayWidths.reduce((sum, width) => sum + width, 0);
  const timelineGridTemplateColumns = `${viewMode === "day" ? 72 : 56}px ${timelineDayWidths.map((width) => `minmax(${width}px, 1fr)`).join(" ")}`;

  const selectedEvent = useMemo(
    () => expandedEvents.find((event) => event.id === editingEventId) ?? null,
    [editingEventId, expandedEvents],
  );
  const selectedOccurrence = selectedEvent ? parseSyntheticEventId(selectedEvent.id) : null;
  const selectedSeries = selectedOccurrence && events.find((event) => event.id === selectedOccurrence.masterId);
  const editRecurrenceShift = editScope === "future" && selectedOccurrence && isMatch(editStartDate, "yyyy-MM-dd")
    ? differenceInCalendarDays(
      parse(editStartDate, "yyyy-MM-dd", new Date()),
      parse(selectedOccurrence.occurrenceDate, "yyyy-MM-dd", new Date()),
    )
    : 0;
  const seriesEndExclusive = selectedSeries?.recurrenceEndExclusive;
  let seriesEndDate = "";
  if (seriesEndExclusive && isMatch(seriesEndExclusive, "yyyy-MM-dd")) {
    seriesEndDate = format(
      addDays(parse(seriesEndExclusive, "yyyy-MM-dd", new Date()), editRecurrenceShift - 1),
      "yyyy-MM-dd",
    );
  }
  const createLastOccurrenceDate = createDialogOpen && selectedCell && createRecurrence.enabled && createRecurrence.endCount !== null
    ? getLastRecurrenceDate(selectedCell.date, createRecurrence, parseExceptionDateList(createRecurrence.exceptionText), Number(createRecurrence.endCount))
    : null;
  const editLastOccurrenceBeforeShift = editScope === "future" && selectedOccurrence && selectedSeries?.recurrence && editRecurrenceCount !== null
    ? getLastRecurrenceDate(selectedOccurrence.occurrenceDate, selectedSeries.recurrence, selectedSeries.exceptionDates ?? [], Number(editRecurrenceCount))
    : null;
  // Moving a series shifts its weekdays and exception dates by the same offset.
  const editLastOccurrenceDate = editLastOccurrenceBeforeShift
    ? format(addDays(parse(editLastOccurrenceBeforeShift, "yyyy-MM-dd", new Date()), editRecurrenceShift), "yyyy-MM-dd")
    : null;
  const defaultCreateDate = timelineDateKeys.has(todayIso) ? todayIso : format(timelineDates[0], "yyyy-MM-dd");
  const rangeLabel = relativeAnchor
    ? timelineDates.filter((_, index) => index === 0 || index === timelineDates.length - 1).map((date) => format(date, "yyyy/MM/dd")).join(" - ")
    : weekRange;
  useEffect(() => {
    let midnightTimer: ReturnType<typeof setTimeout>;
    const refreshToday = () => {
      const now = new Date();
      setTodayIso(format(now, "yyyy-MM-dd"));
      const nextMidnight = new Date(now);
      nextMidnight.setHours(24, 0, 1, 0);
      midnightTimer = setTimeout(refreshToday, nextMidnight.getTime() - now.getTime());
    };
    refreshToday();
    return () => clearTimeout(midnightTimer);
  }, []);
  const reflectionDays = useMemo(
    () => {
      const reflectionDates = viewMode === "month"
        ? (todayIso ? [parse(todayIso, "yyyy-MM-dd", new Date())] : [])
        : displayDates;
      return reflectionDates.map((date) => {
        const dateIso = format(date, "yyyy-MM-dd");
        return {
          date: dateIso,
          weekday: format(date, "EEE", { locale: zhCN }),
          shortDate: format(date, "M/d"),
          isToday: dateIso === todayIso,
        };
      });
    },
    [displayDates, todayIso, viewMode],
  );
  const weekExpenseDateOptions = useMemo(
    () =>
      viewMode === "week"
        ? displayDates.map((date) => ({ date, dateIso: format(date, "yyyy-MM-dd") }))
        : [],
    [displayDates, viewMode],
  );
  const selectedWeekExpenseDateIso = useMemo(() => {
    if (viewMode !== "week" || weekExpenseDateOptions.length === 0) return null;
    const visibleDateKeys = new Set(weekExpenseDateOptions.map((item) => item.dateIso));
    if (visibleDateKeys.has(selectedExpenseDateIso)) return selectedExpenseDateIso;
    if (visibleDateKeys.has(todayIso)) return todayIso;
    return weekExpenseDateOptions[0]?.dateIso ?? null;
  }, [selectedExpenseDateIso, todayIso, viewMode, weekExpenseDateOptions]);
  const activeDayIso = viewMode === "day" ? format(currentWeekStart, "yyyy-MM-dd") : null;
  const activeExpenseDateIso = activeDayIso ?? selectedWeekExpenseDateIso;
  const activeExpenseTitle = viewMode === "week" ? "本周花销" : "日期花销";

  const gridTemplateRows = timeGridSlots
    .map((slot) => `${(slot.durationMinutes / minutesPerHour) * hourCellHeight}px`)
    .join(" ");

  function handleViewModeChange(mode: ViewMode) {
    setSelectedEventIds(new Set());
    setSelectionRect(null);
    onViewModeChange?.(mode);
  }

  function handleGranularityChange(value: string | null) {
    if (!value) return;
    const granularity = value === "45-15" || value === "50-10" ? value : Number(value);
    onTimeGranularityChange?.(granularity as TimeGranularity);
  }

  function handleExpenseChanged() {
    setExpenseSummaryRefreshKey((value) => value + 1);
  }

  function getEventStyle(event: PositionedScheduleEvent) {
    const { top, height } = getScheduleEventVisualMetrics(event, hourCellHeight);
    if (event.laneCount === 1) {
      return {
        top: `${top}px`,
        height: `${height}px`,
        left: "4px",
        width: "calc(100% - 8px)",
      };
    }

    const laneWidthPercent = 100 / event.laneCount;
    const leadingInset = event.lane === 0 ? 4 : 2;
    const trailingInset = event.lane === event.laneCount - 1 ? 4 : 2;

    return {
      top: `${top}px`,
      height: `${height}px`,
      left: `calc(${event.lane * laneWidthPercent}% + ${leadingInset}px)`,
      width: `calc(${laneWidthPercent}% - ${leadingInset + trailingInset}px)`,
      zIndex: event.lane + 1,
    };
  }

  function getDefaultCreateTimeRange(cell: GridCell) {
    const cellStartHour = normalizeStartTimeValue(cell.startHour);
    const selectedSlot = timeGridSlots.find(
      (slot) => Math.abs(slot.startHour - cellStartHour) < 0.0001,
    );
    const defaultDurationHour = (selectedSlot?.durationMinutes ?? 60) / minutesPerHour;
    const cellEndHour = Math.min(hoursPerDay, cellStartHour + defaultDurationHour);
    let startHour = cellStartHour;
    let nextBusyStartHour: number | null = null;
    const dayEvents = displayEventSegments
      .filter((event) => event.displayDate === cell.date)
      .sort((a, b) => {
        if (a.startHour !== b.startHour) return a.startHour - b.startHour;
        return a.endHour - b.endHour;
      });

    for (const event of dayEvents) {
      if (event.endHour <= startHour) continue;
      if (event.startHour > startHour) {
        nextBusyStartHour = event.startHour;
        break;
      }
      startHour = Math.max(startHour, event.endHour);
    }

    startHour = normalizeStartTimeValue(startHour);
    const endBoundary =
      nextBusyStartHour === null ? cellEndHour : Math.min(cellEndHour, nextBusyStartHour);
    const endHour =
      startHour < endBoundary
        ? endBoundary
        : Math.min(hoursPerDay, startHour + defaultDurationHour);

    return resolveFormTimeRange(startHour, endHour);
  }

  function resetCreateDialog(cell: GridCell, allowOverlap = false) {
    setCreateEndDate("");
    setCreateProjectTask(undefined);
    const { startHour, endHour } = allowOverlap
      ? resolveFormTimeRange(cell.startHour, Math.min(24, cell.startHour + (timeGridSlots.find((slot) => Math.abs(slot.startHour - cell.startHour) < 0.0001)?.durationMinutes ?? 60) / 60))
      : getDefaultCreateTimeRange(cell);
    setSelectedCell({ ...cell, startHour });
    const day = parse(cell.date, "yyyy-MM-dd", new Date());
    setCreateForm({
      ...defaultForm,
      startHour,
      endHour,
      category: defaultCreateCategory,
    });
    setCreateRecurrence({
      enabled: false,
      kind: "daily",
      weekdays: [day.getDay()],
      exceptionText: "",
      endDate: "",
      endCount: null,
    });
    setCreateDetailsOpen(false);
    setCreateDialogOpen(true);
  }

  const openRequestedCreate = useEffectEvent(() => {
    resetCreateDialog({ date: defaultCreateDate, startHour: 9 });
    onCreateRequestHandled?.();
  });
  useEffect(() => { if (createRequested) openRequestedCreate(); }, [createRequested]);

  function handleApplyQuickEvent(template: ScheduleTemplate) {
    const category = categories.some((item) => item.name === template.category)
      ? template.category
      : defaultCreateCategory;
    setCreateForm((previous) => ({
      ...previous,
      title: template.title,
      category,
      tag: template.tag,
      notes: template.notes,
      requirements: template.requirements.join("\n"),
    }));
  }

  function loadTemplateIntoEditor(template: ScheduleTemplate) {
    const category = categories.some((item) => item.name === template.category)
      ? template.category
      : defaultCreateCategory;
    setEditingTemplateId(template.id);
    setTemplateForm({
      title: template.title,
      category,
      tag: template.tag,
      notes: template.notes,
      requirements: template.requirements.join("\n"),
    });
  }

  function handleOpenTemplateDialog(returnToCreate = false, createNew = false) {
    const selected = createNew
      ? null
      : scheduleTemplates.find((template) => template.id === editingTemplateId) ?? scheduleTemplates[0];
    if (selected) loadTemplateIntoEditor(selected);
    else handleNewTemplate();
    setReturnToCreateAfterTemplate(returnToCreate);
    if (returnToCreate) setCreateDialogOpen(false);
    setTemplateDialogOpen(true);
  }

  function handleTemplateDialogOpenChange(open: boolean) {
    setTemplateDialogOpen(open);
    if (!open && returnToCreateAfterTemplate && selectedCell) {
      setReturnToCreateAfterTemplate(false);
      setCreateDialogOpen(true);
    }
  }

  function handleNewTemplate() {
    setEditingTemplateId(null);
    setTemplateForm({
      title: "",
      category: defaultCreateCategory,
      tag: null,
      notes: "",
      requirements: "",
    });
  }

  function upsertTemplateFromForm() {
    const title = templateForm.title.trim();
    if (!title) {
      toast.error("请输入模板标题");
      return null;
    }

    const existing = scheduleTemplates.find((template) => template.id === editingTemplateId);
    const template: ScheduleTemplate = {
      id: existing?.id ?? createId("schedule-template"),
      title,
      category: templateForm.category,
      tag: templateForm.tag,
      notes: templateForm.notes.trim(),
      requirements: buildRequirementLines(templateForm.requirements),
    };

    setScheduleTemplates((previous) =>
      previous.some((item) => item.id === template.id)
        ? previous.map((item) => (item.id === template.id ? template : item))
        : [...previous, template],
    );
    setEditingTemplateId(template.id);
    return template;
  }

  function handleDeleteTemplate(templateId: string) {
    if (scheduleTemplates.length <= 1) {
      toast.info("至少保留一个行程模板");
      return;
    }

    const nextTemplates = scheduleTemplates.filter((template) => template.id !== templateId);
    setScheduleTemplates(nextTemplates);
    loadTemplateIntoEditor(nextTemplates[0]);
  }

  function handleApplyTemplateToView() {
    if (!splitTemplateGranularity) {
      toast.error("请先选择 45+15 或 50+10 网格粒度");
      return;
    }
    if (templateWeekdays.length === 0) {
      toast.error("请至少选择一天");
      return;
    }
    if (templateStartHour >= templateEndHour) {
      toast.error("结束时间需要晚于开始时间");
      return;
    }

    const template = upsertTemplateFromForm();
    if (!template) return;
    if (templatePlacementPreview.placements.length === 0) {
      toast.info(
        templatePlacementPreview.skipped > 0
          ? "所选休息格都已有行程，未重复写入"
          : "当前范围内没有可写入的休息格",
      );
      return;
    }

    const nextEvents = templatePlacementPreview.placements.map<ScheduleEvent>((placement) => ({
      id: createId("event"),
      date: placement.date,
      startHour: placement.startHour,
      endHour: placement.endHour,
      title: template.title,
      notes: template.notes,
      requirements: template.requirements,
      isCompleted: false,
      category: normalizeCategoryName(template.category),
      tag: template.tag,
    }));

    if (onCreateEvents) {
      onCreateEvents(nextEvents);
    } else {
      nextEvents.forEach(onCreateEvent);
    }

    const skippedText = templatePlacementPreview.skipped
      ? `，跳过 ${templatePlacementPreview.skipped} 个已占用格`
      : "";
    toast.success(`已铺入 ${nextEvents.length} 个「${template.title}」行程${skippedText}`);
    setReturnToCreateAfterTemplate(false);
    setTemplateDialogOpen(false);
  }

  function handleOpenEdit(event: ScheduleEvent) {
    setEditStartDate(event.date);
    setEditEndDate(event.endDate ?? format(addDays(parse(event.date, "yyyy-MM-dd", new Date()), event.endHour < event.startHour ? 1 : 0), "yyyy-MM-dd"));
    setEditingEventId(event.id);
    setEditDetailsOpen(false);
    setEditRecurrenceOpen(false);
    setEditScope("occurrence");
    setEditRecurrenceEndDraft(null);
    setEditRecurrenceCount(null);
    setEditForm({
      title: event.title,
      startHour: event.startHour,
      endHour: event.endHour,
      notes: event.notes,
      requirements: event.requirements.join("\n"),
      isCompleted: event.isCompleted,
      category: normalizeCategoryName(event.category),
      tag: event.tag,
    });
  }

  const openRequestedEvent = useEffectEvent(() => {
    const event = expandedEvents.find((item) => item.id === openEventRequest?.id);
    if (event) handleOpenEdit(event);
    onOpenRequestHandled?.();
  });
  useEffect(() => { if (openEventRequest) openRequestedEvent(); }, [openEventRequest]);

  function selectCreateProjectTask(link?: ProjectTaskLink) {
    const previous = createProjectTask ? resolveProjectTask(projectBoards, createProjectTask) : undefined;
    const target = link ? resolveProjectTask(projectBoards, link) : undefined;
    setCreateProjectTask(link);
    if (!target) return;
    setCreateForm((form) => ({ ...form,
      title: !form.title.trim() || form.title === previous?.item.title ? target.item.title : form.title,
      notes: !form.notes.trim() || form.notes === previous?.item.notes ? target.item.notes : form.notes,
      category: normalizeCategoryName(target.board.kind === "learning" ? "学习" : target.board.kind === "research" ? "科研" : "其他"),
    }));
    setCreateRecurrence((previous) => ({ ...previous, enabled: false }));
  }

  function handleCreateEvent(alsoCreateDailyTask = false) {
    if (!selectedCell || !createForm.title.trim()) return;
    if (createProjectTask) {
      const target = resolveProjectTask(projectBoards, createProjectTask);
      if (!target || target.board.archived) { toast.error("关联任务已删除或归档，请重新选择。"); return; }
      if (createRecurrence.enabled) { toast.error("关联任务请按独立时段安排。"); return; }
    }
    if (createEndDate && (createEndDate < selectedCell.date || (createEndDate === selectedCell.date && createForm.endHour <= createForm.startHour))) {
      toast.error("结束时间必须晚于开始时间"); return;
    }
    if (createEndDate > selectedCell.date && createRecurrence.enabled) {
      toast.error("连续多日行程请先关闭循环行程"); return;
    }

    const { startHour, endHour } = resolveFormTimeRange(createForm.startHour, createForm.endHour);

    if (createRecurrence.enabled && createRecurrence.kind === "weekly" && createRecurrence.weekdays.length === 0) {
      toast.error("每周重复至少要选择一个星期。");
      return;
    }
    const recurrenceEnd = createRecurrence.endCount === null ? createRecurrence.endDate : createLastOccurrenceDate;
    if (createRecurrence.enabled && createRecurrence.endCount !== null && !recurrenceEnd) {
      toast.error(`请输入 1–${maxRecurrenceCount} 的整数作为重复次数`);
      return;
    }
    if (createRecurrence.enabled && recurrenceEnd && (!isMatch(recurrenceEnd, "yyyy-MM-dd") || recurrenceEnd < selectedCell.date)) {
      toast.error("循环结束日期不能早于行程开始日期");
      return;
    }

    const linkedDailyTaskId = alsoCreateDailyTask && !createProjectTask
      ? onCreateDailyTask(createForm.title.trim(), selectedCell.date)
      : null;

    const baseEvent: ScheduleEvent = {
      id: createId("event"),
      date: selectedCell.date,
      ...(createEndDate > selectedCell.date ? { endDate: createEndDate } : {}),
      startHour,
      endHour: createEndDate > selectedCell.date ? createForm.endHour : endHour,
      title: createForm.title.trim(),
      notes: createForm.notes.trim(),
      requirements: buildRequirementLines(createForm.requirements),
      isCompleted: createForm.isCompleted,
      category: createForm.category,
      tag: createForm.tag,
      ...(linkedDailyTaskId ? { linkedDailyTaskId } : {}),
      ...(createProjectTask ? { linkedProjectTask: createProjectTask } : {}),
    };

    if (createRecurrence.enabled) {
      const weekdays =
        createRecurrence.kind === "weekly"
          ? [...createRecurrence.weekdays].sort((a, b) => a - b)
          : undefined;

      onCreateEvent({
        ...baseEvent,
        recurrence:
          createRecurrence.kind === "daily"
            ? { kind: "daily" }
            : { kind: "weekly", weekdays: weekdays ?? [] },
        exceptionDates: parseExceptionDateList(createRecurrence.exceptionText),
        recurrenceOverrides: {},
        recurrenceEndExclusive: toRecurrenceEndExclusive(recurrenceEnd ?? ""),
      });
    } else {
      onCreateEvent(baseEvent);
    }

    if (linkedDailyTaskId) {
      toast.success("已创建行程并加入当日日常任务");
    }

    setCreateDialogOpen(false);
  }

  function buildEditPatch(): Partial<ScheduleEvent> {
    const { startHour, endHour } = resolveFormTimeRange(editForm.startHour, editForm.endHour);
    const recurring = Boolean(parseSyntheticEventId(selectedEvent?.id ?? "") || selectedEvent?.recurrence);
    const daySpan = differenceInCalendarDays(parse(editEndDate, "yyyy-MM-dd", new Date()), parse(editStartDate, "yyyy-MM-dd", new Date()));
    const explicitEnd = editEndDate > editStartDate && (!recurring || daySpan * 24 + editForm.endHour - editForm.startHour >= 24);
    return {
      endDate: explicitEnd ? editEndDate : undefined,
      ...(selectedEvent && (editStartDate !== selectedEvent.date || (recurring && explicitEnd)) ? { date: editStartDate } : {}),
      title: editForm.title.trim(),
      startHour,
      endHour: editEndDate > editStartDate ? editForm.endHour : endHour,
      notes: editForm.notes.trim(),
      requirements: buildRequirementLines(editForm.requirements),
      ...(selectedEvent && editForm.isCompleted !== selectedEvent.isCompleted
        ? { isCompleted: editForm.isCompleted }
        : {}),
      category: editForm.category,
      tag: editForm.tag,
    };
  }

  function handleSaveEdit() {
    if (!selectedEvent || !editForm.title.trim()) return;
    if (!editStartDate || !editEndDate) {
      toast.error("请选择开始日期和结束日期"); return;
    }
    if (editEndDate && (!editStartDate || editEndDate < editStartDate || (editEndDate === editStartDate && editForm.endHour <= editForm.startHour))) {
      toast.error("结束时间必须晚于开始时间"); return;
    }

    const patch = buildEditPatch();

    if (selectedOccurrence && editScope === "future" && editRecurrenceCount !== null) {
      if (!editLastOccurrenceDate) {
        toast.error(`请输入 1–${maxRecurrenceCount} 的整数作为重复次数`);
        return;
      }
      patch.recurrenceEndExclusive = toRecurrenceEndExclusive(editLastOccurrenceDate);
    } else if (selectedOccurrence && editScope === "future" && editRecurrenceEndDraft !== null) {
      if (editRecurrenceEndDraft && (!isMatch(editRecurrenceEndDraft, "yyyy-MM-dd") || editRecurrenceEndDraft < editStartDate)) {
        toast.error("循环结束日期不能早于行程开始日期");
        return;
      }
      patch.recurrenceEndExclusive = toRecurrenceEndExclusive(editRecurrenceEndDraft);
    }
    if (selectedOccurrence) {
      onUpdateEvent(selectedEvent.id, patch, {
        scope: editScope,
      });
    } else {
      onUpdateEvent(selectedEvent.id, patch);
    }

    setEditingEventId(null);
  }

  function handleAddSelectedEventToDailyTask() {
    if (!selectedEvent) return;
    handleAddEventToDailyTask(selectedEvent.id);
  }

  function handleAddEventToDailyTask(eventId: string) {
    const target = expandedEvents.find((event) => event.id === eventId);
    if (!target) return;
    if (target.linkedProjectTask) {
      setEditingEventId(null); closeContextMenu();
      onOpenProjectTask?.(target.linkedProjectTask);
      return;
    }
    if (target.linkedDailyTaskId) {
      toast.info("该行程已加入当日日常任务");
      closeContextMenu();
      return;
    }
    const linkedDailyTaskId = onCreateDailyTask(target.title, target.date);
    if (!linkedDailyTaskId) return;

    const parsed = parseSyntheticEventId(target.id);
    onUpdateEvent(
      target.id,
      { linkedDailyTaskId, isCompleted: target.isCompleted },
      parsed ? { scope: "occurrence" } : undefined,
    );
    toast.success("已加入当日日常任务");
    closeContextMenu();
  }

  function clearEventDrag() {
    draggingEventIdRef.current = null;
    draggingSegmentDateRef.current = null;
    draggingOffsetHourRef.current = 0;
    dragGrabRef.current = null;
    draggingEventsRef.current = [];
    setDragPreview([]);
  }

  function getDragTarget(targetDate: string, clientY: number, column: HTMLElement, precise: boolean) {
    const draggingEventId = draggingEventIdRef.current;
    if (!draggingEventId || !Number.isFinite(clientY)) return null;
    const source = draggingEventsRef.current.find((event) => event.id === draggingEventId);
    if (!source) return null;
    const pointerHour = (clientY - column.getBoundingClientRect().top) / hourCellHeight;
    const stepMinutes = precise ? 1 : 5;
    // Subtract the original grab offset before snapping; the pointer is not the card's start.
    const targetHour = Math.round((pointerHour - draggingOffsetHourRef.current) * minutesPerHour / stepMinutes) * stepMinutes / minutesPerHour;
    return moveScheduleEvents(draggingEventsRef.current, source.id, draggingSegmentDateRef.current ?? source.date, targetDate, targetHour);
  }

  function handleEventDragOver(event: React.DragEvent<HTMLElement>, targetDate: string) {
    if (!draggingEventIdRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    const column = event.currentTarget.closest<HTMLElement>("[data-timeline-date]")!;
    const target = getDragTarget(targetDate, event.clientY, column, event.shiftKey);
    if (target) {
      setDragPreview((previous) => previous.length === target.length && target.every((next, index) => {
        const current = previous[index];
        return current.id === next.id && current.date === next.date && current.endDate === next.endDate && current.startHour === next.startHour && current.endHour === next.endHour;
      }) ? previous : target);
    }
  }

  function handleDropEvent(event: React.DragEvent<HTMLElement>, targetDate: string) {
    event.preventDefault();
    event.stopPropagation();
    const column = event.currentTarget.closest<HTMLElement>("[data-timeline-date]")!;
    const target = getDragTarget(targetDate, event.clientY, column, event.shiftKey);
    clearEventDrag();
    if (!target) return;
    const changed = target.filter((next) => {
      const source = expandedEvents.find((event) => event.id === next.id);
      return source && (source.date !== next.date || source.endDate !== next.endDate || source.startHour !== next.startHour || source.endHour !== next.endHour);
    });
    changed.forEach((next) => {
      const patch = { date: next.date, ...(next.endDate ? { endDate: next.endDate } : {}), startHour: next.startHour, endHour: next.endHour };
      const occurrence = parseSyntheticEventId(next.id);
      const source = expandedEvents.find((event) => event.id === next.id)!;
      if (source.endDate && source.endDate > source.date && !occurrence) onUpdateEvent(next.id, patch);
      else onUpdateEvent(next.id, patch, occurrence ? { scope: "occurrence" } : undefined);
    });
    if (changed.length > 1) toast.success(`已移动 ${changed.length} 个日程`);
  }

  function handleContextMenu(event: React.MouseEvent, eventId: string) {
    event.preventDefault();
    const eventIds = selectedEventIds.has(eventId) ? [...selectedEventIds] : [eventId];
    if (!selectedEventIds.has(eventId)) setSelectedEventIds(new Set());
    const viewportWidth = window.visualViewport?.width ?? window.innerWidth;
    const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
    const maxX = viewportWidth - contextMenuWidth - contextMenuViewportPadding;
    const maxY = viewportHeight - contextMenuHeight - contextMenuViewportPadding;
    setContextMenu({
      x: Math.max(contextMenuViewportPadding, Math.min(event.clientX, maxX)),
      y: Math.max(contextMenuViewportPadding, Math.min(event.clientY, maxY)),
      eventId,
      eventIds,
    });
  }

  function closeContextMenu() {
    setContextMenu(null);
  }

  function handleReschedule(eventId: string) {
    const target = expandedEvents.find((event) => event.id === eventId);
    if (target) handleOpenEdit(target);
    closeContextMenu();
  }

  function handleExtendTime(eventId: string) {
    const target = expandedEvents.find((event) => event.id === eventId);
    if (target) {
      const duration = getScheduleEventDurationHour(target);
      onUpdateEvent(eventId, {
        ...(target.endDate ? { endDate: format(addDays(parse(target.endDate, "yyyy-MM-dd", new Date()), Math.floor((target.endHour + 1) / 24)), "yyyy-MM-dd") } : {}),
        endHour: target.endDate ? (target.endHour + 1) % 24 : getEndHourFromStartAndDuration(target.startHour, duration + 1),
      });
    }
    closeContextMenu();
  }

  function handleToggleComplete(eventId: string) {
    const target = expandedEvents.find((event) => event.id === eventId);
    if (target) {
      onUpdateEvent(eventId, { isCompleted: !target.isCompleted });
    }
    closeContextMenu();
  }

  function handleDeleteFromContext(eventId: string) {
    if (parseSyntheticEventId(eventId)) {
      onDeleteEvent(eventId, { mode: "single" });
    } else {
      onDeleteEvent(eventId, { mode: "all" });
    }
    closeContextMenu();
  }

  function handleAddCategory() {
    const name = normalizeCategoryName(newCategory.name.trim());
    if (!name) {
      toast.error("请输入分类名称");
      return;
    }
    if (isCategoryNameTaken(categoryDefs, name)) {
      toast.error("分类名称已存在");
      return;
    }
    const maxOrder = Math.max(...categoryDefs.map((item) => item.sortOrder), -1);
    setCategoryDefs((prev) => [
      ...prev,
      {
        id: createCategoryId(),
        name,
        color: newCategory.color,
        sortOrder: maxOrder + 1,
      },
    ]);
    setNewCategory({ name: "", color: CATEGORY_VISUALS[0].twClass });
    toast.success(`已添加分类「${name}」`);
  }

  function handleDeleteCategory(categoryId: string) {
    const target = categoryDefs.find((category) => category.id === categoryId);
    if (!target || isBuiltInCategory(target)) return;
    setCategoryDefs((prev) => prev.filter((category) => category.id !== categoryId));
    events
      .filter((event) => normalizeCategoryName(event.category) === target.name)
      .forEach((event) => onUpdateEvent(event.id, { category: UNCATEGORIZED_SCHEDULE_CATEGORY }));
    setConfirmDeleteCategoryId(null);
    toast.success(`已删除分类「${target.name}」`);
  }

  function handleStartEditCategory(category: ScheduleCategoryDef) {
    const visual = resolveCategoryVisual(category);
    setEditingCategoryHex(visual.hex);
    setEditingCategoryIcon(visual.icon);
    setEditingCategoryId(category.id);
    setEditingCategoryName(category.name);
    setEditingCategoryColor(category.color);
  }

  function handleSaveEditCategory(categoryId: string) {
    if (!/^#[0-9a-f]{6}$/i.test(editingCategoryHex)) {
      toast.error("请输入有效的 HEX 颜色，例如 #6366f1");
      return;
    }
    const name = normalizeCategoryName(editingCategoryName.trim());
    if (!name) {
      toast.error("分类名称不能为空");
      return;
    }
    if (isCategoryNameTaken(categoryDefs, name, categoryId)) {
      toast.error("分类名称已存在");
      return;
    }
    const previous = categoryDefs.find((category) => category.id === categoryId);
    setCategoryDefs((prev) =>
      prev.map((category) =>
        category.id === categoryId ? { ...category, name, color: editingCategoryColor, hex: editingCategoryHex, icon: editingCategoryIcon } : category,
      ),
    );
    if (previous && previous.name !== name) {
      events
        .filter((event) => normalizeCategoryName(event.category) === previous.name)
        .forEach((event) => onUpdateEvent(event.id, { category: name }));
    }
    setEditingCategoryId(null);
    toast.success("分类已更新");
  }

  function getCategoryUsageCount(categoryName: string) {
    return events.filter((event) => normalizeCategoryName(event.category) === categoryName).length;
  }

  function startEventResize(
    mouseEvent: React.MouseEvent<HTMLButtonElement>,
    event: ScheduleEvent,
    direction: ResizeState["direction"],
  ) {
    mouseEvent.preventDefault();
    mouseEvent.stopPropagation();
    const initialHour = direction === "start" ? event.startHour : event.endHour;
    const preview = {
      eventId: event.id,
      ...(event.endDate ? { endDate: event.endDate } : {}),
      startHour: event.startHour,
      endHour: event.endHour,
    };
    resizePreviewRef.current = preview;
    setResizePreview(preview);
    setResizeState({
      date: event.date,
      endDate: event.endDate,
      multiDay: Boolean(event.endDate && event.endDate > event.date),
      eventId: event.id,
      startY: mouseEvent.clientY,
      initialHour,
      startHour: event.startHour,
      endHour: event.endHour,
      crossesMidnight: event.endHour < event.startHour,
      direction,
    });
  }

  function handleSelectionPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || resizeState || draggingEventIdRef.current) return;
    const target = event.target as Element;
    if (target.closest("[data-schedule-card], [data-resize-handle]")) return;

    const bounds = event.currentTarget.getBoundingClientRect();
    selectionDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX - bounds.left,
      startY: event.clientY - bounds.top,
      initialIds: event.ctrlKey || event.metaKey ? new Set(selectedEventIds) : new Set(),
      moved: false,
    };
    if (!event.ctrlKey && !event.metaKey) {
      setSelectedEventIds(new Set());
    }
  }

  function handleSelectionPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = selectionDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if ((event.buttons & 1) === 0) {
      selectionDragRef.current = null;
      setSelectionRect(null);
      return;
    }

    const bounds = event.currentTarget.getBoundingClientRect();
    const currentX = Math.max(0, Math.min(bounds.width, event.clientX - bounds.left));
    const currentY = Math.max(0, Math.min(bounds.height, event.clientY - bounds.top));
    if (!drag.moved && Math.hypot(currentX - drag.startX, currentY - drag.startY) <= 5) return;

    if (!drag.moved) {
      drag.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    suppressSlotClickRef.current = true;
    event.preventDefault();
    const left = Math.min(drag.startX, currentX);
    const top = Math.min(drag.startY, currentY);
    const rect = {
      left,
      top,
      width: Math.abs(currentX - drag.startX),
      height: Math.abs(currentY - drag.startY),
    };
    setSelectionRect(rect);

    const selectionViewportRect = {
      left: bounds.left + rect.left,
      right: bounds.left + rect.left + rect.width,
      top: bounds.top + rect.top,
      bottom: bounds.top + rect.top + rect.height,
    };
    const nextIds = new Set(drag.initialIds);
    event.currentTarget
      .querySelectorAll<HTMLElement>("[data-schedule-event-id]")
      .forEach((card) => {
        const cardRect = card.getBoundingClientRect();
        const intersects =
          cardRect.right >= selectionViewportRect.left &&
          cardRect.left <= selectionViewportRect.right &&
          cardRect.bottom >= selectionViewportRect.top &&
          cardRect.top <= selectionViewportRect.bottom;
        const eventId = card.dataset.scheduleEventId;
        if (intersects && eventId) nextIds.add(eventId);
      });
    setSelectedEventIds(nextIds);
  }

  function handleSelectionPointerLeave(event: React.PointerEvent<HTMLDivElement>) {
    const drag = selectionDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || drag.moved) return;

    selectionDragRef.current = null;
    setSelectionRect(null);
  }

  function finishSelection(event: React.PointerEvent<HTMLDivElement>) {
    const drag = selectionDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    selectionDragRef.current = null;
    setSelectionRect(null);
    if (drag.moved) {
      window.setTimeout(() => {
        suppressSlotClickRef.current = false;
      }, 0);
    }
  }

  function markEventsCompleted(ids: ReadonlySet<string>, isCompleted: boolean) {
    const targets = expandedEvents.filter((event) => ids.has(event.id) && event.isCompleted !== isCompleted);
    targets.forEach((event) => {
      onUpdateEvent(event.id, { isCompleted }, parseSyntheticEventId(event.id) ? { scope: "occurrence" } : undefined);
    });
    toast.success(isCompleted ? `已完成 ${targets.length} 个日程` : `已将 ${targets.length} 个日程标记为未完成`);
  }

  function handleBatchDelete() {
    const ids = pendingDeleteIds;
    ids.forEach((eventId) => {
      onDeleteEvent(eventId, { mode: parseSyntheticEventId(eventId) ? "single" : "all" });
    });
    setSelectedEventIds(new Set());
    setPendingDeleteIds([]);
    toast.success(`已删除 ${ids.length} 个行程`);
  }

  useEffect(() => {
    if (!resizeState) return;
    const activeResize = resizeState;
    const resizeStepHour = 5 / 60;

    function handleMouseMove(event: MouseEvent) {
      const deltaHour = (event.clientY - activeResize.startY) / hourCellHeight;
      const snap = (value: number) => Math.round(value / resizeStepHour) * resizeStepHour;
      if (activeResize.multiDay) {
        const targetColumn = Array.from(timelineBodyRef.current?.querySelectorAll<HTMLElement>("[data-timeline-date]") ?? []).find((column) => {
          const bounds = column.getBoundingClientRect();
          return bounds.width > 0 && event.clientX >= bounds.left && event.clientX < bounds.right;
        });
        if (targetColumn) {
          const targetDate = targetColumn.dataset.timelineDate!;
          const targetHour = Math.max(0, Math.min(activeResize.direction === "start" ? 24 - resizeStepHour : 24, snap((event.clientY - targetColumn.getBoundingClientRect().top) / hourCellHeight)));
          const date = activeResize.direction === "start" ? targetDate : activeResize.date;
          const endDate = activeResize.direction === "end" ? targetDate : activeResize.endDate!;
          const startHour = activeResize.direction === "start" ? targetHour : activeResize.startHour;
          const endHour = activeResize.direction === "end" ? targetHour : activeResize.endHour;
          if (date > endDate || (date === endDate && endHour - startHour < resizeStepHour - 0.000001)) return;
          const preview = { eventId: activeResize.eventId, ...(date !== activeResize.date ? { date } : {}), endDate, startHour, endHour };
          resizePreviewRef.current = preview;
          setResizePreview(preview);
          return;
        }
        const hour = Math.max(0, Math.min(activeResize.direction === "start" ? 24 - resizeStepHour : 24, snap(activeResize.initialHour + deltaHour)));
        const preview = { eventId: activeResize.eventId, endDate: activeResize.endDate, startHour: activeResize.direction === "start" ? hour : activeResize.startHour, endHour: activeResize.direction === "end" ? hour : activeResize.endHour };
        resizePreviewRef.current = preview;
        setResizePreview(preview);
        return;
      }
      if (activeResize.direction === "end") {
        const nextEndHour = activeResize.crossesMidnight
          ? Math.max(
              0,
              Math.min(
                activeResize.startHour - resizeStepHour,
                snap(activeResize.initialHour + deltaHour),
              ),
            )
          : Math.min(
              24,
              Math.max(
                activeResize.startHour + resizeStepHour,
                snap(activeResize.initialHour + deltaHour),
              ),
            );
        const preview = {
          eventId: activeResize.eventId,
          ...(activeResize.endDate ? { endDate: activeResize.endDate } : {}),
          startHour: activeResize.startHour,
          endHour: nextEndHour,
        };
        resizePreviewRef.current = preview;
        setResizePreview(preview);
        return;
      }

      const nextStartHour = activeResize.crossesMidnight
        ? Math.min(
            24,
            Math.max(
              activeResize.endHour + resizeStepHour,
              snap(activeResize.initialHour + deltaHour),
            ),
          )
        : Math.max(
            0,
            Math.min(
              activeResize.endHour - resizeStepHour,
              snap(activeResize.initialHour + deltaHour),
            ),
          );
      const preview = {
        eventId: activeResize.eventId,
        ...(activeResize.endDate ? { endDate: activeResize.endDate } : {}),
        startHour: nextStartHour,
        endHour: activeResize.endHour,
      };
      resizePreviewRef.current = preview;
      setResizePreview(preview);
    }

    function handleMouseUp() {
      const preview = resizePreviewRef.current;
      if (preview) {
        onUpdateEvent(
          preview.eventId,
          { startHour: preview.startHour, endHour: preview.endHour, ...(preview.date ? { date: preview.date } : {}), ...(preview.endDate ? { endDate: preview.endDate } : {}) },
          parseSyntheticEventId(preview.eventId) ? { scope: "occurrence" } : undefined,
        );
      }
      setResizeState(null);
      setResizePreview(null);
      resizePreviewRef.current = null;
    }

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [onUpdateEvent, resizeState]);

  useEffect(() => {
    if (!contextMenu) return;

    function handleGlobalClose() {
      setContextMenu(null);
    }
    function handleMenuKey(event: KeyboardEvent) {
      if (event.key === "Escape") handleGlobalClose();
    }

    window.addEventListener("click", handleGlobalClose);
    window.addEventListener("resize", handleGlobalClose);
    window.addEventListener("scroll", handleGlobalClose, true);
    window.addEventListener("keydown", handleMenuKey);
    return () => {
      window.removeEventListener("click", handleGlobalClose);
      window.removeEventListener("resize", handleGlobalClose);
      window.removeEventListener("scroll", handleGlobalClose, true);
      window.removeEventListener("keydown", handleMenuKey);
    };
  }, [contextMenu]);

  const contextMenuEvent = contextMenu
    ? expandedEvents.find((event) => event.id === contextMenu.eventId) ?? null
    : null;
  const contextTargets = expandedEvents.filter((event) => contextMenu?.eventIds.includes(event.id));
  const contextIsBatch = (contextMenu?.eventIds.length ?? 0) > 1;
  const taggingTargets = expandedEvents.filter((event) => taggingEventIds.includes(event.id));

  return (
    <section className="calendar-panel overflow-clip rounded-2xl border border-stone-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-center gap-2 border-b border-gray-200 bg-white px-4 py-3">
        <div className="shrink-0">
          <h2 className="flex items-center gap-1.5 text-base font-semibold tracking-tight text-gray-900">
            <Clock3 className="h-4 w-4 text-primary" />
            {relativeRange ? "日期范围" : viewMode === "day" ? "日视图" : viewMode === "week" ? "周视图" : "月视图"}
          </h2>
          <p className="mt-0.5 text-xs text-gray-600">{rangeLabel}</p>
        </div>

        <div className="min-w-0 flex-[1_1_28rem] overflow-x-auto">
          <div role="toolbar" aria-label="所选日程操作" aria-hidden={selectedEventIds.size === 0} inert={selectedEventIds.size === 0} className={`flex w-max items-center gap-2 rounded-md border-[0.5px] border-[#c2e5ff] bg-[#f4faff] px-2 py-1 ${selectedEventIds.size === 0 ? "invisible" : ""}`}>
            <span className="w-24 shrink-0 whitespace-nowrap text-xs font-semibold tabular-nums text-[#0d74ce]">已选 {selectedEventIds.size} 项</span>
            <Button
              type="button"
              size="xs"
              disabled={selectedIncompleteEvents.length === 0}
              onClick={() => markEventsCompleted(selectedEventIds, true)}
            >
              <Check className="h-3 w-3" />
              标记为已完成
            </Button>
            <Button type="button" size="xs" variant="outline" disabled={selectedCompletedEvents.length === 0} onClick={() => markEventsCompleted(selectedEventIds, false)}>
              <Undo2 className="h-3 w-3" />
              标记为未完成
            </Button>
            <Button
              type="button"
              size="xs"
              variant="destructive"
              onClick={() => setPendingDeleteIds([...selectedEventIds])}
            >
              <Trash2 className="h-3 w-3" />
              删除所选
            </Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={() => setSelectedEventIds(new Set())}
            >
              清除
            </Button>
          </div>
        </div>

        {toolbarContent ? (
          <div className="shrink-0">
            {toolbarContent}
          </div>
        ) : null}

        <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
          <div className="flex items-center gap-1.5">
            <Button type="button" size="sm" className="h-8 px-2.5 text-xs" variant={viewMode === "day" ? "default" : "outline"} onClick={() => handleViewModeChange("day")}>
              日
            </Button>
            <Button type="button" size="sm" className="h-8 px-2.5 text-xs" variant={viewMode === "week" ? "default" : "outline"} onClick={() => handleViewModeChange("week")}>
              周
            </Button>
            <Button type="button" size="sm" className="h-8 px-2.5 text-xs" variant={viewMode === "month" ? "default" : "outline"} onClick={() => handleViewModeChange("month")}>
              月
            </Button>
          </div>

          {viewMode !== "month" ? (
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-gray-600">粒度</span>
              <Select value={String(timeGranularity)} onValueChange={handleGranularityChange}>
                <SelectTrigger aria-label="时间粒度" className="h-8 w-24 rounded-md border-gray-300 text-xs">
                  <SelectValue>{typeof timeGranularity === "number" ? `${timeGranularity} 分钟` : timeGranularity.replace("-", " + ")}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="5">5 分钟</SelectItem>
                  <SelectItem value="15">15 分钟</SelectItem>
                  <SelectItem value="30">30 分钟</SelectItem>
                  <SelectItem value="60">60 分钟</SelectItem>
                  <SelectItem value="45-15">45 + 15 分钟</SelectItem>
                  <SelectItem value="50-10">50 + 10 分钟</SelectItem>
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {viewMode === "week" && onVisibleWeekdaysChange && (
            <WeekColumnPicker dates={displayDates} visibleWeekdays={visibleWeekdays} today={todayIso}
              onChange={onVisibleWeekdaysChange} dateRange={weekDateRange} onDateRangeChange={onWeekDateRangeChange} />
          )}

          {onToday && <Button type="button" variant="outline" size="sm" className="h-8 px-2.5 text-xs" onClick={onToday}>今天</Button>}
          <Button type="button" variant="outline" size="sm" className="h-8 px-2 text-xs" aria-label={relativeRange ? "上一日期范围" : viewMode === "day" ? "前一天" : viewMode === "week" ? "前一周" : "前一月"} title="上一时段" onClick={onPrevWeek}>
            <ChevronLeft className="h-3.5 w-3.5" />

          </Button>
          <Button type="button" variant="outline" size="sm" className="h-8 px-2 text-xs" aria-label={relativeRange ? "下一日期范围" : viewMode === "day" ? "后一天" : viewMode === "week" ? "后一周" : "后一月"} title="下一时段" onClick={onNextWeek}>

            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
          {viewMode !== "month" ? (
            <Button type="button" variant="outline" size="sm" className="h-8 px-2.5 text-xs" onClick={() => handleOpenTemplateDialog(false)}>
              <Stamp className="h-3.5 w-3.5" />
              模板
            </Button>
          ) : null}
          <Button type="button" variant="outline" size="sm" className="h-8 px-2.5 text-xs" onClick={() => setShowCategoryManager(true)}>
            分类管理
          </Button>
          <Button type="button" size="sm" className="h-8 px-3 text-xs" onClick={() => resetCreateDialog({ date: defaultCreateDate, startHour: 9 })}><Plus className="size-3.5" />新建日程</Button>
        </div>
      </header>

      <div className="overflow-clip">
        <div className="relative min-w-0">
          {viewMode !== "month" ? (
            <div className="calendar-grid" role="region" aria-label="全天日程时间网格" onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              clearEventDrag();
              setSelectedEventIds(new Set());
            }}>
              <div className="sticky top-0 z-[80] border-b border-stone-200 bg-white">
                <div ref={timelineHeaderScrollRef} className="schedule-timeline-scroll" role="region" aria-label="日程日期横向滚动" tabIndex={0} onScroll={(event) => { timelineScrollRef.current!.scrollLeft = event.currentTarget.scrollLeft; }}>
                  <div className="grid" style={{ gridTemplateColumns: timelineGridTemplateColumns, minWidth: timelineMinWidth }}>
                <div className="sticky left-0 z-10 border-r border-gray-200 bg-gray-50 px-1.5 py-2 text-[11px] font-medium text-gray-700">时间</div>
                {timelineDayLayouts.map((day) => (
                  <div
                    key={day.dateIso}
                    data-day-header={day.dateIso}
                    aria-current={day.dateIso === todayIso ? "date" : undefined}
                    className={`border-r border-gray-200 py-2 text-xs font-medium last:border-r-0 ${showWeekChecklist ? "grid grid-cols-[max-content_minmax(0,1fr)] items-start gap-2 px-2 text-left" : "px-3 text-center"} ${day.dateIso === todayIso ? "bg-emerald-50 text-emerald-900 shadow-[inset_0_-2px_0_#047857]" : "bg-stone-50 text-stone-600"}`}
                  >
                    <div>
                      <div className={`flex gap-1 ${showWeekChecklist ? "flex-col items-start" : "flex-wrap items-center justify-center"}`}>
                        <span>
                          {format(day.date, "EEE", { locale: zhCN })}
                          <span className="mt-1 block text-[11px] tabular-nums">{format(day.date, "MM/dd")}</span>
                        </span>
                        {day.dateIso === todayIso && (
                          <span className="inline-flex shrink-0 whitespace-nowrap rounded bg-emerald-800 px-1 py-0.5 text-[9px] text-white">今天</span>
                        )}
                      </div>
                      <div className={`mt-1 flex h-4 items-center text-[11px] tabular-nums text-stone-500 ${showWeekChecklist ? "" : "justify-center"}`}>
                        {day.events.length > 0 ? day.completedCount === day.events.length ? (
                          <span role="img" aria-label={`${day.dateIso} 全部日程已完成`} title={`全部完成 · ${day.events.length} 项日程`} className="inline-flex items-center justify-center text-emerald-700">
                            <Check className="size-4" strokeWidth={3} aria-hidden />
                          </span>
                        ) : (
                          <span role="progressbar" aria-label={`${day.dateIso} 日程完成进度`} aria-valuemin={0} aria-valuemax={day.events.length} aria-valuenow={day.completedCount} title="已完成 / 全部日程">{day.completedCount}/{day.events.length}</span>
                        ) : null}
                      </div>
                    </div>
                    {showWeekChecklist && onToggleDailyTask && (
                      <WeekDayChecklist
                        date={day.dateIso}
                        tasks={checklistTasksByDate.get(day.dateIso) ?? emptyTasks}
                        onAddTask={onCreateDailyTask}
                        onToggleTask={onToggleDailyTask}
                      />
                    )}
                  </div>
                ))}
                  </div>
                </div>
              </div>

              <div ref={timelineScrollRef} className="schedule-timeline-scroll" onScroll={(event) => { timelineHeaderScrollRef.current!.scrollLeft = event.currentTarget.scrollLeft; }}>
              <div
                ref={timelineBodyRef}
                className="relative isolate grid"
                style={{ gridTemplateColumns: timelineGridTemplateColumns, minWidth: timelineMinWidth }}
                onPointerDown={handleSelectionPointerDown}
                onPointerMove={handleSelectionPointerMove}
                onPointerLeave={handleSelectionPointerLeave}
                onPointerUp={finishSelection}
                onPointerCancel={finishSelection}
              >
                <div className="sticky left-0 z-[65] bg-white">
                  {timeGridSlots.map((slot) => {
                    const startsAtMainHour = isWholeHour(slot.startHour);
                    const endsAtMainHour = isWholeHour(
                      slot.startHour + slot.durationMinutes / minutesPerHour,
                    );
                    return (
                      <div
                        key={`hour-label-${slot.startHour}`}
                        className={`border-r border-b px-1.5 py-1 text-[10px] ${endsAtMainHour ? "border-gray-200" : "border-gray-100"} ${startsAtMainHour ? "bg-gray-50 text-gray-500" : "text-gray-400"}`}
                        style={{
                          height: `${(slot.durationMinutes / minutesPerHour) * hourCellHeight}px`,
                          borderBottomStyle: endsAtMainHour ? "solid" : "dashed",
                        }}
                      >
                        {startsAtMainHour ? formatHour(slot.startHour) : ""}
                      </div>
                    );
                  })}
                </div>

                {timelineDayLayouts.map((dayLayout) => {
                  return (
                    <div
                      key={dayLayout.dateIso}
                      data-timeline-date={dayLayout.dateIso}
                      className="relative border-r border-gray-200 last:border-r-0"
                      onDragOver={(event) => handleEventDragOver(event, dayLayout.dateIso)}
                      onDrop={(event) => handleDropEvent(event, dayLayout.dateIso)}
                    >
                      <div
                        className="grid"
                        style={{ gridTemplateRows }}
                      >
                        {timeGridSlots.map((slot) => {
                          const endsAtMainHour = isWholeHour(
                            slot.startHour + slot.durationMinutes / minutesPerHour,
                          );
                          return (
                            <button
                              key={`${dayLayout.dateIso}-${slot.startHour}`}
                              type="button"
                              aria-label={`${dayLayout.dateIso} ${formatHour(slot.startHour)} 新建日程`}
                              className={`border-b transition-colors hover:bg-gray-50 ${endsAtMainHour ? "border-gray-200" : "border-gray-100"}`}
                              style={{
                                height: `${(slot.durationMinutes / minutesPerHour) * hourCellHeight}px`,
                                borderBottomStyle: endsAtMainHour ? "solid" : "dashed",
                              }}
                              onClick={() => {
                                if (suppressSlotClickRef.current) {
                                  suppressSlotClickRef.current = false;
                                  return;
                                }
                                setSelectedExpenseDateIso(dayLayout.dateIso);
                                resetCreateDialog({ date: dayLayout.dateIso, startHour: slot.startHour });
                              }}
                            />
                          );
                        })}
                      </div>

                      <div className="pointer-events-none absolute inset-0 p-1">
                        {dayLayout.events.map((event) => {
                          const sourceEvent = toSourceScheduleEvent(event);
                          const activePreview =
                            resizePreview?.eventId === event.id ? resizePreview : null;
                          const visualEvent =
                            activePreview
                              ? sourceEvent.endDate
                                ? { ...event, startHour: event.continuesFromPreviousDay ? event.startHour : activePreview.startHour, endHour: event.continuesToNextDay ? event.endHour : activePreview.endHour }
                                : event.segmentRole === "starts"
                                ? { ...event, startHour: activePreview.startHour }
                                : event.segmentRole === "continues"
                                  ? { ...event, endHour: activePreview.endHour }
                                  : {
                                      ...event,
                                      startHour: activePreview.startHour,
                                      endHour: activePreview.endHour,
                                    }
                              : event;
                          const visualSourceEvent = activePreview
                            ? {
                                ...sourceEvent,
                                startHour: activePreview.startHour,
                                endHour: activePreview.endHour,
                              }
                            : sourceEvent;
                          const durationHour = visualEvent.endHour - visualEvent.startHour;
                          const denseCard = event.laneCount > 1;
                          const microCard = durationHour <= 0.25 + Number.EPSILON;
                          const compactCard = durationHour < 0.55;
                          const timeLabel = formatTimelineSegmentTimeRange(visualEvent);
                          const fullTimeLabel = formatEventTimeRange(visualSourceEvent);
                          const categoryVisual = resolveCategoryVisual(categories.find((item) => item.name === normalizeCategoryName(event.category)) ?? { name: event.category, color: getScheduleCategoryColor(event.category) });
                          return (
                            <div
                              key={event.segmentId}
                              className={`schedule-event-card pointer-events-auto absolute group flex min-h-0 flex-col overflow-hidden rounded-md border-[0.5px] text-left text-xs ${getCategoryColor(categories, event.category)} ${selectedEventIds.has(event.id) ? "schedule-event-selected" : ""}`}
                              style={{ ...getEventStyle(visualEvent), ...categoryCardStyle(categoryVisual.hex), ...(dragPreviewIds.has(event.id) ? { opacity: 0.4 } : {}) }}
                              data-density={microCard ? "micro" : compactCard ? "compact" : "regular"}
                              data-schedule-card
                              data-schedule-event-id={event.id}
                              data-completed={event.isCompleted || undefined}
                              data-selected={selectedEventIds.has(event.id) || undefined}
                              draggable={resizeState?.eventId !== event.id && editingCardEventId !== event.id}
                              onPointerDown={(pointerEvent) => {
                                if (pointerEvent.button !== 0 || (pointerEvent.target as HTMLElement).closest("[data-resize-handle]")) return;
                                const column = pointerEvent.currentTarget.closest<HTMLElement>("[data-timeline-date]")!;
                                const pointerHour = (pointerEvent.clientY - column.getBoundingClientRect().top) / hourCellHeight;
                                dragGrabRef.current = { segmentId: event.segmentId, offsetHour: pointerHour - event.startHour };
                              }}
                              onDragStart={(dragEvent) => {
                                if (editingCardEventId === event.id || (dragEvent.target as HTMLElement).closest("[data-inline-editor]")) { dragEvent.preventDefault(); return; }
                                const draggedEvents = selectedEventIds.has(event.id)
                                  ? [sourceEvent, ...expandedEvents.filter((item) => item.id !== event.id && selectedEventIds.has(item.id))]
                                  : [sourceEvent];
                                draggingEventsRef.current = draggedEvents;
                                setDragPreview(draggedEvents);
                                draggingEventIdRef.current = event.id;
                                draggingSegmentDateRef.current = event.displayDate;
                                draggingOffsetHourRef.current = dragGrabRef.current?.segmentId === event.segmentId ? dragGrabRef.current.offsetHour : 0;
                                if (dragEvent.dataTransfer) {
                                  dragEvent.dataTransfer.effectAllowed = "move";
                                  dragEvent.dataTransfer.setData("text/plain", event.id);
                                }
                              }}
                              onDragEnd={clearEventDrag}
                              onContextMenu={(mouseEvent) => handleContextMenu(mouseEvent, event.id)}
                            >
                              <ScheduleEventContent
                                event={visualSourceEvent}
                                timeLabel={timeLabel}
                                fullTimeLabel={fullTimeLabel}
                                categoryName={categoryVisual.name}
                                durationHour={durationHour}
                                dense={denseCard}
                                moving={dragPreview.length > 0 || resizeState !== null}
                                onOpenEdit={() => handleOpenEdit(sourceEvent)}
                                onEditingChange={setEditingCardEventId}
                                onRename={(title) => onUpdateEvent(event.id, { title }, parseSyntheticEventId(event.id) ? { scope: "occurrence" } : undefined)}
                                onNotesChange={(notes) => onUpdateEvent(event.id, { notes }, parseSyntheticEventId(event.id) ? { scope: "occurrence" } : undefined)}
                                onToggleSelection={() => setSelectedEventIds((previous) => {
                                  const next = new Set(previous);
                                  if (next.has(event.id)) next.delete(event.id);
                                  else next.add(event.id);
                                  return next;
                                })}
                              />

                              {event.continuesFromPreviousDay ? null : (
                                  <button
                                    type="button"
                                    data-resize-handle
                                    disabled={editingCardEventId === event.id}
                                    className={`absolute z-30 cursor-ns-resize rounded-full opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 ${
                                      microCard
                                        ? "left-1 top-0 h-1.5 w-[28%] min-w-3 max-w-8"
                                        : compactCard
                                          ? "left-2 top-0 h-1.5 w-1/3 max-w-10"
                                          : "inset-x-4 top-0 h-2"
                                    }`}
                                    onMouseDown={(mouseEvent) => startEventResize(mouseEvent, sourceEvent, "start")}
                                    aria-label={`调整 ${event.title} 的开始时间`}
                                    title="拖动调整开始时间"
                                  >
                                    <span className={`absolute left-1/2 top-0.5 h-0.5 -translate-x-1/2 rounded-full bg-stone-700/45 ${microCard ? "w-4" : "w-8"}`} />
                                  </button>
                              )}
                              {event.continuesToNextDay ? null : (
                                  <button
                                    type="button"
                                    data-resize-handle
                                    disabled={editingCardEventId === event.id}
                                    className={`absolute z-30 cursor-ns-resize rounded-full opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 ${
                                      microCard
                                        ? "bottom-0 right-1 h-1.5 w-[28%] min-w-3 max-w-8"
                                        : compactCard
                                          ? "bottom-0 right-2 h-1.5 w-1/3 max-w-10"
                                          : "inset-x-4 bottom-0 h-2"
                                    }`}
                                    onMouseDown={(mouseEvent) => startEventResize(mouseEvent, sourceEvent.endDate && sourceEvent.endHour === 0 ? { ...sourceEvent, endDate: event.displayDate, endHour: 24 } : sourceEvent, "end")}
                                    aria-label={`调整 ${event.title} 的结束时间`}
                                    title="拖动调整结束时间"
                                  >
                                    <span className={`absolute bottom-0.5 left-1/2 h-0.5 -translate-x-1/2 rounded-full bg-stone-700/45 ${microCard ? "w-4" : "w-8"}`} />
                                  </button>
                              )}

                              {durationHour < 0.75 ? null : (
                                <button
                                  type="button"
                                  className="schedule-overlap-add absolute bottom-1 right-1 z-20 p-0.5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                                  disabled={editingCardEventId === event.id}
                                  onClick={(mouseEvent) => {
                                    mouseEvent.stopPropagation();
                                    setSelectedExpenseDateIso(event.displayDate);
                                    resetCreateDialog({ date: event.displayDate, startHour: event.startHour }, true);
                                  }}
                                  aria-label={`在 ${event.title} 同时段新建行程`}
                                >
                                  <Plus className="h-2.5 w-2.5" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                        {positionedDragPreviews.get(dayLayout.dateIso)?.map((segment) => (
                          <div
                            key={`drag-preview-${segment.segmentId}`}
                            data-drag-preview
                            data-drag-preview-event-id={segment.id}
                            className="pointer-events-none absolute rounded-lg border-2 border-dashed border-sky-500 bg-sky-100/65"
                            style={{ ...getEventStyle(segment), zIndex: 60 }}
                          >
                            {segment.segmentId === dragAnchorPreview?.segmentId ? (
                              <div role="status" aria-label="拖动落点" className={`absolute -top-7 whitespace-nowrap rounded-md bg-sky-700 px-2 py-1 text-[11px] font-semibold text-white shadow-md ${dayLayout.dateIso === format(timelineDates.at(-1)!, "yyyy-MM-dd") ? "right-0" : "left-0"}`}>
                                {dragPreview.length > 1 ? <span className="mr-2">移动 {dragPreview.length} 项</span> : null}
                                {segment.sourceDate} {formatHour(segment.sourceStartHour)} - {segment.endDate && segment.endDate !== segment.sourceDate ? `${segment.endDate} ` : segment.sourceEndHour < segment.sourceStartHour ? "次日 " : ""}{formatHour(segment.sourceEndHour)}
                                <span className="ml-2 font-normal opacity-85">Shift 精确到分钟</span>
                              </div>
                            ) : null}
                            {dragPreview.length > 1 ? <span className="block truncate px-1.5 py-0.5 text-[11px] font-medium text-sky-900">{segment.title}</span> : null}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
                {selectionRect ? (
                  <div
                    className="pointer-events-none absolute z-[70] rounded-md border border-sky-500 bg-sky-400/15 shadow-[0_0_0_1px_rgba(255,255,255,0.75)_inset]"
                    style={selectionRect}
                    aria-hidden
                  />
                ) : null}
              </div>
              </div>
            </div>
          ) : (
            <div className="p-4">
              <div className="grid grid-cols-7 gap-2">
                {monthWeekdayHeaders().map((day) => (
                  <div key={day} className="p-2 text-center text-sm font-medium text-gray-700">
                    {day}
                  </div>
                ))}
                {displayDates.map((day) => {
                  const dayIso = format(day, "yyyy-MM-dd");
                  const dayEvents = displayEventSegments.filter((event) => event.displayDate === dayIso);
                  const expenseSummary = dateExpenseSummaries[dayIso] ?? {
                    totalExpense: 0,
                    dailyBudget: null,
                  };
                  const isOverBudget =
                    expenseSummary.dailyBudget !== null &&
                    expenseSummary.totalExpense > expenseSummary.dailyBudget;

                  return (
                    <div
                      key={dayIso}
                      className="flex min-h-[180px] flex-col rounded-lg border border-gray-200 p-2 transition-colors hover:bg-gray-50"
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-sm font-medium">{format(day, "d")}</span>
                        <button
                          type="button"
                          className="rounded-full p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                          onClick={() => resetCreateDialog({ date: dayIso, startHour: 9 })}
                          aria-label="新增行程"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="min-h-0 flex-1 space-y-1 overflow-hidden">
                        {dayEvents.length === 0 ? (
                          <span className="text-xs text-gray-400">无行程</span>
                        ) : (
                          dayEvents.map((event) => {
                            const sourceEvent = toSourceScheduleEvent(event);
                            const timeLabel = formatTimelineSegmentTimeRange(event);
                            const fullTimeLabel = formatEventTimeRange(sourceEvent);
                            const monthVisual = resolveCategoryVisual(categories.find((item) => item.name === normalizeCategoryName(event.category)) ?? { name: event.category, color: getScheduleCategoryColor(event.category) });
                            const segmentLabel =
                              event.segmentRole === "starts"
                                ? "跨日"
                                : event.segmentRole === "continues"
                                  ? "延续"
                                  : null;

                            return (
                              <div
                                key={event.segmentId}
                                className={`relative cursor-pointer overflow-hidden rounded border px-2 py-1 text-xs ${getCategoryColor(categories, event.category)}`}
                                title={`${event.title} (${fullTimeLabel})`}
                                style={categoryCardStyle(monthVisual.hex)}
                                onClick={() => handleOpenEdit(sourceEvent)}
                              >
                                {event.isCompleted ? (
                                  <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(45deg,transparent_0px,transparent_6px,rgba(68,64,60,0.18)_6px,rgba(68,64,60,0.18)_7px)]" />
                                ) : null}
                                <div className="relative z-10 flex min-w-0 items-center gap-1">
                                  <CategoryIcon visual={monthVisual} className="h-3 w-3 shrink-0" />
                                  {event.isCompleted ? <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" /> : null}
                                  <span className="shrink-0 text-[10px] font-semibold text-gray-600">{timeLabel}</span>
                                  {segmentLabel ? (
                                    <span className="shrink-0 rounded-full bg-white/60 px-1 text-[10px] font-semibold text-gray-500">
                                      {segmentLabel}
                                    </span>
                                  ) : null}
                                  <span className="min-w-0 truncate">{event.title}</span>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                      <div
                        className={`mt-2 flex min-h-5 items-center justify-between gap-1 rounded-md border px-1.5 py-0.5 text-[11px] leading-none ${
                          isOverBudget
                            ? "border-rose-200 bg-rose-50 text-rose-700"
                            : "border-stone-200 bg-stone-50 text-stone-600"
                        }`}
                        title={isOverBudget ? "当日花销已超支" : "当日花销摘要"}
                      >
                        <span className="min-w-0 truncate font-medium">
                          {getMonthlyExpenseLabel(expenseSummary)}
                        </span>
                        {isOverBudget ? (
                          <span className="shrink-0 rounded-sm bg-rose-100 px-1 py-0.5 font-semibold">
                            超支
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {todayIso && onCreateLogPost && onOpenLogs && reflectionDays.length > 0 ? (
            <DailyReflectionPanel
              key={`${viewMode}:${todayIso}:${reflectionDays[0].date}:${reflectionDays.at(-1)?.date ?? ""}`}
              days={reflectionDays}
              posts={logPosts ?? emptyLogPosts}
              saving={logSaving}
              onCreatePost={onCreateLogPost}
              onOpenLogs={onOpenLogs}
            />
          ) : null}
          {activeExpenseDateIso ? (
            <DailyExpensePanel
              date={activeExpenseDateIso}
              title={activeExpenseTitle}
              onChanged={handleExpenseChanged}
              contentHeader={viewMode === "week" && selectedWeekExpenseDateIso ? (
                <div className="rounded-xl border border-stone-200 bg-white/80 p-2">
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-semibold text-stone-950">每日花销</h4>
                    </div>
                    <span className="rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-xs font-medium text-stone-600">
                      {selectedWeekExpenseDateIso}
                    </span>
                  </div>
                  <div className="expense-week-strip">
                    {weekExpenseDateOptions.map(({ date, dateIso }) => {
                      const summary = dateExpenseSummaries[dateIso] ?? {
                        totalExpense: 0,
                        dailyBudget: null,
                      };
                      const isSelected = selectedWeekExpenseDateIso === dateIso;
                      const isOverBudget =
                        summary.dailyBudget !== null && summary.totalExpense > summary.dailyBudget;

                      return (
                        <button
                          key={dateIso}
                          type="button"
                          aria-pressed={isSelected}
                          aria-label={`${format(date, "M/d")} 花销 ${getMonthlyExpenseLabel(summary)}${isOverBudget ? "，超支" : ""}`}
                          title={`${format(date, "yyyy-MM-dd")} · ${getMonthlyExpenseLabel(summary)}${isOverBudget ? " · 超支" : ""}`}
                          data-over-budget={isOverBudget || undefined}
                          onClick={() => setSelectedExpenseDateIso(dateIso)}
                          className="expense-day-card"
                        >
                            <span className="expense-day-label">
                              {format(date, "M/d")} {format(date, "EEE", { locale: zhCN })}
                            </span>
                          <span className="expense-day-value">
                            {getMonthlyExpenseLabel({ ...summary, dailyBudget: null })}
                            {isOverBudget && <AlertTriangle className="size-3" aria-hidden />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : undefined}
            />
          ) : null}
          <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
            {selectedCell ? (
              <DialogContent className="event-editor-dialog max-h-[92vh] overflow-y-auto sm:max-w-[600px]">
                <DialogHeader>
                  <DialogTitle className="text-lg font-semibold text-gray-900">
                    新建行程 - {selectedCell.date} {formatHour(selectedCell.startHour)}
                  </DialogTitle>
                </DialogHeader>
                <div className="event-editor-body space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="create-title">标题</Label>
                    <Input
                      id="create-title"
                      value={createForm.title}
                      onChange={(event) => setCreateForm((prev) => ({ ...prev, title: event.target.value }))}
                      placeholder="输入行程标题"
                    />
                  </div>
                  {(projectBoards.length > 0 || createProjectTask) && <ProjectTaskPicker boards={projectBoards} value={createProjectTask} onChange={selectCreateProjectTask} />}
                  <div className="event-create-meta flex flex-wrap items-end gap-3 [&>div:first-child]:w-44 [&>div:nth-child(2)]:w-32">
                    <div className="flex min-w-0 flex-col gap-2">
                      <Label>分类</Label>
                      <Select
                        value={createForm.category}
                        onValueChange={(value) => {
                          if (!value) return;
                          setCreateForm((prev) => ({ ...prev, category: value }));
                        }}
                      >
                        <SelectTrigger aria-label="分类" className="w-full justify-between rounded-md border-gray-300">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent
                          align="start"
                          alignItemWithTrigger={false}
                          sideOffset={6}
                          className="max-h-[min(28rem,var(--available-height))] min-w-72"
                        >
                          {groupedCategories.map(({ group, categories: groupItems }) => (
                            <SelectGroup key={group}>
                              <SelectLabel className="px-2 py-1.5 text-[11px] font-semibold text-stone-500">
                                {SCHEDULE_CATEGORY_GROUP_LABELS[group]}
                              </SelectLabel>
                              {groupItems.map((category) => (
                                <SelectItem key={category.id} value={category.name}>
                                  <CategorySelectLabel category={category} />
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex min-w-0 flex-col gap-2">
                      <Label>标记</Label>
                      <EventTagSelect value={createForm.tag} onChange={(tag) => setCreateForm((previous) => ({ ...previous, tag }))} />
                    </div>
                    <section
                      aria-label="循环行程设置"
                      className="contents"
                    >
                      <div className="flex flex-col gap-2">
                        <Label htmlFor="create-recurring" className="whitespace-nowrap">循环行程</Label>
                        <div className="flex h-8 items-center justify-center rounded-md border border-stone-200 bg-stone-50/80 px-3">
                        <Switch
                          id="create-recurring"
                          disabled={Boolean(createProjectTask)}
                          checked={createRecurrence.enabled}
                          onCheckedChange={(checked) =>
                            setCreateRecurrence((prev) => {
                              const next = { ...prev, enabled: checked };
                              if (checked && prev.kind === "weekly" && prev.weekdays.length === 0) {
                                const weekday = parse(selectedCell.date, "yyyy-MM-dd", new Date()).getDay();
                                next.weekdays = [weekday];
                              }
                              return next;
                            })
                          }
                        />
                        </div>
                      </div>
                      <div className="flex flex-col gap-2">
                        <Label htmlFor="create-completed" className="whitespace-nowrap">{createProjectTask ? "本时段已完成" : "标记为已完成"}</Label>
                        <div className="flex h-8 items-center justify-center rounded-md border border-stone-200 bg-stone-50/80 px-3">
                          <Switch id="create-completed" checked={createForm.isCompleted} onCheckedChange={(checked) => setCreateForm((prev) => ({ ...prev, isCompleted: checked }))} />
                        </div>
                      </div>
                      {createRecurrence.enabled ? (
                        <div className="w-full space-y-4 rounded-xl border border-stone-200 bg-stone-50/80 p-3">
                          <div className="space-y-2">
                            <Label>重复方式</Label>
                            <Select
                              value={createRecurrence.kind}
                              onValueChange={(value) =>
                                setCreateRecurrence((prev) => ({
                                  ...prev,
                                  kind: value as "daily" | "weekly",
                                }))
                              }
                            >
                              <SelectTrigger aria-label="重复方式">
                                <SelectValue>{createRecurrence.kind === "daily" ? "每天" : "每周指定星期"}</SelectValue>
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="daily">每天</SelectItem>
                                <SelectItem value="weekly">每周指定星期</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          {createRecurrence.kind === "weekly" ? (
                            <div className="space-y-2">
                              <Label>重复的星期</Label>
                              <div className="flex flex-wrap gap-2">
                                {WEEKDAY_UI_ORDER.map((day) => (
                                  <Button
                                    key={day}
                                    type="button"
                                    size="sm"
                                    variant={createRecurrence.weekdays.includes(day) ? "default" : "outline"}
                                    onClick={() =>
                                      setCreateRecurrence((prev) => ({
                                        ...prev,
                                        weekdays: prev.weekdays.includes(day)
                                          ? prev.weekdays.filter((item) => item !== day)
                                          : [...prev.weekdays, day],
                                      }))
                                    }
                                  >
                                    周{WEEKDAY_SHORT_LABEL[day]}
                                  </Button>
                                ))}
                              </div>
                            </div>
                          ) : null}
                          <RecurrenceEndFields
                            id="create-recurrence-end-date"
                            value={createRecurrence.endDate}
                            min={selectedCell.date}
                            onChange={(endDate) => setCreateRecurrence((previous) => ({ ...previous, endDate }))}
                            count={createRecurrence.endCount}
                            onCountChange={(endCount) => setCreateRecurrence((previous) => ({ ...previous, endCount }))}
                            lastOccurrenceDate={createLastOccurrenceDate}
                          />
                          <div className="space-y-2">
                            <Label htmlFor="create-exceptions">例外日期</Label>
                            <Textarea
                              id="create-exceptions"
                              value={createRecurrence.exceptionText}
                              onChange={(event) =>
                                setCreateRecurrence((prev) => ({ ...prev, exceptionText: event.target.value }))
                              }
                              placeholder={"每行一个或用逗号分隔"}
                              className="min-h-[72px]"
                            />
                          </div>
                        </div>
                      ) : null}
                    </section>
                  </div>
                  <div className="space-y-3">
                    <section
                      aria-label="快捷事件"
                      className="rounded-lg border border-stone-200 bg-stone-50/60 p-2.5"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <p className="min-w-0 text-xs font-semibold text-stone-800">快捷事件</p>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 shrink-0 gap-1 rounded-full border-amber-300 bg-white px-2.5 text-[11px] text-stone-700 hover:bg-amber-100"
                          onClick={() => handleOpenTemplateDialog(true, true)}
                          aria-label="添加快捷事件模板"
                          title="添加快捷事件模板"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden />
                          添加模板
                        </Button>
                      </div>
                      <div
                        role="group"
                        aria-label="快捷事件模板列表"
                        className="mt-2.5 flex min-w-0 flex-wrap items-center gap-1.5"
                      >
                        {quickEventTemplates.map((template) => (
                          <Button
                            key={template.id}
                            draggable
                            onDragStart={() => { draggingTemplateRef.current = template.id; }}
                            onDragEnd={() => { draggingTemplateRef.current = null; }}
                            onDragOver={(event) => event.preventDefault()}
                            onDrop={(event) => {
                              event.preventDefault();
                              const from = quickEventTemplates.findIndex((item) => item.id === draggingTemplateRef.current);
                              const to = quickEventTemplates.findIndex((item) => item.id === template.id);
                              if (from < 0 || to < 0 || from === to) return;
                              const next = [...quickEventTemplates];
                              next.splice(to, 0, next.splice(from, 1)[0]);
                              setScheduleTemplates(next);
                              draggingTemplateRef.current = null;
                            }}
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 max-w-full min-w-0 overflow-hidden rounded-full border-stone-200 bg-white px-2.5 text-xs"
                            onClick={() => handleApplyQuickEvent(template)}
                            aria-label={`快捷填写：${template.title}`}
                            title={template.title}
                          >
                            <span className="min-w-0 truncate">{template.title}</span>
                          </Button>
                        ))}
                      </div>
                    </section>
                  </div>
                  <TimeRangeEditor
                    startHour={createForm.startHour}
                    endHour={createForm.endHour}
                    startDateControl={<time className="text-xs tabular-nums text-stone-500">{selectedCell.date}</time>}
                    endDateControl={<Input aria-label="新建行程结束日期" title="结束日期" type="date" min={selectedCell.date} value={createEndDate || selectedCell.date} onChange={(event) => setCreateEndDate(event.target.value)} className="h-7 w-[132px] min-w-0 shrink-0 rounded border-stone-200 bg-white px-1.5 py-0 text-xs md:text-xs" />}
                    onStartHourChange={(value) => setCreateForm((prev) => ({ ...prev, startHour: value }))}
                    onEndHourChange={(value) => setCreateForm((prev) => ({ ...prev, endHour: value }))}
                  />
                  <Collapsible
                    open={createDetailsOpen}
                    onOpenChange={setCreateDetailsOpen}
                    className="overflow-hidden rounded-lg border border-stone-200 bg-stone-50/70"
                  >
                    <CollapsibleTrigger className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-400">
                      <span className="min-w-0 text-sm font-semibold text-stone-800">补充信息</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-stone-500 transition-transform ${createDetailsOpen ? "" : "-rotate-90"}`}
                        aria-hidden
                      />
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <div className="grid gap-3 border-t border-stone-200 bg-white p-3 sm:grid-cols-2">
                        <div className="space-y-2">
                          <Label htmlFor="create-notes">备注</Label>
                          <Textarea
                            id="create-notes"
                            value={createForm.notes}
                            onChange={(event) => setCreateForm((prev) => ({ ...prev, notes: event.target.value }))}
                            placeholder="输入备注信息"
                            className="min-h-20"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="create-requirements">所需物品/准备事项</Label>
                          <Textarea
                            id="create-requirements"
                            value={createForm.requirements}
                            onChange={(event) =>
                              setCreateForm((prev) => ({ ...prev, requirements: event.target.value }))
                            }
                            placeholder="每行一项"
                            className="min-h-20"
                          />
                        </div>
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                  <div className="flex flex-wrap justify-end gap-2 border-t border-stone-100 pt-3">
                    {!createProjectTask && <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleCreateEvent(true)}
                      disabled={!createForm.title.trim()}
                    >
                      创建并加入当日任务
                    </Button>}
                    <Button type="button" onClick={() => handleCreateEvent()} disabled={!createForm.title.trim()}>
                      创建行程
                    </Button>
                  </div>
                </div>
              </DialogContent>
            ) : null}
          </Dialog>

          <Dialog open={Boolean(selectedEvent)} onOpenChange={(open) => !open && setEditingEventId(null)}>
            {selectedEvent ? (
              <DialogContent
                className="event-editor-dialog max-h-[92vh] overflow-y-auto sm:max-w-[600px]"
                onKeyDown={(event) => {
                  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                    event.preventDefault();
                    handleSaveEdit();
                  }
                }}
              >
                <DialogHeader>
                  <DialogTitle className="text-lg font-semibold text-gray-900">编辑行程详情</DialogTitle>
                </DialogHeader>
                <div className="event-editor-body space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-title">标题</Label>
                    <Input
                      id="edit-title"
                      value={editForm.title}
                      onChange={(event) => setEditForm((prev) => ({ ...prev, title: event.target.value }))}
                      placeholder="输入行程标题"
                    />
                  </div>
                  <div className="flex flex-wrap items-end gap-3 [&>div:first-child]:w-44 [&>div:last-child]:w-32">
                    <div className="min-w-0 space-y-2">
                      <Label>分类</Label>
                      <Select
                        value={editForm.category}
                        onValueChange={(value) => {
                          if (!value) return;
                          setEditForm((prev) => ({ ...prev, category: value }));
                        }}
                      >
                        <SelectTrigger className="w-full justify-between rounded-md border-gray-300">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent
                          align="start"
                          alignItemWithTrigger={false}
                          sideOffset={6}
                          className="max-h-[min(28rem,var(--available-height))] min-w-72"
                        >
                          {groupedCategories.map(({ group, categories: groupItems }) => (
                            <SelectGroup key={group}>
                              <SelectLabel className="px-2 py-1.5 text-[11px] font-semibold text-stone-500">
                                {SCHEDULE_CATEGORY_GROUP_LABELS[group]}
                              </SelectLabel>
                              {groupItems.map((category) => (
                                <SelectItem key={category.id} value={category.name}>
                                  <CategorySelectLabel category={category} />
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="min-w-0 space-y-2">
                      <Label>标记</Label>
                      <EventTagSelect value={editForm.tag} onChange={(tag) => setEditForm((previous) => ({ ...previous, tag }))} />
                    </div>
                  </div>
                  <TimeRangeEditor
                    startHour={editForm.startHour}
                    endHour={editForm.endHour}
                    startDateControl={<Input aria-label="编辑行程开始日期" title="开始日期" type="date" value={editStartDate} onChange={(event) => setEditStartDate(event.target.value)} className="h-7 w-[132px] min-w-0 shrink-0 px-1.5 py-0 text-xs md:text-xs" />}
                    endDateControl={<Input aria-label="编辑行程结束日期" title="结束日期" type="date" min={editStartDate} value={editEndDate || editStartDate} onChange={(event) => setEditEndDate(event.target.value)} className="h-7 w-[132px] min-w-0 shrink-0 px-1.5 py-0 text-xs md:text-xs" />}
                    onStartHourChange={(value) => setEditForm((prev) => ({ ...prev, startHour: value }))}
                    onEndHourChange={(value) => setEditForm((prev) => ({ ...prev, endHour: value }))}
                  />
                  <Collapsible
                    open={editDetailsOpen}
                    onOpenChange={setEditDetailsOpen}
                    className="overflow-hidden rounded-lg border border-stone-200 bg-stone-50/70"
                  >
                    <CollapsibleTrigger className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-400">
                      <span className="min-w-0 text-sm font-semibold text-stone-800">补充信息</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-stone-500 transition-transform ${editDetailsOpen ? "" : "-rotate-90"}`}
                        aria-hidden
                      />
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <div className="grid gap-3 border-t border-stone-200 bg-white p-3 sm:grid-cols-2">
                        <div className="space-y-2">
                          <Label htmlFor="edit-notes">备注</Label>
                          <Textarea
                            id="edit-notes"
                            value={editForm.notes}
                            onChange={(event) => setEditForm((prev) => ({ ...prev, notes: event.target.value }))}
                            placeholder="输入备注信息"
                            className="min-h-20"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="edit-requirements">所需物品/准备事项</Label>
                          <Textarea
                            id="edit-requirements"
                            value={editForm.requirements}
                            onChange={(event) =>
                              setEditForm((prev) => ({ ...prev, requirements: event.target.value }))
                            }
                            placeholder="每行一项"
                            className="min-h-20"
                          />
                        </div>
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 py-1">
                    <Switch
                      id="edit-completed"
                      checked={editForm.isCompleted}
                      onCheckedChange={(checked) =>
                        setEditForm((prev) => ({ ...prev, isCompleted: checked }))
                      }
                    />
                    <Label htmlFor="edit-completed">{selectedEvent.linkedProjectTask ? "本时段已完成" : "标记为已完成"}</Label>
                  </div>

                  {selectedEvent.linkedProjectTask ? (
                    <Button type="button" variant="ghost" size="sm" onClick={handleAddSelectedEventToDailyTask}>
                      <BookOpen className="size-3.5" />打开科研与自学任务
                    </Button>
                  ) : selectedEvent.linkedDailyTaskId ? (
                    <div className="flex items-center gap-1.5 text-xs text-emerald-800">
                      <Check className="h-4 w-4" aria-hidden />
                      已加入当日日常任务
                    </div>
                  ) : (
                    <Button type="button" variant="ghost" size="sm" onClick={handleAddSelectedEventToDailyTask}>
                      <Plus className="h-4 w-4" />
                      加入当日任务
                    </Button>
                  )}
                  </div>

                  {parseSyntheticEventId(selectedEvent.id) ? (
                    <Collapsible
                      open={editRecurrenceOpen}
                      onOpenChange={setEditRecurrenceOpen}
                      className="rounded-lg border border-amber-100 bg-amber-50/60"
                    >
                      <CollapsibleTrigger className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left">
                        <span className="flex min-w-0 items-center gap-2">
                          <Repeat className="h-4 w-4 shrink-0 text-amber-700" aria-hidden />
                          <span className="text-sm font-semibold text-gray-800">循环行程设置</span>
                        </span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-amber-700 transition-transform ${editRecurrenceOpen ? "rotate-180" : ""}`}
                          aria-hidden
                        />
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <div className="space-y-3 border-t border-stone-100 px-3 py-3">
                          <div className="space-y-2">
                        <Label className="text-xs font-medium uppercase tracking-wide text-gray-600">保存范围</Label>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant={editScope === "occurrence" ? "default" : "outline"}
                            onClick={() => setEditScope("occurrence")}
                          >
                            仅此日
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={editScope === "future" ? "default" : "outline"}
                            onClick={() => setEditScope("future")}
                          >
                            当天及未来
                          </Button>
                        </div>
                          </div>
                          <RecurrenceEndFields
                            id="edit-recurrence-end-date"
                            value={editScope === "future" ? editRecurrenceEndDraft ?? seriesEndDate : seriesEndDate}
                            min={editStartDate}
                            disabled={editScope === "occurrence"}
                            onChange={setEditRecurrenceEndDraft}
                            count={editScope === "future" ? editRecurrenceCount : null}
                            onCountChange={setEditRecurrenceCount}
                            lastOccurrenceDate={editLastOccurrenceDate}
                          />
                          <div className="space-y-2 border-t border-amber-200/80 pt-3">
                        <Label className="text-xs font-medium uppercase tracking-wide text-gray-600">删除</Label>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              onDeleteEvent(selectedEvent.id, { mode: "single" });
                              setEditingEventId(null);
                            }}
                          >
                            删除此日
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              onDeleteEvent(selectedEvent.id, { mode: "future" });
                              setEditingEventId(null);
                            }}
                          >
                            删除此日及之后
                          </Button>
                          <Button
                            type="button"
                            variant="destructive"
                            onClick={() => {
                              onDeleteEvent(selectedEvent.id, { mode: "all" });
                              setEditingEventId(null);
                            }}
                          >
                            删除整个系列
                          </Button>
                        </div>
                          </div>
                        </div>
                      </CollapsibleContent>
                    </Collapsible>
                  ) : null}

                  <div className="flex justify-end gap-2 border-t border-stone-100 pt-3">
                    {parseSyntheticEventId(selectedEvent.id) ? null : (
                      <Button
                        type="button"
                        variant="destructive"
                        className="mr-auto"
                        onClick={() => {
                          onDeleteEvent(selectedEvent.id, { mode: "all" });
                          setEditingEventId(null);
                        }}
                      >
                        删除行程
                      </Button>
                    )}
                    <Button type="button" onClick={handleSaveEdit}>
                      保存修改
                    </Button>
                  </div>
                </div>
              </DialogContent>
            ) : null}
          </Dialog>

          <Dialog open={templateDialogOpen} onOpenChange={handleTemplateDialogOpenChange}>
            <DialogContent className="max-h-[84vh] overflow-hidden rounded-3xl border-stone-200 bg-stone-50 p-0 shadow-[0_28px_80px_rgba(28,25,23,0.24)] sm:max-w-4xl">
              <DialogHeader className="border-b border-stone-200 bg-white px-5 py-4">
                <DialogTitle className="flex items-center gap-2 text-base font-semibold text-stone-950">
                  <Stamp className="h-4 w-4" />
                  行程模板
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-700">
                    {splitTemplateGranularity ?? "普通粒度"}
                  </span>
                </DialogTitle>
              </DialogHeader>

              <div className="grid min-h-0 grid-cols-[230px_minmax(0,1fr)]">
                <aside className="min-h-0 border-r border-stone-200 bg-white p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-stone-500">模板库</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label="新建行程模板"
                      onClick={handleNewTemplate}
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="mt-3 max-h-[60vh] space-y-2 overflow-y-auto pr-1">
                    {scheduleTemplates.map((template) => {
                      const active = template.id === editingTemplateId;
                      return (
                        <div
                          key={template.id}
                          className={`group flex items-center gap-1 rounded-xl border p-1 transition ${
                            active
                              ? "border-emerald-300 bg-emerald-50/80"
                              : "border-stone-200 bg-white hover:border-stone-300"
                          }`}
                        >
                          <button
                            type="button"
                            className="min-w-0 flex-1 rounded-lg px-2.5 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                            onClick={() => loadTemplateIntoEditor(template)}
                          >
                            <span className="block truncate text-sm font-semibold text-stone-900">
                              {template.title}
                            </span>
                            <span className="mt-0.5 block truncate text-[11px] text-stone-500">
                              {template.category}
                            </span>
                          </button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            className="shrink-0 text-stone-400 opacity-0 hover:text-rose-600 group-hover:opacity-100 focus-visible:opacity-100"
                            aria-label={`删除模板 ${template.title}`}
                            onClick={() => handleDeleteTemplate(template.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                </aside>

                <section className="min-h-0 overflow-y-auto p-5">
                  <div className="grid grid-cols-[minmax(0,1fr)_190px] gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="template-title">标题</Label>
                      <Input
                        id="template-title"
                        value={templateForm.title}
                        placeholder="例如：休息"
                        maxLength={80}
                        onChange={(event) =>
                          setTemplateForm((previous) => ({
                            ...previous,
                            title: event.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>标记</Label>
                      <EventTagSelect value={templateForm.tag} onChange={(tag) => setTemplateForm((previous) => ({ ...previous, tag }))} />
                    </div>
                  </div>

                  <div className="mt-4 space-y-2">
                    <Label>分类</Label>
                    <Select
                      value={templateForm.category}
                      onValueChange={(value) => {
                        if (!value) return;
                        setTemplateForm((previous) => ({ ...previous, category: value }));
                      }}
                    >
                      <SelectTrigger className="w-full justify-between">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent
                        align="start"
                        alignItemWithTrigger={false}
                        className="max-h-72 min-w-64"
                      >
                        {groupedCategories.map(({ group, categories: groupItems }) => (
                          <SelectGroup key={group}>
                            <SelectLabel className="px-2 py-1.5 text-[11px] font-semibold text-stone-500">
                              {SCHEDULE_CATEGORY_GROUP_LABELS[group]}
                            </SelectLabel>
                            {groupItems.map((category) => (
                              <SelectItem key={category.id} value={category.name}>
                                <CategorySelectLabel category={category} />
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="template-notes">备注</Label>
                      <Textarea
                        id="template-notes"
                        className="min-h-20"
                        value={templateForm.notes}
                        onChange={(event) =>
                          setTemplateForm((previous) => ({
                            ...previous,
                            notes: event.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="template-requirements">所需物品/准备事项</Label>
                      <Textarea
                        id="template-requirements"
                        className="min-h-20"
                        value={templateForm.requirements}
                        placeholder="每行一项"
                        onChange={(event) =>
                          setTemplateForm((previous) => ({
                            ...previous,
                            requirements: event.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>

                  <div className="mt-5 rounded-2xl border border-stone-200 bg-white p-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-semibold text-stone-900">
                        {viewMode === "day" ? "铺入当天" : "铺入本周"}
                      </span>
                      <span className="rounded-full bg-stone-100 px-2.5 py-1 font-mono text-xs text-stone-600">
                        {templatePlacementPreview.placements.length} 个
                      </span>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {WEEKDAY_UI_ORDER.map((day) => (
                        <Button
                          key={day}
                          type="button"
                          size="sm"
                          variant={templateWeekdays.includes(day) ? "default" : "outline"}
                          className="h-8 min-w-10 rounded-full px-2.5"
                          onClick={() =>
                            setTemplateWeekdays((previous) =>
                              previous.includes(day)
                                ? previous.filter((item) => item !== day)
                                : [...previous, day],
                            )
                          }
                        >
                          {WEEKDAY_SHORT_LABEL[day]}
                        </Button>
                      ))}
                    </div>

                    <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                      <div className="space-y-1.5">
                        <Label className="text-[11px] text-stone-500">开始</Label>
                        <Select
                          value={String(templateStartHour)}
                          onValueChange={(value) => {
                            if (value !== null) setTemplateStartHour(Number(value));
                          }}
                        >
                          <SelectTrigger className="w-full font-mono">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent align="start" alignItemWithTrigger={false}>
                            {hourOptions.map((hour) => (
                              <SelectItem key={hour} value={String(hour)}>
                                {hour.toString().padStart(2, "0")}:00
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <span className="pb-2.5 text-xs text-stone-400">至</span>
                      <div className="space-y-1.5">
                        <Label className="text-[11px] text-stone-500">结束</Label>
                        <Select
                          value={String(templateEndHour)}
                          onValueChange={(value) => {
                            if (value !== null) setTemplateEndHour(Number(value));
                          }}
                        >
                          <SelectTrigger className="w-full font-mono">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent align="end" alignItemWithTrigger={false}>
                            {endHourOptions.slice(1).map((hour) => (
                              <SelectItem key={hour} value={String(hour)}>
                                {hour.toString().padStart(2, "0")}:00
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {templatePlacementPreview.skipped > 0 ? (
                      <p className="mt-2 text-xs text-amber-700">
                        已占用 {templatePlacementPreview.skipped} 格将自动跳过
                      </p>
                    ) : null}
                    {!splitTemplateGranularity ? (
                      <p className="mt-2 text-xs font-medium text-amber-700">
                        需切换至 45+15 或 50+10
                      </p>
                    ) : null}
                  </div>

                  <div className="mt-4 grid grid-cols-[160px_minmax(0,1fr)] gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        const saved = upsertTemplateFromForm();
                        if (saved) toast.success("模板已保存");
                      }}
                    >
                      保存模板
                    </Button>
                    <Button
                      type="button"
                      className="bg-emerald-800 text-white hover:bg-emerald-900"
                      disabled={!splitTemplateGranularity || !templateForm.title.trim()}
                      onClick={handleApplyTemplateToView}
                    >
                      <Stamp className="h-4 w-4" />
                      {viewMode === "day" ? "铺入当天" : "铺入本周"}
                    </Button>
                  </div>
                </section>
              </div>
            </DialogContent>
          </Dialog>

          <Dialog
            open={showCategoryManager}
            onOpenChange={(open) => {
              setShowCategoryManager(open);
              if (!open) {
                setEditingCategoryId(null);
                setConfirmDeleteCategoryId(null);
              }
            }}
          >
            <DialogContent className="max-h-[84vh] overflow-hidden rounded-3xl border-stone-200 bg-stone-50 p-0 shadow-[0_28px_80px_rgba(28,25,23,0.24)] sm:max-w-4xl">
              <DialogHeader className="border-b border-stone-200 bg-white px-5 py-4">
                <DialogTitle className="flex items-center gap-2 text-base font-semibold text-stone-950">
                  <Palette className="h-4 w-4" />
                  分类管理
                </DialogTitle>
              </DialogHeader>

              <div className="grid min-h-0 grid-cols-1 gap-0 md:grid-cols-[1fr_310px]">
                <section className="min-h-0 border-b border-stone-200 bg-white md:border-b-0 md:border-r">
                  <div className="flex items-center justify-between px-5 py-3">
                    <div>
                      <h3 className="text-sm font-semibold text-stone-900">现有分类</h3>
                    </div>
                    <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs text-stone-600">
                      {events.length} 个行程
                    </span>
                  </div>

                  <div className="max-h-[46vh] space-y-4 overflow-y-auto px-5 pb-5 pr-3 md:max-h-[58vh]">
                    {groupedCategoryDefs.map(({ group, categories: groupItems }) => (
                      <div key={group} className="space-y-2">
                        <p className="px-1 text-[11px] font-semibold text-stone-500">
                          {SCHEDULE_CATEGORY_GROUP_LABELS[group]}
                        </p>
                        {groupItems.map((category) => {
                        const visual = resolveCategoryVisual(category);
                        const builtIn = isBuiltInCategory(category);
                        const eventCount = getCategoryUsageCount(category.name);
                        const isEditing = editingCategoryId === category.id;

                        return (
                          <div
                            key={category.id}
                            className={`rounded-2xl border px-3 py-2.5 transition ${
                              isEditing
                                ? "border-stone-300 bg-stone-50 shadow-sm"
                                : "border-stone-200 bg-white hover:border-stone-300"
                            }`}
                          >
                            {isEditing ? (
                              <div className="space-y-3">
                                <Input
                                  disabled={builtIn}
                                  value={editingCategoryName}
                                  onChange={(event) => setEditingCategoryName(event.target.value)}
                                  onKeyDown={(event) => {
                                    if (event.key === "Enter") handleSaveEditCategory(category.id);
                                  }}
                                  autoFocus
                                />
                                <div className="flex flex-wrap gap-1.5">
                                  {CATEGORY_COLOR_OPTIONS.map((item) => (
                                    <ColorSwatch
                                      key={item.hex}
                                      visual={item}
                                      selected={editingCategoryHex === item.hex}
                                      onClick={() => { setEditingCategoryColor(item.twClass); setEditingCategoryHex(item.hex); }}
                                      size="sm"
                                    />
                                  ))}
                                </div>
                                <div className="flex items-center gap-2">
                                  <input aria-label="自选分类颜色" type="color" value={/^#[0-9a-f]{6}$/i.test(editingCategoryHex) ? editingCategoryHex : "#6366f1"} onChange={(event) => setEditingCategoryHex(event.target.value)} className="h-9 w-12 cursor-pointer" />
                                  <Input aria-label="分类 HEX 颜色" value={editingCategoryHex} onChange={(event) => setEditingCategoryHex(event.target.value)} maxLength={7} />
                                </div>
                                <div className="flex flex-wrap gap-1">
                                  {(Object.entries(categoryIconMap) as [ScheduleCategoryIcon, LucideIcon][]).map(([key, Icon]) => (
                                    <button key={key} type="button" aria-label={`图标 ${key}`} aria-pressed={editingCategoryIcon === key} onClick={() => setEditingCategoryIcon(key)} className={`rounded-lg border p-2 ${editingCategoryIcon === key ? "border-stone-800 bg-stone-200" : "border-stone-200 bg-white"}`}><Icon className="h-4 w-4" /></button>
                                  ))}
                                </div>
                                <div className="flex items-center gap-2 rounded-lg border border-l-4 p-3" style={{ ...categoryCardStyle(/^#[0-9a-f]{6}$/i.test(editingCategoryHex) ? editingCategoryHex : visual.hex), borderLeftColor: editingCategoryHex }}>
                                  <CategoryIcon visual={{ ...visual, icon: editingCategoryIcon }} className="h-4 w-4" />
                                  <span className="text-sm font-medium">{editingCategoryName}</span><span className="ml-auto text-xs">09:00–10:00</span>
                                </div>
                                <div className="flex justify-end gap-2">
                                  <Button type="button" size="sm" variant="ghost" onClick={() => { const defaults = getCategoryVisualByName(category.name); setEditingCategoryHex(defaults.hex); setEditingCategoryColor(defaults.twClass); setEditingCategoryIcon(defaults.icon); }}>恢复默认</Button>
                                  <Button type="button" size="sm" variant="outline" onClick={() => setEditingCategoryId(null)}>
                                    取消
                                  </Button>
                                  <Button type="button" size="sm" onClick={() => handleSaveEditCategory(category.id)}>
                                    保存
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-center gap-3">
                                <span
                                  className="h-8 w-8 shrink-0 rounded-xl border border-black/10"
                                  style={{ backgroundColor: visual.hex }}
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex min-w-0 items-center gap-2">
                                    <p className="truncate text-sm font-semibold text-stone-900">{category.name}</p>
                                    {builtIn ? (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] text-stone-500">
                                        <ShieldCheck className="h-3 w-3" />
                                        内置
                                      </span>
                                    ) : null}
                                  </div>
                                  <p className="mt-0.5 text-xs text-stone-500">{eventCount} 个行程正在使用</p>
                                </div>
                                {(
                                  <div className="flex shrink-0 gap-1">
                                    <Button
                                      type="button"
                                      size="icon-sm"
                                      variant="ghost"
                                      onClick={() => handleStartEditCategory(category)}
                                      title="编辑分类"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      type="button"
                                      size="icon-sm"
                                      variant="ghost"
                                      disabled={builtIn}
                                      className="text-red-600 hover:bg-red-50"
                                      onClick={() => setConfirmDeleteCategoryId(category.id)}
                                      title="删除分类"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      </div>
                    ))}
                  </div>
                </section>

                <aside className="max-h-[46vh] overflow-y-auto bg-stone-50 p-5 md:max-h-[58vh]">
                  {confirmDeleteCategoryId ? (
                    <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4">
                      {(() => {
                        const target = categoryDefs.find((item) => item.id === confirmDeleteCategoryId);
                        const eventCount = target ? getCategoryUsageCount(target.name) : 0;
                        return (
                          <>
                            <p className="text-sm font-semibold text-red-800">
                              确认删除「{target?.name ?? "该分类"}」？
                            </p>
                            <p className="mt-1 text-xs leading-5 text-red-700">
                              {eventCount > 0
                                ? `${eventCount} 个行程会自动归入「${UNCATEGORIZED_SCHEDULE_CATEGORY}」。`
                                : "该操作不可撤销。"}
                            </p>
                            <div className="mt-3 flex gap-2">
                              <Button type="button" size="sm" variant="destructive" onClick={() => handleDeleteCategory(confirmDeleteCategoryId)}>
                                确认删除
                              </Button>
                              <Button type="button" size="sm" variant="outline" onClick={() => setConfirmDeleteCategoryId(null)}>
                                取消
                              </Button>
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  ) : null}

                  <div className="rounded-2xl border border-stone-200 bg-white p-4">
                    <h3 className="text-sm font-semibold text-stone-900">添加新分类</h3>
                    <div className="mt-4 space-y-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="category-name">分类名称</Label>
                        <Input
                          id="category-name"
                          value={newCategory.name}
                          onChange={(event) => setNewCategory((prev) => ({ ...prev, name: event.target.value }))}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") handleAddCategory();
                          }}
                          placeholder="输入分类名称"
                        />
                      </div>

                      {(["cold", "warm", "neutral"] as const).map((hue) => (
                        <div key={hue}>
                          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-400">
                            {hue === "cold" ? "冷色 · 作息学术健康" : hue === "warm" ? "暖色 · 饮食社交出行" : "中性色 · 事务缓冲"}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {CATEGORY_COLOR_OPTIONS.filter((item) => item.hue === hue).map((item) => (
                              <ColorSwatch
                                key={item.hex}
                                visual={item}
                                selected={newCategory.color === item.twClass}
                                onClick={() => setNewCategory((prev) => ({ ...prev, color: item.twClass }))}
                              />
                            ))}
                          </div>
                        </div>
                      ))}

                      <Button type="button" className="w-full" onClick={handleAddCategory}>
                        <Plus className="mr-1.5 h-4 w-4" />
                        添加分类
                      </Button>
                    </div>
                  </div>
                </aside>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <ConfirmDialog
          open={pendingDeleteIds.length > 0}
          onOpenChange={(open) => { if (!open) setPendingDeleteIds([]); }}
          title={`删除选中的 ${pendingDeleteIds.length} 个行程？`}
          description="普通行程会直接删除；框选到的循环行程只删除当前日期，不会影响整个循环系列。"
          confirmLabel="删除所选"
          onConfirm={handleBatchDelete}
        />

        <Dialog open={taggingEventIds.length > 0} onOpenChange={(open) => { if (!open) setTaggingEventIds([]); }}>
          <DialogContent className="schedule-mark-picker max-w-sm border-[0.5px]">
            <DialogHeader><DialogTitle>{taggingEventIds.length > 1 ? `为 ${taggingEventIds.length} 项选择标记` : "选择标记"}</DialogTitle></DialogHeader>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="日程标记">
              {[{ value: null, label: "无标记" }, ...eventTagOptions].map((tag) => (
                <button
                  key={tag.value ?? "none"}
                  type="button"
                  className="schedule-mark-option"
                  aria-pressed={taggingTargets.length > 0 && taggingTargets.every((event) => event.tag === tag.value)}
                  onClick={() => {
                    taggingTargets.forEach((event) => onUpdateEvent(event.id, { tag: tag.value }, parseSyntheticEventId(event.id) ? { scope: "occurrence" } : undefined));
                    setTaggingEventIds([]);
                  }}
                >{tag.label}</button>
              ))}
            </div>
          </DialogContent>
        </Dialog>

        {contextMenu && typeof document !== "undefined" ? createPortal(
          <div
            role="group"
            aria-label="日程右键操作"
            className="fixed z-[1000] w-52 max-h-[calc(100vh-24px)] overflow-y-auto rounded-2xl border border-stone-200 bg-white/95 p-1.5 shadow-[0_24px_60px_rgba(68,64,60,0.28)] backdrop-blur-md"
            style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="border-b border-stone-100 px-3 py-2">
              <p className="truncate text-sm font-semibold text-stone-900">{contextIsBatch ? `已选 ${contextMenu.eventIds.length} 项日程` : contextMenuEvent?.title ?? "行程操作"}</p>
            </div>
            {contextIsBatch ? <>
              <button type="button" className="mt-1 block w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-stone-100 disabled:cursor-not-allowed disabled:text-stone-400" disabled={contextTargets.every((event) => event.isCompleted)} onClick={() => { markEventsCompleted(new Set(contextMenu.eventIds), true); closeContextMenu(); }}>标记所选为已完成</button>
              <button type="button" className="block w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-stone-100 disabled:cursor-not-allowed disabled:text-stone-400" disabled={contextTargets.every((event) => !event.isCompleted)} onClick={() => { markEventsCompleted(new Set(contextMenu.eventIds), false); closeContextMenu(); }}>标记所选为未完成</button>
            </> : <>
            <button className="mt-1 block w-full rounded-xl px-3 py-2 text-left text-sm transition hover:bg-stone-100" onClick={() => handleReschedule(contextMenu.eventId)}>
              改约
            </button>
            <button className="block w-full rounded-xl px-3 py-2 text-left text-sm transition hover:bg-stone-100" onClick={() => handleExtendTime(contextMenu.eventId)}>
              加时
            </button>
            <button className="block w-full rounded-xl px-3 py-2 text-left text-sm transition hover:bg-stone-100" onClick={() => handleToggleComplete(contextMenu.eventId)}>
              {contextMenuEvent?.linkedProjectTask ? (contextMenuEvent.isCompleted ? "标记此时段未完成" : "完成此时段") : contextMenuEvent?.isCompleted ? "标记为未完成" : "标记为已完成"}
            </button>
            </>}
            <button type="button" className="block w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-stone-100" onClick={() => { setTaggingEventIds(contextMenu.eventIds); closeContextMenu(); }}>
              选择标记
            </button>
            {!contextIsBatch && <button
              className="block w-full rounded-xl px-3 py-2 text-left text-sm transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:text-stone-400 disabled:hover:bg-transparent"
              disabled={Boolean(contextMenuEvent?.linkedDailyTaskId)}
              onClick={() => handleAddEventToDailyTask(contextMenu.eventId)}
            >
              {contextMenuEvent?.linkedProjectTask ? "打开科研与自学任务" : contextMenuEvent?.linkedDailyTaskId ? "已加入日常任务" : "加入日常任务"}
            </button>}
            <div className="my-1 border-t border-stone-100" />
            <button className="block w-full rounded-xl px-3 py-2 text-left text-sm text-red-600 transition hover:bg-red-50" onClick={() => { if (contextIsBatch) { setPendingDeleteIds(contextMenu.eventIds); closeContextMenu(); } else handleDeleteFromContext(contextMenu.eventId); }}>
              {contextIsBatch ? `删除所选 ${contextMenu.eventIds.length} 项` : "删除该行程"}
            </button>
          </div>,
          document.body,
        ) : null}
      </div>
    </section>
  );
}

function RecurrenceEndFields({ id, value, min, disabled, onChange, count, onCountChange, lastOccurrenceDate }: {
  id: string;
  value: string;
  min: string;
  disabled?: boolean;
  onChange: (date: string) => void;
  count: string | null;
  onCountChange: (count: string | null) => void;
  lastOccurrenceDate: string | null;
}) {
  return (
    <div className="space-y-2">
      {!disabled && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="循环结束方式">
          <span className="text-xs font-medium">循环结束方式</span>
          <Button type="button" size="sm" variant={count === null ? "secondary" : "outline"} aria-pressed={count === null} onClick={() => onCountChange(null)}>按日期</Button>
          <Button type="button" size="sm" variant={count !== null ? "secondary" : "outline"} aria-pressed={count !== null} onClick={() => onCountChange(count ?? "")}>按次数</Button>
        </div>
      )}
      {count !== null ? <>
        <Label htmlFor={`${id}-count`}>重复次数</Label>
        <Input
          id={`${id}-count`}
          type="number"
          inputMode="numeric"
          min={1}
          max={maxRecurrenceCount}
          step={1}
          value={count}
          onChange={(event) => onCountChange(event.target.value)}
          aria-describedby={`${id}-count-help`}
          className="w-24"
        />
        <p id={`${id}-count-help`} aria-live="polite" className="text-xs text-gray-600">
          {lastOccurrenceDate ? `最后一次在 ${lastOccurrenceDate}，例外日期不计入次数。` : `请输入 1–${maxRecurrenceCount} 的整数，例外日期不计入次数。`}
        </p>
      </> : <>
        <Label htmlFor={id}>循环结束日期</Label>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            id={id}
            type="date"
            value={value}
            min={min}
            disabled={disabled}
            aria-describedby={`${id}-help`}
            onChange={(event) => onChange(event.target.value)}
            className="w-auto"
          />
          {value && !disabled && (
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange("")}>设为不限期</Button>
          )}
        </div>
        <p id={`${id}-help`} className="text-xs text-gray-600">
          {disabled ? "选择「当天及未来」可修改循环结束设置。" : "留空则不限期，结束当天仍按规则重复。"}
        </p>
      </>}
    </div>
  );
}

export function CenteredTimePartSelect({
  value,
  options,
  label,
  disabled = false,
  onChange,
}: {
  value: number;
  options: number[];
  label: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const selectedOptionRef = React.useRef<HTMLDivElement | null>(null);
  const selectedValue = value.toString().padStart(2, "0");

  return (
    <div className="min-w-0 space-y-1.5">
      <Label className="text-[11px] font-medium text-stone-500">{label}</Label>
      <Select
        value={selectedValue}
        disabled={disabled}
        onValueChange={(nextValue) => {
          if (nextValue !== null) onChange(Number(nextValue));
        }}
        onOpenChangeComplete={(open) => {
          if (!open || !selectedOptionRef.current) return;

          const selectedOption = selectedOptionRef.current;
          const scrollContainer = selectedOption.closest('[data-slot="select-content"]') as HTMLElement | null;
          if (!scrollContainer) return;

          const containerRect = scrollContainer.getBoundingClientRect();
          const selectedRect = selectedOption.getBoundingClientRect();
          scrollContainer.scrollTop = getCenteredScrollTop({
            currentScrollTop: scrollContainer.scrollTop,
            containerTop: containerRect.top,
            containerHeight: containerRect.height,
            itemTop: selectedRect.top,
            itemHeight: selectedRect.height,
          });
        }}
      >
        <SelectTrigger
          className="h-10 w-full rounded-lg border-stone-200 bg-white px-3 font-mono text-sm font-semibold text-stone-900 shadow-sm"
          aria-label={label}
        >
          <SelectValue>{selectedValue}</SelectValue>
        </SelectTrigger>
        <SelectContent
          align="start"
          alignItemWithTrigger={false}
          className="max-h-56 min-w-24 p-1"
        >
          {options.map((option) => {
            const optionValue = option.toString().padStart(2, "0");
            return (
              <SelectItem
                key={option}
                ref={option === value ? selectedOptionRef : undefined}
                value={optionValue}
                className="justify-center py-2 font-mono font-semibold"
              >
                {optionValue}
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
    </div>
  );
}

function MinuteQuickPick({
  value,
  disabled = false,
  label,
  onChange,
}: {
  value: number;
  disabled?: boolean;
  label: string;
  onChange: (value: number) => void;
}) {
  return (
    <div className="mt-2 grid grid-cols-6 gap-1" role="group" aria-label={label}>
      {quickMinuteOptions.map((minute) => (
        <button
          key={minute}
          type="button"
          disabled={disabled}
          aria-pressed={value === minute}
          className={`h-6 rounded-md border px-1 font-mono text-[10px] font-semibold transition ${
            value === minute
              ? "border-stone-800 bg-stone-800 text-white"
              : "border-stone-200 bg-white text-stone-600 hover:border-stone-400 hover:text-stone-900"
          } disabled:cursor-not-allowed disabled:opacity-40`}
          onClick={() => onChange(minute)}
        >
          {String(minute).padStart(2, "0")}
        </button>
      ))}
    </div>
  );
}

function TimeRangeEditor({
  startHour,
  endHour,
  startDateControl,
  endDateControl,
  onStartHourChange,
  onEndHourChange,
}: {
  startHour: number;
  endHour: number;
  startDateControl?: React.ReactNode;
  endDateControl?: React.ReactNode;
  onStartHourChange: (value: number) => void;
  onEndHourChange: (value: number) => void;
}) {
  const startParts = getTimeSelectParts(startHour);
  const endParts = getTimeSelectParts(endHour, true);
  const endMinuteOptions = endParts.hours === 24 ? [0] : minuteOptions;
  const crossesMidnight = endHour < startHour;

  return (
    <div className="grid grid-cols-1 gap-2 min-[440px]:grid-cols-2 [&_[data-slot=select-trigger]]:h-7">
      <div role="group" aria-label="开始时间" className="event-time-group">
        <div className="flex min-h-6 items-center justify-between gap-1">
          <Label className="shrink-0 whitespace-nowrap text-xs font-semibold text-stone-600">
            开始时间
          </Label>
          {startDateControl}
        </div>
        <div className="mt-2 grid grid-cols-[64px_auto_64px] items-end justify-start gap-2 [&_label]:hidden">
          <CenteredTimePartSelect
            value={startParts.hours}
            options={hourOptions}
            label="小时"
            onChange={(hours) =>
              onStartHourChange(getTimeValueFromParts(hours, startParts.minutes))
            }
          />
          <span className="pb-2.5 font-mono text-sm font-semibold text-stone-400">:</span>
          <CenteredTimePartSelect
            value={startParts.minutes}
            options={minuteOptions}
            label="分钟"
            onChange={(minutes) =>
              onStartHourChange(getTimeValueFromParts(startParts.hours, minutes))
            }
          />
        </div>
        <MinuteQuickPick
          value={startParts.minutes}
          label="开始时间分钟快捷选择"
          onChange={(minutes) =>
            onStartHourChange(getTimeValueFromParts(startParts.hours, minutes))
          }
        />
      </div>

      <div role="group" aria-label="结束时间" className="event-time-group">
        <div className="flex min-h-6 items-center justify-between gap-1">
          <Label className="flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-stone-600">
            结束时间
            {crossesMidnight && !endDateControl ? (
              <span className="rounded-full border border-sky-100 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold normal-case tracking-normal text-sky-700">
                次日
              </span>
            ) : null}
          </Label>
          {endDateControl}
        </div>
        <div className="mt-2 grid grid-cols-[64px_auto_64px] items-end justify-start gap-2 [&_label]:hidden">
          <CenteredTimePartSelect
            value={endParts.hours}
            options={endHourOptions}
            label="小时"
            onChange={(hours) =>
              onEndHourChange(getTimeValueFromParts(hours, endParts.minutes, true))
            }
          />
          <span className="pb-2.5 font-mono text-sm font-semibold text-stone-400">:</span>
          <CenteredTimePartSelect
            value={endParts.minutes}
            options={endMinuteOptions}
            label="分钟"
            disabled={endParts.hours === 24}
            onChange={(minutes) =>
              onEndHourChange(getTimeValueFromParts(endParts.hours, minutes, true))
            }
          />
        </div>
        <MinuteQuickPick
          value={endParts.minutes}
          label="结束时间分钟快捷选择"
          disabled={endParts.hours === 24}
          onChange={(minutes) =>
            onEndHourChange(getTimeValueFromParts(endParts.hours, minutes, true))
          }
        />
      </div>
    </div>
  );
}
