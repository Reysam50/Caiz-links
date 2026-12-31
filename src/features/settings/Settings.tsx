import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, RefreshCw } from "lucide-react";
import { listen } from "@tauri-apps/api/event";
import { getAutostart, setAutostart, checkForUpdates, installUpdate, restartApp } from "@/lib/db";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { applyPrefs, usePrefs, type Prefs } from "@/features/settings/prefs";
import { Progress } from "@/components/ui/progress"; // Assuming you have a Progress component, if not, use a simple div bar below

const ROWS: [keyof Prefs, string][] = [
  ["minimizeToTray", "Minimize to tray on close"],
  ["clipboard", "Monitor clipboard for URLs"],
];

type UpdateStatus = "idle" | "checking" | "available" | "downloading" | "installed" | "error";

export function Settings() {
  const prefs = usePrefs();
  const [startup, setStartup] = useState<boolean | null>(null);
  
  // Updater State
  const [status, setStatus] = useState<UpdateStatus>("idle");
  const [updateInfo, setUpdateInfo] = useState<{ version: string; notes: string } | null>(null);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    getAutostart().then(setStartup).catch(() => toast.error("Couldn't read the startup setting."));
    
    // Listen for progress events from Rust
    const unlisten = listen<number>("updater-progress", (event) => {
      setProgress(Math.round(event.payload));
    });

    return () => {
      unlisten.then((fn) => fn());
    };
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

  const handleCheck = async () => {
    setStatus("checking");
    setProgress(0);
    try {
      const info = await checkForUpdates();
      if (info) {
        setUpdateInfo(info);
        setStatus("available");
      } else {
        toast.success("You are already on the latest version!");
        setStatus("idle");
      }
    } catch (error) {
      toast.error(String(error));
      setStatus("error");
    }
  };

  const handleInstall = async () => {
    setStatus("downloading");
    setProgress(0);
    try {
      await installUpdate();
      setStatus("installed");
    } catch (error) {
      toast.error(`Update failed: ${String(error)}`);
      setStatus("available"); // Revert to available so they can try again
    }
  };

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <h1 className="text-lg font-semibold">Settings</h1>
      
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

      {/* Updater Section */}
      <div className="rounded-lg border bg-card p-4">
        <h2 className="mb-3 text-sm font-medium">Software Updates</h2>
        
        {status === "idle" && (
          <Button variant="outline" onClick={handleCheck}>Check for Updates</Button>
        )}

        {status === "checking" && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Checking for updates...
          </div>
        )}

        {status === "available" && updateInfo && (
          <div className="flex flex-col gap-3">
            <div>
              <p className="text-sm font-medium text-foreground">Version {updateInfo.version} is available!</p>
              <p className="mt-1 text-xs text-muted-foreground whitespace-pre-wrap">{updateInfo.notes}</p>
            </div>
            <Button onClick={handleInstall} className="w-full sm:w-auto">
              <DownloadIcon className="mr-2 h-4 w-4" />
              Download & Install
            </Button>
          </div>
        )}

        {status === "downloading" && (
          <div className="flex flex-col gap-2">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Downloading update...</span>
              <span>{progress}%</span>
            </div>
            {/* Simple Progress Bar */}
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div 
                className="h-full bg-primary transition-all duration-300 ease-out" 
                style={{ width: `${progress}%` }} 
              />
            </div>
          </div>
        )}

        {status === "installed" && (
          <div className="flex flex-col gap-3">
            <p className="text-sm font-medium text-foreground">Update installed successfully!</p>
            <Button onClick={() => restartApp()} variant="default">
              <RefreshCw className="mr-2 h-4 w-4" />
              Restart App
            </Button>
          </div>
        )}

        {status === "error" && (
          <Button variant="outline" onClick={handleCheck}>Try Again</Button>
        )}
      </div>
    </div>
  );
}

// Simple icon component for the download button
function DownloadIcon({ className }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" x2="12" y1="15" y2="3" />
    </svg>
  );
}