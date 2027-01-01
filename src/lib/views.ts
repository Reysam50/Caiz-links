import type { Collection, Link } from "@/lib/db";
import type { ActiveView } from "@/stores/uiStore";

export const RECENT_LIMIT = 24;

export interface CollectionScope {
  collections: Collection[];
  activeCollectionId: number | null;
}

/** The collection and everything nested under it. Safe against parent loops. */
export function collectionSubtree(rootId: number, collections: Collection[]): Set<number> {
  const ids = new Set<number>([rootId]);
  // A Set's iterator also visits entries added during the loop.
  for (const parentId of ids) {
    for (const collection of collections) {
      if (collection.parent_id === parentId) ids.add(collection.id);
    }
  }
  return ids;
}

/** `links` arrives newest first. */
export function linksForView(view: ActiveView, links: Link[], scope?: CollectionScope): Link[] {
  const active = links.filter((link) => !link.is_archived);
  switch (view) {
    case "collections": {
      if (!scope || scope.activeCollectionId === null) return [];
      const ids = collectionSubtree(scope.activeCollectionId, scope.collections);
      return active.filter((link) => link.collection_id !== null && ids.has(link.collection_id));
    }
    case "pinned":
      return active.filter((link) => link.is_pinned);
    case "favourites":
      return active.filter((link) => link.is_favorite);
    case "recent":
      return active.slice(0, RECENT_LIMIT);
    case "visited":
      return active
        .filter((link) => link.last_visited_at)
        .sort((a, b) => (b.last_visited_at ?? "").localeCompare(a.last_visited_at ?? ""));
    case "broken":
      return active.filter((link) => link.status === "broken");
    case "archived":
      return links.filter((link) => link.is_archived);
    default:
      return active;
  }
}
