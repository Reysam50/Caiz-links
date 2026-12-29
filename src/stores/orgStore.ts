import { create } from "zustand";
import type { Collection, Tag } from "@/lib/db";

interface OrgState {
  collections: Collection[];
  tags: Tag[];
  linkTags: Record<number, Tag[]>;
  /** Bumped after any change so App reloads everything. */
  version: number;
  refresh: () => void;
}

export const useOrgStore = create<OrgState>()((set) => ({
  collections: [], tags: [], linkTags: {}, version: 0,
  refresh: () => set((s) => ({ version: s.version + 1 })),
}));
