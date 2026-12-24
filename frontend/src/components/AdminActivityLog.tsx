import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, Banknote, CalendarDays, Download, FileText, RefreshCw, Users } from "lucide-react";
import { Alert, Button, Card, EmptyState, SearchInput, Segmented, Skeleton, Toolbar } from "./admin/AdminUI";
import { api } from "../lib/api";
import { adminLanguage, adminLocale, tr } from "../lib/adminI18n";
import { useLanguage } from "../context/LanguageContext";

/** Lao names for the activity labels below (the English text is the key). */
const ACTION_LO: Record<string, string> = {
  "User role changed": "ປ່ຽນບົດບາດຜູ້ໃຊ້",
  "User suspended": "ລະງັບຜູ້ໃຊ້",
  "User reactivated": "ເປີດໃຊ້ຜູ້ໃຊ້ຄືນ",
  "User profile updated": "ແກ້ໄຂຂໍ້ມູນຜູ້ໃຊ້",
  "User deleted": "ລົບຜູ້ໃຊ້",
  "Organizer updated": "ແກ້ໄຂຂໍ້ມູນຜູ້ຈັດງານ",
  "Organizer approved": "ອະນຸມັດຜູ້ຈັດງານ",
  "Organizer rejected": "ປະຕິເສດຜູ້ຈັດງານ",
  "Organizer terms accepted": "ຍອມຮັບເງື່ອນໄຂຜູ້ຈັດງານ",
  "Event approved": "ອະນຸມັດກິດຈະກຳ",
  "Event rejected": "ປະຕິເສດກິດຈະກຳ",
  "Event submitted": "ສົ່ງກິດຈະກຳໃຫ້ກວດ",
  "Event completed": "ກິດຈະກຳສຳເລັດ",
  "Event status updated": "ປ່ຽນສະຖານະກິດຈະກຳ",
  "Event cancelled": "ຍົກເລີກກິດຈະກຳ",
  "Asked to pause ticket sales": "ຂໍຢຸດຂາຍປີ້ຊົ່ວຄາວ",
  "Pause request withdrawn": "ຖອນຄຳຂໍຢຸດຂາຍປີ້",
  "Pause request rejected": "ປະຕິເສດຄຳຂໍຢຸດຂາຍປີ້",
  "Ticket sales paused": "ຢຸດຂາຍປີ້ຊົ່ວຄາວ",
  "Ticket sales opened again": "ເປີດຂາຍປີ້ຄືນ",
  "Event terms accepted": "ຍອມຮັບເງື່ອນໄຂກິດຈະກຳ",
  "Event staff assigned": "ເພີ່ມພະນັກງານກິດຈະກຳ",
  "Event staff revoked": "ຖອນພະນັກງານກິດຈະກຳ",
  "Payout fee updated": "ປ່ຽນຄ່າທຳນຽມການເບີກຈ່າຍ",
  "Payout marked paid": "ໂອນເງິນໃຫ້ຜູ້ຈັດງານແລ້ວ",
  "Payout bill updated": "ປ່ຽນໃບບິນການໂອນ",
  "Refund approved": "ອະນຸມັດການຄືນເງິນ",
  "Refund rejected": "ປະຕິເສດການຄືນເງິນ",
  "Refund created": "ສ້າງການຄືນເງິນ",
  "Order expired": "ຄຳສັ່ງຊື້ໝົດເວລາ",
  "Notification sent": "ສົ່ງການແຈ້ງເຕືອນ",
  "Site settings updated": "ແກ້ໄຂການຕັ້ງຄ່າເວັບໄຊ",
  "Blog article created": "ສ້າງບົດຄວາມ",
  "Blog article updated": "ແກ້ໄຂບົດຄວາມ",
  "Blog status changed": "ປ່ຽນສະຖານະບົດຄວາມ",
  "Blog article deleted": "ລົບບົດຄວາມ",
  System: "ລະບົບ",
  "Admin User": "ຜູ້ດູແລ",
};
const inLao = (english: string) => (adminLanguage() === "lo" ? ACTION_LO[english] ?? english : english);

export type AdminAuditLogItem = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  targetName?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
  actor: {
    publicId: string | null;
    email?: string | null;
    firstName: string | null;
    lastName: string | null;
  } | null;
};

/** "accountNumber: 123 → 456" for each field the audit entry recorded as changed. */
function describeChanges(meta: Record<string, unknown>): string {
  const changes = meta.changes;
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) return "";
  const show = (value: unknown) => (value === null || value === "" ? "—" : String(value));
  return Object.entries(changes as Record<string, { from?: unknown; to?: unknown }>)
    .map(([field, change]) => `${field}: ${show(change?.from)} → ${show(change?.to)}`)
    .join(" · ");
}

function withChanges(target: string, meta: Record<string, unknown>) {
  const changes = describeChanges(meta);
  return changes ? `${target} — ${changes}` : target;
}

function formatActionAndDetails(log: AdminAuditLogItem): {
  actionLabel: string;
  details: string;
} {
  const meta =
    log.metadata && typeof log.metadata === "object" && !Array.isArray(log.metadata)
      ? log.metadata
      : {};
  const target = log.targetName || `${log.entityType} ${log.entityId.slice(0, 8)}`;

  switch (log.action) {
    case "user.access_updated": {
      const prevRole = typeof meta.previousRole === "string" ? meta.previousRole : null;
      const nextRole = typeof meta.role === "string" ? meta.role : null;
      const prevSusp = typeof meta.previousSuspended === "boolean" ? meta.previousSuspended : null;
      const nextSusp = typeof meta.suspended === "boolean" ? meta.suspended : null;
      if (prevRole && nextRole && prevRole !== nextRole) {
        return {
          actionLabel: "User role changed",
          details: `${target} changed to ${nextRole}`,
        };
      }
      if (prevSusp !== null && nextSusp !== null && prevSusp !== nextSusp) {
        return {
          actionLabel: nextSusp ? "User suspended" : "User reactivated",
          details: target,
        };
      }
      return {
        actionLabel: "User profile updated",
        details: withChanges(target, meta),
      };
    }
    case "user.deleted":
      return {
        actionLabel: "User deleted",
        details: target,
      };
    case "organizer.profile_updated":
      return {
        actionLabel: "Organizer updated",
        details: withChanges(target, meta),
      };
    case "organizer.approved":
      return {
        actionLabel: "Organizer approved",
        details: target,
      };
    case "organizer.rejected":
      return {
        actionLabel: "Organizer rejected",
        details: target,
      };
    case "organizer.self_activated":
      return {
        actionLabel: "User role changed",
        details: `${target} changed to organizer`,
      };
    case "organizer.terms_accepted":
      return {
        actionLabel: "Organizer terms accepted",
        details: target,
      };
    case "event.status": {
      const after = typeof meta.after === "string" ? meta.after : "";
      if (after === "published") {
        return { actionLabel: "Event approved", details: target };
      }
      if (after === "rejected") {
        return { actionLabel: "Event rejected", details: target };
      }
      if (after === "pending_review") {
        return { actionLabel: "Event submitted", details: target };
      }
      if (after === "completed") {
        return { actionLabel: "Event completed", details: target };
      }
      return {
        actionLabel: "Event status updated",
        details: after ? `${target} (${after})` : target,
      };
    }
    case "event.cancelled":
      return {
        actionLabel: "Event cancelled",
        details: target,
      };
    case "event.sales_pause_requested":
    case "event.sales_paused":
    case "event.sales_pause_rejected": {
      const reason = meta.rejectionReason ?? meta.reason;
      return {
        actionLabel:
          log.action === "event.sales_paused"
            ? "Ticket sales paused"
            : log.action === "event.sales_pause_requested"
              ? "Asked to pause ticket sales"
              : "Pause request rejected",
        details: typeof reason === "string" ? `${target} — ${reason}` : target,
      };
    }
    case "event.sales_pause_withdrawn":
      return { actionLabel: "Pause request withdrawn", details: target };
    case "event.sales_reopened":
      return { actionLabel: "Ticket sales opened again", details: target };
    case "event.terms_accepted":
      return {
        actionLabel: "Event terms accepted",
        details: target,
      };
    case "event.staff.assigned":
      return {
        actionLabel: "Event staff assigned",
        details: target,
      };
    case "event.staff.revoked":
      return {
        actionLabel: "Event staff revoked",
        details: target,
      };
    case "payout.fee_updated": {
      const fee = typeof meta.feePercent === "number" ? `${meta.feePercent}%` : "";
      return {
        actionLabel: "Payout fee updated",
        details: fee ? `${target} (${fee})` : target,
      };
    }
    case "payout.marked_paid":
      return {
        actionLabel: "Payout marked paid",
        details: typeof meta.payoutKip === "number" ? `${target} (${meta.payoutKip.toLocaleString("en-US")} ₭)` : target,
      };
    case "payout.bill_replaced":
      return {
        actionLabel: "Payout bill updated",
        details: target,
      };
    case "refund.approved":
      return {
        actionLabel: "Refund approved",
        details: target,
      };
    case "refund.rejected":
      return {
        actionLabel: "Refund rejected",
        details: target,
      };
    case "refund.refused_by_provider":
      return {
        actionLabel: "PhaJay refused the refund",
        details: typeof meta.error === "string" ? `${target} — ${meta.error}` : target,
      };
    case "refund.provider_reply_lost":
      return {
        actionLabel: "No reply from PhaJay for refund",
        details: target,
      };
    case "refund.created":
      return {
        actionLabel: "Refund created",
        details: target,
      };
    case "order.expired":
      return {
        actionLabel: "Order expired",
        details: target,
      };
    case "notification.broadcast":
      return {
        actionLabel: "Notification sent",
        details: target,
      };
    case "site_settings.updated":
      return {
        actionLabel: "Site settings updated",
        details:
          log.entityId.replace(/_/g, " ") +
          (Array.isArray(meta.changedKeys) && meta.changedKeys.length > 0
            ? ` — ${meta.changedKeys.join(", ")}`
            : ""),
      };
    case "blog.created":
      return {
        actionLabel: "Blog article created",
        details: typeof meta.title === "string" ? meta.title : target,
      };
    case "blog.updated":
      return {
        actionLabel: "Blog article updated",
        details: typeof meta.title === "string" ? meta.title : target,
      };
    case "blog.status_changed":
      return {
        actionLabel: "Blog status changed",
        details: `${typeof meta.title === "string" ? meta.title : target} (${meta.isPublished ? "Published" : "Draft"})`,
      };
    case "blog.deleted":
      return {
        actionLabel: "Blog article deleted",
        details: typeof meta.title === "string" ? meta.title : target,
      };
    default: {
      const words = log.action
        .replace(/[._]/g, " ")
        .replace(/^\w/, (c) => c.toUpperCase());
      return {
        actionLabel: words,
        details: target,
      };
    }
  }
}

function formatActor(actor: AdminAuditLogItem["actor"]): string {
  if (!actor) return "System";
  const name = [actor.firstName, actor.lastName].filter(Boolean).join(" ").trim();
  if (name) return name;
  if (actor.email) return actor.email.split("@")[0] || actor.email;
  if (actor.publicId) return `Admin (${actor.publicId})`;
  return "Admin User";
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(adminLanguage() === "en" ? "en-US" : adminLocale(), {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  })
    .format(date)
    .toUpperCase();
}

export default function AdminActivityLog({
  token,
  initialLogs,
}: {
  token: string | null;
  initialLogs?: AdminAuditLogItem[];
}) {
  const [logs, setLogs] = useState<AdminAuditLogItem[]>(initialLogs ?? []);
  const [loading, setLoading] = useState(!initialLogs);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const { lang } = useLanguage();

  const authOptions = useMemo(() => ({ token, throwOnError: true as const }), [token]);

  const [nextCursor, setNextCursor] = useState<string | null>(null);

  const load = useCallback(async (cursor?: string | null) => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ limit: "100" });
      if (cursor) params.set("cursor", cursor);
      const result = await api.get<{ logs: AdminAuditLogItem[]; nextCursor?: string | null }>(
        `/admin/audit-logs?${params.toString()}`,
        authOptions,
      );
      const page = result.data?.logs ?? [];
      setLogs((current) => (cursor ? [...current, ...page] : page));
      setNextCursor(result.data?.nextCursor ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load activity logs");
    } finally {
      setLoading(false);
    }
  }, [authOptions, token]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return logs
      .map((log) => {
        const formatted = formatActionAndDetails(log);
        const actionLabel = inLao(formatted.actionLabel);
        const details = formatted.details;
        const actorName = inLao(formatActor(log.actor));
        const timestamp = formatTimestamp(log.createdAt);
        return {
          id: log.id,
          raw: log,
          actionLabel,
          details,
          actorName,
          timestamp,
        };
      })
      .filter((row) => {
        if (!query) return true;
        return [
          row.actionLabel,
          row.details,
          row.actorName,
          row.raw.action,
          row.raw.entityType,
          row.raw.entityId,
        ]
          .join(" ")
          .toLowerCase()
          .includes(query);
      });
  }, [logs, search, lang]);

  function exportCsv() {
    const csvCell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const csvRows = [
      ["action", "details", "admin_or_system", "timestamp", "raw_action", "entity_type", "entity_id"],
      ...rows.map((row) => [
        row.actionLabel,
        row.details,
        row.actorName,
        row.raw.createdAt,
        row.raw.action,
        row.raw.entityType,
        row.raw.entityId,
      ]),
    ];
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([csvRows.map((row) => row.map(csvCell).join(",")).join("\r\n")], {
        type: "text/csv;charset=utf-8",
      }),
    );
    link.download = `pasopkan-activity-log-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  const shownRows = rows.filter((row) => kind === "all" || kindOf(row.raw.entityType) === kind);

  return (
    <div className="space-y-4">
      {error && <Alert tone="error" onDismiss={() => setError("")}>{error}</Alert>}
      <Card padded={false}>
        <div className="border-b border-slate-100 p-3 sm:p-4">
          <Toolbar>
            <SearchInput value={search} onChange={setSearch} placeholder={tr("ຄົ້ນຫາການກະທຳ, ລາຍລະອຽດ ຫຼື ຜູ້ດຳເນີນການ")} className="sm:flex-1" />
            <Segmented
              label={tr("ປະເພດ")}
              value={kind}
              onChange={(value) => setKind(value as Kind)}
              options={[
                { value: "all", label: tr("ທັງໝົດ") },
                { value: "events", label: tr("ກິດຈະກຳ") },
                { value: "money", label: tr("ການເງິນ") },
                { value: "people", label: tr("ຜູ້ໃຊ້") },
                { value: "content", label: tr("ເນື້ອຫາ") },
              ]}
            />
            <div className="flex gap-2">
              <Button onClick={() => void load()} disabled={loading} icon={<RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />}>
                
                {tr("ໂຫຼດໃໝ່")}
              </Button>
              <Button onClick={exportCsv} icon={<Download className="h-4 w-4" />}>CSV</Button>
            </div>
          </Toolbar>
        </div>

        {loading && logs.length === 0 ? (
          <div className="space-y-2 p-4">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : shownRows.length === 0 ? (
          <EmptyState icon={<Activity />} title={tr("ບໍ່ມີລາຍການ")} description={search || kind !== "all" ? tr("ລອງປ່ຽນຄຳຄົ້ນຫາ ຫຼື ປະເພດ.") : undefined} />
        ) : (
          <ul className="divide-y divide-slate-100">
            {shownRows.map((row) => {
              const Icon = KIND_ICON[kindOf(row.raw.entityType)];
              return (
                <li key={row.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                  <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-slate-900">
                      <span className="font-medium">{row.actionLabel}</span>
                      {row.details && <span className="text-slate-600"> · {row.details}</span>}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">{row.actorName}</p>
                  </div>
                  <time dateTime={row.raw.createdAt} className="shrink-0 whitespace-nowrap pt-0.5 text-xs tabular-nums text-slate-500">
                    {row.timestamp}
                  </time>
                </li>
              );
            })}
          </ul>
        )}
        {nextCursor && (
          <div className="flex justify-center border-t border-slate-100 p-3">
            <Button onClick={() => void load(nextCursor)} disabled={loading}>
              {loading ? tr("ກຳລັງໂຫຼດ…") : tr("ໂຫຼດເພີ່ມ")}
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}

type Kind = "all" | "events" | "money" | "people" | "content";
function kindOf(entityType: string): Exclude<Kind, "all"> {
  if (entityType === "Event" || entityType === "EventStaff") return "events";
  if (entityType === "Refund" || entityType === "Order" || entityType === "Payment" || entityType === "EventPayout") return "money";
  if (entityType === "User" || entityType === "Organizer" || entityType === "OrganizerApplication") return "people";
  return "content";
}
const KIND_ICON: Record<Exclude<Kind, "all">, typeof Activity> = {
  events: CalendarDays,
  money: Banknote,
  people: Users,
  content: FileText,
};
