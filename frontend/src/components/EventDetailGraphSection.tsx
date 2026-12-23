import React, { useState, useMemo, useEffect } from "react";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import { TrendingUp } from "lucide-react";
import { LaoEvent } from "../data/events";
import { api, OrganizerAnalyticsEvent } from "../lib/api";
import { hourLabel, hourlyRange, shortKip } from "./OrganizerEventAnalytics";

interface EventDetailGraphSectionProps {
  event: LaoEvent;
  lang: "en" | "lo";
  currency?: string;
}

const TIER_BAR_COLORS = ["#FF6600", "#2563EB", "#10B981", "#8B5CF6", "#F59E0B"];

export const EventDetailGraphSection: React.FC<
  EventDetailGraphSectionProps
> = ({ event, lang, currency = "₭" }) => {
  const [activeTab, setActiveTab] = useState<"sales" | "tiers" | "gates">(
    "sales",
  );
  const [backendEvent, setBackendEvent] =
    useState<OrganizerAnalyticsEvent | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setBackendEvent(null);
    setFailed(false);
    api.getOrganizerAnalytics().then((res) => {
      if (cancelled) return;
      const found = res.data?.events.find(
        (e) => String(e.id) === String(event.id),
      );
      if (res.ok && found) setBackendEvent(found);
      else setFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [event.id, attempt]);

  const eventTimeline = useMemo(() => {
    return (backendEvent?.dailySales ?? []).map((d) => ({
      day: `${d.date.slice(8)}/${d.date.slice(5, 7)}`,
      totalRevenue: d.cumulativeRevenue,
    }));
  }, [backendEvent]);

  const hourlyGateData = useMemo(() => {
    const counts24 = backendEvent?.hourlyCheckins24 ?? [];
    return hourlyRange(counts24).map((h) => ({
      hour: hourLabel(h),
      checkedIn: counts24[h] ?? 0,
    }));
  }, [backendEvent]);

  if (!backendEvent)
    return (
      <div
        role={failed ? "alert" : "status"}
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-gray-50 p-5 text-sm font-semibold text-gray-600"
      >
        {failed
          ? lang === "lo"
            ? "ໂຫຼດສະຖິຕິຂອງງານນີ້ບໍ່ສຳເລັດ."
            : "Could not load this event's figures."
          : lang === "lo"
            ? "ກຳລັງໂຫຼດສະຖິຕິ…"
            : "Loading this event's figures…"}
        {failed && (
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="rounded-xl bg-adv-orange px-4 py-2 text-xs font-bold text-white cursor-pointer"
          >
            {lang === "lo" ? "ລອງໃໝ່" : "Try again"}
          </button>
        )}
      </div>
    );

  const stats = {
    totalCap: backendEvent.totalCapacity,
    totalSold: backendEvent.ticketsSold,
    grossRevenue: backendEvent.grossRevenue,
    netPayout: backendEvent.netPayout,
    fillPercent: backendEvent.totalCapacity
      ? Math.round(
          (backendEvent.ticketsSold / backendEvent.totalCapacity) * 100,
        )
      : null,
    checkedIn: backendEvent.checkInCount,
    pendingDoor: Math.max(
      0,
      backendEvent.ticketsSold - backendEvent.checkInCount,
    ),
    tierBreakdown: backendEvent.tierBreakdown,
  };
  const unlimited = lang === "lo" ? "ບໍ່ຈຳກັດ" : "unlimited";

  return (
    <div className="bg-white rounded-[24px] border border-gray-150 p-6 space-y-6 shadow-xs">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-orange-50 text-adv-orange">
              <TrendingUp className="w-4 h-4" />
            </span>
            <h4 className="text-base font-black text-adv-slate">
              {lang === "lo"
                ? "ສະຖິຕິ ແລະ ກຣາບປະສິດທິພາບງານນີ້"
                : "Event Sales & Attendance Analytics"}
            </h4>
          </div>
          <p className="text-xs text-gray-500 font-medium mt-0.5">
            {lang === "lo"
              ? "ລາຍລະອຽດການຂາຍປີ້, ລາຍຮັບຕົວຈິງ ແລະ ການກວດສອບປີ້ໜ້າປະຕູ"
              : "Ticket sales, revenue and check-ins for this event"}
          </p>
        </div>

        {/* Tab Controls */}
        <div className="flex items-center gap-1.5 bg-gray-50 p-1 rounded-xl border border-gray-200 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab("sales")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === "sales"
                ? "bg-white text-adv-orange shadow-2xs"
                : "text-gray-500 hover:text-adv-slate"
            }`}
          >
            {lang === "lo" ? "ກຣາບຍອດຂາຍ" : "Sales Curve"}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("tiers")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === "tiers"
                ? "bg-white text-adv-orange shadow-2xs"
                : "text-gray-500 hover:text-adv-slate"
            }`}
          >
            {lang === "lo" ? "ຕາມປະເພດປີ້" : "Tier Capacity"}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("gates")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === "gates"
                ? "bg-white text-adv-orange shadow-2xs"
                : "text-gray-500 hover:text-adv-slate"
            }`}
          >
            {lang === "lo" ? "ເຊັກອິນປະຕູ" : "Gate Check-In"}
          </button>
        </div>
      </div>

      {/* KPI Cards Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {/* Gross Revenue */}
        <div className="p-3.5 bg-gray-50/70 rounded-2xl border border-gray-150">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400 block mb-1">
            {lang === "lo" ? "ລາຍຮັບກ່ອນຫັກຄ່າທຳນຽມ" : "Revenue Before Fee"}
          </span>
          <div className="text-base sm:text-lg font-black text-adv-slate truncate">
            {stats.grossRevenue.toLocaleString()}{" "}
            <span className="text-[10px] text-gray-400 font-bold">
              {currency}
            </span>
          </div>
          <span className="text-[10px] font-bold text-emerald-600 block mt-0.5">
            {lang === "lo"
              ? "ຫຼັງສ່ວນຫຼຸດ ແລະ ເງິນຄືນ"
              : "After discounts and refunds"}
          </span>
        </div>

        {/* Estimated Net Payout */}
        <div className="p-3.5 bg-gray-50/70 rounded-2xl border border-gray-150">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400 block mb-1">
            {lang === "lo" ? "ຍອດຮັບສຸດທິ (Net)" : "Est. Net Payout"}
          </span>
          <div className="text-base sm:text-lg font-black text-adv-orange truncate">
            {stats.netPayout.toLocaleString()}{" "}
            <span className="text-[10px] text-gray-400 font-bold">
              {currency}
            </span>
          </div>
          <span className="text-[10px] font-bold text-gray-400 block mt-0.5">
            {lang === "lo" ? "ຫຼັງຫັກຄ່າບໍລິການ" : "After platform fee"}
          </span>
        </div>

        {/* Tickets Sold & Fill Rate */}
        <div className="p-3.5 bg-gray-50/70 rounded-2xl border border-gray-150">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400 block mb-1">
            {lang === "lo" ? "ປີ້ທີ່ຂາຍໄດ້" : "Tickets Sold"}
          </span>
          <div className="text-base sm:text-lg font-black text-adv-slate truncate">
            {stats.totalSold}{" "}
            <span className="text-[10px] text-gray-400 font-bold">
              / {stats.totalCap ?? unlimited}
            </span>
          </div>
          <span className="text-[10px] font-bold text-blue-600 block mt-0.5">
            {stats.fillPercent === null ? "" : `${stats.fillPercent}% `}
            {stats.fillPercent === null
              ? lang === "lo"
                ? "ບໍ່ຈຳກັດຈຳນວນ"
                : "No ticket limit"
              : lang === "lo"
                ? "ຂອງປີ້ທັງໝົດ"
                : "of all tickets"}
          </span>
        </div>

        {/* Gate Check-Ins */}
        <div className="p-3.5 bg-gray-50/70 rounded-2xl border border-gray-150">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400 block mb-1">
            {lang === "lo" ? "ເຂົ້າຮ່ວມງານແລ້ວ" : "Gate Check-In"}
          </span>
          <div className="text-base sm:text-lg font-black text-emerald-600 truncate">
            {stats.checkedIn}{" "}
            <span className="text-[10px] text-gray-400 font-bold">
              / {stats.totalSold}
            </span>
          </div>
          <span className="text-[10px] font-bold text-gray-400 block mt-0.5">
            {stats.pendingDoor}{" "}
            {lang === "lo" ? "ໃບຍັງບໍ່ທັນສະແກນ" : "pending gate arrival"}
          </span>
        </div>
      </div>

      {/* Graph Display Area */}
      <div className="h-64 w-full pt-2">
        {activeTab === "sales" && (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={eventTimeline}
              margin={{ top: 10, right: 10, left: -15, bottom: 0 }}
            >
              <defs>
                <linearGradient id="eventSalesGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#FF6600" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#FF6600" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#F1F5F9"
                vertical={false}
              />
              <XAxis
                dataKey="day"
                stroke="#94A3B8"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                dy={5}
              />
              <YAxis
                allowDecimals={false}
                stroke="#94A3B8"
                fontSize={10}
                tickLine={false}
                axisLine={false}
                tickFormatter={shortKip}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#1E293B",
                  borderRadius: "12px",
                  border: "none",
                  color: "#F8FAFC",
                  fontSize: "12px",
                }}
                formatter={(val: number) => [
                  `${val.toLocaleString()} ${currency}`,
                  lang === "lo" ? "ລາຍຮັບສະສົມ" : "Revenue so far",
                ]}
              />
              <Area
                type="monotone"
                dataKey="totalRevenue"
                stroke="#FF6600"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#eventSalesGrad)"
              />
            </AreaChart>
          </ResponsiveContainer>
        )}

        {activeTab === "tiers" && (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={stats.tierBreakdown}
              margin={{ top: 10, right: 10, left: -15, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#F1F5F9"
                vertical={false}
              />
              <XAxis
                dataKey="name"
                stroke="#94A3B8"
                fontSize={10}
                tickLine={false}
                axisLine={false}
                dy={5}
              />
              <YAxis
                allowDecimals={false}
                stroke="#94A3B8"
                fontSize={10}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#1E293B",
                  borderRadius: "12px",
                  border: "none",
                  color: "#F8FAFC",
                  fontSize: "12px",
                }}
                formatter={(
                  val: number,
                  _name: string,
                  item: { payload?: { available?: number | null } },
                ) => [
                  `${val} / ${item?.payload?.available ?? unlimited}`,
                  lang === "lo" ? "ປີ້ທີ່ຂາຍ" : "Tickets sold",
                ]}
              />
              <Bar dataKey="sold" radius={[6, 6, 0, 0]}>
                {stats.tierBreakdown.map((_, index) => (
                  <Cell
                    key={`tier-cell-${index}`}
                    fill={TIER_BAR_COLORS[index % TIER_BAR_COLORS.length]}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}

        {activeTab === "gates" && (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={hourlyGateData}
              margin={{ top: 10, right: 10, left: -15, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#F1F5F9"
                vertical={false}
              />
              <XAxis
                dataKey="hour"
                stroke="#94A3B8"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                dy={5}
              />
              <YAxis
                allowDecimals={false}
                stroke="#94A3B8"
                fontSize={10}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#1E293B",
                  borderRadius: "12px",
                  border: "none",
                  color: "#F8FAFC",
                  fontSize: "12px",
                }}
                formatter={(val: number) => [
                  val.toLocaleString(),
                  lang === "lo" ? "ເຊັກອິນ" : "Checked in",
                ]}
              />
              <Bar dataKey="checkedIn" fill="#10B981" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Tier Breakdown Progress Bars */}
      {stats.tierBreakdown.length > 0 && (
        <div className="space-y-2.5 pt-2 border-t border-gray-100">
          <h5 className="text-xs font-black text-adv-slate uppercase tracking-wider">
            {lang === "lo"
              ? "ຄວາມຄືບໜ້າການຂາຍແຕ່ລະປະເພດປີ້"
              : "Tier Sales vs Quota Progress"}
          </h5>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {stats.tierBreakdown.map((tier, idx) => (
              <div
                key={tier.id}
                className="p-3 bg-gray-50 rounded-xl border border-gray-150 space-y-1.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-adv-slate truncate max-w-[140px]">
                    {tier.name}
                  </span>
                  <span className="font-black text-adv-orange">
                    {tier.price.toLocaleString()} {currency}
                  </span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, tier.fillRate ?? 0)}%`,
                      backgroundColor:
                        TIER_BAR_COLORS[idx % TIER_BAR_COLORS.length],
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] text-gray-400 font-bold">
                  <span>
                    {tier.sold} / {tier.available ?? unlimited}{" "}
                    {lang === "lo" ? "ໃບ" : "tickets"}
                  </span>
                  <span className="text-adv-slate font-black">
                    {tier.fillRate === null ? "" : `${tier.fillRate}%`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default EventDetailGraphSection;
