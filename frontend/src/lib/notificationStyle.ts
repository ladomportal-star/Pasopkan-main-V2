import {
  AlertCircle,
  Bell,
  Calendar,
  Clock,
  Info,
  RotateCcw,
  ShieldCheck,
  Star,
  Ticket,
  Wallet,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import type { AppNotification } from "../types";

type Lang = "en" | "lo";

export interface NotificationAction {
  to: string;
  label: string;
  /** Router state, e.g. which Account tab and event to open. */
  state?: { targetTab: "profile" | "my-event" | "payouts"; targetEventId?: string };
}

export interface NotificationStyle {
  icon: LucideIcon;
  /** Icon tile: background, border and icon colour. */
  tile: string;
  /** Where the notification leads, when there is somewhere useful to go. */
  action: NotificationAction | null;
}

const TONES = {
  green: { tile: "bg-emerald-50 border-emerald-100 text-emerald-600" },
  red: { tile: "bg-red-50 border-red-100 text-red-600" },
  blue: { tile: "bg-blue-50 border-blue-100 text-blue-600" },
  amber: { tile: "bg-amber-50 border-amber-100 text-amber-600" },
  purple: { tile: "bg-purple-50 border-purple-100 text-purple-600" },
  orange: { tile: "bg-orange-50 border-orange-100 text-adv-orange" },
} as const;

const tr = (lang: Lang, en: string, lo: string) => (lang === "lo" ? lo : en);

/**
 * How a notification looks and where it leads. The server sends a `type`, plus `data`
 * with ids and an optional `status`; this turns those into an icon, a colour and a next step.
 */
export function notificationStyle(notif: AppNotification, lang: Lang): NotificationStyle {
  const data = notif.data ?? {};
  const status = notif.status ?? data.status;
  const eventId = notif.eventId ?? data.eventId;
  const accountAction = (
    targetTab: "profile" | "my-event" | "payouts",
    en: string,
    lo: string,
  ): NotificationAction => ({
    to: "/account",
    label: tr(lang, en, lo),
    state: { targetTab, ...(eventId ? { targetEventId: eventId } : {}) },
  });

  if (status === "rejected") {
    return {
      icon: XCircle,
      ...TONES.red,
      // Rejected events are not listed under Manage Events, so open the form itself.
      action: eventId
        ? {
            to: `/create?adminEdit=${encodeURIComponent(eventId)}`,
            label: tr(lang, "Edit and resubmit", "ແກ້ໄຂ ແລະ ສົ່ງໃໝ່"),
          }
        : null,
    };
  }
  if (status === "pending") {
    return {
      icon: Clock,
      ...TONES.amber,
      action: eventId ? { to: "/PskAdmin", label: tr(lang, "Review event", "ກວດສອບກິດຈະກຳ") } : null,
    };
  }
  if (notif.type === "verified") {
    if (status === "published") {
      return {
        icon: ShieldCheck,
        ...TONES.green,
        action: eventId ? { to: `/event/${eventId}`, label: tr(lang, "View event", "ເບິ່ງກິດຈະກຳ") } : null,
      };
    }
    if (status === "approved") {
      return {
        icon: ShieldCheck,
        ...TONES.green,
        action: { to: "/create", label: tr(lang, "Create an event", "ສ້າງກິດຈະກຳ") },
      };
    }
    return {
      icon: Wallet,
      ...TONES.green,
      action: accountAction("payouts", "View payout bills", "ເບິ່ງໃບບິນເບີກຈ່າຍ"),
    };
  }
  if (notif.type === "ticket") {
    if (data.refundId) {
      return {
        icon: RotateCcw,
        ...TONES.blue,
        action: { to: "/dashboard", label: tr(lang, "View my tickets", "ເບິ່ງປີ້ຂອງຂ້ອຍ") },
      };
    }
    // Sent to the organizer when someone buys a ticket for their event.
    if (notif.title === "New ticket order") {
      return {
        icon: Ticket,
        ...TONES.blue,
        action: accountAction("my-event", "View my events", "ເບິ່ງກິດຈະກຳຂອງຂ້ອຍ"),
      };
    }
    return {
      icon: Ticket,
      ...TONES.blue,
      action: data.orderId ? { to: "/dashboard", label: tr(lang, "View my tickets", "ເບິ່ງປີ້ຂອງຂ້ອຍ") } : null,
    };
  }
  if (notif.type === "system") {
    return {
      icon: AlertCircle,
      ...TONES.purple,
      action: accountAction("profile", "Open my account", "ເປີດບັນຊີຂອງຂ້ອຍ"),
    };
  }
  if (notif.type === "upcomingEvent") {
    return {
      icon: Calendar,
      ...TONES.orange,
      action: eventId ? { to: `/event/${eventId}`, label: tr(lang, "View event", "ເບິ່ງກິດຈະກຳ") } : null,
    };
  }
  if (notif.type === "promo") {
    return { icon: Star, ...TONES.amber, action: null };
  }
  if (notif.type === "noted") {
    return { icon: Info, ...TONES.orange, action: null };
  }
  return { icon: Bell, ...TONES.orange, action: null };
}

/** Full date and time, e.g. "9 Dec 2026, 14:05" (English) or "09/12/2026 14:05" (Lao). */
export function formatNotificationTime(iso: string, lang: Lang): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (lang === "lo") return `${d.toLocaleDateString("en-GB")} ${time}`;
  return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}, ${time}`;
}
