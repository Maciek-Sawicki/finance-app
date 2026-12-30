import { CircleDollarSign } from "lucide-react";
import { Navigate, Outlet } from "react-router-dom";
import { GlassCard } from "@/components/Auth/GlassCard";
import { useAuth } from "@/contexts/AuthContext";

/** Around sign-in and sign-up; anyone signed in goes on to the app. */
export function AuthLayout() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) return <Navigate to="/" replace />;

  return (
    <div className="grid min-h-svh max-lg:content-start lg:grid-cols-2">
      {/* Always dark, like the dashboard's balance: the gradient carries the text in both themes. */}
      <div className="dark relative isolate m-3 min-h-24 overflow-hidden rounded-2xl border bg-background p-6 text-foreground max-lg:mb-0 lg:sticky lg:top-3 lg:h-[calc(100svh-1.5rem)] lg:p-10">
        <div aria-hidden className="absolute inset-0 -z-20 bg-brand-gradient" />
        <GlassCard className="absolute inset-0 -z-10 size-full max-lg:hidden" />
        <p className="flex items-center gap-2 text-lg font-semibold">
          <CircleDollarSign aria-hidden className="size-6" />
          Cashora
        </p>
      </div>
      <main className="flex items-center justify-center p-6 max-lg:items-start md:p-10">
        <div className="w-full max-w-sm animate-in duration-300 fade-in">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
