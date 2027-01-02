import { Archive, Pin, Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { Link } from "@/lib/db";
import { displayTitle } from "@/lib/display";
import { cn } from "@/lib/utils";
import { useOrgStore } from "@/stores/orgStore";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export function LinkToggles({ link }: { link: Link }) {
  const toggleFavorite = useOrgStore((s) => s.optimisticToggleFavorite);
  const togglePinned = useOrgStore((s) => s.optimisticTogglePinned);
  const toggleArchived = useOrgStore((s) => s.optimisticToggleArchived);
  const items = [
    { label: "Favourite", tip: link.is_favorite ? "Remove from favourites" : "Add to favourites", icon: Star, on: link.is_favorite, run: toggleFavorite, added: "Added to favourites", removed: "Removed from favourites" },
    { label: "Pin", tip: link.is_pinned ? "Unpin" : "Pin", icon: Pin, on: link.is_pinned, run: togglePinned, added: "Pinned", removed: "Unpinned" },
    { label: "Archive", tip: link.is_archived ? "Restore from archive" : "Archive", icon: Archive, on: link.is_archived, run: toggleArchived, added: "Archived", removed: "Restored from archive" },
  ];

  const toggle = async ({ run, added, removed }: (typeof items)[number]) => {
    // The store reverts and reports failures itself.
    const saved = await run(link.id);
    if (saved !== null) toast.success(saved ? added : removed);
  };

  return (
    <span className="relative z-20 flex shrink-0">
      {items.map((item) => (
        <Tooltip key={item.label} delayDuration={300}>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-pressed={item.on}
              aria-label={`${item.label} ${displayTitle(link)}`} onClick={() => void toggle(item)} className="focus-visible:ring-2 focus-visible:ring-ring">
              <item.icon aria-hidden="true" className={cn(item.on && "fill-current text-primary")} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            <p>{item.tip}</p>
          </TooltipContent>
        </Tooltip>
      ))}
    </span>
  );
}
