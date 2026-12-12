import { describe, expect, it } from "vitest";
import {
  normalizeDashboardUiPreferences,
  normalizeEvents,
  normalizeProjectCheckins,
  normalizeShoppingItems,
  normalizeTasks,
} from "../normalizers";

describe("normalizers", () => {
  it("preserves a zero-day side and drops out-of-bounds or malformed date ranges", () => {
    expect(normalizeDashboardUiPreferences({ weekDateRange: { beforeDays: 0, afterDays: 14 } }).weekDateRange)
      .toEqual({ beforeDays: 0, afterDays: 14 });
    for (const invalid of [undefined, { beforeDays: -1, afterDays: 7 }, { beforeDays: 2, afterDays: 15 }, { beforeDays: "2", afterDays: 0 }]) {
      expect(normalizeDashboardUiPreferences({ weekDateRange: invalid }).weekDateRange).toBeNull();
    }
  });

  it("preserves selected weekdays and the task console position while removing invalid duplicate days", () => {
    expect(normalizeDashboardUiPreferences({ visibleWeekdays: [5, 5, "6", true, -1, 7, null, 0], taskConsolePosition: "bottom" })).toMatchObject({ visibleWeekdays: [5, 0], taskConsolePosition: "bottom" });
    expect(normalizeDashboardUiPreferences({ visibleWeekdays: [0], taskConsolePosition: "right" })).toMatchObject({ visibleWeekdays: [0], taskConsolePosition: "right" });
  });

  it.each([{ value: undefined }, { value: null }, { value: [] }, { value: [7, -1, 1.5, "5"] }, { value: "all" }])("restores all weekday columns when the stored selection is unusable: %j", ({ value: visibleWeekdays }) => {
    expect(normalizeDashboardUiPreferences({ visibleWeekdays }).visibleWeekdays).toEqual([1, 2, 3, 4, 5, 6, 0]);
  });

  it.each([undefined, null, "left", "", 0])("restores the right task console for an invalid position: %j", (taskConsolePosition) => {
    expect(normalizeDashboardUiPreferences({ taskConsolePosition }).taskConsolePosition).toBe("right");
  });

  it("provides the original seven columns and right console for an older account", () => {
    expect(normalizeDashboardUiPreferences(undefined)).toMatchObject({ visibleWeekdays: [1, 2, 3, 4, 5, 6, 0], taskConsolePosition: "right" });
  });
  it("removes zero-minute remnants while keeping minute-long, overnight and full-day events", () => {
    const restored = normalizeEvents([
      { id: "phantom", date: "2026-10-20", startHour: 20.416666666666664, endHour: 20.416666666666668 },
      { id: "zero", date: "2026-10-20", startHour: 9, endHour: 9 },
      { id: "minute", date: "2026-10-20", startHour: 9, endHour: 9 + 1 / 60 },
      { id: "overnight", date: "2026-10-20", startHour: 23, endHour: 7 },
      { id: "full-day", date: "2026-10-20", startHour: 0, endHour: 24 },
      { id: "multi-day", date: "2026-10-20", endDate: "2026-10-21", startHour: 9, endHour: 9 },
      { id: "series", date: "2026-10-20", startHour: 9, endHour: 9, recurrence: { kind: "daily" }, recurrenceOverrides: { "2026-10-21": { endHour: 10 } } },
    ]);
    expect(restored.map((event) => event.id)).toEqual(["minute", "overnight", "full-day", "multi-day", "series"]);
    expect(normalizeEvents(JSON.parse(JSON.stringify(restored)))).toEqual(restored);
  });

  it("preserves chosen daily task times across a JSON round trip", () => {
    const restored = normalizeTasks(JSON.parse(JSON.stringify(normalizeTasks([{ name: "计划任务", plannedTime: "10:30", taskType: "daily" }]))));
    expect(restored[0].plannedTime).toBe("10:30");
  });

  it("accepts minute boundaries and drops invalid or empty planned times", () => {
    expect(normalizeTasks(["00:00", "23:59", "24:00", "10:60", "garbage", ""].map((plannedTime) => ({ plannedTime }))).map((task) => task.plannedTime)).toEqual(["00:00", "23:59", undefined, undefined, undefined, undefined]);
  });
  it("restores follow-up statuses, notes and archived dates without adding a deadline", () => {
    const source = [{ id: "follow", taskType: "followup", followUpStatus: "verifying", notes: "解题思路", done: true, completedAt: "2026-10-02T01:00:00.000Z" }, { taskType: "followup", followUpStatus: "invalid" }];
    const restored = normalizeTasks(JSON.parse(JSON.stringify(normalizeTasks(source))));
    expect(restored[0]).toMatchObject({ taskType: "followup", followUpStatus: "verifying", dueDate: "", notes: "解题思路", done: true, completedAt: source[0].completedAt });
    expect(restored[1]).toMatchObject({ taskType: "followup", followUpStatus: "pending", done: false, dueDate: "" });
  });
  it("restores new and legacy event tags and discards invalid values", () => {
    const tags = ["待定", "不着急", "不可后退", "深度专注", "充电一下", "小挑战", "期待已久", "顺路办", "一起完成", "invalid"];
    expect(normalizeEvents(tags.map((tag) => ({ tag }))).map((event) => event.tag)).toEqual([...tags.slice(0, -1), null]);
  });
  it("preserves the end date when restoring a multi-day event", () => {
    expect(normalizeEvents([{ date: "2026-09-28", endDate: "2026-10-02", startHour: 9, endHour: 18 }])[0]).toMatchObject({ date: "2026-09-28", endDate: "2026-10-02", startHour: 9, endHour: 18 });
  });
  it("returns empty arrays for invalid task and event payloads", () => {
    expect(normalizeTasks(undefined)).toEqual([]);
    expect(normalizeTasks({})).toEqual([]);
    expect(normalizeEvents(null)).toEqual([]);
    expect(normalizeEvents("bad")).toEqual([]);
  });

  it("normalizes task defaults without demo data fallback", () => {
    expect(normalizeTasks([{ name: "Task" }])).toEqual([
      expect.objectContaining({
        name: "Task",
        done: false,
        notes: "",
        precautions: [],
        subtasks: [],
        taskType: "long",
        isTodayFocus: false,
      }),
    ]);
  });

  it("normalizes invalid task priority to the default priority", () => {
    expect(normalizeTasks([{ name: "Done", done: true, priority: "old-priority" }])).toEqual([
      expect.objectContaining({
        priority: "\u4e0d\u7d27\u6025\u4e0d\u91cd\u8981",
      }),
    ]);
  });

  it("normalizes shopping items while preserving their added time", () => {
    expect(normalizeShoppingItems([
      {
        id: "shopping-1",
        name: "  便携水杯  ",
        addedAt: "2026-08-03T10:15:00.000Z",
        done: true,
      },
      { name: "" },
    ])).toEqual([
      {
        id: "shopping-1",
        name: "便携水杯",
        addedAt: "2026-08-03T10:15:00.000Z",
        done: true,
      },
    ]);
  });
  it("keeps project archives and defaults legacy projects to an empty archive", () => {
    const [archivedProject, legacyProject] = normalizeProjectCheckins([
      {
        id: "project-1",
        name: "健身",
        startDate: "2026-07-01",
        checkins: [],
        archives: [{
          id: "archive-1",
          startDate: "2026-06-01",
          endDate: "2026-06-30",
          archivedAt: "2026-07-01T00:00:00.000Z",
          checkins: [{ date: "2026-06-30", note: "完成训练" }],
        }],
      },
      { id: "project-2", name: "旧项目", checkins: [] },
    ]);

    expect(archivedProject.archives).toEqual([
      expect.objectContaining({ id: "archive-1", checkins: [{ date: "2026-06-30", note: "完成训练" }] }),
    ]);
    expect(legacyProject.archives).toEqual([]);
  });
  it("keeps daily task metadata while defaulting legacy tasks to long tasks", () => {
    const [dailyTask, legacyTask] = normalizeTasks([
      { name: "Today", taskType: "daily", isTodayFocus: true },
      { name: "Legacy" },
    ]);
    expect(dailyTask).toMatchObject({ taskType: "daily", isTodayFocus: true });
    expect(legacyTask).toMatchObject({ taskType: "long", isTodayFocus: false });
  });
  it("normalizes uncertainty ranges and research task fields", () => {
    const [task] = normalizeTasks([{
      name: "验证模型",
      uncertainty: {
        level: "high",
        workType: "data",
        estimateMinMinutes: 120,
        estimateMaxMinutes: 60,
        unknowns: ["字段是否完整", ""],
        successCriteria: "得到可解释结果",
        minimumValidationStep: "先跑200条样本",
        branchOptions: ["继续", "更换模型"],
        stopCondition: "数据缺失超过30%",
      },
    }]);

    expect(task.uncertainty).toMatchObject({
      level: "high",
      workType: "data",
      estimateMinMinutes: 120,
      estimateMaxMinutes: 120,
      unknowns: ["字段是否完整"],
      minimumValidationStep: "先跑200条样本",
    });
  });
  it("normalizes event recurrence and defaults", () => {
    const [event] = normalizeEvents([
      {
        title: "Read",
        recurrence: { kind: "weekly", weekdays: [1, 8, "x"] },
      },
    ]);
    expect(event).toMatchObject({
      title: "Read",
      startHour: 9,
      endHour: 10,
      recurrence: { kind: "weekly", weekdays: [1] },
      exceptionDates: [],
    });
  });

  it("restores one panel and collapses legacy all-open rows", () => {
    const selected = normalizeDashboardUiPreferences({ annualSectionOpen: true, footprintSectionOpen: true });
    expect(normalizeDashboardUiPreferences(JSON.parse(JSON.stringify(selected)))).toMatchObject({ annualSectionOpen: true, longTaskSectionOpen: false, shoppingSectionOpen: false, footprintSectionOpen: false, projectSectionOpen: false, routineCheckinSectionOpen: false, achievementSectionOpen: false });
    expect(normalizeDashboardUiPreferences({ projectSectionOpen: true })).toMatchObject({ longTaskSectionOpen: false, projectSectionOpen: true });
    expect(normalizeDashboardUiPreferences({ annualSectionOpen: true, longTaskSectionOpen: true, shoppingSectionOpen: true, projectSectionOpen: true, routineCheckinSectionOpen: true, achievementSectionOpen: true, footprintSectionOpen: true })).toMatchObject({ annualSectionOpen: false, longTaskSectionOpen: false, shoppingSectionOpen: false, projectSectionOpen: false, routineCheckinSectionOpen: false, achievementSectionOpen: false, footprintSectionOpen: false });
  });

  it("normalizes dashboard preferences safely", () => {
    expect(normalizeDashboardUiPreferences({ desktopAppearance: { backgroundOpacity: 40, cardOpacity: 55, extra: "discard" } }).desktopAppearance).toEqual({ backgroundOpacity: 40, cardOpacity: 55 });
    expect(normalizeDashboardUiPreferences({ desktopAppearance: { backgroundOpacity: 0, cardOpacity: 101 } }).desktopAppearance).toBeUndefined();
    expect(normalizeDashboardUiPreferences({ taskConsoleCollapsed: true, confirmDangerousActions: false })).toMatchObject({ taskConsoleCollapsed: true, confirmDangerousActions: false });
    expect(normalizeDashboardUiPreferences({ taskConsoleCollapsed: "true", confirmDangerousActions: null })).toMatchObject({ taskConsoleCollapsed: false, confirmDangerousActions: true });
    expect(normalizeDashboardUiPreferences({
      timeGranularity: "45-15",
      dailyTaskSortMode: "custom",
      dailyTaskSectionOpen: false,
      deadlineRadarSectionOpen: false,
      dailyArchiveSectionOpen: true,
      expandedTasks: ["a", 1],
    })).toMatchObject({
      timeGranularity: "45-15",
      dailyTaskSortMode: "custom",
      annualSectionOpen: false,
      longTaskSectionOpen: false,
      completedSectionOpen: true,
      dailyTaskSectionOpen: false,
      deadlineRadarSectionOpen: false,
      dailyArchiveSectionOpen: true,
      expandedTasks: ["a"],
    });
    expect(normalizeDashboardUiPreferences({ timeGranularity: "invalid" })).toMatchObject({
      timeGranularity: 60,
      dailyTaskSortMode: "time",
      dailyTaskSectionOpen: true,
      deadlineRadarSectionOpen: true,
      dailyArchiveSectionOpen: false,
    });
  });
});
