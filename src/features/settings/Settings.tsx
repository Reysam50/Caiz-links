import { useEffect, useState } from "react";
import { toast } from "sonner";
import { getAutostart, setAutostart, checkForUpdates } from "@/lib/db";
import { Switch } from "@/components/ui/switch";
import { applyPrefs, usePrefs, type Prefs } from "@/features/settings/prefs";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";

const ROWS: [keyof Prefs, string][] = [
  ["minimizeToTray", "Minimize to tray on close"],
  ["clipboard", "Monitor clipboard for URLs"],
];

export function Settings() {
  const prefs = usePrefs();
  const [startup, setStartup] = useState<boolean | null>(null);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);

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

  const handleCheckForUpdates = async () => {
    setIsCheckingUpdate(true);
    try {
      console.log("Checking for updates...");
      const result = await checkForUpdates();
      console.log("Update check result:", result);
      toast.success(result);
    } catch (error) {
      console.error("Update check failed:", error);
      toast.error(`Update check failed: ${String(error)}`);
    } finally {
      setIsCheckingUpdate(false);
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
      <Button
        variant="outline"
        className="mt-4"
        onClick={handleCheckForUpdates}
        disabled={isCheckingUpdate}
      >
        {isCheckingUpdate ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Checking for Updates...
          </>
        ) : (
          "Check for Updates"
        )}
      </Button>
    </div>
  );
}