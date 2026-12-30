import { Check, ChevronDown } from "lucide-react";
import { Select } from "radix-ui";
import { Button } from "@/components/ui/button";

export interface SelectOption { value: string; label: string }

interface Props {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
}

/** The FilterBar dropdown as a labelled, full-width form field. */
export function SelectField({ label, value, options, onChange, placeholder }: Props) {
  return (
    <div className="grid min-w-0 gap-1.5 text-sm">
      <span aria-hidden="true">{label}</span>
      <Select.Root value={value} onValueChange={onChange} disabled={options.length === 0}>
        <Select.Trigger asChild>
          <Button type="button" variant="outline" aria-label={label} className="w-full min-w-0 justify-between font-normal text-foreground focus-visible:ring-2">
            <span className="truncate"><Select.Value placeholder={placeholder} /></span>
            <ChevronDown aria-hidden="true" />
          </Button>
        </Select.Trigger>
        <Select.Portal>
          <Select.Content position="popper" sideOffset={4} className="z-50 max-h-60 min-w-(--radix-select-trigger-width) overflow-y-auto rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-md">
            <Select.Viewport>
              {options.map((o) => (
                <Select.Item key={o.value} value={o.value} className="flex cursor-default items-center justify-between gap-3 rounded-md px-2 py-1 outline-none data-highlighted:bg-muted">
                  <Select.ItemText>{o.label}</Select.ItemText>
                  <Select.ItemIndicator><Check className="size-3" aria-hidden="true" /></Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.Viewport>
          </Select.Content>
        </Select.Portal>
      </Select.Root>
    </div>
  );
}
