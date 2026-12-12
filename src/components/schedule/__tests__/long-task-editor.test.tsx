import { useState, type ComponentProps } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { defaultDashboardUiPreferences, normalizeTasks } from "@/lib/normalizers";
import type { LongTask } from "@/lib/types";
import { TaskDashboard } from "../task-dashboard";

vi.mock("@/lib/supabase", () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }) } },
}));

vi.mock("@/hooks/useLLMChat", () => ({
  useLLMChat: () => ({
    loading: false,
    error: null,
    sendMessage: async () => "1. 对照实验表\n2. 记录结果",
  }),
}));

const noop = () => undefined;
type DashboardProps = ComponentProps<typeof TaskDashboard>;
const unusedProps = {
  events: [],
  annualTasks: [],
  onAddAnnualTask: noop,
  onToggleAnnualTask: noop,
  onDeleteAnnualTask: noop,
  onUpdateAnnualTask: noop,
  onReorderAnnualTask: noop,
  shoppingItems: [],
  onAddShoppingItem: noop,
  onToggleShoppingItem: noop,
  onDeleteShoppingItem: noop,
  onReorderShoppingItem: noop,
  logPosts: [],
  onCreateLogPost: async () => true,
  onOpenLogs: noop,
  onCreateDailyTaskTimeBlock: noop,
  projectCheckins: [],
  onAddProjectCheckin: noop,
  onCheckinProject: noop,
  onReorderProjectCheckin: noop,
  onArchiveProjectCheckin: noop,
  onDeleteProjectCheckin: noop,
  onUpdateProjectCheckin: noop,
  onUpdateRoutineCheckins: noop,
  onUpdateProjectCheckinEntry: noop,
  onDeleteProjectCheckinEntry: noop,
  achievements: [],
  onAddAchievement: noop,
  onUpdateAchievement: noop,
  onDeleteAchievement: noop,
  footprints: [],
  onAddFootprint: noop,
  onResetFootprint: noop,
  onDeleteFootprint: noop,
  onUpdateFootprint: noop,
  confirmDangerousActions: true,
} satisfies Partial<DashboardProps>;

const existingTasks = normalizeTasks([
  {
    id: "report",
    name: "完成科研报告",
    dueDate: "2026-12-18",
    subtasks: [
      { id: "sources", name: "收集资料", done: false },
      { id: "outline", name: "旧提纲", done: true },
    ],
  },
  { id: "review", name: "检查实验设计", dueDate: "2026-12-19", priority: "不紧急重要" },
]);

function mountDashboard(initialTasks: LongTask[] = existingTasks) {
  const onUpdate = vi.fn<DashboardProps["onUpdateTask"]>();
  const onReorder = vi.fn<DashboardProps["onReorderTask"]>();

  function DashboardFixture() {
    const [tasks, setTasks] = useState(initialTasks);
    const [preferences, setPreferences] = useState({ ...defaultDashboardUiPreferences, longTaskSectionOpen: true });

    return (
      <TaskDashboard
        {...unusedProps}
        tasks={tasks}
        uiPreferences={preferences}
        onUiPreferencesChange={setPreferences}
        onAddTask={(name, dueDate, taskType) =>
          setTasks((current) => [...current, ...normalizeTasks([{ id: "new-task", name, dueDate, taskType }])])
        }
        onUpdateTask={(id, patch) => {
          onUpdate(id, patch);
          setTasks((current) => current.map((task) => task.id === id ? { ...task, ...patch } : task));
        }}
        onToggleTask={(id) => setTasks((current) => current.map((task) => task.id === id
          ? { ...task, done: !task.done, completedAt: task.done ? null : new Date().toISOString() }
          : task))}
        onDeleteTask={(id) => setTasks((current) => current.filter((task) => task.id !== id))}
        onReorderTask={onReorder}
      />
    );
  }

  render(<DashboardFixture />);
  return { onUpdate, onReorder };
}

function longPanel() {
  return within(screen.getByRole("region", { name: "长期任务" }));
}

function openEditor(name: string) {
  fireEvent.click(longPanel().getByRole("button", { name }));
  return within(screen.getByRole("dialog", { name: "编辑长期任务详情" }));
}

describe("long task editing", () => {
  it("shows and edits saved subtasks, and preserves changes when reopened", () => {
    const { onUpdate } = mountDashboard([existingTasks[0]]);

    fireEvent.click(longPanel().getByRole("button", { name: /^子任务 / }));
    expect(longPanel().getByText("收集资料")).toBeTruthy();

    const editor = openEditor("完成科研报告");
    const renamed = editor.getByDisplayValue("收集资料");
    fireEvent.change(renamed, { target: { value: "  " } });
    expect(editor.getByRole("alert").textContent).toContain("请填写子任务名称");
    expect((editor.getByRole("button", { name: "保存任务" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(renamed, { target: { value: "核对数据来源" } });
    fireEvent.click(editor.getByRole("checkbox", { name: "完成子任务 核对数据来源" }));
    fireEvent.click(editor.getByRole("button", { name: "删除子任务 旧提纲" }));

    const addInput = editor.getByRole("textbox", { name: "新子任务名称" });
    fireEvent.change(addInput, { target: { value: "  补全图注  " } });
    fireEvent.click(editor.getByRole("button", { name: "添加子任务" }));
    fireEvent.change(addInput, { target: { value: "核对参考文献" } });
    fireEvent.keyDown(addInput, { key: "Enter" });
    fireEvent.change(addInput, { target: { value: "核对补充材料" } });
    fireEvent.click(editor.getByRole("button", { name: "保存任务" }));

    const savedSubtasks = onUpdate.mock.calls.at(-1)?.[1].subtasks;
    expect(savedSubtasks).toEqual([
      { id: "sources", name: "核对数据来源", done: true },
      { id: expect.any(String), name: "补全图注", done: false },
      { id: expect.any(String), name: "核对参考文献", done: false },
      { id: expect.any(String), name: "核对补充材料", done: false },
    ]);
    expect(new Set(savedSubtasks?.map((item) => item.id)).size).toBe(4);

    const reopened = openEditor("完成科研报告");
    expect(reopened.getByDisplayValue("补全图注")).toBeTruthy();
    expect(reopened.queryByDisplayValue("旧提纲")).toBeNull();
    expect(reopened.getByRole("checkbox", { name: "完成子任务 核对数据来源" }).getAttribute("aria-checked")).toBe("true");
  });

  it("adds a first subtask from a card and imports AI suggestions into the draft", async () => {
    mountDashboard([existingTasks[1]]);
    fireEvent.click(longPanel().getByRole("button", { name: "添加子任务" }));
    const editor = within(screen.getByRole("dialog", { name: "编辑长期任务详情" }));

    fireEvent.click(editor.getByRole("button", { name: "AI 分解" }));
    const aiDialog = within(screen.getByRole("dialog", { name: "智能任务分解" }));
    fireEvent.click(aiDialog.getByRole("button", { name: "生成子任务建议" }));
    await aiDialog.findByText("对照实验表");
    fireEvent.click(aiDialog.getByRole("button", { name: "导入选中子任务" }));

    expect(editor.getByDisplayValue("对照实验表")).toBeTruthy();
    expect(editor.getByDisplayValue("记录结果")).toBeTruthy();
    fireEvent.click(editor.getByRole("button", { name: "保存任务" }));

    fireEvent.click(longPanel().getByRole("button", { name: "按优先级分组" }));
    fireEvent.click(longPanel().getByRole("button", { name: "子任务 0/2" }));
    const checkbox = longPanel().getByRole("checkbox", { name: "完成子任务 对照实验表" });
    fireEvent.click(checkbox);
    expect(checkbox.getAttribute("aria-checked")).toBe("true");
  });

  it("creates, edits, archives, restores and deletes a long task", () => {
    const { onUpdate } = mountDashboard([]);
    fireEvent.click(screen.getByRole("button", { name: "添加长期任务" }));
    const create = within(screen.getByRole("dialog", { name: "新增长期任务" }));
    fireEvent.change(create.getByPlaceholderText("输入任务名称"), { target: { value: "规划冬季实验" } });
    fireEvent.click(create.getByRole("button", { name: "添加任务" }));

    const editor = openEditor("规划冬季实验");
    fireEvent.change(editor.getByLabelText("任务名称"), { target: { value: "冻结实验方案" } });
    fireEvent.change(editor.getByLabelText("截止日期"), { target: { value: "2026-12-23" } });
    fireEvent.click(editor.getByRole("button", { name: "紧急且重要" }));
    fireEvent.change(editor.getByLabelText("记录情况"), { target: { value: "  已核对设备  " } });
    fireEvent.change(editor.getByLabelText(/注意事项/), { target: { value: " 留出预热时间\n\n 检查样本 " } });
    fireEvent.change(editor.getByLabelText("完成记录"), { target: { value: "参数已存档" } });
    fireEvent.click(editor.getByRole("button", { name: "保存任务" }));
    expect(onUpdate).toHaveBeenCalledWith("new-task", expect.objectContaining({
      name: "冻结实验方案",
      dueDate: "2026-12-23",
      priority: "紧急且重要",
      notes: "已核对设备",
      precautions: ["留出预热时间", "检查样本"],
      completionLog: "参数已存档",
    }));

    fireEvent.click(longPanel().getByRole("checkbox", { name: "任务 冻结实验方案 的完成状态" }));
    expect(longPanel().queryByRole("button", { name: "冻结实验方案" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /查看已完成任务/ }));
    const archive = within(screen.getByRole("dialog", { name: "已完成任务库" }));
    fireEvent.click(archive.getByRole("button", { name: /冻结实验方案/ }));
    expect(archive.getByText(/参数已存档/)).toBeTruthy();
    fireEvent.click(archive.getByRole("button", { name: "移回未完成" }));
    fireEvent.click(archive.getByRole("button", { name: "关闭" }));

    const restored = openEditor("冻结实验方案");
    fireEvent.click(restored.getByRole("button", { name: "删除该任务" }));
    const confirm = within(screen.getByRole("dialog", { name: "确认删除任务？" }));
    fireEvent.click(confirm.getByRole("button", { name: "确认删除" }));
    expect(longPanel().queryByRole("button", { name: "冻结实验方案" })).toBeNull();
  });

  it("forwards drag sorting between long task cards", () => {
    const { onReorder } = mountDashboard();
    const panel = longPanel();
    const handle = panel.getByRole("button", { name: "拖动排序 检查实验设计" });
    const target = panel.getByRole("button", { name: "完成科研报告" }).closest("li");
    expect(target).toBeTruthy();

    fireEvent.dragStart(handle, {
      dataTransfer: { effectAllowed: "none", setData: vi.fn(), setDragImage: vi.fn() },
    });
    fireEvent.dragOver(target!);
    fireEvent.drop(target!);
    expect(onReorder).toHaveBeenCalledWith("review", "report");
  });
});
