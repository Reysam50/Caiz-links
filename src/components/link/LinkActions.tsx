import { Activity, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { AlertDialog } from "radix-ui";
import { useState } from "react";
import { toast } from "sonner";
import { LinkOrganise } from "@/components/link/LinkOrganise";
import { Button } from "@/components/ui/button";
import { LinkEditDialog } from "@/components/link/LinkEditDialog";
import { displayTitle } from "@/lib/display";
import { useOrgStore } from "@/stores/orgStore";
import { checkLinkHealth, deleteLinkFromDb, refreshLinkInDb, type Link } from "@/lib/db";
import { cn } from "@/lib/utils";

export interface LinkItemProps {
  link: Link;
  onDelete: () => void;
  onOpen: (link: Link) => void;
  onRefreshed: (link: Link) => void;
  ensureFeatures: () => Promise<boolean>;
}

type Props = Omit<LinkItemProps, "onOpen"> & { className?: string };

export function LinkActions({ link, onDelete, onRefreshed, ensureFeatures, className }: Props) {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const title = displayTitle(link);
  const reload = useOrgStore((s) => s.refresh);
  const [isEditing, setIsEditing] = useState(false);
  const [isChecking, setIsChecking] = useState(false);

  const handleCheck = async () => {
    setIsChecking(true);
    try {
      const checked = await checkLinkHealth(link.id, link.url);
      const code = checked.http_status ? ` (${checked.http_status})` : "";
      const report = checked.status === "broken" ? toast.error : toast.success;
      report(`Link is ${checked.status}${code}`);
      reload();
    } catch (error) {
      console.error("Failed to check link", error);
      toast.error("Couldn't check the link.");
    } finally {
      setIsChecking(false);
    }
  };
  const action =
    "bg-popover/90 text-popover-foreground focus-visible:ring-2";

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await deleteLinkFromDb(link.id, link.image_path);
      toast.success("Link deleted");
      onDelete();
    } catch (error) {
      console.error("Failed to delete link", error);
      toast.error("Couldn't delete the link. Please try again.");
      setIsDeleting(false);
    }
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      if (!(await ensureFeatures())) {
        toast.error("Couldn't refresh screenshot");
        return;
      }
      onRefreshed(await refreshLinkInDb(link.id, link.url));
      toast.success("Screenshot updated");
    } catch (error) {
      console.error("Failed to refresh link", error);
      // Show a clean, user-friendly error message instead of the raw backend error
      toast.error("Couldn't refresh screenshot. The site may be unavailable.");
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <div
      className={cn(
        "flex gap-1 group-focus-within:opacity-100 group-hover:opacity-100 has-[[aria-busy=true]]:opacity-100 has-[[data-state=open]]:opacity-100 pointer-coarse:opacity-100",
        className
      )}
    >
        <Button variant="ghost" size="icon-sm" className={action} aria-label={`Edit ${title}`} onClick={() => setIsEditing(true)}>
          <Pencil aria-hidden="true" />
        </Button>
        <Button variant="ghost" size="icon-sm" className={action} aria-label={`Check health of ${title}`} aria-busy={isChecking} disabled={isChecking} onClick={() => void handleCheck()}>
          <Activity aria-hidden="true" className={cn(isChecking && "animate-pulse motion-reduce:animate-none")} />
        </Button>
        {isEditing && <LinkEditDialog link={link} open onOpenChange={setIsEditing} onSaved={() => { toast.success("Link updated"); reload(); }} />}
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => void handleRefresh()}
          disabled={isRefreshing || isDeleting}
          aria-busy={isRefreshing}
          aria-label={`Refresh screenshot for ${title}`}
          className={action}
        >
          <RefreshCw
            className={cn(isRefreshing && "animate-spin motion-reduce:animate-none")}
            aria-hidden="true"
          />
        </Button>
        <LinkOrganise link={link} title={title} className={action} />
        <AlertDialog.Root>
          <AlertDialog.Trigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={isDeleting || isRefreshing}
              aria-label={`Delete ${title}`}
              className={cn(action, "hover:text-destructive")}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </AlertDialog.Trigger>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-50 bg-background/70 backdrop-blur-xs" />
          <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl border bg-popover p-5 text-popover-foreground shadow-2xl sm:max-w-sm">
            <div className="min-w-0 space-y-1">
              <AlertDialog.Title className="text-base font-medium">Delete this link?</AlertDialog.Title>
              <AlertDialog.Description className="break-words text-sm text-muted-foreground">
                "{title}" and its screenshot will be removed. This can't be undone.
              </AlertDialog.Description>
            </div>
            <div className="flex justify-end gap-2">
              <AlertDialog.Cancel asChild>
                <Button variant="outline">Cancel</Button>
              </AlertDialog.Cancel>
              <AlertDialog.Action asChild>
                <Button variant="destructive" onClick={() => void handleDelete()}>
                  Delete
                </Button>
              </AlertDialog.Action>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
        </AlertDialog.Root>
    </div>
  );
}