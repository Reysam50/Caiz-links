import { invoke } from "@tauri-apps/api/core";

export interface SaveOutcome {
  /** False when the URL was already in the library. */
  saved: boolean;
  /** True when the link was saved without using the screenshot feature. */
  offline: boolean;
}

/** Saves a link through the Rust `save_link` command. */
export function saveLinkToDb(url: string): Promise<SaveOutcome> {
  return invoke<SaveOutcome>("save_link", { url });
}

export interface Stats {
  links: number;
  collections: number;
  tags: number;
  pinned: number;
  archived: number;
  favourites: number;
  visited: number;
}

export function getStatsFromDb(): Promise<Stats> {
  return invoke<Stats>("get_stats");
}

export function recordVisitInDb(id: number): Promise<void> {
  return invoke<void>("record_visit", { id });
}

export interface Link {
  id: number;
  url: string;
  title: string;
  description: string;
  created_at: string;
  /** Relative to AppLocalData; null or empty when there is no screenshot. */
  image_path: string | null;
  favicon: string | null;
  notes: string;
  is_favorite: boolean;
  is_pinned: boolean;
  is_archived: boolean;
  last_visited_at: string | null;
  visited_count: number;
  status: "unchecked" | "working" | "broken" | "redirected";
  last_checked_at: string | null;
  http_status: number | null;
  collection_id: number | null;
  custom_title: string | null;
  custom_description: string | null;
  custom_image: string | null;
}

/** Returns all saved links, newest first. */
export function getLinksFromDb(): Promise<Link[]> {
  return invoke<Link[]>("get_links");
}

/** Removes a link and its screenshot file, if it has one. */
export function deleteLinkFromDb(id: number, image_path: string | null): Promise<void> {
  // Tauri maps camelCase keys to the command's snake_case parameters.
  return invoke<void>("delete_link", { id, imagePath: image_path });
}

/** Fetches the title, description and screenshot again. */
export function refreshLinkInDb(id: number, url: string): Promise<Link> {
  return invoke<Link>("refresh_link_metadata", { id, url });
}
