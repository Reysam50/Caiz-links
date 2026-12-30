import { invoke } from "@tauri-apps/api/core";
import { toast } from "sonner";
import { create } from "zustand";

export interface Prefs { minimizeToTray: boolean; shortcut: boolean; clipboard: boolean }
const DEFAULTS: Prefs = { minimizeToTray: false, shortcut: true, clipboard: false };
const KEY = "caiz-prefs";

function load(): Prefs {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>) };
  } catch {
    return DEFAULTS;
  }
}

export const usePrefs = create<Prefs>()(() => load());

/** Saves the preferences and hands them to the desktop side. */
export async function applyPrefs(change: Partial<Prefs> = {}) {
  usePrefs.setState(change);
  const prefs = usePrefs.getState();
  localStorage.setItem(KEY, JSON.stringify(prefs));
  try {
    await invoke<void>("set_desktop_prefs", { ...prefs });
  } catch (error) {
    console.error("Failed to apply settings", error);
    toast.error("Couldn't apply that setting. The shortcut may be in use by another app.");
  }
}
