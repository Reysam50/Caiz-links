export const isMac = navigator.userAgent.includes("Mac");

export const quickAddShortcutLabel = isMac ? "⌘K" : "Ctrl+K";

export function isQuickAddShortcut(event: KeyboardEvent): boolean {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    !event.repeat &&
    event.key.toLowerCase() === "k"
  );
}
