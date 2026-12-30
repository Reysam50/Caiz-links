import { useState, type FormEvent } from "react";
import { DialogActions, dialogSurface } from "@/components/shared/dialog-parts";
import { ColorPicker } from "@/components/shared/pickers";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { createTag, updateTag, type Tag } from "@/lib/db";

interface Props { open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void; initial?: Tag }

/** Mount only while open, so the fields start from `initial`. */
export function TagForm({ open, onOpenChange, onSaved, initial }: Props) {
  const [name, setName] = useState(initial?.name ?? "");
  const [color, setColor] = useState(initial?.color ?? "blue");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return setError("Name is required");
    setBusy(true);
    try {
      await (initial ? updateTag(initial.id, name.trim(), color) : createTag(name.trim(), color));
      onSaved();
      onOpenChange(false);
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={dialogSurface}>
        <div className="grid gap-1">
          <DialogTitle>{initial ? "Edit" : "New"} tag</DialogTitle>
          <DialogDescription>Choose how this tag looks.</DialogDescription>
        </div>
        <form onSubmit={(e) => void submit(e)} className="grid gap-4">
          <label className="grid gap-1.5 text-sm">Name
            <Input className="text-foreground" value={name} onChange={(e) => setName(e.target.value)} autoFocus aria-invalid={!!error} />
          </label>
          <ColorPicker value={color} onChange={setColor} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogActions busy={busy} onCancel={() => onOpenChange(false)} />
        </form>
      </DialogContent>
    </Dialog>
  );
}
