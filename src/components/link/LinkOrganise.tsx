import { FolderInput, Tags } from "lucide-react";
import { Popover } from "radix-ui";
import { useState } from "react";
import { toast } from "sonner";
import { TagPicker } from "@/components/tags/TagPicker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { assignTagsToLink, moveLinkToCollection, type Link } from "@/lib/db";
import { useOrgStore } from "@/stores/orgStore";

export function LinkOrganise({ link, title, className }: { link: Link; title: string; className: string }) {
  const { collections, tags, linkTags, refresh } = useOrgStore();
  const [draft, setDraft] = useState<number[] | null>(null);

  const run = async (task: Promise<void>) => {
    try {
      await task;
      setDraft(null);
      refresh();
    } catch (error) {
      toast.error(String(error));
    }
  };

  return (
    <>
      <Popover.Root>
        <Popover.Trigger asChild>
          <Button variant="ghost" size="icon-sm" className={className} aria-label={`Move ${title} to collection`}><FolderInput aria-hidden="true" /></Button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content className="z-50 grid max-h-60 w-52 gap-1 overflow-y-auto rounded-lg border bg-popover p-2 text-sm text-popover-foreground shadow-md">
            {[{ id: null, name: "Unsorted" }, ...collections].map((c) => (
              <label key={c.id ?? "none"} className="flex items-center gap-2">
                <input type="radio" name={`collection-${link.id}`} checked={link.collection_id === c.id} onChange={() => void run(moveLinkToCollection(link.id, c.id))} />
                {c.name}
              </label>
            ))}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <Button variant="ghost" size="icon-sm" className={className} aria-label={`Edit tags for ${title}`} onClick={() => setDraft((linkTags[link.id] ?? []).map((t) => t.id))}>
        <Tags aria-hidden="true" />
      </Button>
      <Dialog open={draft !== null} onOpenChange={() => setDraft(null)}>
        <DialogContent>
          <DialogTitle>Edit tags</DialogTitle>
          <DialogDescription className="break-words">{title}</DialogDescription>
          {draft && <TagPicker selectedTagIds={draft} onChange={setDraft} allTags={tags} />}
          <div className="flex justify-end pt-2">
            <Button onClick={() => draft && void run(assignTagsToLink(link.id, draft))}>
              Save Tags
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
