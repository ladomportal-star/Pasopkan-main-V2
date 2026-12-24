import React, { useState, useMemo, useEffect, useCallback } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { ChevronRight, Download } from "lucide-react";
import { LaoEvent } from "../data/events";
import { api, OrganizerAnalyticsEvent } from "../lib/api";

interface OrganizerEventAnalyticsProps {
  events: LaoEvent[];
  lang: "en" | "lo";
  currency?: string;
  /** Inside Manage Event: the event chosen at the top of that page. */
  eventId: string;
  onSelectEvent: (eventId: string) => void;
}

const GENDERS = [
  { key: "male", color: "#2563EB", en: "Male", lo: "ຊາຍ" },
  { key: "female", color: "#DB2777", en: "Female", lo: "ຍິງ" },
  { key: "unspecified", color: "#94A3B8", en: "Not given", lo: "ບໍ່ໄດ້ລະບຸ" },
] as const;

/** Hours of the day with activity, one hour either side; the usual opening hours when none. */
export function hourlyRange(counts: number[]): number[] {
  const active = counts.flatMap((n, h) => (n > 0 ? [h] : []));
  const from = Math.max(0, Math.min(8, ...active.map((h) => h - 1)));
  const to = Math.min(23, Math.max(20, ...active.map((h) => h + 1)));
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}
export const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;
/** Axis labels: 1.5M, 250k, 900. */
export const shortKip = (value: number) =>
  value >= 1_000_000
    ? `${+(value / 1_000_000).toFixed(1)}M`
    : value >= 1_000
      ? `${+(value / 1_000).toFixed(1)}k`
      : `${value}`;

/** A CSV cell: quoted, and never read as a formula by Excel. */
const csvCell = (value: unknown) => {
  const text = String(value ?? "");
  const safe =
    typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

const DAY_NAMES_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_NAMES_LO = ["ອາທິດ", "ຈັນ", "ອັງຄານ", "ພຸດ", "ພະຫັດ", "ສຸກ", "ເສົາ"];

const percent = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 100) : 0;

const Card: React.FC<{
  title: string;
  note?: string;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}> = ({ title, note, action, className = "", children }) => (
  <section
    className={`min-w-0 rounded-2xl border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5 ${className}`}
  >
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="text-base font-bold text-adv-slate dark:text-white">{title}</h3>
        {note && <p className="mt-0.5 text-sm text-gray-600 dark:text-zinc-400">{note}</p>}
      </div>
      {action}
    </div>
    {children}
  </section>
);

const Tile: React.FC<{
  label: string;
  value: string;
  unit?: string;
  note: string;
  meter?: number;
}> = ({ label, value, unit, note, meter }) => (
  <div className="min-w-0 rounded-2xl border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5">
    <p className="text-sm text-gray-600 dark:text-zinc-400">{label}</p>
    <p className="mt-1 text-xl font-bold leading-tight text-adv-slate dark:text-white [overflow-wrap:anywhere] sm:text-2xl">
      {value}{" "}
      {unit && (
        <span className="text-sm font-medium text-gray-600 dark:text-zinc-400">{unit}</span>
      )}
    </p>
    {meter !== undefined && (
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-orange-100 dark:bg-zinc-800">
        <div
          className="h-full rounded-full bg-adv-orange"
          style={{ width: `${Math.min(100, meter)}%` }}
        />
      </div>
    )}
    <p className="mt-2 text-sm text-gray-600 dark:text-zinc-400">{note}</p>
  </div>
);

/** One-colour columns with a tooltip; the same figures are listed for screen readers. */
const Columns: React.FC<{
  data: Array<{ label: string; value: number }>;
  name: string;
  format?: (value: number) => string;
}> = ({ data, name, format = (value) => value.toLocaleString() }) => (
  <>
    <div
      className="h-52 w-full [--chart-ink:#4B5563] [--chart-line:#E5E7EB] [--chart-strong:#222222] [--chart-surface:#ffffff] dark:[--chart-ink:#A1A1AA] dark:[--chart-line:#3F3F46] dark:[--chart-strong:#ffffff] dark:[--chart-surface:#18181B]"
      aria-hidden="true"
    >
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
    </div>
    <ul className="sr-only">
      {data.map((row) => (
        <li key={row.label}>{`${row.label}: ${format(row.value)}`}</li>
      ))}
    </ul>
  </>
);

const Empty: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="rounded-xl bg-gray-50 dark:bg-zinc-800/60 px-4 py-8 text-center text-sm text-gray-600 dark:text-zinc-400">
    {children}
  </p>
);

export const OrganizerEventAnalytics: React.FC<
  OrganizerEventAnalyticsProps
> = ({ events, lang, currency = "₭", eventId, onSelectEvent }) => {
  const [allEvents, setAllEvents] = useState(false);
  const selectedEventId = allEvents ? "all" : eventId;
  const [metric, setMetric] = useState<"revenue" | "tickets">("revenue");
  const [showAllEvents, setShowAllEvents] = useState(false);
  const [backendEvents, setBackendEvents] = useState<OrganizerAnalyticsEvent[]>(
    [],
  );
  const [loadState, setLoadState] = useState<"loading" | "error" | "ready">(
    "loading",
  );
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [refreshFailed, setRefreshFailed] = useState(false);

  const loadAnalytics = useCallback(async () => {
    const res = await api.getOrganizerAnalytics();
    if (res.ok && res.data) {
      setBackendEvents(res.data.events);
      setUpdatedAt(new Date());
      setRefreshFailed(false);
      setLoadState("ready");
    } else {
      // Keep figures already on screen; only a first load has nothing to show.
      setRefreshFailed(true);
      setLoadState((state) => (state === "ready" ? state : "error"));
    }
  }, []);

  useEffect(() => {
    void loadAnalytics();
    const interval = setInterval(() => {
      if (!document.hidden) void loadAnalytics();
    }, 60000);
    return () => clearInterval(interval);
  }, [loadAnalytics]);

  const backendMap = useMemo(() => {
    const map = new Map<string, OrganizerAnalyticsEvent>();
    backendEvents.forEach((ev) => map.set(String(ev.id), ev));
    return map;
  }, [backendEvents]);

  const selectedEvent = useMemo(() => {
    if (selectedEventId === "all") return null;
    return events.find((e) => String(e.id) === String(selectedEventId)) || null;
  }, [selectedEventId, events]);

  const activeBackendRecords = useMemo(() => {
    if (selectedEventId !== "all") {
      const single = backendMap.get(String(selectedEventId));
      return single ? [single] : [];
    }
    // Only the events in the list: rejected ones are not shown here.
    return events.flatMap((e) => backendMap.get(String(e.id)) ?? []);
  }, [selectedEventId, backendMap, events]);

  const totals = useMemo(() => {
    const sum = (pick: (rec: OrganizerAnalyticsEvent) => number) =>
      activeBackendRecords.reduce((total, rec) => total + pick(rec), 0);
    return {
      revenue: sum((rec) => rec.grossRevenue),
      net: sum((rec) => rec.netPayout),
      sold: sum((rec) => rec.ticketsSold),
      checkedIn: sum((rec) => rec.checkInCount),
      // One unlimited event makes the total unlimited.
      capacity: activeBackendRecords.some((rec) => rec.totalCapacity === null)
        ? null
        : sum((rec) => rec.totalCapacity ?? 0),
    };
  }, [activeBackendRecords]);

  const week = useMemo(() => {
    const dayNames = lang === "lo" ? DAY_NAMES_LO : DAY_NAMES_EN;
    return (activeBackendRecords[0]?.dailySales ?? []).map((day, idx) => ({
      dayName: dayNames[day.dayOfWeek],
      label: `${day.date.slice(8)}/${day.date.slice(5, 7)}`,
      value: activeBackendRecords.reduce(
        (sum, rec) => sum + (rec.dailySales[idx]?.[metric] ?? 0),
        0,
      ),
    }));
  }, [activeBackendRecords, lang, metric]);

  const tiers = useMemo(() => {
    // The same type name in several events counts as one row; one event keeps its own rows.
    const grouped = new Map<
      string,
      { name: string; sold: number; revenue: number; total: number | null }
    >();
    for (const rec of activeBackendRecords)
      for (const tier of rec.tierBreakdown) {
        const name = tier.name || (lang === "lo" ? "ປີ້" : "Ticket");
        const key = selectedEventId === "all" ? name : tier.id;
        const row = grouped.get(key) ?? { name, sold: 0, revenue: 0, total: 0 };
        row.sold += tier.sold;
        row.revenue += tier.revenue;
        row.total =
          row.total === null || tier.available === null
            ? null
            : row.total + tier.available;
        grouped.set(key, row);
      }
    // The best sellers, then the rest together, so the parts always add up to the total.
    const ranked = [...grouped.values()].sort((a, b) => b.sold - a.sold);
    const rest = ranked.length > 6 ? ranked.splice(5) : [];
    if (rest.length)
      ranked.push({
        name:
          lang === "lo" ? `ອື່ນໆ (${rest.length})` : `Others (${rest.length})`,
        sold: rest.reduce((sum, x) => sum + x.sold, 0),
        revenue: rest.reduce((sum, x) => sum + x.revenue, 0),
        total: rest.some((x) => x.total === null)
          ? null
          : rest.reduce((sum, x) => sum + (x.total ?? 0), 0),
      });
    return ranked;
  }, [activeBackendRecords, lang, selectedEventId]);

  const hours = useMemo(() => {
    const build = (key: "hourlyPurchases24" | "hourlyCheckins24") => {
      const counts = Array.from({ length: 24 }, (_, h) =>
        activeBackendRecords.reduce((sum, rec) => sum + (rec[key][h] || 0), 0),
      );
      const most = Math.max(...counts);
      return {
        peak: most > 0 ? hourLabel(counts.indexOf(most)) : null,
        data: hourlyRange(counts).map((h) => ({
          label: hourLabel(h),
          value: counts[h],
        })),
      };
    };
    return {
      buy: build("hourlyPurchases24"),
      checkIn: build("hourlyCheckins24"),
    };
  }, [activeBackendRecords]);

  const eventRows = useMemo(
    () =>
      events
        .flatMap((event) => {
          const rec = backendMap.get(String(event.id));
          return rec ? [{ event, rec }] : [];
        })
        .sort(
          (a, b) =>
            b.rec.grossRevenue - a.rec.grossRevenue ||
            b.rec.ticketsSold - a.rec.ticketsSold,
        ),
    [events, backendMap],
  );

  const handleExportCSV = () => {
    const rows = (selectedEvent ? [selectedEvent] : events).flatMap((e) => {
      const rec = backendMap.get(String(e.id));
      if (!rec) return [];
      const cap = rec.totalCapacity;
      return [
        {
          event_id: String(e.id),
          event_title: e.title || "",
          event_date: rec.date,
          category: rec.category,
          venue: e.venue || "",
          tickets_sold: rec.ticketsSold,
          total_tickets: cap ?? "Unlimited",
          revenue_before_fee_lak: rec.grossRevenue,
          check_ins: rec.checkInCount,
          sold_percent: cap ? ((rec.ticketsSold / cap) * 100).toFixed(1) : "",
        },
      ];
    });

    if (!rows.length) return;
    const csvContent =
      "\uFEFF" +
      [Object.keys(rows[0]), ...rows.map((row) => Object.values(row))]
        .map((row) => row.map(csvCell).join(","))
        .join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `event_sales_analytics_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const buyers = useMemo(() => {
    const none = () => ({ male: 0, female: 0, unspecified: 0 });
    const gender = none();
    const ages = ["Under 18", "18-24", "25-34", "35-44", "45+"].map((age) => ({
      age,
      ...none(),
    }));
    for (const rec of activeBackendRecords)
      for (const { key } of GENDERS) {
        gender[key] += rec.demographics.gender[key];
        for (const row of ages)
          row[key] +=
            rec.demographics.ageGroups.find((g) => g.age === row.age)?.[key] ??
            0;
      }
    const add = (row: ReturnType<typeof none>) =>
      row.male + row.female + row.unspecified;
    const ageRows = ages.map((row) => ({ ...row, total: add(row) }));
    return {
      gender,
      total: add(gender),
      ages: ageRows,
      mostAge: Math.max(...ageRows.map((row) => row.total)),
    };
  }, [activeBackendRecords]);

  if (loadState !== "ready")
    return (
      <div
        role={loadState === "error" ? "alert" : "status"}
        className={`rounded-2xl border p-5 text-sm font-semibold flex flex-wrap items-center justify-between gap-3 ${
          loadState === "error"
            ? "border-red-200 bg-red-50 text-red-700 dark:text-red-300"
            : "border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-gray-600 dark:text-zinc-400"
        }`}
      >
        {loadState === "loading"
          ? lang === "lo"
            ? "ກຳລັງໂຫຼດສະຖິຕິ…"
            : "Loading your sales figures…"
          : lang === "lo"
            ? "ໂຫຼດສະຖິຕິບໍ່ສຳເລັດ. ຍອດຂາຍຂອງທ່ານບໍ່ໄດ້ຫາຍໄປ."
            : "Could not load your sales figures. Your sales are safe."}
        {loadState === "error" && (
          <button
            type="button"
            onClick={() => {
              setLoadState("loading");
              void loadAnalytics();
            }}
            className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white cursor-pointer"
          >
            {lang === "lo" ? "ລອງໃໝ່" : "Try again"}
          </button>
        )}
      </div>
    );

  const lo = lang === "lo";
  const money = (value: number) => `${value.toLocaleString()} ${currency}`;
  const tickets = (value: number) =>
    lo
      ? `${value.toLocaleString()} ໃບ`
      : `${value.toLocaleString()} ${value === 1 ? "ticket" : "tickets"}`;
  const inMetric = metric === "revenue" ? money : tickets;

  if (!eventRows.length)
    return (
      <Empty>
        {lo
          ? "ຍັງບໍ່ມີສະຖິຕິ. ເມື່ອທ່ານສ້າງກິດຈະກຳແລ້ວ ຍອດຂາຍຈະສະແດງຢູ່ນີ້."
          : "No figures yet. Create an event and your sales will show here."}
      </Empty>
    );

  const weekTotal = week.reduce((sum, day) => sum + day.value, 0);
  const bestDay = week.reduce(
    (best, day) => (day.value > (best?.value ?? 0) ? day : best),
    null as (typeof week)[number] | null,
  );
  const topRevenue = eventRows[0].rec.grossRevenue;
  const shownEvents = showAllEvents ? eventRows : eventRows.slice(0, 5);
  const mostSold = Math.max(...tiers.map((tier) => tier.sold), 0);

  const updated = updatedAt?.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Which event, and what to do with it */}
      <div>
        <div className="flex flex-wrap items-center gap-2">
          {events.length > 1 && (
              <div className="flex w-full rounded-xl bg-gray-100 dark:bg-zinc-800 p-1 sm:w-auto">
                {[false, true].map((all) => (
                  <button
                    key={String(all)}
                    type="button"
                    aria-pressed={allEvents === all}
                    onClick={() => setAllEvents(all)}
                    className={`min-h-10 flex-1 cursor-pointer whitespace-nowrap rounded-lg px-4 text-sm font-semibold ${
                      allEvents === all
                        ? "bg-white dark:bg-zinc-600 text-adv-slate dark:text-white shadow-sm"
                        : "text-gray-600 dark:text-zinc-400 hover:text-adv-slate"
                    }`}
                  >
                    {all
                      ? `${lo ? "ທຸກກິດຈະກຳ" : "All events"} (${eventRows.length})`
                      : lo
                        ? "ກິດຈະກຳນີ້"
                        : "This event"}
                  </button>
                ))}
              </div>
          )}
          <button
            type="button"
            onClick={handleExportCSV}
            id="export-organizer-analytics-csv"
            className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-gray-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-4 text-sm font-semibold text-adv-slate dark:text-white hover:bg-gray-50 dark:hover:bg-zinc-800 sm:flex-none"
          >
            <Download aria-hidden="true" className="h-4 w-4" />
            {lo ? "ດາວໂຫຼດ CSV" : "Download CSV"}
          </button>
        </div>
        {updated && (
          <p
            role="status"
            className={`mt-2 text-sm ${refreshFailed ? "font-semibold text-red-700 dark:text-red-300" : "text-gray-600 dark:text-zinc-400"}`}
          >
            {refreshFailed
              ? lo
                ? `ອັບເດດບໍ່ສຳເລັດ. ຕົວເລກຈາກ ${updated}`
                : `Could not update. Figures from ${updated}`
              : lo
                ? `ອັບເດດເມື່ອ ${updated}`
                : `Updated at ${updated}`}
          </p>
        )}
      </div>

      {/* The four numbers that matter most */}
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        <Tile
          label={lo ? "ຍອດຂາຍ" : "Sales"}
          value={totals.revenue.toLocaleString()}
          unit={currency}
          note={lo ? "ກ່ອນຫັກຄ່າທຳນຽມ" : "Before the Pasopkan fee"}
        />
        <Tile
          label={lo ? "ທ່ານໄດ້ຮັບ" : "You receive"}
          value={totals.net.toLocaleString()}
          unit={currency}
          note={
            lo
              ? `ຫຼັງຫັກຄ່າທຳນຽມ ${money(totals.revenue - totals.net)}`
              : `After a fee of ${money(totals.revenue - totals.net)}`
          }
        />
        <Tile
          label={lo ? "ປີ້ທີ່ຂາຍໄດ້" : "Tickets sold"}
          value={totals.sold.toLocaleString()}
          unit={
            totals.capacity === null
              ? undefined
              : `/ ${totals.capacity.toLocaleString()}`
          }
          meter={
            totals.capacity === null
              ? undefined
              : percent(totals.sold, totals.capacity)
          }
          note={
            totals.capacity === null
              ? lo
                ? "ບໍ່ຈຳກັດຈຳນວນ"
                : "No ticket limit"
              : lo
                ? `ຂາຍແລ້ວ ${percent(totals.sold, totals.capacity)}%`
                : `${percent(totals.sold, totals.capacity)}% sold`
          }
        />
        <Tile
          label={lo ? "ເຊັກອິນແລ້ວ" : "Checked in"}
          value={totals.checkedIn.toLocaleString()}
          unit={`/ ${totals.sold.toLocaleString()}`}
          meter={percent(totals.checkedIn, totals.sold)}
          note={
            lo
              ? `${percent(totals.checkedIn, totals.sold)}% ຂອງປີ້ທີ່ຂາຍ`
              : `${percent(totals.checkedIn, totals.sold)}% of tickets sold`
          }
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-5">
        <Card
          className="xl:col-span-3"
          title={lo ? "7 ວັນຫຼ້າສຸດ" : "Last 7 days"}
          note={
            bestDay
              ? lo
                ? `${inMetric(weekTotal)} · ວັນທີ່ດີທີ່ສຸດ: ${bestDay.dayName} ${bestDay.label}`
                : `${inMetric(weekTotal)} · best day: ${bestDay.dayName} ${bestDay.label}`
              : undefined
          }
          action={
            <div className="flex rounded-xl bg-gray-100 dark:bg-zinc-800 p-1">
              {(["revenue", "tickets"] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={metric === key}
                  onClick={() => setMetric(key)}
                  className={`min-h-9 cursor-pointer rounded-lg px-3 text-sm font-semibold ${
                    metric === key
                      ? "bg-white dark:bg-zinc-600 text-adv-slate dark:text-white shadow-sm"
                      : "text-gray-600 dark:text-zinc-400 hover:text-adv-slate"
                  }`}
                >
                  {key === "revenue"
                    ? lo
                      ? "ເງິນ"
                      : "Money"
                    : lo
                      ? "ປີ້"
                      : "Tickets"}
                </button>
              ))}
            </div>
          }
        >
          {bestDay ? (
            <Columns
              data={week}
              name={
                metric === "revenue"
                  ? lo
                    ? "ຍອດຂາຍ"
                    : "Sales"
                  : lo
                    ? "ປີ້"
                    : "Tickets"
              }
              format={inMetric}
            />
          ) : (
            <Empty>
              {lo
                ? "ບໍ່ມີຍອດຂາຍໃນ 7 ວັນຫຼ້າສຸດ"
                : "No sales in the last 7 days"}
            </Empty>
          )}
        </Card>

        <Card
          className="xl:col-span-2"
          title={lo ? "ປະເພດປີ້" : "Ticket types"}
          note={lo ? "ຂາຍດີທີ່ສຸດຢູ່ເທິງ" : "Best sellers first"}
        >
          {mostSold > 0 ? (
            <ul className="space-y-4">
              {tiers.map((tier, idx) => (
                <li key={idx}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate font-semibold text-adv-slate dark:text-white">
                      {tier.name}
                    </span>
                    <span className="shrink-0 font-semibold text-adv-slate dark:text-white">
                      {tier.sold.toLocaleString()}
                      {tier.total !== null && (
                        <span className="font-normal text-gray-600 dark:text-zinc-400">
                          {" "}
                          / {tier.total.toLocaleString()}
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2">
                    <div
                      className="h-full rounded-r bg-adv-orange"
                      style={{ width: `${percent(tier.sold, mostSold)}%` }}
                    />
                  </div>
                  <p className="mt-1 text-sm text-gray-600 dark:text-zinc-400">
                    {money(tier.revenue)}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>{lo ? "ຍັງບໍ່ໄດ້ຂາຍປີ້" : "No tickets sold yet"}</Empty>
          )}
        </Card>
      </div>

      {!selectedEvent && eventRows.length > 1 && (
        <Card
          title={lo ? "ປຽບທຽບກິດຈະກຳ" : "Compare your events"}
          note={
            lo
              ? "ກົດກິດຈະກຳເພື່ອເບິ່ງຕົວເລກຂອງມັນ"
              : "Tap an event to see only its figures"
          }
        >
          <ul className="-mx-2">
            {shownEvents.map(({ event, rec }) => (
              <li key={event.id}>
                <button
                  type="button"
                  onClick={() => {
                    setAllEvents(false);
                    onSelectEvent(String(event.id));
                  }}
                  className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-3 text-left hover:bg-gray-50 dark:hover:bg-zinc-800"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate text-sm font-semibold text-adv-slate dark:text-white">
                        {event.title}
                      </span>
                      <span className="shrink-0 text-sm font-semibold text-adv-slate dark:text-white">
                        {money(rec.grossRevenue)}
                      </span>
                    </span>
                    <span className="mt-1.5 block h-2">
                      <span
                        className="block h-full rounded-r bg-adv-orange"
                        style={{
                          width: `${percent(rec.grossRevenue, topRevenue)}%`,
                        }}
                      />
                    </span>
                    <span className="mt-1 block text-sm text-gray-600 dark:text-zinc-400">
                      {rec.totalCapacity === null
                        ? lo
                          ? `ຂາຍແລ້ວ ${tickets(rec.ticketsSold)}`
                          : `${tickets(rec.ticketsSold)} sold`
                        : lo
                          ? `ຂາຍແລ້ວ ${rec.ticketsSold.toLocaleString()} / ${tickets(rec.totalCapacity)}`
                          : `${rec.ticketsSold.toLocaleString()} of ${tickets(rec.totalCapacity)} sold`}
                    </span>
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="h-5 w-5 shrink-0 text-gray-500 dark:text-zinc-400"
                  />
                </button>
              </li>
            ))}
          </ul>
          {eventRows.length > 5 && (
            <button
              type="button"
              aria-expanded={showAllEvents}
              onClick={() => setShowAllEvents((open) => !open)}
              className="mt-2 min-h-11 w-full cursor-pointer rounded-xl bg-gray-100 dark:bg-zinc-800 text-sm font-semibold text-adv-slate dark:text-white hover:bg-gray-200 dark:hover:bg-zinc-700"
            >
              {showAllEvents
                ? lo
                  ? "ສະແດງໜ້ອຍລົງ"
                  : "Show less"
                : lo
                  ? `ສະແດງທັງໝົດ ${eventRows.length} ກິດຈະກຳ`
                  : `Show all ${eventRows.length} events`}
            </button>
          )}
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
        <Card
          title={lo ? "ເວລາທີ່ຄົນຊື້ປີ້" : "When people buy"}
          note={
            hours.buy.peak
              ? lo
                ? `ຊື້ຫຼາຍສຸດປະມານ ${hours.buy.peak}. ເປັນເວລາທີ່ດີໃນການໂພສ.`
                : `Most buy around ${hours.buy.peak}. A good time to post.`
              : undefined
          }
        >
          {hours.buy.peak ? (
            <Columns
              data={hours.buy.data}
              name={lo ? "ປີ້ທີ່ຊື້" : "Tickets bought"}
            />
          ) : (
            <Empty>{lo ? "ຍັງບໍ່ໄດ້ຂາຍປີ້" : "No tickets sold yet"}</Empty>
          )}
        </Card>
        <Card
          title={lo ? "ເວລາທີ່ແຂກມາຮອດ" : "When guests arrive"}
          note={
            hours.checkIn.peak
              ? lo
                ? `ເຊັກອິນຫຼາຍສຸດປະມານ ${hours.checkIn.peak}. ຄວນມີພະນັກງານພຽງພໍ.`
                : `Busiest around ${hours.checkIn.peak}. Have enough staff then.`
              : undefined
          }
        >
          {hours.checkIn.peak ? (
            <Columns
              data={hours.checkIn.data}
              name={lo ? "ເຊັກອິນ" : "Checked in"}
            />
          ) : (
            <Empty>{lo ? "ຍັງບໍ່ມີການເຊັກອິນ" : "No check-ins yet"}</Empty>
          )}
        </Card>
      </div>

      <Card
        title={lo ? "ໃຜຊື້ປີ້ຂອງທ່ານ" : "Who buys your tickets"}
        note={
          lo
            ? "ນັບຕາມປີ້, ຈາກໂປຣໄຟລ໌ຂອງຜູ້ຊື້"
            : "Counted per ticket, from the buyer's profile"
        }
      >
        {buyers.total > 0 ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:gap-10">
            <div>
              <h4 className="mb-3 text-sm font-semibold text-adv-slate dark:text-white">
                {lo ? "ເພດ" : "Gender"}
              </h4>
              <div
                aria-hidden="true"
                className="flex h-2 gap-0.5 overflow-hidden rounded-full"
              >
                {GENDERS.filter(({ key }) => buyers.gender[key] > 0).map(
                  ({ key, color }) => (
                    <div
                      key={key}
                      style={{
                        backgroundColor: color,
                        flex: buyers.gender[key],
                      }}
                    />
                  ),
                )}
              </div>
              <ul className="mt-4 space-y-3">
                {GENDERS.map(({ key, color, ...name }) => (
                  <li key={key} className="flex items-center gap-2 text-sm">
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    <span className="flex-1 text-gray-700 dark:text-zinc-300">{name[lang]}</span>
                    <span className="font-semibold text-adv-slate dark:text-white">
                      {percent(buyers.gender[key], buyers.total)}%
                    </span>
                    <span className="w-20 text-right text-gray-600 dark:text-zinc-400">
                      {tickets(buyers.gender[key])}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h4 className="mb-3 text-sm font-semibold text-adv-slate dark:text-white">
                {lo ? "ອາຍຸ" : "Age"}
              </h4>
              {buyers.mostAge > 0 ? (
                <ul className="space-y-3">
                  {buyers.ages.map((row) => {
                    const split = GENDERS.filter(({ key }) => row[key] > 0);
                    const text = split
                      .map((g) => `${g[lang]} ${row[g.key]}`)
                      .join(" · ");
                    return (
                      <li
                        key={row.age}
                        title={text}
                        className="flex items-center gap-3 text-sm"
                      >
                        <span className="w-20 shrink-0 text-gray-700 dark:text-zinc-300">
                          {row.age === "Under 18" && lo
                            ? "ຕ່ຳກວ່າ 18"
                            : row.age}
                        </span>
                        <span className="h-4 min-w-0 flex-1">
                          <span
                            className="flex h-full gap-0.5 overflow-hidden rounded-r"
                            style={{
                              width: `${(row.total / buyers.mostAge) * 100}%`,
                            }}
                          >
                            {split.map(({ key, color }) => (
                              <span
                                key={key}
                                style={{
                                  backgroundColor: color,
                                  flex: row[key],
                                }}
                              />
                            ))}
                          </span>
                        </span>
                        <span className="w-10 shrink-0 text-right font-semibold text-adv-slate dark:text-white">
                          {row.total.toLocaleString()}
                        </span>
                        {text && <span className="sr-only">{text}</span>}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <Empty>{lo ? "ຍັງບໍ່ມີຂໍ້ມູນອາຍຸ" : "No ages given yet"}</Empty>
              )}
            </div>
          </div>
        ) : (
          <Empty>{lo ? "ຍັງບໍ່ມີຂໍ້ມູນຜູ້ຊື້" : "No buyer details yet"}</Empty>
        )}
      </Card>
    </div>
  );
};

export default OrganizerEventAnalytics;
