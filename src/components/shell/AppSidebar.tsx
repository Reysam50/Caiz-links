import { Archive, ArrowDownUp, BookOpen, ChevronDown, Sparkles, Clock, Folder, Hash, History, House, Link2, Moon, Pin, Plus, Search, Settings, Star, Sun, Unlink, X, type LucideIcon } from "lucide-react";
import { Collapsible } from "radix-ui";
import type { ReactNode } from "react";

import { CollectionSection, TagSection } from "@/components/shell/OrgSections";
import { Button } from "@/components/ui/button";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarHeader, SidebarInput, SidebarMenu, SidebarMenuBadge, SidebarMenuButton,
  SidebarMenuItem, SidebarTrigger, useSidebar,
} from "@/components/ui/sidebar";
import type { Link, Stats } from "@/lib/db";
import { quickAddShortcutLabel } from "@/lib/platform";
import { RECENT_LIMIT } from "@/lib/views";
import { useOrgStore } from "@/stores/orgStore";
import { useUiStore, type ActiveView } from "@/stores/uiStore";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface AppSidebarProps {
  stats: Stats;
  links: Link[];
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

export function AppSidebar({ stats, links, isDark, onToggleTheme, onNewLink }: AppSidebarProps) {
  const { activeView, searchQuery, setView, setSearchQuery } = useUiStore();
  const { setOpenMobile } = useSidebar();
  const smart = useOrgStore((s) => s.smart);
  const { activeSmartId, openSmart } = useUiStore();

  const navigate = (view: ActiveView) => {
    setView(view);
    setOpenMobile(false);
  };

  // Shared class for all nav buttons to ensure consistent "Anti-Merge" styling
  // Active: Primary color tint + bold text
  // Hover: Subtle muted background
  const navButtonClass = "focus-visible:ring-2 data-[active=true]:bg-primary/10 data-[active=true]:text-primary data-[active=true]:font-medium hover:bg-muted/50";

  const library: { view: ActiveView; label: string; icon: LucideIcon; count?: number }[] = [
    { view: "dashboard", label: "Dashboard", icon: House },
    { view: "library", label: "Links", icon: Link2, count: stats.links },
    { view: "pinned", label: "Pinned", icon: Pin, count: stats.pinned },
    { view: "favourites", label: "Favourites", icon: Star, count: stats.favourites },
    { view: "recent", label: "Recently Added", icon: Clock, count: Math.min(stats.links, RECENT_LIMIT) },
    { view: "visited", label: "Recently Visited", icon: History, count: stats.visited },
    { view: "broken", label: "Broken Links", icon: Unlink, count: links.filter((l) => l.status === "broken" && !l.is_archived).length },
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
            <Tooltip delayDuration={300}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                  aria-label="Clear search"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </TooltipTrigger>
              <TooltipContent>
                <p>Clear search</p>
              </TooltipContent>
            </Tooltip>
          )}
        </div>
        <div className="flex gap-1">
          <Button size="sm" className="flex-1 focus-visible:ring-2" onClick={onNewLink} title={quickAddShortcutLabel}>
            <Plus aria-hidden="true" />
            New Link
          </Button>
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
                  className={navButtonClass}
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
        
        <SidebarGroup className="py-1">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton 
                isActive={activeView === "smart" && activeSmartId === null} 
                className={navButtonClass} 
                onClick={() => navigate("smart")}
              >
                <Sparkles aria-hidden="true" /><span>Smart Collections</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton 
                isActive={activeView === "import"} 
                className={navButtonClass} 
                onClick={() => navigate("import")}
              >
                <ArrowDownUp aria-hidden="true" /><span>Import & Export</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>

        <Section title="Collections" icon={Folder}>
          <CollectionSection links={links} />
          <SidebarMenu>
            {smart.map((s) => (
              <SidebarMenuItem key={s.id}>
                <SidebarMenuButton 
                  isActive={activeSmartId === s.id} 
                  className={navButtonClass} 
                  onClick={() => { openSmart(s.id); setOpenMobile(false); }}
                >
                  <Sparkles aria-hidden="true" /><span>{s.name}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </Section>
        
        <Section title="Tags" icon={Hash}>
          <TagSection links={links} />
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
        <div className="flex items-center justify-between">
          <SidebarMenuButton 
            className="focus-visible:ring-2" 
            isActive={activeView === "guide"} 
            onClick={() => navigate("guide")}
            aria-label="Open User Guide"
          >
            <BookOpen aria-hidden="true" />
            <span>Guide</span>
          </SidebarMenuButton>
          <Tooltip delayDuration={300}>
            <TooltipTrigger asChild>
              <SidebarTrigger aria-label="Collapse sidebar" />
            </TooltipTrigger>
            <TooltipContent>
              <p>Collapse sidebar</p>
            </TooltipContent>
          </Tooltip>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}