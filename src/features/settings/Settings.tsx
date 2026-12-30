import { useEffect, useState } from "react";
import { toast } from "sonner";
import { getAutostart, setAutostart } from "@/lib/db";
import { Switch } from "@/components/ui/switch";
import { applyPrefs, usePrefs, type Prefs } from "@/features/settings/prefs";

const ROWS: [keyof Prefs, string][] = [
  ["minimizeToTray", "Minimize to tray on close"],
  ["clipboard", "Monitor clipboard for URLs"],
];

export function Settings() {
  const prefs = usePrefs();
  const [startup, setStartup] = useState<boolean | null>(null);

  useEffect(() => {
    getAutostart().then(setStartup).catch(() => toast.error("Couldn't read the startup setting."));
  }, []);

  const toggleStartup = async (enabled: boolean) => {
    try {
      await setAutostart(enabled);
      setStartup(enabled);
    } catch (error) {
      console.error("Failed to change autostart", error);
      toast.error("Couldn't change the startup setting.");
    }
  };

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
      <label className="flex items-center justify-between gap-3 rounded-lg border bg-card p-3 text-sm">
        <span>Launch on startup</span>
        <Switch checked={startup ?? false} disabled={startup === null} onCheckedChange={(on) => void toggleStartup(on)} aria-label="Launch on startup" />
      </label>
    </div>
  );
}