"use client";

import { Popover } from "@base-ui/react/popover";
import { format } from "date-fns";
import { zhCN } from "date-fns/locale";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { maxWeekRangeDays } from "@/lib/date-utils";
import type { WeekDateRange } from "@/lib/types";

export function WeekColumnPicker({ dates, visibleWeekdays, today, onChange, dateRange, onDateRangeChange }: {
  dates: Date[];
  visibleWeekdays: number[];
  today: string;
  onChange: (weekdays: number[]) => void;
  dateRange?: WeekDateRange | null;
  onDateRangeChange?: (range: WeekDateRange | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"weekday" | "range">("weekday");
  const [draftWeekdays, setDraftWeekdays] = useState(visibleWeekdays);
  const [beforeDaysText, setBeforeDaysText] = useState("0");
  const [afterDaysText, setAfterDaysText] = useState("3");
  const includesToday = dates.some((date) => format(date, "yyyy-MM-dd") === today);
  const weekdaySelection = dateRange ? draftWeekdays : visibleWeekdays;
  const updateWeekdays = dateRange ? setDraftWeekdays : onChange;
  const beforeDays = Number(beforeDaysText);
  const afterDays = Number(afterDaysText);
  const validRange = beforeDaysText !== "" && afterDaysText !== "" &&
    [beforeDays, afterDays].every((days) => Number.isInteger(days) && days >= 0 && days <= maxWeekRangeDays);

  function changeOpen(next: boolean) {
    if (next) {
      setMode(dateRange ? "range" : "weekday");
      setDraftWeekdays(visibleWeekdays);
      setBeforeDaysText(String(dateRange?.beforeDays ?? 0));
      setAfterDaysText(String(dateRange?.afterDays ?? 3));
    }
    setOpen(next);
  }

  return <Popover.Root open={open} onOpenChange={changeOpen}>
    <Popover.Trigger render={<Button type="button" variant="outline" size="sm" className="h-8 border-[0.5px] px-2.5 text-xs" aria-label="选择显示日期列" />}>
      显示列 {dateRange ? `${dateRange.beforeDays + dateRange.afterDays + 1} 天` : `${visibleWeekdays.length}/7`}
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Positioner side="bottom" align="end" sideOffset={8} className="z-[100]">
        <Popover.Popup className="max-h-[var(--available-height)] w-64 overflow-y-auto rounded-md border-[0.5px] border-border bg-popover p-3 text-popover-foreground">
          <Popover.Title className="mb-2 text-sm font-semibold">显示日期列</Popover.Title>
          {onDateRangeChange && (
            <div role="group" aria-label="日期列显示方式" className="mb-2 grid grid-cols-2 gap-1 rounded-md bg-muted p-1">
              <Button type="button" size="sm" variant={mode === "weekday" ? "outline" : "ghost"} aria-pressed={mode === "weekday"} onClick={() => setMode("weekday")}>按星期</Button>
              <Button type="button" size="sm" variant={mode === "range" ? "outline" : "ghost"} aria-pressed={mode === "range"} onClick={() => setMode("range")}>按天数</Button>
            </div>
          )}
          {mode === "range" && onDateRangeChange ? (
            <form onSubmit={(event) => {
              event.preventDefault();
              if (!validRange) return;
              onDateRangeChange({ beforeDays, afterDays });
              setOpen(false);
            }}>
              <div className="grid grid-cols-2 gap-3 py-1 text-xs">
                <label className="grid gap-1.5">
                  今天前（天）
                  <Input type="number" min={0} max={maxWeekRangeDays} step={1} required value={beforeDaysText} onChange={(event) => setBeforeDaysText(event.target.value)} />
                </label>
                <label className="grid gap-1.5">
                  今天后（天）
                  <Input type="number" min={0} max={maxWeekRangeDays} step={1} required value={afterDaysText} onChange={(event) => setAfterDaysText(event.target.value)} />
                </label>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2">
                <p className="text-xs text-muted-foreground">{validRange ? `含今天，共 ${beforeDays + afterDays + 1} 天` : `请输入 0–${maxWeekRangeDays} 的整数`}</p>
                <Button type="submit" size="sm" disabled={!validRange}>应用</Button>
              </div>
            </form>
          ) : (
            <>
              <div className="space-y-1">
                {dates.map((date) => {
                  const day = date.getDay();
                  const checked = weekdaySelection.includes(day);
                  const label = format(date, "EEE", { locale: zhCN });
                  return <label key={day} className="flex min-h-9 cursor-pointer items-center gap-3 rounded px-2 text-xs hover:bg-accent">
                    <Checkbox
                      checked={checked}
                      disabled={checked && weekdaySelection.length === 1}
                      aria-label={`显示${label}`}
                      onCheckedChange={(next) => updateWeekdays(dates.map((item) => item.getDay()).filter((item) => item === day ? next === true : weekdaySelection.includes(item)))}
                    />
                    <span>{label}</span><span className="ml-auto tabular-nums text-muted-foreground">{format(date, "M/d")}</span>
                  </label>;
                })}
              </div>
              <div className="mt-2 flex flex-wrap gap-2 border-t border-border pt-2">
                <Button type="button" variant="outline" size="xs" onClick={() => updateWeekdays(dates.map((date) => date.getDay()))}>显示全部</Button>
                {includesToday && <Button type="button" variant="outline" size="xs" onClick={() => updateWeekdays(dates.filter((date) => format(date, "yyyy-MM-dd") >= today).map((date) => date.getDay()))}>只看今天及之后</Button>}
                {dateRange && onDateRangeChange && <Button type="button" size="xs" onClick={() => {
                  if (draftWeekdays !== visibleWeekdays) onChange(draftWeekdays);
                  onDateRangeChange(null);
                  setOpen(false);
                }}>应用</Button>}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">按星期记忆，至少保留一天</p>
            </>
          )}
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  </Popover.Root>;
}
