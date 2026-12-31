import { create } from "zustand";

export type ActiveView =
  | "dashboard" | "library" | "pinned" | "favourites" | "recent" | "visited" | "archived" | "broken"
  | "collections" | "tags" | "health" | "import" | "settings" | "smart" | "guide";

export type ViewMode = "grid" | "list" | "compact";
export type SortBy = "created_at" | "title" | "last_visited_at";
export type SortDir = "asc" | "desc";
export type FilterStatus = "working" | "redirected" | "broken" | "unchecked";

const NO_FILTERS = { filterStatus: null, filterCollectionId: null, filterFavorites: false, filterPinned: false };

const SEARCHABLE: ReadonlySet<ActiveView> = new Set([
  "library", "pinned", "favourites", "recent", "visited", "archived", "collections", "tags",
]);

interface UiState {
  activeView: ActiveView;
  activeCollectionId: number | null;
  activeTagId: number | null;
  activeSmartId: number | null;
  openSmart: (id: number) => void;
  searchQuery: string;
  viewMode: ViewMode;
  sortBy: SortBy;
  sortDir: SortDir;
  filterStatus: FilterStatus | null;
  filterCollectionId: number | null;
  filterFavorites: boolean;
  filterPinned: boolean;
  setViewMode: (mode: ViewMode) => void;
  setSort: (sortBy: SortBy, sortDir: SortDir) => void;
  setSortBy: (sortBy: SortBy) => void;
  setSortDir: (sortDir: SortDir) => void;
  setFilterStatus: (status: FilterStatus | null) => void;
  setFilterCollectionId: (id: number | null) => void;
  setFilterFavorites: (on: boolean) => void;
  setFilterPinned: (on: boolean) => void;
  clearFilters: () => void;
  setView: (view: ActiveView) => void;
  openCollection: (id: number) => void;
  openTag: (id: number) => void;
  setSearchQuery: (query: string) => void;
}

export const useUiStore = create<UiState>()((set) => ({
  activeView: "dashboard",
  activeCollectionId: null,
  activeTagId: null,
  activeSmartId: null,
  openSmart: (id) => set({ activeView: "smart", activeSmartId: id, activeCollectionId: null, activeTagId: null, filterCollectionId: null }),
  searchQuery: "",
  viewMode: "grid",
  sortBy: "created_at",
  sortDir: "desc",
  ...NO_FILTERS,
  setViewMode: (viewMode) => set({ viewMode }),
  setSort: (sortBy, sortDir) => set({ sortBy, sortDir }),
  setSortBy: (sortBy) => set({ sortBy }),
  setSortDir: (sortDir) => set({ sortDir }),
  setFilterStatus: (filterStatus) => set({ filterStatus }),
  setFilterCollectionId: (filterCollectionId) => set({ filterCollectionId }),
  setFilterFavorites: (filterFavorites) => set({ filterFavorites }),
  setFilterPinned: (filterPinned) => set({ filterPinned }),
  clearFilters: () => set(NO_FILTERS),
  setView: (activeView) =>
    set((state) => ({
      activeView, activeSmartId: null, activeCollectionId: null, activeTagId: null, searchQuery: "", filterCollectionId: null,
      // Recently Visited starts in visit order; leaving it restores newest first.
      ...(activeView === "visited" ? { sortBy: "last_visited_at", sortDir: "desc" } as const
        : state.activeView === "visited" ? { sortBy: "created_at", sortDir: "desc" } as const : {}),
    })),
  openCollection: (id) => set({ activeSmartId: null, filterCollectionId: null, activeView: "collections", activeCollectionId: id, activeTagId: null }),
  openTag: (id) => set({ activeSmartId: null, filterCollectionId: null, activeView: "tags", activeTagId: id, activeCollectionId: null }),
  // Typing from a view that can't be searched jumps to All Links.
  setSearchQuery: (searchQuery) =>
    set((state) => ({
      searchQuery,
      activeView: searchQuery && !SEARCHABLE.has(state.activeView) && state.activeSmartId === null ? "library" : state.activeView,
    })),
}));
