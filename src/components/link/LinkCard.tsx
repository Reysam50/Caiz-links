import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Calendar, Clock, ExternalLink, Folder, Link2 } from "lucide-react";
import { useEffect, useState, type MouseEvent } from "react";

import { Notes } from "@/components/link/Notes";
import { LinkActions, SelectCheckbox } from "@/components/link/LinkActions";
import { Dot } from "@/components/shared/pickers";
import { useOrgStore } from "@/stores/orgStore";
import type { Link } from "@/lib/db";
import { LinkHealthBadge } from "@/components/link/LinkHealthBadge";
import { LinkToggles } from "@/components/link/LinkToggles";
import { useLongPress } from "@/hooks/use-long-press";
import { displayDescription, displayTitle, useDisplayImage } from "@/lib/display";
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
  const reduceMotion = useReducedMotion();
  const tags = useOrgStore((s) => s.linkTags[link.id]) ?? [];
  const collection = useOrgStore((s) => s.collections.find((c) => c.id === link.collection_id));
  const title = displayTitle(link);
  const isSelected = useOrgStore((s) => s.selectedIds.has(link.id));
  const { isSelecting, handlers } = useLongPress(link.id);
  const reminders = useOrgStore((s) => s.reminders[link.id]);
  const reminderLabel = reminders?.length
    ? `${reminders.length} upcoming ${reminders.length === 1 ? "reminder" : "reminders"}. Next: ${new Date(reminders[0]).toLocaleString()}`
    : null;

  const [imageSrc, onImageError] = useDisplayImage(link);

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

  return (
    <motion.li
      {...handlers}
      initial={reduceMotion ? false : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      whileTap={reduceMotion ? undefined : { scale: 0.97 }}
      transition={{ duration: 0.18, ease: "easeOut" }}
      className={cn(
        "group relative flex select-none min-w-0 flex-col overflow-hidden rounded-xl border bg-card text-card-foreground transition-colors hover:border-ring",
        click && "border-primary",
        isSelected && "border-primary bg-primary/10",
        className
      )}
    >
      <div className="relative flex aspect-video items-center justify-center border-b bg-muted">
        {imageSrc && (
          <img
            src={imageSrc}
            alt=""
            loading="lazy"
            onError={onImageError}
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
        {displayDescription(link) && (
          <p 
            className="relative z-20 line-clamp-2 text-xs text-muted-foreground" 
            title={displayDescription(link)}
          >
            {displayDescription(link)}
          </p>
        )}
        {link.notes && <Notes text={link.notes} preview />}
        {link.status === "broken" && (
          <p className="text-xs text-destructive">{link.http_status ? `HTTP ${link.http_status}` : "No response"}</p>
        )}
        {tags.length > 0 && (
          <ul aria-label="Tags" className="flex flex-wrap gap-1 text-xs">
            {tags.slice(0, 3).map((t) => <li key={t.id} className="flex items-center gap-1 rounded-full bg-muted px-2"><Dot color={t.color} />{t.name}</li>)}
            {tags.length > 3 && <li className="text-muted-foreground">+{tags.length - 3}</li>}
          </ul>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 border-t px-3 py-2 text-xs text-muted-foreground">
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <Folder className="size-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{collection?.name ?? "Unsorted"}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          <Calendar className="size-3" aria-hidden="true" />
          {saved}
          {reminderLabel && (
            // Sits above the card-wide open button so the tooltip can be hovered.
            <span role="img" aria-label={reminderLabel} title={reminderLabel} className="relative z-20 flex items-center gap-0.5 rounded-full bg-muted px-1.5 text-foreground">
              <Clock className="size-3" aria-hidden="true" />
              {reminders.length}
            </span>
          )}
        </span>
        <span className={cn("contents", isSelecting && "invisible")}><LinkToggles link={link} /></span>
        {link.status !== "unchecked" && <LinkHealthBadge status={link.status} lastCheckedAt={link.last_checked_at} />}
      </div>

      <button
        type="button"
        data-open-link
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

      <SelectCheckbox id={link.id} title={title} className="absolute left-2 top-2 z-30" />

      <LinkActions
        {...{ link, onDelete, onRefreshed, ensureFeatures }}
        className={cn("absolute right-2 top-2 z-20 opacity-0 transition-opacity motion-reduce:transition-none", isSelecting && "invisible")}
      />
    </motion.li>
  );
}