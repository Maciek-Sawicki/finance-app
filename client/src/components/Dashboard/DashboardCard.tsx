import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** undefined = still loading, null = failed to load. */
export type Loadable<T> = T | null | undefined;

type DashboardCardProps<T> = {
  title: string;
  link?: { to: string; label: string };
  data: Loadable<T>;
  skeleton: ReactNode;
  onRetry: () => void;
  className?: string;
  children: (data: T) => ReactNode;
};

export function DashboardCard<T>({ title, link, data, skeleton, onRetry, className, children }: DashboardCardProps<T>) {
  return (
    <Card className={cn("flex min-w-0 flex-col p-5", className)} aria-busy={data === undefined}>
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {link && (
          <Button variant="link" size="sm" className="h-auto p-0" asChild>
            <Link to={link.to}>{link.label}</Link>
          </Button>
        )}
      </div>
      {data === undefined ? skeleton : data === null ? <LoadError onRetry={onRetry} /> : children(data)}
    </Card>
  );
}

export function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 py-6 text-sm">
      <p>Couldn't load this data.</p>
      <Button variant="outline" size="sm" className="text-foreground" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
