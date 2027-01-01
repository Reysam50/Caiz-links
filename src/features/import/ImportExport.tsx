import { open, save } from "@tauri-apps/plugin-dialog";
import { motion } from "framer-motion";
import { ArchiveRestore, Download } from "lucide-react";
import { useState, type ChangeEvent, type DragEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  exportBackup,
  exportLinks,
  finishBackup,
  importBackup,
  importLinks,
  saveExport,
  type FileFormat,
} from "@/lib/db";
import { cn } from "@/lib/utils";
import { useOrgStore } from "@/stores/orgStore";

const ZIP_FILTERS = [{ name: "Caiz-links backup", extensions: ["zip"] }];
const EXPORT_FORMATS = ["json", "csv"] as const;
const BUTTON_FOCUS = "focus-visible:ring-2 focus-visible:ring-ring";

const FORMATS: Readonly<Record<string, FileFormat>> = { json: "json", csv: "csv", html: "html", htm: "html" };

/** Resolves to a success message, or null when the person cancelled. */
type Task = () => Promise<string | null>;

export function ImportExport() {
  const refresh = useOrgStore((s) => s.refresh);
  const [busy, setBusy] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const run = async (task: Task) => {
    setBusy(true);
    try {
      const message = await task();
      if (message) toast.success(message);
    } catch (error) {
      console.error("Import or export failed", error);
      toast.error(String(error));
    } finally {
      setBusy(false);
    }
  };

  const createBackup: Task = async () => {
    const temporary = await exportBackup();
    let destination: string | null = null;
    try {
      destination = await save({
        title: "Save Caiz-links backup",
        defaultPath: `caiz-links-backup-${new Date().toISOString().slice(0, 10)}.zip`,
        filters: ZIP_FILTERS,
      });
    } finally {
      // Cancelled or failed dialogs must not leave the temporary copy behind.
      if (destination === null) await finishBackup(temporary, null);
    }
    if (destination === null) return null;
    await finishBackup(temporary, destination);
    return `Backup saved to ${destination}`;
  };

  const restoreBackup: Task = async () => {
    const path = await open({ title: "Choose a Caiz-links backup", multiple: false, directory: false, filters: ZIP_FILTERS });
    if (path === null) return null;
    const { added, skipped } = await importBackup(path);
    refresh();
    return `Restored ${added} links, skipped ${skipped}`;
  };

  const load = (file: File | undefined) => {
    if (!file || busy) return;
    const format = FORMATS[file.name.split(".").pop()?.toLowerCase() ?? ""];
    if (!format) {
      toast.error("Choose a .json, .csv or .html file. For a .zip backup, use Restore backup.");
      return;
    }
    void run(async () => {
      const { added, skipped } = await importLinks(format, await file.text());
      refresh();
      return `Imported ${added} links, skipped ${skipped}`;
    });
  };

  const handleDragOver = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setIsDragging(true);
  };

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setIsDragging(false);
    load(event.dataTransfer.files[0]);
  };

  const handleChoose = (event: ChangeEvent<HTMLInputElement>) => {
    load(event.target.files?.[0]);
    event.target.value = "";
  };

  return (
    <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="flex max-w-xl flex-col gap-6">
      <h1 className="text-lg font-semibold tracking-tight">Import &amp; Export</h1>

      <section aria-labelledby="backup-heading" className="flex flex-col gap-3 rounded-xl border bg-card p-4">
        <h2 id="backup-heading" className="text-sm font-medium">Full backup</h2>
        <p className="text-sm text-muted-foreground">
          A ZIP file with your links, collections, tags, smart collections, reminders and images.
          Restoring adds to your library and skips links you already have.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button className={BUTTON_FOCUS} disabled={busy} onClick={() => void run(createBackup)} aria-label="Create a full ZIP backup">
            <Download aria-hidden="true" />
            Create backup
          </Button>
          <Button variant="outline" className={BUTTON_FOCUS} disabled={busy} onClick={() => void run(restoreBackup)} aria-label="Restore from a ZIP backup">
            <ArchiveRestore aria-hidden="true" />
            Restore backup
          </Button>
        </div>
      </section>

      <section aria-labelledby="import-heading" className="flex flex-col gap-3">
        <h2 id="import-heading" className="text-sm font-medium">Import links</h2>
        <label
          onDragOver={handleDragOver}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={cn(
            "grid gap-2 rounded-xl border-2 border-dashed bg-card p-6 text-sm transition-colors focus-within:ring-2 focus-within:ring-ring hover:border-primary/50",
            isDragging ? "border-primary bg-primary/5" : "border-border",
          )}
        >
          Drop a JSON, CSV or bookmarks HTML file here, or choose one.
          <input type="file" accept=".json,.csv,.html,.htm" disabled={busy} onChange={handleChoose} aria-label="Choose a file to import" />
        </label>
      </section>

      <section aria-labelledby="export-heading" className="flex flex-col gap-3">
        <h2 id="export-heading" className="text-sm font-medium">Export links only</h2>
        <div className="flex gap-2">
          {EXPORT_FORMATS.map((format) => (
            <Button
              key={format}
              variant="outline"
              className={BUTTON_FOCUS}
              disabled={busy}
              aria-label={`Export links as ${format.toUpperCase()}`}
              onClick={() => void run(async () => `Saved to ${await saveExport(format, await exportLinks(format))}`)}
            >
              Export as {format.toUpperCase()}
            </Button>
          ))}
        </div>
      </section>
    </motion.div>
  );
}
