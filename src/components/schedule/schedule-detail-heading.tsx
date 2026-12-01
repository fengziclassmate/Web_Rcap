import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CollapsibleTrigger } from "@/components/ui/collapsible";

interface ScheduleDetailHeadingProps {
  title: string;
  icon: ReactNode;
  summary: ReactNode;
  legend?: ReactNode;
  open: boolean;
  action: {
    text: string;
    label?: string;
    icon: ReactNode;
    onClick: () => void;
    disabled?: boolean;
  };
}

export function ScheduleDetailHeading({ title, icon, summary, legend, open, action }: ScheduleDetailHeadingProps) {
  return (
    <header className="schedule-detail-heading">
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex shrink-0 text-stone-700" aria-hidden>{icon}</span>
        <h3 className="shrink-0 whitespace-nowrap text-sm leading-5 font-semibold text-stone-950">{title}</h3>
        <span className="min-w-0 truncate text-xs text-stone-600">{summary}</span>
        {legend && <div className="schedule-detail-legend">{legend}</div>}
      </div>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="schedule-detail-action"
        aria-label={action.label ?? action.text}
        title={action.label ?? action.text}
        disabled={action.disabled}
        onClick={action.onClick}
      >
        <span>{action.text}</span>
        {action.icon}
      </Button>
      <CollapsibleTrigger
        className="schedule-detail-toggle grid size-full place-items-center rounded-md text-stone-600 hover:bg-stone-100 hover:text-stone-950 focus-visible:outline-2 focus-visible:outline-ring"
        aria-label={open ? `折叠${title}` : `展开${title}`}
      >
        <ChevronDown className={`size-4 motion-safe:transition-transform ${open ? "" : "-rotate-90"}`} aria-hidden />
      </CollapsibleTrigger>
    </header>
  );
}
