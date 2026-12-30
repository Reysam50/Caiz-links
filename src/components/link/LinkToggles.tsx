import { Archive, Pin, Star } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { toggleArchived, toggleFavorite, togglePinned, type Link } from "@/lib/db";
import { displayTitle } from "@/lib/display";
import { cn } from "@/lib/utils";
import { useOrgStore } from "@/stores/orgStore";

export function LinkToggles({ link }: { link: Link }) {
  const refresh = useOrgStore((s) => s.refresh);
  const [busy, setBusy] = useState(false);
  const items = [
    { label: "Favourite", icon: Star, on: link.is_favorite, run: toggleFavorite, added: "Added to favourites", removed: "Removed from favourites" },
    { label: "Pin", icon: Pin, on: link.is_pinned, run: togglePinned, added: "Pinned", removed: "Unpinned" },
    { label: "Archive", icon: Archive, on: link.is_archived, run: toggleArchived, added: "Archived", removed: "Restored from archive" },
  ];

  const toggle = async ({ run, added, removed }: (typeof items)[number]) => {
    setBusy(true);
    try {
      toast.success((await run(link.id)) ? added : removed);
      refresh();
    } catch (error) {
      console.error("Failed to update link", error);
      toast.error("Couldn't update the link.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="relative z-20 flex shrink-0">
      {items.map((item) => (
        <Button key={item.label} variant="ghost" size="icon-sm" disabled={busy} aria-pressed={item.on}
          aria-label={`${item.label} ${displayTitle(link)}`} onClick={() => void toggle(item)} className="focus-visible:ring-2">
          <item.icon aria-hidden="true" className={cn(item.on && "fill-current text-primary")} />
        </Button>
      ))}
    </span>
  );
}
