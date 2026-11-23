import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { WeekColumnPicker } from "../week-column-picker";
import type { WeekDateRange } from "@/lib/types";

const dates = Array.from({ length: 7 }, (_, day) => new Date(2026, 10, 9 + day));
function Picker({ initial = [1, 2, 3, 4, 5, 6, 0] }: { initial?: number[] }) {
  const [days, setDays] = useState(initial);
  const [range, setRange] = useState<WeekDateRange | null>(null);
  return <>
    <WeekColumnPicker dates={dates} visibleWeekdays={days} today="2026-11-13" onChange={setDays} dateRange={range} onDateRangeChange={setRange} />
    <output aria-label="选中星期">{days.join(",")}</output>
    <output aria-label="日期窗口">{range ? `${range.beforeDays},${range.afterDays}` : "按星期"}</output>
  </>;
}

describe("week column picker", () => {
  it("selects arbitrary days, keeps at least one, and restores every day", async () => {
    render(<Picker initial={[5]} />);
    fireEvent.click(screen.getByRole("button", { name: "选择显示日期列" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: /周五/ }));
    expect(screen.getByLabelText("选中星期").textContent).toBe("5");
    fireEvent.click(screen.getByRole("checkbox", { name: /周日/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /周五/ }));
    expect(screen.getByLabelText("选中星期").textContent).toBe("0");
    fireEvent.click(screen.getByRole("button", { name: "显示全部" }));
    expect(screen.getByLabelText("选中星期").textContent).toBe("1,2,3,4,5,6,0");
  });

  it("can hide the earlier weekdays together while keeping today and the weekend", async () => {
    render(<Picker />);
    fireEvent.click(screen.getByRole("button", { name: "选择显示日期列" }));
    fireEvent.click(await screen.findByRole("button", { name: "只看今天及之后" }));
    expect(screen.getByLabelText("选中星期").textContent).toBe("5,6,0");
  });

  it("applies today plus three days and restores the prior weekday choices when switching back", async () => {
    render(<Picker initial={[2, 5]} />);
    const trigger = screen.getByRole("button", { name: "选择显示日期列" });
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByRole("button", { name: "按天数" }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "今天后（天）" }), { target: { value: "15" } });
    expect((screen.getByRole("button", { name: "应用" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByRole("spinbutton", { name: "今天后（天）" }), { target: { value: "3" } });
    expect(screen.getByText("含今天，共 4 天")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "应用" }));
    expect(screen.getByLabelText("日期窗口").textContent).toBe("0,3");

    fireEvent.click(trigger);
    expect(await screen.findByRole("button", { name: "按天数", pressed: true })).toBeTruthy();
    fireEvent.change(screen.getByRole("spinbutton", { name: "今天前（天）" }), { target: { value: "4" } });
    fireEvent.click(trigger);
    expect(screen.getByLabelText("日期窗口").textContent).toBe("0,3");
    fireEvent.click(trigger);
    expect((await screen.findByRole("spinbutton", { name: "今天前（天）" }) as HTMLInputElement).value).toBe("0");

    fireEvent.click(screen.getByRole("button", { name: "按星期" }));
    expect(screen.getByRole("checkbox", { name: /周二/, checked: true })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: /周五/, checked: true })).toBeTruthy();
    expect(screen.getByLabelText("日期窗口").textContent).toBe("0,3");
    fireEvent.click(screen.getByRole("button", { name: "应用" }));
    expect(screen.getByLabelText("日期窗口").textContent).toBe("按星期");
    expect(screen.getByLabelText("选中星期").textContent).toBe("2,5");
  });
});
