import { useEffect } from "react";
import { toast } from "sonner";
import { create } from "zustand";
import {
  checkForUpdates, getUpdateStatus, installUpdate, onUpdateReady, onUpdateStatus,
  prepareRestart, restartApp, sendSystemNotification, type UpdateStatus,
} from "@/lib/db";

export type UpdaterState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "available"; version: string }
  | UpdateStatus;

/** Shared by the background updater and the Settings page. */
export const useUpdater = create<{ updater: UpdaterState }>(() => ({ updater: { status: "idle" } }));
const current = () => useUpdater.getState().updater;
const setUpdater = (updater: UpdaterState) => useUpdater.setState({ updater });

export async function checkNow() {
  if (current().status !== "idle") return;
  setUpdater({ status: "checking" });
  try {
    const info = await checkForUpdates();
    // A background download may have taken over while this was waiting.
    if (current().status !== "checking") return;
    if (info) {
      setUpdater({ status: "available", version: info.version });
    } else {
      toast.success("App is up to date");
      setUpdater({ status: "idle" });
    }
  } catch (error) {
    console.error("Update check failed", error);
    toast.error("Couldn't check for updates.");
    if (current().status === "checking") setUpdater({ status: "idle" });
  }
}

export async function install(version: string) {
  if (current().status !== "available") return;
  setUpdater({ status: "downloading", version, percent: 0 });
  try {
    await installUpdate();
  } catch (error) {
    console.error("Update failed", error);
    toast.error(`Update failed: ${String(error)}`);
    setUpdater({ status: "available", version });
  }
}

export async function restart() {
  const before = current();
  if (before.status !== "ready") return;
  if (before.installOnRestart) setUpdater({ status: "installing", version: before.version });
  try {
    await prepareRestart();
    await restartApp();
  } catch (error) {
    console.error("Restart failed", error);
    toast.error(`Couldn't restart: ${String(error)}`);
    setUpdater(before);
  }
}

// Module level, so Strict Mode's double effect can't announce a version twice.
let announced: string | null = null;

function announce(version: string) {
  if (announced === version) return;
  announced = version;
  toast(`Update ${version} is ready`, {
    id: "update-ready",
    duration: Infinity,
    closeButton: true,
    action: { label: "Restart", onClick: () => void restart() },
  });
  // Desktop notifications can't carry buttons, so the text says where to restart.
  sendSystemNotification("Update ready", `Open Caiz Links and click Restart to finish updating to ${version}.`)
    .catch((error: unknown) => console.error("Couldn't show the update notification", error));
}

function apply(status: UpdateStatus | null) {
  if (status) return setUpdater(status);
  // A cleared status means a download or install failed.
  const now = current();
  if (now.status === "downloading" || now.status === "installing") setUpdater({ status: "idle" });
}

/** Call once, in App. */
export function useUpdateListener() {
  useEffect(() => {
    let disposed = false;
    const listeners = [onUpdateStatus(apply), onUpdateReady(announce)];
    // Catches an update that became ready before the page was listening.
    Promise.all(listeners)
      .then(getUpdateStatus)
      .then((status) => {
        if (disposed || !status) return;
        apply(status);
        if (status.status === "ready") announce(status.version);
      })
      .catch((error: unknown) => console.error("Couldn't follow updates", error));
    return () => {
      disposed = true;
      listeners.forEach((listener) => void listener.then((stop) => stop()));
    };
  }, []);
}
