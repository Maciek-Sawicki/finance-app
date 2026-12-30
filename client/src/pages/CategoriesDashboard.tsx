"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { MonthlyTotalsChart } from "@/components/Categories/MonthlyTotalsChart";
import { LoadError, type Loadable } from "@/components/Dashboard/DashboardCard";
import { MoneyFlow } from "@/components/MoneyFlow";
import { SegmentedControl } from "@/components/SegmentedControl";
import { TransactionRowsSkeleton } from "@/components/Transactions/TransactionRow";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import { useDisplayCurrency } from "@/hooks/useDisplayCurrency";
import { useOnTransactionAdded } from "@/hooks/useOnTransactionAdded";
import { monthLabel } from "@/lib/date";
import { sumMoney } from "@/lib/money";
import type { MonthlyCategory, MonthlyCategoryStats } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CategoriesService } from "@/services/categories";

const TYPES = [
  { value: "expense", label: "Expenses" },
  { value: "income", label: "Income" },
] as const;

/** Adds up each category over the given months, largest first. */
const rank = (months: MonthlyCategory[][]) => {
  const byId = new Map<string, MonthlyCategory[]>();
  for (const entry of months.flat()) byId.set(entry.categoryId, [...(byId.get(entry.categoryId) ?? []), entry]);
  return [...byId.values()]
    .map((entries) => ({ ...entries[0]!, total: sumMoney(entries.map((e) => e.total)) }))
    .sort((a, b) => b.total - a.total);
};

export default function CategoriesDashboard() {
  const { currency, loading: settingsLoading } = useDisplayCurrency();
  const { formatMoney, locale } = useCurrencyFormatter();
  const [type, setType] = useState<"expense" | "income">("expense");
  const [result, setResult] = useState<Loadable<MonthlyCategoryStats>>();
  const [pickedYear, setPickedYear] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null); // "YYYY-MM"; null = the whole year
  const [categoryId, setCategoryId] = useState<string | null>(null); // null = all categories

  const latest = useRef(0);
  const load = useCallback(async () => {
    const request = ++latest.current;
    setResult(undefined);
    try {
      const data = await CategoriesService.getTopMonthlyCategories(currency, type);
      if (request === latest.current) setResult(data);
    } catch (err) {
      if (request !== latest.current) return;
      console.error("Error loading categories:", err);
      setResult(null);
      toast.error("Categories couldn't be loaded.", { id: "categories-load" });
    }
  }, [currency, type]);

  useEffect(() => {
    if (!settingsLoading) load();
  }, [load, settingsLoading]);
  useOnTransactionAdded(load);

  const byMonth = result?.monthlyCategories ?? {};
  const years = [...new Set(Object.keys(byMonth).map((m) => m.slice(0, 4)))].sort().reverse();
  const year = pickedYear && years.includes(pickedYear) ? pickedYear : years[0];
  const monthsOfYear = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  const shownMonth = month && monthsOfYear.includes(month) ? month : null;

  const ranking = rank((shownMonth ? [shownMonth] : monthsOfYear).map((m) => byMonth[m] ?? []));
  const total = sumMoney(ranking.map((c) => c.total));
  const monthsWithData = monthsOfYear.filter((m) => byMonth[m]).length;

  // Looked up in the whole year, so the chart keeps its category in a month without it.
  const selected = rank(monthsOfYear.map((m) => byMonth[m] ?? [])).find((c) => c.categoryId === categoryId);
  const chartData = monthsOfYear.map((m) => ({
    month: m,
    total: sumMoney((byMonth[m] ?? []).filter((c) => !selected || c.categoryId === selected.categoryId).map((c) => c.total)),
  }));

  const color = type === "expense" ? "chart-expense" : "chart-income";

  return (
    <div className="@container mx-auto w-full max-w-7xl md:px-6 md:pb-6" aria-busy={result === undefined}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Categories</h1>
        <Button variant="outline" asChild>
          <Link to="/categories/all">Manage</Link>
        </Button>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          label="Type"
          options={TYPES}
          value={type}
          onChange={(value) => {
            setType(value);
            setCategoryId(null);
          }}
        />
        {result && year && (
          <div className="flex gap-2">
            <Select value={shownMonth ?? "all"} onValueChange={(value) => setMonth(value === "all" ? null : value)}>
              <SelectTrigger className="w-44" aria-label="Month"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Whole year</SelectItem>
                {monthsOfYear.map((m) => <SelectItem key={m} value={m}>{monthLabel(m, locale)}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={year} onValueChange={(value) => { setPickedYear(value); setMonth(null); }}>
              <SelectTrigger className="w-24" aria-label="Year"><SelectValue /></SelectTrigger>
              <SelectContent>
                {years.map((y) => <SelectItem key={y} value={y}>{y}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {result === null ? (
        <Card className="p-6"><LoadError onRetry={load} /></Card>
      ) : result && !year ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">
          {type === "expense" ? "No expenses yet" : "No income yet"}
        </Card>
      ) : (
        <div className="grid items-start gap-4 @4xl:grid-cols-5">
          <Card className="min-w-0 p-5 @4xl:col-span-3">
            {result ? (
              <>
                <div className="mb-6 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate text-sm text-muted-foreground">
                      {selected ? `${selected.icon ?? ""} ${selected.name}` : "All categories"} · {shownMonth ? monthLabel(shownMonth, locale) : year}
                    </h2>
                    <p className="text-3xl font-semibold tracking-tight tabular-nums">
                      <MoneyFlow
                        value={selected ? (ranking.find((c) => c.categoryId === selected.categoryId)?.total ?? 0) : total}
                        currency={result.targetCurrency}
                      />
                    </p>
                    <p className="text-sm text-muted-foreground tabular-nums">
                      {formatMoney(sumMoney(chartData.map((d) => d.total)) / monthsWithData, result.targetCurrency)} a month on average
                    </p>
                  </div>
                  {selected && (
                    <Button variant="outline" size="sm" onClick={() => setCategoryId(null)}>Show all</Button>
                  )}
                </div>
                <MonthlyTotalsChart
                  caption={`${selected?.name ?? "All categories"} by month, ${year}`}
                  data={chartData}
                  currency={result.targetCurrency}
                  color={color}
                  selectedMonth={shownMonth}
                  onSelectMonth={(m) => setMonth(m === shownMonth ? null : m)}
                />
              </>
            ) : (
              <>
                <Skeleton className="h-4 w-40" />
                <Skeleton className="mt-2 h-8 w-56 max-w-full" />
                <Skeleton className="mt-2 h-4 w-44" />
                <Skeleton className="mt-6 h-64 w-full" />
              </>
            )}
          </Card>

          <Card className="min-w-0 p-3 @4xl:col-span-2">
            {result === undefined ? (
              <div className="px-2"><TransactionRowsSkeleton rows={6} /></div>
            ) : ranking.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">Nothing in this month</p>
            ) : (
              <ul>
                {ranking.map((category) => {
                  const share = total > 0 ? category.total / total : 0;
                  const isSelected = category.categoryId === selected?.categoryId;
                  return (
                    <li key={category.categoryId}>
                      <button
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setCategoryId(isSelected ? null : category.categoryId)}
                        className={cn(
                          "w-full rounded-lg p-2 text-left text-sm transition-colors outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring",
                          isSelected && "bg-accent"
                        )}
                      >
                        <span className="mb-1.5 flex items-center gap-2">
                          <span aria-hidden>{category.icon ?? "❔"}</span>
                          <span className="min-w-0 truncate font-medium">{category.name}</span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {share.toLocaleString(locale, { style: "percent", maximumFractionDigits: 0 })}
                          </span>
                          <span className="ml-auto font-semibold whitespace-nowrap tabular-nums">
                            {formatMoney(category.total, result.targetCurrency)}
                          </span>
                        </span>
                        <ProgressBar value={share * 100} color={color} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
