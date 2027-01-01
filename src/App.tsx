import { SidebarInset, SidebarProvider, SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { DialogTrigger } from "@/components/ui/dialog";
import { QuickAddDialog } from "@/features/quick-add/QuickAddDialog";
import { Archive, Clock, History, Library, Pin, Plus, Search, Sparkles, Star, Unlink, Wrench } from "lucide-react";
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
import { getCollectionsFromDb, getTagsFromDb, getAllLinkTagsFromDb, getLinksFromDb, getStatsFromDb, recordVisitInDb, type Link, type Stats, type Tag } from "@/lib/db";
import { MotionConfig } from "framer-motion";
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

const NO_STATS: Stats = {
  links: 0, collections: 0, tags: 0, pinned: 0, archived: 0, favourites: 0, visited: 0,
};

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

export default function App() {
  const [isDark, setIsDark] = useState(
    () => document.documentElement.classList.contains("dark")
  );

  const [isDialogOpen, setIsDialogOpen] = useState(false);

  const [allLinks, setLinks] = useState<Link[]>([]);
  const [isLoadingLinks, setIsLoadingLinks] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);

  const [storedStats, setStats] = useState<Stats>(NO_STATS);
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
    const base = linksForView(activeView, links);
    if (activeView === "collections") return base.filter((l) => l.collection_id === activeCollectionId);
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
  const Item = viewMode === "list" ? LinkListRow : viewMode === "compact" ? LinkCompactRow : LinkCard;

  const loadLinks = useCallback(async () => {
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
      useOrgStore.setState({ smart: await getSmartCollections(), reminders });
      useOrgStore.setState({ collections: nextCollections, tags: nextTags, linkTags });
      setLinks(nextLinks);
      forgetDeleted(nextLinks);
      setStats(nextStats);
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

  const handleRefreshed = useCallback((updated: Link) => {
    setLinks((current) =>
      current.map((link) => (link.id === updated.id ? updated : link))
    );
  }, []);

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
            <main aria-busy={isLoadingLinks} onDragOver={(e) => { if (!isEditable(e.target)) e.preventDefault(); }} onDrop={(e) => void handleDrop(e)} className="flex min-w-0 flex-1 flex-col p-3">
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
    </MotionConfig>
  );
}