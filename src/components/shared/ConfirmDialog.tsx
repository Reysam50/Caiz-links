import { AlertDialog } from "radix-ui";
import { Button } from "@/components/ui/button";

interface Props {
  /** The item about to be deleted; null keeps the dialog closed. */
  name: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDialog({ name, onCancel, onConfirm }: Props) {
  return (
    <AlertDialog.Root open={name !== null} onOpenChange={(open) => { if (!open) onCancel(); }}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-background/70" />
        <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 grid w-80 -translate-x-1/2 -translate-y-1/2 gap-3 rounded-xl border bg-popover p-5 text-popover-foreground shadow-2xl">
          <AlertDialog.Title className="font-medium">Confirm delete</AlertDialog.Title>
          <AlertDialog.Description className="break-words text-sm text-muted-foreground">
            Are you sure you want to delete {name}? This cannot be undone.
          </AlertDialog.Description>
          <div className="flex justify-end gap-2">
            <AlertDialog.Cancel asChild>
              <Button variant="outline" aria-label="Cancel">Cancel</Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button variant="destructive" aria-label={`Delete ${name ?? ""}`} onClick={onConfirm}>Delete</Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
