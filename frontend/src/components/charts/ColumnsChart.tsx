import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

/** Axis labels: 1.5M, 250k, 900. */
const shortKip = (value: number) =>
  value >= 1_000_000
    ? `${+(value / 1_000_000).toFixed(1)}M`
    : value >= 1_000
      ? `${+(value / 1_000).toFixed(1)}k`
      : `${value}`;

/** One-colour columns for the organizer's analytics. Colours come from the box around it. */
export default function ColumnsChart({
  data,
  name,
  format,
}: {
  data: Array<{ label: string; value: number }>;
  name: string;
  format: (value: number) => string;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={data}
        margin={{ top: 8, right: 4, left: 0, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid stroke="var(--chart-line)" vertical={false} />
        <XAxis
          dataKey="label"
          tick={{ fill: "var(--chart-ink)", fontSize: 12 }}
          tickLine={false}
          axisLine={{ stroke: "var(--chart-line)" }}
          minTickGap={8}
        />
        <YAxis
          allowDecimals={false}
          width={44}
          tick={{ fill: "var(--chart-ink)", fontSize: 12 }}
          tickLine={false}
          axisLine={false}
          tickFormatter={shortKip}
        />
        <Tooltip
          cursor={{ fill: "var(--chart-line)" }}
          contentStyle={{
            borderRadius: 12,
            border: "1px solid var(--chart-line)",
            backgroundColor: "var(--chart-surface)",
            fontSize: 14,
          }}
          labelStyle={{ color: "var(--chart-ink)" }}
          itemStyle={{ color: "var(--chart-strong)", fontWeight: 700 }}
          formatter={(value: number) => [format(value), name]}
        />
        <Bar
          dataKey="value"
          fill="#FF5B00"
          maxBarSize={24}
          radius={[4, 4, 0, 0]}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
