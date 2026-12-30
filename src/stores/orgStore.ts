import { create } from "zustand";
import type { Collection, SmartCollection, Tag } from "@/lib/db";

interface OrgState {
  collections: Collection[];
  tags: Tag[];
  smart: SmartCollection[];
  linkTags: Record<number, Tag[]>;
  /** Pending reminder times per link id, soonest first. */
  reminders: Record<number, string[]>;
  /** Bumped after any change so App reloads everything. */
  version: number;
  refresh: () => void;
}

export const useOrgStore = create<OrgState>()((set) => ({
  collections: [], tags: [], smart: [], linkTags: {}, reminders: {}, version: 0,
  refresh: () => set((s) => ({ version: s.version + 1 })),
}));
