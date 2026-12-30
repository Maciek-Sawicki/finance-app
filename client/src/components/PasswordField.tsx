import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type PasswordFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Tells password managers whether to fill in or to suggest a password. */
  autoComplete: "current-password" | "new-password";
  hint?: string;
  error?: string;
  required?: boolean;
  minLength?: number;
};

/** A password that can be shown, so it doesn't have to be typed twice. */
export function PasswordField({ id, label, value, onChange, autoComplete, hint, error, required, minLength }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const note = error ?? hint;
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          className="pr-10"
          required={required}
          minLength={minLength}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={note && `${id}-note`}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute inset-y-0 right-0 text-muted-foreground"
          aria-label={`Show ${label.toLowerCase()}`}
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </Button>
      </div>
      {note && (
        <p id={`${id}-note`} role={error ? "alert" : undefined} className={error ? "mt-1 text-sm text-destructive" : "mt-1 text-sm text-muted-foreground"}>
          {note}
        </p>
      )}
    </div>
  );
}
