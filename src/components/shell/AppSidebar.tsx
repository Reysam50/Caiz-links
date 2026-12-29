import {
  Archive, ChevronDown, Clock, Ellipsis, Folder, FolderPlus, Hash, History, House, Link2,
  Moon, Pin, Plus, Search, Settings, Star, Sun, Tag, X, type LucideIcon,
} from "lucide-react";
import { Collapsible } from "radix-ui";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarHeader, SidebarInput, SidebarMenu, SidebarMenuBadge, SidebarMenuButton,
  SidebarMenuItem, SidebarTrigger, useSidebar,
} from "@/components/ui/sidebar";
import type { Stats } from "@/lib/db";
import { quickAddShortcutLabel } from "@/lib/platform";
import { RECENT_LIMIT } from "@/lib/views";
import { useUiStore, type ActiveView } from "@/stores/uiStore";

interface AppSidebarProps {
  stats: Stats;
  isDark: boolean;
  onToggleTheme: () => void;
  onNewLink: () => void;
}

function Section({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <Collapsible.Root defaultOpen>
      <SidebarGroup className="py-1">
        <SidebarGroupLabel asChild>
          <Collapsible.Trigger className="group/trigger w-full focus-visible:ring-2">
            <Icon className="mr-2" aria-hidden="true" />
            {title}
            <ChevronDown className="ml-auto transition-transform group-data-[state=closed]/trigger:-rotate-90 motion-reduce:transition-none" aria-hidden="true" />
          </Collapsible.Trigger>
        </SidebarGroupLabel>
        <Collapsible.Content>
          <SidebarGroupContent>{children}</SidebarGroupContent>
        </Collapsible.Content>
      </SidebarGroup>
    </Collapsible.Root>
  );
}

export function AppSidebar({ stats, isDark, onToggleTheme, onNewLink }: AppSidebarProps) {
  const { activeView, searchQuery, setView, setSearchQuery } = useUiStore();
  const { setOpenMobile } = useSidebar();

  const navigate = (view: ActiveView) => {
    setView(view);
    setOpenMobile(false);
  };

  const library: { view: ActiveView; label: string; icon: LucideIcon; count?: number }[] = [
    { view: "dashboard", label: "Dashboard", icon: House },
    { view: "library", label: "Links", icon: Link2, count: stats.links },
    { view: "pinned", label: "Pinned", icon: Pin, count: stats.pinned },
    { view: "favourites", label: "Favourites", icon: Star, count: stats.favourites },
    { view: "recent", label: "Recently Added", icon: Clock, count: Math.min(stats.links, RECENT_LIMIT) },
    { view: "visited", label: "Recently Visited", icon: History, count: stats.visited },
    { view: "archived", label: "Archived", icon: Archive, count: stats.archived },
  ];

  return (
    <Sidebar>
      <SidebarHeader className="gap-2 p-2">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <SidebarInput
            type="search"
            className="pl-8 pr-8"
            placeholder="Search for Links"
            aria-label="Search for links"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
              aria-label="Clear search"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="flex gap-1">
          <Button size="sm" className="flex-1 focus-visible:ring-2" onClick={onNewLink} title={quickAddShortcutLabel}>
            <Plus aria-hidden="true" />
            New Link
          </Button>
          {[
            { label: "New collection", icon: FolderPlus },
            { label: "New tag", icon: Tag },
            { label: "More options", icon: Ellipsis },
          ].map(({ label, icon: Icon }) => (
            <Button key={label} variant="secondary" size="icon-sm" disabled aria-label={`${label} (coming later)`}>
              <Icon aria-hidden="true" />
            </Button>
          ))}
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup className="py-1">
          <SidebarMenu>
            {library.map(({ view, label, icon: Icon, count }) => (
              <SidebarMenuItem key={view}>
                <SidebarMenuButton
                  isActive={activeView === view}
                  aria-current={activeView === view ? "page" : undefined}
                  className="focus-visible:ring-2"
                  onClick={() => navigate(view)}
                >
                  <Icon aria-hidden="true" />
                  <span>{label}</span>
                </SidebarMenuButton>
                {count !== undefined && <SidebarMenuBadge>{count}</SidebarMenuBadge>}
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
        <Section title="Collections" icon={Folder}>
          <p className="px-2 py-1 text-xs text-muted-foreground">No collections yet</p>
        </Section>
        <Section title="Tags" icon={Hash}>
          <p className="px-2 py-1 text-xs text-muted-foreground">No tags yet</p>
        </Section>
      </SidebarContent>

      <SidebarFooter className="border-t p-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton className="focus-visible:ring-2" onClick={onToggleTheme}>
              {isDark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
              <span>{isDark ? "Light mode" : "Dark mode"}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              className="focus-visible:ring-2"
              isActive={activeView === "settings"}
              onClick={() => navigate("settings")}
            >
              <Settings aria-hidden="true" />
              <span>Settings</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <SidebarTrigger className="self-end" aria-label="Collapse sidebar" />
      </SidebarFooter>
    </Sidebar>
  );
}