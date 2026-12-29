import { ChevronRight, Clock, Folder, Hash, House, LayoutGrid, Link2, Pencil, Pin, Star, Archive, type LucideIcon } from "lucide-react";

import { LinkCard } from "@/components/link/LinkCard";
import { EmptyState } from "@/components/shell/EmptyState";
import { Button } from "@/components/ui/button";
import type { Link, Stats } from "@/lib/db";
import { linksForView } from "@/lib/views";
import { useUiStore, type ActiveView } from "@/stores/uiStore";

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
        <ul className="flex gap-2 overflow-x-auto pb-2">
          {links.slice(0, 10).map((link) => (
            <LinkCard key={link.id} link={link} className="w-80 shrink-0" {...actions} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function Dashboard({ links, stats, actions }: DashboardProps) {
  const cards = [
    { label: "Links", value: stats.links, icon: Link2 },
    { label: "Collections", value: stats.collections, icon: Folder },
    { label: "Tags", value: stats.tags, icon: Hash },
    { label: "Pinned", value: stats.pinned, icon: Pin },
    { label: "Archived", value: stats.archived, icon: Archive },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="flex items-center gap-2 text-2xl font-medium tracking-tight">
          <House className="size-5 text-primary" aria-hidden="true" />
          Dashboard
        </h1>
        <div className="flex gap-1">
          <Button variant="ghost" size="sm" disabled title="Coming in a later update">
            <Pencil aria-hidden="true" />
            Edit Layout
          </Button>
          <Button variant="ghost" size="icon-sm" disabled aria-label="Change dashboard view (coming later)">
            <LayoutGrid aria-hidden="true" />
          </Button>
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
      <Row title="Favourites" icon={Star} view="favourites" links={linksForView("favourites", links)} empty="Marking favourites arrives in a later update." actions={actions} />
    </div>
  );
}