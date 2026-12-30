"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { BudgetCard, BudgetCardSkeleton } from "@/components/Budgets/BudgetCard";
import { BudgetDialog } from "@/components/Budgets/BudgetDialog";
import { LoadError } from "@/components/Dashboard/DashboardCard";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useBudgets } from "@/hooks/useBudgets";

export default function BudgetsDashboardPage() {
  const { budgets, load } = useBudgets("active");
  const [createOpen, setCreateOpen] = useState(false);

  return (
    <div className="@container mx-auto w-full max-w-7xl md:px-6 md:pb-6" aria-busy={budgets === undefined}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Budgets</h1>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link to="/budgets/all">History</Link>
          </Button>
          <Button variant="outline" onClick={() => setCreateOpen(true)}>
            <Plus /> Add budget
          </Button>
        </div>
      </div>

      {budgets === null ? (
        <Card className="p-6"><LoadError onRetry={load} /></Card>
      ) : budgets?.length === 0 ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">
          No active budgets. Add one to keep an eye on a category.
        </Card>
      ) : (
        <ul className="grid gap-4 @xl:grid-cols-2 @4xl:grid-cols-3">
          {budgets
            ? // Most used first, so the exceeded ones lead.
              [...budgets].sort((a, b) => (b.progress ?? 0) - (a.progress ?? 0)).map((budget) => (
                <li key={budget._id} className="min-w-0 animate-in duration-300 fade-in motion-reduce:animate-none">
                  <BudgetCard budget={budget} onChanged={load} />
                </li>
              ))
            : Array.from({ length: 3 }, (_, i) => <li key={i}><BudgetCardSkeleton /></li>)}
        </ul>
      )}

      <BudgetDialog open={createOpen} onClose={() => setCreateOpen(false)} onSaved={load} />
    </div>
  );
}
