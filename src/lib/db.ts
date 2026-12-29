import { invoke } from "@tauri-apps/api/core";

/**
 * Saves a link through the Rust `save_link` command.
 * Resolves to `false` if the URL is already in the library.
 */
export function saveLinkToDb(
  url: string,
  title: string,
  description: string
): Promise<boolean> {
  return invoke<boolean>("save_link", { url, title, description });
}
