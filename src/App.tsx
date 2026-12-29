import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DialogTrigger } from "@/components/ui/dialog";
import { QuickAddDialog } from "@/features/quick-add/QuickAddDialog";
import { isQuickAddShortcut, quickAddShortcutLabel } from "@/lib/platform";
import { Separator } from "@/components/ui/separator";
import {
  Bookmark,
  FolderOpen,
  Inbox,
  Link2,
  Moon,
  Plus,
  Search,
  Settings,
  Sparkles,
  Sun,
  Tags,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Toaster, toast } from "sonner";
import { LinkCard } from "@/components/link/LinkCard";
import { DownloadProgress } from "@/components/setup/DownloadProgress";
import { useFeatureDownload } from "@/hooks/use-feature-download";
import { Skeleton } from "@/components/ui/skeleton";
import { getLinksFromDb, type Link } from "@/lib/db";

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

  const [searchQuery, setSearchQuery] = useState("");
  const query = searchQuery.trim().toLowerCase();
  const filteredLinks = useMemo(
    () =>
      links.filter((link) =>
        [link.title, link.url, link.description].some((field) =>
          (field ?? "").toLowerCase().includes(query)
        )
      ),
    [links, query]
  );

  const loadLinks = useCallback(async () => {
    try {
      setLinks(await getLinksFromDb());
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
  }, [loadLinks]);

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

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("caiz-theme", next ? "dark" : "light");
  };

  return (
    <>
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
          <Sidebar>
            <SidebarHeader className="px-4 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
                  <Link2 className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="flex flex-col">
                  <span className="text-sm font-semibold leading-tight tracking-tight">
                    Caiz-links
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Your link library
                  </span>
                </div>
              </div>
            </SidebarHeader>

            <SidebarContent>
              <SidebarGroup>
                <SidebarGroupContent className="px-2">
                  <Button
                    className="w-full justify-start gap-2"
                    size="sm"
                    aria-label="Add a new link"
                    onClick={() => setIsDialogOpen(true)}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Quick Add Link
                    <Badge
                      variant="secondary"
                      className="ml-auto text-[10px] font-normal"
                    >
                      {quickAddShortcutLabel}
                    </Badge>
                  </Button>
                </SidebarGroupContent>
              </SidebarGroup>

              <SidebarGroup>
                <SidebarGroupLabel>Library</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {[
                      { icon: Inbox, label: "Inbox", count: links.length },
                      { icon: FolderOpen, label: "Folders", count: 0 },
                      { icon: Tags, label: "Tags", count: 0 },
                      { icon: Bookmark, label: "Saved", count: 0 },
                    ].map((item) => (
                      <SidebarMenuItem key={item.label}>
                        <SidebarMenuButton tooltip={item.label} aria-label={item.label}>
                          <item.icon className="h-4 w-4" aria-hidden="true" />
                          <span>{item.label}</span>
                          {item.count > 0 && (
                            <Badge
                              variant="secondary"
                              className="ml-auto text-[10px] font-normal"
                            >
                              {item.count}
                            </Badge>
                          )}
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            </SidebarContent>

            <SidebarFooter className="px-2 pb-3">
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    onClick={toggleTheme}
                    aria-label="Toggle dark mode"
                    tooltip={isDark ? "Switch to light mode" : "Switch to dark mode"}
                  >
                    {isDark ? (
                      <Sun className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Moon className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{isDark ? "Light mode" : "Dark mode"}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton aria-label="Open settings" tooltip="Settings">
                    <Settings className="h-4 w-4" aria-hidden="true" />
                    <span>Settings</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarFooter>
          </Sidebar>

          <SidebarInset>
            <header className="flex h-14 items-center gap-3 border-b px-4">
              <SidebarTrigger aria-label="Toggle sidebar" />
              <Separator orientation="vertical" className="h-5" />
              <div className="relative flex-1 max-w-sm">
                <Search
                  className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  placeholder="Search links…"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  aria-label="Search links"
                  className="h-9 w-full rounded-md border border-input bg-transparent pl-9 pr-3 text-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
            </header>

            <main className="flex flex-1 flex-col p-6 md:p-8">
              {isLoadingLinks ? (
                <div role="status" className="grid gap-3 xl:grid-cols-2">
                  <span className="sr-only">Loading links</span>
                  <Skeleton className="h-20 rounded-xl" />
                  <Skeleton className="h-20 rounded-xl" />
                </div>
              ) : hasLoadError && links.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-3">
                  <p className="text-sm text-muted-foreground">Your links couldn’t be loaded.</p>
                  <Button variant="outline" onClick={() => void loadLinks()}>
                    Try again
                  </Button>
                </div>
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
              ) : filteredLinks.length === 0 ? (
                <div role="status" className="flex flex-1 flex-col items-center justify-center gap-4">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
                    <Search className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
                  </div>
                  <div className="space-y-1.5 text-center">
                    <h1 className="text-lg font-semibold tracking-tight">No links match your search</h1>
                    <p className="max-w-xs break-all text-sm text-muted-foreground">
                      Nothing found for “{searchQuery.trim()}”.
                    </p>
                  </div>
                  <Button variant="outline" onClick={() => setSearchQuery("")}>
                    Clear search
                  </Button>
                </div>
              ) : (
                <>
                  <h1 className="mb-4 text-lg font-semibold tracking-tight">Library</h1>
                  <ul className="grid gap-3 xl:grid-cols-2">
                    {filteredLinks.map((link) => (
                      <LinkCard
                        key={link.id}
                        link={link}
                        onDelete={loadLinks}
                        onRefreshed={handleRefreshed}
                        ensureFeatures={ensureFeatures}
                      />
                    ))}
                  </ul>
                </>
              )}
            </main>
          </SidebarInset>
        </SidebarProvider>
      </QuickAddDialog>
    </>
  );
}