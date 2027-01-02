import { SidebarInset, SidebarProvider, SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog } from "radix-ui";
import { SelectField } from "@/components/shared/SelectField";
import { dialogSurface } from "@/components/shared/dialog-parts";
import { TagPicker } from "@/components/tags/TagPicker";
import { QuickAddDialog } from "@/features/quick-add/QuickAddDialog";
import { Archive, Clock, History, Library, Pin, Plus, Search, Sparkles, Star, Unlink, Wrench, ArchiveRestore, FolderInput, Tags, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { Toaster, toast } from "sonner";
import { LinkListRow } from "@/components/link/LinkListRow";
import { LinkCompactRow } from "@/components/link/LinkCompactRow";
import { FilterBar } from "@/components/shell/FilterBar";
import { filterAndSortLinks } from "@/lib/search";
import { LinkCard } from "@/components/link/LinkCard";
import { DownloadProgress } from "@/components/setup/DownloadProgress";
import { useFeatureDownload } from "@/hooks/use-feature-download";
import { Skeleton } from "@/components/ui/skeleton";
import { getCollectionsFromDb, getTagsFromDb, getAllLinkTagsFromDb, getLinksFromDb, getStatsFromDb, recordVisitInDb, type Collection, type Link, type Tag } from "@/lib/db";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { openUrl } from "@tauri-apps/plugin-opener";
import { AppSidebar } from "@/components/shell/AppSidebar";
import { EmptyState } from "@/components/shell/EmptyState";
import { Dashboard } from "@/features/dashboard/Dashboard";
import { linksForView } from "@/lib/views";
import { useOrgStore } from "@/stores/orgStore";
import { Folder, Hash } from "lucide-react";
import { ImportExport } from "@/features/import/ImportExport";
import { SmartCollections } from "@/features/smart/SmartCollections";
import { Settings as SettingsView } from "@/features/settings/Settings";
import { applyPrefs } from "@/features/settings/prefs";
import { listen } from "@tauri-apps/api/event";
import { matches, parseRule } from "@/lib/smart";
import { getSmartCollections, getUpcomingReminders, onClipboardDetected, onReminderDue, saveLinkToDb } from "@/lib/db";
import { useUiStore } from "@/stores/uiStore";
import { UserGuide } from "@/features/guide/UserGuide";
import { isQuickAddShortcut } from "@/lib/platform";
import { useUpdateListener } from "@/hooks/use-updater";
import { forgetDeleted, usePendingDelete } from "@/lib/pending-delete";

const LINK_VIEWS = {
  smart: { title: "Smart Collection", icon: Sparkles, empty: "No links match this rule yet." },
  collections: { title: "Collection", icon: Folder, empty: "Move a link here from its card." },
  tags: { title: "Tag", icon: Hash, empty: "Add this tag to a link from its card." },
  pinned: { title: "Pinned", icon: Pin, empty: "Pin a link and it appears here." },
  library: { title: "Links", icon: Library, empty: "Links you save appear here." },
  favourites: { title: "Favourites", icon: Star, empty: "Star a link and it appears here." },
  recent: { title: "Recently Added", icon: Clock, empty: "Links you save appear here." },
  visited: { title: "Recently Visited", icon: History, empty: "Open a link and it appears here." },
  broken: { title: "Broken Links", icon: Unlink, empty: "No broken links found." },
  archived: { title: "Archived", icon: Archive, empty: "Links you archive appear here." },
};

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.closest("input:not([type=file]), textarea") !== null);

/** Only needed when the sidebar, and its own toggle, are out of sight. */
function ReopenSidebar() {
  const { state, isMobile } = useSidebar();
  if (!isMobile && state === "expanded") return null;
  return <SidebarTrigger className="mb-2" aria-label="Open sidebar" />;
}

const plural = (count: number) => `${count} ${count === 1 ? "link" : "links"}`;

/** "Unsorted" first, then every collection indented under its parent. */
function collectionOptions(collections: Collection[]) {
  const options = [{ value: "none", label: "Unsorted" }];
  const walk = (parentId: number | null, depth: number) => {
    for (const c of collections.filter((item) => item.parent_id === parentId)) {
      options.push({ value: String(c.id), label: `${"\u00a0\u00a0\u00a0".repeat(depth)}${c.name}` });
      walk(c.id, depth + 1);
    }
  };
  walk(null, 0);
  return options;
}

const focusRing = "focus-visible:ring-2 focus-visible:ring-ring";

/** Floating actions for the ticked links that are currently on screen. */
function BulkToolbar({ selected }: { selected: Link[] }) {
  const { collections, tags, linkTags, clearSelection, batchDelete, batchSetArchived, batchMove, batchTag } = useOrgStore();
  const [dialog, setDialog] = useState<"tag" | "move" | "delete" | null>(null);
  const [tagDraft, setTagDraft] = useState<number[]>([]);
  const [target, setTarget] = useState("");
  const [isBusy, setIsBusy] = useState(false);

  const isSelecting = useOrgStore((s) => s.selectedIds.size > 0);
  const ids = selected.map((link) => link.id);
  const count = ids.length;
  const allArchived = count > 0 && selected.every((link) => link.is_archived);

  // Escape leaves selection mode. An open dialog takes the key first.
  useEffect(() => {
    if (!isSelecting) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) clearSelection();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSelecting, clearSelection]);

  const run = async (action: () => Promise<boolean>, done: string, failed: string) => {
    setDialog(null);
    setIsBusy(true);
    if (await action()) toast.success(done);
    else toast.error(failed);
    setIsBusy(false);
  };

  const openTags = () => {
    // Start from the tags every selected link already has, so those aren't lost.
    const [first, ...rest] = ids.map((id) => (linkTags[id] ?? []).map((tag) => tag.id));
    setTagDraft((first ?? []).filter((tagId) => rest.every((list) => list.includes(tagId))));
    setDialog("tag");
  };

  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };

  return (
    <>
      <AnimatePresence>
        {isSelecting && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.18 }}
            className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4"
          >
            <div role="toolbar" aria-label="Bulk actions" className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-xl border border-border bg-card p-2 text-foreground shadow-lg">
              <span role="status" className="px-2 text-sm font-medium">{count} selected</span>
              <Button variant="ghost" size="sm" className={focusRing} disabled={isBusy || count === 0} onClick={openTags} aria-label={`Tag ${plural(count)}`}>
                <Tags aria-hidden="true" />
                Tag
              </Button>
              <Button variant="ghost" size="sm" className={focusRing} disabled={isBusy || count === 0} onClick={() => { setTarget(""); setDialog("move"); }} aria-label={`Move to Collection: ${plural(count)}`}>
                <FolderInput aria-hidden="true" />
                Move to Collection
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className={focusRing}
                disabled={isBusy || count === 0}
                aria-label={`${allArchived ? "Restore" : "Archive"} ${plural(count)}`}
                onClick={() => void run(
                  () => batchSetArchived(ids, !allArchived),
                  `${plural(count)} ${allArchived ? "restored" : "archived"}`,
                  `Couldn't ${allArchived ? "restore" : "archive"} the links.`,
                )}
              >
                {allArchived ? <ArchiveRestore aria-hidden="true" /> : <Archive aria-hidden="true" />}
                {allArchived ? "Restore" : "Archive"}
              </Button>
              <Button variant="destructive" size="sm" className={focusRing} disabled={isBusy || count === 0} onClick={() => setDialog("delete")} aria-label={`Delete ${plural(count)}`}>
                <Trash2 aria-hidden="true" />
                Delete
              </Button>
              <Button variant="ghost" size="icon-sm" className={focusRing} onClick={clearSelection} aria-label="Clear Selection">
                <X aria-hidden="true" />
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <Dialog open={dialog === "tag"} onOpenChange={close}>
        {/* Visible overflow lets the tag list extend past the dialog. */}
        <DialogContent className={`${dialogSurface} grid overflow-visible`}>
          <DialogTitle>Tag {plural(count)}</DialogTitle>
          <DialogDescription>These tags replace the current tags on every selected link.</DialogDescription>
          <TagPicker selectedTagIds={tagDraft} onChange={setTagDraft} allTags={tags} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" className={focusRing} onClick={() => setDialog(null)} aria-label="Cancel tagging">Cancel</Button>
            <Button
              className={focusRing}
              disabled={tagDraft.length === 0}
              aria-label={`Apply tags to ${plural(count)}`}
              onClick={() => void run(() => batchTag(ids, tagDraft), `${plural(count)} tagged`, "Couldn't tag the links.")}
            >
              Apply tags
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "move"} onOpenChange={close}>
        <DialogContent className={`${dialogSurface} grid`}>
          <DialogTitle>Move {plural(count)}</DialogTitle>
          <DialogDescription>Choose where the selected links should go.</DialogDescription>
          <SelectField label="Collection" value={target} onChange={setTarget} options={collectionOptions(collections)} placeholder="Choose a collection" />
          <div className="flex justify-end gap-2">
            <Button variant="outline" className={focusRing} onClick={() => setDialog(null)} aria-label="Cancel moving">Cancel</Button>
            <Button
              className={focusRing}
              disabled={target === ""}
              aria-label={`Move ${plural(count)}`}
              onClick={() => void run(
                () => batchMove(ids, target === "none" ? null : Number(target)),
                `${plural(count)} moved`,
                "Couldn't move the links.",
              )}
            >
              Move
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog.Root open={dialog === "delete"} onOpenChange={close}>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-50 bg-background/70 backdrop-blur-xs" />
          <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl border border-border bg-popover p-5 text-popover-foreground shadow-2xl sm:max-w-sm">
            <AlertDialog.Title className="text-base font-medium">Delete {plural(count)}?</AlertDialog.Title>
            <AlertDialog.Description className="text-sm text-muted-foreground">
              This cannot be undone.
            </AlertDialog.Description>
            <div className="flex justify-end gap-2">
              <AlertDialog.Cancel asChild>
                <Button variant="outline" className={focusRing} aria-label="Cancel deleting">Cancel</Button>
              </AlertDialog.Cancel>
              <AlertDialog.Action asChild>
                <Button
                  variant="destructive"
                  className={focusRing}
                  aria-label={`Delete ${plural(count)}`}
                  onClick={() => void run(() => batchDelete(ids), `${plural(count)} deleted`, "Couldn't delete the links.")}
                >
                  Delete
                </Button>
              </AlertDialog.Action>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  );
}

export default function App() {
  const [isDark, setIsDark] = useState(
    () => document.documentElement.classList.contains("dark")
  );

  const [isDialogOpen, setIsDialogOpen] = useState(false);

  const allLinks = useOrgStore((s) => s.links);
  const [isLoadingLinks, setIsLoadingLinks] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);

  const storedStats = useOrgStore((s) => s.stats);
  // Links awaiting deletion are left out of every list and count.
  const hiddenIds = usePendingDelete((s) => s.ids);
  const links = useMemo(() => allLinks.filter((l) => !hiddenIds.includes(l.id)), [allLinks, hiddenIds]);
  const stats = useMemo(() => {
    const hidden = allLinks.filter((l) => hiddenIds.includes(l.id));
    const active = hidden.filter((l) => !l.is_archived);
    return {
      ...storedStats,
      links: storedStats.links - active.length,
      pinned: storedStats.pinned - active.filter((l) => l.is_pinned).length,
      favourites: storedStats.favourites - active.filter((l) => l.is_favorite).length,
      visited: storedStats.visited - active.filter((l) => l.last_visited_at).length,
      archived: storedStats.archived - (hidden.length - active.length),
    };
  }, [storedStats, allLinks, hiddenIds]);
  useUpdateListener();

  // A file dropped outside a drop zone would otherwise replace the app in the webview.
  useEffect(() => {
    const guard = (event: globalThis.DragEvent) => {
      // Dragging text into a field must keep working.
      if (isEditable(event.target) && !event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("dragover", guard);
    window.addEventListener("drop", guard);
    return () => {
      window.removeEventListener("dragover", guard);
      window.removeEventListener("drop", guard);
    };
  }, []);
  const { activeView, activeCollectionId, activeTagId, activeSmartId, searchQuery, setSearchQuery } = useUiStore();
  const { version, linkTags, collections, tags, smart } = useOrgStore();
  const linkView =
    activeView in LINK_VIEWS ? LINK_VIEWS[activeView as keyof typeof LINK_VIEWS] : null;
  const viewLinks = useMemo(() => {
    const base = linksForView(activeView, links, { collections, activeCollectionId });
    if (activeView === "tags") return base.filter((l) => linkTags[l.id]?.some((t) => t.id === activeTagId));
    if (activeView === "smart") {
      const rule = parseRule(smart.find((s) => s.id === activeSmartId)?.rules ?? "");
      return rule ? base.filter((l) => matches(l, rule, linkTags[l.id] ?? [], collections)) : [];
    }
    return base;
  }, [activeView, links, activeCollectionId, activeTagId, linkTags, activeSmartId, smart, collections]);
  const heading =
    (activeView === "smart" ? smart.find((s) => s.id === activeSmartId)?.name : undefined) ??
    (activeView === "collections" ? collections.find((c) => c.id === activeCollectionId)?.name
      : activeView === "tags" ? tags.find((t) => t.id === activeTagId)?.name
      : undefined) ?? linkView?.title;
  const {
    viewMode, sortBy, sortDir, filterStatus, filterCollectionId, filterFavorites, filterPinned, clearFilters,
  } = useUiStore();
  const filteredLinks = useMemo(
    () =>
      filterAndSortLinks(
        viewLinks,
        searchQuery,
        { filterStatus, filterCollectionId, filterFavorites, filterPinned },
        { sortBy, sortDir },
        { linkTags, collections },
      ),
    [viewLinks, searchQuery, filterStatus, filterCollectionId, filterFavorites, filterPinned, sortBy, sortDir, linkTags, collections]
  );
  // Bulk actions only ever touch ticked links that are on screen.
  const selectedIds = useOrgStore((s) => s.selectedIds);
  const clearSelection = useOrgStore((s) => s.clearSelection);
  const selected = useMemo(() => {
    const shown = activeView === "dashboard" ? links : linkView ? filteredLinks : [];
    return shown.filter((link) => selectedIds.has(link.id));
  }, [activeView, links, linkView, filteredLinks, selectedIds]);

  useEffect(() => {
    clearSelection();
  }, [activeView, activeCollectionId, activeTagId, activeSmartId, clearSelection]);

  const Item = viewMode === "list" ? LinkListRow : viewMode === "compact" ? LinkCompactRow : LinkCard;

  const loadLinks = useCallback(async function load(): Promise<void> {
    const revision = useOrgStore.getState().toggleRevision;
    try {
      const [nextLinks, nextStats] = await Promise.all([getLinksFromDb(), getStatsFromDb()]);
      const [nextCollections, nextTags, pairs] = await Promise.all([
        getCollectionsFromDb(),
        getTagsFromDb(),
        getAllLinkTagsFromDb(),
      ]);
      const tagsById = new Map(nextTags.map((tag) => [tag.id, tag]));
      const linkTags: Record<number, Tag[]> = {};
      for (const [linkId, tagId] of pairs) {
        const tag = tagsById.get(tagId);
        if (tag) (linkTags[linkId] ??= []).push(tag);
      }
      const reminders: Record<number, string[]> = {};
      for (const r of await getUpcomingReminders()) (reminders[r.link_id] ??= []).push(r.remind_at);
      const smart = await getSmartCollections();
      // A toggle made while this was loading would be overwritten by older data.
      if (useOrgStore.getState().toggleRevision !== revision) return await load();
      useOrgStore.setState({ smart, reminders, collections: nextCollections, tags: nextTags, linkTags });
      useOrgStore.getState().setLibrary(nextLinks, nextStats);
      forgetDeleted(nextLinks);
      setHasLoadError(false);
    } catch (error) {
      console.error("Failed to load links", error);
      setHasLoadError(true);
      toast.error("Couldn't load your links.");
    } finally {
      setIsLoadingLinks(false);
    }
  }, []);

  useEffect(() => {
    void loadLinks();
  }, [loadLinks, version]);

  const { isDownloading, ensureFeatures, cancel } = useFeatureDownload();
  // Stops Strict Mode's double effect from reporting one failure twice.
  const hasCheckedFeatures = useRef(false);

  useEffect(() => {
    if (hasCheckedFeatures.current) return;
    hasCheckedFeatures.current = true;
    void ensureFeatures();
  }, [ensureFeatures]);

  const handleRefreshed = useOrgStore((s) => s.replaceLink);

  const handleOpen = useCallback(
    async (link: Link) => {
      try {
        await openUrl(link.url);
      } catch (error) {
        console.error("Failed to open link", error);
        toast.error("Couldn't open the link.");
        return;
      }
      try {
        await recordVisitInDb(link.id);
        await loadLinks();
      } catch (error) {
        console.error("Failed to record visit", error);
        toast.error("Couldn't update your visit history.");
      }
    },
    [loadLinks]
  );

  const handleDrop = async (event: DragEvent<HTMLElement>) => {
    if (isEditable(event.target)) return;
    event.preventDefault();
    const data = event.dataTransfer.getData("text/uri-list") || event.dataTransfer.getData("text/plain");
    const url = data.split(/\r?\n/).map((line) => line.trim()).find((line) => line && !line.startsWith("#"));
    if (!url || !/^https?:\/\//i.test(url) || !URL.canParse(url) || new URL(url).hostname.endsWith("localhost")) return;
    
    const toastId = `save-${Date.now()}`;
    toast("Saving link & capturing screenshot...", { 
      id: toastId, 
      duration: Infinity,
      cancel: {
        label: "Close",
        onClick: () => toast.dismiss(toastId),
      },
    });

    try {
      const { saved } = await saveLinkToDb(url);
      toast.success(saved ? "Link saved successfully!" : "Already in your library", { 
        id: toastId,
        duration: 3000,
      });
      await loadLinks();
    } catch (error) {
      console.error("Failed to save dropped link", error);
      toast.error("Couldn't save the link.", { id: toastId });
    }
  };

  useEffect(() => {
    // Restore the in-app Ctrl+K / Cmd+K shortcut
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isQuickAddShortcut(event)) return;
      event.preventDefault();
      setIsDialogOpen((open) => !open);
    };
    window.addEventListener("keydown", handleKeyDown);

    void applyPrefs();
    const offerToSave = (url: string) => {
      const save = async () => {
        const toastId = `save-${Date.now()}`;
        toast("Saving link & capturing screenshot...", { 
          id: toastId, 
          duration: Infinity,
          cancel: {
            label: "Close",
            onClick: () => toast.dismiss(toastId),
          },
        });
        
        try {
          const { saved } = await saveLinkToDb(url);
          toast.success(saved ? "Link saved successfully!" : "Already in your library", { 
            id: toastId,
            duration: 3000,
          });
          await loadLinks();
        } catch (error) {
          console.error("Failed to save link", error);
          toast.error("Couldn't save the link.", { id: toastId });
        }
      };
      
      toast(`New link detected from ${new URL(url).hostname}. Save to CaizLink?`, {
        id: "clipboard",
        // In the background, keep the toast until the user comes back to it.
        duration: document.hasFocus() ? 10000 : Infinity,
        closeButton: true,
        action: { label: "Save", onClick: () => void save() },
      });
    };
    const listeners = [
      listen("links-changed", () => void loadLinks()),
      onReminderDue((link) => {
        toast(`Reminder: ${link.custom_title || link.title || link.url}`, { duration: Infinity, closeButton: true });
        void loadLinks();
      }),
      listen("quick-add", () => setIsDialogOpen(true)),
      onClipboardDetected(offerToSave),
    ];
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      listeners.forEach((l) => void l.then((stop) => stop()));
    };
  }, [loadLinks]);

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("caiz-theme", next ? "dark" : "light");
  };

  return (
    <MotionConfig reducedMotion="user">
      <Toaster
        theme={isDark ? "dark" : "light"}
        position="bottom-right"
        toastOptions={{
          className: "!border-border !bg-popover !text-popover-foreground",
        }}
      />
      <DownloadProgress open={isDownloading} onCancel={cancel} />
      <QuickAddDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSaved={loadLinks}
      >
        <SidebarProvider>
          <AppSidebar
            stats={stats}
            links={links}
            isDark={isDark}
            onToggleTheme={toggleTheme}
            onNewLink={() => setIsDialogOpen(true)}
          />

          <SidebarInset className="min-w-0">
            <main aria-busy={isLoadingLinks} onDragOver={(e) => { if (!isEditable(e.target)) e.preventDefault(); }} onDrop={(e) => void handleDrop(e)} className={`flex min-w-0 flex-1 flex-col p-3 ${selected.length > 0 ? "pb-24" : ""}`}>
              <ReopenSidebar />
              {isLoadingLinks ? (
                <div role="status" className="grid grid-cols-[repeat(auto-fill,minmax(min(18rem,100%),1fr))] gap-2">
                  <span className="sr-only">Loading links</span>
                  <Skeleton className="h-72 rounded-xl" />
                  <Skeleton className="h-72 rounded-xl" />
                </div>
              ) : hasLoadError && links.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-3">
                  <p className="text-sm text-muted-foreground">Your links couldn't be loaded.</p>
                  <Button variant="outline" onClick={() => void loadLinks()} aria-label="Try loading links again">
                    Try again
                  </Button>
                </div>
              ) : activeView === "dashboard" ? (
                <Dashboard links={links} stats={stats} actions={{ onDelete: loadLinks, onOpen: handleOpen, onRefreshed: handleRefreshed, ensureFeatures }} />
              ) : activeView === "settings" ? (
                <SettingsView />
              ) : activeView === "guide" ? (
                <UserGuide />
              ) : activeView === "import" ? (
                <ImportExport />
              ) : activeView === "smart" && activeSmartId === null ? (
                <SmartCollections />
              ) : !linkView ? (
                <EmptyState icon={Wrench} title="Not available yet" description="This view arrives in a later update." />
              ) : links.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-4">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
                    <Sparkles className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
                  </div>
                  <div className="text-center space-y-1.5">
                    <h1 className="text-lg font-semibold tracking-tight">
                      Your library is empty
                    </h1>
                    <p className="max-w-xs text-sm text-muted-foreground leading-relaxed">
                      Paste any URL and CaizLink will fetch its title, description,
                      and a screenshot automatically.
                    </p>
                  </div>
                  <DialogTrigger asChild>
                    <Button className="gap-2" aria-label="Add your first link">
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Add your first link
                    </Button>
                  </DialogTrigger>
                </div>
              ) : viewLinks.length === 0 ? (
                <EmptyState icon={linkView.icon} title={`Nothing in ${heading}`} description={linkView.empty} />
              ) : (
                <>
                  <h1 className="mb-3 text-lg font-semibold tracking-tight">{heading}</h1>
                  <FilterBar />
                  {filteredLinks.length === 0 ? (
                    <EmptyState
                      icon={Search}
                      title="No links match"
                      description="Try adjusting your search or filters."
                    >
                      <Button variant="outline" onClick={() => { setSearchQuery(""); clearFilters(); }} aria-label="Clear search and filters">
                        Clear search and filters
                      </Button>
                    </EmptyState>
                  ) : (
                    <ul className={viewMode === "grid" ? "grid grid-cols-[repeat(auto-fill,minmax(min(18rem,100%),1fr))] gap-2" : "flex flex-col gap-1"}>
                      {filteredLinks.map((link) => (
                        <Item key={link.id} link={link} onDelete={loadLinks} onOpen={handleOpen} onRefreshed={handleRefreshed} ensureFeatures={ensureFeatures} />
                      ))}
                    </ul>
                  )}
                </>
              )}
            </main>
          </SidebarInset>
        </SidebarProvider>
      </QuickAddDialog>
      <BulkToolbar selected={selected} />
    </MotionConfig>
  );
}