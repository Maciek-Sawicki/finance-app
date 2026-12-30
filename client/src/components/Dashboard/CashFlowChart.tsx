import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import { localDateString, parseLocalDate } from "@/lib/date";
import type { MonthlySummaryData } from "@/lib/types";
import { DashboardCard, type Loadable } from "./DashboardCard";

const config = {
  income: { label: "Income", color: "hsl(var(--chart-income))" },
  expenses: { label: "Expenses", color: "hsl(var(--chart-expense))" },
} satisfies ChartConfig;

type Month = { month: string; income: number; expenses: number; net: number };

// The last 12 months up to now; a month without transactions counts as 0.
const lastYear = ({ monthlySummary }: MonthlySummaryData): Month[] => {
  const now = new Date();
  return Array.from({ length: 12 }, (_, i) => {
    const month = localDateString(new Date(now.getFullYear(), now.getMonth() - 11 + i, 1)).slice(0, 7);
    const item = monthlySummary[month];
    return { month, income: item?.totalIncome ?? 0, expenses: item?.totalExpense ?? 0, net: item?.profit ?? 0 };
  });
};

type CashFlowChartProps = { summary: Loadable<MonthlySummaryData>; onRetry: () => void; className?: string };

export function CashFlowChart({ summary, onRetry, className }: CashFlowChartProps) {
  const { formatMoney, locale } = useCurrencyFormatter();
  const monthName = (month: string, options: Intl.DateTimeFormatOptions) =>
    parseLocalDate(`${month}-01`).toLocaleDateString(locale, options);
  const compact = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });

  return (
    <DashboardCard
      title="Income and expenses"
      className={className}
      data={summary}
      onRetry={onRetry}
      skeleton={<Skeleton className="h-64 w-full" />}
    >
      {(data) => {
        const months = lastYear(data);
        const rows = (m: Month) => [
          ["Income", m.income, config.income.color],
          ["Expenses", m.expenses, config.expenses.color],
          ["Net", m.net, undefined],
        ] as const;

        return (
          <>
            <ChartContainer config={config} className="aspect-auto h-64 w-full">
              <BarChart accessibilityLayer data={months} barGap={2} margin={{ left: 0, right: 0 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="month" tickLine={false} axisLine={false} tickFormatter={(m: string) => monthName(m, { month: "short" })} />
                <YAxis width={56} tickLine={false} axisLine={false} tickFormatter={(v: number) => compact.format(v)} />
                <ChartTooltip
                  content={({ active, payload }) => {
                    const m = payload?.[0]?.payload as Month | undefined;
                    if (!active || !m) return null;
                    return (
                      <div className="grid min-w-44 gap-1.5 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
                        <p className="font-medium">{monthName(m.month, { month: "long", year: "numeric" })}</p>
                        {rows(m).map(([label, value, color]) => (
                          <div key={label} className="flex items-center gap-2">
                            <span className="size-2 rounded-[2px]" style={{ backgroundColor: color }} />
                            <span className="text-muted-foreground">{label}</span>
                            <span className="ml-auto font-medium tabular-nums">{formatMoney(value, data.targetCurrency)}</span>
                          </div>
                        ))}
                      </div>
                    );
                  }}
                />
                <ChartLegend content={<ChartLegendContent />} />
                {(["income", "expenses"] as const).map((key) => (
                  <Bar
                    key={key}
                    dataKey={key}
                    fill={`var(--color-${key})`}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={18}
                    animationDuration={400}
                    isAnimationActive={!window.matchMedia("(prefers-reduced-motion: reduce)").matches}
                  />
                ))}
              </BarChart>
            </ChartContainer>

            <div className="sr-only">
            <table>
              <caption>Income and expenses by month</caption>
              <thead>
                <tr><th>Month</th><th>Income</th><th>Expenses</th><th>Net</th></tr>
              </thead>
              <tbody>
                {months.map((m) => (
                  <tr key={m.month}>
                    <th>{monthName(m.month, { month: "long", year: "numeric" })}</th>
                    {rows(m).map(([label, value]) => <td key={label}>{formatMoney(value, data.targetCurrency)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </>
        );
      }}
    </DashboardCard>
  );
}
