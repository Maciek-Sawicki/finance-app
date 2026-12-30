import { useState } from "react";
import { isAxiosError } from "axios";
import { Link } from "react-router-dom";
import { PasswordField } from "@/components/PasswordField";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useAuth } from "@/contexts/AuthContext";
import { countryConfig } from "@/lib/countryConfig";

/** The first supported region among the browser's languages ("pl", "en-GB"). */
const browserCountry = () =>
  navigator.languages.map((language) => new Intl.Locale(language).maximize().region ?? "").find((region) => region in countryConfig) ?? "US";

export default function SignUp() {
  const { signUp } = useAuth();
  const [form, setForm] = useState(() => ({ firstName: "", lastName: "", email: "", username: "", password: "", country: browserCountry() }));
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const set = (change: Partial<typeof form>) => setForm((previous) => ({ ...previous, ...change }));

  const submit = async () => {
    if (sending) return;
    setSending(true);
    setError("");
    try {
      const { password, ...rest } = form;
      const trimmed = Object.fromEntries(Object.entries(rest).map(([key, value]) => [key, value.trim()])) as typeof rest;
      await signUp({ ...trimmed, password }); // signs in too; AuthLayout then opens the app
    } catch (err) {
      const response = isAxiosError(err) ? err.response : undefined;
      setError(
        response?.status === 400 ? response.data.message
        : response?.status === 429 ? "Too many new accounts from here. Try again in an hour."
        : "Could not create the account. Check your connection and try again."
      );
      setSending(false);
    }
  };

  const field = (id: "firstName" | "lastName" | "email" | "username", label: string, props: React.ComponentProps<"input">) => (
    <div className="min-w-0">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} required maxLength={id === "email" ? 254 : 50} value={form[id]} onChange={(e) => set({ [id]: e.target.value })} {...props} />
    </div>
  );

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">Create an account</h1>
      <div className="grid grid-cols-2 gap-3">
        {field("firstName", "First name", { autoComplete: "given-name", autoFocus: true, pattern: ".*\\S.*", title: "Not only spaces" })}
        {field("lastName", "Last name", { autoComplete: "family-name", pattern: ".*\\S.*", title: "Not only spaces" })}
      </div>
      {field("email", "Email", { type: "email", autoComplete: "email" })}
      <div className="grid grid-cols-2 gap-3">
        {field("username", "Username", { autoComplete: "username", autoCapitalize: "none", spellCheck: false, minLength: 3, pattern: "[^\\s@]+", title: "Without spaces or @" })}
        <div className="min-w-0">
          <Label htmlFor="country">Region</Label>
          <Select value={form.country} onValueChange={(country) => set({ country })}>
            <SelectTrigger id="country"><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(countryConfig).map(([code, { flag, name }]) => (
                <SelectItem key={code} value={code}>{flag} {name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <PasswordField
        id="password"
        label="Password"
        autoComplete="new-password"
        required
        minLength={8}
        hint="At least 8 characters."
        value={form.password}
        onChange={(password) => set({ password })}
      />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-full" disabled={sending}>
        {sending && <Spinner />}
        Create account
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Already have an account? <Link to="/signin" className="font-medium text-primary underline-offset-4 hover:underline">Sign in</Link>
      </p>
    </form>
  );
}
