"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { MoveIcon, XIcon } from "lucide-react"
import { clampFloatingPosition } from "@/lib/floating-card"

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}


function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}


function DialogOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-black/10 duration-150 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className
      )}
      {...props}
    />
  )
}

type Point = { x: number; y: number }

function fitDialogOffset(popup: HTMLDivElement, current: Point, desired: Point) {
  const rect = popup.getBoundingClientRect()
  const viewport = window.visualViewport
  const left = rect.left - current.x - (viewport?.offsetLeft ?? 0)
  const top = rect.top - current.y - (viewport?.offsetTop ?? 0)
  const position = clampFloatingPosition(
    left + desired.x,
    top + desired.y,
    rect.width,
    rect.height,
    viewport?.width ?? (document.documentElement.clientWidth || window.innerWidth),
    viewport?.height ?? (document.documentElement.clientHeight || window.innerHeight)
  )
  return { x: position.x - left, y: position.y - top }
}

function DialogMoveHandle({ showCloseButton }: { showCloseButton: boolean }) {
  const buttonRef = React.useRef<HTMLButtonElement>(null)
  const offsetRef = React.useRef<Point>({ x: 0, y: 0 })
  const suppressClick = React.useRef(false)

  function setOffset(popup: HTMLDivElement, offset: Point) {
    offsetRef.current = offset
    popup.style.setProperty("--dialog-offset-x", `${offset.x}px`)
    popup.style.setProperty("--dialog-offset-y", `${offset.y}px`)
  }

  React.useEffect(() => {
    const button = buttonRef.current
    const popup = button?.closest<HTMLDivElement>('[data-slot="dialog-content"]')
    if (!button || !popup || !popup.querySelector('[data-slot="dialog-header"]')) return

    let gesture: { id: number; start: Point; offset: Point; moved: boolean } | null = null

    const start = (event: PointerEvent) => {
      const target = event.target
      if (!event.isPrimary || event.button !== 0 || !(target instanceof Element)) return
      if (target.closest('[data-slot="dialog-content"]') !== popup) return
      const header = target.closest<HTMLElement>('[data-slot="dialog-header"]')
      const control = target.closest("button, input, textarea, select, a, label, [contenteditable], [tabindex], [role=button], [role=link]")
      const handle = control === button ? button : header
      if (!handle || (control && control !== popup && control !== button)) return

      if (handle !== button) event.preventDefault()
      suppressClick.current = false
      gesture = {
        id: event.pointerId,
        start: { x: event.clientX, y: event.clientY },
        offset: offsetRef.current,
        moved: false,
      }
      handle.setPointerCapture(event.pointerId)
    }

    const move = (event: PointerEvent) => {
      if (!gesture || event.pointerId !== gesture.id) return
      const dx = event.clientX - gesture.start.x
      const dy = event.clientY - gesture.start.y
      if (!gesture.moved) {
        if (Math.hypot(dx, dy) < 4) return
        gesture.moved = true
        popup.setAttribute("data-dragging", "")
      }

      setOffset(popup, fitDialogOffset(popup, offsetRef.current, {
        x: gesture.offset.x + dx,
        y: gesture.offset.y + dy,
      }))
    }

    const finish = (event: PointerEvent) => {
      if (!gesture || event.pointerId !== gesture.id) return
      suppressClick.current = gesture.moved
      if (event.type === "pointercancel" && gesture.moved) {
        setOffset(popup, fitDialogOffset(popup, offsetRef.current, gesture.offset))
      }
      gesture = null
      popup.removeAttribute("data-dragging")
    }

    const stayVisible = () => {
      const offset = offsetRef.current
      if (offset.x !== 0 || offset.y !== 0) setOffset(popup, fitDialogOffset(popup, offset, offset))
    }

    const viewport = window.visualViewport
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(stayVisible)
    resizeObserver?.observe(popup)
    popup.addEventListener("pointerdown", start)
    popup.addEventListener("pointermove", move)
    popup.addEventListener("pointerup", finish)
    popup.addEventListener("pointercancel", finish)
    popup.addEventListener("lostpointercapture", finish)
    window.addEventListener("resize", stayVisible)
    viewport?.addEventListener("resize", stayVisible)
    viewport?.addEventListener("scroll", stayVisible)
    return () => {
      resizeObserver?.disconnect()
      popup.removeEventListener("pointerdown", start)
      popup.removeEventListener("pointermove", move)
      popup.removeEventListener("pointerup", finish)
      popup.removeEventListener("pointercancel", finish)
      popup.removeEventListener("lostpointercapture", finish)
      window.removeEventListener("resize", stayVisible)
      viewport?.removeEventListener("resize", stayVisible)
      viewport?.removeEventListener("scroll", stayVisible)
    }
  }, [])

  function moveWithKeyboard(event: React.KeyboardEvent<HTMLButtonElement>) {
    const popup = event.currentTarget.closest<HTMLDivElement>('[data-slot="dialog-content"]')
    if (!popup) return
    const step = event.shiftKey ? 32 : 8
    const directions: Partial<Record<string, Point>> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    }
    const direction = directions[event.key]
    if (event.key !== "Home" && !direction) return
    event.preventDefault()
    const offset = offsetRef.current
    setOffset(popup, direction ? fitDialogOffset(popup, offset, { x: offset.x + direction.x, y: offset.y + direction.y }) : { x: 0, y: 0 })
  }

  return (
    <Button
      ref={buttonRef}
      type="button"
      size="icon-sm"
      variant="ghost"
      className={cn("absolute top-2 hidden touch-none cursor-grab text-muted-foreground group-has-[[data-slot=dialog-header]]/dialog:inline-flex group-data-dragging/dialog:cursor-grabbing", showCloseButton ? "right-10" : "right-2")}
      aria-label="移动或复位窗口"
      title="拖动或用方向键移动，点击或按 Home 复位"
      onKeyDown={moveWithKeyboard}
      onClick={(event) => {
        const popup = event.currentTarget.closest<HTMLDivElement>('[data-slot="dialog-content"]')
        if (popup && (!suppressClick.current || event.detail === 0)) setOffset(popup, { x: 0, y: 0 })
      }}
    >
      <MoveIcon aria-hidden="true" />
    </Button>
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean
}) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className={cn(
          "group/dialog fixed top-1/2 left-1/2 z-50 mt-[var(--dialog-offset-y,0px)] ml-[var(--dialog-offset-x,0px)] grid max-h-[calc(100dvh-3rem)] overflow-y-auto overscroll-contain w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl bg-popover p-4 text-sm text-popover-foreground ring-1 ring-foreground/10 transition-none duration-150 outline-none sm:max-w-sm data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            render={
              <Button
                variant="ghost"
                className="absolute top-2 right-2"
                size="icon-sm"
              />
            }
          >
            <XIcon
            />
            <span className="sr-only">关闭</span>
          </DialogPrimitive.Close>
        )}
        <DialogMoveHandle showCloseButton={showCloseButton} />
      </DialogPrimitive.Popup>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex touch-none cursor-grab select-none flex-col gap-2 pr-16 group-data-dragging/dialog:cursor-grabbing", className)}
      {...props}
    />
  )
}


function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "font-heading text-base leading-none font-medium",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
}
