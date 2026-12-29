import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { MotionConfig, motion } from "framer-motion";
import { Link2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { saveLinkToDb } from "@/lib/db";

const FETCH_DELAY_MS = 1200;

interface QuickAddDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** App content, which may include a <DialogTrigger>. */
  children: ReactNode;
  /** Called after a new link is written to the database. */
  onSaved: () => void;
}

function parseUrl(value: string): URL | null {
  const text = value.trim();
  if (!text || /\s/.test(text)) return null;

  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    const isWeb = url.protocol === "http:" || url.protocol === "https:";
    const hasDomain = /\.[^.]{2,}$/.test(url.hostname) || url.hostname === "localhost";
    return isWeb && hasDomain ? url : null;
  } catch {
    return null;
  }
}

// Mounted only while the dialog is open, so its state resets on close.
function QuickAddForm({
  onOpenChange,
  onSaved,
}: Pick<QuickAddDialogProps, "onOpenChange" | "onSaved">) {
  const [value, setValue] = useState("");
  const [loadedHref, setLoadedHref] = useState<string | null>(null);

  const [isSaving, setIsSaving] = useState(false);

  const url = parseUrl(value);
  const href = url?.href ?? null;
  const isLoading = href !== null && loadedHref !== href;

  useEffect(() => {
    setLoadedHref(null);
    if (!href) return;
    const timer = window.setTimeout(() => setLoadedHref(href), FETCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [href]);

  const canSave = url !== null && !isLoading && !isSaving;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSave) return;

    setIsSaving(true);
    try {
      const isNew = await saveLinkToDb(url.href, url.hostname, "");
      if (isNew) {
        toast.success("Link saved");
        onSaved();
      } else {
        toast.info("That link is already in your library");
      }
      onOpenChange(false);
      setValue("");
    } catch (error) {
      console.error("Failed to save link", error);
      toast.error("Couldn't save the link. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-4">
      <Input
        autoFocus
        readOnly={isSaving}
        type="text"
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="Paste a URL..."
        aria-label="URL"
        className="h-12 px-4 text-base md:text-base"
      />

      <div aria-live="polite" aria-busy={isLoading} className="min-h-16">
        {url && isLoading && (
          <div className="flex items-center gap-3 rounded-lg border p-3">
            <span className="sr-only">Fetching metadata</span>
            <Skeleton className="size-10 shrink-0" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
        )}

        {url && !isLoading && (
          <div className="flex items-center gap-3 rounded-lg border p-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted">
              <Link2 className="size-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{url.hostname}</p>
              <p className="truncate font-mono text-xs text-muted-foreground">{url.href}</p>
            </div>
          </div>
        )}

        {!url && value.trim() !== "" && (
          <p className="text-sm text-muted-foreground">
            Enter a web address, such as example.com
          </p>
        )}
      </div>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          Close
        </Button>
        <Button type="submit" disabled={!canSave}>
          {isSaving ? "Saving…" : "Save Link"}
        </Button>
      </div>
    </form>
  );
}

export function QuickAddDialog({
  open,
  onOpenChange,
  onSaved,
  children,
}: QuickAddDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {children}
      <DialogContent>
        <MotionConfig reducedMotion="user">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="grid gap-4 rounded-xl border bg-popover p-5 text-popover-foreground shadow-2xl"
          >
            <div className="space-y-1">
              <DialogTitle>Quick Add Link</DialogTitle>
              <DialogDescription>
                Caiz-links will automatically fetch the title and icon.
              </DialogDescription>
            </div>
            <QuickAddForm onOpenChange={onOpenChange} onSaved={onSaved} />
          </motion.div>
        </MotionConfig>
      </DialogContent>
    </Dialog>
  );
}
