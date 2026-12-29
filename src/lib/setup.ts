import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

/** Whether the screenshot feature is already installed. */
export function hasAdditionalFeatures(): Promise<boolean> {
  return invoke<boolean>("check_browser");
}

export function downloadAdditionalFeatures(): Promise<void> {
  return invoke<void>("download_browser");
}

export function cancelFeatureDownload(): Promise<void> {
  return invoke<void>("cancel_browser_download");
}

/** Reports download progress as a percentage from 0 to 100. */
export function onDownloadProgress(handler: (percent: number) => void): Promise<UnlistenFn> {
  return listen<number>("download-progress", (event) => handler(event.payload));
}
