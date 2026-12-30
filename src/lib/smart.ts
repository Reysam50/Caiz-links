import type { Collection, Link, Tag } from "@/lib/db";

export const FIELDS = { status: "Status", tag: "Tag", collection: "Collection", is_favorite: "Favourite" };
export const OPS = { eq: "is", neq: "is not", contains: "contains" };
export interface Rule { field: keyof typeof FIELDS; op: keyof typeof OPS; value: string }

export function parseRule(json: string): Rule | null {
  try {
    const r = JSON.parse(json) as Partial<Rule>;
    return r.field && r.field in FIELDS && r.op && r.op in OPS && typeof r.value === "string" ? (r as Rule) : null;
  } catch {
    return null;
  }
}

export function matches(link: Link, rule: Rule, tags: Tag[], collections: Collection[]): boolean {
  const found =
    rule.field === "tag" ? tags
      : rule.field === "collection" ? collections.filter((c) => c.id === link.collection_id)
      : [{ id: String(link[rule.field]), name: String(link[rule.field]) }];
  if (rule.op === "contains") return found.some((f) => f.name.toLowerCase().includes(rule.value.toLowerCase()));
  return found.some((f) => String(f.id) === rule.value) === (rule.op === "eq");
}
