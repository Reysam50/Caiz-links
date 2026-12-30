import { Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createSmartCollection, deleteSmartCollection } from "@/lib/db";
import { FIELDS, OPS, parseRule, type Rule } from "@/lib/smart";
import { useOrgStore } from "@/stores/orgStore";

const select = "h-9 rounded-md border border-border bg-popover px-2 text-sm text-popover-foreground focus-visible:ring-2 focus-visible:ring-ring";

export function SmartCollections() {
  const { smart, tags, collections, refresh } = useOrgStore();
  const [name, setName] = useState("");
  const [rule, setRule] = useState<Rule>({ field: "status", op: "eq", value: "broken" });

  const options = (field: Rule["field"]): [string, string][] =>
    field === "status" ? ["working", "redirected", "broken", "unchecked"].map((s) => [s, s[0].toUpperCase() + s.slice(1)])
      : field === "is_favorite" ? [["true", "Yes"], ["false", "No"]]
      : (field === "tag" ? tags : collections).map((x) => [String(x.id), x.name]);
  const textual = rule.field === "tag" || rule.field === "collection";

  const summary = (json: string) => {
    const r = parseRule(json);
    if (!r) return "Invalid rule";
    const value = r.op === "contains" ? r.value : options(r.field).find(([v]) => v === r.value)?.[1] ?? "(deleted)";
    return `${FIELDS[r.field]} ${OPS[r.op]} ${value}`;
  };

  const run = async (task: () => Promise<unknown>) => {
    try {
      await task();
      refresh();
    } catch (error) {
      toast.error(String(error));
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !rule.value) return void toast.error("Enter a name and a value.");
    void run(async () => { await createSmartCollection(name.trim(), JSON.stringify(rule)); setName(""); });
  };

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <h1 className="text-lg font-semibold">Smart Collections</h1>
      <form onSubmit={submit} className="flex flex-wrap gap-2">
        <Input aria-label="Name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <select aria-label="Field" className={select} value={rule.field}
          onChange={(e) => { const field = e.target.value as Rule["field"]; setRule({ field, op: "eq", value: options(field)[0]?.[0] ?? "" }); }}>
          {Object.entries(FIELDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select aria-label="Operator" className={select} value={rule.op}
          onChange={(e) => { const op = e.target.value as Rule["op"]; setRule({ ...rule, op, value: op === "contains" ? "" : options(rule.field)[0]?.[0] ?? "" }); }}>
          {Object.entries(OPS).filter(([v]) => textual || v !== "contains").map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {rule.op === "contains" ? (
          <Input aria-label="Value" value={rule.value} onChange={(e) => setRule({ ...rule, value: e.target.value })} />
        ) : (
          <select aria-label="Value" className={select} value={rule.value} onChange={(e) => setRule({ ...rule, value: e.target.value })}>
            {options(rule.field).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        )}
        <Button type="submit">Create</Button>
      </form>
      <ul className="grid gap-1">
        {smart.map((s) => (
          <li key={s.id} className="flex items-center justify-between rounded-lg border bg-card p-2 text-sm">
            <span>{s.name} <span className="text-muted-foreground">{summary(s.rules)}</span></span>
            <Button variant="ghost" size="icon-sm" aria-label={`Delete ${s.name}`} className="focus-visible:ring-2" onClick={() => void run(() => deleteSmartCollection(s.id))}><Trash2 aria-hidden="true" /></Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
