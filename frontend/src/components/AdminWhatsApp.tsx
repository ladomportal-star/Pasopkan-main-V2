import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCheck, Clock, MessageCircle, RefreshCw, Send } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Segmented,
  Skeleton,
  StatCard,
  StatGrid,
  Toolbar,
  table,
} from "./admin/AdminUI";
import { api } from "../lib/api";
import { tr } from "../lib/adminI18n";
import { useLanguage } from "../context/LanguageContext";

type Outcome = "waiting" | "sent" | "delivered" | "read" | "failed";
type Filter = "all" | "failed" | "waiting" | "delivered";

export type AdminWhatsAppMessage = {
  id: string;
  kind: "order" | "booking" | "daily_summary" | string;
  organizer: { name: string | null; email: string | null };
  phone: string;
  template: string;
  language: string;
  title: string;
  tickets?: string;
  orders?: string;
  when?: string;
  orderNumber?: string;
  total?: string;
  outcome: Outcome;
  reason: string | null;
  attempts: number;
  createdAt: string;
  sentAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
};

type Response = {
  setup: { sending: boolean; receipts: boolean };
  summary: { days: number; total: number; delivered: number; read: number; failed: number; waiting: number };
  messages: AdminWhatsAppMessage[];
  nextCursor: string | null;
};

const OUTCOME: Record<Outcome, { label: string; tone: "success" | "info" | "warning" | "danger" | "neutral" }> = {
  read: { label: "ອ່ານແລ້ວ", tone: "success" },
  delivered: { label: "ສົ່ງເຖິງແລ້ວ", tone: "success" },
  sent: { label: "ສົ່ງອອກແລ້ວ", tone: "info" },
  waiting: { label: "ລໍຖ້າສົ່ງ", tone: "warning" },
  failed: { label: "ລົ້ມເຫຼວ", tone: "danger" },
};

const KIND: Record<string, string> = {
  order: "ຄຳສັ່ງຊື້ໃໝ່",
  booking: "ການຈອງໃໝ່",
  daily_summary: "ສະຫຼຸບປະຈຳວັນ",
};

/** Plain-language hints for the WhatsApp error codes organizers most often hit. */
const HINTS: Record<string, string> = {
  "131026": "ເບີນີ້ຮັບຂໍ້ຄວາມບໍ່ໄດ້: ອາດບໍ່ມີ WhatsApp ຫຼື ໃຊ້ແອັບເກົ່າ",
  "131049": "Meta ຈຳກັດການສົ່ງເພື່ອປ້ອງກັນສະແປມ (ບັນຊີໃໝ່). ລອງໃໝ່ພາຍຫຼັງ",
  "131047": "ໝົດເວລາ 24 ຊົ່ວໂມງ: ຕ້ອງໃຊ້ template",
  "131042": "ມີບັນຫາການຊຳລະເງິນຂອງບັນຊີ WhatsApp Business",
  "131056": "ສົ່ງຫາເບີດຽວກັນຖີ່ເກີນໄປ",
  "132001": "ບໍ່ພົບ template ຫຼື ພາສານີ້ຍັງບໍ່ໄດ້ອະນຸມັດ",
  "131031": "ບັນຊີ WhatsApp Business ຖືກລັອກ",
  "130472": "ເບີນີ້ຢູ່ໃນການທົດລອງຂອງ Meta ແລະ ບໍ່ໄດ້ຮັບຂໍ້ຄວາມ",
};
function hintFor(reason: string | null) {
  const code = reason?.match(/\b(1[0-9]{5})\b/)?.[1];
  return code && HINTS[code] ? tr(HINTS[code]) : null;
}

/** DD/MM/YYYY HH:mm in Laos time, like the rest of the site. */
function formatTime(iso: string | null) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Vientiane",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

function OutcomeBadge({ outcome }: { outcome: Outcome }) {
  const meta = OUTCOME[outcome] ?? OUTCOME.sent;
  return (
    <Badge tone={meta.tone} dot>
      {tr(meta.label)}
    </Badge>
  );
}

function Details({ message }: { message: AdminWhatsAppMessage }) {
  if (message.kind === "daily_summary") {
    return (
      <>
        <p className="font-medium text-slate-900">{message.title || "—"}</p>
        <p className="text-xs text-slate-500">
          {tr("{0} ຄຳສັ່ງຊື້ · {1} ປີ້ · {2}", message.orders ?? "0", message.tickets ?? "0", message.total ?? "")}
        </p>
      </>
    );
  }
  return (
    <>
      <p className="font-medium text-slate-900">{message.title || "—"}</p>
      <p className="text-xs text-slate-500">
        {[message.orderNumber, message.when, message.tickets ? tr("{0} ປີ້", message.tickets) : "", message.total]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </>
  );
}

function Reason({ message }: { message: AdminWhatsAppMessage }) {
  if (!message.reason) return null;
  const hint = hintFor(message.reason);
  return (
    <div className={message.outcome === "failed" ? "text-rose-700" : "text-amber-700"}>
      <p className="break-words text-xs">{message.reason}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

function Timeline({ message }: { message: AdminWhatsAppMessage }) {
  const rows = [
    [tr("ສ້າງ"), message.createdAt],
    [tr("ສົ່ງອອກ"), message.sentAt],
    [tr("ສົ່ງເຖິງ"), message.deliveredAt],
    [tr("ອ່ານ"), message.readAt],
  ].filter(([, at]) => at) as Array<[string, string]>;
  return (
    <div className="space-y-0.5 text-xs text-slate-500">
      {rows.map(([label, at]) => (
        <p key={label} className="whitespace-nowrap">
          <span className="inline-block w-14 text-slate-400">{label}</span>
          <span className="tabular-nums">{formatTime(at)}</span>
        </p>
      ))}
    </div>
  );
}

export default function AdminWhatsApp({ token }: { token: string | null }) {
  const [data, setData] = useState<Response | null>(null);
  const [messages, setMessages] = useState<AdminWhatsAppMessage[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useLanguage();

  const options = useMemo(() => ({ token, throwOnError: true as const }), [token]);

  const load = useCallback(
    async (cursor?: string | null) => {
      if (!token) return;
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ filter, limit: "50" });
        if (cursor) params.set("cursor", cursor);
        const result = await api.get<Response>(`/admin/whatsapp-messages?${params.toString()}`, options);
        const body = result.data;
        if (!body) return;
        setData(body);
        setMessages((current) => (cursor ? [...current, ...body.messages] : body.messages));
        setNextCursor(body.nextCursor);
      } catch (err) {
        setError(err instanceof Error ? err.message : tr("ໂຫຼດການແຈ້ງເຕືອນ WhatsApp ບໍ່ສຳເລັດ"));
      } finally {
        setLoading(false);
      }
    },
    [filter, options, token],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const summary = data?.summary;
  const setup = data?.setup;

  return (
    <div className="space-y-4">
      {error && (
        <Alert tone="error" onDismiss={() => setError("")}>
          {error}
        </Alert>
      )}
      {setup && !setup.sending && (
        <Alert tone="warning">{tr("ຍັງບໍ່ໄດ້ເຊື່ອມ WhatsApp: ເຊີບເວີຍັງບໍ່ມີ token ຫຼື ເບີໂທສຳລັບສົ່ງ, ຈຶ່ງບໍ່ມີການສົ່ງຂໍ້ຄວາມ.")}</Alert>
      )}
      {setup && setup.sending && !setup.receipts && (
        <Alert tone="info">
          {tr("ຍັງບໍ່ໄດ້ເປີດໃບຢືນຢັນການສົ່ງ: ຈະເຫັນພຽງ \"ສົ່ງອອກແລ້ວ\", ບໍ່ເຫັນວ່າສົ່ງເຖິງ, ອ່ານ ຫຼື ລົ້ມເຫຼວຍ້ອນຫຍັງ.")}
        </Alert>
      )}

      <StatGrid cols={4}>
        <StatCard
          label={tr("ສົ່ງທັງໝົດ")}
          value={summary?.total ?? "—"}
          hint={tr("{0} ມື້ຜ່ານມາ", summary?.days ?? 30)}
          icon={<Send />}
          tone="brand"
          onClick={() => setFilter("all")}
        />
        <StatCard
          label={tr("ສົ່ງເຖິງແລ້ວ")}
          value={summary?.delivered ?? "—"}
          hint={summary ? tr("ອ່ານແລ້ວ {0}", summary.read) : undefined}
          icon={<CheckCheck />}
          tone="success"
          onClick={() => setFilter("delivered")}
        />
        <StatCard
          label={tr("ລົ້ມເຫຼວ")}
          value={summary?.failed ?? "—"}
          hint={tr("ກົດເພື່ອເບິ່ງເຫດຜົນ")}
          icon={<AlertTriangle />}
          tone="danger"
          onClick={() => setFilter("failed")}
        />
        <StatCard
          label={tr("ລໍຖ້າສົ່ງ")}
          value={summary?.waiting ?? "—"}
          hint={tr("ຈະລອງສົ່ງໃໝ່ອັດຕະໂນມັດ")}
          icon={<Clock />}
          tone="warning"
          onClick={() => setFilter("waiting")}
        />
      </StatGrid>

      <Card padded={false}>
        <div className="border-b border-slate-100 p-3 sm:p-4">
          <Toolbar className="sm:justify-between">
            <Segmented
              label={tr("ສະຖານະ")}
              value={filter}
              onChange={(value) => setFilter(value as Filter)}
              options={[
                { value: "all", label: tr("ທັງໝົດ") },
                { value: "failed", label: tr("ລົ້ມເຫຼວ") },
                { value: "waiting", label: tr("ລໍຖ້າສົ່ງ") },
                { value: "delivered", label: tr("ສົ່ງເຖິງແລ້ວ") },
              ]}
            />
            <Button
              onClick={() => void load()}
              disabled={loading}
              icon={<RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />}
            >
              {tr("ໂຫຼດໃໝ່")}
            </Button>
          </Toolbar>
        </div>

        {loading && messages.length === 0 ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : messages.length === 0 ? (
          <EmptyState
            icon={<MessageCircle />}
            title={filter === "all" ? tr("ຍັງບໍ່ມີການແຈ້ງເຕືອນ WhatsApp") : tr("ບໍ່ມີລາຍການໃນສະຖານະນີ້")}
            description={tr("ການແຈ້ງເຕືອນຈະສະແດງຢູ່ນີ້ ເມື່ອຜູ້ຈັດງານເປີດ WhatsApp ແລະ ມີຄຳສັ່ງຊື້ທີ່ຈ່າຍແລ້ວ.")}
          />
        ) : (
          <>
            {/* Desktop */}
            <div className={`${table.wrap} hidden md:block`}>
              <table className={table.table}>
                <thead className={table.thead}>
                  <tr>
                    <th className={table.th}>{tr("ສະຖານະ")}</th>
                    <th className={table.th}>{tr("ຜູ້ຈັດງານ")}</th>
                    <th className={table.th}>{tr("ຂໍ້ຄວາມ")}</th>
                    <th className={table.th}>{tr("ເຫດຜົນ")}</th>
                    <th className={table.th}>{tr("ເວລາ")}</th>
                  </tr>
                </thead>
                <tbody className={table.tbody}>
                  {messages.map((message) => (
                    <tr key={message.id} className={table.tr}>
                      <td className={`${table.td} align-top`}>
                        <OutcomeBadge outcome={message.outcome} />
                        <p className="mt-1 text-xs text-slate-500">{tr(KIND[message.kind] ?? message.kind)}</p>
                      </td>
                      <td className={`${table.td} align-top`}>
                        <p className="font-medium text-slate-900">{message.organizer.name || message.organizer.email || "—"}</p>
                        <p className="text-xs tabular-nums text-slate-500">{message.phone}</p>
                      </td>
                      <td className={`${table.td} max-w-xs align-top`}>
                        <Details message={message} />
                      </td>
                      <td className={`${table.td} max-w-xs align-top`}>
                        {message.reason ? <Reason message={message} /> : <span className="text-slate-300">—</span>}
                      </td>
                      <td className={`${table.td} align-top`}>
                        <Timeline message={message} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile */}
            <ul className="divide-y divide-slate-100 md:hidden">
              {messages.map((message) => (
                <li key={message.id} className="space-y-2 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <OutcomeBadge outcome={message.outcome} />
                    <span className="text-xs text-slate-500">{tr(KIND[message.kind] ?? message.kind)}</span>
                  </div>
                  <div className="text-sm">
                    <Details message={message} />
                  </div>
                  <p className="text-xs text-slate-600">
                    {message.organizer.name || message.organizer.email || "—"} ·{" "}
                    <span className="tabular-nums">{message.phone}</span>
                  </p>
                  <Reason message={message} />
                  <Timeline message={message} />
                </li>
              ))}
            </ul>

            {nextCursor && (
              <div className="border-t border-slate-100 p-3 text-center">
                <Button onClick={() => void load(nextCursor)} disabled={loading}>
                  {tr("ໂຫຼດເພີ່ມ")}
                </Button>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
