import type { Link } from "@/lib/db";

export const RECENT_LIMIT = 24;

/** `links` arrives newest first. */
export function linksForView(view: string, links: Link[]): Link[] {
  const active = links.filter((link) => !link.is_archived);
  switch (view) {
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
