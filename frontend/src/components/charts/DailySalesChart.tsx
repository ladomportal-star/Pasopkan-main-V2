import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { tr } from "../../lib/adminI18n";

const shortDate = (day: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00Z`),
  );
const formatNumber = (value: number) => new Intl.NumberFormat("en-US").format(value);

/** Tickets sold per day, for the admin overview. */
export default function DailySalesChart({
  series,
}: {
  series: { day: string; tickets: number; revenueKip: number }[];
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={series} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="#f1f5f9" />
        <XAxis
          dataKey="day"
          tickFormatter={shortDate}
          fontSize={11}
          tick={{ fill: "#64748b" }}
          tickLine={false}
          axisLine={{ stroke: "#e2e8f0" }}
          minTickGap={24}
        />
        <YAxis allowDecimals={false} fontSize={11} tick={{ fill: "#64748b" }} tickLine={false} axisLine={false} width={44} />
        <Tooltip
          cursor={{ stroke: "#cbd5e1", strokeWidth: 1 }}
          contentStyle={{ fontSize: 13, borderRadius: 8, border: "1px solid #e2e8f0", boxShadow: "0 4px 12px rgba(15,23,42,.08)" }}
          labelFormatter={(day) => shortDate(String(day))}
          formatter={(value, _name, item) => [
            tr("{0} ໃບ · {1}", formatNumber(Number(value ?? 0)), `${formatNumber(Number(item?.payload?.revenueKip ?? 0))} ₭`),
            tr("ປີ້"),
          ]}
        />
        <Line
          type="monotone"
          dataKey="tickets"
          stroke="#ea580c"
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4, stroke: "#fff", strokeWidth: 2 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
