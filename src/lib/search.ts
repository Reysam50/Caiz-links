import Fuse from "fuse.js";
import { displayDescription, displayTitle } from "@/lib/display";
import type { Collection, Link, Tag } from "@/lib/db";
import type { FilterStatus, SortBy, SortDir } from "@/stores/uiStore";

export interface Filters {
  filterStatus: FilterStatus | null;
  filterCollectionId: number | null;
  filterFavorites: boolean;
  filterPinned: boolean;
}

interface SearchContext { linkTags: Record<number, Tag[]>; collections: Collection[] }

export function filterAndSortLinks(
  links: Link[],
  query: string,
  filters: Filters,
  sort: { sortBy: SortBy; sortDir: SortDir },
  { linkTags, collections }: SearchContext,
): Link[] {
  let result = links;
  const needle = query.trim();
  
  if (needle) {
    const names = new Map(collections.map((c) => [c.id, c.name]));
    const records = links.map((link) => ({
      link,
      title: displayTitle(link),
      url: link.url,
      description: displayDescription(link),
      tags: (linkTags[link.id] ?? []).map((t) => t.name).join(" "),
      collection: names.get(link.collection_id ?? -1) ?? "",
    }));
    
    // Fuse is highly optimized; instantiating it here is the standard pattern for utility functions.
    const fuse = new Fuse(records, {
      keys: ["title", "url", "description", "tags", "collection"],
      threshold: 0.35,
      ignoreLocation: true,
      includeScore: true,
    });
    // Lower scores are better matches; newer links win ties.
    result = fuse
      .search(needle)
      .sort((a, b) => (a.score ?? 0) - (b.score ?? 0) || b.item.link.created_at.localeCompare(a.item.link.created_at))
      .map(({ item }) => item.link);
  }

  const { filterStatus, filterCollectionId, filterFavorites, filterPinned } = filters;
  const direction = sort.sortDir === "asc" ? 1 : -1;
  const key = (link: Link) =>
    sort.sortBy === "title" ? displayTitle(link) : (link[sort.sortBy] as string) ?? "";

  const filtered = result.filter(
    (link) =>
      (!filterFavorites || link.is_favorite) &&
      (!filterPinned || link.is_pinned) &&
      (filterStatus === null || link.status === filterStatus) &&
      (filterCollectionId === null || link.collection_id === filterCollectionId),
  );
  // Search results keep their relevance order; the sort menu applies when not searching.
  return needle ? filtered : filtered.sort((a, b) => direction * key(a).localeCompare(key(b)));
}
