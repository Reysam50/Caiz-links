import { useState, type FormEvent } from "react";
import { ColorPicker, ICONS } from "@/components/shared/pickers";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { createCollection, updateCollection, type Collection } from "@/lib/db";
import { useOrgStore } from "@/stores/orgStore";

interface Props { open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void; initial?: Collection }

/** Mount only while open, so the fields start from `initial`. */
export function CollectionForm({ open, onOpenChange, onSaved, initial }: Props) {
  const [name, setName] = useState(initial?.name ?? "");
  const [color, setColor] = useState(initial?.color ?? "blue");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [icon, setIcon] = useState(initial?.icon ?? "Folder");
  const [parentId, setParentId] = useState(initial?.parent_id ?? null);
  const collections = useOrgStore((s) => s.collections);
  // A collection can't be moved inside itself or its descendants.
  const blocked = new Set(initial ? [initial.id] : []);
  for (let size = -1; size !== blocked.size;) {
    size = blocked.size;
    collections.forEach((c) => { if (c.parent_id !== null && blocked.has(c.parent_id)) blocked.add(c.id); });
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return setError("Name is required");
    setBusy(true);
    try {
      const input = { name: name.trim(), parentId, color, icon };
      await (initial ? updateCollection(initial.id, input) : createCollection(input));
      onSaved();
      onOpenChange(false);
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>{initial ? "Edit" : "New"} collection</DialogTitle>
        <DialogDescription>Choose how this collection looks.</DialogDescription>
        <form onSubmit={(e) => void submit(e)} className="grid gap-3">
          <label className="grid gap-1 text-sm">Name
            <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus aria-invalid={!!error} />
          </label>
          <label className="grid gap-1 text-sm">Parent collection
            <select value={parentId ?? ""} onChange={(e) => setParentId(e.target.value ? Number(e.target.value) : null)}
              className="h-9 rounded-md border border-border bg-popover px-2 text-popover-foreground focus-visible:ring-2 focus-visible:ring-ring">
              <option value="">None</option>
              {collections.filter((c) => !blocked.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <fieldset className="flex flex-wrap gap-1">
            <legend className="mb-1 text-sm">Icon</legend>
            {Object.entries(ICONS).map(([key, Icon]) => (
              <Button key={key} type="button" size="icon-sm" variant={icon === key ? "default" : "ghost"} aria-label={key} aria-pressed={icon === key} onClick={() => setIcon(key)}>
                <Icon aria-hidden="true" />
              </Button>
            ))}
          </fieldset>
          <ColorPicker value={color} onChange={setColor} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={busy}>Save</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
