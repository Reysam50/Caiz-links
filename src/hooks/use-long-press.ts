import { useEffect, useRef, type MouseEvent, type PointerEvent } from "react";
import { useOrgStore } from "@/stores/orgStore";

/** How long a press must last to start selecting. */
const HOLD_MS = 800;
/** Moving further than this is a drag or a scroll, not a hold. */
const SLOP_PX = 8;

/**
 * Holding a link starts selection mode. While it is on, a click anywhere on a link
 * ticks or unticks it instead of opening it.
 */
export function useLongPress(id: number) {
  const isSelecting = useOrgStore((s) => s.selectedIds.size > 0);
  const toggleSelection = useOrgStore((s) => s.toggleSelection);
  const timer = useRef<number | undefined>(undefined);
  const start = useRef({ x: 0, y: 0 });
  const held = useRef(false);

  const cancel = () => window.clearTimeout(timer.current);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  /** False for dialogs and popovers, whose events bubble here from outside the link. */
  const isInside = (container: Element, target: EventTarget) =>
    target instanceof Element && container.contains(target);
  const isCheckbox = (target: EventTarget) =>
    target instanceof Element && target.closest("[role=checkbox]") !== null;

  const handlers = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      held.current = false;
      cancel();
      if (isSelecting || event.button !== 0 || !isInside(event.currentTarget, event.target)) return;
      // Holding an action button must not start selecting. The open button is allowed.
      const control = (event.target as Element).closest("button, a, input");
      if (control && !control.hasAttribute("data-open-link")) return;
      start.current = { x: event.clientX, y: event.clientY };
      timer.current = window.setTimeout(() => {
        held.current = true;
        toggleSelection(id);
      }, HOLD_MS);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > SLOP_PX) cancel();
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onClickCapture: (event: MouseEvent<HTMLElement>) => {
      if (!isInside(event.currentTarget, event.target)) return;
      // Releasing after a hold also clicks; that click must neither open nor untick.
      const endsHold = held.current && event.detail > 0;
      held.current = false;
      if (!endsHold && (!isSelecting || isCheckbox(event.target))) return;
      event.preventDefault();
      event.stopPropagation();
      if (!endsHold) toggleSelection(id);
    },
    // A long touch would otherwise open the context menu.
    onContextMenu: (event: MouseEvent<HTMLElement>) => {
      if (held.current) event.preventDefault();
    },
  };

  return { isSelecting, handlers };
}
