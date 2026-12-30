import { useState } from "react";
import { ChevronDownIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import { localDateString, parseLocalDate } from "@/lib/date";

type DateFieldProps = { id: string; label: string; value: string; onChange: (value: string) => void };

/** A labelled calendar picker for a "YYYY-MM-DD" day. */
export function DateField({ id, label, value, onChange }: DateFieldProps) {
  const { locale } = useCurrencyFormatter();
  const [open, setOpen] = useState(false);
  const day = parseLocalDate(value);

  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button id={id} variant="outline" className="w-full justify-between font-normal">
            {day.toLocaleDateString(locale)}
            <ChevronDownIcon />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            captionLayout="dropdown"
            selected={day}
            defaultMonth={day}
            onSelect={(date) => {
              if (date) onChange(localDateString(date));
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}
