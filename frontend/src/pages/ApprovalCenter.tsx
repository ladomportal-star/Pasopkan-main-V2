import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { eventPath } from "../data/events";
import {
  Activity,
  AlertTriangle,
  Banknote,
  Bell,
  Ban,
  BookOpen,
  Building2,
  CalendarDays,
  Check,
  CircleCheck,
  ClipboardCheck,
  Clock,
  Download,
  Eye,
  ExternalLink,
  LayoutDashboard,
  MapPin,
  MessageCircle,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  RefreshCw,
  Settings,
  ShieldCheck,
  Ticket,
  Trash2,
  TrendingUp,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { formatEventDateDDMMYYYY } from "../lib/dateFormat";
import { useAuth } from "../context/AuthContext";
import AdminLiveOverview, {
  type AdminAnalytics,
} from "../components/AdminLiveOverview";
import AdminPayouts from "../components/AdminPayouts";
import AdminRefunds, { type AdminRefundItem } from "../components/AdminRefunds";
import AdminActivityLog, {
  type AdminAuditLogItem,
} from "../components/AdminActivityLog";
import AdminNotifications from "../components/AdminNotifications";
import AdminWhatsApp from "../components/AdminWhatsApp";
import AdminSlotRequests from "../components/AdminSlotRequests";
import AdminSalesPauseModal from "../components/AdminSalesPauseModal";
import AdminSalesPauses from "../components/AdminSalesPauses";
import SiteSettingsTab from "../components/SiteSettingsTab";
import AdminBlogsTab from "../components/AdminBlogsTab";
import AdminShell, { type AdminNavGroup } from "../components/admin/AdminShell";
import {
  Alert,
  Avatar,
  Badge,
  Button,
  buttonClass,
  Card,
  EmptyState,
  Field,
  IconButton,
  inputClass,
  Modal,
  PageHeader,
  SearchInput,
  Segmented,
  selectClass,
  Skeleton,
  StatCard,
  StatGrid,
  StatusBadge,
  table,
  textareaClass,
  Toolbar,
} from "../components/admin/AdminUI";
import { adminLanguage, adminLocale, categoryName, tr, trAs } from "../lib/adminI18n";
import { formatLocationDisplay } from "../lib/laosLocations";
import { useLanguage } from "../context/LanguageContext";

type Application = {
  id: string;
  name: string;
  description?: string | null;
  status: string;
  createdAt: string;
  user: {
    publicId: string | null;
    email: string;
    firstName: string | null;
    lastName: string | null;
  };
};
type Event = {
  id: string;
  title: string;
  status: string;
  dateType: string;
  eventType?: string | null;
  category?: string | null;
  venueName?: string | null;
  addressText?: string | null;
  province?: string | null;
  district?: string | null;
  description?: string | null;
  rejectionReason?: string | null;
  salesPausedAt?: string | null;
  startDate?: string | null;
  startTime?: string | null;
  endDate?: string | null;
  endTime?: string | null;
  coverImageUrl?: string | null;
  coverImageUrlDisplay?: string | null;
  viewsCount?: number;
  createdAt: string;
  organizer: {
    id: string;
    name: string;
    contactEmail?: string | null;
    contactPhone?: string | null;
    user: { publicId: string | null; email: string; phone?: string | null };
  };
  privateDetails?: {
    bankName?: string | null;
    accountNumber?: string | null;
    accountHolder?: string | null;
  } | null;
  tiers: {
    id: string;
    name: string;
    priceKip: number;
    quantityTotal: number | null;
    quantitySold?: number;
  }[];
};
type PendingReviewSummary = { total: number; urgent: number };
type Refund = AdminRefundItem;
type AdminUser = {
  id: string;
  publicId: string | null;
  email: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  role: "user" | "organizer" | "admin";
  isSuspended: boolean;
  suspendedAt: string | null;
  createdAt: string;
  organizer: { name: string } | null;
  _count: { orders: number };
};
type UserSummary = { total: number; active: number; suspended: number };
type UserEditDraft = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  role: AdminUser["role"];
  status: "active" | "suspended";
};
type AdminOrganizer = {
  id: string;
  name: string;
  contactEmail: string | null;
  contactPhone: string | null;
  bankName: string | null;
  accountNumber: string | null;
  accountHolder: string | null;
  createdAt: string;
  user: {
    id: string;
    publicId: string | null;
    email: string;
    firstName: string | null;
    lastName: string | null;
    phone: string | null;
    isSuspended: boolean;
    suspendedAt: string | null;
  };
  _count: { events: number };
};
type OrganizerSummary = { total: number; active: number; suspended: number; events: number };
type OrganizerDetail = Omit<AdminOrganizer, "_count"> & {
  events: Array<{
    id: string;
    title: string;
    status: string;
    category: string | null;
    eventType: string | null;
    startDate: string | null;
    venueName: string | null;
    coverImageUrl: string | null;
    createdAt: string;
  }>;
};
type AuditLog = AdminAuditLogItem;
type Overview = {
  users: number;
  organizers: number;
  events: {
    total: number;
    pendingReview: number;
    published: number;
    cancelled: number;
  };
  organizerApplicationsPending: number;
  orders: { total: number; pending: number; confirmed: number };
  verifiedPayments: { count: number; grossKip: number };
  refunds: {
    pendingApproval: number;
    processing: number;
    succeeded: number;
    refundedKip: number;
  };
  payouts: { enabled: boolean };
};
type PaymentReadiness = {
  configured: boolean;
  adapterRegistered: boolean;
  provider: string | null;
  checkoutEnabled: boolean;
  refundsEnabled: boolean;
};

const emptyOverview: Overview = {
  users: 0,
  organizers: 0,
  events: { total: 0, pendingReview: 0, published: 0, cancelled: 0 },
  organizerApplicationsPending: 0,
  orders: { total: 0, pending: 0, confirmed: 0 },
  verifiedPayments: { count: 0, grossKip: 0 },
  refunds: { pendingApproval: 0, processing: 0, succeeded: 0, refundedKip: 0 },
  payouts: { enabled: false },
};

/** Statuses an admin can cancel; drafts and rejected events have no buyers to protect. */
const CANCELLABLE = ["published", "sold_out", "pending_review"];

/** When an event ends, in Laos time: its end date and time, else its start date, else 23:59. */
const eventEndsAt = (event: { startDate?: string | null; endDate?: string | null; endTime?: string | null }) => {
  const day = (event.endDate || event.startDate || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const time = /^\d{2}:\d{2}$/.test(event.endTime ?? "") ? event.endTime : "23:59";
  const at = new Date(`${day}T${time}:00+07:00`);
  return Number.isNaN(at.getTime()) ? null : at;
};
/** A live event whose end has passed counts as completed on the dashboard. */
const isFinishedEvent = (event: {
  status: string;
  startDate?: string | null;
  endDate?: string | null;
  endTime?: string | null;
}) => {
  if (event.status === "completed") return true;
  if (event.status !== "published" && event.status !== "sold_out") return false;
  const end = eventEndsAt(event);
  return end !== null && end.getTime() < Date.now();
};
const displayEventStatus = (event: Parameters<typeof isFinishedEvent>[0]) =>
  isFinishedEvent(event) ? "completed" : event.status;

/** Only an event that is on sale now can be paused or opened again. */
const canPauseSales = (event: Event) =>
  ["published", "sold_out"].includes(event.status) && !isFinishedEvent(event);
const salesStatus = (event: Event) =>
  event.salesPausedAt && canPauseSales(event) ? "sales_paused" : displayEventStatus(event);

const money = (amount: number, locale: string) =>
  `${new Intl.NumberFormat(locale).format(amount)} LAK`;
const dateTime = (value: string, locale: string) =>
  new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
const displayName = (firstName?: string | null, lastName?: string | null) =>
  [firstName, lastName].filter(Boolean).join(" ") || "—";

/** Admin actions and facts are fetched from guarded backend endpoints only. */
export default function ApprovalCenter({ admin = false }: { admin?: boolean }) {
  // Re-render every admin screen when the ລາວ / EN switch changes.
  const { lang } = useLanguage();
  const { user, loading, token } = useAuth();
  const allowed =
    !!user &&
    (admin
      ? user.role === "admin"
      : user.role === "organizer" || user.role === "admin");
  const locale = adminLocale();
  const [overview, setOverview] = useState<Overview>(emptyOverview);
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [activeTab, setActiveTab] = useState("overview");
  const [applications, setApplications] = useState<Application[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [eventCursor, setEventCursor] = useState<string | null>(null);
  const [slotRequestCount, setSlotRequestCount] = useState(0);
  const [salesPauseCount, setSalesPauseCount] = useState(0);
  // Goes up with every refresh, so the request lists and their count reload too.
  const [requestsKey, setRequestsKey] = useState(0);
  useEffect(() => {
    if (!admin) return;
    void api.listSlotRequests().then((res) => {
      if (res.ok && res.data) setSlotRequestCount(res.data.requests.length);
    });
    void api.listSalesPauses().then((res) => {
      if (res.ok && res.data) setSalesPauseCount(res.data.requests.length);
    });
  }, [admin, requestsKey]);
  const [pendingReviewSummary, setPendingReviewSummary] =
    useState<PendingReviewSummary>({ total: 0, urgent: 0 });
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [paymentReadiness, setPaymentReadiness] =
    useState<PaymentReadiness | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [usersCursor, setUsersCursor] = useState<string | null>(null);
  const [userSummary, setUserSummary] = useState<UserSummary>({
    total: 0,
    active: 0,
    suspended: 0,
  });
  const [userSearch, setUserSearch] = useState("");
  const [userRole, setUserRole] = useState("all");
  const [userStatus, setUserStatus] = useState("all");
  const [organizerCandidate, setOrganizerCandidate] = useState<AdminUser | null>(null);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [deletingUser, setDeletingUser] = useState<AdminUser | null>(null);
  const [editDraft, setEditDraft] = useState<UserEditDraft | null>(null);
  const [eventStatus, setEventStatus] = useState("all");
  const [eventMonth, setEventMonth] = useState("all");
  const [eventYear, setEventYear] = useState("all");
  const [eventSearch, setEventSearch] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [rejectingEventId, setRejectingEventId] = useState<string | null>(null);
  const [cancelCandidate, setCancelCandidate] = useState<Event | null>(null);
  const [pauseCandidate, setPauseCandidate] = useState<Event | null>(null);
  const [cancelConfirmed, setCancelConfirmed] = useState(false);
  const [loadingPage, setLoadingPage] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [usersLoading, setUsersLoading] = useState(false);
  const [busyKey, setBusyKey] = useState("");
  const [error, setError] = useState("");
  const [usersError, setUsersError] = useState("");
  const [message, setMessage] = useState("");

  const authOptions = useMemo(
    () => ({ token, throwOnError: true as const }),
    [token],
  );
  const refresh = useCallback(
    async (quiet = false) => {
      if (!token) return;
      if (quiet) setRefreshing(true);
      else setLoadingPage(true);
      setRequestsKey((key) => key + 1);
      setError("");
      try {
        const [
          summary,
          analyticsData,
          apps,
          eventPage,
          refundData,
          logData,
          readiness,
        ] = await Promise.all([
          api.get<Overview>("/admin/overview", authOptions),
          api
            .get<AdminAnalytics>("/admin/analytics", authOptions)
            .catch(() => ({ data: null })),
          api.get<{ applications: Application[] }>(
            "/admin/organizer-applications",
            authOptions,
          ),
          api.get<{
            events: Event[];
            nextCursor?: string | null;
            pendingReviewSummary?: PendingReviewSummary;
          }>(
            "/admin/events?limit=50",
            authOptions,
          ),
          api.get<{ refunds: Refund[] }>("/admin/refunds", authOptions),
          api.get<{ logs: AuditLog[] }>("/admin/audit-logs", authOptions),
          api.get<PaymentReadiness>("/admin/payment/readiness", authOptions),
        ]);
        if (
          !summary.data ||
          !apps.data ||
          !eventPage.data ||
          !refundData.data ||
          !logData.data ||
          !readiness.data
        ) {
          throw new Error("The server returned an incomplete admin response");
        }
        setOverview(summary.data);
        setAnalytics(analyticsData.data ?? null);
        setApplications(apps.data.applications ?? []);
        setEvents(eventPage.data.events ?? []);
        setEventCursor(eventPage.data.nextCursor ?? null);
        setPendingReviewSummary(
          eventPage.data.pendingReviewSummary ?? {
            total: summary.data.events.pendingReview,
            urgent: 0,
          },
        );
        setRefunds(refundData.data.refunds ?? []);
        setAuditLogs(logData.data.logs ?? []);
        setPaymentReadiness(readiness.data);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Could not load admin data",
        );
      } finally {
        setLoadingPage(false);
        setRefreshing(false);
      }
    },
    [authOptions, token],
  );

  const loadUsers = useCallback(
    async (cursor?: string | null, append = false) => {
      if (!token) return;
      setUsersLoading(true);
      setUsersError("");
      const params = new URLSearchParams({ limit: "25" });
      if (cursor) params.set("cursor", cursor);
      if (userSearch.trim()) params.set("search", userSearch.trim());
      if (userRole !== "all") params.set("role", userRole);
      if (userStatus !== "all") params.set("status", userStatus);
      try {
        const result = await api.get<{
          users: AdminUser[];
          nextCursor: string | null;
          summary?: UserSummary;
        }>(`/admin/users?${params.toString()}`, authOptions);
        if (!result.data) throw new Error("Empty user list response");
        setUsers((current) =>
          append ? [...current, ...result.data!.users] : result.data!.users,
        );
        setUsersCursor(result.data.nextCursor ?? null);
        setUserSummary(
          result.data.summary ?? {
            total: result.data.users.length,
            active: result.data.users.length,
            suspended: 0,
          },
        );
      } catch (err) {
        setUsersError(
          err instanceof Error ? err.message : "Could not load users",
        );
      } finally {
        setUsersLoading(false);
      }
    },
    [authOptions, token, userRole, userSearch, userStatus],
  );

  useEffect(() => {
    if (!allowed || !admin) return;
    void refresh();
  }, [allowed, admin, refresh]);

  useEffect(() => {
    if (!allowed || !admin) return;
    const timer = window.setTimeout(() => void loadUsers(null, false), 250);
    return () => window.clearTimeout(timer);
  }, [allowed, admin, loadUsers]);

  async function runAction(
    key: string,
    action: () => Promise<unknown>,
    success: string,
  ) {
    setBusyKey(key);
    setError("");
    setMessage("");
    try {
      await action();
      setMessage(success);
      setRejectingEventId(null);
      await refresh(true);
      await loadUsers(null, false);
      return true;
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "The action could not be completed",
      );
      return false;
    } finally {
      setBusyKey("");
    }
  }

  async function decideApplication(id: string, approve: boolean) {
    const reason = reasons[id]?.trim();
    if (!approve && !reason) return;
    await runAction(
      `application:${id}`,
      () =>
        api.post(
          `/admin/organizer-applications/${id}/review`,
          { approve, ...(approve ? {} : { reason }) },
          authOptions,
        ),
      approve ? tr("ອະນຸມັດ Organizer ສຳເລັດ") : tr("ປະຕິເສດຄຳຂໍສຳເລັດ"),
    );
  }

  /** Cancel an event: tickets are voided, paid buyers get full refund requests and everyone is notified. */
  async function cancelEvent(event: Event) {
    const done = await runAction(
      `cancel:${event.id}`,
      () => api.post(`/admin/events/${event.id}/cancel`, {}, authOptions),
      tr("ຍົກເລີກກິດຈະກຳແລ້ວ. ສ້າງຄຳຂໍຄືນເງິນ ແລະ ແຈ້ງຜູ້ຊື້ແລ້ວ — ກວດ ແລະ ອະນຸມັດໃນໜ້າ ການຄືນເງິນ"),
    );
    if (done) setCancelCandidate(null);
  }

  /** Stop or restart one event's ticket sales. Returns what went wrong, for the open box to show. */
  async function changeSalesPause(event: Event, reason: string) {
    const res = event.salesPausedAt
      ? await api.endSalesPause(event.id)
      : await api.pauseSalesByAdmin(event.id, reason);
    // Also after an error: the organizer may have changed it, and the list should say so.
    void refresh(true);
    if (!res.ok) return res.error || tr("ບັນທຶກບໍ່ສຳເລັດ");
    setMessage(event.salesPausedAt ? tr("ເປີດຂາຍປີ້ຄືນແລ້ວ") : tr("ຢຸດຂາຍປີ້ຊົ່ວຄາວແລ້ວ"));
    setPauseCandidate(null);
    return null;
  }

  async function updateEventStatus(
    event: Event,
    status: "published" | "rejected" | "pending_review",
  ) {
    const reason = reasons[event.id]?.trim();
    if (status === "rejected" && !reason) return;
    await runAction(
      `event:${event.id}`,
      () =>
        api.put(
          `/events/${event.id}`,
          {
            status,
            ...(status === "rejected" ? { rejectionReason: reason } : {}),
          },
          authOptions,
        ),
      status === "published"
        ? tr("ອະນຸມັດເຜີຍແຜ່ Event ສຳເລັດ")
        : status === "rejected"
          ? tr("ສົ່ງຄຳປະຕິເສດແລ້ວ")
          : tr("ສົ່ງ Event ເຂົ້າກວດແລ້ວ"),
    );
  }

  async function updateUserAccess(
    item: AdminUser,
    patch: {
      role?: AdminUser["role"];
      suspended?: boolean;
      firstName?: string | null;
      lastName?: string | null;
      email?: string;
      phone?: string | null;
    },
  ) {
    return runAction(
      `user:${item.id}`,
      () => api.patch(`/admin/users/${item.id}`, patch, authOptions),
      patch.role
        ? tr("ປັບສິດຜູ້ໃຊ້ສຳເລັດ")
        : patch.suspended
          ? tr("ລະງັບບັນຊີສຳເລັດ")
          : tr("ຄືນສະຖານະບັນຊີສຳເລັດ"),
    );
  }

  function openUserEditor(item: AdminUser) {
    setEditingUser(item);
    setEditDraft({
      firstName: item.firstName ?? "",
      lastName: item.lastName ?? "",
      email: item.email,
      phone: item.phone ?? "",
      role: item.role,
      status: item.isSuspended ? "suspended" : "active",
    });
  }

  async function saveUserEdits() {
    if (!editingUser || !editDraft || !editDraft.email.trim()) return;
    const saved = await updateUserAccess(editingUser, {
      firstName: editDraft.firstName.trim() || null,
      lastName: editDraft.lastName.trim() || null,
      email: editDraft.email.trim(),
      phone: editDraft.phone.trim() || null,
      role: editDraft.role,
      suspended: editDraft.status === "suspended",
    });
    if (saved) {
      setEditingUser(null);
      setEditDraft(null);
    }
  }

  async function deleteUserAccount(item: AdminUser) {
    const deleted = await runAction(
      `user:${item.id}`,
      () => api.delete(`/admin/users/${item.id}`, authOptions),
      tr("ລົບບັນຊີອອກຈາກລາຍການສຳເລັດ"),
    );
    if (deleted) setDeletingUser(null);
  }

  async function exportUsers() {
    setBusyKey("users:export");
    setError("");
    try {
      const params = new URLSearchParams();
      if (userSearch.trim()) params.set("search", userSearch.trim());
      if (userRole !== "all") params.set("role", userRole);
      if (userStatus !== "all") params.set("status", userStatus);
      const result = await api.get<{
        users: Array<{
          publicId: string | null;
          firstName: string | null;
          lastName: string | null;
          email: string;
          phone: string | null;
          role: string;
          isSuspended: boolean;
          createdAt: string;
          _count: { orders: number };
        }>;
      }>(`/admin/users/export?${params.toString()}`, authOptions);
      if (!result.data) throw new Error("Could not export users");
      const csvCell = (value: unknown) =>
        `"${String(value ?? "").replaceAll('"', '""')}"`;
      const rows = [
        ["public_id", "name", "email", "phone", "role", "status", "orders", "joined_at"],
        ...result.data.users.map((item) => [
          item.publicId,
          displayName(item.firstName, item.lastName),
          item.email,
          item.phone,
          item.role,
          item.isSuspended ? "suspended" : "active",
          item._count.orders,
          item.createdAt,
        ]),
      ];
      const link = document.createElement("a");
      link.href = URL.createObjectURL(
        new Blob([rows.map((row) => row.map(csvCell).join(",")).join("\r\n")], {
          type: "text/csv;charset=utf-8",
        }),
      );
      link.download = `pasopkan-users-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export users");
    } finally {
      setBusyKey("");
    }
  }

  async function loadMoreEvents() {
    if (!eventCursor || !token) return;
    setBusyKey("events:more");
    try {
      const page = await api.get<{
        events: Event[];
        nextCursor: string | null;
        pendingReviewSummary?: PendingReviewSummary;
      }>(
        `/admin/events?limit=50&cursor=${encodeURIComponent(eventCursor)}`,
        authOptions,
      );
      if (!page.data) throw new Error("Empty events response");
      setEvents((current) => [...current, ...page.data!.events]);
      setEventCursor(page.data.nextCursor ?? null);
      if (page.data.pendingReviewSummary)
        setPendingReviewSummary(page.data.pendingReviewSummary);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load more events",
      );
    } finally {
      setBusyKey("");
    }
  }

  const eventYearOptions = useMemo(() => {
    const years = new Set<string>([String(new Date().getFullYear())]);
    for (const event of events) {
      const year = (event.startDate ?? event.createdAt ?? "").slice(0, 4);
      if (/^\d{4}$/.test(year)) years.add(year);
    }
    return [...years].sort((a, b) => Number(b) - Number(a));
  }, [events]);
  /** Events narrowed by the month/year filter (applies to the event tabs only). */
  const periodEvents = useMemo(
    () =>
      events.filter((event) => {
        const date = event.startDate ?? event.createdAt ?? "";
        return (
          (eventYear === "all" || date.slice(0, 4) === eventYear) &&
          (eventMonth === "all" || date.slice(5, 7) === eventMonth)
        );
      }),
    [events, eventMonth, eventYear],
  );

  const visibleEvents = useMemo(
    () =>
      (["events", "event-booking", "past"].includes(activeTab) ? periodEvents : events).filter(
        (event) =>
          event.status !== "draft" &&
          (eventStatus === "all" || displayEventStatus(event) === eventStatus) &&
          (activeTab === "event-booking"
            ? event.dateType === "booking"
            : activeTab === "events"
              ? event.dateType !== "booking"
              : true) &&
          (!eventSearch.trim() ||
            [event.title, event.organizer.name, event.category, event.venueName]
              .filter(Boolean)
              .some((value) =>
                String(value).toLowerCase().includes(eventSearch.trim().toLowerCase()),
              )) &&
          (activeTab === "past"
            ? isFinishedEvent(event)
            : activeTab === "events" || activeTab === "event-booking"
              ? !isFinishedEvent(event)
              : true),
      ),
    [activeTab, eventSearch, eventStatus, events, periodEvents],
  );
  const bookingSummary = useMemo(() => {
    const bookingEvents = periodEvents.filter(
      (event) => event.dateType === "booking" && event.status !== "draft",
    );
    return bookingEvents.reduce(
      (summary, event) => {
        summary.tickets += event.tiers.reduce(
          (total, tier) => total + (tier.quantitySold ?? 0),
          0,
        );
        summary.valueKip += event.tiers.reduce(
          (total, tier) => total + tier.priceKip * (tier.quantitySold ?? 0),
          0,
        );
        if (event.status === "pending_review") summary.pending += 1;
        return summary;
      },
      { total: bookingEvents.length, pending: 0, tickets: 0, valueKip: 0 },
    );
  }, [periodEvents]);
  const pastSummary = useMemo(() => {
    const completedEvents = periodEvents.filter(isFinishedEvent);
    const tickets = completedEvents.reduce(
      (total, event) =>
        total + event.tiers.reduce((sum, tier) => sum + (tier.quantitySold ?? 0), 0),
      0,
    );
    const salesKip = completedEvents.reduce(
      (total, event) =>
        total +
        event.tiers.reduce((sum, tier) => sum + tier.priceKip * (tier.quantitySold ?? 0), 0),
      0,
    );
    return {
      total: completedEvents.length,
      tickets,
      salesKip,
      payoutKip: Math.round(salesKip * (1 - PLATFORM_FEE_RATE)),
    };
  }, [periodEvents]);

  function exportEvents() {
    const csvCell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const rows = [
      ["title", "type", "category", "status", "organizer", "date", "venue", "tickets_sold", "ticket_value_lak"],
      ...visibleEvents.map((event) => {
        const sold = event.tiers.reduce((total, tier) => total + (tier.quantitySold ?? 0), 0);
        const value = event.tiers.reduce(
          (total, tier) => total + tier.priceKip * (tier.quantitySold ?? 0),
          0,
        );
        return [event.title, event.eventType, event.category, event.status, event.organizer.name, event.startDate, event.venueName, sold, value];
      }),
    ];
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([rows.map((row) => row.map(csvCell).join(",")).join("\r\n")], {
        type: "text/csv;charset=utf-8",
      }),
    );
    link.download = `pasopkan-events-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  function selectTab(id: string) {
    if (id === "pending") setEventStatus("pending_review");
    else if (["events", "event-booking", "past"].includes(id)) {
      setEventStatus("all");
      setEventMonth("all");
      setEventYear("all");
    }
    if (id === "organizers") setUserRole("organizer");
    else if (id === "users") setUserRole("all");
    setActiveTab(id);
  }

  function exportOverview() {
    const rows = [
      "metric,value",
      `verified_gross_lak,${overview.verifiedPayments.grossKip}`,
      `confirmed_orders,${overview.orders.confirmed}`,
      `published_events,${overview.events.published}`,
      `pending_event_reviews,${overview.events.pendingReview}`,
      `confirmed_refunds_lak,${overview.refunds.refundedKip}`,
    ];
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([rows.join("\r\n")], { type: "text/csv;charset=utf-8" }),
    );
    link.download = "pasopkan-admin-overview.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  const gate = (body: React.ReactNode) => (
    <main className="font-admin grid min-h-screen place-items-center bg-slate-50 p-6">
      <Card className="w-full max-w-sm text-center">{body}</Card>
    </main>
  );
  if (loading)
    return gate(
      <div className="space-y-3 py-4">
        <Skeleton className="mx-auto h-10 w-10 rounded-full" />
        <p className="text-sm text-slate-500">{tr("ກຳລັງກວດສອບການເຂົ້າລະບົບ…")}</p>
      </div>,
    );
  if (!user)
    return gate(
      <EmptyState
        icon={<ShieldCheck />}
        title={tr("ກະລຸນາເຂົ້າລະບົບ")}
        description={tr("ໜ້ານີ້ສຳລັບຜູ້ດູແລລະບົບເທົ່ານັ້ນ.")}
        action={<Link to="/login" className={buttonClass("primary")}>{tr("ເຂົ້າລະບົບ")}</Link>}
      />,
    );
  if (!allowed || !admin)
    return gate(
      <EmptyState
        icon={<Ban />}
        title={tr("ບໍ່ມີສິດເຂົ້າເຖິງ")}
        description={tr("ບັນຊີນີ້ບໍ່ແມ່ນຜູ້ດູແລລະບົບ Pasopkan.")}
        action={<Link to="/account" className={buttonClass()}>{tr("ກັບໄປບັນຊີ")}</Link>}
      />,
    );

  const pendingApplications = applications.filter((item) => item.status === "pending").length;
  const pendingRefunds = overview.refunds.pendingApproval;
  const navGroups: AdminNavGroup[] = [
    { items: [{ id: "overview", label: tr("ພາບລວມ"), icon: LayoutDashboard }] },
    {
      label: tr("ລໍຖ້າດຳເນີນການ"),
      items: [
        { id: "pending", label: tr("ກິດຈະກຳລໍຖ້າອະນຸມັດ"), icon: ClipboardCheck, count: pendingReviewSummary.total + slotRequestCount + salesPauseCount },
        { id: "applications", label: tr("ຄຳຂໍເປັນຜູ້ຈັດງານ"), icon: UserPlus, count: pendingApplications },
        { id: "refunds", label: tr("ການຄືນເງິນ"), icon: RotateCcw, count: pendingRefunds },
      ],
    },
    {
      label: tr("ກິດຈະກຳ"),
      items: [
        { id: "events", label: tr("ກິດຈະກຳທົ່ວໄປ"), icon: CalendarDays },
        { id: "event-booking", label: tr("ກິດຈະກຳແບບຈອງ"), icon: Clock },
        { id: "past", label: tr("ກິດຈະກຳທີ່ສຳເລັດ"), icon: CircleCheck },
      ],
    },
    {
      label: tr("ຜູ້ໃຊ້"),
      items: [
        { id: "users", label: tr("ຜູ້ໃຊ້"), icon: Users },
        { id: "organizers", label: tr("ຜູ້ຈັດງານ"), icon: Building2 },
      ],
    },
    { label: tr("ການເງິນ"), items: [{ id: "payments", label: tr("ການເບີກຈ່າຍ"), icon: Banknote }] },
    {
      label: tr("ເນື້ອຫາ"),
      items: [
        { id: "notifications", label: tr("ການແຈ້ງເຕືອນ"), icon: Bell },
        { id: "whatsapp", label: tr("ການແຈ້ງເຕືອນ WhatsApp"), icon: MessageCircle },
        { id: "blogs", label: tr("ບົດຄວາມ"), icon: BookOpen },
        { id: "settings", label: tr("ຕັ້ງຄ່າເວັບໄຊ"), icon: Settings },
      ],
    },
    { label: tr("ລະບົບ"), items: [{ id: "activity", label: tr("ປະຫວັດການເຮັດວຽກ"), icon: Activity }] },
  ];

  const refreshButton = (
    <Button
      onClick={() => void refresh(true)}
      disabled={refreshing || loadingPage}
      icon={<RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />}
    >
      
      {tr("ໂຫຼດໃໝ່")}
    </Button>
  );
  const createEventLink = (type?: "booking") => (
    <Link
      to={type ? "/create?new=1&type=booking" : "/create?new=1"}
      className={buttonClass("primary")}
    >
      <Plus className="h-4 w-4" />
      {type ? tr("ສ້າງກິດຈະກຳຈອງ") : tr("ສ້າງກິດຈະກຳ")}
    </Link>
  );
  const pages: Record<string, { title: string; description: string; actions?: React.ReactNode }> = {
    overview: {
      title: tr("ພາບລວມ"),
      description: tr("ຍອດຂາຍ, ຄຳສັ່ງຊື້ ແລະ ກິດຈະກຳ ຈາກການຊຳລະທີ່ຢືນຢັນແລ້ວເທົ່ານັ້ນ"),
      actions: (
        <>
          {refreshButton}
          <Button onClick={exportOverview} disabled={loadingPage} icon={<Download className="h-4 w-4" />}>
            
            {tr("ສົ່ງອອກ CSV")}
          </Button>
        </>
      ),
    },
    pending: {
      title: tr("ກິດຈະກຳລໍຖ້າອະນຸມັດ"),
      description: tr("ກວດຂໍ້ມູນ, ຜູ້ຈັດງານ ແລະ ບັນຊີຮັບເງິນ ກ່ອນເຜີຍແຜ່ສູ່ສາທາລະນະ"),
      actions: refreshButton,
    },
    applications: {
      title: tr("ຄຳຂໍເປັນຜູ້ຈັດງານ"),
      description: tr("ອະນຸມັດ ຫຼື ປະຕິເສດຜູ້ທີ່ຂໍສິດສ້າງກິດຈະກຳ"),
      actions: refreshButton,
    },
    events: {
      title: tr("ກິດຈະກຳທົ່ວໄປ"),
      description: tr("ກິດຈະກຳທີ່ມີວັນ ແລະ ເວລາແນ່ນອນ"),
      actions: (
        <>
          <Button onClick={exportEvents} icon={<Download className="h-4 w-4" />}>{tr("ສົ່ງອອກ CSV")}</Button>
          {createEventLink()}
        </>
      ),
    },
    "event-booking": {
      title: tr("ກິດຈະກຳແບບຈອງ"),
      description: tr("ກິດຈະກຳທີ່ລູກຄ້າເລືອກມື້ ແລະ ຮອບເວລາເອງ"),
      actions: (
        <>
          <Button onClick={exportEvents} icon={<Download className="h-4 w-4" />}>{tr("ສົ່ງອອກ CSV")}</Button>
          {createEventLink("booking")}
        </>
      ),
    },
    past: {
      title: tr("ກິດຈະກຳທີ່ສຳເລັດ"),
      description: tr("ຍອດຂາຍຂອງກິດຈະກຳທີ່ຈົບແລ້ວ ແລະ ຍອດທີ່ຕ້ອງໂອນໃຫ້ຜູ້ຈັດງານ"),
      actions: <Button onClick={exportEvents} icon={<Download className="h-4 w-4" />}>{tr("ສົ່ງອອກ CSV")}</Button>,
    },
    users: {
      title: tr("ຜູ້ໃຊ້"),
      description: tr("ຄົ້ນຫາບັນຊີ, ປ່ຽນສິດ ແລະ ລະງັບການໃຊ້ງານ"),
      actions: (
        <>
          <Button
            onClick={() => void loadUsers(null, false)}
            disabled={usersLoading}
            icon={<RefreshCw className={`h-4 w-4 ${usersLoading ? "animate-spin" : ""}`} />}
          >
            
            {tr("ໂຫຼດໃໝ່")}
          </Button>
          <Button
            onClick={() => void exportUsers()}
            disabled={busyKey === "users:export"}
            icon={<Download className="h-4 w-4" />}
          >
            
            {tr("ສົ່ງອອກ CSV")}
          </Button>
        </>
      ),
    },
    organizers: { title: tr("ຜູ້ຈັດງານ"), description: tr("ຂໍ້ມູນຕິດຕໍ່, ບັນຊີທະນາຄານ ແລະ ກິດຈະກຳຂອງຜູ້ຈັດງານແຕ່ລະຄົນ") },
    payments: { title: tr("ການເບີກຈ່າຍ"), description: tr("ຄິດໄລ່ຍອດ ແລະ ບັນທຶກການໂອນເງິນໃຫ້ຜູ້ຈັດງານ") },
    refunds: { title: tr("ການຄືນເງິນ"), description: tr("ກວດ ແລະ ອະນຸມັດຄຳຂໍຄືນເງິນ. PhaJay ຄືນເງິນເຕັມຈຳນວນທີ່ຊຳລະເທົ່ານັ້ນ") },
    activity: { title: tr("ປະຫວັດການເຮັດວຽກ"), description: tr("ທຸກການປ່ຽນແປງທີ່ສຳຄັນ ພ້ອມຜູ້ດຳເນີນການ ແລະ ເວລາ") },
    notifications: { title: tr("ການແຈ້ງເຕືອນ"), description: tr("ສົ່ງຂໍ້ຄວາມຫາຜູ້ໃຊ້ທັງໝົດ ຫຼື ສະເພາະຜູ້ຈັດງານ") },
    whatsapp: {
      title: tr("ການແຈ້ງເຕືອນ WhatsApp"),
      description: tr("ຂໍ້ຄວາມ WhatsApp ທີ່ສົ່ງຫາຜູ້ຈັດງານ ແລະ ສະຖານະການສົ່ງ"),
    },
    settings: { title: tr("ຕັ້ງຄ່າເວັບໄຊ"), description: tr("ໜ້າຫຼັກ, ຂໍ້ມູນຕິດຕໍ່, ເງື່ອນໄຂ ແລະ ຜູ້ສະໜັບສະໜູນ") },
    blogs: { title: tr("ບົດຄວາມ"), description: tr("ຂຽນ ແລະ ເຜີຍແຜ່ບົດຄວາມທີ່ສະແດງໃນໜ້າຫຼັກ") },
  };
  const page = pages[activeTab] ?? pages.overview;
  const accountName = displayName(user.firstName ?? null, user.lastName ?? null);
  const eventsTab = ["events", "event-booking", "past"].includes(activeTab);

  return (
    <>
      <AdminShell
        groups={navGroups}
        active={activeTab}
        onSelect={selectTab}
        account={{ name: accountName === "—" ? "PskAdmin" : accountName, email: user.email ?? undefined }}
      >
        <PageHeader title={page.title} description={page.description} actions={page.actions} />

        {error && <Alert tone="error" onDismiss={() => setError("")}>{error}</Alert>}
        {message && <Alert tone="success" onDismiss={() => setMessage("")}>{message}</Alert>}

        {loadingPage ? (
          <div className="space-y-4">
            <StatGrid>
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-[104px] rounded-xl" />
              ))}
            </StatGrid>
            <Skeleton className="h-80 rounded-xl" />
          </div>
        ) : (
          <>
            {activeTab === "overview" && <AdminLiveOverview summary={overview} analytics={analytics} />}

            {activeTab === "payments" && <AdminPayouts token={token} />}

            {activeTab === "applications" && (
              <Card padded={false}>
                {applications.length === 0 ? (
                  <EmptyState
                    icon={<UserPlus />}
                    title={tr("ບໍ່ມີຄຳຂໍທີ່ລໍຖ້າກວດ")}
                    description={tr("ຄຳຂໍໃໝ່ຈະປາກົດຢູ່ບ່ອນນີ້.")}
                  />
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {applications.map((application) => (
                      <li key={application.id} className="p-4 sm:p-5">
                        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
                          <div className="flex min-w-0 flex-1 gap-3">
                            <Avatar name={application.name} className="h-10 w-10 text-sm" />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="font-semibold text-slate-900">{application.name}</p>
                                <StatusBadge status={application.status} />
                              </div>
                              <p className="mt-0.5 text-sm text-slate-500">
                                {displayName(application.user.firstName, application.user.lastName)} ·{" "}
                                {application.user.email}
                              </p>
                              <p className="mt-0.5 text-xs text-slate-400">
                                ID {application.user.publicId ?? "—"} · {dateTime(application.createdAt, locale)}
                              </p>
                              {application.description && (
                                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">
                                  {application.description}
                                </p>
                              )}
                            </div>
                          </div>
                          <div className="flex w-full flex-col gap-2 sm:flex-row lg:w-[420px]">
                            <input
                              aria-label={tr("ເຫດຜົນທີ່ປະຕິເສດ")}
                              value={reasons[application.id] ?? ""}
                              onChange={(event) =>
                                setReasons((current) => ({ ...current, [application.id]: event.target.value }))
                              }
                              placeholder={tr("ເຫດຜົນ (ຕ້ອງໃສ່ເມື່ອປະຕິເສດ)")}
                              className={inputClass}
                            />
                            <div className="flex gap-2">
                              <Button
                                disabled={!!busyKey || !reasons[application.id]?.trim()}
                                onClick={() => void decideApplication(application.id, false)}
                                icon={<X className="h-4 w-4" />}
                              >
                                
                                {tr("ປະຕິເສດ")}
                              </Button>
                              <Button
                                variant="primary"
                                disabled={!!busyKey}
                                onClick={() => void decideApplication(application.id, true)}
                                icon={<Check className="h-4 w-4" />}
                              >
                                
                                {tr("ອະນຸມັດ")}
                              </Button>
                            </div>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}

            {activeTab === "pending" && (
              <div className="space-y-4">
                <AdminSalesPauses
                  reloadKey={requestsKey}
                  onChange={setSalesPauseCount}
                  onReviewed={() => void refresh(true)}
                />
                <AdminSlotRequests reloadKey={requestsKey} onChange={setSlotRequestCount} />
                <StatGrid cols={2}>
                  <StatCard
                    label={tr("ລໍຖ້າອະນຸມັດ")}
                    value={pendingReviewSummary.total}
                    hint={tr("ກວດກ່ອນເຜີຍແຜ່")}
                    icon={<ClipboardCheck />}
                    tone="warning"
                  />
                  <StatCard
                    label={tr("ຈັດງານພາຍໃນ 14 ມື້")}
                    value={pendingReviewSummary.urgent}
                    hint={tr("ຄວນກວດກ່ອນ")}
                    icon={<AlertTriangle />}
                    tone={pendingReviewSummary.urgent > 0 ? "danger" : "neutral"}
                  />
                </StatGrid>

                {visibleEvents.length === 0 ? (
                  <Card padded={false}>
                    <EmptyState
                      icon={<CircleCheck />}
                      title={tr("ບໍ່ມີກິດຈະກຳລໍຖ້າອະນຸມັດ")}
                      description={tr("ທຸກຄຳຂໍໄດ້ຮັບການກວດແລ້ວ.")}
                    />
                  </Card>
                ) : (
                  <div className="grid gap-4 xl:grid-cols-2">
                    {visibleEvents.map((event) => {
                      const totalCapacity = event.tiers.reduce((sum, tier) => sum + (tier.quantityTotal ?? 0), 0);
                      const minPrice = event.tiers.length ? Math.min(...event.tiers.map((tier) => tier.priceKip)) : 0;
                      const contact =
                        event.organizer.contactPhone ||
                        event.organizer.user.phone ||
                        event.organizer.contactEmail ||
                        event.organizer.user.email;
                      const location = event.venueName || event.province || event.district || event.addressText
                        ? formatLocationDisplay(event, adminLanguage())
                        : "";
                      const startAt = event.startDate ? new Date(event.startDate) : null;
                      const daysUntil = startAt
                        ? Math.ceil((startAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000))
                        : null;
                      const urgent = daysUntil !== null && daysUntil >= 0 && daysUntil <= 14;
                      return (
                        <Card key={event.id} padded={false} className="flex flex-col">
                          <div className="flex-1 space-y-4 p-4 sm:p-5">
                            <div className="flex gap-4">
                              <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                                {event.coverImageUrlDisplay ? (
                                  <img src={event.coverImageUrlDisplay} alt="" className="h-full w-full object-cover" />
                                ) : (
                                  <span className="grid h-full place-items-center text-slate-300">
                                    <CalendarDays className="h-7 w-7" />
                                  </span>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap gap-1.5">
                                  <Badge>{event.dateType === "booking" ? tr("ແບບຈອງ") : tr("ທົ່ວໄປ")}</Badge>
                                  {event.category && <Badge>{categoryName(event.category)}</Badge>}
                                  {urgent && <Badge tone="danger">{tr("ອີກ")} {daysUntil}  {tr("ມື້")}</Badge>}
                                </div>
                                <h3 className="mt-1.5 line-clamp-2 font-semibold text-slate-900">{event.title}</h3>
                                <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500">
                                  <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                                  {event.startDate
                                    ? formatEventDateDDMMYYYY(event.startDate)
                                    : tr("ສ້າງ {0}", dateTime(event.createdAt, locale))}
                                </p>
                                <p className="mt-0.5 flex items-center gap-1.5 text-sm text-slate-500">
                                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                                  <span className="truncate">{location || tr("ບໍ່ໄດ້ລະບຸສະຖານທີ່")}</span>
                                </p>
                              </div>
                            </div>

                            <dl className="grid gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 text-sm sm:grid-cols-3">
                              <div className="bg-white p-3">
                                <dt className="text-xs text-slate-500">{trAs("ຜູ້ຈັດງານ", "Organizer")}</dt>
                                <dd className="mt-0.5 truncate font-medium text-slate-900">{event.organizer.name}</dd>
                                <dd className="truncate text-xs text-slate-500">{contact || "—"}</dd>
                              </div>
                              <div className="bg-white p-3">
                                <dt className="text-xs text-slate-500">{tr("ບັນຊີຮັບເງິນ")}</dt>
                                <dd className="mt-0.5 truncate font-medium text-slate-900">
                                  {event.privateDetails?.bankName || tr("ບໍ່ໄດ້ລະບຸ")}
                                </dd>
                                <dd className="truncate text-xs text-slate-500">
                                  {event.privateDetails?.accountNumber || "—"}
                                </dd>
                              </div>
                              <div className="bg-white p-3">
                                <dt className="text-xs text-slate-500">{tr("ປີ້")}</dt>
                                <dd className="mt-0.5 font-medium text-slate-900">
                                  {minPrice > 0 ? tr("ເລີ່ມ {0}", money(minPrice, locale)) : tr("ບໍ່ເສຍຄ່າ")}
                                </dd>
                                <dd className="text-xs text-slate-500">
                                  {event.tiers.length}  {tr("ປະເພດ ·")} {totalCapacity || tr("ບໍ່ຈຳກັດ")}  {tr("ບ່ອນ")}
                                </dd>
                              </div>
                            </dl>

                            {rejectingEventId === event.id && (
                              <Field label={tr("ເຫດຜົນທີ່ປະຕິເສດ")} hint={tr("ຜູ້ຈັດງານຈະເຫັນຂໍ້ຄວາມນີ້ ແລະ ສາມາດແກ້ໄຂແລ້ວສົ່ງໃໝ່.")}>
                                <textarea
                                  value={reasons[event.id] ?? ""}
                                  onChange={(e) =>
                                    setReasons((current) => ({ ...current, [event.id]: e.target.value }))
                                  }
                                  rows={3}
                                  autoFocus
                                  className={textareaClass}
                                  placeholder={tr("ລະບຸຈຸດທີ່ຜູ້ຈັດງານຕ້ອງແກ້ໄຂ")}
                                />
                              </Field>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 sm:px-5">
                            <Link
                              to={eventPath(event)}
                              target="_blank"
                              rel="noreferrer"
                              className={buttonClass("ghost", "sm")}
                            >
                              <Eye className="h-4 w-4" />  {tr("ເບິ່ງຕົວຢ່າງ")}
                              <ExternalLink className="h-3.5 w-3.5" />
                            </Link>
                            <div className="flex gap-2">
                              {rejectingEventId === event.id && (
                                <Button size="sm" variant="ghost" onClick={() => setRejectingEventId(null)}>
                                  
                                  {tr("ຍົກເລີກ")}
                                </Button>
                              )}
                              <Button
                                size="sm"
                                disabled={!!busyKey || (rejectingEventId === event.id && !reasons[event.id]?.trim())}
                                onClick={() => {
                                  if (rejectingEventId === event.id && reasons[event.id]?.trim()) {
                                    void updateEventStatus(event, "rejected");
                                  } else {
                                    setRejectingEventId(event.id);
                                  }
                                }}
                                icon={<X className="h-4 w-4" />}
                                className={rejectingEventId === event.id ? "border-rose-200 text-rose-700 hover:bg-rose-50" : undefined}
                              >
                                {rejectingEventId === event.id ? tr("ຢືນຢັນປະຕິເສດ") : tr("ປະຕິເສດ")}
                              </Button>
                              <Button
                                size="sm"
                                variant="primary"
                                disabled={!!busyKey}
                                onClick={() => void updateEventStatus(event, "published")}
                                icon={<Check className="h-4 w-4" />}
                              >
                                
                                {tr("ອະນຸມັດ ແລະ ເຜີຍແຜ່")}
                              </Button>
                            </div>
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {eventsTab && (
              <div className="space-y-4">
                {activeTab === "event-booking" && (
                  <StatGrid>
                    <StatCard label={tr("ກິດຈະກຳຈອງ")} value={bookingSummary.total} icon={<CalendarDays />} />
                    <StatCard label={tr("ລໍຖ້າກວດ")} value={bookingSummary.pending} icon={<Clock />} tone={bookingSummary.pending ? "warning" : "neutral"} />
                    <StatCard label={tr("ການຈອງທັງໝົດ")} value={bookingSummary.tickets.toLocaleString()} icon={<Ticket />} />
                    <StatCard label={tr("ມູນຄ່າການຈອງ")} value={money(bookingSummary.valueKip, locale)} icon={<Banknote />} tone="success" />
                  </StatGrid>
                )}
                {activeTab === "past" && (
                  <StatGrid>
                    <StatCard label={tr("ກິດຈະກຳທີ່ສຳເລັດ")} value={pastSummary.total} icon={<CircleCheck />} />
                    <StatCard label={tr("ປີ້ທີ່ຂາຍໄດ້")} value={pastSummary.tickets.toLocaleString()} icon={<Ticket />} />
                    <StatCard label={tr("ຍອດຂາຍລວມ")} value={money(pastSummary.salesKip, locale)} hint={tr("ກ່ອນຫັກຄ່າທຳນຽມ")} icon={<TrendingUp />} />
                    <StatCard
                      label={tr("ຍອດໂອນໂດຍປະມານ")}
                      value={money(pastSummary.payoutKip, locale)}
                      hint={tr("ກ່ອນສ່ວນຫຼຸດ ແລະ ຄືນເງິນ. ຍອດຈິງຢູ່ໜ້າ ການເບີກຈ່າຍ")}
                      icon={<Banknote />}
                      tone="success"
                    />
                  </StatGrid>
                )}

                <Card padded={false}>
                  <div className="border-b border-slate-100 p-3 sm:p-4">
                    <Toolbar>
                      <SearchInput
                        value={eventSearch}
                        onChange={setEventSearch}
                        placeholder={tr("ຄົ້ນຫາຊື່ກິດຈະກຳ, ຜູ້ຈັດງານ, ສະຖານທີ່")}
                        className="sm:flex-1"
                      />
                      <div className="flex gap-2">
                        <select
                          aria-label={tr("ເດືອນ")}
                          value={eventMonth}
                          onChange={(event) => setEventMonth(event.target.value)}
                          className={`${selectClass} sm:w-36`}
                        >
                          <option value="all">{tr("ທຸກເດືອນ")}</option>
                          {Array.from({ length: 12 }, (_, index) => {
                            const month = String(index + 1).padStart(2, "0");
                            return (
                              <option key={month} value={month}>
                                {new Intl.DateTimeFormat(adminLocale(), { month: "long" }).format(new Date(2000, index, 1))}
                              </option>
                            );
                          })}
                        </select>
                        <select
                          aria-label={tr("ປີ")}
                          value={eventYear}
                          onChange={(event) => setEventYear(event.target.value)}
                          className={`${selectClass} sm:w-28`}
                        >
                          <option value="all">{tr("ທຸກປີ")}</option>
                          {eventYearOptions.map((year) => (
                            <option key={year} value={year}>
                              {year}
                            </option>
                          ))}
                        </select>
                      </div>
                    </Toolbar>
                  </div>

                  {visibleEvents.length === 0 ? (
                    <EmptyState
                      icon={<CalendarDays />}
                      title={
                        activeTab === "event-booking"
                          ? tr("ຍັງບໍ່ມີກິດຈະກຳແບບຈອງ")
                          : activeTab === "past"
                            ? tr("ຍັງບໍ່ມີກິດຈະກຳທີ່ສຳເລັດ")
                            : tr("ບໍ່ພົບກິດຈະກຳ")
                      }
                      description={
                        eventSearch || eventMonth !== "all" || eventYear !== "all"
                          ? tr("ລອງປ່ຽນຄຳຄົ້ນຫາ ຫຼື ຕົວກັ່ນຕອງ.")
                          : activeTab === "event-booking"
                            ? tr("ສ້າງກິດຈະກຳແບບຈອງ ເພື່ອກຳນົດມື້, ເວລາ ແລະ ຈຳນວນທີ່ຮັບຈອງ.")
                            : undefined
                      }
                      action={activeTab === "event-booking" ? createEventLink("booking") : undefined}
                    />
                  ) : (
                    <>
                      {/* Desktop: table */}
                      <div className={`hidden md:block ${table.wrap}`}>
                        <table className={table.table}>
                          <thead className={table.thead}>
                            <tr>
                              <th className={table.th}>{tr("ກິດຈະກຳ")}</th>
                              <th className={table.th}>{tr("ສະຖານະ")}</th>
                              <th className={table.th}>{tr("ວັນທີ")}</th>
                              <th className={`${table.th} text-right`}>{tr("ປີ້ທີ່ຂາຍ")}</th>
                              <th className={`${table.th} text-right`}>{tr("ມູນຄ່າ")}</th>
                              <th className={`${table.th} w-24`}><span className="sr-only">{tr("ຈັດການ")}</span></th>
                            </tr>
                          </thead>
                          <tbody className={table.tbody}>
                            {visibleEvents.map((event) => {
                              const sold = event.tiers.reduce((total, tier) => total + (tier.quantitySold ?? 0), 0);
                              const capacity = event.tiers.reduce((total, tier) => total + (tier.quantityTotal ?? 0), 0);
                              const ticketValue = event.tiers.reduce(
                                (total, tier) => total + tier.priceKip * (tier.quantitySold ?? 0),
                                0,
                              );
                              const cover = event.coverImageUrlDisplay || event.coverImageUrl;
                              return (
                                <tr key={event.id} className={table.tr}>
                                  <td className={table.td}>
                                    <div className="flex items-center gap-3">
                                      <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100 text-slate-400">
                                        {cover ? <img src={cover} alt="" className="h-full w-full object-cover" /> : <CalendarDays className="h-4 w-4" />}
                                      </div>
                                      <div className="min-w-0">
                                        <Link
                                          to={eventPath(event)}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="block max-w-[340px] truncate font-medium text-slate-900 hover:text-orange-600"
                                        >
                                          {event.title}
                                        </Link>
                                        <p className="max-w-[340px] truncate text-xs text-slate-500">
                                          {event.organizer.name}
                                          {event.venueName || event.province ? ` · ${formatLocationDisplay(event, adminLanguage())}` : ""}
                                          {event.category ? ` · ${categoryName(event.category)}` : ""}
                                        </p>
                                      </div>
                                    </div>
                                  </td>
                                  <td className={table.td}><StatusBadge status={salesStatus(event)} /></td>
                                  <td className={`${table.td} whitespace-nowrap text-slate-600`}>
                                    {event.startDate
                                      ? formatEventDateDDMMYYYY(event.startDate)
                                      : new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(event.createdAt))}
                                  </td>
                                  <td className={`${table.td} whitespace-nowrap text-right tabular-nums`}>
                                    {sold.toLocaleString()}
                                    <span className="text-slate-400"> / {capacity ? capacity.toLocaleString() : "∞"}</span>
                                  </td>
                                  <td className={`${table.td} whitespace-nowrap text-right font-medium tabular-nums text-slate-900`}>
                                    {money(ticketValue, locale)}
                                  </td>
                                  <td className={table.td}>
                                    <div className="flex justify-end gap-1">
                                      <Link
                                        to={eventPath(event)}
                                        target="_blank"
                                        rel="noreferrer"
                                        aria-label={tr("ເບິ່ງໜ້າກິດຈະກຳ")}
                                        title={tr("ເບິ່ງໜ້າກິດຈະກຳ")}
                                        className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                                      >
                                        <Eye className="h-4 w-4" />
                                      </Link>
                                      <Link
                                        to={`/create?adminEdit=${encodeURIComponent(event.id)}`}
                                        aria-label={tr("ແກ້ໄຂກິດຈະກຳ")}
                                        title={tr("ແກ້ໄຂກິດຈະກຳ")}
                                        className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                                      >
                                        <Pencil className="h-4 w-4" />
                                      </Link>
                                      {canPauseSales(event) && (
                                        <button
                                          type="button"
                                          onClick={() => setPauseCandidate(event)}
                                          aria-label={event.salesPausedAt ? tr("ເປີດຂາຍປີ້ຄືນ") : tr("ຢຸດຂາຍປີ້ຊົ່ວຄາວ")}
                                          title={event.salesPausedAt ? tr("ເປີດຂາຍປີ້ຄືນ") : tr("ຢຸດຂາຍປີ້ຊົ່ວຄາວ")}
                                          className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                                        >
                                          {event.salesPausedAt ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                                        </button>
                                      )}
                                      {CANCELLABLE.includes(event.status) && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setCancelConfirmed(false);
                                            setCancelCandidate(event);
                                          }}
                                          aria-label={tr("ຍົກເລີກກິດຈະກຳ")}
                                          title={tr("ຍົກເລີກກິດຈະກຳ")}
                                          className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600"
                                        >
                                          <Ban className="h-4 w-4" />
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      {/* Phones: list */}
                      <ul className="divide-y divide-slate-100 md:hidden">
                        {visibleEvents.map((event) => {
                          const sold = event.tiers.reduce((total, tier) => total + (tier.quantitySold ?? 0), 0);
                          const ticketValue = event.tiers.reduce(
                            (total, tier) => total + tier.priceKip * (tier.quantitySold ?? 0),
                            0,
                          );
                          const cover = event.coverImageUrlDisplay || event.coverImageUrl;
                          return (
                            <li key={event.id} className="flex gap-3 p-4">
                              <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100 text-slate-400">
                                {cover ? <img src={cover} alt="" className="h-full w-full object-cover" /> : <CalendarDays className="h-5 w-5" />}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-start justify-between gap-2">
                                  <Link to={eventPath(event)} className="line-clamp-2 font-medium text-slate-900">
                                    {event.title}
                                  </Link>
                                  <div className="-mr-1 flex shrink-0">
                                    <Link
                                      to={`/create?adminEdit=${encodeURIComponent(event.id)}`}
                                      aria-label={tr("ແກ້ໄຂກິດຈະກຳ")}
                                      className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"
                                    >
                                      <Pencil className="h-4 w-4" />
                                    </Link>
                                    {canPauseSales(event) && (
                                      <button
                                        type="button"
                                        onClick={() => setPauseCandidate(event)}
                                        aria-label={event.salesPausedAt ? tr("ເປີດຂາຍປີ້ຄືນ") : tr("ຢຸດຂາຍປີ້ຊົ່ວຄາວ")}
                                        className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"
                                      >
                                        {event.salesPausedAt ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                                      </button>
                                    )}
                                    {CANCELLABLE.includes(event.status) && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setCancelConfirmed(false);
                                          setCancelCandidate(event);
                                        }}
                                        aria-label={tr("ຍົກເລີກກິດຈະກຳ")}
                                        className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600"
                                      >
                                        <Ban className="h-4 w-4" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                                <p className="mt-0.5 truncate text-xs text-slate-500">
                                  {event.organizer.name} ·{" "}
                                  {event.startDate ? formatEventDateDDMMYYYY(event.startDate) : "—"}
                                </p>
                                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                                  <StatusBadge status={salesStatus(event)} />
                                  <span className="tabular-nums">{sold}  {tr("ປີ້")}</span>
                                  <span className="tabular-nums font-medium text-slate-900">{money(ticketValue, locale)}</span>
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </>
                  )}
                  {eventCursor && (
                    <div className="flex justify-center border-t border-slate-100 p-3">
                      <Button disabled={!!busyKey} onClick={() => void loadMoreEvents()}>
                        
                        {tr("ໂຫຼດເພີ່ມ")}
                      </Button>
                    </div>
                  )}
                </Card>
              </div>
            )}

            {activeTab === "users" && (
              <div className="space-y-4">
                <StatGrid cols={3}>
                  <StatCard label={tr("ຜູ້ໃຊ້ທັງໝົດ")} value={userSummary.total.toLocaleString()} icon={<Users />} />
                  <StatCard label={tr("ໃຊ້ງານ")} value={userSummary.active.toLocaleString()} icon={<CircleCheck />} tone="success" />
                  <StatCard
                    label={tr("ຖືກລະງັບ")}
                    value={userSummary.suspended.toLocaleString()}
                    icon={<Ban />}
                    tone={userSummary.suspended ? "danger" : "neutral"}
                  />
                </StatGrid>

                <Card padded={false}>
                  <div className="border-b border-slate-100 p-3 sm:p-4">
                    <Toolbar>
                      <form
                        className="sm:flex-1"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void loadUsers(null, false);
                        }}
                      >
                        <SearchInput
                          value={userSearch}
                          onChange={setUserSearch}
                          placeholder={tr("ຄົ້ນຫາຊື່, email, ເບີໂທ ຫຼື ID")}
                        />
                      </form>
                      <Segmented
                        label={tr("ບົດບາດ")}
                        value={userRole}
                        onChange={setUserRole}
                        options={[
                          { value: "all", label: tr("ທຸກບົດບາດ") },
                          { value: "user", label: trAs("ຜູ້ໃຊ້", "User") },
                          { value: "organizer", label: trAs("ຜູ້ຈັດງານ", "Organizer") },
                          { value: "admin", label: tr("ຜູ້ດູແລ") },
                        ]}
                      />
                      <Segmented
                        label={tr("ສະຖານະ")}
                        value={userStatus}
                        onChange={setUserStatus}
                        options={[
                          { value: "all", label: tr("ທັງໝົດ") },
                          { value: "active", label: tr("ໃຊ້ງານ") },
                          { value: "suspended", label: tr("ລະງັບ") },
                        ]}
                      />
                    </Toolbar>
                  </div>
                  {usersError && (
                    <div className="border-b border-slate-100 p-3">
                      <Alert tone="error">{usersError}</Alert>
                    </div>
                  )}

                  {/* Desktop: table */}
                  <div className={`hidden md:block ${table.wrap}`}>
                    <table className={table.table}>
                      <thead className={table.thead}>
                        <tr>
                          <th className={table.th}>{trAs("ຜູ້ໃຊ້", "User")}</th>
                          <th className={table.th}>{tr("ຕິດຕໍ່")}</th>
                          <th className={table.th}>{tr("ບົດບາດ")}</th>
                          <th className={table.th}>{tr("ສະຖານະ")}</th>
                          <th className={`${table.th} text-right`}>{tr("ຄຳສັ່ງຊື້")}</th>
                          <th className={`${table.th} w-40`}><span className="sr-only">{tr("ຈັດການ")}</span></th>
                        </tr>
                      </thead>
                      <tbody className={table.tbody}>
                        {users.map((item) => (
                          <tr key={item.id} className={table.tr}>
                            <td className={table.td}>
                              <div className="flex items-center gap-3">
                                <Avatar name={item.firstName || item.email || "U"} />
                                <div className="min-w-0">
                                  <p className="truncate font-medium text-slate-900">
                                    {displayName(item.firstName, item.lastName)}
                                  </p>
                                  <p className="text-xs text-slate-500">
                                    {item.publicId || "—"}  {tr("· ເຂົ້າຮ່ວມ")}{" "}
                                    {new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(item.createdAt))}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className={table.td}>
                              <p className="truncate text-slate-700">{item.email || "—"}</p>
                              <p className="text-xs text-slate-500">{item.phone || "—"}</p>
                            </td>
                            <td className={table.td}><StatusBadge status={item.role} /></td>
                            <td className={table.td}><StatusBadge status={item.isSuspended ? "suspended" : "active"} /></td>
                            <td className={`${table.td} text-right tabular-nums`}>{item._count.orders}</td>
                            <td className={table.td}>
                              <div className="flex items-center justify-end gap-1">
                                {item.role === "user" && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    disabled={!!busyKey}
                                    onClick={() => setOrganizerCandidate(item)}
                                    icon={<UserPlus className="h-3.5 w-3.5" />}
                                  >
                                    
                                    {tr("ເປັນຜູ້ຈັດງານ")}
                                  </Button>
                                )}
                                <IconButton label={tr("ແກ້ໄຂຜູ້ໃຊ້")} disabled={!!busyKey} onClick={() => openUserEditor(item)}>
                                  <Pencil className="h-4 w-4" />
                                </IconButton>
                                <IconButton
                                  label={tr("ລົບຜູ້ໃຊ້")}
                                  tone="danger"
                                  disabled={!!busyKey}
                                  onClick={() => setDeletingUser(item)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </IconButton>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {/* Phones: list */}
                  <ul className="divide-y divide-slate-100 md:hidden">
                    {users.map((item) => (
                      <li key={item.id} className="flex items-start gap-3 p-4">
                        <Avatar name={item.firstName || item.email || "U"} className="mt-0.5" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-slate-900">{displayName(item.firstName, item.lastName)}</p>
                          <p className="truncate text-xs text-slate-500">{item.email || item.phone || "—"}</p>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <StatusBadge status={item.role} />
                            <StatusBadge status={item.isSuspended ? "suspended" : "active"} />
                          </div>
                        </div>
                        <div className="flex">
                          <IconButton label={tr("ແກ້ໄຂຜູ້ໃຊ້")} disabled={!!busyKey} onClick={() => openUserEditor(item)}>
                            <Pencil className="h-4 w-4" />
                          </IconButton>
                          <IconButton label={tr("ລົບຜູ້ໃຊ້")} tone="danger" disabled={!!busyKey} onClick={() => setDeletingUser(item)}>
                            <Trash2 className="h-4 w-4" />
                          </IconButton>
                        </div>
                      </li>
                    ))}
                  </ul>

                  {users.length === 0 && !usersLoading && (
                    <EmptyState icon={<Users />} title={tr("ບໍ່ພົບຜູ້ໃຊ້")} description={tr("ລອງປ່ຽນຄຳຄົ້ນຫາ ຫຼື ຕົວກັ່ນຕອງ.")} />
                  )}
                  {usersLoading && users.length === 0 && (
                    <div className="space-y-2 p-4">
                      {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-12" />)}
                    </div>
                  )}
                  {usersCursor && (
                    <div className="flex justify-center border-t border-slate-100 p-3">
                      <Button disabled={usersLoading} onClick={() => void loadUsers(usersCursor, true)}>
                        {usersLoading ? tr("ກຳລັງໂຫຼດ…") : tr("ໂຫຼດເພີ່ມ")}
                      </Button>
                    </div>
                  )}
                </Card>
              </div>
            )}

            {activeTab === "organizers" && token && (
              <OrganizerManagement token={token} onChanged={() => void refresh(true)} />
            )}

            {activeTab === "refunds" && (
              <AdminRefunds token={token} initialRefunds={refunds} onUpdated={() => void refresh(true)} />
            )}

            {activeTab === "activity" && <AdminActivityLog token={token} initialLogs={auditLogs} />}

            {activeTab === "notifications" && <AdminNotifications token={token} />}

            {activeTab === "whatsapp" && <AdminWhatsApp token={token} />}

            {activeTab === "settings" && (
              <Card>
                <SiteSettingsTab lang={lang} t={{}} addActivityLog={() => void refresh(true)} />
              </Card>
            )}

            {activeTab === "blogs" && (
              <Card>
                <AdminBlogsTab onChanged={() => void refresh(true)} />
              </Card>
            )}
          </>
        )}

        <p className="flex items-center justify-center gap-1.5 pt-2 text-xs text-slate-400">
          <ShieldCheck className="h-3.5 w-3.5" />  {tr("ທຸກການດຳເນີນການຖືກກວດສອບສິດທີ່ເຊີບເວີ ແລະ ບັນທຶກໄວ້ໃນປະຫວັດ")}
        </p>
      </AdminShell>

      {pauseCandidate && (
        <AdminSalesPauseModal
          event={pauseCandidate}
          onClose={() => setPauseCandidate(null)}
          onConfirm={(reason) => changeSalesPause(pauseCandidate, reason)}
        />
      )}

      {cancelCandidate && (
        <Modal
          tone="danger"
          title={tr("ຍົກເລີກກິດຈະກຳ")}
          subtitle={cancelCandidate.title}
          icon={<Ban />}
          onClose={() => setCancelCandidate(null)}
          footer={
            <>
              <Button onClick={() => setCancelCandidate(null)}>{tr("ກັບຄືນ")}</Button>
              <Button
                variant="danger"
                disabled={!cancelConfirmed || busyKey === `cancel:${cancelCandidate.id}`}
                onClick={() => void cancelEvent(cancelCandidate)}
                icon={<Ban className="h-4 w-4" />}
              >
                {tr("ຢືນຢັນການຍົກເລີກ")}
              </Button>
            </>
          }
        >
          <div className="space-y-4 p-5">
            <p className="text-sm text-slate-600">
              {tr("ປີ້ທີ່ຂາຍແລ້ວ: {0}", cancelCandidate.tiers.reduce((total, tier) => total + (tier.quantitySold ?? 0), 0).toLocaleString())}
            </p>
            <Alert tone="warning">
              {tr("ເມື່ອຍົກເລີກ: ປີ້ທັງໝົດຈະໃຊ້ບໍ່ໄດ້, ລະບົບຈະສ້າງຄຳຂໍຄືນເງິນເຕັມຈຳນວນໃຫ້ທຸກຄຳສັ່ງຊື້ທີ່ຈ່າຍແລ້ວ ແລະ ແຈ້ງຜູ້ຊື້ ແລະ ຜູ້ຈັດງານ. ເງິນຈະຍັງບໍ່ຖືກໂອນຄືນ ຈົນກວ່າທ່ານຈະອະນຸມັດໃນໜ້າ ການຄືນເງິນ. ບໍ່ສາມາດຍົກເລີກການກະທຳນີ້ໄດ້.")}
            </Alert>
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded border-slate-300"
                checked={cancelConfirmed}
                onChange={(e) => setCancelConfirmed(e.target.checked)}
              />
              {tr("ຂ້ອຍເຂົ້າໃຈ ແລະ ຕ້ອງການຍົກເລີກກິດຈະກຳນີ້")}
            </label>
          </div>
        </Modal>
      )}

      {organizerCandidate && (
        <Modal
          title={tr("ປ່ຽນເປັນຜູ້ຈັດງານ")}
          subtitle={tr("ຜູ້ໃຊ້ນີ້ຈະສາມາດສ້າງ ແລະ ຈັດການກິດຈະກຳໄດ້")}
          icon={<Building2 />}
          onClose={() => setOrganizerCandidate(null)}
          footer={
            <>
              <Button onClick={() => setOrganizerCandidate(null)}>{tr("ຍົກເລີກ")}</Button>
              <Button
                variant="primary"
                disabled={busyKey === `user:${organizerCandidate.id}`}
                onClick={async () => {
                  const updated = await updateUserAccess(organizerCandidate, { role: "organizer" });
                  if (updated) setOrganizerCandidate(null);
                }}
                icon={<CircleCheck className="h-4 w-4" />}
              >
                
                {tr("ຢືນຢັນ")}
              </Button>
            </>
          }
        >
          <div className="space-y-4 p-5">
            <div className="flex items-center gap-3">
              <Avatar name={organizerCandidate.firstName || organizerCandidate.email || "U"} className="h-10 w-10" />
              <div className="min-w-0">
                <p className="truncate font-medium text-slate-900">
                  {displayName(organizerCandidate.firstName, organizerCandidate.lastName)}
                </p>
                <p className="truncate text-sm text-slate-500">{organizerCandidate.email}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <StatusBadge status={organizerCandidate.role} />
              <span aria-hidden>→</span>
              <StatusBadge status="organizer" />
            </div>
            <Alert tone="warning">{tr("ເມື່ອຢືນຢັນ ຜູ້ໃຊ້ຈະສາມາດສ້າງກິດຈະກຳ, ຂາຍປີ້ ແລະ ເບິ່ງຄຳສັ່ງຊື້ຂອງກິດຈະກຳຕົນເອງ.")}</Alert>
          </div>
        </Modal>
      )}

      {editingUser && editDraft && (
        <Modal
          title={tr("ແກ້ໄຂຜູ້ໃຊ້")}
          subtitle={`ID: ${editingUser.publicId || editingUser.id}`}
          icon={<Pencil />}
          size="lg"
          onClose={() => {
            setEditingUser(null);
            setEditDraft(null);
          }}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void saveUserEdits();
            }}
          >
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <Field label={tr("ຊື່")}>
                <input
                  value={editDraft.firstName}
                  onChange={(event) => setEditDraft({ ...editDraft, firstName: event.target.value })}
                  className={inputClass}
                />
              </Field>
              <Field label={tr("ນາມສະກຸນ")}>
                <input
                  value={editDraft.lastName}
                  onChange={(event) => setEditDraft({ ...editDraft, lastName: event.target.value })}
                  className={inputClass}
                />
              </Field>
              <Field label="Email" className="sm:col-span-2" hint={tr("Email ໃນໂປຣໄຟລ໌. ການເຂົ້າລະບົບບໍ່ປ່ຽນ.")}>
                <input
                  required
                  type="email"
                  value={editDraft.email}
                  onChange={(event) => setEditDraft({ ...editDraft, email: event.target.value })}
                  className={inputClass}
                />
              </Field>
              <Field label={tr("ເບີໂທ")} className="sm:col-span-2">
                <input
                  value={editDraft.phone}
                  onChange={(event) => setEditDraft({ ...editDraft, phone: event.target.value })}
                  placeholder="+856 20 ..."
                  className={inputClass}
                />
              </Field>
              <Field label={tr("ບົດບາດ")}>
                <select
                  value={editDraft.role}
                  onChange={(event) => setEditDraft({ ...editDraft, role: event.target.value as AdminUser["role"] })}
                  className={selectClass}
                >
                  <option value="user">{trAs("ຜູ້ໃຊ້", "User")}</option>
                  <option value="organizer">{trAs("ຜູ້ຈັດງານ", "Organizer")}</option>
                  <option value="admin">{tr("ຜູ້ດູແລລະບົບ")}</option>
                </select>
              </Field>
              <Field label={tr("ສະຖານະ")}>
                <select
                  value={editDraft.status}
                  onChange={(event) =>
                    setEditDraft({ ...editDraft, status: event.target.value as UserEditDraft["status"] })
                  }
                  className={selectClass}
                >
                  <option value="active">{tr("ໃຊ້ງານ")}</option>
                  <option value="suspended">{tr("ລະງັບ")}</option>
                </select>
              </Field>
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3 sm:flex-row sm:justify-end">
              <Button
                onClick={() => {
                  setEditingUser(null);
                  setEditDraft(null);
                }}
              >
                
                {tr("ຍົກເລີກ")}
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={busyKey === `user:${editingUser.id}` || !editDraft.email.trim()}
              >
                
                {tr("ບັນທຶກ")}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {deletingUser && (
        <Modal
          title={tr("ລົບຜູ້ໃຊ້")}
          subtitle={tr("ບັນຊີຈະເຂົ້າລະບົບບໍ່ໄດ້ທັນທີ")}
          icon={<Trash2 />}
          tone="danger"
          onClose={() => setDeletingUser(null)}
          footer={
            <>
              <Button onClick={() => setDeletingUser(null)}>{tr("ຍົກເລີກ")}</Button>
              <Button
                variant="danger"
                disabled={busyKey === `user:${deletingUser.id}`}
                onClick={() => void deleteUserAccount(deletingUser)}
                icon={<Trash2 className="h-4 w-4" />}
              >
                
                {tr("ລົບຜູ້ໃຊ້")}
              </Button>
            </>
          }
        >
          <div className="space-y-3 p-5">
            <div className="flex items-center gap-3">
              <Avatar name={deletingUser.firstName || deletingUser.email || "U"} className="h-10 w-10" />
              <div className="min-w-0">
                <p className="truncate font-medium text-slate-900">
                  {displayName(deletingUser.firstName, deletingUser.lastName)}
                </p>
                <p className="truncate text-sm text-slate-500">{deletingUser.email}</p>
              </div>
            </div>
            <p className="text-sm text-slate-600">
              
              {tr("ບັນຊີຈະຖືກນຳອອກຈາກລາຍການ ແລະ ເຂົ້າລະບົບບໍ່ໄດ້. ປະຫວັດຄຳສັ່ງຊື້ ແລະ ກິດຈະກຳຈະຍັງເກັບໄວ້ເພື່ອບັນຊີ.")}
            </p>
          </div>
        </Modal>
      )}
    </>
  );
}

function OrganizerManagement({
  token,
  onChanged,
}: {
  token: string;
  onChanged: () => void;
}) {
  const locale = adminLocale();
  const authOptions = useMemo(
    () => ({ token, throwOnError: true as const }),
    [token],
  );
  const [organizers, setOrganizers] = useState<AdminOrganizer[]>([]);
  const [summary, setSummary] = useState<OrganizerSummary>({
    total: 0,
    active: 0,
    suspended: 0,
    events: 0,
  });
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [viewing, setViewing] = useState<AdminOrganizer | null>(null);
  const [detail, setDetail] = useState<OrganizerDetail | null>(null);
  const [editing, setEditing] = useState<AdminOrganizer | null>(null);
  const [demoting, setDemoting] = useState<AdminOrganizer | null>(null);
  const [deleting, setDeleting] = useState<AdminOrganizer | null>(null);
  const [draft, setDraft] = useState({
    name: "",
    contactEmail: "",
    contactPhone: "",
    bankName: "",
    accountNumber: "",
    accountHolder: "",
    status: "active" as "active" | "suspended",
  });

  const loadOrganizers = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (status !== "all") params.set("status", status);
    try {
      const result = await api.get<{
        organizers: AdminOrganizer[];
        summary: OrganizerSummary;
      }>(`/admin/organizers?${params.toString()}`, authOptions);
      if (!result.data) throw new Error("Empty organizer list response");
      setOrganizers(result.data.organizers);
      setSummary(result.data.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load organizers");
    } finally {
      setLoading(false);
    }
  }, [authOptions, search, status]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadOrganizers(), 250);
    return () => window.clearTimeout(timer);
  }, [loadOrganizers]);

  async function runOrganizerAction(
    key: string,
    action: () => Promise<unknown>,
    success: string,
  ) {
    setBusy(key);
    setError("");
    setMessage("");
    try {
      await action();
      setMessage(success);
      await loadOrganizers();
      onChanged();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "The action could not be completed");
      return false;
    } finally {
      setBusy("");
    }
  }

  async function openDetails(item: AdminOrganizer) {
    setViewing(item);
    setDetail(null);
    setBusy(`detail:${item.id}`);
    setError("");
    try {
      const result = await api.get<{ organizer: OrganizerDetail }>(
        `/admin/organizers/${item.id}`,
        authOptions,
      );
      if (!result.data) throw new Error("Empty organizer detail response");
      setDetail(result.data.organizer);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load organizer details");
    } finally {
      setBusy("");
    }
  }

  function openEditor(item: AdminOrganizer) {
    setEditing(item);
    setDraft({
      name: item.name,
      contactEmail: item.contactEmail || item.user.email,
      contactPhone: item.contactPhone || item.user.phone || "",
      bankName: item.bankName || "",
      accountNumber: item.accountNumber || "",
      accountHolder: item.accountHolder || "",
      status: item.user.isSuspended ? "suspended" : "active",
    });
  }

  async function saveOrganizer() {
    if (!editing || !draft.name.trim() || !draft.contactEmail.trim()) return;
    const saved = await runOrganizerAction(
      `edit:${editing.id}`,
      () =>
        api.patch(
          `/admin/organizers/${editing.id}`,
          {
            name: draft.name.trim(),
            contactEmail: draft.contactEmail.trim(),
            contactPhone: draft.contactPhone.trim() || null,
            bankName: draft.bankName.trim() || null,
            accountNumber: draft.accountNumber.trim() || null,
            accountHolder: draft.accountHolder.trim() || null,
            suspended: draft.status === "suspended",
          },
          authOptions,
        ),
      tr("ບັນທຶກຂໍ້ມູນຜູ້ຈັດງານສຳເລັດ"),
    );
    if (saved) setEditing(null);
  }

  async function demoteOrganizer(item: AdminOrganizer) {
    const saved = await runOrganizerAction(
      `demote:${item.id}`,
      () => api.patch(`/admin/users/${item.user.id}`, { role: "user" }, authOptions),
      tr("ປ່ຽນຜູ້ຈັດງານເປັນ User ສຳເລັດ"),
    );
    if (saved) setDemoting(null);
  }

  async function deleteOrganizer(item: AdminOrganizer) {
    const saved = await runOrganizerAction(
      `delete:${item.id}`,
      () => api.delete(`/admin/users/${item.user.id}`, authOptions),
      tr("ລົບບັນຊີຜູ້ຈັດງານສຳເລັດ"),
    );
    if (saved) setDeleting(null);
  }

  async function exportOrganizers() {
    setBusy("export");
    setError("");
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (status !== "all") params.set("status", status);
      const result = await api.get<{ organizers: AdminOrganizer[] }>(
        `/admin/organizers/export?${params.toString()}`,
        authOptions,
      );
      if (!result.data) throw new Error("Could not export organizers");
      const cell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
      const rows = [
        ["name", "email", "phone", "bank", "account_holder", "account_number", "events", "status", "joined_at"],
        ...result.data.organizers.map((item) => [
          item.name,
          item.contactEmail || item.user.email,
          item.contactPhone || item.user.phone,
          item.bankName,
          item.accountHolder,
          item.accountNumber,
          item._count.events,
          item.user.isSuspended ? "suspended" : "active",
          item.createdAt,
        ]),
      ];
      const link = document.createElement("a");
      link.href = URL.createObjectURL(
        new Blob([rows.map((row) => row.map(cell).join(",")).join("\r\n")], {
          type: "text/csv;charset=utf-8",
        }),
      );
      link.download = `pasopkan-organizers-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export organizers");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-4">
      {message && <Alert tone="success" onDismiss={() => setMessage("")}>{message}</Alert>}
      {error && <Alert tone="error" onDismiss={() => setError("")}>{error}</Alert>}

      <StatGrid>
        <StatCard label={tr("ຜູ້ຈັດງານທັງໝົດ")} value={summary.total.toLocaleString()} icon={<Building2 />} />
        <StatCard label={tr("ໃຊ້ງານ")} value={summary.active.toLocaleString()} icon={<CircleCheck />} tone="success" />
        <StatCard label={tr("ຖືກລະງັບ")} value={summary.suspended.toLocaleString()} icon={<Ban />} tone={summary.suspended ? "danger" : "neutral"} />
        <StatCard label={tr("ກິດຈະກຳທີ່ສ້າງ")} value={summary.events.toLocaleString()} icon={<CalendarDays />} />
      </StatGrid>

      <Card padded={false}>
        <div className="border-b border-slate-100 p-3 sm:p-4">
          <Toolbar>
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={tr("ຄົ້ນຫາຊື່, email, ເບີໂທ ຫຼື ເລກບັນຊີ")}
              className="sm:flex-1"
            />
            <Segmented
              label={tr("ສະຖານະ")}
              value={status}
              onChange={setStatus}
              options={[
                { value: "all", label: tr("ທັງໝົດ") },
                { value: "active", label: tr("ໃຊ້ງານ") },
                { value: "suspended", label: tr("ລະງັບ") },
              ]}
            />
            <div className="flex gap-2">
              <Button
                onClick={() => void loadOrganizers()}
                disabled={loading}
                icon={<RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />}
              >
                
                {tr("ໂຫຼດໃໝ່")}
              </Button>
              <Button
                onClick={() => void exportOrganizers()}
                disabled={busy === "export"}
                icon={<Download className="h-4 w-4" />}
              >
                
                {tr("ສົ່ງອອກ CSV")}
              </Button>
            </div>
          </Toolbar>
        </div>

        <div className={`hidden md:block ${table.wrap}`}>
          <table className={table.table}>
            <thead className={table.thead}>
              <tr>
                <th className={table.th}>{trAs("ຜູ້ຈັດງານ", "Organizer")}</th>
                <th className={table.th}>{tr("ຕິດຕໍ່")}</th>
                <th className={table.th}>{tr("ບັນຊີທະນາຄານ")}</th>
                <th className={`${table.th} text-right`}>{tr("ກິດຈະກຳ")}</th>
                <th className={table.th}>{tr("ສະຖານະ")}</th>
                <th className={`${table.th} w-36`}><span className="sr-only">{tr("ຈັດການ")}</span></th>
              </tr>
            </thead>
            <tbody className={table.tbody}>
              {organizers.map((item) => (
                <tr key={item.id} className={table.tr}>
                  <td className={table.td}>
                    <div className="flex items-center gap-3">
                      <Avatar name={item.name} />
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-900">{item.name}</p>
                        <p className="text-xs text-slate-500">
                          
                          {tr("ເຂົ້າຮ່ວມ")} {new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(item.createdAt))}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className={table.td}>
                    <p className="truncate text-slate-700">{item.contactEmail || item.user.email}</p>
                    <p className="text-xs text-slate-500">{item.contactPhone || item.user.phone || "—"}</p>
                  </td>
                  <td className={table.td}>
                    {item.bankName || item.accountNumber ? (
                      <>
                        <p className="text-slate-700">{item.bankName || "—"}</p>
                        <p className="font-mono text-xs text-slate-500">{item.accountNumber || "—"}</p>
                      </>
                    ) : (
                      <Badge tone="warning">{tr("ຍັງບໍ່ຕັ້ງຄ່າ")}</Badge>
                    )}
                  </td>
                  <td className={`${table.td} text-right`}>
                    <button
                      type="button"
                      onClick={() => void openDetails(item)}
                      className="font-medium tabular-nums text-slate-900 underline-offset-2 hover:text-orange-600 hover:underline"
                    >
                      {item._count.events}
                    </button>
                  </td>
                  <td className={table.td}>
                    <StatusBadge status={item.user.isSuspended ? "suspended" : "active"} />
                  </td>
                  <td className={table.td}>
                    <div className="flex justify-end gap-1">
                      <IconButton label={tr("ເບິ່ງກິດຈະກຳ")} onClick={() => void openDetails(item)}><Eye className="h-4 w-4" /></IconButton>
                      <IconButton label={tr("ແກ້ໄຂ")} onClick={() => openEditor(item)}><Pencil className="h-4 w-4" /></IconButton>
                      <IconButton label={tr("ປ່ຽນເປັນຜູ້ໃຊ້ທົ່ວໄປ")} onClick={() => setDemoting(item)}><UserMinus className="h-4 w-4" /></IconButton>
                      <IconButton label={tr("ລົບ")} tone="danger" onClick={() => setDeleting(item)}><Trash2 className="h-4 w-4" /></IconButton>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="divide-y divide-slate-100 md:hidden">
          {organizers.map((item) => (
            <li key={item.id} className="flex items-start gap-3 p-4">
              <Avatar name={item.name} className="mt-0.5" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-slate-900">{item.name}</p>
                <p className="truncate text-xs text-slate-500">{item.contactEmail || item.user.email}</p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                  <StatusBadge status={item.user.isSuspended ? "suspended" : "active"} />
                  <span>{item._count.events}  {tr("ກິດຈະກຳ")}</span>
                </div>
              </div>
              <div className="flex">
                <IconButton label={tr("ເບິ່ງກິດຈະກຳ")} onClick={() => void openDetails(item)}><Eye className="h-4 w-4" /></IconButton>
                <IconButton label={tr("ແກ້ໄຂ")} onClick={() => openEditor(item)}><Pencil className="h-4 w-4" /></IconButton>
              </div>
            </li>
          ))}
        </ul>
        {!loading && organizers.length === 0 && (
          <EmptyState icon={<Building2 />} title={tr("ບໍ່ພົບຜູ້ຈັດງານ")} description={tr("ລອງປ່ຽນຄຳຄົ້ນຫາ ຫຼື ຕົວກັ່ນຕອງ.")} />
        )}
        {loading && organizers.length === 0 && (
          <div className="space-y-2 p-4">
            {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-12" />)}
          </div>
        )}
      </Card>

      {viewing && (
        <Modal
          title={viewing.name}
          subtitle={viewing.contactEmail || viewing.user.email}
          icon={<Building2 />}
          size="lg"
          onClose={() => {
            setViewing(null);
            setDetail(null);
          }}
        >
          <div className="p-5">
            <p className="mb-3 text-xs font-medium text-slate-500">{tr("ກິດຈະກຳຂອງຜູ້ຈັດງານນີ້")}</p>
            {busy === `detail:${viewing.id}` && (
              <div className="space-y-2">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-14" />)}</div>
            )}
            {detail && detail.events.length === 0 && (
              <EmptyState icon={<CalendarDays />} title={tr("ຍັງບໍ່ມີກິດຈະກຳ")} className="py-6" />
            )}
            {detail && detail.events.length > 0 && (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {detail.events.map((event) => (
                  <li key={event.id} className="flex items-center gap-3 p-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100 text-slate-400">
                      {event.coverImageUrl && /^https?:/.test(event.coverImageUrl) ? (
                        <img src={event.coverImageUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <CalendarDays className="h-4 w-4" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900">{event.title}</p>
                      <p className="truncate text-xs text-slate-500">
                        {categoryName(event.category) || event.eventType || tr("ກິດຈະກຳ")}
                        {event.startDate ? ` · ${formatEventDateDDMMYYYY(event.startDate)}` : ""}
                        {event.venueName ? ` · ${event.venueName}` : ""}
                      </p>
                    </div>
                    <StatusBadge status={displayEventStatus(event)} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Modal>
      )}

      {editing && (
        <Modal
          title={tr("ແກ້ໄຂຜູ້ຈັດງານ")}
          subtitle={`ID: ${editing.user.publicId || editing.user.id}`}
          icon={<Pencil />}
          size="lg"
          onClose={() => setEditing(null)}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void saveOrganizer();
            }}
          >
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <OrganizerField label={tr("ຊື່ຜູ້ຈັດງານ")} value={draft.name} onChange={(value) => setDraft({ ...draft, name: value })} className="sm:col-span-2" required />
              <OrganizerField label={tr("Email ຕິດຕໍ່")} type="email" value={draft.contactEmail} onChange={(value) => setDraft({ ...draft, contactEmail: value })} required />
              <OrganizerField label={tr("ເບີໂທ")} value={draft.contactPhone} onChange={(value) => setDraft({ ...draft, contactPhone: value })} />
              <Field label={tr("ສະຖານະ")} className="sm:col-span-2">
                <select
                  value={draft.status}
                  onChange={(event) => setDraft({ ...draft, status: event.target.value as "active" | "suspended" })}
                  className={selectClass}
                >
                  <option value="active">{tr("ໃຊ້ງານ")}</option>
                  <option value="suspended">{tr("ລະງັບ (ກິດຈະກຳຈະຖືກເຊື່ອງ)")}</option>
                </select>
              </Field>
              <fieldset className="space-y-4 rounded-lg border border-slate-200 p-4 sm:col-span-2">
                <legend className="px-1 text-sm font-medium text-slate-700">{tr("ບັນຊີຮັບເງິນ")}</legend>
                <OrganizerField label={tr("ຊື່ບັນຊີ / ບໍລິສັດ")} value={draft.accountHolder} onChange={(value) => setDraft({ ...draft, accountHolder: value })} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <OrganizerField label={tr("ທະນາຄານ")} value={draft.bankName} onChange={(value) => setDraft({ ...draft, bankName: value })} />
                  <OrganizerField label={tr("ເລກບັນຊີ")} value={draft.accountNumber} onChange={(value) => setDraft({ ...draft, accountNumber: value })} />
                </div>
                <p className="text-xs text-slate-500">{tr("ການປ່ຽນບັນຊີຖືກບັນທຶກໄວ້ໃນປະຫວັດການເຮັດວຽກ ພ້ອມຄ່າເກົ່າ ແລະ ໃໝ່.")}</p>
              </fieldset>
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3 sm:flex-row sm:justify-end">
              <Button onClick={() => setEditing(null)}>{tr("ຍົກເລີກ")}</Button>
              <Button
                type="submit"
                variant="primary"
                disabled={busy === `edit:${editing.id}` || !draft.name.trim() || !draft.contactEmail.trim()}
              >
                
                {tr("ບັນທຶກ")}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {demoting && (
        <Modal
          title={tr("ປ່ຽນເປັນຜູ້ໃຊ້ທົ່ວໄປ")}
          subtitle={tr("ປິດສິດສ້າງ ແລະ ຈັດການກິດຈະກຳ")}
          icon={<UserMinus />}
          onClose={() => setDemoting(null)}
          footer={
            <>
              <Button onClick={() => setDemoting(null)}>{tr("ຍົກເລີກ")}</Button>
              <Button variant="dark" disabled={busy === `demote:${demoting.id}`} onClick={() => void demoteOrganizer(demoting)}>
                
                {tr("ຢືນຢັນ")}
              </Button>
            </>
          }
        >
          <div className="space-y-4 p-5">
            <div>
              <p className="font-medium text-slate-900">{demoting.name}</p>
              <p className="text-sm text-slate-500">{demoting.contactEmail || demoting.user.email}</p>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status="organizer" />
              <span aria-hidden>→</span>
              <StatusBadge status="user" />
            </div>
            <Alert tone="warning">{tr("ກິດຈະກຳ ແລະ ປະຫວັດເກົ່າຈະຍັງເກັບໄວ້.")}</Alert>
          </div>
        </Modal>
      )}

      {deleting && (
        <Modal
          title={tr("ລົບຜູ້ຈັດງານ")}
          subtitle={tr("ບັນຊີຈະເຂົ້າລະບົບບໍ່ໄດ້ທັນທີ")}
          icon={<Trash2 />}
          tone="danger"
          onClose={() => setDeleting(null)}
          footer={
            <>
              <Button onClick={() => setDeleting(null)}>{tr("ຍົກເລີກ")}</Button>
              <Button
                variant="danger"
                disabled={busy === `delete:${deleting.id}`}
                onClick={() => void deleteOrganizer(deleting)}
                icon={<Trash2 className="h-4 w-4" />}
              >
                
                {tr("ລົບຜູ້ຈັດງານ")}
              </Button>
            </>
          }
        >
          <div className="space-y-2 p-5">
            <p className="font-medium text-slate-900">{deleting.name}</p>
            <p className="text-sm text-slate-500">{deleting.contactEmail || deleting.user.email}</p>
            <p className="pt-2 text-sm text-slate-600">
              
              {tr("ບັນຊີຈະຖືກນຳອອກຈາກລາຍການ ແລະ ກິດຈະກຳຈະຖືກເຊື່ອງ. ປະຫວັດຈະຍັງເກັບໄວ້.")}
            </p>
          </div>
        </Modal>
      )}
    </div>
  );
}

function OrganizerField({
  label,
  value,
  onChange,
  type = "text",
  className = "",
  required = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  className?: string;
  required?: boolean;
}) {
  return (
    <Field label={label} className={className}>
      <input
        required={required}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
      />
    </Field>
  );
}

/** Platform fee deducted from ticket sales when estimating organizer payout (10%). */
const PLATFORM_FEE_RATE = 0.1;
