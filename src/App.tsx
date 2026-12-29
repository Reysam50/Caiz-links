import { SidebarInset, SidebarProvider, SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { DialogTrigger } from "@/components/ui/dialog";
import { QuickAddDialog } from "@/features/quick-add/QuickAddDialog";
import { isQuickAddShortcut } from "@/lib/platform";
import { Archive, Clock, History, Library, Pin, Plus, Search, Settings, Sparkles, Star, Wrench } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { useUiStore } from "@/stores/uiStore";

const NO_STATS: Stats = {
  links: 0, collections: 0, tags: 0, pinned: 0, archived: 0, favourites: 0, visited: 0,
};

const LINK_VIEWS = {
  collections: { title: "Collection", icon: Folder, empty: "Move a link here from its card." },
  tags: { title: "Tag", icon: Hash, empty: "Add this tag to a link from its card." },
  pinned: { title: "Pinned", icon: Pin, empty: "Pinning arrives in a later update." },
  library: { title: "Links", icon: Library, empty: "Links you save appear here." },
  favourites: { title: "Favourites", icon: Star, empty: "Marking favourites arrives in a later update." },
  recent: { title: "Recently Added", icon: Clock, empty: "Links you save appear here." },
  visited: { title: "Recently Visited", icon: History, empty: "Open a link and it appears here." },
  archived: { title: "Archived", icon: Archive, empty: "Archiving arrives in a later update." },
};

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

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isQuickAddShortcut(event)) return;
      event.preventDefault();
      setIsDialogOpen((open) => !open);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const [links, setLinks] = useState<Link[]>([]);
  const [isLoadingLinks, setIsLoadingLinks] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);

  const [stats, setStats] = useState<Stats>(NO_STATS);
  const { activeView, activeCollectionId, activeTagId, searchQuery, setSearchQuery } = useUiStore();
  const { version, linkTags, collections, tags } = useOrgStore();
  const linkView =
    activeView in LINK_VIEWS ? LINK_VIEWS[activeView as keyof typeof LINK_VIEWS] : null;
  const viewLinks = useMemo(() => {
    const base = linksForView(activeView, links);
    if (activeView === "collections") return base.filter((l) => l.collection_id === activeCollectionId);
    if (activeView === "tags") return base.filter((l) => linkTags[l.id]?.some((t) => t.id === activeTagId));
    return base;
  }, [activeView, links, activeCollectionId, activeTagId, linkTags]);
  const heading =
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
      useOrgStore.setState({ collections: nextCollections, tags: nextTags, linkTags });
      setLinks(nextLinks);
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
            <main aria-busy={isLoadingLinks} className="flex min-w-0 flex-1 flex-col p-3">
              <ReopenSidebar />
              {isLoadingLinks ? (
                <div role="status" className="grid grid-cols-[repeat(auto-fill,minmax(min(18rem,100%),1fr))] gap-2">
                  <span className="sr-only">Loading links</span>
                  <Skeleton className="h-72 rounded-xl" />
                  <Skeleton className="h-72 rounded-xl" />
                </div>
              ) : hasLoadError && links.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-3">
                  <p className="text-sm text-muted-foreground">Your links couldn’t be loaded.</p>
                  <Button variant="outline" onClick={() => void loadLinks()}>
                    Try again
                  </Button>
                </div>
              ) : activeView === "dashboard" ? (
                <Dashboard links={links} stats={stats} actions={{ onDelete: loadLinks, onOpen: handleOpen, onRefreshed: handleRefreshed, ensureFeatures }} />
              ) : activeView === "settings" ? (
                <EmptyState icon={Settings} title="Settings" description="There's nothing to configure yet. The theme switch is in the sidebar." />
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
                      Paste any URL and Caiz-links will fetch its title, description,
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
                      <Button variant="outline" onClick={() => { setSearchQuery(""); clearFilters(); }}>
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