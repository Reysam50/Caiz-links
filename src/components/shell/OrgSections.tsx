import { Pencil, Plus, X } from "lucide-react";
import { AlertDialog } from "radix-ui";
import { useState } from "react";
import { toast } from "sonner";
import { CollectionForm } from "@/components/collections/CollectionForm";
import { CollectionTree } from "@/components/collections/CollectionTree";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Dot } from "@/components/shared/pickers";
import { TagForm } from "@/components/tags/TagForm";
import { Button } from "@/components/ui/button";
import { deleteCollection, deleteTag, type Collection, type Link, type Tag } from "@/lib/db";
import { useOrgStore } from "@/stores/orgStore";
import { useUiStore } from "@/stores/uiStore";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export function CollectionSection({ links }: { links: Link[] }) {
  const { collections, refresh } = useOrgStore();
  const [form, setForm] = useState<{ initial?: Collection } | null>(null);
  const [doomed, setDoomed] = useState<Collection | null>(null);
  const counts: Record<number, number> = {};
  links.forEach((l) => { if (!l.is_archived && l.collection_id !== null) counts[l.collection_id] = (counts[l.collection_id] ?? 0) + 1; });

  const remove = async (c: Collection) => {
    try {
      await deleteCollection(c.id);
      useUiStore.getState().setView("library");
      refresh();
    } catch (error) {
      toast.error(String(error));
    }
  };

  return (
    <>
      <CollectionTree collections={collections} counts={counts} onEdit={(initial) => setForm({ initial })} onDelete={setDoomed} />
      <Button variant="ghost" size="sm" aria-label="New collection" onClick={() => setForm({})}><Plus aria-hidden="true" />New</Button>
      {form && <CollectionForm open initial={form.initial} onOpenChange={() => setForm(null)} onSaved={refresh} />}
      <AlertDialog.Root open={!!doomed} onOpenChange={() => setDoomed(null)}>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-50 bg-background/70" />
          <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 grid w-80 -translate-x-1/2 -translate-y-1/2 gap-3 rounded-xl border bg-popover p-5 text-popover-foreground">
            <AlertDialog.Title>Delete “{doomed?.name}”?</AlertDialog.Title>
            <AlertDialog.Description className="text-sm text-muted-foreground">Its sub-collections are deleted too. Your links are kept and become Unsorted.</AlertDialog.Description>
            <div className="flex justify-end gap-2">
              <AlertDialog.Cancel asChild><Button variant="outline" aria-label="Cancel">Cancel</Button></AlertDialog.Cancel>
              <AlertDialog.Action asChild><Button variant="destructive" aria-label={`Delete ${doomed?.name ?? "collection"}`} onClick={() => doomed && void remove(doomed)}>Delete</Button></AlertDialog.Action>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  );
}

export function TagSection({ links }: { links: Link[] }) {
  const { tags, linkTags, refresh } = useOrgStore();
  const openTag = useUiStore((s) => s.openTag);
  const [form, setForm] = useState<{ initial?: Tag } | null>(null);
  const [doomed, setDoomed] = useState<Tag | null>(null);
  const count = (id: number) => links.filter((l) => !l.is_archived && linkTags[l.id]?.some((t) => t.id === id)).length;

  const remove = async (id: number) => {
    try {
      await deleteTag(id);
      if (useUiStore.getState().activeTagId === id) useUiStore.getState().setView("library");
      refresh();
    } catch (error) {
      toast.error(String(error));
    }
  };

  return (
    <>
      <ul className="flex max-h-[200px] flex-wrap gap-1 overflow-y-auto px-2">
        {tags.map((t) => (
          <li key={t.id} className="flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs">
            <button type="button" aria-label={`Show links tagged ${t.name}`} onClick={() => openTag(t.id)} className="flex items-center gap-1 rounded-sm focus-visible:ring-2 focus-visible:ring-ring"><Dot color={t.color} />{t.name} {count(t.id)}</button>
            <Tooltip delayDuration={300}>
              <TooltipTrigger asChild>
                <button type="button" aria-label={`Edit ${t.name}`} onClick={() => setForm({ initial: t })} className="rounded-sm focus-visible:ring-2 focus-visible:ring-ring"><Pencil className="size-3" aria-hidden="true" /></button>
              </TooltipTrigger>
              <TooltipContent>
                <p>Edit tag</p>
              </TooltipContent>
            </Tooltip>
            <Tooltip delayDuration={300}>
              <TooltipTrigger asChild>
                <button type="button" aria-label={`Delete ${t.name}`} onClick={() => setDoomed(t)} className="rounded-sm hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring"><X className="size-3" aria-hidden="true" /></button>
              </TooltipTrigger>
              <TooltipContent>
                <p>Delete tag</p>
              </TooltipContent>
            </Tooltip>
          </li>
        ))}
      </ul>
      <Button variant="ghost" size="sm" aria-label="New tag" onClick={() => setForm({})}><Plus aria-hidden="true" />New</Button>
      <ConfirmDialog name={doomed?.name ?? null} onCancel={() => setDoomed(null)} onConfirm={() => doomed && void remove(doomed.id)} />
      {form && <TagForm open initial={form.initial} onOpenChange={() => setForm(null)} onSaved={refresh} />}
    </>
  );
}
