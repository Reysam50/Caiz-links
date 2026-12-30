import { convertFileSrc } from "@tauri-apps/api/core";
import { appLocalDataDir, join } from "@tauri-apps/api/path";
import { useEffect, useState } from "react";
import { useLinkImage } from "@/hooks/use-link-image";
import type { Link } from "@/lib/db";

export const displayTitle = (link: Link) => link.custom_title || link.title || link.url;
export const displayDescription = (link: Link) => link.custom_description || link.description;

/** The custom image (web URL or uploaded file) if it loads, otherwise the screenshot. */
export function useDisplayImage(link: Link) {
  const [screenshot, setScreenshot] = useLinkImage(link.image_path);
  const [failed, setFailed] = useState<string | null>(null);
  const [local, setLocal] = useState<{ path: string; src: string } | null>(null);
  const value = link.custom_image;
  const isRemote = !!value && /^https?:\/\//i.test(value);

  // Reset failed state when custom_image changes so users can retry.
  useEffect(() => {
    setFailed(null);
  }, [value]);

  useEffect(() => {
    if (!value || isRemote) return;
    let cancelled = false;
    appLocalDataDir()
      .then((dir) => join(dir, value))
      .then((path) => { if (!cancelled) setLocal({ path: value, src: convertFileSrc(path) }); })
      .catch((error: unknown) => {
        console.error("Failed to resolve uploaded image", error);
        if (!cancelled) setFailed(value);
      });
    return () => { cancelled = true; };
  }, [value, isRemote]);

  // Ignore a resolved path that belongs to a previous custom_image.
  const resolved = isRemote ? value : local && local.path === value ? local.src : null;
  const custom = value !== failed ? resolved : null;
  const onError = () => (custom ? setFailed(value) : setScreenshot(null));
  return [custom || screenshot, onError] as const;
}
