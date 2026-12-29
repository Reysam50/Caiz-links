import { Book, Briefcase, Camera, Code, FileText, Folder, Gamepad2, Globe, GraduationCap, Heart, Music, Star, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export const COLORS: Record<string, string> = {
  red: "bg-red-500", orange: "bg-orange-500", amber: "bg-amber-500", green: "bg-green-500", teal: "bg-teal-500",
  blue: "bg-blue-500", indigo: "bg-indigo-500", violet: "bg-violet-500", pink: "bg-pink-500", slate: "bg-slate-500",
};
export const ICONS: Record<string, LucideIcon> = { Folder, Book, Code, Heart, Star, Briefcase, GraduationCap, Music, Gamepad2, Camera, Globe, FileText };

export function Dot({ color }: { color: string | null }) {
  return <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", COLORS[color ?? ""] ?? "bg-muted-foreground")} />;
}

export function ColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  return (
    <fieldset className="flex flex-wrap gap-2">
      <legend className="mb-1 text-sm">Color</legend>
      {Object.entries(COLORS).map(([name, bg]) => (
        <button key={name} type="button" aria-label={name} aria-pressed={value === name} onClick={() => onChange(name)}
          className={cn("size-6 rounded-full focus-visible:ring-2 focus-visible:ring-ring", bg, value === name && "ring-2 ring-foreground")} />
      ))}
    </fieldset>
  );
}
