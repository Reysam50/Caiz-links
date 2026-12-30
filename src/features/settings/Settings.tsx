import { Switch } from "@/components/ui/switch";
import { applyPrefs, usePrefs, type Prefs } from "@/features/settings/prefs";

const ROWS: [keyof Prefs, string][] = [
  ["minimizeToTray", "Minimize to tray on close"],
  ["shortcut", "Enable global shortcut (Ctrl/Cmd+Shift+Space)"],
  ["clipboard", "Monitor clipboard for URLs"],
];

export function Settings() {
  const prefs = usePrefs();
  return (
    <div className="flex max-w-xl flex-col gap-2">
      <h1 className="text-lg font-semibold">Settings</h1>
      {ROWS.map(([key, label]) => (
        <label key={key} className="flex items-center justify-between gap-3 rounded-lg border bg-card p-3 text-sm">
          <span>{label}</span>
          <Switch
            checked={prefs[key]}
            onCheckedChange={(checked) => void applyPrefs({ [key]: checked })}
            aria-label={label}
          />
        </label>
      ))}
    </div>
  );
}