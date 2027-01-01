import { toast } from "sonner";
import { create } from "zustand";
import {
  toggleArchived,
  toggleFavorite,
  togglePinned,
  type Collection,
  type Link,
  type SmartCollection,
  type Stats,
  type Tag,
} from "@/lib/db";

type ToggleField = "is_favorite" | "is_pinned" | "is_archived";

const NO_STATS: Stats = {
  links: 0, collections: 0, tags: 0, pinned: 0, archived: 0, favourites: 0, visited: 0,
};

interface OrgState {
  links: Link[];
  stats: Stats;
  collections: Collection[];
  tags: Tag[];
  smart: SmartCollection[];
  linkTags: Record<number, Tag[]>;
  /** Pending reminder times per link id, soonest first. */
  reminders: Record<number, string[]>;
  /** Bumped after any change so App reloads everything. */
  version: number;
  /** Bumped when a toggle starts or ends, so a reload that overlapped one can be repeated. */
  toggleRevision: number;
  refresh: () => void;
  setLibrary: (links: Link[], stats: Stats) => void;
  replaceLink: (updated: Link) => void;
  /** Each resolves to the saved value, or null when nothing was changed. */
  optimisticToggleFavorite: (id: number) => Promise<boolean | null>;
  optimisticTogglePinned: (id: number) => Promise<boolean | null>;
  optimisticToggleArchived: (id: number) => Promise<boolean | null>;
}

/** What one link adds to each counter; mirrors the SQL in `get_stats`. */
function counts(link: Link) {
  const active = link.is_archived ? 0 : 1;
  return {
    links: active,
    pinned: link.is_pinned ? active : 0,
    favourites: link.is_favorite ? active : 0,
    visited: link.last_visited_at ? active : 0,
    archived: 1 - active,
  };
}

function withValue(state: OrgState, id: number, field: ToggleField, value: boolean): Partial<OrgState> {
  const current = state.links.find((link) => link.id === id);
  if (!current || current[field] === value) return {};
  const next: Link = { ...current, [field]: value };
  const before = counts(current);
  const after = counts(next);
  return {
    links: state.links.map((link) => (link.id === id ? next : link)),
    stats: {
      ...state.stats,
      links: state.stats.links + after.links - before.links,
      pinned: state.stats.pinned + after.pinned - before.pinned,
      favourites: state.stats.favourites + after.favourites - before.favourites,
      visited: state.stats.visited + after.visited - before.visited,
      archived: state.stats.archived + after.archived - before.archived,
    },
  };
}

export const useOrgStore = create<OrgState>()((set, get) => {
  // A second click on the same button is ignored until the first one finishes.
  const inFlight = new Set<string>();

  const toggle = async (
    id: number,
    field: ToggleField,
    command: (linkId: number) => Promise<boolean>,
  ): Promise<boolean | null> => {
    const key = `${id}:${field}`;
    const link = get().links.find((item) => item.id === id);
    if (!link || inFlight.has(key)) return null;
    inFlight.add(key);
    const previous = link[field];
    set((s) => ({ ...withValue(s, id, field, !previous), toggleRevision: s.toggleRevision + 1 }));
    try {
      const saved = await command(id);
      set((s) => ({ ...withValue(s, id, field, saved), toggleRevision: s.toggleRevision + 1 }));
      return saved;
    } catch (error) {
      console.error("Failed to update link", error);
      set((s) => ({ ...withValue(s, id, field, previous), toggleRevision: s.toggleRevision + 1 }));
      toast.error("Couldn't update the link.");
      return null;
    } finally {
      inFlight.delete(key);
    }
  };

  return {
    links: [], stats: NO_STATS, collections: [], tags: [], smart: [], linkTags: {}, reminders: {},
    version: 0,
    toggleRevision: 0,
    refresh: () => set((s) => ({ version: s.version + 1 })),
    setLibrary: (links, stats) => set({ links, stats }),
    replaceLink: (updated) =>
      set((s) => ({ links: s.links.map((link) => (link.id === updated.id ? updated : link)) })),
    optimisticToggleFavorite: (id) => toggle(id, "is_favorite", toggleFavorite),
    optimisticTogglePinned: (id) => toggle(id, "is_pinned", togglePinned),
    optimisticToggleArchived: (id) => toggle(id, "is_archived", toggleArchived),
  };
});
