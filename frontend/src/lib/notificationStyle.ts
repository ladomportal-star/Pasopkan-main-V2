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
}

export interface NotificationStyle {
  icon: LucideIcon;
  /** Icon tile: background, border and icon colour. */
  tile: string;
  /** Small category label shown next to the time. */
  label: string;
  /** Text colour for the category label. */
  labelColor: string;
  /** Where the notification leads, when there is somewhere useful to go. */
  action: NotificationAction | null;
}

const TONES = {
  green: { tile: "bg-emerald-50 border-emerald-100 text-emerald-600", labelColor: "text-emerald-700" },
  red: { tile: "bg-red-50 border-red-100 text-red-600", labelColor: "text-red-700" },
  blue: { tile: "bg-blue-50 border-blue-100 text-blue-600", labelColor: "text-blue-700" },
  amber: { tile: "bg-amber-50 border-amber-100 text-amber-600", labelColor: "text-amber-700" },
  purple: { tile: "bg-purple-50 border-purple-100 text-purple-600", labelColor: "text-purple-700" },
  orange: { tile: "bg-orange-50 border-orange-100 text-adv-orange", labelColor: "text-orange-700" },
} as const;

const tr = (lang: Lang, en: string, lo: string) => (lang === "lo" ? lo : en);

/**
 * How a notification looks and where it leads. The server sends a `type`, plus `data`
 * with ids and an optional `status`; this turns those into an icon, a colour, a short
 * category and a next step.
 */
export function notificationStyle(notif: AppNotification, lang: Lang): NotificationStyle {
  const data = notif.data ?? {};
  const status = notif.status ?? data.status;
  const eventId = notif.eventId ?? data.eventId;
  const accountAction = (en: string, lo: string): NotificationAction => ({
    to: "/account",
    label: tr(lang, en, lo),
  });

  if (status === "rejected") {
    return {
      icon: XCircle,
      ...TONES.red,
      label: tr(lang, "Needs changes", "ຕ້ອງປັບປຸງ"),
      action: eventId ? accountAction("Edit my event", "ແກ້ໄຂກິດຈະກຳ") : null,
    };
  }
  if (status === "pending") {
    return {
      icon: Clock,
      ...TONES.amber,
      label: tr(lang, "Under review", "ລໍຖ້າກວດສອບ"),
      action: eventId ? { to: "/PskAdmin", label: tr(lang, "Review event", "ກວດສອບກິດຈະກຳ") } : null,
    };
  }
  if (notif.type === "verified") {
    if (status === "published") {
      return {
        icon: ShieldCheck,
        ...TONES.green,
        label: tr(lang, "Approved", "ອະນຸມັດແລ້ວ"),
        action: eventId ? { to: `/event/${eventId}`, label: tr(lang, "View event", "ເບິ່ງກິດຈະກຳ") } : null,
      };
    }
    if (status === "approved") {
      return {
        icon: ShieldCheck,
        ...TONES.green,
        label: tr(lang, "Approved", "ອະນຸມັດແລ້ວ"),
        action: { to: "/create", label: tr(lang, "Create an event", "ສ້າງກິດຈະກຳ") },
      };
    }
    return {
      icon: Wallet,
      ...TONES.green,
      label: tr(lang, "Payout", "ການເບີກຈ່າຍ"),
      action: accountAction("View payout bills", "ເບິ່ງໃບບິນເບີກຈ່າຍ"),
    };
  }
  if (notif.type === "ticket") {
    if (data.refundId) {
      return {
        icon: RotateCcw,
        ...TONES.blue,
        label: tr(lang, "Refund", "ການຄືນເງິນ"),
        action: { to: "/dashboard", label: tr(lang, "View my tickets", "ເບິ່ງປີ້ຂອງຂ້ອຍ") },
      };
    }
    // Sent to the organizer when someone buys a ticket for their event.
    if (notif.title === "New ticket order") {
      return {
        icon: Ticket,
        ...TONES.blue,
        label: tr(lang, "New order", "ຄຳສັ່ງຊື້ໃໝ່"),
        action: accountAction("View my events", "ເບິ່ງກິດຈະກຳຂອງຂ້ອຍ"),
      };
    }
    return {
      icon: Ticket,
      ...TONES.blue,
      label: tr(lang, "Tickets", "ປີ້"),
      action: data.orderId ? { to: "/dashboard", label: tr(lang, "View my tickets", "ເບິ່ງປີ້ຂອງຂ້ອຍ") } : null,
    };
  }
  if (notif.type === "system") {
    return {
      icon: AlertCircle,
      ...TONES.purple,
      label: tr(lang, "Important", "ສຳຄັນ"),
      action: accountAction("Open my account", "ເປີດບັນຊີຂອງຂ້ອຍ"),
    };
  }
  if (notif.type === "upcomingEvent") {
    return {
      icon: Calendar,
      ...TONES.orange,
      label: tr(lang, "Upcoming", "ໃກ້ຈະເຖິງ"),
      action: eventId ? { to: `/event/${eventId}`, label: tr(lang, "View event", "ເບິ່ງກິດຈະກຳ") } : null,
    };
  }
  if (notif.type === "promo") {
    return { icon: Star, ...TONES.amber, label: tr(lang, "Offer", "ໂປຣໂມຊັນ"), action: null };
  }
  if (notif.type === "noted") {
    return { icon: Info, ...TONES.orange, label: tr(lang, "Update", "ອັບເດດ"), action: null };
  }
  return { icon: Bell, ...TONES.orange, label: tr(lang, "Notice", "ແຈ້ງເຕືອນ"), action: null };
}

/** Full date and time, e.g. "9 Dec 2026, 14:05" (English) or "09/12/2026 14:05" (Lao). */
export function formatNotificationTime(iso: string, lang: Lang): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (lang === "lo") return `${d.toLocaleDateString("en-GB")} ${time}`;
  return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}, ${time}`;
}
