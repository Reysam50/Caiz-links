import { Link2 } from "lucide-react";
import { LinkActions, SelectCheckbox, type LinkItemProps } from "@/components/link/LinkActions";
import { Dot } from "@/components/shared/pickers";
import { LinkToggles } from "@/components/link/LinkToggles";
import { displayTitle, useDisplayImage } from "@/lib/display";
import { useOrgStore } from "@/stores/orgStore";
import { useLongPress } from "@/hooks/use-long-press";
import { cn } from "@/lib/utils";

export function LinkListRow(props: LinkItemProps) {
  const { link, onOpen } = props;
  const [imageSrc, onImageError] = useDisplayImage(link);
  const tags = useOrgStore((s) => s.linkTags[link.id]) ?? [];
  const title = displayTitle(link);
  const { isSelecting, handlers } = useLongPress(link.id);
  const isSelected = useOrgStore((s) => s.selectedIds.has(link.id));

  return (
    <li {...handlers} className={cn("group flex select-none items-center gap-2 rounded-lg border bg-card p-2 text-card-foreground hover:border-ring", isSelected && "border-primary bg-primary/10")}>
      <SelectCheckbox id={link.id} title={title} />
      <button type="button" data-open-link onClick={() => onOpen(link)} aria-label={`Open ${title}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
        <span className="flex aspect-video w-12 shrink-0 items-center justify-center overflow-hidden rounded bg-muted">
          {imageSrc ? <img src={imageSrc} alt="" loading="lazy" onError={onImageError} className="size-full object-cover" />
            : <Link2 className="size-3 text-muted-foreground" aria-hidden="true" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{title}</span>
          <span className="block truncate text-xs text-muted-foreground">{link.url}</span>
        </span>
        <span className="hidden shrink-0 gap-1 text-xs md:flex">
          {tags.slice(0, 3).map((t) => <span key={t.id} className="flex items-center gap-1 rounded-full bg-muted px-2"><Dot color={t.color} />{t.name}</span>)}
          {tags.length > 3 && <span className="text-muted-foreground">+{tags.length - 3}</span>}
        </span>
      </button>
      <div className={cn("flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100 [&_button]:focus-visible:ring-2 [&_button]:focus-visible:ring-ring [&_button]:focus-visible:ring-offset-2 [&_button]:focus-visible:ring-offset-background", isSelecting && "invisible")}>
        <LinkToggles link={link} />
        <LinkActions {...props} />
      </div>
    </li>
  );
}
