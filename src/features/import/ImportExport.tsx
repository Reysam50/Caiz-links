import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { exportLinks, importLinks, saveExport, type FileFormat } from "@/lib/db";
import { useOrgStore } from "@/stores/orgStore";
import { cn } from "@/lib/utils";

export function ImportExport() {
  const refresh = useOrgStore((s) => s.refresh);
  const [busy, setBusy] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const run = async (task: () => Promise<string>) => {
    setBusy(true);
    try {
      toast.success(await task());
    } catch (error) {
      toast.error(String(error));
    } finally {
      setBusy(false);
    }
  };

  const load = (file: File | undefined) => {
    if (!file || busy) return;
    const extension = file.name.split(".").pop()?.toLowerCase();
    const format: FileFormat | null = extension === "json" || extension === "csv" ? extension : extension === "html" || extension === "htm" ? "html" : null;
    if (!format) return void toast.error("Choose a .json, .csv or .html file.");
    void run(async () => {
      const { added, skipped } = await importLinks(format, await file.text());
      refresh();
      return `Imported ${added} links, skipped ${skipped}`;
    });
  };

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <h1 className="text-lg font-semibold">Import &amp; Export</h1>
      <h2 className="text-sm font-medium">Import</h2>
      <label
        onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => { e.preventDefault(); setIsDragging(false); load(e.dataTransfer.files[0]); }}
        className={cn(
          "grid gap-2 rounded-xl border-2 border-dashed bg-card p-6 text-sm transition-colors",
          isDragging ? "border-primary bg-primary/5" : "border-border"
        )}
      >
        Drop a JSON, CSV or bookmarks HTML file here, or choose one.
        <input type="file" accept=".json,.csv,.html,.htm" disabled={busy} onChange={(e) => { load(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      <h2 className="text-sm font-medium">Export</h2>
      <div className="flex gap-2">
        {(["json", "csv"] as const).map((format) => (
          <Button key={format} variant="outline" disabled={busy} onClick={() => void run(async () => `Saved to ${await saveExport(format, await exportLinks(format))}`)}>
            Export as {format.toUpperCase()}
          </Button>
        ))}
      </div>
    </div>
  );
}