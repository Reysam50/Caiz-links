import { useState, type FormEvent } from "react";
import { DialogActions, dialogSurface } from "@/components/shared/dialog-parts";
import { ColorPicker, ICONS } from "@/components/shared/pickers";
import { SelectField } from "@/components/shared/SelectField";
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
      <DialogContent className={dialogSurface}>
        <div className="grid gap-1">
          <DialogTitle>{initial ? "Edit" : "New"} collection</DialogTitle>
          <DialogDescription>Choose how this collection looks.</DialogDescription>
        </div>
        <form onSubmit={(e) => void submit(e)} className="grid gap-4">
          <label className="grid gap-1.5 text-sm">Name
            <Input className="text-foreground" value={name} onChange={(e) => setName(e.target.value)} autoFocus aria-invalid={!!error} />
          </label>
          <SelectField label="Parent collection" value={String(parentId ?? "none")}
            options={[{ value: "none", label: "None" }, ...collections.filter((c) => !blocked.has(c.id)).map((c) => ({ value: String(c.id), label: c.name }))]}
            onChange={(v) => setParentId(v === "none" ? null : Number(v))} />
          <fieldset>
            <legend className="mb-1.5 text-sm">Icon</legend>
            <div className="grid grid-cols-6 gap-2">
              {Object.entries(ICONS).map(([key, Icon]) => (
                <Button key={key} type="button" variant="outline" size="icon" aria-label={key} aria-pressed={icon === key} onClick={() => setIcon(key)}
                  className="w-full text-muted-foreground focus-visible:ring-2 aria-pressed:bg-muted aria-pressed:text-foreground aria-pressed:ring-2 aria-pressed:ring-ring">
                  <Icon aria-hidden="true" />
                </Button>
              ))}
            </div>
          </fieldset>
          <ColorPicker value={color} onChange={setColor} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogActions busy={busy} onCancel={() => onOpenChange(false)} />
        </form>
      </DialogContent>
    </Dialog>
  );
}
