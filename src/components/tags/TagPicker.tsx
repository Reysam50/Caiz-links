import { X } from "lucide-react";
import { Popover } from "radix-ui";
import { useState } from "react";
import { toast } from "sonner";
import { Dot } from "@/components/shared/pickers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createTag, type Tag } from "@/lib/db";
import { useOrgStore } from "@/stores/orgStore";

interface Props { selectedTagIds: number[]; onChange: (ids: number[]) => void; allTags: Tag[] }

export function TagPicker({ selectedTagIds, onChange, allTags }: Props) {
  const [query, setQuery] = useState("");
  const refresh = useOrgStore((s) => s.refresh);
  const q = query.trim().toLowerCase();
  const toggle = (id: number) =>
    onChange(selectedTagIds.includes(id) ? selectedTagIds.filter((x) => x !== id) : [...selectedTagIds, id]);
  const create = async () => {
    try {
      const tag = await createTag(query.trim(), null);
      onChange([...selectedTagIds, tag.id]);
      setQuery("");
      refresh();
    } catch (error) {
      toast.error(String(error));
    }
  };

  return (
    <div className="grid gap-2">
      <ul className="flex flex-wrap gap-1">
        {allTags.filter((t) => selectedTagIds.includes(t.id)).map((t) => (
          <li key={t.id} className="flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs">
            <Dot color={t.color} />{t.name}
            <button type="button" aria-label={`Remove ${t.name}`} onClick={() => toggle(t.id)} className="rounded-sm focus-visible:ring-2 focus-visible:ring-ring"><X className="size-3" aria-hidden="true" /></button>
          </li>
        ))}
      </ul>
      <Popover.Root>
        <Popover.Trigger asChild><Button variant="outline">Add tags</Button></Popover.Trigger>
        {/* Not portalled, so it stays inside the dialog's focus trap. */}
        <Popover.Content className="z-50 grid max-h-60 w-60 gap-1 overflow-y-auto rounded-lg border bg-popover p-2 text-popover-foreground shadow-md">
          <Input aria-label="Filter tags" value={query} onChange={(e) => setQuery(e.target.value)} />
          {allTags.filter((t) => t.name.toLowerCase().includes(q)).map((t) => (
            <label key={t.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={selectedTagIds.includes(t.id)} onChange={() => toggle(t.id)} />
              <Dot color={t.color} />{t.name}
            </label>
          ))}
          {q && !allTags.some((t) => t.name.toLowerCase() === q) && (
            <Button variant="ghost" size="sm" onClick={() => void create()}>Create “{query.trim()}”</Button>
          )}
        </Popover.Content>
      </Popover.Root>
    </div>
  );
}
