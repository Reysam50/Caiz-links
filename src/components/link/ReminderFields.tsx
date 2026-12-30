import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface ReminderRow {
  key: string;
  date: string;
  time: string;
  /** The stored reminder this row came from; absent for a new row. */
  saved?: { id: number; date: string; time: string };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Splits a timestamp into the local values the date and time inputs expect. */
export function toParts(iso: string) {
  const d = new Date(iso);
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

export const isChanged = (row: ReminderRow) =>
  !row.saved || row.saved.date !== row.date || row.saved.time !== row.time;

// color-scheme keeps the native picker glyphs visible in the dark theme.
const field = "text-foreground [color-scheme:light] dark:[color-scheme:dark]";

export function ReminderFields({ rows, onChange }: { rows: ReminderRow[]; onChange: (rows: ReminderRow[]) => void }) {
  const edit = (key: string, change: Partial<ReminderRow>) =>
    onChange(rows.map((row) => (row.key === key ? { ...row, ...change } : row)));

  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1.5">Reminders</legend>
      {rows.length === 0 && <p className="text-muted-foreground">No upcoming reminders.</p>}
      {rows.map((row, index) => (
        <div key={row.key} className="flex items-center gap-2">
          <Input type="date" aria-label={`Reminder ${index + 1} date`} className={field} value={row.date} onChange={(e) => edit(row.key, { date: e.target.value })} />
          <Input type="time" aria-label={`Reminder ${index + 1} time`} className={`${field} w-32 shrink-0`} value={row.time} onChange={(e) => edit(row.key, { time: e.target.value })} />
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove reminder ${index + 1}`} className="focus-visible:ring-2" onClick={() => onChange(rows.filter((r) => r.key !== row.key))}>
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" className="justify-self-start focus-visible:ring-2"
        onClick={() => {
          // Start an hour from now, so the new row is already valid.
          const next = toParts(new Date(Date.now() + 60 * 60_000).toISOString());
          onChange([...rows, { key: crypto.randomUUID(), ...next }]);
        }}>
        <Plus aria-hidden="true" />
        Add reminder
      </Button>
    </fieldset>
  );
}
