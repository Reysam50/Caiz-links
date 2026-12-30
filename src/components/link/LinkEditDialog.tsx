import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { updateLink, type Link } from "@/lib/db";

interface Props { link: Link; open: boolean; onOpenChange: (open: boolean) => void; onSaved: (link: Link) => void }

const area = "w-full rounded-md border border-border bg-popover p-2 text-sm text-popover-foreground focus-visible:ring-2 focus-visible:ring-ring";

/** Mount only while open, so the fields start from the saved values. */
export function LinkEditDialog({ link, open, onOpenChange, onSaved }: Props) {
  const [title, setTitle] = useState(link.custom_title ?? "");
  const [description, setDescription] = useState(link.custom_description ?? "");
  const [image, setImage] = useState(link.custom_image ?? "");
  const [notes, setNotes] = useState(link.notes);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      onSaved(await updateLink(link.id, title, description, image, notes));
      onOpenChange(false);
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogTitle>Edit link</DialogTitle>
        <DialogDescription>Leave a field empty to use the fetched value.</DialogDescription>
        <form onSubmit={(e) => void submit(e)} className="grid gap-3 text-sm">
          <label className="grid gap-1">Title
            <Input value={title} placeholder={link.title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="grid gap-1">Description
            <textarea className={area} rows={3} value={description} placeholder={link.description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <label className="grid gap-1">Image URL
            <Input type="url" value={image} placeholder="Uses the screenshot" onChange={(e) => setImage(e.target.value)} />
          </label>
          <label className="grid gap-1">Notes (Markdown supported, shown as plain text)
            <textarea className={area} rows={5} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <Button type="submit" disabled={busy}>Save</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
