import { convertFileSrc } from "@tauri-apps/api/core";
import { appLocalDataDir, join } from "@tauri-apps/api/path";
import { useEffect, useState } from "react";

/** Resolves a stored screenshot path. The setter lets `onError` clear it. */
export function useLinkImage(path: string | null) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSrc(null);
    if (!path) return;
    void (async () => {
      try {
        const resolved = convertFileSrc(await join(await appLocalDataDir(), path));
        if (!cancelled) setSrc(resolved);
      } catch (error) {
        console.error("Failed to resolve screenshot path", error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [path]);

  return [src, setSrc] as const;
}
