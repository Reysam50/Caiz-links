import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, RefreshCw } from "lucide-react";
import { getVersion } from "@tauri-apps/api/app";
import { getAutostart, setAutostart } from "@/lib/db";
import { checkNow, install, restart, useUpdater } from "@/hooks/use-updater";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { applyPrefs, usePrefs, type Prefs } from "@/features/settings/prefs";

const ROWS: [keyof Prefs, string][] = [
  ["minimizeToTray", "Minimize to tray on close"],
  ["clipboard", "Monitor clipboard for URLs"],
];

function UpdaterPanel() {
  const updater = useUpdater((state) => state.updater);

  switch (updater.status) {
    case "idle":
    case "checking": {
      const busy = updater.status === "checking";
      const label = busy ? "Checking for updates..." : "Check for Updates";
      return (
        <Button variant="outline" disabled={busy} onClick={() => void checkNow()} aria-label={label}>
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
          {label}
        </Button>
      );
    }
    case "available":
      return (
        <div className="flex items-center justify-between gap-3">
          <p role="status" className="text-sm font-medium text-foreground">Update {updater.version} found</p>
          <Button onClick={() => void install(updater.version)} aria-label={`Install update ${updater.version}`}>
            Install
          </Button>
        </div>
      );
    case "downloading":
    case "installing": {
      const installing = updater.status === "installing";
      const percent = updater.status === "downloading" ? updater.percent : 100;
      const label = installing ? "Installing..." : "Downloading...";
      return (
        <div className="flex flex-col gap-2">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span role="status">{label}</span>
            {percent !== null && <span>{percent}%</span>}
          </div>
          <div
            role="progressbar"
            aria-label={label}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent ?? undefined}
            className="h-2 w-full overflow-hidden rounded-full bg-muted"
          >
            <div
              className={`h-full bg-primary transition-all duration-300 ${installing || percent === null ? "animate-pulse" : ""}`}
              style={{ width: `${percent ?? 100}%` }}
            />
          </div>
        </div>
      );
    }
    case "ready":
      return (
        <div className="flex items-center justify-between gap-3">
          <p role="status" className="text-sm font-medium text-foreground">
            Update {updater.version} {updater.installOnRestart ? "is ready to install" : "installed"}
          </p>
          <Button onClick={() => void restart()} aria-label="Restart App">
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
            Restart App
          </Button>
        </div>
      );
  }
}

export function Settings() {
  const prefs = usePrefs();
  const [startup, setStartup] = useState<boolean | null>(null);
  const [currentVersion, setCurrentVersion] = useState("...");

  useEffect(() => {
    getAutostart().then(setStartup).catch(() => toast.error("Couldn't read the startup setting."));
    getVersion().then(setCurrentVersion).catch(() => setCurrentVersion("Unknown"));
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
    <div className="flex max-w-xl flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Settings</h1>
        <span className="rounded bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
          v{currentVersion}
        </span>
      </div>

      {/* General Settings */}
      <div className="flex flex-col gap-2">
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

      <div className="rounded-lg border bg-card p-4">
        <h2 className="mb-3 text-sm font-medium">Software Updates</h2>
        <UpdaterPanel />
      </div>
    </div>
  );
}
