import { Upload, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Notes } from "@/components/link/Notes";
import { ReminderFields, isChanged, toParts, type ReminderRow } from "@/components/link/ReminderFields";
import { DialogActions, dialogSurface } from "@/components/shared/dialog-parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { addReminder, deleteReminder, getReminders, refreshLinkInDb, saveUploadImage, updateLink, updateLinkUrl, type Link } from "@/lib/db";
import { useOrgStore } from "@/stores/orgStore";

interface Props { link: Link; open: boolean; onOpenChange: (open: boolean) => void; onSaved: (link: Link) => void }

const area = "w-full resize-none rounded-md border border-border bg-transparent p-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
/** Mount only while open, so the fields start from the saved values. */
export function LinkEditDialog({ link, open, onOpenChange, onSaved }: Props) {
  const [url, setUrl] = useState(link.url);
  const [refetch, setRefetch] = useState(true);
  const [title, setTitle] = useState(link.custom_title ?? "");
  const [description, setDescription] = useState(link.custom_description ?? "");
  const [image, setImage] = useState(link.custom_image ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [notes, setNotes] = useState(link.notes);
  const [rows, setRows] = useState<ReminderRow[]>([]);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  // The stored state, updated as each step succeeds so that a retry repeats nothing.
  const savedUrl = useRef(link.url);
  const storedIds = useRef<number[]>([]);
  const urlChanged = url.trim() !== link.url;
  const uploaded = image.startsWith("uploads/");

  useEffect(() => {
    let cancelled = false;
    getReminders(link.id)
      .then((all) => {
        if (cancelled) return;
        const pending = all.filter((r) => !r.fired);
        storedIds.current = pending.map((r) => r.id);
        const loaded = pending.map((r): ReminderRow => {
          const parts = toParts(r.remind_at);
          return { key: String(r.id), ...parts, saved: { id: r.id, ...parts } };
        });
        setRows((added) => [...loaded, ...added]);
      })
      .catch((e: unknown) => { if (!cancelled) setError(`Couldn't load reminders: ${String(e)}`); });
    return () => { cancelled = true; };
  }, [link.id]);

  const saveReminders = async () => {
    let current = rows;
    for (const row of rows.filter(isChanged)) {
      const added = await addReminder(link.id, new Date(`${row.date}T${row.time}`).toISOString());
      // Add before removing the old one, so a failure never loses a reminder.
      storedIds.current.push(added.id);
      current = current.map((r) => (r.key === row.key ? { ...r, saved: { id: added.id, date: row.date, time: row.time } } : r));
      setRows(current);
    }
    const keep = new Set(current.map((r) => r.saved?.id));
    for (const id of storedIds.current.filter((stored) => !keep.has(stored))) {
      await deleteReminder(id);
      storedIds.current = storedIds.current.filter((stored) => stored !== id);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    for (const row of rows.filter(isChanged)) {
      if (!row.date || !row.time) return setError("Give every reminder a date and a time.");
      if (new Date(`${row.date}T${row.time}`).getTime() <= Date.now()) return setError("Reminders must be in the future.");
    }
    setBusy(true);
    try {
      const nextUrl = url.trim();
      if (nextUrl !== savedUrl.current) {
        await updateLinkUrl(link.id, nextUrl);
        savedUrl.current = nextUrl;
      }
      const nextImage = file
        ? await saveUploadImage(Array.from(new Uint8Array(await file.arrayBuffer())), file.name)
        : image;
      const saved = await updateLink(link.id, title, description, nextImage, notes);
      await saveReminders();
      onSaved(saved);
      onOpenChange(false);
      if (urlChanged && refetch) {
        void refreshLinkInDb(link.id, saved.url)
          .then(() => useOrgStore.getState().refresh())
          .catch((e: unknown) => toast.error(`Saved, but couldn't fetch new details: ${String(e)}`));
      }
    } catch (e) {
      setError(String(e));
      setBusy(false);
    } finally {
      // Reload even after a partial failure, so the cards match the database.
      useOrgStore.getState().refresh();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={dialogSurface}>
        <div className="grid gap-1">
          <DialogTitle>Edit link</DialogTitle>
          <DialogDescription>Leave title, description or image empty to use the fetched value.</DialogDescription>
        </div>
        <form onSubmit={(e) => void submit(e)} className="grid gap-3 text-sm">
          <label className="grid gap-1.5">URL
            <Input type="url" required className="text-foreground" value={url} onChange={(e) => setUrl(e.target.value)} />
          </label>
          {urlChanged && (
            <label className="flex items-center gap-2 text-muted-foreground">
              <input type="checkbox" className="size-4 accent-primary focus-visible:ring-2 focus-visible:ring-ring" checked={refetch} onChange={(e) => setRefetch(e.target.checked)} />
              Fetch new details and screenshot from this address
            </label>
          )}
          <label className="grid gap-1.5">Title
            <Input className="text-foreground" value={title} placeholder={link.title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="grid gap-1.5">Description
            <textarea className={area} rows={3} value={description} placeholder={link.description} onChange={(e) => setDescription(e.target.value)} />
          </label>

          <div className="grid gap-1.5">
            <span>Image</span>
            {file || uploaded ? (
            <div className="flex min-w-0 w-full items-center gap-2 rounded-md border border-border bg-muted px-2 py-1">
              <span className="min-w-0 flex-1 truncate">{file?.name ?? "Using your uploaded screenshot"}</span>
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove uploaded image" className="focus-visible:ring-2"
                  onClick={() => { if (file) setFile(null); else setImage(""); }}>
                  <X aria-hidden="true" />
                </Button>
              </div>
            ) : (
              <Input type="url" aria-label="Image URL" className="text-foreground" value={image} placeholder="Image URL (empty uses the screenshot)" onChange={(e) => setImage(e.target.value)} />
            )}
            <input ref={picker} type="file" accept="image/*" className="hidden"
              onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
            <Button type="button" variant="outline" size="sm" className="justify-self-start focus-visible:ring-2" onClick={() => picker.current?.click()}>
              <Upload aria-hidden="true" />
              Upload screenshot
            </Button>
          </div>

          <div className="grid gap-1.5">
            <div role="tablist" aria-label="Notes" className="flex gap-1">
              {[false, true].map((isPreview) => (
                <Button key={String(isPreview)} type="button" role="tab" size="sm" aria-selected={preview === isPreview} className="focus-visible:ring-2"
                  variant={preview === isPreview ? "secondary" : "ghost"} onClick={() => setPreview(isPreview)}>
                  {isPreview ? "Notes preview" : "Notes"}
                </Button>
              ))}
            </div>
            {preview ? (
              <div role="tabpanel" className="min-h-28 rounded-md border border-border p-2"><Notes text={notes || "Nothing to preview."} /></div>
            ) : (
              <textarea aria-label="Notes (Markdown)" className={area} rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} />
            )}
          </div>

          <ReminderFields rows={rows} onChange={setRows} />
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <DialogActions busy={busy} onCancel={() => onOpenChange(false)} />
        </form>
      </DialogContent>
    </Dialog>
  );
}
