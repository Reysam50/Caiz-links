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

export interface Link {
  id: number;
  url: string;
  title: string;
  description: string;
  created_at: string;
  /** Relative to AppLocalData; null or empty when there is no screenshot. */
  image_path: string | null;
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
