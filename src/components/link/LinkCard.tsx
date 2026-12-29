import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Calendar, ExternalLink, Folder, Link2, RefreshCw, Trash2 } from "lucide-react";
import { AlertDialog } from "radix-ui";
import { useEffect, useState, type MouseEvent } from "react";
import { toast } from "sonner";

import { LinkOrganise } from "@/components/link/LinkOrganise";
import { Dot } from "@/components/shared/pickers";
import { useOrgStore } from "@/stores/orgStore";
import { Button } from "@/components/ui/button";
import { deleteLinkFromDb, refreshLinkInDb, type Link } from "@/lib/db";
import { useLinkImage } from "@/hooks/use-link-image";
import { cn } from "@/lib/utils";

interface LinkCardProps {
  link: Link;
  /** Called after the link is removed from the database. */
  onDelete: () => void;
  onOpen: (link: Link) => void;
  /** Called with the updated row after a successful refresh. */
  onRefreshed: (link: Link) => void;
  /** Resolves to whether screenshots can be taken, downloading if needed. */
  ensureFeatures: () => Promise<boolean>;
  className?: string;
}

export function LinkCard({ link, onDelete, onOpen, onRefreshed, ensureFeatures, className }: LinkCardProps) {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const reduceMotion = useReducedMotion();
  const tags = useOrgStore((s) => s.linkTags[link.id]) ?? [];
  const collection = useOrgStore((s) => s.collections.find((c) => c.id === link.collection_id));
  const title = link.title || link.url;

  const [imageSrc, setImageSrc] = useLinkImage(link.image_path);

  // Set for a moment after a click, to confirm the link is opening.
  const [click, setClick] = useState<{ x: number; y: number; id: number } | null>(null);
  const host = URL.canParse(link.url) ? new URL(link.url).hostname : link.url;
  const saved = new Date(link.created_at).toLocaleDateString(undefined, {
    month: "short", day: "numeric", year: "numeric",
  });

  useEffect(() => {
    if (!click) return;
    const timer = window.setTimeout(() => setClick(null), 900);
    return () => window.clearTimeout(timer);
  }, [click]);

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    // Keyboard activation has no pointer position, so start from the centre.
    const fromPointer = event.detail > 0;
    setClick({
      x: fromPointer ? event.clientX - box.left : box.width / 2,
      y: fromPointer ? event.clientY - box.top : box.height / 2,
      id: event.timeStamp,
    });
    onOpen(link);
  };

  const action =
    "bg-popover/90 text-popover-foreground focus-visible:ring-2";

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

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      if (!(await ensureFeatures())) {
        toast.error("Couldn't refresh screenshot");
        return;
      }
      onRefreshed(await refreshLinkInDb(link.id, link.url));
      toast.success("Screenshot updated");
    } catch (error) {
      console.error("Failed to refresh link", error);
      toast.error("Couldn't refresh screenshot");
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <motion.li
      initial={reduceMotion ? false : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      whileTap={reduceMotion ? undefined : { scale: 0.97 }}
      transition={{ duration: 0.18, ease: "easeOut" }}
      className={cn(
        "group relative flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card text-card-foreground transition-colors hover:border-ring",
        click && "border-primary",
        className
      )}
    >
      <div className="relative flex aspect-video items-center justify-center border-b bg-muted">
        {imageSrc && (
          <img
            src={imageSrc}
            alt=""
            loading="lazy"
            onError={() => setImageSrc(null)}
            className="absolute inset-0 size-full object-contain"
          />
        )}
        {!imageSrc && <Link2 className="size-6 text-muted-foreground" aria-hidden="true" />}
      </div>
      <div className="flex flex-1 flex-col justify-between gap-2 p-3">
        <h3 className="line-clamp-2 text-sm font-medium text-primary">{title}</h3>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Link2 className="size-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{host}</span>
        </p>
        {link.description && <p className="line-clamp-2 text-xs text-muted-foreground">{link.description}</p>}
        {tags.length > 0 && (
          <ul aria-label="Tags" className="flex flex-wrap gap-1 text-xs">
            {tags.slice(0, 3).map((t) => <li key={t.id} className="flex items-center gap-1 rounded-full bg-muted px-2"><Dot color={t.color} />{t.name}</li>)}
            {tags.length > 3 && <li className="text-muted-foreground">+{tags.length - 3}</li>}
          </ul>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 border-t px-3 py-2 text-xs text-muted-foreground">
        <span className="flex min-w-0 items-center gap-1.5">
          <Folder className="size-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{collection?.name ?? "Unsorted"}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          <Calendar className="size-3" aria-hidden="true" />
          {saved}
        </span>
      </div>

      <button
        type="button"
        onClick={handleClick}
        aria-label={`Open ${title}`}
        title={link.url}
        className="absolute inset-0 z-10 overflow-hidden rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        {click && !reduceMotion && (
          <motion.span
            key={click.id}
            aria-hidden="true"
            className="pointer-events-none absolute -ml-6 -mt-6 size-12 rounded-full bg-primary"
            style={{ left: click.x, top: click.y }}
            initial={{ scale: 0, opacity: 0.45 }}
            animate={{ scale: 12, opacity: 0 }}
            transition={{ duration: 0.6, ease: "easeOut" }}
          />
        )}
      </button>

      <div aria-live="polite" className="pointer-events-none absolute inset-x-0 top-0 z-20 flex aspect-video items-end justify-center pb-2">
        <AnimatePresence>
          {click && (
            <motion.span
              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex items-center gap-1.5 rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground shadow-md"
            >
              <ExternalLink className="size-3" aria-hidden="true" />
              Opening…
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <div
        className={cn(
          "absolute right-2 top-2 z-20 flex gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100 has-[[data-state=open]]:opacity-100",
          isRefreshing && "opacity-100"
        )}
      >
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => void handleRefresh()}
          disabled={isRefreshing || isDeleting}
          aria-busy={isRefreshing}
          aria-label={`Refresh screenshot for ${title}`}
          className={action}
        >
          <RefreshCw
            className={cn(isRefreshing && "animate-spin motion-reduce:animate-none")}
            aria-hidden="true"
          />
        </Button>
        <LinkOrganise link={link} title={title} className={action} />
        <AlertDialog.Root>
          <AlertDialog.Trigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={isDeleting || isRefreshing}
              aria-label={`Delete ${title}`}
              className={cn(action, "hover:text-destructive")}
            >
              <Trash2 aria-hidden="true" />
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
