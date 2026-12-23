import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Banknote, CalendarDays, CircleCheck, Clock, CreditCard, DollarSign, Download, Eye, Mail, Phone, RefreshCw, Ticket, UploadCloud, UserRound } from "lucide-react";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  inputClass,
  Modal,
  SearchInput,
  Segmented,
  Skeleton,
  StatCard,
  StatGrid,
  StatusBadge,
  Toolbar,
} from "./admin/AdminUI";
import { api } from "../lib/api";
import { adminLocale, tr, trAs } from "../lib/adminI18n";

/** Days since the payout bank changed, if within the last 30 days; otherwise null. A recent
 *  change is the first thing a stolen organizer login would make, so it is worth a call. */
function recentBankChangeDays(changedAt?: string | null) {
  if (!changedAt) return null;
  const days = Math.floor((Date.now() - new Date(changedAt).getTime()) / 86_400_000);
  return Number.isFinite(days) && days >= 0 && days < 30 ? days : null;
}

type Payout = {
  /** The recorded payout, or null for the event's sales still waiting to be paid. */
  payoutId: string | null;
  eventId: string;
  eventTitle: string;
  eventStatus: string;
  organizer: {
    id: string;
    name: string;
    bankName: string | null;
    accountNumber: string | null;
    accountHolder: string | null;
    bankUpdatedAt?: string | null;
    contactEmail?: string | null;
    contactPhone?: string | null;
    owner?: { publicId: string | null; name: string; email: string; phone: string | null };
  };
  eventDateType?: string;
  eventStartDate?: string | null;
  eventStartTime?: string | null;
  eventEndDate?: string | null;
  paidOrders?: number;
  ticketsSold?: number;
  refundedKip?: number;
  paidBy?: string | null;
  grossKip: number;
  feePercent: number;
  feeKip: number;
  payoutKip: number;
  status: "pending" | "paid";
  hasBill: boolean;
  paidAt: string | null;
  /** Refund requests still awaiting a decision; the server refuses the payout until 0. */
  pendingRefunds?: number;
  /** Net sales this event's recorded payouts already covered. */
  alreadyPaidGrossKip?: number;
  /** The account a recorded payout went to; the organizer may have changed it since. */
  paidTo?: Pick<Payout["organizer"], "bankName" | "accountNumber" | "accountHolder"> | null;
};

type Filter = "all" | "pending" | "paid";

/** "18 Dec 2026, 19:00" (or a range), "Booking event", or "" when unknown. */
function eventWhen(payout: Payout): string {
  if (payout.eventDateType === "booking") return trAs("ກິດຈະກຳແບບຈອງ", "Booking event");
  if (!payout.eventStartDate) return "";
  const fmt = (day: string) =>
    new Date(`${day}T00:00:00`).toLocaleDateString(adminLocale(), { day: "numeric", month: "short", year: "numeric" });
  const start = fmt(payout.eventStartDate) + (payout.eventStartTime ? `, ${payout.eventStartTime}` : "");
  return payout.eventEndDate && payout.eventEndDate !== payout.eventStartDate ? `${start} – ${fmt(payout.eventEndDate)}` : start;
}

/** True once the event's last day is over (Laos time is close enough for a hint). */
function eventOver(payout: Payout): boolean {
  const last = payout.eventEndDate || payout.eventStartDate;
  return Boolean(last) && new Date(`${last}T23:59:59+07:00`).getTime() < Date.now();
}

/** An event can have several rows: one per recorded payout, plus the sales still waiting. */
const rowKey = (payout: Payout) => payout.payoutId ?? `next:${payout.eventId}`;

const MAX_BILL_BYTES = 5 * 1024 * 1024;
const kip = (amount: number) => `${amount.toLocaleString("en-US")} ₭`;

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the image file"));
    reader.readAsDataURL(file);
  });
}

/** Admin payouts: per-event organizer payout with editable fee and bill upload (real backend API). */
export default function AdminPayouts({ token }: { token: string | null }) {
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [feeDraft, setFeeDraft] = useState("");
  const fileInput = useRef<HTMLInputElement | null>(null);
  const uploadTarget = useRef<Payout | null>(null);
  /** A receipt chosen for a first payment, waiting for the admin to confirm the amount. */
  const [confirming, setConfirming] = useState<{ payout: Payout; file: File; preview: string } | null>(null);

  const [viewing, setViewing] = useState<{ payout: Payout; url: string } | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const options = useMemo(() => ({ token, throwOnError: true as const }), [token]);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const result = await api.get<{ payouts: Payout[] }>("/admin/payouts", options);
      // Money still to send comes first; otherwise the server's order is kept.
      const rank = (payout: Payout) => (payout.status === "pending" ? 0 : 1);
      setPayouts([...(result.data?.payouts ?? [])].sort((a, b) => rank(a) - rank(b)));
      setLoadFailed(false);
    } catch (err) {
      setLoadFailed(true);
      setError(err instanceof Error ? err.message : "Could not load payouts");
    } finally {
      setLoading(false);
    }
  }, [options, token]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return payouts.filter(
      (payout) =>
        (filter === "all" || payout.status === filter) &&
        (!needle ||
          [payout.eventTitle, payout.organizer.name]
            .some((value) => value.toLowerCase().includes(needle))),
    );
  }, [filter, payouts, search]);

  const totalProfitKip = visible.reduce((sum, payout) => sum + payout.feeKip, 0);

  async function saveFee(payout: Payout) {
    const feePercent = Number(feeDraft);
    if (!feeDraft.trim() || !Number.isInteger(feePercent) || feePercent < 0 || feePercent > 100) {
      setError(tr("ຄ່າທຳນຽມຕ້ອງເປັນຕົວເລກເຕັມ 0–100"));
      return;
    }
    setBusyKey(`fee:${payout.eventId}`);
    setError("");
    try {
      await api.patch(`/admin/payouts/${payout.eventId}`, { feePercent }, options);
      setEditingId(null);
      setMessage(tr("ບັນທຶກຄ່າທຳນຽມແລ້ວ"));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the fee");
    } finally {
      setBusyKey("");
    }
  }

  async function chooseBill(payout: Payout, file: File) {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError(tr("ຮອງຮັບສະເພາະຮູບ PNG, JPEG ຫຼື WebP"));
      return;
    }
    if (file.size > MAX_BILL_BYTES) {
      setError(tr("ຮູບຕ້ອງບໍ່ເກີນ 5 MB"));
      return;
    }
    setError("");
    if (payout.status === "paid") {
      await uploadBill(payout, file);
      return;
    }
    try {
      setConfirming({ payout, file, preview: await readAsDataUrl(file) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read the image file");
    }
  }

  async function uploadBill(payout: Payout, file: File) {
    setBusyKey(`bill:${rowKey(payout)}`);
    setError("");
    setMessage("");
    try {
      const dataUrl = await readAsDataUrl(file);
      await api.post(
        `/admin/payouts/${payout.eventId}/bill`,
        { dataUrl, ...(payout.payoutId ? { payoutId: payout.payoutId } : { expectedPayoutKip: payout.payoutKip }) },
        options,
      );
      await load();
      setMessage(payout.payoutId ? tr("ປ່ຽນບິນແລ້ວ") : tr("ອັບໂຫຼດບິນແລ້ວ — ສະຖານະເປັນ ຈ່າຍແລ້ວ"));
    } catch (err) {
      // The usual refusal is that the amount changed, so show the new one with the reason.
      await load();
      setError(err instanceof Error ? err.message : "Bill upload failed");
    } finally {
      setBusyKey("");
    }
  }

  async function viewBill(payout: Payout) {
    setBusyKey(`view:${rowKey(payout)}`);
    setError("");
    try {
      const result = await api.get<{ url: string }>(`/admin/payouts/${payout.eventId}/bill?payoutId=${payout.payoutId}`, options);
      if (!result.data?.url) throw new Error("Bill image is unavailable");
      setViewing({ payout, url: result.data.url });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open the bill");
    } finally {
      setBusyKey("");
    }
  }

  function exportCsv() {
    const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
    // Spreadsheets would run text starting with = + - @ as a formula, and turn account and
    // phone numbers into rounded numbers; ="…" keeps both exactly as written.
    const csvCell = (value: unknown) => {
      const text = String(value ?? "");
      const literal = typeof value === "string" && (/^[=+\-@\t\r]/.test(text) || /^\d{5,}$/.test(text));
      return literal ? quote(`=${quote(text)}`) : quote(text);
    };
    const laoTime = (iso: string | null) =>
      iso ? new Date(iso).toLocaleString("sv-SE", { timeZone: "Asia/Vientiane" }) : "";
    const rows = [
      ["event", "event_date", "organizer", "owner_name", "owner_id", "owner_phone", "owner_email", "event_tickets_sold", "event_paid_orders", "event_refunded_lak", "bank", "account_holder", "account_number", "gross_lak", "fee_percent", "fee_lak", "payout_lak", "status", "paid_at", "paid_by"],
      ...visible.map((payout) => {
        const bank = payout.status === "paid" ? payout.paidTo : payout.organizer;
        return [
        payout.eventTitle,
        payout.eventStartDate,
        payout.organizer.name,
        payout.organizer.owner?.name,
        payout.organizer.owner?.publicId,
        payout.organizer.owner?.phone,
        payout.organizer.owner?.email,
        payout.ticketsSold,
        payout.paidOrders,
        payout.refundedKip,
        bank?.bankName,
        bank?.accountHolder,
        bank?.accountNumber,
        payout.grossKip,
        payout.feePercent,
        payout.feeKip,
        payout.payoutKip,
        payout.status,
        laoTime(payout.paidAt),
        payout.paidBy,
        ];
      }),
    ];
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      // The byte-order mark makes Excel read Lao text correctly.
      new Blob(["\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n")], {
        type: "text/csv;charset=utf-8",
      }),
    );
    link.download = `pasopkan-payouts-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  // Never show 0 ₭ for figures that did not load.
  const known = (amount: number) => (payouts.length === 0 && (loading || loadFailed) ? "—" : kip(amount));
  const pendingTotal = payouts.filter((p) => p.status === "pending").reduce((sum, p) => sum + p.payoutKip, 0);
  const paidTotal = payouts.filter((p) => p.status === "paid").reduce((sum, p) => sum + p.payoutKip, 0);
  const pendingCount = payouts.filter((p) => p.status === "pending").length;

  return (
    <div className="space-y-4">
      <input
        ref={fileInput}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          const target = uploadTarget.current;
          event.target.value = "";
          if (file && target) void chooseBill(target, file);
        }}
      />

      {error && <Alert tone="error" onDismiss={() => setError("")}>{error}</Alert>}
      {message && !error && <Alert tone="success" onDismiss={() => setMessage("")}>{message}</Alert>}

      <StatGrid cols={3}>
        <StatCard label={tr("ລໍຖ້າໂອນ")} value={known(pendingTotal)} hint={tr("{0} ກິດຈະກຳ", pendingCount)} icon={<Clock />} tone={pendingCount ? "warning" : "neutral"} />
        <StatCard label={tr("ໂອນແລ້ວ")} value={known(paidTotal)} icon={<CircleCheck />} tone="success" />
        <StatCard label={tr("ຄ່າທຳນຽມລະບົບ")} value={known(totalProfitKip)} hint={tr("ຕາມຕົວກັ່ນຕອງທີ່ເລືອກ")} icon={<DollarSign />} />
      </StatGrid>

      <Card padded={false}>
        <div className="border-b border-slate-100 p-3 sm:p-4">
          <Toolbar>
            <SearchInput value={search} onChange={setSearch} placeholder={tr("ຄົ້ນຫາກິດຈະກຳ ຫຼື ຜູ້ຈັດງານ")} className="sm:flex-1" />
            <Segmented
              label={tr("ສະຖານະການໂອນ")}
              value={filter}
              onChange={(value) => setFilter(value as Filter)}
              options={[
                { value: "all", label: tr("ທັງໝົດ"), count: payouts.length },
                { value: "pending", label: tr("ລໍຖ້າໂອນ"), count: pendingCount },
                { value: "paid", label: tr("ໂອນແລ້ວ"), count: payouts.length - pendingCount },
              ]}
            />
            <div className="flex gap-2">
              <Button onClick={() => void load()} disabled={loading} icon={<RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />}>
                
                {tr("ໂຫຼດໃໝ່")}
              </Button>
              <Button onClick={exportCsv} icon={<Download className="h-4 w-4" />}>{tr("ສົ່ງອອກ CSV")}</Button>
            </div>
          </Toolbar>
        </div>

        {loading && payouts.length === 0 ? (
          <div className="space-y-3 p-4">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-28" />)}</div>
        ) : loadFailed && payouts.length === 0 ? (
          <EmptyState icon={<Banknote />} title={tr("ໂຫຼດລາຍການເບີກຈ່າຍບໍ່ໄດ້")} description={tr("ກົດ ໂຫຼດໃໝ່ ເພື່ອລອງອີກຄັ້ງ.")} />
        ) : visible.length === 0 ? (
          <EmptyState icon={<Banknote />} title={tr("ບໍ່ມີລາຍການເບີກຈ່າຍ")} description={tr("ກິດຈະກຳທີ່ມີຍອດຂາຍຈະປາກົດຢູ່ບ່ອນນີ້.")} />
        ) : (
          <ul className="divide-y divide-slate-100">
            {visible.map((payout) => {
              const paid = payout.status === "paid";
              const editing = !paid && editingId === payout.eventId;
              const bank = paid ? payout.paidTo : payout.organizer;
              const missingBank = !bank?.bankName || !bank?.accountNumber;
              return (
                <li key={rowKey(payout)} className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_300px]">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="min-w-0 truncate font-semibold text-slate-900">{payout.eventTitle}</h3>
                      <StatusBadge status={paid ? "paid" : "pending"} />
                    </div>
                    <p className="mt-0.5 text-sm text-slate-500">
                      {payout.organizer.name}
                      {paid && payout.paidAt ? tr(" · ໂອນເມື່ອ {0}", new Date(payout.paidAt).toLocaleDateString("en-GB")) : ""}
                      {paid && payout.paidBy ? tr(" ໂດຍ {0}", payout.paidBy) : ""}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                      {eventWhen(payout) && (
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
                          {eventWhen(payout)}
                          {payout.eventDateType !== "booking" && (
                            <span className={`ml-1 rounded px-1.5 py-px text-[11px] font-medium ${eventOver(payout) ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                              {eventOver(payout) ? tr("ຈັດງານແລ້ວ") : tr("ຍັງບໍ່ທັນຈັດງານ")}
                            </span>
                          )}
                        </span>
                      )}
                      {payout.ticketsSold !== undefined && (
                        <span className="inline-flex items-center gap-1">
                          <Ticket className="h-3.5 w-3.5 text-slate-400" />
                          {tr("ທັງກິດຈະກຳ: {0} ປີ້ · {1} ຄຳສັ່ງຊື້ທີ່ຈ່າຍແລ້ວ", payout.ticketsSold, payout.paidOrders ?? 0)}
                        </span>
                      )}
                      {(payout.refundedKip ?? 0) > 0 && (
                        <span className="text-rose-700">{tr("ຄືນເງິນແລ້ວ {0}", kip(payout.refundedKip ?? 0))}</span>
                      )}
                    </div>
                    {payout.organizer.owner && (
                      <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-sm">
                        <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                          <UserRound className="h-3.5 w-3.5" />
                          {tr("ເຈົ້າຂອງບັນຊີຜູ້ຈັດງານ")}
                        </p>
                        <p className="mt-1 font-medium text-slate-900">
                          {payout.organizer.owner.name || "—"}
                          {payout.organizer.owner.publicId && (
                            <span className="ml-2 font-mono text-xs font-normal text-slate-500">{payout.organizer.owner.publicId}</span>
                          )}
                        </p>
                        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                          {(payout.organizer.owner.phone || payout.organizer.contactPhone) && (
                            <span className="inline-flex items-center gap-1">
                              <Phone className="h-3.5 w-3.5 text-slate-400" />
                              {payout.organizer.owner.phone || payout.organizer.contactPhone}
                            </span>
                          )}
                          {(payout.organizer.owner.email || payout.organizer.contactEmail) && (
                            <span className="inline-flex items-center gap-1 break-all">
                              <Mail className="h-3.5 w-3.5 text-slate-400" />
                              {payout.organizer.owner.email || payout.organizer.contactEmail}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                    {!paid && (payout.alreadyPaidGrossKip ?? 0) > 0 && (
                      <p className="mt-3 text-xs text-slate-600">
                        {tr("ຍອດຂາຍ {0} ໂອນໄປກ່ອນໜ້ານີ້ແລ້ວ. ລາຍການນີ້ນັບສະເພາະຍອດຂາຍທີ່ຍັງບໍ່ໄດ້ໂອນ.", kip(payout.alreadyPaidGrossKip ?? 0))}
                      </p>
                    )}
                    <dl className="mt-3 grid gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 text-sm sm:grid-cols-3">
                      <div className="bg-white p-3">
                        <dt className="text-xs text-slate-500">{tr("ຍອດຂາຍສຸດທິ")}</dt>
                        <dd className="mt-0.5 font-medium tabular-nums text-slate-900">{kip(payout.grossKip)}</dd>
                      </div>
                      <div className="bg-white p-3">
                        <dt className="flex items-center gap-1 text-xs text-slate-500">
                          
                          {tr("ຄ່າທຳນຽມ")}
                          {!paid && !editing && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(payout.eventId);
                                setFeeDraft(String(payout.feePercent));
                              }}
                              className="font-medium text-orange-600 hover:underline"
                            >
                              
                              {tr("ແກ້ໄຂ")}
                            </button>
                          )}
                        </dt>
                        {editing ? (
                          <dd className="mt-1 flex flex-wrap items-center gap-1.5">
                            <input
                              aria-label={tr("ຄ່າທຳນຽມ (%)")}
                              type="number"
                              min={0}
                              max={100}
                              step={1}
                              value={feeDraft}
                              onChange={(event) => setFeeDraft(event.target.value)}
                              className={`${inputClass} h-8 w-16 px-2`}
                            />
                            <span className="text-xs text-slate-500">%</span>
                            <Button size="sm" variant="primary" onClick={() => void saveFee(payout)} disabled={busyKey === `fee:${payout.eventId}`}>{tr("ບັນທຶກ")}</Button>
                            <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>{tr("ຍົກເລີກ")}</Button>
                          </dd>
                        ) : (
                          <dd className="mt-0.5 font-medium tabular-nums text-slate-900">
                            −{kip(payout.feeKip)} <span className="text-xs font-normal text-slate-500">({payout.feePercent}%)</span>
                          </dd>
                        )}
                      </div>
                      <div className="bg-white p-3">
                        <dt className="text-xs text-slate-500">{tr("ຍອດໂອນ")}</dt>
                        <dd className="mt-0.5 font-semibold tabular-nums text-emerald-700">{kip(payout.payoutKip)}</dd>
                      </div>
                    </dl>
                  </div>

                  <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                    <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                      <CreditCard className="h-3.5 w-3.5" />  {paid ? tr("ໂອນເຂົ້າບັນຊີ") : tr("ບັນຊີຮັບເງິນ")}
                    </p>
                    {missingBank && paid ? (
                      <p className="text-sm text-slate-600">{tr("ເບິ່ງບັນຊີໃນບິນ")}</p>
                    ) : missingBank ? (
                      <Alert tone="warning">{tr("ຜູ້ຈັດງານຍັງບໍ່ໄດ້ຕັ້ງບັນຊີທະນາຄານ. ຕ້ອງເພີ່ມບັນຊີກ່ອນ ຈຶ່ງບັນທຶກການໂອນໄດ້.")}</Alert>
                    ) : (
                      <div className="text-sm">
                        <p className="font-medium text-slate-900">{bank.accountHolder || "—"}</p>
                        <p className="text-slate-600">
                          {bank.bankName} · <span className="font-mono">{bank.accountNumber}</span>
                        </p>
                      </div>
                    )}
                    {!paid && !missingBank && recentBankChangeDays(payout.organizer.bankUpdatedAt) !== null && (
                      <Alert tone="warning">
                        {tr(
                          "ບັນທຶກບັນຊີທະນາຄານເມື່ອ {0} ວັນກ່ອນ. ໂທຫາຜູ້ຈັດງານເພື່ອຢືນຢັນກ່ອນໂອນເງິນ.",
                          recentBankChangeDays(payout.organizer.bankUpdatedAt),
                        )}
                      </Alert>
                    )}
                    {!paid && (payout.pendingRefunds ?? 0) > 0 && (
                      <Alert tone="warning">
                        {tr("ມີຄຳຂໍຄືນເງິນ {0} ລາຍການລໍຖ້າຢູ່. ອະນຸມັດ ຫຼື ປະຕິເສດກ່ອນ ຈຶ່ງໂອນເງິນໃຫ້ຜູ້ຈັດງານໄດ້.", payout.pendingRefunds)}
                      </Alert>
                    )}
                    <div className="mt-auto flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant={paid ? "secondary" : "primary"}
                        onClick={() => {
                          uploadTarget.current = payout;
                          fileInput.current?.click();
                        }}
                        disabled={busyKey === `bill:${rowKey(payout)}` || (!paid && (missingBank || (payout.pendingRefunds ?? 0) > 0))}
                        icon={<UploadCloud className="h-3.5 w-3.5" />}
                      >
                        {busyKey === `bill:${rowKey(payout)}`
                          ? tr("ກຳລັງອັບໂຫຼດ…")
                          : paid
                            ? tr("ປ່ຽນບິນ")
                            : tr("ອັບໂຫຼດບິນ ແລະ ໝາຍວ່າໂອນແລ້ວ")}
                      </Button>
                      {payout.hasBill && (
                        <Button size="sm" variant="ghost" onClick={() => void viewBill(payout)} disabled={busyKey === `view:${rowKey(payout)}`} icon={<Eye className="h-3.5 w-3.5" />}>
                          
                          {tr("ເບິ່ງບິນ")}
                        </Button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {viewing && (
        <Modal
          title={tr("ບິນການໂອນ")}
          subtitle={`${viewing.payout.eventTitle} · ${kip(viewing.payout.payoutKip)}`}
          icon={<Banknote />}
          onClose={() => setViewing(null)}
        >
          <div className="p-5">
            <img src={viewing.url} alt={tr("ບິນການໂອນ")} className="max-h-[65vh] w-full object-contain" />
          </div>
        </Modal>
      )}

      {confirming && (
        <Modal
          title={tr("ຢືນຢັນວ່າໂອນເງິນແລ້ວ?")}
          subtitle={confirming.payout.eventTitle}
          icon={<Banknote />}
          onClose={() => setConfirming(null)}
          footer={
            <>
              <Button onClick={() => setConfirming(null)}>{tr("ຍົກເລີກ")}</Button>
              <Button
                variant="primary"
                onClick={() => {
                  const { payout, file } = confirming;
                  setConfirming(null);
                  void uploadBill(payout, file);
                }}
              >
                {tr("ຢືນຢັນ: ໂອນແລ້ວ {0}", kip(confirming.payout.payoutKip))}
              </Button>
            </>
          }
        >
          <div className="space-y-4 p-5 text-sm">
            <div>
              <p className="text-xs text-slate-500">{tr("ຍອດໂອນ")}</p>
              <p className="text-xl font-semibold tabular-nums text-emerald-700">{kip(confirming.payout.payoutKip)}</p>
              <p className="mt-1 text-slate-700">
                {`${confirming.payout.organizer.accountHolder || confirming.payout.organizer.name} · ${confirming.payout.organizer.bankName} ${confirming.payout.organizer.accountNumber}`}
              </p>
            </div>
            {!(confirming.payout.eventDateType !== "booking" && eventOver(confirming.payout)) && (
              <Alert tone="warning">
                {tr("ກິດຈະກຳນີ້ຍັງບໍ່ຈົບ. ຍອດຂາຍຫຼັງຈາກນີ້ຈະໄປຢູ່ການໂອນຄັ້ງຕໍ່ໄປ. ການຄືນເງິນຈະຫັກຈາກຍອດທີ່ຍັງບໍ່ໄດ້ໂອນ; ຖ້າຍອດບໍ່ພໍ ຈະອະນຸມັດຄືນເງິນບໍ່ໄດ້.")}
              </Alert>
            )}
            <p className="text-slate-500">{tr("ກວດໃຫ້ແນ່ໃຈວ່າຍອດໃນບິນກົງກັນ. ການໝາຍວ່າໂອນແລ້ວ ຍົກເລີກບໍ່ໄດ້.")}</p>
            <img src={confirming.preview} alt={tr("ບິນການໂອນ")} className="max-h-72 w-full rounded-lg border border-slate-200 object-contain" />
          </div>
        </Modal>
      )}
    </div>
  );
}
