import { Button } from "@/components/ui/button";

/** An opaque, bordered panel, so the page behind never shows through a form. */
export const dialogSurface = "rounded-2xl max-h-[90vh] gap-4 overflow-y-auto border border-border bg-card p-5 text-card-foreground shadow-lg sm:max-w-md motion-reduce:animate-none";

export function DialogActions({ busy, onCancel, submitLabel = "Save" }: { busy: boolean; onCancel: () => void; submitLabel?: string }) {
  return (
    <div className="flex justify-end gap-2 pt-1">
      <Button type="button" aria-label="Cancel" variant="ghost" className="focus-visible:ring-2" onClick={onCancel}>Cancel</Button>
      <Button type="submit" aria-label={submitLabel} className="focus-visible:ring-2" disabled={busy}>{submitLabel}</Button>
    </div>
  );
}
