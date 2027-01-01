import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, RefreshCw } from "lucide-react";
import { getVersion } from "@tauri-apps/api/app";
import { create } from "zustand";
import {
  getAutostart, setAutostart, checkForUpdates, installUpdate, restartApp,
  onUpdateProgress, onUpdateInstalling,
} from "@/lib/db";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { applyPrefs, usePrefs, type Prefs } from "@/features/settings/prefs";

const ROWS: [keyof Prefs, string][] = [
  ["minimizeToTray", "Minimize to tray on close"],
  ["clipboard", "Monitor clipboard for URLs"],
];

type UpdaterState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "available"; version: string }
  | { status: "downloading"; version: string; percent: number | null }
  | { status: "installing"; version: string }
  | { status: "ready"; version: string; installOnRestart: boolean };

/** Kept outside the component so leaving Settings doesn't reset a running update. */
const useUpdater = create<{ updater: UpdaterState }>(() => ({ updater: { status: "idle" } }));
const setUpdater = (updater: UpdaterState) => useUpdater.setState({ updater });

async function check() {
  if (useUpdater.getState().updater.status !== "idle") return;
  setUpdater({ status: "checking" });
  try {
    const info = await checkForUpdates();
    if (info) {
      setUpdater({ status: "available", version: info.version });
    } else {
      toast.success("App is up to date");
      setUpdater({ status: "idle" });
    }
  } catch (error) {
    console.error("Update check failed", error);
    toast.error("Couldn't check for updates.");
    setUpdater({ status: "idle" });
  }
}

async function install(version: string) {
  if (useUpdater.getState().updater.status !== "available") return;
  setUpdater({ status: "downloading", version, percent: 0 });
  const stops: (() => void)[] = [];
  try {
    stops.push(await onUpdateProgress((percent) => {
      if (useUpdater.getState().updater.status === "downloading") {
        setUpdater({ status: "downloading", version, percent });
      }
    }));
    stops.push(await onUpdateInstalling(() => setUpdater({ status: "installing", version })));
    const installOnRestart = await installUpdate();
    setUpdater({ status: "ready", version, installOnRestart });
  } catch (error) {
    console.error("Update failed", error);
    toast.error(`Update failed: ${String(error)}`);
    setUpdater({ status: "available", version });
  } finally {
    stops.forEach((stop) => stop());
  }
}

async function restart(version: string, installOnRestart: boolean) {
  if (installOnRestart) setUpdater({ status: "installing", version });
  try {
    await restartApp();
  } catch (error) {
    console.error("Restart failed", error);
    toast.error(`Couldn't restart: ${String(error)}`);
    setUpdater({ status: "ready", version, installOnRestart });
  }
}

function UpdaterPanel() {
  const updater = useUpdater((state) => state.updater);

  switch (updater.status) {
    case "idle":
    case "checking": {
      const busy = updater.status === "checking";
      const label = busy ? "Checking for updates..." : "Check for Updates";
      return (
        <Button variant="outline" disabled={busy} onClick={() => void check()} aria-label={label}>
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
          <Button onClick={() => void restart(updater.version, updater.installOnRestart)} aria-label="Restart App">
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
