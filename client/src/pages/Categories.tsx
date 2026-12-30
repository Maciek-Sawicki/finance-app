"use client";

import { useState } from "react";
import { Plus, Star } from "lucide-react";
import { CategoryActions } from "@/components/Categories/CategoryActions";
import { CategoryDialog } from "@/components/Categories/CategoryDialog";
import { LoadError } from "@/components/Dashboard/DashboardCard";
import { TransactionRowsSkeleton } from "@/components/Transactions/TransactionRow";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useCategories } from "@/contexts/CategoriesContext";

// "Transfer" categories are left out: the app creates and uses them itself.
const GROUPS = [
  { type: "expense", title: "Expenses" },
  { type: "income", title: "Income" },
] as const;

export default function Categories() {
  const { categories, loadable, refreshCategories } = useCategories();
  const [createOpen, setCreateOpen] = useState(false);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 md:px-6 md:pb-6" aria-busy={loadable === undefined}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Manage categories</h1>
        <Button variant="outline" onClick={() => setCreateOpen(true)}>
          <Plus /> Add category
        </Button>
      </div>

      {loadable === null ? (
        <Card className="p-6"><LoadError onRetry={refreshCategories} /></Card>
      ) : (
        GROUPS.map(({ type, title }) => {
          const items = categories
            .filter((c) => c.type === type)
            .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.name.localeCompare(b.name));
          return (
            <section key={type}>
              <h2 className="mb-2 font-semibold">{title}</h2>
              <Card className="px-5 py-1">
                {loadable === undefined ? (
                  <TransactionRowsSkeleton rows={4} />
                ) : items.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">No categories yet</p>
                ) : (
                  <ul className="divide-y">
                    {items.map((category) => (
                      <li key={category._id} className="flex items-center gap-3 py-2 text-sm">
                        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-base">
                          {category.icon || "❔"}
                        </span>
                        <span className="min-w-0 truncate font-medium">{category.name}</span>
                        {category.favorite && <Star role="img" aria-label="Favorite" className="size-4 shrink-0 fill-primary text-primary" />}
                        <span className="ml-auto"><CategoryActions category={category} /></span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </section>
          );
        })
      )}

      <CategoryDialog open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}
