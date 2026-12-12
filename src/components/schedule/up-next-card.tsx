"use client";

import { format, isSameDay } from "date-fns";
import { ArrowUpRight } from "lucide-react";
import { nextEventTiming } from "@/lib/event-timing";
import { formatMinutes } from "@/lib/date-utils";
import type { ScheduleEvent } from "@/lib/types";

export function UpNextCard({ next, now, onOpenEvent }: {
  next: ReturnType<typeof nextEventTiming>;
  now: Date;
  onOpenEvent: (event: ScheduleEvent) => void;
}) {
  if (!next) return <p className="floating-empty">接下来没有待进行的日程</p>;

  const stamp = (date: Date) => format(date, isSameDay(date, now) ? "HH:mm" : "M/d HH:mm");
  const active = next.phase === "进行中";
  const remaining = Math.max(0, Math.ceil((+(active ? next.end : next.start) - +now) / 60000));

  return <div>
    <div className="floating-next">
      <h2 className="floating-next-title">{next.event.title}</h2>
      <p className="floating-next-time"><time dateTime={next.start.toISOString()}>{stamp(next.start)}</time>–<time dateTime={next.end.toISOString()}>{stamp(next.end)}</time></p>
      <div className="floating-next-footer">
        <p className="floating-countdown"><strong>{formatMinutes(remaining)}</strong><span>{active ? "后结束" : "后开始"}</span></p>
        <button type="button" className="floating-next-action" onClick={() => onOpenEvent(next.event)}>查看日程<ArrowUpRight aria-hidden="true" className="size-3.5" /></button>
      </div>
    </div>
    {next.conflicts > 0 && <p className="floating-conflict">与 {next.conflicts} 项日程时间重叠</p>}
    {next.event.requirements.length > 0 && <div className="floating-requirements">
      <p>准备事项</p>
      <ul>{next.event.requirements.slice(0, 3).map((item, i) => <li key={i}>{item}</li>)}</ul>
      {next.event.requirements.length > 3 && <p>另有 {next.event.requirements.length - 3} 项</p>}
    </div>}
  </div>;
}
