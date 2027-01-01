import { toast } from "sonner";
import { create } from "zustand";
import { deleteLinkFromDb, type Link } from "@/lib/db";
import { useOrgStore } from "@/stores/orgStore";

const UNDO_MS = 8000;

/** Links hidden from view while they can still be restored. */
export const usePendingDelete = create<{ ids: number[] }>(() => ({ ids: [] }));

const unhide = (id: number) => usePendingDelete.setState((s) => ({ ids: s.ids.filter((x) => x !== id) }));

/**
 * Hides the link now and deletes it once the undo time has passed.
 * If the app quits first, the link is kept.
 */
export function deleteWithUndo(link: Link) {
  const toastId = `delete-${link.id}`;
  usePendingDelete.setState((s) => ({ ids: [...s.ids, link.id] }));

  const timer = window.setTimeout(() => {
    toast.dismiss(toastId);
    deleteLinkFromDb(link.id, link.image_path)
      .then(() => useOrgStore.getState().refresh())
      .catch((error: unknown) => {
        console.error("Failed to delete link", error);
        toast.error("Couldn't delete the link. Please try again.");
        unhide(link.id);
      });
  }, UNDO_MS);

  toast("Link deleted", {
    id: toastId,
    duration: UNDO_MS,
    action: {
      label: "Undo",
      onClick: () => {
        window.clearTimeout(timer);
        unhide(link.id);
      },
    },
  });
}

/** Call after reloading, so ids of deleted links are forgotten. */
export function forgetDeleted(existing: Link[]) {
  const alive = new Set(existing.map((link) => link.id));
  usePendingDelete.setState((s) => ({ ids: s.ids.filter((id) => alive.has(id)) }));
}
