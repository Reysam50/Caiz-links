import { toast } from "sonner";
import { create } from "zustand";
import {
  batchAssignTagsToLink,
  batchDelete,
  batchMoveToCollection,
  batchToggleArchived,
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
  /** Links ticked for a bulk action. */
  selectedIds: ReadonlySet<number>;
  toggleSelection: (id: number) => void;
  clearSelection: () => void;
  selectAll: (ids: number[]) => void;
  /** Each resolves to whether the change was saved. On failure it is undone and the selection kept. */
  batchDelete: (ids: number[]) => Promise<boolean>;
  batchSetArchived: (ids: number[], archived: boolean) => Promise<boolean>;
  batchMove: (ids: number[], collectionId: number | null) => Promise<boolean>;
  batchTag: (ids: number[], tagIds: number[]) => Promise<boolean>;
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

/** Changes several links at once, keeping the counters in step. */
function patched(state: OrgState, ids: number[], patch: (link: Link) => Link): Partial<OrgState> {
  const targets = new Set(ids);
  const stats = { ...state.stats };
  const links = state.links.map((link) => {
    if (!targets.has(link.id)) return link;
    const next = patch(link);
    const before = counts(link);
    const after = counts(next);
    for (const key of Object.keys(before) as (keyof typeof before)[]) stats[key] += after[key] - before[key];
    return next;
  });
  return { links, stats };
}

/** Adds (1) or takes away (-1) whole links from the counters. */
function tallied(stats: Stats, links: Link[], sign: 1 | -1): Stats {
  const next = { ...stats };
  for (const link of links) {
    const added = counts(link);
    for (const key of Object.keys(added) as (keyof typeof added)[]) next[key] += sign * added[key];
  }
  return next;
}

/** The order `get_links` returns. */
const newestFirst = (a: Link, b: Link) => b.created_at.localeCompare(a.created_at) || b.id - a.id;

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

  const bump = (change: (state: OrgState) => Partial<OrgState>) =>
    set((s) => ({ ...change(s), toggleRevision: s.toggleRevision + 1 }));

  /** Shows the change at once, then saves it, undoing it if saving fails. */
  const batch = async (
    ids: number[],
    apply: (state: OrgState) => Partial<OrgState>,
    revert: (state: OrgState) => Partial<OrgState>,
    command: () => Promise<void>,
  ): Promise<boolean> => {
    bump(apply);
    try {
      await command();
    } catch (error) {
      console.error("Bulk action failed", error);
      bump(revert);
      return false;
    }
    // Only what was acted on is unticked; anything selected meanwhile stays.
    bump((s) => {
      const selectedIds = new Set(s.selectedIds);
      for (const id of ids) selectedIds.delete(id);
      return { selectedIds, version: s.version + 1 };
    });
    return true;
  };

  return {
    links: [], stats: NO_STATS, collections: [], tags: [], smart: [], linkTags: {}, reminders: {},
    version: 0,
    toggleRevision: 0,
    refresh: () => set((s) => ({ version: s.version + 1 })),
    // SQLite can reuse a deleted id, so ticks for links that are gone are dropped.
    setLibrary: (links, stats) =>
      set((s) => {
        const alive = new Set(links.map((link) => link.id));
        return { links, stats, selectedIds: new Set([...s.selectedIds].filter((id) => alive.has(id))) };
      }),
    replaceLink: (updated) =>
      set((s) => ({ links: s.links.map((link) => (link.id === updated.id ? updated : link)) })),
    optimisticToggleFavorite: (id) => toggle(id, "is_favorite", toggleFavorite),
    optimisticTogglePinned: (id) => toggle(id, "is_pinned", togglePinned),
    optimisticToggleArchived: (id) => toggle(id, "is_archived", toggleArchived),
    selectedIds: new Set<number>(),
    toggleSelection: (id) =>
      set((s) => {
        const selectedIds = new Set(s.selectedIds);
        if (!selectedIds.delete(id)) selectedIds.add(id);
        return { selectedIds };
      }),
    clearSelection: () => set({ selectedIds: new Set<number>() }),
    selectAll: (ids) => set({ selectedIds: new Set(ids) }),
    batchDelete: (ids) => {
      const targets = new Set(ids);
      const removed = get().links.filter((link) => targets.has(link.id));
      return batch(
        ids,
        (s) => ({ links: s.links.filter((link) => !targets.has(link.id)), stats: tallied(s.stats, removed, -1) }),
        (s) => ({ links: [...s.links, ...removed].sort(newestFirst), stats: tallied(s.stats, removed, 1) }),
        () => batchDelete(ids),
      );
    },
    batchSetArchived: (ids, archived) => {
      // The command flips each link, so only those in the other state are sent.
      const wanted = new Set(ids);
      const changing = get().links.filter((l) => wanted.has(l.id) && l.is_archived !== archived).map((l) => l.id);
      return batch(
        ids,
        (s) => patched(s, changing, (link) => ({ ...link, is_archived: archived })),
        (s) => patched(s, changing, (link) => ({ ...link, is_archived: !archived })),
        () => batchToggleArchived(changing),
      );
    },
    batchMove: (ids, collectionId) => {
      const previous = new Map(get().links.map((link) => [link.id, link.collection_id]));
      return batch(
        ids,
        (s) => patched(s, ids, (link) => ({ ...link, collection_id: collectionId })),
        (s) => patched(s, ids, (link) => ({ ...link, collection_id: previous.get(link.id) ?? null })),
        () => batchMoveToCollection(ids, collectionId),
      );
    },
    batchTag: (ids, tagIds) => {
      const { linkTags, tags } = get();
      const chosen = tags.filter((tag) => tagIds.includes(tag.id));
      return batch(
        ids,
        (s) => {
          const next = { ...s.linkTags };
          for (const id of ids) next[id] = chosen;
          return { linkTags: next };
        },
        (s) => {
          const next = { ...s.linkTags };
          for (const id of ids) next[id] = linkTags[id] ?? [];
          return { linkTags: next };
        },
        () => batchAssignTagsToLink(ids, tagIds),
      );
    },
  };
});
