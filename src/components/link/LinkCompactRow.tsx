import { LinkActions, type LinkItemProps } from "@/components/link/LinkActions";
import { displayTitle } from "@/lib/display";
import { cn } from "@/lib/utils";

export function LinkCompactRow(props: LinkItemProps) {
  const { link, onOpen } = props;
  const title = displayTitle(link);
  const dot = link.status === "working" ? "bg-primary" : link.status === "redirected" ? "bg-amber-500" : link.status === "broken" ? "bg-destructive" : "bg-muted-foreground";

  return (
    <li className="group flex items-center gap-2 border-b px-2 hover:bg-muted">
      <span className={cn("size-2 shrink-0 rounded-full", dot)} title={link.status} aria-hidden="true" />
      <button type="button" onClick={() => onOpen(link)} className="flex min-w-0 flex-1 gap-3 rounded-sm py-1 text-left text-sm focus-visible:ring-2 focus-visible:ring-ring">
        <span className="max-w-[60%] truncate">{title}</span>
        <span className="truncate text-muted-foreground">{link.url}</span>
        <span className="sr-only">Status: {link.status}</span>
      </button>
      <LinkActions {...props} className="opacity-0" />
    </li>
  );
}
