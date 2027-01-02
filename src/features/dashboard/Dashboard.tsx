import { ChevronRight, Clock, Folder, Hash, House, LayoutGrid, Link2, List, Pin, Rows3, Star, Archive, type LucideIcon } from "lucide-react";
import { useUiStore, type ActiveView, type ViewMode } from "@/stores/uiStore";

import { LinkCard } from "@/components/link/LinkCard";
import { LinkListRow } from "@/components/link/LinkListRow";
import { LinkCompactRow } from "@/components/link/LinkCompactRow";
import { EmptyState } from "@/components/shell/EmptyState";
import { Button } from "@/components/ui/button";
import type { Link, Stats } from "@/lib/db";
import { linksForView } from "@/lib/views";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export interface CardActions {
  onDelete: () => void;
  onOpen: (link: Link) => void;
  onRefreshed: (link: Link) => void;
  ensureFeatures: () => Promise<boolean>;
}

interface DashboardProps {
  links: Link[];
  stats: Stats;
  actions: CardActions;
}

interface StatCard {
  label: string;
  value: number;
  icon: LucideIcon;
}

interface RowProps {
  title: string;
  icon: LucideIcon;
  view: ActiveView;
  links: Link[];
  empty: string;
  actions: CardActions;
}

function Row({ title, icon: Icon, view, links, empty, actions }: RowProps) {
  const setView = useUiStore((state) => state.setView);
  const viewMode = useUiStore((s) => s.viewMode);
  const Item = viewMode === "list" ? LinkListRow : viewMode === "compact" ? LinkCompactRow : LinkCard;

  return (
    <section aria-label={title} className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <Icon className="size-4 text-primary" aria-hidden="true" />
          {title}
        </h2>
        <Button variant="ghost" size="sm" className="focus-visible:ring-2" onClick={() => setView(view)} aria-label={`View all ${title}`}>
          View All
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
      {links.length === 0 ? (
        <EmptyState icon={Icon} title="Nothing here yet" description={empty} />
      ) : (
        <ul className={viewMode === "grid" ? "flex gap-2 overflow-x-auto pb-2" : "flex flex-col gap-1"}>
          {links.slice(0, 10).map((link) => (
            <Item key={link.id} link={link} className={viewMode === "grid" ? "w-80 shrink-0" : "w-full"} {...actions} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function Dashboard({ links, stats, actions }: DashboardProps) {
  const cards: StatCard[] = [
    { label: "Links", value: stats.links, icon: Link2 },
    { label: "Collections", value: stats.collections, icon: Folder },
    { label: "Tags", value: stats.tags, icon: Hash },
    { label: "Pinned", value: stats.pinned, icon: Pin },
    { label: "Archived", value: stats.archived, icon: Archive },
  ];

  const viewMode = useUiStore((s) => s.viewMode);
  const setViewMode = useUiStore((s) => s.setViewMode);

  const cycleView = () => {
    const next: ViewMode = viewMode === "grid" ? "list" : viewMode === "list" ? "compact" : "grid";
    setViewMode(next);
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="flex items-center gap-2 text-2xl font-medium tracking-tight">
          <House className="size-5 text-primary" aria-hidden="true" />
          Dashboard
        </h1>
        <div className="flex gap-1">
          <Tooltip delayDuration={300}>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" className="focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Current view: ${viewMode}. Click to change.`} onClick={cycleView}>
                {viewMode === "grid" ? <LayoutGrid aria-hidden="true" /> : viewMode === "list" ? <List aria-hidden="true" /> : <Rows3 aria-hidden="true" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p>Change view</p>
            </TooltipContent>
          </Tooltip>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        {cards.map(({ label, value, icon: Icon }) => (
          <div key={label} className="relative flex flex-col items-end rounded-xl border bg-card p-3 pl-16">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-3xl tabular-nums">{value}</dd>
            <Icon className="absolute left-3 top-1/2 size-11 -translate-y-1/2 rounded-lg bg-muted p-3 text-primary" aria-hidden="true" />
          </div>
        ))}
      </dl>

      <Row title="Recent Links" icon={Clock} view="recent" links={linksForView("library", links)} empty="Links you save appear here, newest first." actions={actions} />
      <Row title="Favourites" icon={Star} view="favourites" links={linksForView("favourites", links)} empty="Star a link and it appears here." actions={actions} />
    </div>
  );
}