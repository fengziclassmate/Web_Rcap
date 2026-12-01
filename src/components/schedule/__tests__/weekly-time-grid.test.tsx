import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CenteredTimePartSelect,
  WeeklyTimeGrid,
} from "@/components/schedule/weekly-time-grid";
import type { ScheduleEvent } from "@/lib/types";
import { normalizeTasks } from "@/lib/normalizers";
import { createProjectBoard } from "@/lib/project-boards";
import { expandScheduleEvents, updateRecurrenceFuture } from "@/lib/recurrence";

type WeeklyTimeGridProps = ComponentProps<typeof WeeklyTimeGrid>;

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
    },
  },
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});

describe("CenteredTimePartSelect", () => {
  it("shows the first minute option without blank content above it", async () => {
    render(
      <CenteredTimePartSelect
        value={0}
        options={[0, 1, 2]}
        label="分钟"
        onChange={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("combobox", { name: "分钟" }));

    const listbox = await screen.findByRole("listbox");
    expect(listbox.firstElementChild).toBe(screen.getByRole("option", { name: "00" }));
  });

  it("applies the rest template to every 50+10 tail slot in the work week", async () => {
    const onCreateEvents = vi.fn();
    render(
      <WeeklyTimeGrid
        currentWeekStart={new Date(2026, 6, 13)}
        weekRange="2026/07/13 - 2026/07/19"
        events={[]}
        onCreateEvent={vi.fn()}
        onCreateEvents={onCreateEvents}
        onCreateDailyTask={vi.fn(() => null)}
        onUpdateEvent={vi.fn()}
        onDeleteEvent={vi.fn()}
        onPrevWeek={vi.fn()}
        onNextWeek={vi.fn()}
        viewMode="week"
        timeGranularity="50-10"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "模板" }));

    const dialog = await screen.findByRole("dialog");
    expect((within(dialog).getByLabelText("标题") as HTMLInputElement).value).toBe("休息");
    expect(within(dialog).getByText("45 个")).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: "铺入本周" }));

    expect(onCreateEvents).toHaveBeenCalledTimes(1);
    expect(onCreateEvents.mock.calls[0][0]).toHaveLength(45);
    expect(onCreateEvents.mock.calls[0][0][0]).toEqual(
      expect.objectContaining({
        date: "2026-07-13",
        startHour: 9 + 50 / 60,
        endHour: 10,
        title: "休息",
      }),
    );
  });
});

function renderGrid({
  events = [],
  onCreateDailyTask = vi.fn<WeeklyTimeGridProps["onCreateDailyTask"]>(() => null),
  onUpdateEvent = vi.fn<WeeklyTimeGridProps["onUpdateEvent"]>(),
  onDeleteEvent = vi.fn<WeeklyTimeGridProps["onDeleteEvent"]>(),
}: {
  events?: ScheduleEvent[];
  onCreateDailyTask?: WeeklyTimeGridProps["onCreateDailyTask"];
  onUpdateEvent?: WeeklyTimeGridProps["onUpdateEvent"];
  onDeleteEvent?: WeeklyTimeGridProps["onDeleteEvent"];
} = {}) {
  const props: WeeklyTimeGridProps = {
    currentWeekStart: new Date(2026, 6, 27),
    weekRange: "2026/07/27 - 2026/08/02",
    events,
    onCreateEvent: vi.fn(),
    onCreateDailyTask,
    onUpdateEvent,
    onDeleteEvent,
    onPrevWeek: vi.fn(),
    onNextWeek: vi.fn(),
    viewMode: "week",
    timeGranularity: 60,
  };
  const result = render(<WeeklyTimeGrid {...props} />);
  return {
    ...result,
    rerenderGrid: (patch: Partial<WeeklyTimeGridProps>) =>
      result.rerender(<WeeklyTimeGrid {...props} {...patch} />),
  };
}

const scheduleEvent: ScheduleEvent = {
  id: "event-1",
  date: "2026-07-27",
  startHour: 9,
  endHour: 10,
  title: "完成态行程",
  notes: "",
  requirements: [],
  isCompleted: true,
  category: "工作",
  tag: null,
};

function marqueeSelectAll(container: HTMLElement) {
  const cards = Array.from(container.querySelectorAll<HTMLElement>("[data-schedule-card]"));
  const timeline = cards[0].closest<HTMLDivElement>(".relative.grid");
  expect(timeline).toBeTruthy();
  let hasPointerCapture = false;
  const setPointerCapture = vi.fn(() => {
    hasPointerCapture = true;
  });
  const releasePointerCapture = vi.fn(() => {
    hasPointerCapture = false;
  });
  Object.defineProperties(timeline!, {
    getBoundingClientRect: {
      value: () => ({ left: 0, top: 0, right: 1000, bottom: 2000, width: 1000, height: 2000 }),
    },
    setPointerCapture: { value: setPointerCapture },
    hasPointerCapture: { value: vi.fn(() => hasPointerCapture) },
    releasePointerCapture: { value: releasePointerCapture },
  });
  cards.forEach((card, index) => {
    Object.defineProperty(card, "getBoundingClientRect", {
      value: () => ({
        left: 100,
        top: 100 + index * 100,
        right: 220,
        bottom: 170 + index * 100,
        width: 120,
        height: 70,
      }),
    });
  });

  fireEvent.pointerDown(timeline!, { pointerId: 1, button: 0, clientX: 50, clientY: 50 });
  fireEvent.pointerMove(timeline!, { pointerId: 1, buttons: 1, clientX: 260, clientY: 300 });
  fireEvent.pointerUp(timeline!, { pointerId: 1, clientX: 260, clientY: 300 });
  expect(setPointerCapture).toHaveBeenCalledTimes(1);
  expect(releasePointerCapture).toHaveBeenCalledTimes(1);
}

describe("WeeklyTimeGrid interactions", () => {
  it("shows a cross-year date range and expands recurring events outside the anchor week", () => {
    const events = [{
      ...scheduleEvent,
      id: "course",
      date: "2026-12-28",
      recurrence: { kind: "weekly" as const, weekdays: [1] },
      recurrenceEndExclusive: "2027-01-05",
    }];
    const { container, rerenderGrid } = renderGrid({ events });
    rerenderGrid({
      currentWeekStart: new Date(2026, 11, 28),
      visibleWeekdays: [2],
      weekDateRange: { beforeDays: 1, afterDays: 7 },
      weekRangeAnchor: new Date(2026, 11, 31),
    });
    expect(screen.getByText("2026/12/30 - 2027/01/07")).toBeTruthy();
    expect(container.querySelectorAll("[data-day-header]")).toHaveLength(9);
    expect(container.querySelector('[data-timeline-date="2027-01-04"] [data-schedule-event-id="course__2027-01-04"]')).toBeTruthy();
    expect(container.querySelector('[data-timeline-date="2026-12-28"]')).toBeNull();
    rerenderGrid({ currentWeekStart: new Date(2026, 11, 28), visibleWeekdays: [2], weekDateRange: null });
    expect([...container.querySelectorAll("[data-day-header]")].map((header) => header.getAttribute("data-day-header"))).toEqual(["2026-12-29"]);
  });

  it("allows zero days on both sides without affecting the day view", () => {
    const { container, rerenderGrid } = renderGrid();
    const range = { weekDateRange: { beforeDays: 0, afterDays: 0 }, weekRangeAnchor: new Date(2027, 0, 1) };
    rerenderGrid(range);
    expect([...container.querySelectorAll("[data-day-header]")].map((header) => header.getAttribute("data-day-header"))).toEqual(["2027-01-01"]);
    rerenderGrid({ ...range, viewMode: "day" });
    expect(container.querySelector('[data-timeline-date="2026-07-27"]')).toBeTruthy();
  });

  it.each([true, false])("applies context completion=%s to a marquee selection without reversing mixed states", (completed) => {
    const onUpdateEvent = vi.fn();
    const events = [
      { ...scheduleEvent, title: "框选日程一", isCompleted: !completed },
      { ...scheduleEvent, id: "second", title: "框选日程二", startHour: 11, endHour: 12, isCompleted: completed },
      { ...scheduleEvent, id: "third", title: "框选日程三", startHour: 13, endHour: 14, isCompleted: !completed },
    ];
    const { container } = renderGrid({ events, onUpdateEvent });
    marqueeSelectAll(container);
    fireEvent.contextMenu(container.querySelector('[data-schedule-event-id="event-1"]')!, { clientX: 120, clientY: 120 });
    const menu = within(screen.getByRole("group", { name: "日程右键操作" }));
    expect(menu.queryByRole("button", { name: "改约" })).toBeNull();
    expect(menu.queryByRole("button", { name: "加时" })).toBeNull();
    expect(menu.queryByRole("button", { name: "加入日常任务" })).toBeNull();
    fireEvent.click(menu.getByRole("button", { name: completed ? "标记所选为已完成" : "标记所选为未完成" }));
    expect(onUpdateEvent).toHaveBeenCalledTimes(2);
    expect(onUpdateEvent).toHaveBeenCalledWith("event-1", { isCompleted: completed }, undefined);
    expect(onUpdateEvent).toHaveBeenCalledWith("third", { isCompleted: completed }, undefined);
    expect(screen.getByText("已选 3 项")).toBeTruthy();
  });

  it("keeps the context delete snapshot after the selected columns change", () => {
    const onDeleteEvent = vi.fn();
    const { container, rerenderGrid } = renderGrid({ events: [
      { ...scheduleEvent, isCompleted: false },
      { ...scheduleEvent, id: "second", title: "周三日程", date: "2026-07-29" },
    ], onDeleteEvent });
    marqueeSelectAll(container);
    fireEvent.contextMenu(container.querySelector('[data-schedule-event-id="event-1"]')!, { clientX: 120, clientY: 120 });
    fireEvent.click(within(screen.getByRole("group", { name: "日程右键操作" })).getByRole("button", { name: "删除所选 2 项" }));
    expect(onDeleteEvent).not.toHaveBeenCalled();
    rerenderGrid({ visibleWeekdays: [3] });
    const confirm = within(screen.getByRole("dialog"));
    fireEvent.click(confirm.getByRole("button", { name: "删除所选" }));
    expect(onDeleteEvent).toHaveBeenCalledTimes(2);
    expect(onDeleteEvent).toHaveBeenCalledWith("event-1", { mode: "all" });
    expect(onDeleteEvent).toHaveBeenCalledWith("second", { mode: "all" });
  });

  it("limits a right click outside the selection to that single card", () => {
    const onDeleteEvent = vi.fn();
    const events = [scheduleEvent, { ...scheduleEvent, id: "second", title: "已选二", startHour: 11, endHour: 12 }];
    const { container, rerenderGrid } = renderGrid({ events, onDeleteEvent });
    marqueeSelectAll(container);
    rerenderGrid({ events: [...events, { ...scheduleEvent, id: "outside", title: "未选第三项", startHour: 14, endHour: 15 }] });
    fireEvent.contextMenu(container.querySelector('[data-schedule-event-id="outside"]')!, { clientX: 120, clientY: 120 });
    const menu = within(screen.getByRole("group", { name: "日程右键操作" }));
    expect(menu.queryByRole("button", { name: "标记所选为已完成" })).toBeNull();
    expect(screen.queryByRole("button", { name: "删除所选" })).toBeNull();
    fireEvent.click(menu.getByRole("button", { name: "删除该行程" }));
    expect(onDeleteEvent.mock.calls).toEqual([["outside", { mode: "all" }]]);
  });

  it("sets and clears tags for all selected cards and does not claim a common tag for mixed values", async () => {
    const onUpdateEvent = vi.fn();
    const events: ScheduleEvent[] = [
      { ...scheduleEvent, tag: "待定" },
      { ...scheduleEvent, id: "second", title: "不同标记", startHour: 11, endHour: 12, tag: "不可后退" },
    ];
    const { container, rerenderGrid } = renderGrid({ events, onUpdateEvent });
    marqueeSelectAll(container);
    const openTags = () => {
      fireEvent.contextMenu(container.querySelector('[data-schedule-event-id="event-1"]')!, { clientX: 120, clientY: 120 });
      fireEvent.click(within(screen.getByRole("group", { name: "日程右键操作" })).getByRole("button", { name: "选择标记" }));
    };
    openTags();
    let dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByRole("button", { name: "待确认" }).getAttribute("aria-pressed")).toBe("false");
    expect(dialog.getByRole("button", { name: "固定时间" }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(dialog.getByRole("button", { name: "深度专注" }));
    expect(onUpdateEvent).toHaveBeenCalledTimes(2);
    expect(onUpdateEvent).toHaveBeenCalledWith("event-1", { tag: "深度专注" }, undefined);
    expect(onUpdateEvent).toHaveBeenCalledWith("second", { tag: "深度专注" }, undefined);
    onUpdateEvent.mockClear();
    rerenderGrid({ events: events.map((event) => ({ ...event, tag: "深度专注" })) });
    openTags();
    dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByRole("button", { name: "深度专注" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(dialog.getByRole("button", { name: "无标记" }));
    expect(onUpdateEvent).toHaveBeenCalledTimes(2);
    expect(onUpdateEvent).toHaveBeenCalledWith("event-1", { tag: null }, undefined);
    expect(onUpdateEvent).toHaveBeenCalledWith("second", { tag: null }, undefined);
  });

  it("keeps recurring context group operations scoped to selected occurrences", () => {
    const onUpdateEvent = vi.fn();
    const onDeleteEvent = vi.fn();
    const { container } = renderGrid({ events: [
      { ...scheduleEvent, id: "series", title: "循环事项", recurrence: { kind: "daily" }, recurrenceEndExclusive: "2026-07-29", isCompleted: false },
      { ...scheduleEvent, id: "ordinary", title: "普通事项", startHour: 11, endHour: 12, isCompleted: false },
    ], onUpdateEvent, onDeleteEvent });
    marqueeSelectAll(container);
    const card = container.querySelector('[data-schedule-event-id="series__2026-07-27"]')!;
    fireEvent.contextMenu(card, { clientX: 120, clientY: 120 });
    fireEvent.click(within(screen.getByRole("group", { name: "日程右键操作" })).getByRole("button", { name: "标记所选为已完成" }));
    expect(onUpdateEvent).toHaveBeenCalledTimes(3);
    for (const id of ["series__2026-07-27", "series__2026-07-28"]) expect(onUpdateEvent).toHaveBeenCalledWith(id, { isCompleted: true }, { scope: "occurrence" });
    expect(onUpdateEvent).toHaveBeenCalledWith("ordinary", { isCompleted: true }, undefined);
    fireEvent.contextMenu(card, { clientX: 120, clientY: 120 });
    fireEvent.click(within(screen.getByRole("group", { name: "日程右键操作" })).getByRole("button", { name: "删除所选 3 项" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "删除所选" }));
    expect(onDeleteEvent).toHaveBeenCalledTimes(3);
    for (const id of ["series__2026-07-27", "series__2026-07-28"]) expect(onDeleteEvent).toHaveBeenCalledWith(id, { mode: "single" });
    expect(onDeleteEvent).toHaveBeenCalledWith("ordinary", { mode: "all" });
  });

  it("deletes a selected overnight event once even when its two visible segments are selected", () => {
    const onDeleteEvent = vi.fn();
    const { container } = renderGrid({ events: [
      { ...scheduleEvent, id: "overnight", startHour: 23, endHour: 2 },
      { ...scheduleEvent, id: "next-day", date: "2026-07-28", startHour: 10, endHour: 11 },
    ], onDeleteEvent });
    marqueeSelectAll(container);
    fireEvent.contextMenu(container.querySelector('[data-schedule-event-id="overnight"]')!, { clientX: 120, clientY: 120 });
    fireEvent.click(within(screen.getByRole("group", { name: "日程右键操作" })).getByRole("button", { name: "删除所选 2 项" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "删除所选" }));
    expect(onDeleteEvent).toHaveBeenCalledTimes(2);
    expect(onDeleteEvent).toHaveBeenCalledWith("overnight", { mode: "all" });
    expect(onDeleteEvent).toHaveBeenCalledWith("next-day", { mode: "all" });
  });

  it("filters arbitrary week columns by their actual dates and leaves day view available", () => {
    const onDeleteEvent = vi.fn();
    const events = [scheduleEvent, { ...scheduleEvent, id: "wednesday", date: "2026-07-29" }];
    const { container, rerenderGrid } = renderGrid({ events, onDeleteEvent });
    rerenderGrid({ visibleWeekdays: [3, 5, 0] });
    expect(Array.from(container.querySelectorAll<HTMLElement>("[data-day-header]")).map((day) => day.dataset.dayHeader)).toEqual(["2026-07-29", "2026-07-31", "2026-08-02"]);
    expect(Array.from(container.querySelectorAll<HTMLElement>("[data-timeline-date]")).map((day) => day.dataset.timelineDate)).toEqual(["2026-07-29", "2026-07-31", "2026-08-02"]);
    expect(container.querySelector('[data-schedule-event-id="event-1"]')).toBeNull();
    expect(container.querySelector('[data-schedule-event-id="wednesday"]')).toBeTruthy();
    expect(onDeleteEvent).not.toHaveBeenCalled();
    rerenderGrid({ visibleWeekdays: [3, 5, 0], viewMode: "day" });
    expect(container.querySelector('[data-schedule-event-id="event-1"]')).toBeTruthy();
  });

  it("shows, adds and toggles date-specific daily tasks in the week header", () => {
    const onCreateDailyTask = vi.fn(() => "created-task");
    const onToggleDailyTask = vi.fn();
    const monday = "2026-07-27";
    const tuesday = "2026-07-28";
    const tasks = normalizeTasks([
      { id: "monday", name: "核对材料", taskType: "daily", dueDate: monday },
      { id: "tuesday", name: "整理笔记", taskType: "daily", dueDate: tuesday, done: true, completedAt: "2026-07-29T12:00:00Z" },
      { id: "abandoned", name: "已放弃任务", taskType: "daily", dueDate: tuesday, abandonedAt: "2026-07-28T12:00:00Z" },
      { id: "long", name: "长期任务", taskType: "long", dueDate: tuesday },
    ]);
    const { container, rerenderGrid } = renderGrid({ onCreateDailyTask });
    rerenderGrid({ tasks, onToggleDailyTask });

    const mondayHeader = within(container.querySelector<HTMLElement>(`[data-day-header="${monday}"]`)!);
    const tuesdayHeader = within(container.querySelector<HTMLElement>(`[data-day-header="${tuesday}"]`)!);
    const mondayList = within(mondayHeader.getByRole("list", { name: `${monday} 任务清单` }));
    const tuesdayList = within(tuesdayHeader.getByRole("list", { name: `${tuesday} 任务清单` }));
    expect(mondayList.getByRole("checkbox", { name: "核对材料", checked: false })).toBeTruthy();
    expect(mondayList.getAllByRole("checkbox")).toHaveLength(1);
    const completedTask = tuesdayList.getByRole("checkbox", { name: "整理笔记", checked: true });
    expect(tuesdayList.getAllByRole("checkbox")).toHaveLength(1);
    fireEvent.click(completedTask);
    expect(onToggleDailyTask).toHaveBeenCalledExactlyOnceWith("tuesday");

    fireEvent.change(mondayHeader.getByRole("textbox", { name: `${monday} 任务名称` }), { target: { value: " 准备会议 " } });
    fireEvent.click(mondayHeader.getByRole("button", { name: `${monday} 添加任务` }));
    expect(onCreateDailyTask).toHaveBeenCalledExactlyOnceWith("准备会议", monday);

    rerenderGrid({ tasks, onToggleDailyTask, viewMode: "day" });
    expect(screen.queryByRole("list", { name: `${monday} 任务清单` })).toBeNull();
    expect(screen.queryByRole("textbox", { name: `${monday} 任务名称` })).toBeNull();
  });

  it("clears the selected set after hiding a date column", () => {
    const { container, rerenderGrid } = renderGrid({ events: [scheduleEvent] });
    marqueeSelectAll(container);
    expect(screen.getByText("已选 1 项")).toBeTruthy();
    rerenderGrid({ visibleWeekdays: [3] });
    expect(screen.queryByRole("button", { name: "删除所选" })).toBeNull();
    rerenderGrid({ visibleWeekdays: [1, 2, 3, 4, 5, 6, 0] });
    expect(screen.queryByText("已选 1 项")).toBeNull();
  });

  it("creates on the first visible day instead of a hidden Monday", () => {
    const { rerenderGrid } = renderGrid();
    rerenderGrid({ visibleWeekdays: [3] });
    fireEvent.click(screen.getByRole("button", { name: "新建日程" }));
    expect(within(screen.getByRole("dialog")).getByText("2026-07-29", { selector: "time" })).toBeTruthy();
  });
  it("updates only the selected recurring occurrence's notes and disables time manipulation while editing", () => {
    const onUpdateEvent = vi.fn();
    const { container } = renderGrid({ events: [{ ...scheduleEvent, notes: "旧地点", recurrence: { kind: "daily" } }], onUpdateEvent });
    fireEvent.click(screen.getAllByRole("button", { name: `编辑 ${scheduleEvent.title} 补充信息` })[0]);
    const input = screen.getByRole("textbox", { name: `修改补充信息：${scheduleEvent.title}` });
    expect(container.querySelector<HTMLDivElement>("[data-schedule-card]")!.draggable).toBe(false);
    fireEvent.change(input, { target: { value: "地点：北楼304\n提前到场" } });
    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
    expect(onUpdateEvent.mock.calls).toEqual([["event-1__2026-07-27", { notes: "地点：北楼304\n提前到场" }, { scope: "occurrence" }]]);
    expect(container.querySelector<HTMLDivElement>("[data-schedule-card]")!.draggable).toBe(true);
  });

  it.each([false, true])("sets and clears a tag from the context menu (recurring=%s)", async (recurring) => {
    const onUpdateEvent = vi.fn();
    const { container } = renderGrid({ events: [{ ...scheduleEvent, tag: "待定", recurrence: recurring ? { kind: "daily" } : undefined }], onUpdateEvent });
    const card = container.querySelector("[data-schedule-card]")!;
    fireEvent.contextMenu(card, { clientX: 120, clientY: 120 });
    fireEvent.click(screen.getByRole("button", { name: "选择标记" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "固定时间" }));
    const id = recurring ? "event-1__2026-07-27" : "event-1";
    const scope = recurring ? { scope: "occurrence" } : undefined;
    expect(onUpdateEvent).toHaveBeenLastCalledWith(id, { tag: "不可后退" }, scope);
    fireEvent.contextMenu(card, { clientX: 120, clientY: 120 });
    fireEvent.click(screen.getByRole("button", { name: "选择标记" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "无标记" }));
    expect(onUpdateEvent).toHaveBeenLastCalledWith(id, { tag: null }, scope);
  });

  it("keeps the date header and timeline horizontally aligned", () => {
    const { container } = renderGrid();
    const header = screen.getByRole("region", { name: "日程日期横向滚动" });
    const body = container.querySelectorAll<HTMLElement>(".schedule-timeline-scroll")[1];
    header.scrollLeft = 80;
    fireEvent.scroll(header);
    expect(body.scrollLeft).toBe(80);
    body.scrollLeft = 140;
    fireEvent.scroll(body);
    expect(header.scrollLeft).toBe(140);
  });

  it("disables card dragging while a title is being edited and restores it on exit", () => {
    const onUpdateEvent = vi.fn();
    const { container } = renderGrid({ events: [scheduleEvent], onUpdateEvent });
    const card = container.querySelector<HTMLDivElement>("[data-schedule-card]")!;
    fireEvent.click(screen.getByRole("button", { name: `修改 ${scheduleEvent.title} 标题` }));
    expect(card.draggable).toBe(false);
    expect((screen.getByRole("button", { name: `调整 ${scheduleEvent.title} 的结束时间` }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(screen.getByRole("textbox", { name: `修改标题：${scheduleEvent.title}` }), { key: "Escape" });
    expect(card.draggable).toBe(true);
    expect((screen.getByRole("button", { name: `调整 ${scheduleEvent.title} 的结束时间` }) as HTMLButtonElement).disabled).toBe(false);
    expect(onUpdateEvent).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: `修改 ${scheduleEvent.title} 标题` }));
    const editor = screen.getByRole("textbox", { name: `修改标题：${scheduleEvent.title}` });
    fireEvent.change(editor, { target: { value: "新标题" } });
    fireEvent.blur(editor);
    expect(card.draggable).toBe(true);
    expect(onUpdateEvent).toHaveBeenCalledExactlyOnceWith(scheduleEvent.id, { title: "新标题" }, undefined);
  });

  it("renames the selected recurring occurrence inline without resubmitting other fields", () => {
    const onUpdateEvent = vi.fn();
    renderGrid({ events: [{ ...scheduleEvent, recurrence: { kind: "daily" } }], onUpdateEvent });
    fireEvent.click(screen.getAllByRole("button", { name: `修改 ${scheduleEvent.title} 标题` })[0]);
    fireEvent.change(screen.getByRole("textbox", { name: `修改标题：${scheduleEvent.title}` }), { target: { value: "单次新标题" } });
    fireEvent.keyDown(screen.getByRole("textbox", { name: `修改标题：${scheduleEvent.title}` }), { key: "Enter" });
    expect(onUpdateEvent.mock.calls).toEqual([["event-1__2026-07-27", { title: "单次新标题" }, { scope: "occurrence" }]]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([true, false])("sets the selected completion state to %s and skips unchanged events", (completed) => {
    const action = completed ? "标记为已完成" : "标记为未完成";
    const onUpdateEvent = vi.fn();
    const events = [
      { ...scheduleEvent, title: "所选待完成", isCompleted: !completed },
      { ...scheduleEvent, id: "completed", title: "所选已完成", startHour: 11, endHour: 12, isCompleted: completed },
      { ...scheduleEvent, id: "unselected", title: "未选日程", startHour: 13, endHour: 14, isCompleted: !completed },
    ];
    const { rerenderGrid } = renderGrid({ events, onUpdateEvent });
    expect(screen.queryByRole("button", { name: action })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "打开 所选待完成 编辑窗口" }), { ctrlKey: true });
    fireEvent.click(screen.getByRole("button", { name: "打开 所选已完成 编辑窗口" }), { ctrlKey: true });
    fireEvent.click(screen.getByRole("button", { name: action }));
    expect(onUpdateEvent.mock.calls).toEqual([["event-1", { isCompleted: completed }, undefined]]);

    rerenderGrid({ events: events.map((event) => event.id === "event-1" ? { ...event, isCompleted: completed } : event) });
    expect((screen.getByRole("button", { name: action }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: action }));
    expect(onUpdateEvent).toHaveBeenCalledTimes(1);
    expect(screen.getByText("已选 2 项")).toBeTruthy();
  });

  it("completes marquee-selected overnight events once even when both segments are selected", () => {
    const onUpdateEvent = vi.fn();
    const { container } = renderGrid({ events: [
      { ...scheduleEvent, id: "overnight", startHour: 23, endHour: 2, isCompleted: false },
      { ...scheduleEvent, id: "next-day", date: "2026-07-28", startHour: 10, endHour: 11, isCompleted: false },
    ], onUpdateEvent });
    marqueeSelectAll(container);
    fireEvent.click(screen.getByRole("button", { name: "标记为已完成" }));
    expect(onUpdateEvent.mock.calls).toEqual([
      ["overnight", { isCompleted: true }, undefined],
      ["next-day", { isCompleted: true }, undefined],
    ]);
  });

  it.each([true, false])("sets only selected recurring occurrences to completed=%s", (completed) => {
    const onUpdateEvent = vi.fn();
    renderGrid({ events: [{ ...scheduleEvent, recurrence: { kind: "daily" }, isCompleted: !completed }], onUpdateEvent });
    const triggers = screen.getAllByRole("button", { name: `打开 ${scheduleEvent.title} 编辑窗口` });
    fireEvent.click(triggers[0], { ctrlKey: true });
    fireEvent.click(triggers[1], { ctrlKey: true });
    fireEvent.click(screen.getByRole("button", { name: completed ? "标记为已完成" : "标记为未完成" }));
    expect(onUpdateEvent.mock.calls).toEqual([
      ["event-1__2026-07-27", { isCompleted: completed }, { scope: "occurrence" }],
      ["event-1__2026-07-28", { isCompleted: completed }, { scope: "occurrence" }],
    ]);
  });

  it("creates multiple independent child-task time blocks directly from the weekly grid", () => {
    const board = createProjectBoard("research", "城市诊断");
    const task = board.tasks[0];
    const child = task.subtasks[0];
    child.title = "AOI 数据处理";
    child.notes = "核对坐标系";
    const onCreateEvent = vi.fn();
    const onCreateDailyTask = vi.fn(() => null);
    const { rerenderGrid } = renderGrid({ onCreateDailyTask });
    rerenderGrid({ projectBoards: [board], onCreateEvent });
    fireEvent.click(screen.getByRole("button", { name: "新建日程" }));
    let dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "选择科研与自学任务" }));
    fireEvent.click(dialog.getByRole("button", { name: `打开项目：${board.name}` }));
    fireEvent.click(dialog.getByRole("button", { name: `打开任务：${task.title}` }));
    fireEvent.change(dialog.getByLabelText("搜索子任务"), { target: { value: "AOI" } });
    fireEvent.click(within(dialog.getByRole("group", { name: "科研与自学任务选项" })).getByRole("button", { name: /AOI 数据处理/ }));
    expect((dialog.getByPlaceholderText("输入行程标题") as HTMLInputElement).value).toBe(child.title);
    expect(dialog.queryByRole("button", { name: "创建并加入当日任务" })).toBeNull();
    expect(dialog.getByRole("switch", { name: "循环行程" }).getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(dialog.getByRole("switch", { name: "本时段已完成" }));
    fireEvent.click(dialog.getByRole("button", { name: "创建行程" }));
    const first = onCreateEvent.mock.calls[0][0] as ScheduleEvent;
    expect(first).toMatchObject({ date: "2026-07-27", startHour: 9, title: child.title, notes: child.notes, category: "科研", isCompleted: true, linkedProjectTask: { boardId: board.id, taskId: task.id, subtaskId: child.id } });
    expect(first.recurrence).toBeUndefined();
    expect(child.status).toBe("todo");
    expect(onCreateDailyTask).not.toHaveBeenCalled();
    rerenderGrid({ projectBoards: [board], events: [first], onCreateEvent });
    fireEvent.click(screen.getByRole("button", { name: "新建日程" }));
    dialog = within(screen.getByRole("dialog"));
    expect(dialog.queryByRole("button", { name: "解除科研与自学任务关联" })).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "选择科研与自学任务" }));
    fireEvent.click(dialog.getByRole("button", { name: `打开项目：${board.name}` }));
    fireEvent.click(dialog.getByRole("button", { name: `打开任务：${task.title}` }));
    fireEvent.change(dialog.getByLabelText("搜索子任务"), { target: { value: "AOI" } });
    fireEvent.click(within(dialog.getByRole("group", { name: "科研与自学任务选项" })).getByRole("button", { name: /AOI 数据处理/ }));
    fireEvent.click(dialog.getByRole("button", { name: "创建行程" }));
    const second = onCreateEvent.mock.calls[1][0] as ScheduleEvent;
    expect(second.id).not.toBe(first.id);
    expect(second.linkedProjectTask).toEqual(first.linkedProjectTask);
    expect(second.isCompleted).toBe(false);
  });

  it("allows parent-task selection, preserves custom titles and clears the association", () => {
    const board = createProjectBoard("learning", "算法学习");
    const archived = { ...createProjectBoard("research", "已归档研究"), archived: true };
    const onCreateEvent = vi.fn();
    const { rerenderGrid } = renderGrid();
    rerenderGrid({ projectBoards: [board, archived], onCreateEvent });
    fireEvent.click(screen.getByRole("button", { name: "新建日程" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByPlaceholderText("输入行程标题"), { target: { value: "算法专项训练" } });
    fireEvent.click(dialog.getByRole("switch", { name: "循环行程" }));
    fireEvent.click(dialog.getByRole("button", { name: "选择科研与自学任务" }));
    const options = within(dialog.getByRole("group", { name: "科研与自学任务选项" }));
    expect(options.queryByRole("button", { name: /已归档研究/ })).toBeNull();
    fireEvent.click(options.getAllByRole("button")[0]);
    fireEvent.click(dialog.getByRole("button", { name: `打开任务：${board.tasks[0].title}` }));
    fireEvent.click(dialog.getByRole("button", { name: `选择此任务：${board.tasks[0].title}` }));
    expect((dialog.getByPlaceholderText("输入行程标题") as HTMLInputElement).value).toBe("算法专项训练");
    expect(dialog.getByRole("combobox", { name: "分类" }).textContent).toContain("学习");
    expect(dialog.getByRole("switch", { name: "循环行程" }).getAttribute("aria-checked")).toBe("false");
    fireEvent.click(dialog.getByRole("button", { name: "解除科研与自学任务关联" }));
    expect((dialog.getByPlaceholderText("输入行程标题") as HTMLInputElement).value).toBe("算法专项训练");
    fireEvent.click(dialog.getByRole("button", { name: "创建行程" }));
    expect(onCreateEvent.mock.calls[0][0].linkedProjectTask).toBeUndefined();
  });

  it("keeps the create dialog open if the selected source is deleted or archived", () => {
    const board = createProjectBoard("learning", "刷题计划");
    const onCreateEvent = vi.fn();
    const { rerenderGrid } = renderGrid();
    rerenderGrid({ projectBoards: [board], onCreateEvent });
    fireEvent.click(screen.getByRole("button", { name: "新建日程" }));
    let dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "选择科研与自学任务" }));
    fireEvent.click(within(dialog.getByRole("group", { name: "科研与自学任务选项" })).getAllByRole("button")[0]);
    fireEvent.click(dialog.getByRole("button", { name: `打开任务：${board.tasks[0].title}` }));
    fireEvent.click(dialog.getByRole("button", { name: `选择此任务：${board.tasks[0].title}` }));
    rerenderGrid({ projectBoards: [{ ...board, archived: true }], onCreateEvent });
    fireEvent.click(dialog.getByRole("button", { name: "创建行程" }));
    expect(onCreateEvent).not.toHaveBeenCalled();
    rerenderGrid({ projectBoards: [], onCreateEvent });
    dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "创建行程" }));
    expect(onCreateEvent).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("button", { name: "选择科研与自学任务" }));
    fireEvent.keyDown(dialog.getByLabelText("搜索项目"), { key: "Escape" });
    expect(dialog.queryByRole("textbox", { name: "搜索项目" })).toBeNull();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("shows the daily completion mark when only a zero-minute phantom remains unfinished", () => {
    const { container } = renderGrid({ events: [scheduleEvent, {
      ...scheduleEvent, id: "zero-minute", title: "零分钟记录", isCompleted: false,
      startHour: 20.416666666666664, endHour: 20.416666666666668,
    }] });
    expect(screen.getByRole("img", { name: "2026-07-27 全部日程已完成" })).toBeTruthy();
    expect(container.querySelector('[data-schedule-event-id="zero-minute"]')).toBeNull();
  });

  it("automatically marks only nonempty fully completed days and removes the mark on reopening", () => {
    const events = [scheduleEvent, { ...scheduleEvent, id: "pending", title: "未完成行程", startHour: 11, endHour: 12, isCompleted: false }];
    const { rerenderGrid } = renderGrid({ events });
    expect(screen.queryByRole("img", { name: "2026-07-27 全部日程已完成" })).toBeNull();

    rerenderGrid({ events: events.map((event) => ({ ...event, isCompleted: true })) });
    expect(screen.getByRole("img", { name: "2026-07-27 全部日程已完成" })).toBeTruthy();
    expect(screen.getAllByRole("img", { name: /全部日程已完成/ })).toHaveLength(1);

    rerenderGrid({ events });
    expect(screen.queryByRole("img", { name: /全部日程已完成/ })).toBeNull();
  });

  it("includes recurring occurrences and overnight continuations in daily completion", () => {
    const { rerenderGrid } = renderGrid({ events: [
      { ...scheduleEvent, date: "2026-07-26", startHour: 23, endHour: 1 },
      { ...scheduleEvent, id: "recurring", title: "循环日程", recurrence: { kind: "daily" }, isCompleted: false },
    ] });
    expect(screen.queryByRole("img", { name: "2026-07-27 全部日程已完成" })).toBeNull();
    rerenderGrid({ events: [{ ...scheduleEvent, date: "2026-07-26", startHour: 23, endHour: 1 }] });
    expect(screen.getByRole("img", { name: "2026-07-27 全部日程已完成" })).toBeTruthy();
  });

  it("moves all marquee-selected cards together and previews every landing", () => {
    const onUpdateEvent = vi.fn();
    const events = [scheduleEvent, { ...scheduleEvent, id: "second", title: "第二个行程", date: "2026-07-28", startHour: 11, endHour: 12.5 }];
    const { container } = renderGrid({ events, onUpdateEvent });
    marqueeSelectAll(container);
    const anchor = container.querySelector('[data-schedule-event-id="event-1"]')!;
    const column = container.querySelector('[data-timeline-date="2026-07-28"]')!;
    Object.defineProperty(column, "getBoundingClientRect", { value: () => ({ top: 100, height: 1728 }) });
    fireEvent.dragStart(anchor);
    fireEvent(column, new MouseEvent("dragover", { bubbles: true, cancelable: true, clientY: 100 + 10 * 72 }));
    expect(container.querySelectorAll("[data-drag-preview]")).toHaveLength(2);
    expect(screen.getByRole("status", { name: "拖动落点" }).textContent).toContain("移动 2 项");
    fireEvent(column, new MouseEvent("drop", { bubbles: true, cancelable: true, clientY: 100 + 10 * 72 }));

    expect(onUpdateEvent.mock.calls).toEqual([
      ["event-1", { date: "2026-07-28", startHour: 10, endHour: 11 }, undefined],
      ["second", { date: "2026-07-29", startHour: 12, endHour: 13.5 }, undefined],
    ]);
    expect(container.querySelectorAll("[data-drag-preview]")).toHaveLength(0);
    expect(screen.getByText("已选 2 项")).toBeTruthy();
  });

  it("moves only an unselected card and cancels group drags without saving", () => {
    const onUpdateEvent = vi.fn();
    const { container } = renderGrid({ events: [scheduleEvent, { ...scheduleEvent, id: "second", title: "第二个行程", startHour: 11, endHour: 12 }], onUpdateEvent });
    marqueeSelectAll(container);
    fireEvent.click(screen.getByRole("button", { name: "打开 第二个行程 编辑窗口" }), { ctrlKey: true });
    const second = container.querySelector('[data-schedule-event-id="second"]')!;
    const column = second.closest('[data-timeline-date]')!;
    fireEvent.dragStart(second);
    fireEvent(column, new MouseEvent("drop", { bubbles: true, cancelable: true, clientY: 13 * 72 }));
    expect(onUpdateEvent).toHaveBeenCalledTimes(1);
    expect(onUpdateEvent).toHaveBeenCalledWith("second", { date: "2026-07-27", startHour: 13, endHour: 14 }, undefined);

    onUpdateEvent.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "打开 第二个行程 编辑窗口" }), { ctrlKey: true });
    fireEvent.dragStart(second);
    fireEvent(column, new MouseEvent("dragover", { bubbles: true, cancelable: true, clientY: 13 * 72 }));
    fireEvent.dragEnd(second);
    expect(onUpdateEvent).not.toHaveBeenCalled();
    expect(container.querySelectorAll("[data-drag-preview]")).toHaveLength(0);
  });

  it("moves selected recurring occurrences independently and skips unchanged drops", () => {
    const onUpdateEvent = vi.fn();
    const { container } = renderGrid({ events: [{ ...scheduleEvent, recurrence: { kind: "daily" } }], onUpdateEvent });
    const monday = screen.getAllByRole("button", { name: `打开 ${scheduleEvent.title} 编辑窗口` })[0];
    const tuesday = screen.getAllByRole("button", { name: `打开 ${scheduleEvent.title} 编辑窗口` })[1];
    fireEvent.click(monday, { ctrlKey: true });
    fireEvent.click(tuesday, { ctrlKey: true });
    const anchor = monday.closest('[data-schedule-card]')!;
    const column = anchor.closest('[data-timeline-date]')!;
    fireEvent.dragStart(anchor);
    fireEvent(column, new MouseEvent("drop", { bubbles: true, cancelable: true, clientY: 9 * 72 }));
    expect(onUpdateEvent).not.toHaveBeenCalled();
    fireEvent.dragStart(anchor);
    fireEvent(column, new MouseEvent("drop", { bubbles: true, cancelable: true, clientY: 10 * 72 }));
    expect(onUpdateEvent.mock.calls).toEqual([
      ["event-1__2026-07-27", { date: "2026-07-27", startHour: 10, endHour: 11 }, { scope: "occurrence" }],
      ["event-1__2026-07-28", { date: "2026-07-28", startHour: 10, endHour: 11 }, { scope: "occurrence" }],
    ]);
    expect(container.querySelectorAll("[data-drag-preview]")).toHaveLength(0);
  });

  it("keeps overlapping group previews in separate lanes and lets Escape clear selection", () => {
    const onUpdateEvent = vi.fn();
    const { container } = renderGrid({ events: [scheduleEvent, { ...scheduleEvent, id: "second", title: "并行行程" }], onUpdateEvent });
    marqueeSelectAll(container);
    const anchor = container.querySelector('[data-schedule-card]')!;
    fireEvent.dragStart(anchor);
    const previews = container.querySelectorAll<HTMLElement>("[data-drag-preview]");
    expect(previews).toHaveLength(2);
    expect(previews[0].style.left).not.toBe(previews[1].style.left);
    expect(screen.queryByText(/个并行/)).toBeNull();
    fireEvent.keyDown(screen.getByRole("region", { name: "全天日程时间网格" }), { key: "Escape" });
    expect(screen.queryByText("已选 2 项")).toBeNull();
    expect(container.querySelectorAll("[data-drag-preview]")).toHaveLength(0);
    expect(onUpdateEvent).not.toHaveBeenCalled();
  });

  it("does not leave invisible selections after occurrences detach or events leave the week", () => {
    const { container, rerenderGrid } = renderGrid({ events: [scheduleEvent] });
    marqueeSelectAll(container);
    rerenderGrid({ events: [{ ...scheduleEvent, id: "detached", date: "2026-08-10" }] });
    expect(screen.queryByText("已选 1 项")).toBeNull();
    expect(screen.queryByRole("button", { name: "删除所选" })).toBeNull();
  });

  it("shows saved fitness and exercise overrides in the same color after reload", () => {
    localStorage.setItem("schedule-user-categories", JSON.stringify([
      { id: "fitness-old", name: "健身", color: "bg-lime-50 border-lime-200 text-lime-950", hex: "#a3e635", sortOrder: 0 },
      { id: "exercise-old", name: "运动", color: "bg-emerald-50 border-emerald-400 text-emerald-950", hex: "#059669", sortOrder: 1 },
    ]));
    renderGrid({ events: [
      { ...scheduleEvent, id: "fitness", title: "健身测试", category: "健身", isCompleted: false },
      { ...scheduleEvent, id: "exercise", title: "运动测试", category: "运动", startHour: 10, endHour: 11, isCompleted: false },
    ] });
    const fitness = screen.getByRole("button", { name: "打开 健身测试 编辑窗口" }).closest<HTMLElement>("[data-schedule-card]")!;
    const exercise = screen.getByRole("button", { name: "打开 运动测试 编辑窗口" }).closest<HTMLElement>("[data-schedule-card]")!;
    expect(fitness.style.backgroundColor).toBe(exercise.style.backgroundColor);
    expect(fitness.style.backgroundColor).not.toBe("");
    expect(JSON.parse(localStorage.getItem("schedule-user-categories")!).filter((item: { name: string }) => ["健身", "运动"].includes(item.name)).every((item: { hex: string; paletteVersion: number }) => item.hex === "#16a34a" && item.paletteVersion === 2)).toBe(true);
  });

  it("drops inside a 45-minute grid slot at the pointer time rather than the slot start", () => {
    const onUpdateEvent = vi.fn();
    const { container, rerenderGrid } = renderGrid({ events: [{ ...scheduleEvent, startHour: 6.75, endHour: 7 }], onUpdateEvent });
    rerenderGrid({ timeGranularity: "45-15" });
    const slot = container.querySelector('[data-timeline-date="2026-07-27"] > .grid')!.children[12] as HTMLElement;
    Object.defineProperty(slot.closest('[data-timeline-date]')!, "getBoundingClientRect", { value: () => ({ top: 100 - 6 * 72 }) });
    fireEvent.dragStart(container.querySelector('[data-schedule-card]')!);
    fireEvent(slot, new MouseEvent("drop", { bubbles: true, cancelable: true, clientY: 136 }));
    expect(onUpdateEvent).toHaveBeenCalledWith(scheduleEvent.id, expect.objectContaining({ date: "2026-07-27", startHour: 6.5, endHour: 6.75 }), undefined);
  });
  it("ignores legacy buffers in the calendar and editor while preserving event times", () => {
    const onUpdateEvent = vi.fn();
    const legacyEvent = { ...scheduleEvent, bufferBeforeMinutes: 20, bufferAfterMinutes: 15, bufferBeforeName: "去羽毛球场", bufferAfterName: "回实验室" };
    const { container } = renderGrid({ events: [legacyEvent], onUpdateEvent });
    expect(container.querySelectorAll('[data-testid="event-buffer"]')).toHaveLength(0);
    fireEvent.click(screen.getAllByRole("button", { name: `打开 ${scheduleEvent.title} 编辑窗口` })[0]);
    const editor = within(screen.getByRole("dialog"));
    expect(editor.queryByLabelText("提前准备")).toBeNull();
    expect(editor.queryByLabelText("事件前缓冲名称")).toBeNull();
    fireEvent.click(editor.getByRole("button", { name: "保存修改" }));
    expect(onUpdateEvent).toHaveBeenCalledWith(scheduleEvent.id, expect.objectContaining({ startHour: scheduleEvent.startHour, endHour: scheduleEvent.endHour }));
    expect(onUpdateEvent.mock.calls[0][1]).not.toHaveProperty("bufferBeforeMinutes");
  });
  it("edits a multi-day start date while keeping its end fixed", () => {
    const onUpdateEvent = vi.fn();
    renderGrid({ events: [{ ...scheduleEvent, endDate: "2026-07-30", startHour: 9, endHour: 10 }], onUpdateEvent });
    fireEvent.click(screen.getAllByRole("button", { name: `打开 ${scheduleEvent.title} 编辑窗口` })[0]);
    fireEvent.change(screen.getByLabelText("编辑行程开始日期"), { target: { value: "2026-07-29" } });
    fireEvent.click(screen.getByRole("button", { name: "保存修改" }));
    expect(onUpdateEvent).toHaveBeenCalledWith(scheduleEvent.id, expect.objectContaining({ date: "2026-07-29", endDate: "2026-07-30", startHour: 9, endHour: 10 }));
  });
  it("accepts moving a multi-day event onto its own later segment at the pointer time", () => {
    const onUpdateEvent = vi.fn();
    const { container } = renderGrid({ events: [{ ...scheduleEvent, endDate: "2026-07-30", startHour: 9, endHour: 10 }], onUpdateEvent });
    const cards = container.querySelectorAll("[data-schedule-card]");
    Object.defineProperty(cards[1], "getBoundingClientRect", { value: () => ({ top: 0, height: 1728 }) });
    fireEvent.dragStart(cards[0]);
    expect(fireEvent.dragOver(cards[1], { clientY: 720 })).toBe(false);
    fireEvent(cards[1], new MouseEvent("drop", { bubbles: true, cancelable: true, clientY: 720 }));
    expect(onUpdateEvent).toHaveBeenCalledWith(scheduleEvent.id, expect.objectContaining({ date: "2026-07-28", startHour: 10, endDate: "2026-07-31", endHour: 11 }));
  });
  it("can shorten a multi-day event to its final day and rejects a start after its end", () => {
    const onUpdateEvent = vi.fn();
    renderGrid({ events: [{ ...scheduleEvent, endDate: "2026-07-30", startHour: 9, endHour: 10 }], onUpdateEvent });
    fireEvent.click(screen.getAllByRole("button", { name: `打开 ${scheduleEvent.title} 编辑窗口` })[0]);
    const editor = within(screen.getByRole("dialog"));
    fireEvent.change(editor.getByLabelText("编辑行程开始日期"), { target: { value: "2026-07-31" } });
    fireEvent.click(editor.getByRole("button", { name: "保存修改" }));
    expect(onUpdateEvent).not.toHaveBeenCalled();
    fireEvent.change(editor.getByLabelText("编辑行程开始日期"), { target: { value: "" } });
    fireEvent.change(editor.getByLabelText("编辑行程结束日期"), { target: { value: "" } });
    fireEvent.click(editor.getByRole("button", { name: "保存修改" }));
    expect(onUpdateEvent).not.toHaveBeenCalled();
    fireEvent.change(editor.getByLabelText("编辑行程结束日期"), { target: { value: "2026-07-30" } });
    fireEvent.change(editor.getByLabelText("编辑行程开始日期"), { target: { value: "2026-07-30" } });
    fireEvent.click(editor.getByRole("button", { name: "保存修改" }));
    expect(onUpdateEvent).toHaveBeenCalledWith(scheduleEvent.id, expect.objectContaining({ date: "2026-07-30", endDate: undefined, startHour: 9, endHour: 10 }));
  });
  it("resizes a multi-day start into a later date without moving its end", () => {
    const onUpdateEvent = vi.fn();
    const { container } = renderGrid({ events: [{ ...scheduleEvent, endDate: "2026-07-30", startHour: 9, endHour: 10 }], onUpdateEvent });
    const columns = container.querySelectorAll("[data-timeline-date]");
    columns.forEach((column, i) => Object.defineProperty(column, "getBoundingClientRect", { value: () => ({ left: i * 100, right: (i + 1) * 100, top: 0, width: 100 }) }));
    fireEvent.mouseDown(screen.getByRole("button", { name: `调整 ${scheduleEvent.title} 的开始时间` }), { clientX: 50, clientY: 648 });
    fireEvent.mouseMove(window, { clientX: 250, clientY: 720 });
    fireEvent.mouseUp(window);
    expect(onUpdateEvent).toHaveBeenCalledWith(scheduleEvent.id, { date: "2026-07-29", startHour: 10, endDate: "2026-07-30", endHour: 10 }, undefined);
  });
  it("persists a custom quick-template order", () => {
    localStorage.setItem("schedule-event-templates-v1", JSON.stringify([{ id: "walk", title: "散步", category: "休息", notes: "", requirements: [], tag: null }]));
    const { container } = renderGrid();
    const slot = Array.from(container.querySelectorAll("button")).find((button) => button.getAttribute("aria-label")?.endsWith("新建日程"));
    fireEvent.click(slot!);
    fireEvent.dragStart(screen.getByRole("button", { name: "快捷填写：散步" }));
    fireEvent.drop(screen.getByRole("button", { name: "快捷填写：休息" }));
    expect(JSON.parse(localStorage.getItem("schedule-event-templates-v1")!).map((item: { title: string }) => item.title)).toEqual(["散步", "休息"]);
  });
  it("moves a multi-day event without requiring an empty multi-day slot", () => {
    const onUpdateEvent = vi.fn();
    const { container } = renderGrid({ events: [{ ...scheduleEvent, endDate: "2026-07-30", startHour: 9, endHour: 10 }], onUpdateEvent });
    const card = container.querySelector("[data-schedule-card]");
    const slot = Array.from(container.querySelectorAll("button")).find((button) => button.getAttribute("aria-label")?.endsWith("新建日程"));
    fireEvent.dragStart(card!);
    fireEvent(slot!, new MouseEvent("drop", { bubbles: true, cancelable: true, clientY: 0 }));
    expect(onUpdateEvent).toHaveBeenCalledWith(scheduleEvent.id, { date: "2026-07-27", endDate: "2026-07-30", startHour: 0, endHour: 1 });
  });
  it("resizes only the outer boundaries of a multi-day event", () => {
    const onUpdateEvent = vi.fn();
    renderGrid({ events: [{ ...scheduleEvent, endDate: "2026-07-30", startHour: 9, endHour: 10 }], onUpdateEvent });
    expect(screen.getAllByRole("button", { name: `调整 ${scheduleEvent.title} 的开始时间` })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: `调整 ${scheduleEvent.title} 的结束时间` })).toHaveLength(1);
    fireEvent.mouseDown(screen.getByRole("button", { name: `调整 ${scheduleEvent.title} 的结束时间` }), { clientY: 100 });
    fireEvent.mouseMove(window, { clientY: 136 });
    fireEvent.mouseUp(window);
    expect(onUpdateEvent).toHaveBeenCalledWith(scheduleEvent.id, { startHour: 9, endHour: 10.5, endDate: "2026-07-30" }, undefined);
  });
  it("creates a multi-day event at the occupied card time without shifting it", () => {
    const { rerenderGrid } = renderGrid({ events: [scheduleEvent] });
    const onCreateEvent = vi.fn();
    rerenderGrid({ onCreateEvent });
    fireEvent.click(screen.getByRole("button", { name: `在 ${scheduleEvent.title} 同时段新建行程` }));
    fireEvent.change(screen.getByPlaceholderText("输入行程标题"), { target: { value: "连续出差" } });
    fireEvent.change(screen.getByLabelText("新建行程结束日期"), { target: { value: "2026-07-30" } });
    fireEvent.click(screen.getByRole("button", { name: "创建行程" }));
    expect(onCreateEvent).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-07-27", endDate: "2026-07-30", startHour: 9, title: "连续出差" }));
  });
  it("edits and restores the appearance of the built-in sleep category", () => {
    renderGrid();
    fireEvent.click(screen.getByRole("button", { name: "分类管理" }));
    fireEvent.click(screen.getAllByTitle("编辑分类")[0]);
    fireEvent.change(screen.getByLabelText("分类 HEX 颜色"), { target: { value: "#123456" } });
    fireEvent.click(screen.getByRole("button", { name: "图标 coffee" }));
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    const stored = JSON.parse(localStorage.getItem("schedule-user-categories")!);
    expect(stored.find((item: { name: string }) => item.name === "睡眠")).toMatchObject({ hex: "#123456", icon: "coffee" });
    fireEvent.click(screen.getAllByTitle("编辑分类")[0]);
    fireEvent.click(screen.getByRole("button", { name: "恢复默认" }));
    expect((screen.getByLabelText("分类 HEX 颜色") as HTMLInputElement).value).toBe("#475569");
    expect(screen.getByRole("button", { name: "图标 moon" }).getAttribute("aria-pressed")).toBe("true");
  }, 15000);

  it("keeps the context menu focused and can link an event to a daily task", () => {
    const onCreateDailyTask = vi.fn<WeeklyTimeGridProps["onCreateDailyTask"]>(() => "task-1");
    const onUpdateEvent = vi.fn<WeeklyTimeGridProps["onUpdateEvent"]>();
    renderGrid({
      events: [{ ...scheduleEvent, isCompleted: false }],
      onCreateDailyTask,
      onUpdateEvent,
    });

    const card = screen.getByText("完成态行程").closest<HTMLElement>("[data-schedule-card]");
    expect(card).toBeTruthy();
    fireEvent.contextMenu(card!, { clientX: 120, clientY: 120 });

    expect(screen.queryByText("问 AI 分析该行程")).toBeNull();
    expect(screen.queryByText("标记为待定")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "加入日常任务" }));

    expect(onCreateDailyTask).toHaveBeenCalledWith("完成态行程", "2026-07-27");
    expect(onUpdateEvent).toHaveBeenCalledWith(
      "event-1",
      { linkedDailyTaskId: "task-1", isCompleted: false },
      undefined,
    );
  });

  it("keeps a simple blank-cell press available for creating an event", () => {
    const { container } = renderGrid();
    const emptySlot = Array.from(container.querySelectorAll("button")).find(
      (button) => button.getAttribute("aria-label")?.endsWith("新建日程"),
    );
    const timeline = emptySlot?.closest<HTMLDivElement>(".relative.grid");
    expect(emptySlot).toBeTruthy();
    expect(timeline).toBeTruthy();
    const setPointerCapture = vi.fn();
    Object.defineProperties(timeline!, {
      getBoundingClientRect: {
        value: () => ({ left: 0, top: 0, right: 1000, bottom: 2000, width: 1000, height: 2000 }),
      },
      setPointerCapture: { value: setPointerCapture },
      hasPointerCapture: { value: vi.fn(() => false) },
      releasePointerCapture: { value: vi.fn() },
    });

    fireEvent.pointerDown(emptySlot!, { pointerId: 1, button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(timeline!, { pointerId: 1, buttons: 1, clientX: 103, clientY: 104 });
    fireEvent.pointerUp(emptySlot!, { pointerId: 1, button: 0, clientX: 100, clientY: 100 });
    fireEvent.click(emptySlot!);

    expect(setPointerCapture).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("clears a pending marquee when the pointer leaves before dragging", () => {
    const { container } = renderGrid();
    const emptySlot = Array.from(container.querySelectorAll("button")).find(
      (button) => button.getAttribute("aria-label")?.endsWith("新建日程"),
    );
    const timeline = emptySlot?.closest<HTMLDivElement>(".relative.grid");
    expect(emptySlot).toBeTruthy();
    expect(timeline).toBeTruthy();
    const setPointerCapture = vi.fn();
    Object.defineProperties(timeline!, {
      getBoundingClientRect: {
        value: () => ({ left: 0, top: 0, right: 1000, bottom: 2000, width: 1000, height: 2000 }),
      },
      setPointerCapture: { value: setPointerCapture },
    });

    fireEvent.pointerDown(emptySlot!, { pointerId: 1, button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerLeave(timeline!, { pointerId: 1, buttons: 1, clientX: 102, clientY: 102 });
    fireEvent.pointerMove(timeline!, { pointerId: 1, buttons: 0, clientX: 200, clientY: 200 });

    expect(setPointerCapture).not.toHaveBeenCalled();
  });

  it("identifies completed cards without obscuring the title", () => {
    renderGrid({ events: [scheduleEvent] });

    const title = screen.getByText("完成态行程");
    expect(title.className).not.toContain("line-through");
    const card = title.closest("[data-schedule-card]");
    expect(card?.querySelector('[aria-label="已完成"]')).toBeTruthy();
  });

  it("uses the same title font size for short and long events", () => {
    renderGrid({
      events: [
        {
          ...scheduleEvent,
          id: "short-title-event",
          title: "短行程标题",
          startHour: 9,
          endHour: 9.25,
        },
        {
          ...scheduleEvent,
          id: "long-title-event",
          title: "长行程标题",
          startHour: 10,
          endHour: 12,
        },
      ],
    });

    const shortTitle = screen.getByText("短行程标题");
    const longTitle = screen.getByText("长行程标题");
    expect(shortTitle.className).toContain("text-xs");
    expect(longTitle.className).toContain("text-xs");
  });

  it("commits an end-time resize after dragging the bottom edge", () => {
    const onUpdateEvent = vi.fn();
    renderGrid({ events: [{ ...scheduleEvent, isCompleted: false }], onUpdateEvent });

    fireEvent.mouseDown(screen.getByRole("button", { name: "调整 完成态行程 的结束时间" }), {
      clientY: 100,
    });
    fireEvent.mouseMove(window, { clientY: 136 });
    fireEvent.mouseUp(window);

    expect(onUpdateEvent).toHaveBeenCalledWith(
      "event-1",
      expect.objectContaining({ startHour: 9, endHour: 10.5 }),
      undefined,
    );
  });

  it("drags a single recurring occurrence without changing the whole series", () => {
    const onUpdateEvent = vi.fn<WeeklyTimeGridProps["onUpdateEvent"]>();
    const { container } = renderGrid({
      events: [
        {
          ...scheduleEvent,
          id: "recurring-event",
          title: "循环锻炼",
          isCompleted: false,
          recurrence: { kind: "daily" },
          exceptionDates: [],
          recurrenceOverrides: {},
        },
      ],
      onUpdateEvent,
    });

    const card = screen.getAllByText("循环锻炼")[0].closest<HTMLElement>("[data-schedule-card]");
    const targetSlot = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(
      (button) => button.getAttribute("aria-label")?.endsWith("新建日程"),
    );
    expect(card).toBeTruthy();
    expect(targetSlot).toBeTruthy();
    expect(card!.draggable).toBe(true);

    fireEvent.dragStart(card!);
    fireEvent(targetSlot!, new MouseEvent("drop", { bubbles: true, cancelable: true, clientY: 0 }));

    expect(onUpdateEvent).toHaveBeenCalledWith(
      "recurring-event__2026-07-27",
      {
        date: "2026-07-27",
        startHour: 0,
        endHour: 1,
      },
      { scope: "occurrence" },
    );
  });

  it("edits the selected recurring day forward with a compact scope control", () => {
    const onUpdateEvent = vi.fn<WeeklyTimeGridProps["onUpdateEvent"]>();
    renderGrid({
      events: [
        {
          ...scheduleEvent,
          id: "recurring-edit-event",
          date: "2026-07-27",
          title: "循环编辑",
          isCompleted: false,
          recurrence: { kind: "daily" },
          exceptionDates: [],
          recurrenceOverrides: {},
        },
      ],
      onUpdateEvent,
    });

    fireEvent.click(screen.getAllByRole("button", { name: "打开 循环编辑 编辑窗口" })[0]);
    const editor = within(screen.getByRole("dialog"));
    fireEvent.click(editor.getByRole("button", { name: /循环行程设置/ }));

    expect(editor.queryByText(/当前日期/)).toBeNull();
    expect(editor.queryByText(/修改时间、标题等时/)).toBeNull();
    fireEvent.click(editor.getByRole("button", { name: "当天及未来" }));
    fireEvent.change(editor.getByLabelText("标题"), { target: { value: "未来循环编辑" } });
    fireEvent.click(editor.getByRole("button", { name: "保存修改" }));

    expect(onUpdateEvent).toHaveBeenCalledWith(
      "recurring-edit-event__2026-07-27",
      expect.objectContaining({ title: "未来循环编辑" }),
      { scope: "future" },
    );
  });

  it.each([
    ["设定结束日期", "2026-08-02", "future", "2026-08-03"],
    ["设为不限期", "", "future", null],
    ["保存单次时忽略结束日期草稿", "2026-08-02", "occurrence", undefined],
  ] as const)("%s时应用正确的循环结束范围", (_label, newEndDate, scope, expectedCutoff) => {
    const onUpdateEvent = vi.fn<WeeklyTimeGridProps["onUpdateEvent"]>();
    renderGrid({
      events: [{ ...scheduleEvent, recurrence: { kind: "daily" }, recurrenceEndExclusive: "2026-08-05" }],
      onUpdateEvent,
    });

    fireEvent.click(screen.getAllByRole("button", { name: `打开 ${scheduleEvent.title} 编辑窗口` })[1]);
    const editor = within(screen.getByRole("dialog"));
    fireEvent.click(editor.getByRole("button", { name: /循环行程设置/ }));
    const endDate = editor.getByLabelText<HTMLInputElement>("循环结束日期");
    expect(endDate.value).toBe("2026-08-04");
    expect(endDate.disabled).toBe(true);

    fireEvent.click(editor.getByRole("button", { name: "当天及未来" }));
    fireEvent.change(endDate, { target: { value: "2026-07-27" } });
    fireEvent.click(editor.getByRole("button", { name: "保存修改" }));
    expect(onUpdateEvent).not.toHaveBeenCalled();

    if (newEndDate) fireEvent.change(endDate, { target: { value: newEndDate } });
    else fireEvent.click(editor.getByRole("button", { name: "设为不限期" }));
    if (scope === "occurrence") fireEvent.click(editor.getByRole("button", { name: "仅此日" }));
    fireEvent.click(editor.getByRole("button", { name: "保存修改" }));
    expect(onUpdateEvent).toHaveBeenCalledTimes(1);
    const [id, patch, options] = onUpdateEvent.mock.calls[0];
    expect(id).toBe("event-1__2026-07-28");
    expect(options).toEqual({ scope });
    if (expectedCutoff === undefined) expect(patch).not.toHaveProperty("recurrenceEndExclusive");
    else expect(patch.recurrenceEndExclusive).toBe(expectedCutoff);
  });

  it("retains the occurrence date when giving a recurring event an explicit multi-day end", () => {
    const onUpdateEvent = vi.fn<WeeklyTimeGridProps["onUpdateEvent"]>();
    renderGrid({ events: [{ ...scheduleEvent, id: "sleep", title: "跨日行程", date: "2026-07-27", startHour: 22, endHour: 6, recurrence: { kind: "daily" } }], onUpdateEvent });
    fireEvent.click(screen.getAllByRole("button", { name: "打开 跨日行程 编辑窗口" })[0]);
    fireEvent.change(screen.getByLabelText("编辑行程结束日期"), { target: { value: "2026-07-29" } });
    fireEvent.click(screen.getByRole("button", { name: "保存修改" }));
    expect(onUpdateEvent).toHaveBeenCalledWith("sleep__2026-07-27", expect.objectContaining({ date: "2026-07-27", endDate: "2026-07-29" }), { scope: "occurrence" });
  });

  it("ends a future series after the requested count from the selected occurrence, including a date shift", () => {
    const onUpdateEvent = vi.fn<WeeklyTimeGridProps["onUpdateEvent"]>();
    const series: ScheduleEvent = {
      ...scheduleEvent,
      recurrence: { kind: "weekly", weekdays: [1, 2] },
      exceptionDates: ["2026-08-03"],
      recurrenceEndExclusive: "2026-08-04",
    };
    renderGrid({ events: [series], onUpdateEvent });

    fireEvent.click(screen.getAllByRole("button", { name: `打开 ${series.title} 编辑窗口` })[1]);
    const editor = within(screen.getByRole("dialog"));
    fireEvent.click(editor.getByRole("button", { name: /循环行程设置/ }));
    fireEvent.click(editor.getByRole("button", { name: "当天及未来" }));
    fireEvent.click(editor.getByRole("button", { name: "按次数" }));
    fireEvent.change(editor.getByRole("spinbutton", { name: "重复次数" }), { target: { value: "3" } });
    expect(editor.getByText(/最后一次在 2026-08-10/)).toBeTruthy();

    fireEvent.change(editor.getByLabelText("编辑行程开始日期"), { target: { value: "2026-07-29" } });
    fireEvent.change(editor.getByLabelText("编辑行程结束日期"), { target: { value: "2026-07-29" } });
    expect(editor.getByText(/最后一次在 2026-08-11/)).toBeTruthy();
    fireEvent.click(editor.getByRole("button", { name: "保存修改" }));

    expect(onUpdateEvent).toHaveBeenCalledExactlyOnceWith(
      "event-1__2026-07-28",
      expect.objectContaining({ date: "2026-07-29", recurrenceEndExclusive: "2026-08-12" }),
      { scope: "future" },
    );
    const [occurrenceId, patch] = onUpdateEvent.mock.calls[0];
    const next = updateRecurrenceFuture([series], occurrenceId, patch, "future-course");
    expect(expandScheduleEvents(next, "2026-07-27", "2026-08-19").map(({ date }) => date)).toEqual([
      "2026-07-27", "2026-07-29", "2026-08-05", "2026-08-11",
    ]);
  });

  it("moves an overnight recurring occurrence to the following morning", () => {
    const onUpdateEvent = vi.fn<WeeklyTimeGridProps["onUpdateEvent"]>();
    renderGrid({ events: [{ ...scheduleEvent, id: "sleep", title: "睡眠", date: "2026-07-27", startHour: 22, endHour: 6, recurrence: { kind: "daily" } }], onUpdateEvent });
    fireEvent.click(screen.getAllByRole("button", { name: "打开 睡眠 编辑窗口" })[0]);
    const editor = within(screen.getByRole("dialog"));
    expect((editor.getByLabelText("编辑行程结束日期") as HTMLInputElement).value).toBe("2026-07-28");
    fireEvent.change(editor.getByLabelText("编辑行程开始日期"), { target: { value: "2026-07-28" } });
    const startSelect = within(editor.getByRole("group", { name: "开始时间" })).getByRole("combobox", { name: "小时" });
    fireEvent.click(startSelect);
    const startOption = within(document.getElementById(startSelect.getAttribute("aria-controls")!)!).getByRole("option", { name: "02" });
    fireEvent.mouseMove(startOption); fireEvent.click(startOption);
    expect(startSelect.textContent).toContain("02");
    const endSelect = within(editor.getByRole("group", { name: "结束时间" })).getByRole("combobox", { name: "小时" });
    fireEvent.click(endSelect);
    const endOption = within(document.getElementById(endSelect.getAttribute("aria-controls")!)!).getByRole("option", { name: "08" });
    fireEvent.mouseMove(endOption); fireEvent.click(endOption);
    expect(endSelect.textContent).toContain("08");
    fireEvent.click(editor.getByRole("button", { name: "保存修改" }));
    expect(onUpdateEvent).toHaveBeenCalledWith("sleep__2026-07-27", expect.objectContaining({ date: "2026-07-28", startHour: 2, endHour: 8 }), { scope: "occurrence" });
  });

  it("folds edit details and defaults every recurring edit to the selected day", () => {
    const onUpdateEvent = vi.fn<WeeklyTimeGridProps["onUpdateEvent"]>();
    window.localStorage.setItem("recurrence-edit-scope", "future");
    renderGrid({
      events: [
        {
          ...scheduleEvent,
          id: "recurring-default-scope-event",
          date: "2026-07-27",
          title: "默认仅此日",
          notes: "已有备注",
          requirements: ["已有物品"],
          isCompleted: false,
          recurrence: { kind: "daily" },
          exceptionDates: [],
          recurrenceOverrides: {},
        },
      ],
      onUpdateEvent,
    });

    fireEvent.click(screen.getAllByRole("button", { name: "打开 默认仅此日 编辑窗口" })[0]);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByLabelText("备注")).toBeNull();

    fireEvent.click(within(dialog).getByRole("button", { name: "补充信息" }));
    expect((within(dialog).getByLabelText("备注") as HTMLTextAreaElement).value).toBe("已有备注");
    expect((within(dialog).getByLabelText("所需物品/准备事项") as HTMLTextAreaElement).value).toBe("已有物品");

    fireEvent.change(within(dialog).getByLabelText("标题"), { target: { value: "仅修改今天" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "保存修改" }));

    expect(onUpdateEvent).toHaveBeenCalledWith(
      "recurring-default-scope-event__2026-07-27",
      expect.objectContaining({ title: "仅修改今天" }),
      { scope: "occurrence" },
    );
  });

  it("drops a short event at the pointer time inside an occupied card", () => {
    const onUpdateEvent = vi.fn<WeeklyTimeGridProps["onUpdateEvent"]>();
    renderGrid({
      events: [
        {
          ...scheduleEvent,
          id: "occupied-event",
          title: "九点事项",
          startHour: 6,
          endHour: 6.75,
          isCompleted: false,
        },
        {
          ...scheduleEvent,
          id: "dragged-event",
          title: "待移动的十五分钟事件",
          startHour: 10,
          endHour: 10.25,
          isCompleted: false,
        },
      ],
      onUpdateEvent,
    });

    const draggedCard = screen
      .getByText("待移动的十五分钟事件")
      .closest<HTMLElement>("[data-schedule-card]");
    const occupiedCard = screen
      .getByText("九点事项")
      .closest<HTMLElement>("[data-schedule-card]");
    expect(draggedCard).toBeTruthy();
    expect(occupiedCard).toBeTruthy();
    Object.defineProperty(occupiedCard!, "getBoundingClientRect", { value: () => ({ top: 100, height: 54 }) });
    Object.defineProperty(occupiedCard!.closest('[data-timeline-date]')!, "getBoundingClientRect", { value: () => ({ top: 100 - 6 * 72 }) });

    fireEvent.dragStart(draggedCard!);
    fireEvent.dragOver(occupiedCard!);
    fireEvent(occupiedCard!, new MouseEvent("drop", { bubbles: true, cancelable: true, clientY: 136 }));

    expect(onUpdateEvent).toHaveBeenCalledWith(
      "dragged-event",
      {
        date: "2026-07-27",
        startHour: 6.5,
        endHour: 6.75,
      },
      undefined,
    );
  });

  it("preserves the pointer grab offset when moving a card", () => {
    const onUpdateEvent = vi.fn();
    const { container } = renderGrid({ events: [{ ...scheduleEvent, startHour: 9, endHour: 10.5 }], onUpdateEvent });
    const card = container.querySelector('[data-schedule-card]')!;
    const column = card.closest('[data-timeline-date]')!;
    Object.defineProperty(column, "getBoundingClientRect", { value: () => ({ top: -400, height: 1728 }) });
    fireEvent(card, new MouseEvent("pointerdown", { bubbles: true, button: 0, clientY: -400 + 9.75 * 72 }));
    fireEvent(card, new MouseEvent("dragstart", { bubbles: true, clientY: -400 + 9.85 * 72 }));
    fireEvent(column.firstElementChild!.children[10], new MouseEvent("drop", { bubbles: true, cancelable: true, clientY: -400 + 10.75 * 72 }));
    expect(onUpdateEvent).toHaveBeenCalledWith(scheduleEvent.id, { date: "2026-07-27", startHour: 10, endHour: 11.5 }, undefined);
  });

  it("moves an overnight event by its continuation without changing its duration", () => {
    const onUpdateEvent = vi.fn();
    const { container } = renderGrid({ events: [{ ...scheduleEvent, startHour: 23, endHour: 2 }], onUpdateEvent });
    const card = container.querySelector('[data-timeline-date="2026-07-28"] [data-schedule-card]')!;
    const column = card.closest('[data-timeline-date]')!;
    Object.defineProperty(column, "getBoundingClientRect", { value: () => ({ top: 100, height: 1728 }) });
    fireEvent(card, new MouseEvent("pointerdown", { bubbles: true, button: 0, clientY: 136 }));
    fireEvent.dragStart(card);
    fireEvent(column.firstElementChild!.children[1], new MouseEvent("drop", { bubbles: true, cancelable: true, clientY: 208 }));
    expect(onUpdateEvent).toHaveBeenCalledWith(scheduleEvent.id, { date: "2026-07-28", startHour: 0, endHour: 3 }, undefined);
  });

  it("shows the snapped landing time and clears the preview when dragging is cancelled", () => {
    const { container } = renderGrid({ events: [{ ...scheduleEvent, startHour: 9, endHour: 10.5 }] });
    const card = container.querySelector('[data-schedule-card]')!;
    const column = card.closest('[data-timeline-date]')!;
    Object.defineProperty(column, "getBoundingClientRect", { value: () => ({ top: 100, height: 1728 }) });
    fireEvent(card, new MouseEvent("pointerdown", { bubbles: true, button: 0, clientY: 100 + 9.75 * 72 }));
    fireEvent.dragStart(card);
    fireEvent(column.firstElementChild!.children[10], new MouseEvent("dragover", { bubbles: true, cancelable: true, clientY: 100 + 10.75 * 72 }));
    expect(screen.getByRole("status", { name: "拖动落点" }).textContent).toContain("10:00 - 11:30");
    fireEvent.dragEnd(card);
    expect(screen.queryByRole("status", { name: "拖动落点" })).toBeNull();
  });

  it("keeps the selected date even when the rest of the day is occupied", () => {
    const onUpdateEvent = vi.fn();
    const { container } = renderGrid({ events: [
      { ...scheduleEvent, id: "blocked", startHour: 6, endHour: 24 },
      { ...scheduleEvent, id: "dragged", startHour: 1, endHour: 2 },
    ], onUpdateEvent });
    const cards = container.querySelectorAll("[data-schedule-card]");
    const target = Array.from(cards).find((card) => card.getAttribute("data-schedule-event-id") === "blocked")!;
    const source = Array.from(cards).find((card) => card.getAttribute("data-schedule-event-id") === "dragged")!;
    Object.defineProperty(target.closest('[data-timeline-date]')!, "getBoundingClientRect", { value: () => ({ top: 100 - 6 * 72 }) });
    fireEvent.dragStart(source);
    fireEvent(target, new MouseEvent("drop", { bubbles: true, cancelable: true, clientY: 172 }));
    expect(onUpdateEvent).toHaveBeenCalledWith("dragged", { date: "2026-07-27", startHour: 7, endHour: 8 }, undefined);
  });

  it("snaps occupied-card drops against the timeline rather than the inset card edge", () => {
    const onUpdateEvent = vi.fn();
    const { container } = renderGrid({ events: [
      { ...scheduleEvent, id: "occupied", startHour: 6, endHour: 7 },
      { ...scheduleEvent, id: "rest", startHour: 8, endHour: 8.25 },
    ], onUpdateEvent });
    const target = container.querySelector('[data-schedule-event-id="occupied"]')!;
    Object.defineProperty(target, "getBoundingClientRect", { value: () => ({ top: 103 }) });
    Object.defineProperty(target.closest('[data-timeline-date]')!, "getBoundingClientRect", { value: () => ({ top: 100 - 6 * 72 }) });
    fireEvent.dragStart(container.querySelector('[data-schedule-event-id="rest"]')!);
    fireEvent(target, new MouseEvent("drop", { bubbles: true, cancelable: true, clientY: 139.6 }));
    expect(onUpdateEvent).toHaveBeenCalledWith("rest", { date: "2026-07-27", startHour: 6 + 35 / 60, endHour: 6 + 50 / 60 }, undefined);
  });

  it("moves a full-day recurring instance with an explicit next-day end", () => {
    const onUpdateEvent = vi.fn();
    const { container } = renderGrid({ events: [{ ...scheduleEvent, startHour: 0, endHour: 24, recurrence: { kind: "daily" } }], onUpdateEvent });
    const source = container.querySelector('[data-schedule-card]')!;
    fireEvent.dragStart(source);
    fireEvent(source, new MouseEvent("drop", { bubbles: true, cancelable: true, clientY: 432 }));
    expect(onUpdateEvent).toHaveBeenCalledWith(`${scheduleEvent.id}__2026-07-27`, { date: "2026-07-27", endDate: "2026-07-28", startHour: 6, endHour: 6 }, { scope: "occurrence" });
  });

  it("preserves a full-day duration when the new start crosses midnight", () => {
    const onUpdateEvent = vi.fn();
    const { container } = renderGrid({ events: [{ ...scheduleEvent, startHour: 0, endHour: 24 }], onUpdateEvent });
    const target = container.querySelector('[data-timeline-date="2026-07-28"] > .grid')!.children[6];
    Object.defineProperty(target.closest('[data-timeline-date]')!, "getBoundingClientRect", { value: () => ({ top: 100 - 6 * 72 }) });
    fireEvent.dragStart(container.querySelector('[data-schedule-card]')!);
    fireEvent(target, new MouseEvent("drop", { bubbles: true, cancelable: true, clientY: 100 }));
    expect(onUpdateEvent).toHaveBeenCalledWith(scheduleEvent.id, { date: "2026-07-28", endDate: "2026-07-29", startHour: 6, endHour: 6 }, undefined);
  });

  it("keeps resize handles available for short and cross-midnight cards", () => {
    const onUpdateEvent = vi.fn<WeeklyTimeGridProps["onUpdateEvent"]>();
    const { rerenderGrid } = renderGrid({
      events: [
        {
          ...scheduleEvent,
          id: "short-event",
          title: "十五分钟行程",
          startHour: 9,
          endHour: 9.25,
          isCompleted: false,
        },
      ],
      onUpdateEvent,
    });
    expect(screen.getByRole("button", { name: "调整 十五分钟行程 的开始时间" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "调整 十五分钟行程 的结束时间" })).toBeTruthy();

    rerenderGrid({
      events: [
        {
          ...scheduleEvent,
          id: "overnight-event",
          title: "跨夜实验",
          startHour: 22,
          endHour: 2,
          isCompleted: false,
        },
      ],
    });
    expect(screen.getByRole("button", { name: "调整 跨夜实验 的开始时间" })).toBeTruthy();
    const endHandle = screen.getByRole("button", { name: "调整 跨夜实验 的结束时间" });
    fireEvent.mouseDown(endHandle, { clientY: 100 });
    fireEvent.mouseMove(window, { clientY: 136 });
    fireEvent.mouseUp(window);

    expect(onUpdateEvent).toHaveBeenCalledWith(
      "overnight-event",
      expect.objectContaining({ startHour: 22, endHour: 2.5 }),
      undefined,
    );
  });

  it("keeps the center of a short card available for opening its editor", () => {
    renderGrid({
      events: [
        {
          ...scheduleEvent,
          id: "short-edit-event",
          title: "十五分钟行程",
          startHour: 9,
          endHour: 9.25,
          isCompleted: false,
        },
      ],
    });

    const editTrigger = screen.getByRole("button", { name: "打开 十五分钟行程 编辑窗口" });
    const startHandle = screen.getByRole("button", { name: "调整 十五分钟行程 的开始时间" });
    const endHandle = screen.getByRole("button", { name: "调整 十五分钟行程 的结束时间" });

    expect(startHandle.className).toContain("left-1");
    expect(startHandle.className).toContain("max-w-8");
    expect(endHandle.className).toContain("right-1");
    expect(endHandle.className).toContain("max-w-8");

    fireEvent.click(editTrigger);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("completes a meeting event without requiring a separate meeting record", () => {
    const onUpdateEvent = vi.fn<WeeklyTimeGridProps["onUpdateEvent"]>();
    renderGrid({
      events: [{ ...scheduleEvent, title: "课题组周会", category: "会议", isCompleted: false }],
      onUpdateEvent,
    });

    fireEvent.click(screen.getByRole("button", { name: "打开 课题组周会 编辑窗口" }));
    fireEvent.click(screen.getByRole("switch", { name: "标记为已完成" }));
    fireEvent.click(screen.getByRole("button", { name: "保存修改" }));

    expect(onUpdateEvent).toHaveBeenCalledWith(
      "event-1",
      expect.objectContaining({ isCompleted: true, category: "会议" }),
    );
  });

  it("renames a linked event without resubmitting an unchanged completion state", () => {
    const onUpdateEvent = vi.fn<WeeklyTimeGridProps["onUpdateEvent"]>();
    renderGrid({
      events: [
        {
          ...scheduleEvent,
          title: "原日程名称",
          linkedDailyTaskId: "task-1",
          isCompleted: false,
        },
      ],
      onUpdateEvent,
    });

    fireEvent.click(screen.getByRole("button", { name: "打开 原日程名称 编辑窗口" }));
    fireEvent.change(screen.getByLabelText("标题"), { target: { value: "修改后的日程名称" } });
    fireEvent.click(screen.getByRole("button", { name: "保存修改" }));

    expect(onUpdateEvent).toHaveBeenCalledWith(
      "event-1",
      expect.objectContaining({ title: "修改后的日程名称" }),
    );
    expect(onUpdateEvent.mock.calls[0][1]).not.toHaveProperty("isCompleted");
  });

  it("shows the recurrence switch directly and offers compact minute shortcuts", () => {
    const { container } = renderGrid();
    const emptySlot = Array.from(container.querySelectorAll("button")).find(
      (button) => button.getAttribute("aria-label")?.endsWith("新建日程"),
    );
    expect(emptySlot).toBeTruthy();
    fireEvent.click(emptySlot!);

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("switch", { name: "\u5faa\u73af\u884c\u7a0b" })).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: /\u5faa\u73af\u8bbe\u7f6e/ })).toBeNull();
    expect(within(dialog).getByRole("region", { name: "循环行程设置" })).toBeTruthy();
    expect(within(dialog).getByRole("region", { name: "快捷事件" })).toBeTruthy();
    const templateList = within(dialog).getByRole("group", { name: "快捷事件模板列表" });
    expect(templateList.className).toContain("flex-wrap");
    expect(templateList.className).not.toContain("overflow-x-auto");

    const quickPick = dialog.querySelector('[aria-label="开始时间分钟快捷选择"]');
    expect(quickPick).toBeTruthy();
    expect(
      Array.from(quickPick!.querySelectorAll("button")).map((button) => button.textContent),
    ).toEqual(["00", "05", "10", "15", "20", "25", "30", "35", "40", "45", "50", "55"]);
  });

  it("creates the scheduled Tuesday for six weeks including the specified ending date", async () => {
    const { rerenderGrid } = renderGrid();
    const onCreateEvent = vi.fn<WeeklyTimeGridProps["onCreateEvent"]>();
    rerenderGrid({ onCreateEvent });
    fireEvent.click(screen.getByRole("button", { name: "2026-07-28 10:00 新建日程" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("标题"), { target: { value: "地学前沿" } });
    fireEvent.click(dialog.getByRole("switch", { name: "循环行程" }));
    fireEvent.click(dialog.getByRole("combobox", { name: "重复方式" }));
    const weekly = await screen.findByRole("option", { name: "每周指定星期" });
    fireEvent.mouseMove(weekly);
    fireEvent.click(weekly);
    const endDate = dialog.getByLabelText("循环结束日期");
    expect(endDate.getAttribute("min")).toBe("2026-07-28");
    fireEvent.change(endDate, { target: { value: "2026-07-27" } });
    fireEvent.click(dialog.getByRole("button", { name: "创建行程" }));
    expect(onCreateEvent).not.toHaveBeenCalled();

    fireEvent.change(endDate, { target: { value: "2026-09-01" } });
    fireEvent.click(dialog.getByRole("button", { name: "创建行程" }));
    expect(onCreateEvent).toHaveBeenCalledTimes(1);
    const event = onCreateEvent.mock.calls[0][0];
    expect(event).toMatchObject({ date: "2026-07-28", startHour: 10, recurrence: { kind: "weekly", weekdays: [2] }, recurrenceEndExclusive: "2026-09-02" });
    expect(expandScheduleEvents([event], "2026-07-27", "2026-09-15").map(({ date }) => date)).toEqual([
      "2026-07-28", "2026-08-04", "2026-08-11", "2026-08-18", "2026-08-25", "2026-09-01",
    ]);
  });

  it("creates six Tuesday classes by count and skips the exception date", async () => {
    const onCreateEvent = vi.fn<WeeklyTimeGridProps["onCreateEvent"]>();
    const { rerenderGrid } = renderGrid();
    rerenderGrid({ onCreateEvent });
    fireEvent.click(screen.getByRole("button", { name: "2026-07-28 10:00 新建日程" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("标题"), { target: { value: "地学前沿" } });
    fireEvent.click(dialog.getByRole("switch", { name: "循环行程" }));
    fireEvent.click(dialog.getByRole("combobox", { name: "重复方式" }));
    const weekly = await screen.findByRole("option", { name: "每周指定星期" });
    fireEvent.mouseMove(weekly);
    fireEvent.click(weekly);
    fireEvent.change(dialog.getByLabelText("例外日期"), { target: { value: "2026-08-11" } });
    fireEvent.click(dialog.getByRole("button", { name: "按次数" }));
    const count = dialog.getByRole("spinbutton", { name: "重复次数" });
    fireEvent.change(count, { target: { value: "0" } });
    fireEvent.click(dialog.getByRole("button", { name: "创建行程" }));
    expect(onCreateEvent).not.toHaveBeenCalled();

    fireEvent.change(count, { target: { value: "6" } });
    expect(dialog.getByText(/最后一次在 2026-09-08/)).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "创建行程" }));
    expect(onCreateEvent).toHaveBeenCalledTimes(1);
    const event = onCreateEvent.mock.calls[0][0];
    expect(event).toMatchObject({ date: "2026-07-28", startHour: 10, recurrence: { kind: "weekly", weekdays: [2] }, recurrenceEndExclusive: "2026-09-09" });
    expect(expandScheduleEvents([event], "2026-07-27", "2026-09-15").map(({ date }) => date)).toEqual([
      "2026-07-28", "2026-08-04", "2026-08-18", "2026-08-25", "2026-09-01", "2026-09-08",
    ]);
  });

  it("keeps optional details folded and applies quick event templates", () => {
    const longTemplateTitle = "这是一个名称很长但仍然不会撑出新建行程弹窗的快捷事件模板";
    window.localStorage.setItem(
      "schedule-event-templates-v1",
      JSON.stringify([
        {
          id: "custom-reading",
          title: "文献阅读",
          category: "科研",
          tag: "不着急",
          notes: "阅读方法章",
          requirements: ["纸笔"],
        },
        {
          id: "custom-long-title",
          title: longTemplateTitle,
          category: "项目工作",
          tag: null,
          notes: "",
          requirements: [],
        },
      ]),
    );
    const { container } = renderGrid();
    const emptySlot = Array.from(container.querySelectorAll("button")).find(
      (button) => button.getAttribute("aria-label")?.endsWith("新建日程"),
    );
    fireEvent.click(emptySlot!);

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByLabelText("备注")).toBeNull();
    expect(within(dialog).getByRole("button", { name: /补充信息/ })).toBeTruthy();
    expect(within(dialog).queryByText("一键填入标题、分类和准备信息")).toBeNull();
    expect(within(dialog).queryByText("备注与所需物品，需要时再展开")).toBeNull();
    const longTemplateButton = within(dialog).getByRole("button", { name: `快捷填写：${longTemplateTitle}` });
    expect(longTemplateButton.className).toContain("max-w-full");
    expect(longTemplateButton.className).toContain("overflow-hidden");
    expect(within(longTemplateButton).getByText(longTemplateTitle).className).toContain("truncate");

    fireEvent.click(within(dialog).getByRole("button", { name: "快捷填写：休息" }));
    expect((within(dialog).getByLabelText("标题") as HTMLInputElement).value).toBe("休息");
    expect(within(dialog).getAllByRole("combobox")[0].textContent).toContain("休息");

    fireEvent.click(within(dialog).getByRole("button", { name: "快捷填写：文献阅读" }));
    expect((within(dialog).getByLabelText("标题") as HTMLInputElement).value).toBe("文献阅读");
    expect(within(dialog).queryByText("已填写备注或准备事项")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: /补充信息/ }));
    expect((within(dialog).getByLabelText("备注") as HTMLTextAreaElement).value).toBe("阅读方法章");
    expect((within(dialog).getByLabelText("所需物品\/准备事项") as HTMLTextAreaElement).value).toBe("纸笔");

    fireEvent.click(within(dialog).getByRole("button", { name: "添加快捷事件模板" }));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    const templateHeading = screen.getByRole("heading", { name: /行程模板/ });
    const templateDialog = templateHeading.closest('[role="dialog"]') as HTMLElement;
    expect((within(templateDialog).getByLabelText("标题") as HTMLInputElement).value).toBe("");
    expect((within(templateDialog).getByLabelText("标题") as HTMLInputElement).maxLength).toBe(80);
    expect((within(templateDialog).getByLabelText("所需物品\/准备事项") as HTMLTextAreaElement).value).toBe("");

    fireEvent.click(within(templateDialog).getByRole("button", { name: "关闭" }));
    const restoredCreateDialog = screen.getByRole("dialog");
    expect((within(restoredCreateDialog).getByLabelText("标题") as HTMLInputElement).value).toBe("文献阅读");
  });

  it("marquee-selects multiple cards and deletes them together", () => {
    const onDeleteEvent = vi.fn();
    const { container } = renderGrid({
      events: [
        { ...scheduleEvent, id: "event-1", isCompleted: false },
        { ...scheduleEvent, id: "event-2", title: "第二个行程", startHour: 11, endHour: 12, isCompleted: false },
      ],
      onDeleteEvent,
    });
    marqueeSelectAll(container);

    expect(screen.getByText("已选 2 项")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "删除所选" }));
    const confirmDialog = screen.getByRole("dialog");
    fireEvent.click(within(confirmDialog).getByRole("button", { name: "删除所选" }));

    expect(onDeleteEvent).toHaveBeenCalledTimes(2);
    expect(onDeleteEvent).toHaveBeenCalledWith("event-1", { mode: "all" });
    expect(onDeleteEvent).toHaveBeenCalledWith("event-2", { mode: "all" });
  });

  it("clears hidden selections when the visible week changes", () => {
    const { container, rerenderGrid } = renderGrid({
      events: [{ ...scheduleEvent, isCompleted: false }],
    });
    marqueeSelectAll(container);
    expect(screen.getByText("已选 1 项")).toBeTruthy();

    rerenderGrid({
      currentWeekStart: new Date(2026, 7, 3),
      weekRange: "2026/08/03 - 2026/08/09",
    });

    expect(screen.queryByText("已选 1 项")).toBeNull();
    expect(screen.queryByRole("button", { name: "删除所选" })).toBeNull();
  });
});
