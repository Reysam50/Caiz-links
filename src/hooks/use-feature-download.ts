import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";

import {
  cancelFeatureDownload,
  downloadAdditionalFeatures,
  hasAdditionalFeatures,
} from "@/lib/setup";

export interface FeatureDownload {
  isDownloading: boolean;
  /** Downloads the feature if needed. Resolves to whether it is available. */
  ensureFeatures: () => Promise<boolean>;
  cancel: () => void;
}

export function useFeatureDownload(): FeatureDownload {
  const [isDownloading, setIsDownloading] = useState(false);
  // Callers that arrive during a download share its result.
  const pending = useRef<Promise<boolean> | null>(null);
  const wasCancelled = useRef(false);

  const ensureFeatures = useCallback((): Promise<boolean> => {
    pending.current ??= (async () => {
      try {
        if (await hasAdditionalFeatures()) return true;
        wasCancelled.current = false;
        setIsDownloading(true);
        await downloadAdditionalFeatures();
        return true;
      } catch (error) {
        if (!wasCancelled.current) console.error("Feature download failed", error);
        toast.info("Offline mode enabled. Links will be saved without screenshots.");
        return false;
      } finally {
        setIsDownloading(false);
        pending.current = null;
      }
    })();
    return pending.current;
  }, []);

  const cancel = useCallback(() => {
    wasCancelled.current = true;
    // Close at once; the backend stops at its next chunk of data.
    setIsDownloading(false);
    void cancelFeatureDownload().catch((error: unknown) => {
      console.error("Failed to cancel the download", error);
      toast.error("Couldn't cancel the download.");
    });
  }, []);

  return { isDownloading, ensureFeatures, cancel };
}
