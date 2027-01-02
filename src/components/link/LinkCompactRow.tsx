import { LinkActions, SelectCheckbox, type LinkItemProps } from "@/components/link/LinkActions";
import { displayTitle } from "@/lib/display";
import { useLongPress } from "@/hooks/use-long-press";
import { cn } from "@/lib/utils";
import { useOrgStore } from "@/stores/orgStore";

export function LinkCompactRow(props: LinkItemProps) {
  const { link, onOpen } = props;
  const title = displayTitle(link);
  const { isSelecting, handlers } = useLongPress(link.id);
  const isSelected = useOrgStore((s) => s.selectedIds.has(link.id));
  const dot = link.status === "working" ? "bg-primary" : link.status === "redirected" ? "bg-amber-500" : link.status === "broken" ? "bg-destructive" : "bg-muted-foreground";

  return (
    <li {...handlers} className={cn("group flex select-none items-center gap-2 border-b px-2 hover:bg-muted", isSelected && "bg-primary/10 hover:bg-primary/15")}>
      <SelectCheckbox id={link.id} title={title} />
      <span className={cn("size-2 shrink-0 rounded-full", dot)} title={link.status} aria-hidden="true" />
      <button type="button" data-open-link onClick={() => onOpen(link)} className="flex min-w-0 flex-1 gap-3 rounded-sm py-1 text-left text-sm focus-visible:ring-2 focus-visible:ring-ring">
        <span className="max-w-[60%] truncate">{title}</span>
        <span className="truncate text-muted-foreground">{link.url}</span>
        <span className="sr-only">Status: {link.status}</span>
      </button>
      <LinkActions {...props} className={cn("opacity-0", isSelecting && "invisible")} />
    </li>
  );
}
