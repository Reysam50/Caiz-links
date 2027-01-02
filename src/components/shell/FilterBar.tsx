import { Check, ChevronDown, LayoutGrid, List, Pin, Rows3, Star } from "lucide-react";
import { Select, Toggle } from "radix-ui";
import { Button } from "@/components/ui/button";
import { useOrgStore } from "@/stores/orgStore";
import { useUiStore, type FilterStatus, type SortBy, type SortDir, type ViewMode } from "@/stores/uiStore";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface Option { value: string; label: string }

function Choice({ label, value, options, onChange }: { label: string; value: string; options: Option[]; onChange: (value: string) => void }) {
  return (
    <Select.Root value={value} onValueChange={onChange}>
      <Select.Trigger asChild>
        <Button variant="outline" size="sm" aria-label={label} className="focus-visible:ring-2">
          <Select.Value />
          <ChevronDown aria-hidden="true" />
        </Button>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content position="popper" className="z-50 max-h-60 overflow-y-auto rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-md">
          <Select.Viewport>
            {options.map((o) => (
              <Select.Item key={o.value} value={o.value} className="flex cursor-default items-center justify-between gap-3 rounded-md px-2 py-1 outline-none data-highlighted:bg-muted">
                <Select.ItemText>{o.label}</Select.ItemText>
                <Select.ItemIndicator><Check className="size-3" aria-hidden="true" /></Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}

const MODES = [
  { mode: "grid", label: "Grid view", icon: LayoutGrid },
  { mode: "list", label: "List view", icon: List },
  { mode: "compact", label: "Compact view", icon: Rows3 },
] satisfies { mode: ViewMode; label: string; icon: typeof List }[];

const SORTS: (Option & { by: SortBy; dir: SortDir })[] = [
  { value: "newest", label: "Newest", by: "created_at", dir: "desc" },
  { value: "oldest", label: "Oldest", by: "created_at", dir: "asc" },
  { value: "az", label: "A-Z", by: "title", dir: "asc" },
  { value: "visited", label: "Recently Visited", by: "last_visited_at", dir: "desc" },
];

const STATUSES: (Option & { value: FilterStatus | "all" })[] = [
  { value: "all", label: "Any status" },
  { value: "working", label: "Working" },
  { value: "redirected", label: "Redirected" },
  { value: "broken", label: "Broken" },
  { value: "unchecked", label: "Unchecked" },
];

export function FilterBar() {
  const ui = useUiStore();
  const collections = useOrgStore((s) => s.collections);
  const toggles = [
    { label: "Favourites only", icon: Star, on: ui.filterFavorites, set: ui.setFilterFavorites },
    { label: "Pinned only", icon: Pin, on: ui.filterPinned, set: ui.setFilterPinned },
  ];

  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <div role="group" aria-label="View mode" className="flex gap-1">
        {MODES.map(({ mode, label, icon: Icon }) => (
          <Tooltip key={mode} delayDuration={300}>
            <Toggle.Root asChild pressed={ui.viewMode === mode} onPressedChange={() => ui.setViewMode(mode)}>
              <TooltipTrigger asChild>
                <Button variant={ui.viewMode === mode ? "secondary" : "ghost"} size="icon-sm" aria-label={label} className="focus-visible:ring-2"><Icon aria-hidden="true" /></Button>
              </TooltipTrigger>
            </Toggle.Root>
            <TooltipContent>
              <p>{label}</p>
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
      <div className="flex flex-wrap gap-1">
        <Choice label="Sort links" options={SORTS}
          value={SORTS.find((s) => s.by === ui.sortBy && s.dir === ui.sortDir)?.value ?? "newest"}
          onChange={(value) => { const s = SORTS.find((o) => o.value === value); if (s) ui.setSort(s.by, s.dir); }} />
        <Choice label="Filter by status" options={STATUSES} value={ui.filterStatus ?? "all"}
          onChange={(value) => ui.setFilterStatus(STATUSES.find((s) => s.value === value && s.value !== "all")?.value as FilterStatus ?? null)} />
        {ui.activeView !== "collections" && (
          <Choice label="Filter by collection" value={String(ui.filterCollectionId ?? "all")}
            options={[{ value: "all", label: "All collections" }, ...collections.map((c) => ({ value: String(c.id), label: c.name }))]}
            onChange={(value) => ui.setFilterCollectionId(value === "all" ? null : Number(value))} />
        )}
        {toggles.map(({ label, icon: Icon, on, set }) => (
          <Tooltip key={label} delayDuration={300}>
            <Toggle.Root asChild pressed={on} onPressedChange={set}>
              <TooltipTrigger asChild>
                <Button variant={on ? "secondary" : "ghost"} size="icon-sm" aria-label={label} className="focus-visible:ring-2"><Icon aria-hidden="true" /></Button>
              </TooltipTrigger>
            </Toggle.Root>
            <TooltipContent>
              <p>{label}</p>
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
    </div>
  );
}
