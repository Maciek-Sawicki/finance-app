import { Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import { monthLabel, parseLocalDate } from "@/lib/date";

type MonthlyTotalsChartProps = {
  caption: string;
  data: { month: string; total: number }[];
  currency: string;
  /** Name of a CSS color variable. */
  color: string;
  selectedMonth: string | null;
  onSelectMonth: (month: string) => void;
};

/** One bar per month; clicking a bar selects its month. */
export function MonthlyTotalsChart({ caption, data, currency, color, selectedMonth, onSelectMonth }: MonthlyTotalsChartProps) {
  const { formatMoney, locale } = useCurrencyFormatter();
  const compact = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });

  return (
    <>
      <ChartContainer config={{ total: { label: caption } }} className="aspect-auto h-64 w-full">
        <BarChart data={data} margin={{ left: 0, right: 0 }} className="[&_.recharts-bar-rectangle]:cursor-pointer">
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="month"
            tickLine={false}
            axisLine={false}
            tickFormatter={(m: string) => parseLocalDate(`${m}-01`).toLocaleDateString(locale, { month: "short" })}
          />
          <YAxis width={56} tickLine={false} axisLine={false} tickFormatter={(v: number) => compact.format(v)} />
          <ChartTooltip
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as (typeof data)[number] | undefined;
              if (!active || !point) return null;
              return (
                <div className="rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
                  <p className="text-muted-foreground">{monthLabel(point.month, locale)}</p>
                  <p className="font-medium tabular-nums">{formatMoney(point.total, currency)}</p>
                </div>
              );
            }}
          />
          <Bar
            dataKey="total"
            radius={[4, 4, 0, 0]}
            maxBarSize={28}
            animationDuration={400}
            isAnimationActive={!window.matchMedia("(prefers-reduced-motion: reduce)").matches}
            onClick={(bar: { payload?: { month: string } }) => bar.payload && onSelectMonth(bar.payload.month)}
          >
            {data.map(({ month }) => (
              <Cell key={month} fill={`hsl(var(--${color}))`} fillOpacity={!selectedMonth || selectedMonth === month ? 1 : 0.3} />
            ))}
          </Bar>
        </BarChart>
      </ChartContainer>

      <div className="sr-only">
        <table>
          <caption>{caption}</caption>
          <tbody>
            {data.map(({ month, total }) => (
              <tr key={month}>
                <th>{monthLabel(month, locale)}</th>
                <td>{formatMoney(total, currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
