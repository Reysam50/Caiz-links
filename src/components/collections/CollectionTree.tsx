import { Pencil, Trash2 } from "lucide-react";
import { Dot, ICONS } from "@/components/shared/pickers";
import { Button } from "@/components/ui/button";
import type { Collection } from "@/lib/db";
import { useUiStore } from "@/stores/uiStore";

interface Props {
  collections: Collection[];
  counts: Record<number, number>;
  onEdit: (c: Collection) => void;
  onDelete: (c: Collection) => void;
  parentId?: number | null;
}

export function CollectionTree(props: Props) {
  const { collections, counts, onEdit, onDelete, parentId = null } = props;
  const { activeCollectionId, openCollection } = useUiStore();
  const children = collections.filter((c) => c.parent_id === parentId);
  if (!children.length) return null;
  return (
    <ul className={parentId === null ? undefined : "pl-4"}>
      {children.map((c) => {
        const Icon = ICONS[c.icon ?? ""] ?? ICONS.Folder;
        return (
          <li key={c.id}>
            <div className="group/row flex items-center gap-1">
              <button type="button" onClick={() => openCollection(c.id)} aria-current={activeCollectionId === c.id ? "page" : undefined}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-muted">
                <Icon className="size-4 shrink-0" aria-hidden="true" /><Dot color={c.color} />
                <span className="truncate">{c.name}</span>
                <span className="ml-auto text-xs text-muted-foreground">{counts[c.id] ?? 0}</span>
              </button>
              <span className="flex opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 pointer-coarse:opacity-100">
                <Button variant="ghost" size="icon-sm" aria-label={`Edit ${c.name}`} onClick={() => onEdit(c)} className="focus-visible:ring-2"><Pencil aria-hidden="true" /></Button>
                <Button variant="ghost" size="icon-sm" aria-label={`Delete ${c.name}`} onClick={() => onDelete(c)} className="hover:text-destructive focus-visible:ring-2"><Trash2 aria-hidden="true" /></Button>
              </span>
            </div>
            <CollectionTree {...props} parentId={c.id} />
          </li>
        );
      })}
    </ul>
  );
}
