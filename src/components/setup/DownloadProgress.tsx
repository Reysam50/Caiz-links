import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { onDownloadProgress } from "@/lib/setup";

interface DownloadProgressProps {
  open: boolean;
  onCancel: () => void;
}

export function DownloadProgress({ open, onCancel }: DownloadProgressProps) {
  const [percent, setPercent] = useState(0);
  const reduceMotion = useReducedMotion();

  // Listens even while closed, so the first events aren't missed.
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void onDownloadProgress(setPercent)
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch((error: unknown) => {
        console.error("Failed to follow download progress", error);
        toast.error("Download progress can't be shown.");
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
    >
      <DialogContent
        className="sm:max-w-sm"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <div className="grid gap-4 rounded-xl border bg-popover p-5 text-popover-foreground shadow-2xl">
          <div className="space-y-1">
            <DialogTitle className="text-balance">
              Downloading additional features for <span className="whitespace-nowrap">Caiz-links...</span>
            </DialogTitle>
            <DialogDescription>
              This happens once and is about 50 MB. It adds screenshots to your links.
            </DialogDescription>
          </div>

          <div className="flex items-center gap-3">
            <div
              role="progressbar"
              aria-label="Download progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
            >
              <motion.div
                className="h-full rounded-full bg-primary"
                initial={false}
                animate={{ width: `${percent}%` }}
                transition={{ duration: reduceMotion ? 0 : 0.2, ease: "easeOut" }}
              />
            </div>
            <span className="w-10 text-right text-sm tabular-nums text-muted-foreground">
              {percent}%
            </span>
          </div>

          <div className="flex justify-end">
            <Button variant="outline" onClick={onCancel}>
              Skip for now
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
