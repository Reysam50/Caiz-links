import { Tooltip } from "radix-ui";
import { cn } from "@/lib/utils";

const STATUS: Record<string, { label: string; dot: string }> = {
  working: { label: "Working", dot: "bg-primary" },
  redirected: { label: "Redirected", dot: "bg-amber-500" },
  broken: { label: "Broken", dot: "bg-destructive" },
  unchecked: { label: "Unchecked", dot: "bg-muted-foreground" },
};

export function LinkHealthBadge({ status, lastCheckedAt }: { status: string; lastCheckedAt: string | null }) {
  const { label, dot } = STATUS[status] ?? STATUS.unchecked;
  const checked = lastCheckedAt ? `Last checked: ${new Date(lastCheckedAt).toLocaleString()}` : "Not checked yet";
  return (
    <Tooltip.Provider>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <button type="button" aria-label={`${label}. ${checked}`} className="relative z-20 flex size-5 shrink-0 items-center justify-center rounded-sm focus-visible:ring-2 focus-visible:ring-ring">
            <span aria-hidden="true" className={cn("size-2 rounded-full", dot)} />
          </button>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content sideOffset={4} className="z-50 rounded-md border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-md">
            {label} · {checked}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
