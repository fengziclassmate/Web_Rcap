import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WeekDayChecklist } from "@/components/schedule/week-day-checklist";

const date = "2026-12-01";

describe("WeekDayChecklist", () => {
  it("shows each task's completion and toggles only the selected task", () => {
    const tasks = [
      { id: "reading", name: "阅读文献", done: true },
      { id: "slides", name: "准备汇报", done: true },
      { id: "notes", name: "整理笔记", done: false },
    ];
    const onToggleTask = vi.fn();
    render(<WeekDayChecklist date={date} tasks={tasks} onToggleTask={onToggleTask} onAddTask={vi.fn()} />);

    const checkboxes = screen.getAllByRole<HTMLInputElement>("checkbox");
    expect(checkboxes.map((checkbox) => checkbox.checked)).toEqual([true, true, false]);

    fireEvent.click(screen.getByRole("checkbox", { name: "整理笔记" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "准备汇报" }));
    expect(onToggleTask.mock.calls).toEqual([["notes"], ["slides"]]);
  });

  it("adds tasks to the heading date by Enter or the add button", () => {
    const onAddTask = vi.fn().mockReturnValue("new-task");
    render(<WeekDayChecklist date={date} tasks={[]} onToggleTask={vi.fn()} onAddTask={onAddTask} />);

    const input = screen.getByRole<HTMLInputElement>("textbox", { name: `${date} 任务名称` });
    const addButton = screen.getByRole<HTMLButtonElement>("button", { name: `${date} 添加任务` });
    fireEvent.change(input, { target: { value: "    " } });
    expect(addButton.disabled).toBe(true);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onAddTask).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "  阅读文献  " } });
    fireEvent.keyDown(input, { key: "Enter", repeat: true });
    expect(onAddTask).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.click(addButton);
    expect(onAddTask.mock.calls).toEqual([["阅读文献", date]]);
    expect(input.value).toBe("");

    fireEvent.change(input, { target: { value: "完成实验" } });
    fireEvent.click(addButton);
    expect(onAddTask).toHaveBeenLastCalledWith("完成实验", date);
    expect(input.value).toBe("");
    expect(document.activeElement).toBe(input);
  });

  it("keeps the draft through IME confirmation and a refused save", () => {
    const onAddTask = vi.fn().mockReturnValue(null);
    render(<WeekDayChecklist date={date} tasks={[]} onToggleTask={vi.fn()} onAddTask={onAddTask} />);

    const input = screen.getByRole<HTMLInputElement>("textbox", { name: `${date} 任务名称` });
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: "整理笔记" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.compositionEnd(input);
    expect(onAddTask).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: "Enter" });
    expect(onAddTask).toHaveBeenCalledWith("整理笔记", date);
    expect(input.value).toBe("整理笔记");
  });

  it("scrolls the checklist to a newly appended task", () => {
    const tasks = [
      { id: "1", name: "事项一", done: false },
      { id: "2", name: "事项二", done: false },
      { id: "3", name: "事项三", done: false },
    ];
    const props = { date, onAddTask: vi.fn().mockReturnValue("4"), onToggleTask: vi.fn() };
    const { rerender } = render(<WeekDayChecklist {...props} tasks={tasks} />);
    const list = screen.getByRole("list", { name: `${date} 任务清单` });
    Object.defineProperty(list, "scrollHeight", { value: 96 });

    const input = screen.getByRole("textbox", { name: `${date} 任务名称` });
    fireEvent.change(input, { target: { value: "事项四" } });
    fireEvent.keyDown(input, { key: "Enter" });
    rerender(<WeekDayChecklist {...props} tasks={[...tasks, { id: "4", name: "事项四", done: false }]} />);

    expect(list.scrollTop).toBe(96);
    expect(screen.getByRole("checkbox", { name: "事项四" })).toBeTruthy();
  });
});
