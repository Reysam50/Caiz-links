import { Activity, Check, Copy, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { AlertDialog, Checkbox } from "radix-ui";
import { useState } from "react";
import { toast } from "sonner";
import { LinkOrganise } from "@/components/link/LinkOrganise";
import { Button } from "@/components/ui/button";
import { LinkEditDialog } from "@/components/link/LinkEditDialog";
import { displayTitle } from "@/lib/display";
import { deleteWithUndo } from "@/lib/pending-delete";
import { useOrgStore } from "@/stores/orgStore";
import { checkLinkHealth, refreshLinkInDb, type Link } from "@/lib/db";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export interface LinkItemProps {
  link: Link;
  onDelete: () => void;
  onOpen: (link: Link) => void;
  onRefreshed: (link: Link) => void;
  ensureFeatures: () => Promise<boolean>;
}

type Props = Omit<LinkItemProps, "onOpen"> & { className?: string };

/** Messages from `refresh_link_metadata` that are written to be shown as they are. */
const REFRESH_MESSAGES = new Set([
  "The page took too long to load. Try again later.",
  "The site is blocking automated access.",
  "Couldn't reach that site. Check the URL.",
  "Couldn't refresh the link.",
  "That link no longer exists",
]);

/** The bulk selection tick box shared by the card and both row layouts. */
export function SelectCheckbox({ id, title, className }: { id: number; title: string; className?: string }) {
  const checked = useOrgStore((s) => s.selectedIds.has(id));
  const toggleSelection = useOrgStore((s) => s.toggleSelection);
  const isSelecting = useOrgStore((s) => s.selectedIds.size > 0);
  return (
    <Checkbox.Root
      checked={checked}
      onCheckedChange={() => toggleSelection(id)}
      aria-label={`Select ${title}`}
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded border border-muted-foreground bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground",
        className,
        // Hidden until selecting, but still reachable with the keyboard.
        !isSelecting && "pointer-events-none opacity-0 focus-visible:opacity-100"
      )}
    >
      <Checkbox.Indicator>
        <Check className="size-3" aria-hidden="true" />
      </Checkbox.Indicator>
    </Checkbox.Root>
  );
}

export function LinkActions({ link, onRefreshed, ensureFeatures, className }: Props) {
  const [isRefreshing, setIsRefreshing] = useState(false);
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

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(link.url);
      toast.success("Link copied to clipboard", { id: `copy-${link.id}` });
    } catch (error) {
      console.error("Failed to copy link", error);
      toast.error("Couldn't copy the link.");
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
      // Only known messages are shown; anything else could be a raw database error.
      toast.error(
        typeof error === "string" && REFRESH_MESSAGES.has(error) ? error : "Couldn't refresh the link."
      );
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
        <Tooltip delayDuration={300}>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" className={action} aria-label={`Edit ${title}`} onClick={() => setIsEditing(true)}>
              <Pencil aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            <p>Edit link</p>
          </TooltipContent>
        </Tooltip>
        <Tooltip delayDuration={300}>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" className={action} aria-label={`Check health of ${title}`} aria-busy={isChecking} disabled={isChecking} onClick={() => void handleCheck()}>
              <Activity aria-hidden="true" className={cn(isChecking && "animate-pulse motion-reduce:animate-none")} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            <p>Check link health</p>
          </TooltipContent>
        </Tooltip>
        {isEditing && <LinkEditDialog link={link} open onOpenChange={setIsEditing} onSaved={() => { toast.success("Link updated"); reload(); }} />}
        <Tooltip delayDuration={300}>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => void handleRefresh()}
              disabled={isRefreshing}
              aria-busy={isRefreshing}
              aria-label={`Refresh screenshot for ${title}`}
              className={action}
            >
              <RefreshCw
                className={cn(isRefreshing && "animate-spin motion-reduce:animate-none")}
                aria-hidden="true"
              />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            <p>Refresh screenshot</p>
          </TooltipContent>
        </Tooltip>
        <Tooltip delayDuration={300}>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" className={cn(action, "focus-visible:ring-ring")} aria-label={`Copy link for ${title}`} onClick={() => void handleCopy()}>
              <Copy aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            <p>Copy link</p>
          </TooltipContent>
        </Tooltip>
        <LinkOrganise link={link} title={title} className={action} />
        <AlertDialog.Root>
          <Tooltip delayDuration={300}>
            <AlertDialog.Trigger asChild>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={isRefreshing}
                  aria-label={`Delete ${title}`}
                  className={cn(action, "hover:text-destructive")}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </TooltipTrigger>
            </AlertDialog.Trigger>
            <TooltipContent>
              <p>Delete link</p>
            </TooltipContent>
          </Tooltip>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-50 bg-background/70 backdrop-blur-xs" />
          <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl border bg-popover p-5 text-popover-foreground shadow-2xl sm:max-w-sm">
            <div className="min-w-0 space-y-1">
              <AlertDialog.Title className="text-base font-medium">Delete this link?</AlertDialog.Title>
              <AlertDialog.Description className="break-words text-sm text-muted-foreground">
                "{title}" and its screenshot will be removed.
              </AlertDialog.Description>
            </div>
            <div className="flex justify-end gap-2">
              <AlertDialog.Cancel asChild>
                <Button variant="outline" aria-label="Cancel">Cancel</Button>
              </AlertDialog.Cancel>
              <AlertDialog.Action asChild>
                <Button variant="destructive" aria-label={`Delete ${title}`} onClick={() => deleteWithUndo(link)}>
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