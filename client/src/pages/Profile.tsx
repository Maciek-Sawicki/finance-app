import { useState } from "react";
import { toast } from "sonner";
import { LoadError } from "@/components/Dashboard/DashboardCard";
import { NameDialog } from "@/components/Profile/NameDialog";
import { PasswordDialog } from "@/components/Profile/PasswordDialog";
import { SegmentedControl } from "@/components/SegmentedControl";
import { useTheme } from "@/components/Theme/theme-provider";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { useUserSettings, type UserSettings } from "@/contexts/UserSettingsContext";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import { currencies } from "@/lib/constants";
import { countryConfig } from "@/lib/countryConfig";
import { cn } from "@/lib/utils";

const THEMES = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
] as const;

const currencyNames = new Intl.DisplayNames("en", { type: "currency" });

export default function ProfilePage() {
  const { user } = useAuth();
  const { settings, loading, updateSettings, refreshSettings } = useUserSettings();
  const [dialog, setDialog] = useState<"name" | "password" | null>(null);
  const { theme, setTheme } = useTheme();
  const { formatMoney, locale } = useCurrencyFormatter();

  const save = async (updates: Partial<UserSettings>) => {
    try {
      await updateSettings(updates);
      toast.success("Saved", { id: "settings" });
    } catch (err) {
      console.error("Error saving settings:", err);
      toast.error("Could not save the change. Try again.", { id: "settings" });
    }
  };

  const date = (value: Date) => value.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 md:px-6 md:pb-6">
      <h1 className="text-2xl font-semibold tracking-tight">Profile</h1>

      {user && (
        <Card className="flex flex-wrap items-center gap-4 p-5">
          <Avatar className="size-14 rounded-xl">
            <AvatarFallback className="rounded-xl bg-primary text-lg font-semibold text-primary-foreground">
              {`${user.firstName[0] ?? ""}${user.lastName[0] ?? ""}`.toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-semibold">{user.firstName} {user.lastName}</h2>
            <p className="truncate text-sm text-muted-foreground">{user.email}</p>
            <p className="truncate text-sm text-muted-foreground">
              @{user.username}
              {/* Not part of the sign-in response, only of a page load. */}
              {user.createdAt && ` · Since ${date(new Date(user.createdAt))}`}
            </p>
          </div>
          <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
            <Button variant="outline" onClick={() => setDialog("name")}>Edit name</Button>
            <Button variant="outline" onClick={() => setDialog("password")}>Change password</Button>
          </div>
          <NameDialog open={dialog === "name"} onClose={() => setDialog(null)} />
          <PasswordDialog open={dialog === "password"} onClose={() => setDialog(null)} />
        </Card>
      )}

      <Card className="p-5" aria-busy={loading}>
        <h2 className="mb-4 font-semibold">Preferences</h2>
        {settings ? (
          <div className="space-y-6">
            <div className="grid gap-6 sm:grid-cols-2">
              <div className="min-w-0">
                <Label htmlFor="country">Region</Label>
                <Select value={settings.country ?? ""} onValueChange={(country) => save({ country })}>
                  <SelectTrigger id="country"><SelectValue placeholder="Select region" /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(countryConfig).map(([code, { flag, name }]) => (
                      <SelectItem key={code} value={code}>{flag} {name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="mt-2 text-sm text-muted-foreground">
                  {formatMoney(12345.6, settings.defaultCurrency)} · {date(new Date())}
                </p>
              </div>
              <div className="min-w-0">
                <Label htmlFor="currency">Main currency</Label>
                <Select value={settings.defaultCurrency} onValueChange={(defaultCurrency) => save({ defaultCurrency })}>
                  <SelectTrigger id="currency"><SelectValue placeholder="Select currency" /></SelectTrigger>
                  <SelectContent>
                    {currencies.map(({ code }) => (
                      <SelectItem key={code} value={code}>{code} · {currencyNames.of(code)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="mt-2 text-sm text-muted-foreground">Totals are shown in it.</p>
              </div>
            </div>

            <div>
              <p className="text-sm font-medium">Other currencies</p>
              <p className="mb-2 text-sm text-muted-foreground">Ones you can switch totals to.</p>
              <div role="group" aria-label="Other currencies" className="flex flex-wrap gap-2">
                {currencies
                  .filter(({ code }) => code !== settings.defaultCurrency)
                  .map(({ code }) => {
                    const chosen = settings.favoriteCurrencies;
                    const on = chosen.includes(code);
                    return (
                      <button
                        key={code}
                        type="button"
                        aria-pressed={on}
                        title={currencyNames.of(code)}
                        onClick={() => save({ favoriteCurrencies: on ? chosen.filter((c) => c !== code) : [...chosen, code] })}
                        className={cn(
                          "h-9 rounded-full border px-3 text-sm transition-[color,background-color,scale] duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95",
                          on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent"
                        )}
                      >
                        {code}
                      </button>
                    );
                  })}
              </div>
            </div>

            <div>
              <p className="mb-2 text-sm font-medium">Theme on this device</p>
              <SegmentedControl label="Theme" options={THEMES} value={theme} onChange={setTheme} />
            </div>
          </div>
        ) : loading ? (
          <div className="space-y-6">
            <div className="grid gap-6 sm:grid-cols-2">
              <Skeleton className="h-20" />
              <Skeleton className="h-20" />
            </div>
            <Skeleton className="h-32" />
            <Skeleton className="h-16 w-56" />
          </div>
        ) : (
          <LoadError onRetry={refreshSettings} />
        )}
      </Card>
    </div>
  );
}
