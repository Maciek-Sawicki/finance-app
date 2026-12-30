import { cn } from "@/lib/utils";

type IconPickerProps = { icons: string[]; value: string; onChange: (icon: string) => void };

export function IconPicker({ icons, value, onChange }: IconPickerProps) {
  return (
    <div role="group" aria-label="Icon">
      <p className="text-sm font-medium">Icon</p>
      <div className="mt-1 grid grid-cols-7 gap-1.5 sm:grid-cols-10">
        {/* The saved icon may not be one of those offered here. */}
        {[...new Set([...(value ? [value] : []), ...icons])].sort((a, b) => icons.indexOf(a) - icons.indexOf(b)).map((icon) => (
          <button
            key={icon}
            type="button"
            aria-label={icon}
            aria-pressed={value === icon}
            onClick={() => onChange(icon)}
            className={cn(
              "grid aspect-square place-items-center rounded-lg text-lg transition-[background-color,scale] duration-150 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring active:scale-95",
              value === icon && "bg-accent ring-2 ring-primary"
            )}
          >
            {icon}
          </button>
        ))}
      </div>
    </div>
  );
}
