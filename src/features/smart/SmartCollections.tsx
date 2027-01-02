import { Pencil, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { DialogActions, dialogSurface } from "@/components/shared/dialog-parts";
import { SelectField, type SelectOption } from "@/components/shared/SelectField";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { createSmartCollection, deleteSmartCollection, updateSmartCollection, type SmartCollection } from "@/lib/db";
import { FIELDS, OPS, parseRule, type Rule } from "@/lib/smart";
import { useOrgStore } from "@/stores/orgStore";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const DEFAULT_RULE: Rule = { field: "status", op: "eq", value: "broken" };

function useValueOptions() {
  const { tags, collections } = useOrgStore();
  return (field: Rule["field"]): SelectOption[] =>
    field === "status" ? ["working", "redirected", "broken", "unchecked"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) }))
      : field === "is_favorite" ? [{ value: "true", label: "Yes" }, { value: "false", label: "No" }]
      : (field === "tag" ? tags : collections).map((x) => ({ value: String(x.id), label: x.name }));
}

function RuleFields({ name, rule, onName, onRule }: { name: string; rule: Rule; onName: (name: string) => void; onRule: (rule: Rule) => void }) {
  const options = useValueOptions();
  const textual = rule.field === "tag" || rule.field === "collection";
  const first = (field: Rule["field"]) => options(field)[0]?.value ?? "";

  return (
    <div className="grid gap-3">
      <label className="grid gap-1.5 text-sm">Name
        <Input aria-label="Smart collection name" className="text-foreground" value={name} onChange={(e) => onName(e.target.value)} />
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField label="Field" value={rule.field}
          options={Object.entries(FIELDS).map(([value, label]) => ({ value, label }))}
          onChange={(v) => { const field = v as Rule["field"]; onRule({ field, op: "eq", value: first(field) }); }} />
        <SelectField label="Operator" value={rule.op}
          options={Object.entries(OPS).filter(([v]) => textual || v !== "contains").map(([value, label]) => ({ value, label }))}
          onChange={(v) => {
            const op = v as Rule["op"];
            // Text and picked values aren't interchangeable, so reset only when crossing between them.
            const crossed = (op === "contains") !== (rule.op === "contains");
            onRule({ ...rule, op, value: crossed ? (op === "contains" ? "" : first(rule.field)) : rule.value });
          }} />
        {rule.op === "contains" ? (
          <label className="grid gap-1.5 text-sm">Value
            <Input aria-label="Rule value" className="text-foreground" value={rule.value} onChange={(e) => onRule({ ...rule, value: e.target.value })} />
          </label>
        ) : (
          <SelectField label="Value" value={rule.value} options={options(rule.field)}
            placeholder={options(rule.field).length === 0 ? "None yet" : "Choose"}
            onChange={(value) => onRule({ ...rule, value })} />
        )}
      </div>
    </div>
  );
}

function EditSmartCollection({ collection, onClose }: { collection: SmartCollection; onClose: () => void }) {
  const refresh = useOrgStore((s) => s.refresh);
  const [name, setName] = useState(collection.name);
  const [rule, setRule] = useState<Rule>(() => parseRule(collection.rules) ?? DEFAULT_RULE);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !rule.value) return setError("Enter a name and a value.");
    setBusy(true);
    try {
      await updateSmartCollection(collection.id, name.trim(), JSON.stringify(rule));
      refresh();
      onClose();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className={`${dialogSurface} sm:max-w-lg`}>
        <div className="grid gap-1">
          <DialogTitle>Edit smart collection</DialogTitle>
          <DialogDescription>Links that match this rule are collected automatically.</DialogDescription>
        </div>
        <form onSubmit={(e) => void submit(e)} className="grid gap-4">
          <RuleFields name={name} rule={rule} onName={setName} onRule={setRule} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogActions busy={busy} onCancel={onClose} />
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SmartCollections() {
  const { smart, refresh } = useOrgStore();
  const options = useValueOptions();
  const [name, setName] = useState("");
  const [rule, setRule] = useState<Rule>(DEFAULT_RULE);
  const [editing, setEditing] = useState<SmartCollection | null>(null);
  const [doomed, setDoomed] = useState<SmartCollection | null>(null);

  const summary = (json: string) => {
    const r = parseRule(json);
    if (!r) return "Invalid rule";
    const value = r.op === "contains" ? `“${r.value}”` : options(r.field).find((o) => o.value === r.value)?.label ?? "(deleted)";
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
    <div className="flex w-full max-w-2xl flex-col gap-4">
      <h1 className="text-lg font-semibold tracking-tight">Smart Collections</h1>
      <form onSubmit={submit} aria-label="New smart collection" className="grid gap-4 rounded-xl border border-border bg-card p-4 text-card-foreground">
        <RuleFields name={name} rule={rule} onName={setName} onRule={setRule} />
        <Button type="submit" aria-label="Create smart collection" className="justify-self-end focus-visible:ring-2">Create</Button>
      </form>
      {smart.length === 0 ? (
        <p className="text-sm text-muted-foreground">No smart collections yet. Create one above and it appears here.</p>
      ) : (
        <ul className="grid gap-2">
          {smart.map((s) => (
            <li key={s.id} className="flex items-center gap-2 rounded-xl border border-border bg-card p-3 text-sm text-card-foreground">
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-medium">{s.name}</h2>
                <p className="truncate text-muted-foreground">{summary(s.rules)}</p>
              </div>
              <Tooltip delayDuration={300}>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label={`Edit ${s.name}`} className="focus-visible:ring-2" onClick={() => setEditing(s)}><Pencil aria-hidden="true" /></Button>
                </TooltipTrigger>
                <TooltipContent>
                  <p>Edit smart collection</p>
                </TooltipContent>
              </Tooltip>
              <Tooltip delayDuration={300}>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label={`Delete ${s.name}`} className="focus-visible:ring-2" onClick={() => setDoomed(s)}><Trash2 aria-hidden="true" /></Button>
                </TooltipTrigger>
                <TooltipContent>
                  <p>Delete smart collection</p>
                </TooltipContent>
              </Tooltip>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog name={doomed?.name ?? null} onCancel={() => setDoomed(null)} onConfirm={() => doomed && void run(() => deleteSmartCollection(doomed.id))} />
      {editing && <EditSmartCollection collection={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
