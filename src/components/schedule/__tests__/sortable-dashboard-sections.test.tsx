import { useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SortableDashboardSections } from "../sortable-dashboard-sections";
import { defaultDashboardSectionOrder, moveDashboardSection, normalizeDashboardSectionOrder, type DashboardSectionId } from "@/lib/dashboard-sections";
import { normalizeDashboardUiPreferences } from "@/lib/normalizers";
import { getScheduleBackupStorageKey, readScheduleBackupFromLocal, normalizePersistedSchedulePayload } from "@/lib/schedule-persistence";
import { mergeScheduleChanges } from "@/lib/schedule-merge";

function Console({ layout = "list" }: { layout?: "list" | "masonry" }) {
  const [order, setOrder] = useState<DashboardSectionId[]>();
  return <SortableDashboardSections layout={layout} order={order} onOrderChange={setOrder} sections={[
    { id: "daily", content: <input aria-label="未提交的任务" defaultValue="" /> },
    { id: "research", content: <p>科研记录</p> },
    { id: "taskLists", content: <p>任务清单</p> },
  ]} />;
}

const visibleOrder = () => Array.from(screen.getByTestId("dashboard-section-list").children).map((node) => node.getAttribute("data-dashboard-section"));

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("task console module layout", () => {
  it("packs natural content heights, updates on resize and preserves drafts when layout or sorting changes", async () => {
    let contentHeight = 112;
    let notify!: ResizeObserverCallback;
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: ResizeObserverCallback) { notify = callback; }
      observe = observe;
      disconnect = disconnect;
    });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return new DOMRect(0, 0, 320, this.hasAttribute("data-dashboard-content") ? contentHeight : 900);
    });

    const { rerender } = render(<Console layout="masonry" />);
    const wrapper = screen.getByTestId("dashboard-section-list").querySelector<HTMLElement>('[data-dashboard-section="daily"]')!;
    const naturalContent = wrapper.querySelector<HTMLElement>("[data-dashboard-content]")!;
    const draft = screen.getByLabelText("未提交的任务") as HTMLInputElement;
    fireEvent.change(draft, { target: { value: "切换布局时保留我的草稿" } });
    await waitFor(() => expect(wrapper.style.gridRowEnd).toBe("span 124"));
    expect(observe).toHaveBeenCalledWith(naturalContent);
    expect(observe).not.toHaveBeenCalledWith(wrapper);

    contentHeight = 188;
    act(() => notify([{
      target: naturalContent,
      contentRect: new DOMRect(0, 0, 320, contentHeight),
      borderBoxSize: [],
      contentBoxSize: [],
      devicePixelContentBoxSize: [],
    }], {} as ResizeObserver));
    await waitFor(() => expect(wrapper.style.gridRowEnd).toBe("span 200"));
    expect(visibleOrder()).toEqual(["daily", "research", "taskLists"]);

    rerender(<Console layout="list" />);
    expect(wrapper.style.gridRowEnd).toBe("");
    expect(screen.getByLabelText("未提交的任务")).toBe(draft);
    expect(draft.value).toBe("切换布局时保留我的草稿");
    expect(disconnect).toHaveBeenCalled();

    rerender(<Console layout="masonry" />);
    await waitFor(() => expect(wrapper.style.gridRowEnd).toBe("span 200"));
    fireEvent.click(screen.getByRole("button", { name: "调整顺序" }));
    expect(wrapper.style.gridRowEnd).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "完成排序" }));
    await waitFor(() => expect(wrapper.style.gridRowEnd).toBe("span 200"));
    expect(screen.getByLabelText("未提交的任务")).toBe(draft);
    expect(draft.value).toBe("切换布局时保留我的草稿");
  });

  it("restores valid saved IDs, removes duplicates and appends newly available modules", () => {
    expect(normalizeDashboardSectionOrder(["research", "followup", "execution", "boards", "research", null, "daily"])).toEqual(["research", "daily", ...defaultDashboardSectionOrder.filter((id) => id !== "research" && id !== "daily")]);
    expect(normalizeDashboardSectionOrder(null)).toEqual(defaultDashboardSectionOrder);
    expect(normalizeDashboardSectionOrder(["utilities", "daily", "taskLists", "research"])).toEqual(["taskLists", "daily", "research"]);
    expect(moveDashboardSection(defaultDashboardSectionOrder, "research", "daily")[0]).toBe("research");
  });

  it("moves real DOM sections with buttons while retaining unsaved input", () => {
    render(<Console />);
    fireEvent.change(screen.getByLabelText("未提交的任务"), { target: { value: "保留我的草稿" } });
    fireEvent.click(screen.getByRole("button", { name: "调整顺序" }));
    fireEvent.click(screen.getByRole("button", { name: "上移今日科研进展" }));
    expect(visibleOrder()).toEqual(["research", "daily", "taskLists"]);
    fireEvent.click(screen.getByRole("button", { name: "完成排序" }));
    expect((screen.getByLabelText("未提交的任务") as HTMLInputElement).value).toBe("保留我的草稿");
    expect(screen.getByRole("status").textContent).toContain("今日科研进展已移到第 1 位");
  });

  it("supports keyboard movement and restores the default layout", () => {
    render(<Console />);
    fireEvent.click(screen.getByRole("button", { name: "调整顺序" }));
    fireEvent.keyDown(screen.getByRole("button", { name: "拖动排序：任务与项目" }), { key: "ArrowUp" });
    expect(visibleOrder()).toEqual(["daily", "taskLists", "research"]);
    fireEvent.click(screen.getByRole("button", { name: "恢复默认模块顺序" }));
    expect(visibleOrder()).toEqual(["daily", "research", "taskLists"]);
  });

  it("reorders only drags started at a module handle", () => {
    render(<Console />);
    const target = screen.getByTestId("dashboard-section-list").firstElementChild!;
    fireEvent.dragStart(screen.getByLabelText("未提交的任务"));
    fireEvent.drop(target);
    expect(visibleOrder()).toEqual(["daily", "research", "taskLists"]);
    fireEvent.click(screen.getByRole("button", { name: "调整顺序" }));
    const dataTransfer = { setData: () => {}, effectAllowed: "", dropEffect: "" };
    fireEvent.dragStart(screen.getByRole("button", { name: "拖动排序：今日科研进展" }), { dataTransfer });
    fireEvent.dragOver(target, { dataTransfer, clientY: -1 });
    fireEvent.drop(target, { dataTransfer, clientY: -1 });
    expect(visibleOrder()).toEqual(["research", "daily", "taskLists"]);
  });

  it("persists order in the account backup and detects competing device layouts", () => {
    const order = moveDashboardSection(defaultDashboardSectionOrder, "research", "daily");
    const prefs = normalizeDashboardUiPreferences({ dashboardSectionOrder: order });
    localStorage.setItem(getScheduleBackupStorageKey("layout-owner"), JSON.stringify({ ui_preferences: prefs }));
    expect(readScheduleBackupFromLocal("layout-owner")?.ui_preferences).toEqual(prefs);
    expect(readScheduleBackupFromLocal("another-owner")).toBeNull();
    const base = normalizePersistedSchedulePayload({})!;
    const local = { ...base, ui_preferences: prefs };
    const remote = { ...base, ui_preferences: { ...base.ui_preferences, dashboardSectionOrder: moveDashboardSection(defaultDashboardSectionOrder, "taskLists", "daily") } };
    expect(mergeScheduleChanges(base, local, remote).conflicts).toEqual(["schedule.ui_preferences.dashboardSectionOrder"]);
  });
});
