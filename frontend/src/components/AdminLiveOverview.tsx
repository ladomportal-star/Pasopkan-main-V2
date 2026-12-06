import { useMemo, useState } from "react";
import { Banknote, CalendarDays, Download, ReceiptText, RotateCcw, ShoppingBag } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button, Card, CardHeader, EmptyState, Segmented, StatCard, StatGrid } from "./admin/AdminUI";

export type AdminAnalytics = {
  daily: { day: string; tickets: number; revenueKip: number }[];
  categories: { name: string; count: number }[];
  recentSales: {
    id: string;
    title: string;
    tickets: number;
    amountKip: number;
    verifiedAt: string;
  }[];
};

type Summary = {
  verifiedPayments: { grossKip: number };
  orders: { confirmed: number };
  events: { published: number; pendingReview: number };
  refunds: { refundedKip: number };
};

/** Brand orange; the only series colour on this page. */
const SERIES = "#ea580c";
const formatNumber = (value: number) => new Intl.NumberFormat("en-US").format(value);
const formatKip = (value: number) => `${formatNumber(value)} ₭`;
/** 712,450,000 -> "712.5M ₭" for tight tiles; the full value is in the hint. */
const compactKip = (value: number) =>
  `${new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value)} ₭`;
const laosDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Vientiane",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const shortDate = (day: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00Z`),
  );
const timeAgo = (iso: string) => {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "ຫາກໍ່";
  if (minutes < 60) return `${minutes} ນາທີກ່ອນ`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ຊົ່ວໂມງກ່ອນ`;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(iso));
};

export default function AdminLiveOverview({
  summary,
  analytics,
}: {
  summary: Summary;
  analytics: AdminAnalytics | null;
}) {
  const [days, setDays] = useState<"7" | "14" | "30" | "90">("30");
  const range = Number(days);
  const series = useMemo(() => {
    if (!analytics) return [];
    const byDay = new Map(analytics.daily.map((row) => [row.day, row]));
    const today = new Date(`${laosDay.format(new Date())}T00:00:00Z`);
    return Array.from({ length: range }, (_, index) => {
      const date = new Date(today);
      date.setUTCDate(date.getUTCDate() - (range - index - 1));
      const day = date.toISOString().slice(0, 10);
      return byDay.get(day) ?? { day, tickets: 0, revenueKip: 0 };
    });
  }, [analytics, range]);
  const periodTickets = series.reduce((sum, row) => sum + row.tickets, 0);
  const periodRevenue = series.reduce((sum, row) => sum + row.revenueKip, 0);
  const categories = useMemo(
    () => [...(analytics?.categories ?? [])].sort((a, b) => b.count - a.count),
    [analytics],
  );
  const totalCategories = categories.reduce((sum, row) => sum + row.count, 0);
  const maxCategory = categories[0]?.count ?? 0;

  function exportCsv() {
    const rows = [
      "date,verified_tickets,revenue_lak",
      ...series.map((row) => `${row.day},${row.tickets},${row.revenueKip}`),
    ];
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([rows.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    link.download = `pasopkan-verified-sales-${range}d.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <div className="space-y-4">
      <StatGrid>
        <StatCard
          label="ລາຍຮັບທີ່ຢືນຢັນ"
          value={compactKip(summary.verifiedPayments.grossKip)}
          hint={formatKip(summary.verifiedPayments.grossKip)}
          icon={<Banknote />}
          tone="success"
        />
        <StatCard
          label="ຄຳສັ່ງຊື້ທີ່ຢືນຢັນ"
          value={formatNumber(summary.orders.confirmed)}
          hint="ຊຳລະເງິນສຳເລັດ"
          icon={<ShoppingBag />}
        />
        <StatCard
          label="ກິດຈະກຳທີ່ເຜີຍແຜ່"
          value={formatNumber(summary.events.published)}
          hint={summary.events.pendingReview ? `${summary.events.pendingReview} ລໍຖ້າກວດ` : "ບໍ່ມີລໍຖ້າກວດ"}
          icon={<CalendarDays />}
        />
        <StatCard
          label="ຄືນເງິນແລ້ວ"
          value={compactKip(summary.refunds.refundedKip)}
          hint="ຢືນຢັນໂດຍ PhaJay"
          icon={<RotateCcw />}
        />
      </StatGrid>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="ປີ້ທີ່ຂາຍໄດ້ຕໍ່ວັນ"
            description="ສະເພາະການຊຳລະທີ່ PhaJay ຢືນຢັນ, ເວລາລາວ"
            actions={
              <>
                <Segmented
                  label="ຊ່ວງເວລາ"
                  value={days}
                  onChange={(value) => setDays(value as typeof days)}
                  options={[
                    { value: "7", label: "7 ວັນ" },
                    { value: "14", label: "14 ວັນ" },
                    { value: "30", label: "30 ວັນ" },
                    { value: "90", label: "90 ວັນ" },
                  ]}
                />
                <Button size="sm" variant="ghost" onClick={exportCsv} disabled={!analytics} icon={<Download className="h-3.5 w-3.5" />}>
                  CSV
                </Button>
              </>
            }
          />
          {analytics ? (
            <>
              <div className="mt-4 flex flex-wrap gap-x-8 gap-y-2">
                <div>
                  <p className="text-xs text-slate-500">ປີ້ໃນ {range} ວັນ</p>
                  <p className="text-lg font-semibold tabular-nums text-slate-900">{formatNumber(periodTickets)}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">ລາຍຮັບໃນ {range} ວັນ</p>
                  <p className="text-lg font-semibold tabular-nums text-slate-900">{formatKip(periodRevenue)}</p>
                </div>
              </div>
              <div className="mt-3 h-64 w-full" role="img" aria-label={`ປີ້ທີ່ຂາຍໄດ້ຕໍ່ວັນ ໃນ ${range} ວັນທີ່ຜ່ານມາ`}>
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
                        `${formatNumber(Number(value ?? 0))} ໃບ · ${formatKip(Number(item?.payload?.revenueKip ?? 0))}`,
                        "ປີ້",
                      ]}
                    />
                    <Line
                      type="monotone"
                      dataKey="tickets"
                      stroke={SERIES}
                      strokeWidth={2}
                      dot={false}
                      activeDot={{ r: 4, stroke: "#fff", strokeWidth: 2 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </>
          ) : (
            <EmptyState icon={<ReceiptText />} title="ໂຫຼດຂໍ້ມູນກຣາຟບໍ່ໄດ້" description="ລອງກົດໂຫຼດໃໝ່." />
          )}
        </Card>

        <Card padded={false} className="flex flex-col">
          <div className="p-4 pb-3 sm:p-5 sm:pb-3">
            <CardHeader title="ການຂາຍລ່າສຸດ" description="ການຊຳລະທີ່ຢືນຢັນແລ້ວ" />
          </div>
          {analytics?.recentSales.length ? (
            <ul className="max-h-[340px] flex-1 divide-y divide-slate-100 overflow-auto border-t border-slate-100">
              {analytics.recentSales.map((sale) => (
                <li key={sale.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{sale.title}</p>
                    <p className="text-xs text-slate-500">
                      {sale.tickets} ປີ້ · {timeAgo(sale.verifiedAt)}
                    </p>
                  </div>
                  <p className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">{formatKip(sale.amountKip)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={<ReceiptText />} title="ຍັງບໍ່ມີການຂາຍທີ່ຢືນຢັນ" />
          )}
        </Card>
      </div>

      <Card>
        <CardHeader title="ກິດຈະກຳຕາມໝວດໝູ່" description={`${formatNumber(totalCategories)} ກິດຈະກຳທັງໝົດ`} />
        {totalCategories ? (
          <ul className="mt-4 grid gap-x-10 gap-y-3 md:grid-cols-2">
            {categories.map((row) => (
              <li key={row.name} className="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-3 text-sm">
                <span className="truncate text-slate-700">{row.name}</span>
                <span className="h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                  <span
                    className="block h-full rounded-full"
                    style={{ width: `${(row.count / maxCategory) * 100}%`, backgroundColor: SERIES }}
                  />
                </span>
                <span className="w-20 text-right tabular-nums text-slate-600">
                  {row.count} <span className="text-slate-400">· {Math.round((row.count / totalCategories) * 100)}%</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<CalendarDays />} title="ຍັງບໍ່ມີກິດຈະກຳ" />
        )}
      </Card>
    </div>
  );
}
