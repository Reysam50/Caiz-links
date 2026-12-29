import { create } from "zustand";

export type ActiveView =
  | "dashboard" | "library" | "pinned" | "favourites" | "recent" | "visited" | "archived"
  | "collections" | "tags" | "health" | "import" | "settings";

const SEARCHABLE: ReadonlySet<ActiveView> = new Set([
  "library", "pinned", "favourites", "recent", "visited", "archived", "collections", "tags",
]);

interface UiState {
  activeView: ActiveView;
  activeCollectionId: number | null;
  activeTagId: number | null;
  searchQuery: string;
  setView: (view: ActiveView) => void;
  openCollection: (id: number) => void;
  openTag: (id: number) => void;
  setSearchQuery: (query: string) => void;
}

export const useUiStore = create<UiState>()((set) => ({
  activeView: "dashboard",
  activeCollectionId: null,
  activeTagId: null,
  searchQuery: "",
  setView: (activeView) =>
    set({ activeView, activeCollectionId: null, activeTagId: null, searchQuery: "" }),
  openCollection: (id) => set({ activeView: "collections", activeCollectionId: id, activeTagId: null }),
  openTag: (id) => set({ activeView: "tags", activeTagId: id, activeCollectionId: null }),
  // Typing from a view that can't be searched jumps to All Links.
  setSearchQuery: (searchQuery) =>
    set((state) => ({
      searchQuery,
      activeView: searchQuery && !SEARCHABLE.has(state.activeView) ? "library" : state.activeView,
    })),
}));
