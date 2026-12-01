"use client";

import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { LongTask } from "@/lib/types";

type WeekDayChecklistProps = {
  date: string;
  tasks: readonly Pick<LongTask, "id" | "name" | "done">[];
  onAddTask: (name: string, date: string) => string | null;
  onToggleTask: (id: string) => void;
};

export function WeekDayChecklist({ date, tasks, onAddTask, onToggleTask }: WeekDayChecklistProps) {
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const composing = useRef(false);
  const addedTaskId = useRef<string | null>(null);

  useEffect(() => {
    const id = addedTaskId.current;
    if (id === null || !tasks.some((task) => task.id === id)) return;
    addedTaskId.current = null;
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [tasks]);

  function addTask() {
    const name = draft.trim();
    if (!name || composing.current) return;
    const id = onAddTask(name, date);
    if (id === null) return;
    addedTaskId.current = id;
    setDraft("");
    inputRef.current?.focus({ preventScroll: true });
  }

  return (
    <div className="min-w-0 space-y-1 text-foreground">
      <div className="flex items-center gap-1">
        <Input
          ref={inputRef}
          aria-label={`${date} 任务名称`}
          placeholder="添加任务"
          value={draft}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onCompositionStart={() => { composing.current = true; }}
          onCompositionEnd={() => { composing.current = false; }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing || composing.current) return;
            event.preventDefault();
            if (!event.repeat) addTask();
          }}
          className="h-6 rounded-md px-1.5 py-0 text-xs font-normal focus-visible:ring-1 md:text-xs"
        />
        <Button
          type="button"
          variant="outline"
          size="icon-xs"
          aria-label={`${date} 添加任务`}
          title="添加任务"
          disabled={!draft.trim()}
          onClick={addTask}
          className="rounded-md bg-transparent focus-visible:ring-1"
        >
          <Plus aria-hidden="true" />
        </Button>
      </div>
      {tasks.length > 0 && (
        <ul
          ref={listRef}
          aria-label={`${date} 任务清单`}
          className="max-h-[4.5rem] overflow-y-auto overscroll-y-contain pr-0.5"
        >
          {tasks.map((task) => (
            <li key={task.id}>
              <label className="flex h-6 cursor-pointer items-center gap-1 rounded-sm px-1 text-xs font-normal hover:bg-muted/50">
                <span
                  title={task.name}
                  className={task.done ? "min-w-0 flex-1 truncate text-muted-foreground line-through" : "min-w-0 flex-1 truncate"}
                >
                  {task.name}
                </span>
                <input
                  type="checkbox"
                  checked={task.done}
                  onChange={() => onToggleTask(task.id)}
                  className="size-3.5 shrink-0 cursor-pointer accent-primary outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
                />
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
