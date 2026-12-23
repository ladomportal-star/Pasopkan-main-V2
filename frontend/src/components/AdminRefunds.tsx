import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, CircleCheck, Clock, Copy, DollarSign, Download, Eye, Plus, RotateCcw, X } from "lucide-react";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Field,
  IconButton,
  inputClass,
  Modal,
  SearchInput,
  Segmented,
  Skeleton,
  StatCard,
  StatGrid,
  StatusBadge,
  table,
  textareaClass,
  Toolbar,
} from "./admin/AdminUI";
import { api } from "../lib/api";
import { tr, trAs } from "../lib/adminI18n";

export type AdminRefundItem = {
  id: string;
  amountKip: number;
  currency: string;
  status: string;
  reason: string;
  providerRefundId?: string | null;
  createdAt: string;
  reviewedAt?: string | null;
  reviewer?: {
    firstName: string | null;
    lastName: string | null;
    email: string;
  } | null;
  payment: {
    provider: string;
    providerTransactionId: string | null;
    amountKip?: number;
    order: {
      orderNumber: string;
      eventTitle: string;
      buyerName?: string | null;
      buyerEmail?: string | null;
      buyerPhone?: string | null;
      user: {
        publicId: string | null;
        email: string;
        firstName?: string | null;
        lastName?: string | null;
        phone?: string | null;
      };
      items?: {
        id: string;
        tierName: string;
        unitPriceKip: number;
        ticketCode: string;
        status: string;
      }[];
    };
  };
};

type FilterTab = "all" | "pending" | "approved" | "rejected";

const kip = (amount: number) => `${amount.toLocaleString("en-US")} ₭`;

function refundCode(refund: AdminRefundItem) {
  const year = (refund.createdAt || "").slice(0, 4) || String(new Date().getFullYear());
  const num = (parseInt(refund.id.replace(/-/g, "").slice(0, 6), 16) % 9000) + 1000;
  return `REF-${year}-${num}`;
}

function formatDateTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function buyerDisplayName(refund: AdminRefundItem) {
  const order = refund.payment.order;
  if (order.buyerName?.trim()) return order.buyerName.trim();
  const full = [order.user.firstName, order.user.lastName].filter(Boolean).join(" ").trim();
  if (full) return full;
  return order.user.email.split("@")[0] || tr("ຜູ້ຊື້ປີ້");
}

function tierSummary(refund: AdminRefundItem) {
  const items = refund.payment.order.items ?? [];
  if (items.length === 0) return { label: "1x Standard Ticket", count: 1, ticketCode: refund.payment.order.orderNumber };
  const counts = new Map<string, number>();
  for (const item of items) {
    counts.set(item.tierName, (counts.get(item.tierName) ?? 0) + 1);
  }
  const label = [...counts.entries()].map(([name, qty]) => `${qty}x ${name}`).join(", ");
  return {
    label,
    count: items.length,
    ticketCode: items[0]?.ticketCode || refund.payment.order.orderNumber,
  };
}

function isApprovedStatus(status: string) {
  return ["approved", "processing", "succeeded"].includes(status);
}

function isRejectedStatus(status: string) {
  return ["rejected", "failed"].includes(status);
}

/** PhaJay's reply to the refund was lost, so there is no refund ID to check. */
const replyLost = (refund: AdminRefundItem) =>
  refund.status === "processing" && !refund.providerRefundId;

const ticketUsed = (refund: AdminRefundItem) =>
  (refund.payment.order.items ?? []).some((item) => item.status === "checked_in");

export default function AdminRefunds({
  token,
  initialRefunds,
  onUpdated,
}: {
  token: string | null;
  initialRefunds?: AdminRefundItem[];
  onUpdated?: () => void;
}) {
  const [refunds, setRefunds] = useState<AdminRefundItem[]>(initialRefunds ?? []);
  const [loading, setLoading] = useState(!initialRefunds);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [filter, setFilter] = useState<FilterTab>("all");
  const [topSearch, setTopSearch] = useState("");
  const [tableSearch, setTableSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [viewing, setViewing] = useState<AdminRefundItem | null>(null);
  const [creating, setCreating] = useState(false);
  const [confirmSendAll, setConfirmSendAll] = useState(false);
  const [sendProgress, setSendProgress] = useState("");
  const [markingExternal, setMarkingExternal] = useState<AdminRefundItem | null>(null);
  const [externalReference, setExternalReference] = useState("");
  const [externalNote, setExternalNote] = useState("");
  const [newReference, setNewReference] = useState("");
  const [newReason, setNewReason] = useState("");

  const authOptions = useMemo(() => ({ token, throwOnError: true as const }), [token]);

  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [pendingTotal, setPendingTotal] = useState<number | null>(null);

  const load = useCallback(
    async (cursor?: string | null) => {
      if (!token) return;
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ limit: "100" });
        if (cursor) params.set("cursor", cursor);
        const result = await api.get<{
          refunds: AdminRefundItem[];
          nextCursor?: string | null;
          summary?: { pendingApproval: number };
        }>(`/admin/refunds?${params.toString()}`, authOptions);
        const page = result.data?.refunds ?? [];
        setRefunds((current) => (cursor ? [...current, ...page] : page));
        setNextCursor(result.data?.nextCursor ?? null);
        setPendingTotal(result.data?.summary?.pendingApproval ?? null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load refunds");
      } finally {
        setLoading(false);
      }
    },
    [authOptions, token],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    let approvedKip = 0;
    for (const r of refunds) {
      if (r.status === "pending_approval") pending += 1;
      else if (isApprovedStatus(r.status)) {
        approved += 1;
        approvedKip += r.amountKip;
      } else if (isRejectedStatus(r.status)) rejected += 1;
    }
    return {
      total: refunds.length,
      // Older pages may not be loaded yet; the server count is authoritative.
      pending: pendingTotal ?? pending,
      approved,
      rejected,
      approvedKip,
    };
  }, [pendingTotal, refunds]);

  const visible = useMemo(() => {
    const query = `${topSearch} ${tableSearch}`.trim().toLowerCase();
    return refunds.filter((refund) => {
      if (filter === "pending" && refund.status !== "pending_approval") return false;
      if (filter === "approved" && !isApprovedStatus(refund.status)) return false;
      if (filter === "rejected" && !isRejectedStatus(refund.status)) return false;
      if (!query) return true;
      const tier = tierSummary(refund);
      const haystack = [
        refundCode(refund),
        refund.payment.order.orderNumber,
        tier.ticketCode,
        tier.label,
        buyerDisplayName(refund),
        refund.payment.order.buyerEmail,
        refund.payment.order.user.email,
        refund.payment.order.buyerPhone,
        refund.payment.order.user.phone,
        refund.payment.order.eventTitle,
        refund.reason,
        refund.payment.provider,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [filter, refunds, tableSearch, topSearch]);

  const pendingTargets = useMemo(() => {
    const selectedPending = refunds.filter(
      (r) => selectedIds.includes(r.id) && r.status === "pending_approval",
    );
    if (selectedPending.length > 0) return selectedPending;
    return refunds.filter((r) => r.status === "pending_approval");
  }, [refunds, selectedIds]);

  // Approved refunds ready to send to PhaJay: the selected ones, or all of them.
  const sendTargets = useMemo(() => {
    const ready = (r: AdminRefundItem) =>
      r.status === "approved" && Boolean(r.payment.providerTransactionId);
    const selected = refunds.filter((r) => selectedIds.includes(r.id) && ready(r));
    return selected.length > 0 ? selected : refunds.filter(ready);
  }, [refunds, selectedIds]);
  const sendTargetsTotal = sendTargets.reduce((sum, r) => sum + r.amountKip, 0);

  /** Sends each refund on its own, so every one goes through the server's checks and a
   *  failure doesn't stop the rest. */
  async function handleSendAll() {
    const targets = sendTargets;
    setConfirmSendAll(false);
    if (targets.length === 0) return;
    setBusyKey("batch:send");
    setError("");
    setMessage("");
    let sent = 0;
    let processing = 0;
    const failures: string[] = [];
    for (const [index, refund] of targets.entries()) {
      setSendProgress(tr("ກຳລັງສົ່ງ {0} / {1}", index + 1, targets.length));
      try {
        const result = await api.post<{ refund: { status: string } }>(
          `/admin/refunds/${refund.id}/execute`,
          undefined,
          authOptions,
        );
        const status = result.data?.refund.status;
        if (status === "succeeded") sent += 1;
        else if (status === "failed") failures.push(`${refundCode(refund)}: PhaJay failed`);
        else processing += 1;
      } catch (err) {
        failures.push(`${refundCode(refund)}: ${err instanceof Error ? err.message : "failed"}`);
      }
    }
    setSendProgress("");
    setMessage(tr("ສົ່ງໄປ PhaJay ແລ້ວ: ສຳເລັດ {0}, ກຳລັງດຳເນີນການ {1}", sent, processing));
    if (failures.length > 0)
      setError(tr("ບໍ່ສຳເລັດ {0} ລາຍການ — {1}", failures.length, failures.join(" · ")));
    setSelectedIds([]);
    await load();
    onUpdated?.();
    setBusyKey("");
  }

  async function handleMarkExternal(event: React.FormEvent) {
    event.preventDefault();
    const target = markingExternal;
    if (!target || !externalReference.trim()) return;
    setBusyKey("external");
    setError("");
    setMessage("");
    try {
      await api.post(
        `/admin/refunds/${target.id}/mark-external`,
        { reference: externalReference.trim(), note: externalNote.trim() || undefined },
        authOptions,
      );
      setMarkingExternal(null);
      setExternalReference("");
      setExternalNote("");
      setMessage(tr("ບັນທຶກການຄືນເງິນນອກລະບົບແລ້ວ"));
      await load();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record the refund");
    } finally {
      setBusyKey("");
    }
  }

  async function handleSingleAction(refund: AdminRefundItem, action: "approve" | "reject") {
    setBusyKey(`${action}:${refund.id}`);
    setError("");
    setMessage("");
    try {
      await api.post(`/admin/refunds/${refund.id}/${action}`, undefined, authOptions);
      setMessage(action === "approve" ? tr("ອະນຸມັດການຄືນເງິນແລ້ວ") : tr("ປະຕິເສດຄຳຮ້ອງຂໍຄືນເງິນແລ້ວ"));
      setSelectedIds((prev) => prev.filter((id) => id !== refund.id));
      await load();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process refund");
    } finally {
      setBusyKey("");
    }
  }

  async function handleProviderRefundAction(
    refund: AdminRefundItem,
    action: "execute" | "sync",
  ) {
    setBusyKey(`${action}:${refund.id}`);
    setError("");
    setMessage("");
    try {
      await api.post(`/admin/refunds/${refund.id}/${action}`, undefined, authOptions);
      setMessage(
        action === "execute"
          ? tr("ສົ່ງຄຳສັ່ງຄືນເງິນໄປຫາ PhaJay ສຳເລັດແລ້ວ")
          : tr("ກວດສອບສະຖານະການຄືນເງິນຈາກ PhaJay ສຳເລັດແລ້ວ"),
      );
      await load();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sync PhaJay refund");
    } finally {
      setBusyKey("");
    }
  }

  async function handleBatchAction(action: "approve" | "reject") {
    if (pendingTargets.length === 0) return;
    setBusyKey(`batch:${action}`);
    setError("");
    setMessage("");
    try {
      // The API reviews at most 100 per request and reports each outcome.
      const ids = pendingTargets.map((r) => r.id);
      const failures: string[] = [];
      let succeeded = 0;
      for (let i = 0; i < ids.length; i += 100) {
        const result = await api.post<{
          results?: Array<{ id: string; ok: boolean; error?: string }>;
        }>("/admin/refunds/batch", { ids: ids.slice(i, i + 100), action }, authOptions);
        for (const item of result.data?.results ?? []) {
          if (item.ok) succeeded += 1;
          else {
            const refund = pendingTargets.find((r) => r.id === item.id);
            failures.push(`${refund ? refundCode(refund) : item.id}: ${item.error ?? "failed"}`);
          }
        }
      }
      const done =
        action === "approve"
          ? tr("ອະນຸມັດການຄືນເງິນສຳເລັດ {0} ລາຍການ", succeeded)
          : tr("ປະຕິເສດສຳເລັດ {0} ລາຍການ", succeeded);
      setMessage(done);
      if (failures.length > 0)
        setError(tr("ບໍ່ສຳເລັດ {0} ລາຍການ — {1}", failures.length, failures.join(" · ")));
      setSelectedIds([]);
      await load();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Batch refund operation failed");
    } finally {
      setBusyKey("");
    }
  }

  async function handleCreateRefund(event: React.FormEvent) {
    event.preventDefault();
    if (!newReference.trim() || !newReason.trim()) {
      setError(tr("ກະລຸນາປ້ອນລະຫັດ Order/ປີ້ ແລະເຫດຜົນ"));
      return;
    }
    setBusyKey("create");
    setError("");
    setMessage("");
    try {
      await api.post(
        "/admin/refunds",
        {
          reference: newReference.trim(),
          reason: newReason.trim(),
        },
        authOptions,
      );
      setCreating(false);
      setNewReference("");
      setNewReason("");
      setMessage(tr("ສ້າງລາຍການຄືນເງິນໃໝ່ສຳເລັດ"));
      await load();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create refund");
    } finally {
      setBusyKey("");
    }
  }

  function exportCsv() {
    const csvCell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const rows = [
      [
        "refund_code",
        "created_at",
        "ticket_or_order",
        "buyer_name",
        "buyer_email",
        "buyer_phone",
        "provider",
        "event_title",
        "tier_summary",
        "reason",
        "amount_lak",
        "status",
      ],
      ...visible.map((refund) => {
        const tier = tierSummary(refund);
        return [
          refundCode(refund),
          formatDateTime(refund.createdAt),
          tier.ticketCode,
          buyerDisplayName(refund),
          refund.payment.order.buyerEmail || refund.payment.order.user.email,
          refund.payment.order.buyerPhone || refund.payment.order.user.phone || "",
          refund.payment.provider,
          refund.payment.order.eventTitle,
          tier.label,
          refund.reason,
          refund.amountKip,
          refund.status,
        ];
      }),
    ];
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([rows.map((row) => row.map(csvCell).join(",")).join("\r\n")], {
        type: "text/csv;charset=utf-8",
      }),
    );
    link.download = `pasopkan-refunds-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  const allVisibleSelected =
    visible.length > 0 && visible.every((item) => selectedIds.includes(item.id));

  const selectedPendingCount = refunds.filter(
    (r) => selectedIds.includes(r.id) && r.status === "pending_approval",
  ).length;

  return (
    <div className="space-y-4">
      {error && <Alert tone="error" onDismiss={() => setError("")}>{error}</Alert>}
      {message && !error && <Alert tone="success" onDismiss={() => setMessage("")}>{message}</Alert>}

      <StatGrid>
        <StatCard
          label={tr("ລໍຖ້າອະນຸມັດ")}
          value={counts.pending}
          hint={counts.pending ? tr("ຕ້ອງກວດສອບ") : tr("ບໍ່ມີລາຍການຄ້າງ")}
          icon={<Clock />}
          tone={counts.pending ? "warning" : "neutral"}
          onClick={() => setFilter("pending")}
        />
        <StatCard label={tr("ອະນຸມັດ / ຄືນແລ້ວ")} value={counts.approved} icon={<CircleCheck />} tone="success" onClick={() => setFilter("approved")} />
        <StatCard label={tr("ປະຕິເສດ / ລົ້ມເຫຼວ")} value={counts.rejected} icon={<X />} onClick={() => setFilter("rejected")} />
        <StatCard label={tr("ຍອດຄືນເງິນທີ່ອະນຸມັດ")} value={kip(counts.approvedKip)} icon={<DollarSign />} />
      </StatGrid>

      <Card padded={false}>
        <div className="border-b border-slate-100 p-3 sm:p-4">
          <Toolbar>
            <SearchInput
              value={tableSearch}
              onChange={setTableSearch}
              placeholder={tr("ຄົ້ນຫາຊື່, ລະຫັດປີ້, ກິດຈະກຳ, ເຫດຜົນ")}
              className="sm:flex-1"
            />
            <Segmented
              label={tr("ສະຖານະ")}
              value={filter}
              onChange={(value) => setFilter(value as FilterTab)}
              options={[
                { value: "all", label: tr("ທັງໝົດ"), count: counts.total },
                { value: "pending", label: tr("ລໍຖ້າ"), count: counts.pending },
                { value: "approved", label: tr("ອະນຸມັດ"), count: counts.approved },
                { value: "rejected", label: tr("ປະຕິເສດ"), count: counts.rejected },
              ]}
            />
            <div className="flex gap-2">
              <Button onClick={exportCsv} icon={<Download className="h-4 w-4" />}>CSV</Button>
              <Button variant="primary" onClick={() => setCreating(true)} icon={<Plus className="h-4 w-4" />}>
                
                {tr("ສ້າງການຄືນເງິນ")}
              </Button>
            </div>
          </Toolbar>
        </div>

        {pendingTargets.length > 0 && (
          <div className="flex flex-col gap-2 border-b border-slate-100 bg-amber-50/50 px-4 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="text-amber-900">
              {selectedPendingCount > 0
                ? tr("ເລືອກ {0} ລາຍການທີ່ລໍຖ້າອະນຸມັດ", selectedPendingCount)
                : tr("{0} ລາຍການລໍຖ້າອະນຸມັດ", pendingTargets.length)}
            </p>
            <div className="flex gap-2">
              <Button size="sm" disabled={Boolean(busyKey)} onClick={() => void handleBatchAction("reject")} icon={<X className="h-3.5 w-3.5" />}>
                {selectedPendingCount > 0 ? tr("ປະຕິເສດທີ່ເລືອກ") : tr("ປະຕິເສດທັງໝົດ")}
              </Button>
              <Button size="sm" variant="primary" disabled={Boolean(busyKey)} onClick={() => void handleBatchAction("approve")} icon={<Check className="h-3.5 w-3.5" />}>
                {selectedPendingCount > 0 ? tr("ອະນຸມັດທີ່ເລືອກ") : tr("ອະນຸມັດທັງໝົດ")}
              </Button>
            </div>
          </div>
        )}

        {sendTargets.length > 0 && (
          <div className="flex flex-col gap-2 border-b border-slate-100 bg-sky-50/60 px-4 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sky-900">
              {sendProgress || tr("{0} ລາຍການອະນຸມັດແລ້ວ ລໍຖ້າສົ່ງໄປ PhaJay · {1}", sendTargets.length, kip(sendTargetsTotal))}
            </p>
            <Button size="sm" variant="primary" disabled={Boolean(busyKey)} onClick={() => setConfirmSendAll(true)}>
              {tr("ສົ່ງທັງໝົດໄປ PhaJay")}
            </Button>
          </div>
        )}

        {loading && refunds.length === 0 ? (
          <div className="space-y-2 p-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-14" />)}</div>
        ) : visible.length === 0 ? (
          <EmptyState icon={<RotateCcw />} title={tr("ບໍ່ມີລາຍການຄືນເງິນ")} description={filter === "all" ? undefined : tr("ລອງເລືອກສະຖານະອື່ນ.")} />
        ) : (
          <>
          <ul className="divide-y divide-slate-100 md:hidden">
            {visible.map((refund) => {
              const pending = refund.status === "pending_approval";
              return (
                <li key={refund.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">{refund.payment.order.eventTitle}</p>
                      <p className="truncate text-xs text-slate-500">
                        {buyerDisplayName(refund)} · {refundCode(refund)}
                      </p>
                    </div>
                    <p className="shrink-0 font-medium tabular-nums text-slate-900">{kip(refund.amountKip)}</p>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-500">“{refund.reason}”</p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1">
                      <StatusBadge status={refund.status} />
                      {ticketUsed(refund) && <span className="text-xs font-medium text-amber-700">{tr("ປີ້ຖືກໃຊ້ແລ້ວ")}</span>}
                    </div>
                    <div className="flex items-center gap-1">
                      {pending && (
                        <>
                          <Button size="sm" variant="ghost" disabled={Boolean(busyKey)} onClick={() => void handleSingleAction(refund, "reject")}>
                            
                            {tr("ປະຕິເສດ")}
                          </Button>
                          <Button size="sm" disabled={Boolean(busyKey)} onClick={() => void handleSingleAction(refund, "approve")}>
                            
                            {tr("ອະນຸມັດ")}
                          </Button>
                        </>
                      )}
                      <IconButton label={tr("ເບິ່ງລາຍລະອຽດ")} onClick={() => setViewing(refund)}>
                        <Eye className="h-4 w-4" />
                      </IconButton>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className={`hidden md:block ${table.wrap}`}>
            <table className={`${table.table} min-w-[860px]`}>
              <thead className={table.thead}>
                <tr>
                  <th className={`${table.th} w-10`}>
                    <input
                      type="checkbox"
                      aria-label={tr("ເລືອກທັງໝົດ")}
                      checked={allVisibleSelected}
                      onChange={(event) => setSelectedIds(event.target.checked ? visible.map((item) => item.id) : [])}
                      className="h-4 w-4 rounded border-slate-300 accent-orange-600"
                    />
                  </th>
                  <th className={table.th}>{tr("ຄຳຂໍ")}</th>
                  <th className={table.th}>{tr("ຜູ້ຊື້")}</th>
                  <th className={table.th}>{tr("ກິດຈະກຳ")}</th>
                  <th className={`${table.th} text-right`}>{tr("ຍອດເງິນ")}</th>
                  <th className={table.th}>{tr("ສະຖານະ")}</th>
                  <th className={`${table.th} w-44`}><span className="sr-only">{tr("ຈັດການ")}</span></th>
                </tr>
              </thead>
              <tbody className={table.tbody}>
                {visible.map((refund) => {
                  const code = refundCode(refund);
                  const tier = tierSummary(refund);
                  const buyerEmail = refund.payment.order.buyerEmail || refund.payment.order.user.email;
                  const pending = refund.status === "pending_approval";
                  const canExecute = refund.status === "approved" && Boolean(refund.payment.providerTransactionId);
                  const canRetry = refund.status === "failed" && Boolean(refund.payment.providerTransactionId);
                  const canSync =
                    Boolean(refund.providerRefundId) && refund.status !== "succeeded";
                  return (
                    <tr key={refund.id} className={table.tr}>
                      <td className={table.td}>
                        <input
                          type="checkbox"
                          aria-label={tr("ເລືອກ {0}", code)}
                          checked={selectedIds.includes(refund.id)}
                          onChange={(event) =>
                            setSelectedIds((prev) =>
                              event.target.checked ? [...prev, refund.id] : prev.filter((id) => id !== refund.id),
                            )
                          }
                          className="h-4 w-4 rounded border-slate-300 accent-orange-600"
                        />
                      </td>
                      <td className={table.td}>
                        <div className="flex items-center gap-1 font-medium text-slate-900">
                          {code}
                          <button
                            type="button"
                            title={tr("ສຳເນົາລະຫັດ")}
                            aria-label={tr("ສຳເນົາລະຫັດ")}
                            onClick={() => void navigator.clipboard?.writeText(code)}
                            className="text-slate-300 hover:text-slate-600"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <p className="text-xs text-slate-500">{formatDateTime(refund.createdAt)}</p>
                      </td>
                      <td className={table.td}>
                        <p className="font-medium text-slate-900">{buyerDisplayName(refund)}</p>
                        <p className="max-w-[200px] truncate text-xs text-slate-500">{buyerEmail}</p>
                      </td>
                      <td className={table.td}>
                        <p className="max-w-[260px] truncate font-medium text-slate-900">{refund.payment.order.eventTitle}</p>
                        <p className="max-w-[260px] truncate text-xs text-slate-500" title={refund.reason}>
                          {tier.label} · “{refund.reason}”
                        </p>
                      </td>
                      <td className={`${table.td} whitespace-nowrap text-right`}>
                        <p className="font-medium tabular-nums text-slate-900">{kip(refund.amountKip)}</p>
                        <p className="text-xs text-slate-500">{tier.count}  {tier.count === 1 ? trAs("ປີ້", "ticket") : trAs("ປີ້", "tickets")}</p>
                      </td>
                      <td className={table.td}><div className="flex flex-wrap items-center gap-1">
                      <StatusBadge status={refund.status} />
                      {ticketUsed(refund) && <span className="text-xs font-medium text-amber-700">{tr("ປີ້ຖືກໃຊ້ແລ້ວ")}</span>}
                    </div></td>
                      <td className={table.td}>
                        <div className="flex items-center justify-end gap-1">
                          {pending && (
                            <>
                              <Button size="sm" variant="ghost" disabled={Boolean(busyKey)} onClick={() => void handleSingleAction(refund, "reject")}>
                                
                                {tr("ປະຕິເສດ")}
                              </Button>
                              <Button size="sm" disabled={Boolean(busyKey)} onClick={() => void handleSingleAction(refund, "approve")}>
                                
                                {tr("ອະນຸມັດ")}
                              </Button>
                            </>
                          )}
                          {canExecute && (
                            <Button size="sm" variant="primary" disabled={Boolean(busyKey)} onClick={() => void handleProviderRefundAction(refund, "execute")}>
                              
                              {tr("ໂອນຄືນ")}
                            </Button>
                          )}
                          {canRetry && (
                            <Button size="sm" variant="primary" disabled={Boolean(busyKey)} onClick={() => void handleProviderRefundAction(refund, "execute")}>
                              {tr("ລອງໂອນຄືນອີກຄັ້ງ")}
                            </Button>
                          )}
                          {canSync && (
                            <Button size="sm" disabled={Boolean(busyKey)} onClick={() => void handleProviderRefundAction(refund, "sync")}>
                              
                              {tr("ກວດສະຖານະ")}
                            </Button>
                          )}
                          <IconButton label={tr("ເບິ່ງລາຍລະອຽດ")} onClick={() => setViewing(refund)}>
                            <Eye className="h-4 w-4" />
                          </IconButton>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
        {nextCursor && (
          <div className="flex justify-center border-t border-slate-100 p-3">
            <Button onClick={() => void load(nextCursor)} disabled={loading}>
              {loading ? tr("ກຳລັງໂຫຼດ…") : tr("ໂຫຼດເພີ່ມ")}
            </Button>
          </div>
        )}
      </Card>

      {viewing && (
        <Modal
          title={tr("ຄຳຂໍຄືນເງິນ {0}", refundCode(viewing))}
          subtitle={formatDateTime(viewing.createdAt)}
          icon={<RotateCcw />}
          size="lg"
          onClose={() => setViewing(null)}
          footer={
            <>
              <Button onClick={() => setViewing(null)}>{tr("ປິດ")}</Button>
              {viewing.status === "pending_approval" && (
                <>
                  <Button
                    disabled={Boolean(busyKey)}
                    onClick={() => {
                      const target = viewing;
                      setViewing(null);
                      void handleSingleAction(target, "reject");
                    }}
                  >
                    
                    {tr("ປະຕິເສດ")}
                  </Button>
                  <Button
                    variant="primary"
                    disabled={Boolean(busyKey)}
                    onClick={() => {
                      const target = viewing;
                      setViewing(null);
                      void handleSingleAction(target, "approve");
                    }}
                  >
                    
                    {tr("ອະນຸມັດການຄືນເງິນ")}
                  </Button>
                </>
              )}
              {(viewing.status === "approved" || viewing.status === "failed") && Boolean(viewing.payment.providerTransactionId) && (
                <Button
                  variant="primary"
                  disabled={Boolean(busyKey)}
                  onClick={() => {
                    const target = viewing;
                    setViewing(null);
                    void handleProviderRefundAction(target, "execute");
                  }}
                >
                  
                  {viewing.status === "failed" ? tr("ລອງໂອນຄືນອີກຄັ້ງ") : tr("ໂອນຄືນຜ່ານ PhaJay")}
                </Button>
              )}
              {(viewing.status === "approved" || viewing.status === "failed" || replyLost(viewing)) && (
                <Button
                  disabled={Boolean(busyKey)}
                  onClick={() => {
                    const target = viewing;
                    setViewing(null);
                    setMarkingExternal(target);
                  }}
                >
                  {tr("ຄືນເງິນນອກລະບົບແລ້ວ")}
                </Button>
              )}
              {Boolean(viewing.providerRefundId) && viewing.status !== "succeeded" && (
                <Button
                  disabled={Boolean(busyKey)}
                  onClick={() => {
                    const target = viewing;
                    setViewing(null);
                    void handleProviderRefundAction(target, "sync");
                  }}
                >
                  
                  {tr("ກວດສະຖານະຈາກ PhaJay")}
                </Button>
              )}
            </>
          }
        >
          <dl className="grid gap-4 p-5 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-slate-500">{tr("ສະຖານະ")}</dt>
              <dd className="mt-1"><StatusBadge status={viewing.status} /></dd>
            </div>
            {replyLost(viewing) && (
              <div className="sm:col-span-2">
                <Alert tone="warning">
                  {tr("PhaJay ບໍ່ໄດ້ຕອບກັບ. ກວດໃນ PhaJay portal ກ່ອນ: ຖ້າຍັງບໍ່ໄດ້ຄືນເງິນ ໃຫ້ຄືນຢູ່ບ່ອນນັ້ນ, ແລ້ວບັນທຶກເປັນການຄືນເງິນນອກລະບົບ.")}
                </Alert>
              </div>
            )}
            {ticketUsed(viewing) && (
              <div className="sm:col-span-2">
                <Alert tone="warning">{tr("ປີ້ນີ້ຖືກສະແກນເຂົ້າງານແລ້ວ")}</Alert>
              </div>
            )}
            <div>
              <dt className="text-xs text-slate-500">{tr("ຍອດຄືນ")}</dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900">{kip(viewing.amountKip)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{tr("ຜູ້ຊື້")}</dt>
              <dd className="mt-0.5 font-medium text-slate-900">{buyerDisplayName(viewing)}</dd>
              <dd className="text-slate-500">{viewing.payment.order.buyerEmail || viewing.payment.order.user.email}</dd>
              {(viewing.payment.order.buyerPhone || viewing.payment.order.user.phone) && (
                <dd className="text-slate-500">{viewing.payment.order.buyerPhone || viewing.payment.order.user.phone}</dd>
              )}
            </div>
            <div>
              <dt className="text-xs text-slate-500">{tr("ກິດຈະກຳ")}</dt>
              <dd className="mt-0.5 font-medium text-slate-900">{viewing.payment.order.eventTitle}</dd>
              <dd className="text-slate-500">{tierSummary(viewing).label}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-slate-500">{tr("ເຫດຜົນ")}</dt>
              <dd className="mt-0.5 text-slate-700">{viewing.reason}</dd>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 font-mono text-xs text-slate-600 sm:col-span-2">
              <p>Order: {viewing.payment.order.orderNumber}</p>
              <p>Provider: {viewing.payment.provider}</p>
              {viewing.payment.providerTransactionId && <p>Transaction: {viewing.payment.providerTransactionId}</p>}
              {viewing.providerRefundId && <p>PhaJay refund: {viewing.providerRefundId}</p>}
            </div>
          </dl>
        </Modal>
      )}

      {confirmSendAll && (
        <Modal
          title={tr("ສົ່ງການຄືນເງິນທັງໝົດໄປ PhaJay?")}
          subtitle={tr("{0} ລາຍການ · {1}", sendTargets.length, kip(sendTargetsTotal))}
          icon={<RotateCcw />}
          onClose={() => setConfirmSendAll(false)}
          footer={
            <>
              <Button onClick={() => setConfirmSendAll(false)}>{tr("ຍົກເລີກ")}</Button>
              <Button variant="primary" onClick={() => void handleSendAll()}>
                {tr("ສົ່ງເງິນຄືນ")}
              </Button>
            </>
          }
        >
          <div className="space-y-3 p-5 text-sm text-slate-700">
            <p>{tr("ເງິນຈະຖືກສົ່ງຄືນຫາຜູ້ຊື້ແຕ່ລະຄົນຜ່ານ PhaJay ເທື່ອລະລາຍການ. ລາຍການທີ່ບໍ່ສຳເລັດຈະບໍ່ຢຸດລາຍການອື່ນ.")}</p>
            <Alert tone="info">{tr("ຢ່າປິດໜ້ານີ້ຈົນກວ່າຈະສົ່ງສຳເລັດ.")}</Alert>
          </div>
        </Modal>
      )}

      {markingExternal && (
        <Modal
          title={tr("ບັນທຶກການຄືນເງິນນອກລະບົບ")}
          subtitle={`${refundCode(markingExternal)} · ${kip(markingExternal.amountKip)}`}
          icon={<RotateCcw />}
          onClose={() => setMarkingExternal(null)}
        >
          <form onSubmit={(event) => void handleMarkExternal(event)}>
            <div className="space-y-4 p-5">
              <Alert tone="warning">
                {tr("ໃຊ້ສະເພາະເມື່ອເງິນຖືກໂອນຄືນແລ້ວໃນ PhaJay portal ຫຼື ທະນາຄານ. Pasopkan ຈະບໍ່ສົ່ງເງິນ; ພຽງແຕ່ຍົກເລີກປີ້, ຫັກອອກຈາກການເບີກຈ່າຍ ແລະ ແຈ້ງຜູ້ຊື້.")}
              </Alert>
              <Field label={tr("ເລກອ້າງອີງການຄືນເງິນ (PhaJay ຫຼື ທະນາຄານ)")}>
                <input
                  id="external-refund-reference"
                  required
                  value={externalReference}
                  onChange={(event) => setExternalReference(event.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label={tr("ໝາຍເຫດ (ບໍ່ບັງຄັບ)")}>
                <textarea
                  id="external-refund-note"
                  rows={2}
                  value={externalNote}
                  onChange={(event) => setExternalNote(event.target.value)}
                  className={textareaClass}
                />
              </Field>
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3 sm:flex-row sm:justify-end">
              <Button onClick={() => setMarkingExternal(null)}>{tr("ຍົກເລີກ")}</Button>
              <Button type="submit" variant="primary" disabled={busyKey === "external" || !externalReference.trim()}>
                {busyKey === "external" ? tr("ກຳລັງບັນທຶກ…") : tr("ບັນທຶກ")}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {creating && (
        <Modal title={tr("ສ້າງການຄືນເງິນ")} subtitle={tr("ສ້າງຄຳຂໍທີ່ຕ້ອງອະນຸມັດອີກຄັ້ງ")} icon={<Plus />} onClose={() => setCreating(false)}>
          <form onSubmit={(event) => void handleCreateRefund(event)}>
            <div className="space-y-4 p-5">
              <Field label={tr("ລະຫັດຄຳສັ່ງຊື້ ຫຼື ລະຫັດປີ້")}>
                <input
                  required
                  value={newReference}
                  onChange={(event) => setNewReference(event.target.value)}
                  placeholder={tr("ເຊັ່ນ ORD-… ຫຼື PSK-…")}
                  className={inputClass}
                />
              </Field>
              <Field label={tr("ເຫດຜົນ")}>
                <textarea
                  required
                  rows={3}
                  value={newReason}
                  onChange={(event) => setNewReason(event.target.value)}
                  placeholder={tr("ເປັນຫຍັງຈຶ່ງຄືນເງິນ")}
                  className={textareaClass}
                />
              </Field>
              {/* PhaJay refunds whole transactions only, so there is no amount field. */}
              <Alert tone="info">{tr("ຄືນເງິນເຕັມຈຳນວນທີ່ຊຳລະເທົ່ານັ້ນ. PhaJay ບໍ່ຮອງຮັບການຄືນເງິນບາງສ່ວນ.")}</Alert>
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3 sm:flex-row sm:justify-end">
              <Button onClick={() => setCreating(false)}>{tr("ຍົກເລີກ")}</Button>
              <Button type="submit" variant="primary" disabled={busyKey === "create"}>
                {busyKey === "create" ? tr("ກຳລັງບັນທຶກ…") : tr("ສ້າງ")}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
