import { convertFileSrc } from "@tauri-apps/api/core";
import { appLocalDataDir, join } from "@tauri-apps/api/path";
import { openUrl } from "@tauri-apps/plugin-opener";
import { motion, useReducedMotion } from "framer-motion";
import { ExternalLink, Link2, Trash2 } from "lucide-react";
import { AlertDialog } from "radix-ui";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { deleteLinkFromDb, type Link } from "@/lib/db";

interface LinkCardProps {
  link: Link;
  /** Called after the link is removed from the database. */
  onDelete: () => void;
}

export function LinkCard({ link, onDelete }: LinkCardProps) {
  const [isDeleting, setIsDeleting] = useState(false);
  const reduceMotion = useReducedMotion();
  const title = link.title || link.url;

  const [imageSrc, setImageSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setImageSrc(null);
    const path = link.image_path;
    if (!path) return;
    void (async () => {
      try {
        const src = convertFileSrc(await join(await appLocalDataDir(), path));
        if (!cancelled) setImageSrc(src);
      } catch (error) {
        console.error("Failed to resolve screenshot path", error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [link.image_path]);

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await deleteLinkFromDb(link.id, link.image_path);
      toast.success("Link deleted");
      onDelete();
    } catch (error) {
      console.error("Failed to delete link", error);
      toast.error("Couldn't delete the link. Please try again.");
      setIsDeleting(false);
    }
  };

  const handleOpen = async () => {
    try {
      await openUrl(link.url);
    } catch (error) {
      console.error("Failed to open link", error);
      toast.error("Couldn't open the link in your browser.");
    }
  };

  return (
    <motion.li
      initial={reduceMotion ? false : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: "easeOut" }}
      className="group flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card text-card-foreground transition-colors duration-200 focus-within:bg-muted/50 hover:bg-muted/50"
    >
      <div className="flex aspect-video items-center justify-center border-b bg-gradient-to-br from-muted to-card">
        {imageSrc ? (
          <img
            src={imageSrc}
            alt=""
            loading="lazy"
            onError={() => setImageSrc(null)}
            className="h-full w-full object-cover object-top"
          />
        ) : (
          <Link2 className="size-6 text-muted-foreground" aria-hidden="true" />
        )}
      </div>
      <div className="flex items-start gap-3 p-4">
      <div className="min-w-0 flex-1 space-y-1">
        <h2 className="truncate text-sm font-bold">{title}</h2>
        <p className="truncate font-mono text-xs text-muted-foreground" title={link.url}>
          {link.url}
        </p>
        {link.description && (
          <p className="line-clamp-2 text-sm text-muted-foreground">{link.description}</p>
        )}
      </div>
      <Button
        variant="ghost"
        size="icon"
        onClick={handleOpen}
        aria-label={`Open ${title} in your browser`}
      >
        <ExternalLink className="size-4" aria-hidden="true" />
      </Button>
      <AlertDialog.Root>
        <AlertDialog.Trigger asChild>
          <Button
            variant="ghost"
            size="icon"
            disabled={isDeleting}
            aria-label={`Delete ${title}`}
            className="opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 focus-visible:ring-2 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </Button>
        </AlertDialog.Trigger>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-50 bg-background/70 backdrop-blur-xs" />
          <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl border bg-popover p-5 text-popover-foreground shadow-2xl sm:max-w-sm">
            <div className="min-w-0 space-y-1">
              <AlertDialog.Title className="text-base font-medium">Delete this link?</AlertDialog.Title>
              <AlertDialog.Description className="break-words text-sm text-muted-foreground">
                “{title}” and its screenshot will be removed. This can’t be undone.
              </AlertDialog.Description>
            </div>
            <div className="flex justify-end gap-2">
              <AlertDialog.Cancel asChild>
                <Button variant="outline">Cancel</Button>
              </AlertDialog.Cancel>
              <AlertDialog.Action asChild>
                <Button variant="destructive" onClick={() => void handleDelete()}>
                  Delete
                </Button>
              </AlertDialog.Action>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
      </div>
    </motion.li>
  );
}
