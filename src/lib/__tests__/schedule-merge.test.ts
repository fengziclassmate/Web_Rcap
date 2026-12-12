import { describe, expect, it } from "vitest";
import { normalizePersistedSchedulePayload } from "../schedule-persistence";
import { mergeScheduleChanges } from "../schedule-merge";

const snapshot = (tasks: unknown[]) => normalizePersistedSchedulePayload({ tasks })!;
describe("concurrent schedule changes", () => {
  it("merges weekday columns and console placement changed by different devices without losing other preferences", () => {
    const base = snapshot([]);
    const local = { ...base, ui_preferences: { ...base.ui_preferences, visibleWeekdays: [5, 6, 0], taskConsoleCollapsed: true } };
    const remote = { ...base, ui_preferences: { ...base.ui_preferences, taskConsolePosition: "bottom" as const, confirmDangerousActions: false } };
    for (const [ours, theirs] of [[local, remote], [remote, local]]) {
      const merged = mergeScheduleChanges(base, ours, theirs);
      expect(merged.conflicts).toEqual([]);
      expect(merged.value.ui_preferences).toMatchObject({ visibleWeekdays: [5, 6, 0], taskConsolePosition: "bottom", taskConsoleCollapsed: true, confirmDangerousActions: false });
      expect(JSON.stringify(merged.value.ui_preferences)).toBe(JSON.stringify(normalizePersistedSchedulePayload(merged.value)!.ui_preferences));
    }
  });
  it("merges a panel switch as one choice when devices open different task panels", () => {
    const base = snapshot([]);
    const local = { ...base, ui_preferences: { ...base.ui_preferences, shoppingSectionOpen: true } };
    const remote = { ...base, ui_preferences: { ...base.ui_preferences, annualSectionOpen: true } };
    const merged = mergeScheduleChanges(base, local, remote);
    expect(merged.value.ui_preferences).toMatchObject({ shoppingSectionOpen: true, annualSectionOpen: false, longTaskSectionOpen: false });
    expect(merged.conflicts).toEqual(["schedule.ui_preferences.dashboardPanel"]);
    expect(mergeScheduleChanges(base, local, remote, "remote").value.ui_preferences).toMatchObject({ shoppingSectionOpen: false, annualSectionOpen: true });
  });

  it("keeps only one panel when devices choose different modules", () => {
    const base = snapshot([]);
    const local = { ...base, ui_preferences: { ...base.ui_preferences, shoppingSectionOpen: true } };
    const remote = { ...base, ui_preferences: { ...base.ui_preferences, footprintSectionOpen: true } };
    const merged = mergeScheduleChanges(base, local, remote);
    expect(merged.conflicts).toEqual(["schedule.ui_preferences.dashboardPanel"]);
    expect(merged.value.ui_preferences).toMatchObject({ shoppingSectionOpen: true, footprintSectionOpen: false, annualSectionOpen: false, projectSectionOpen: false });
    expect(mergeScheduleChanges(base, local, remote, "remote").value.ui_preferences).toMatchObject({ shoppingSectionOpen: false, footprintSectionOpen: true });
    expect(JSON.stringify(merged.value.ui_preferences)).toBe(JSON.stringify(normalizePersistedSchedulePayload(merged.value)!.ui_preferences));
  });

  it("retains independent additions from two devices", () => {
    const result = mergeScheduleChanges(snapshot([]), snapshot([{ id: "a", name: "A" }]), snapshot([{ id: "b", name: "B" }]));
    expect(result.value.tasks.map((item) => item.id).sort()).toEqual(["a", "b"]);
    expect(result.conflicts).toEqual([]);
  });
  it("merges a title edit with a completion made on another device", () => {
    const base = snapshot([{ id: "a", name: "original", done: false }]);
    const result = mergeScheduleChanges(base, snapshot([{ id: "a", name: "changed", done: false }]), snapshot([{ id: "a", name: "original", done: true }]));
    expect(result.value.tasks[0]).toMatchObject({ name: "changed", done: true });
    expect(result.conflicts).toEqual([]);
  });
  it("keeps a deletion when the other device did not edit that task", () => {
    const base = snapshot([{ id: "a" }]);
    const result = mergeScheduleChanges(base, snapshot([]), snapshot([{ id: "a" }, { id: "b" }]));
    expect(result.value.tasks.map((item) => item.id)).toEqual(["b"]);
  });
  it("requires a choice when a deletion conflicts with an edit", () => {
    const base = snapshot([{ id: "a", name: "original" }]);
    const remote = snapshot([{ id: "a", name: "remote edit" }]);
    expect(mergeScheduleChanges(base, snapshot([]), remote).conflicts).toEqual(["schedule.tasks[a]"]);
    expect(mergeScheduleChanges(base, snapshot([]), remote, "remote").value.tasks[0].name).toBe("remote edit");
  });
});
