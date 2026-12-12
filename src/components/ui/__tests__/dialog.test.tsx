import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

afterEach(cleanup);

it("moves the dialog only from its header, clamps it at the edge, and supports keyboard reset", () => {
  render(
    <Dialog defaultOpen>
      <DialogContent>
        <DialogHeader><DialogTitle>编辑任务</DialogTitle></DialogHeader>
        <input aria-label="任务标题" />
      </DialogContent>
    </Dialog>,
  );
  const popup = screen.getByRole("dialog", { name: "编辑任务" });
  const heading = screen.getByRole("heading", { name: "编辑任务" });
  const header = heading.parentElement!;
  const capture = vi.fn();
  Object.defineProperty(header, "setPointerCapture", { value: capture });
  const offset = (axis: "x" | "y") => Number.parseFloat(popup.style.getPropertyValue(`--dialog-offset-${axis}`)) || 0;
  vi.spyOn(popup, "getBoundingClientRect").mockImplementation(() => new DOMRect(100 + offset("x"), 100 + offset("y"), 240, 180));

  const pointer = { bubbles: true, isPrimary: true, pointerId: 1, button: 0, clientX: 150, clientY: 130 };
  fireEvent(screen.getByRole("textbox"), new PointerEvent("pointerdown", pointer));
  fireEvent(popup, new PointerEvent("pointermove", { ...pointer, clientX: 10 }));
  expect(offset("x")).toBe(0);

  fireEvent(heading, new PointerEvent("pointerdown", pointer));
  expect(capture).toHaveBeenCalledWith(1);
  fireEvent(popup, new PointerEvent("pointermove", { ...pointer, clientX: 10 }));
  fireEvent(popup, new PointerEvent("pointerup", pointer));
  expect(popup.getBoundingClientRect().left).toBe(12);

  const move = screen.getByRole("button", { name: "移动或复位窗口" });
  fireEvent.keyDown(move, { key: "ArrowRight" });
  expect(popup.getBoundingClientRect().left).toBe(20);
  fireEvent.keyDown(move, { key: "Home" });
  expect(popup.getBoundingClientRect().left).toBe(100);
});
