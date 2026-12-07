import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  useParams,
  Link,
  useNavigate,
  useSearchParams,
  useLocation,
} from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  Share2,
  Plus,
  Minus,
  Zap,
  Info,
  Calendar,
  Activity,
  MapPin,
  Navigation,
  X,
  Maximize2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Users,
  Map as MapIcon,
  Star,
  MessageSquare,
  Send,
  Languages,
  Globe,
  Instagram,
  Youtube,
  Facebook,
  Linkedin,
  Sliders,
  Settings,
  Save,
  Check,
  Lock,
  Unlock,
  FileEdit,
  ShieldAlert,
  User,
  Building2,
  ShieldCheck,
  Image as ImageIcon,
  Copy,
  Ticket,
  AlertCircle,
  ExternalLink,
  Video,
  Mail,
  Phone,
} from "lucide-react";
import { LaoEvent, TicketTier, Coupon } from "../data/events";
import { api } from "../lib/api";
import { listAllPublicEvents } from "../lib/publicEvents";
import { fromBackendCoupon, fromBackendEvent } from "../lib/eventPayload";
import { formatEventDateRange } from "../lib/dateFormat";
import { useMediaQuery } from "../hooks/useMediaQuery";
import {
  getDistrictsForProvince,
  laosProvinces,
} from "../lib/laosLocations";
import { useLanguage } from "../context/LanguageContext";
import { EventMapPicker } from "../components/EventMapPicker";
import { AdaptiveImage } from "../components/AdaptiveImage";
import {
  extractDominantColor,
  DEFAULT_FALLBACK_COLORS,
  ExtractedColors,
} from "../utils/imageColor";

import DotsLoader from "../components/DotsLoader";
import { useAuth } from "../context/AuthContext";
import { LOGIN_RETURN_KEY } from "../lib/authAccess";
import { supabase } from "../lib/supabase";
import { sanitizeHtml } from "../lib/sanitizeHtml";
import NotFound from "./NotFound";
import SEO, { SITE_ORIGIN } from "../components/SEO";

const XIcon = ({ className = "w-3.5 h-3.5" }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);

const TikTokIcon = ({ className = "w-3.5 h-3.5" }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M19.589 6.686a4.793 4.793 0 0 1-3.77-4.245V2h-3.445v13.672a2.896 2.896 0 0 1-2.901 2.879 2.896 2.896 0 0 1-2.895-2.879 2.896 2.896 0 0 1 2.895-2.879c.307 0 .605.05.882.144V9.458a6.326 6.326 0 0 0-.882-.062c-3.528 0-6.388 2.839-6.388 6.335 0 3.497 2.86 6.336 6.388 6.336 3.527 0 6.387-2.839 6.387-6.336V8.927a8.21 8.21 0 0 0 4.739 1.488V6.97a4.847 4.847 0 0 1-1.008-.284z" />
  </svg>
);

const translations = {
  en: {
    backToEvents: "Back to all activities",
    aboutEvent: "About this Activity",
    languagesSupported: "Languages",
    importantInfo: "Important Information",
    selectTickets: "Select Options",
    quantity: "Quantity",
    checkout: "Get Tickets",
    startingFrom: "From",
    selectVisitDate: "Select Date",
    visitDateDesc: "Select the date you wish to visit.",
    pleaseSelectDate: "Please select a date first.",
    selectTimeSlot: "Select Session Time",
    pleaseSelectTime: "Please select a session time.",
    instant: "Instant Confirmation",
    cancellation:
      "Full refund if cancelled up to 24 hours before the experience starts",
    duration: "Duration",
    promoCode: "Promo Code",
    apply: "Apply",
    discount: "Discount",
    total: "Total",
    applied: "Applied!",
    invalidCode: "Invalid code",
    tooManyAttempts: "Too many attempts. Try again in a few minutes.",
    linkCopied: "Link copied to clipboard!",
    share: "Share",
    startTime: "Activity Starts At",
    ratingsAndReviews: "Ratings & Reviews",
    avgRating: "Average Rating",
    outOf5: "out of 5 stars",
    basedOnReviews: "based on {count} ratings",
    noReviewsYet: "No reviews yet for this activity.",
    beFirstReview: "Be the first to leave a review after attending!",
    verifiedAttendee: "Verified Attendee",
    writeComment: "Write a Review",
    commentPlaceholder:
      "Share your experience, what you liked or how it could be improved...",
    yourName: "Your Name",
    yourNamePlaceholder: "Enter your name (e.g., Jane Doe)",
    yourRating: "Your Rating",
    submitComment: "Submit Review",
    submitting: "Submitting...",
    commentSuccess: "Thank you! Your review has been submitted successfully.",
    commentError: "Please write a comment and select a star rating.",
    loginToComment: "Log in to write a review",
    onlyAttendeesCanComment:
      "Only verified ticket holders can rate and review this event.",
    loginButton: "Log In",
    buyTicketFirst: "Please purchase a ticket first to leave a review.",
    organizerTitle: "Event Organizer",
    verifiedOrganizer: "Verified Partner",
    contactOrganizer: "Contact Organizer",
    aboutOrganizer: "About the Host",
    organizerEmail: "Organizer Email",
    reportEvent: "Report Event",
    reportTitle: "Report Event Issues",
    reportReason: "Reason for reporting",
    reportDetails: "Additional Details",
    reportDetailsPlaceholder: "Please describe the issue in detail...",
    submitReport: "Submit Report",
    reportSubmitted:
      "Report submitted successfully. Thank you for keeping Pasopkan safe!",
  },
  lo: {
    backToEvents: "ກັບຄືນສູ່ກິດຈະກຳທັງໝົດ",
    aboutEvent: "ກ່ຽວກັບກິດຈະກຳນີ້",
    languagesSupported: "ພາສາ",
    importantInfo: "ຂໍ້ມູນທີ່ຄວນຮູ້",
    selectTickets: "ເລືອກຕົວເລືອກ",
    quantity: "ຈຳນວນ",
    checkout: "ຊື້ປີ້ດຽວນີ້",
    startingFrom: "ເລີ່ມຕົ້ນ",
    selectVisitDate: "ເລືອກວັນທີ",
    visitDateDesc: "ກະລຸນາເລືອກວັນທີທີ່ທ່ານຕ້ອງການ.",
    pleaseSelectDate: "ກະລຸນາເລືອກວັນທີກ່ອນ.",
    selectTimeSlot: "ເລືອກຊ່ວງເວລາ",
    pleaseSelectTime: "ກະລຸນາເລືອກຊ່ວງເວລາກ່ອນ.",
    instant: "ຢືນຢັນທັນທີ",
    cancellation:
      "ຄືນເງິນເຕັມຈຳນວນຫາກຍົກເລີກກ່ອນກິດຈະກຳເລີ່ມຕົ້ນຢ່າງໜ້ອຍ 24 ຊົ່ວໂມງ",
    duration: "ໄລຍະເວລາ",
    promoCode: "ລະຫັດສ່ວນຫຼຸດ",
    apply: "ໃຊ້ງານ",
    discount: "ສ່ວນຫຼຸດ",
    total: "ລວມທັງໝົດ",
    applied: "ໃຊ້ແລ້ວ!",
    invalidCode: "ລະຫັດບໍ່ຖືກຕ້ອງ",
    tooManyAttempts: "ລອງຫຼາຍເກີນໄປ. ກະລຸນາລອງໃໝ່ໃນອີກຈັກໜ່ອຍ.",
    linkCopied: "ຄັດລອກລິ້ງແລ້ວ!",
    share: "ແຊຣ໌",
    reportEvent: "ລາຍງານກິດຈະກຳ",
    reportTitle: "ລາຍງານບັນຫາກ່ຽວກັບກິດຈະກຳ",
    reportReason: "ເຫດຜົນໃນການລາຍງານ",
    reportDetails: "ລາຍລະອຽດເພີ່ມເຕີມ",
    reportDetailsPlaceholder: "ກະລຸນາອະທິບາຍບັນຫາຢ່າງລະອຽດ...",
    submitReport: "ສົ່ງການລາຍງານ",
    reportSubmitted: "ສົ່ງການລາຍງານສຳເລັດແລ້ວ! ທີມງານຈະກວດສອບກິດຈະກຳນີ້.",
    startTime: "ກິດຈະກຳເລີ່ມເວລາ",
    ratingsAndReviews: "ຄະແນນ ແລະ ການຣີວິວ",
    avgRating: "ຄະແນນສະເລ່ຍ",
    outOf5: "ຈາກທັງໝົດ 5 ດາວ",
    basedOnReviews: "ອີງຕາມ {count} ການຣີວິວ",
    noReviewsYet: "ຍັງບໍ່ມີການຣີວິວເທື່ອສຳລັບກິດຈະກຳນີ້.",
    beFirstReview: "ເປັນຄົນທຳອິດທີ່ຈະຣີວິວຫຼັງຈາກເຂົ້າຮ່ວມກິດຈະກຳ!",
    verifiedAttendee: "ຜູ້ເຂົ້າຮ່ວມທີ່ໄດ້ຮັບການຢືນຢັນ",
    writeComment: "ຂຽນການຣີວິວ",
    commentPlaceholder:
      "ແບ່ງປັນປະສົບການຂອງທ່ານ, ສິ່ງທີ່ທ່ານມັກ ຫຼື ສິ່ງທີ່ຄວນປັບປຸງ...",
    yourName: "ຊື່ຂອງທ່ານ",
    yourNamePlaceholder: "ປ້ອນຊື່ຂອງທ່ານ (ຕົວຢ່າງ: ນາງ ຈັນທາ)",
    yourRating: "ຄະແນນຂອງທ່ານ",
    submitComment: "ສົ່ງການຣີວິວ",
    submitting: "ກຳລັງສົ່ງ...",
    commentSuccess: "ຂອບໃຈ! ສົ່ງການຣີວິວຂອງທ່ານສຳເລັດແລ້ວ.",
    commentError: "ກະລຸນາຂຽນຄວາມຄິດເຫັນ ແລະ ເລືອກຄະແນນດາວ.",
    loginToComment: "ເຂົ້າສູ່ລະບົບເພື່ອຂຽນການຣີວິວ",
    onlyAttendeesCanComment:
      "ສະເພາະຜູ້ຖືປີ້ທີ່ໄດ້ຮັບການຢືນຢັນເທົ່ານັ້ນຈຶ່ງສາມາດໃຫ້ຄະແນນ ແລະ ຣີວິວກິດຈະກຳນີ້ໄດ້.",
    loginButton: "ເຂົ້າສູ່ລະບົບ",
    buyTicketFirst: "ກະລຸນາຊື້ປີ້ກ່ອນເພື່ອຂຽນການຣີວິວ.",
    organizerTitle: "ຜູ້ຈັດກິດຈະກຳ",
    verifiedOrganizer: "ພັນທະມິດທີ່ໄດ້ຮັບການຢືນຢັນ",
    contactOrganizer: "ຕິດຕໍ່ຜູ້ຈັດງານ",
    aboutOrganizer: "ກ່ຽວກັບຜູ້ຈັດງານ",
    organizerEmail: "ອີເມວຜູ້ຈັດງານ",
  },
};

const calendarMonths = {
  en: [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ],
  lo: [
    "ມັງກອນ",
    "ກຸມພາ",
    "ມີນາ",
    "ເມສາ",
    "ພຶດສະພາ",
    "ມິຖຸນາ",
    "ກໍລະກົດ",
    "ສິງຫາ",
    "ກັນຍາ",
    "ຕຸລາ",
    "ພະຈິກ",
    "ທັນວາ",
  ],
};

const calendarDays = {
  en: ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"],
  lo: ["ອາ", "ຈ", "ອ", "ພ", "ພຫ", "ສຸ", "ສ"],
};

const formatDateString = (year: number, month: number, day: number) => {
  const mm = String(month + 1).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
};

// Helper to extract clean start time (Dashboard Ticket style)
const formatEventStartTime = (timeStr?: string): string => {
  if (!timeStr) return "";
  let raw = timeStr.trim();
  if (raw.includes("-")) {
    raw = raw.split("-")[0].trim();
  }
  return raw;
};

function InlineCalendar({
  selectedDate,
  onDateChange,
  dateType,
  eventDate,
  availableDates,
  bookingAvailableDays,
  lang,
}: {
  selectedDate: string;
  onDateChange: (date: string) => void;
  dateType: "flexible" | "booking" | "fixed" | "event";
  eventDate?: string;
  availableDates?: { date: string; startTime?: string; endTime?: string }[];
  bookingAvailableDays?: string[];
  lang: "en" | "lo";
}) {
  const today = new Date();
  const todayYear = today.getFullYear();
  const todayMonth = today.getMonth();
  const todayDateStr = formatDateString(todayYear, todayMonth, today.getDate());

  // Determine initial year and month to display
  const firstTargetDate =
    selectedDate ||
    (availableDates && availableDates.length > 0
      ? availableDates[0].date
      : "") ||
    eventDate ||
    todayDateStr;
  const parseTargetYearMonth = (dStr?: string) => {
    if (dStr && dStr.includes("-")) {
      const parts = dStr.split("-");
      if (parts.length === 3) {
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10) - 1;
        if (!isNaN(y) && !isNaN(m)) return { year: y, month: m };
      }
    }
    return { year: todayYear, month: todayMonth };
  };

  const initialYM = parseTargetYearMonth(firstTargetDate);
  const [currentYear, setCurrentYear] = useState(initialYM.year);
  const [currentMonth, setCurrentMonth] = useState(initialYM.month);

  useEffect(() => {
    const targetDate =
      selectedDate ||
      (availableDates && availableDates.length > 0
        ? availableDates[0].date
        : "") ||
      eventDate;
    if (targetDate) {
      const ym = parseTargetYearMonth(targetDate);
      setCurrentYear(ym.year);
      setCurrentMonth(ym.month);
    }
  }, [selectedDate, eventDate, availableDates]);

  // Dynamic max year/month
  let maxYear = todayYear + 1;
  let maxMonth = 11;
  if (eventDate && eventDate.includes("-")) {
    const evY = parseInt(eventDate.split("-")[0], 10);
    if (!isNaN(evY) && evY > maxYear) {
      maxYear = evY + 1;
    }
  }

  const handlePrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear((prev) => prev - 1);
    } else {
      setCurrentMonth((prev) => prev - 1);
    }
  };

  const handleNextMonth = () => {
    if (
      currentYear < maxYear ||
      (currentYear === maxYear && currentMonth < maxMonth)
    ) {
      if (currentMonth === 11) {
        setCurrentMonth(0);
        setCurrentYear((prev) => prev + 1);
      } else {
        setCurrentMonth((prev) => prev + 1);
      }
    }
  };

  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const firstDayIndex = new Date(currentYear, currentMonth, 1).getDay();

  const daysArray: (number | null)[] = [];
  for (let i = 0; i < firstDayIndex; i++) {
    daysArray.push(null);
  }
  for (let i = 1; i <= daysInMonth; i++) {
    daysArray.push(i);
  }

  const dayNamesShort = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const dayNamesFull = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ];

  return (
    <div className="bg-gray-50/50 border border-gray-200/80 rounded-2xl p-4 space-y-3.5 shadow-inner">
      {/* Month Year Header */}
      <div className="flex items-center justify-between px-1">
        <span className="font-bold text-sm text-adv-slate">
          {calendarMonths[lang][currentMonth]} {currentYear}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            onClick={handlePrevMonth}
            disabled={currentYear === todayYear && currentMonth === todayMonth}
            className="w-7 h-7 flex items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={handleNextMonth}
            disabled={
              currentYear > maxYear ||
              (currentYear === maxYear && currentMonth >= maxMonth)
            }
            className="w-7 h-7 flex items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Weekday Labels */}
      <div className="grid grid-cols-7 gap-1 text-center">
        {calendarDays[lang].map((day, idx) => (
          <span
            key={idx}
            className="text-xs font-bold text-gray-400 uppercase tracking-wider"
          >
            {day}
          </span>
        ))}
      </div>

      {/* Days Grid */}
      <div className="grid grid-cols-7 gap-1">
        {daysArray.map((day, idx) => {
          if (day === null) {
            return <div key={`empty-${idx}`} />;
          }

          const dateStr = formatDateString(currentYear, currentMonth, day);
          const dayDate = new Date(currentYear, currentMonth, day);
          const dayOfWeekIdx = dayDate.getDay();
          const dayShort = dayNamesShort[dayOfWeekIdx];
          const dayFull = dayNamesFull[dayOfWeekIdx];

          let isSelectable = false;
          let isSelected = false;
          let isToday = dateStr === todayDateStr;

          if (dateType === "booking") {
            const withinRange = dateStr >= todayDateStr;
            const matchesDay =
              !bookingAvailableDays ||
              bookingAvailableDays.length === 0 ||
              bookingAvailableDays.includes(dayShort) ||
              bookingAvailableDays.includes(dayFull);
            isSelectable = withinRange && matchesDay;
            isSelected = dateStr === selectedDate;
          } else {
            // Event Date
            if (availableDates && availableDates.length > 0) {
              isSelectable = availableDates.some((d) => d.date === dateStr);
            } else if (eventDate) {
              isSelectable = dateStr === eventDate;
            } else {
              isSelectable = dateStr >= todayDateStr;
            }
            isSelected = dateStr === selectedDate;
          }

          return (
            <button
              key={`day-${day}`}
              onClick={() => isSelectable && onDateChange(dateStr)}
              disabled={!isSelectable}
              className={`aspect-square flex flex-col items-center justify-center text-xs font-bold rounded-xl transition-all relative ${
                isSelected
                  ? "bg-adv-orange text-white shadow-md shadow-orange-100 scale-105 z-10"
                  : isSelectable
                    ? isToday
                      ? "border border-adv-orange/40 text-adv-orange hover:bg-orange-50"
                      : "text-adv-slate hover:bg-gray-200/70 hover:text-adv-orange"
                    : "text-gray-300 cursor-not-allowed"
              }`}
            >
              <span>{day}</span>
            </button>
          );
        })}
      </div>

      {/* Legend / Helper Info */}
      <div className="flex items-center justify-between text-xs font-semibold text-gray-400 border-t border-gray-200/50 pt-2.5">
        <div className="flex items-center gap-1.5">
          <div className="w-2.5 h-2.5 rounded-full bg-adv-orange" />
          <span>{lang === "en" ? "Selected" : "ເລືອກແລ້ວ"}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-2.5 h-2.5 rounded-full border border-adv-orange/40 bg-orange-50/10" />
          <span>{lang === "en" ? "Today" : "ມື້ນີ້"}</span>
        </div>
      </div>
    </div>
  );
}

const getGalleryImages = (evt: LaoEvent) => {
  const raw = [evt.image, ...(evt.exampleImages || [])].filter(Boolean);
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const url of raw) {
    const canonical = evt.mediaReferences?.[url] || url;
    if (!seen.has(canonical) && !seen.has(url)) {
      seen.add(canonical);
      seen.add(url);
      unique.push(url);
    }
  }
  return unique;
};

/** schema.org Event for Google's event results. Only fields shown on the page. */
function eventJsonLd(
  event: LaoEvent,
  description: string,
  images: string[],
  place: { province: string; district: string },
) {
  const pageUrl = `${SITE_ORIGIN}/event/${encodeURIComponent(String(event.slug || event.id))}`;
  const at = (date?: string, time?: string) =>
    date ? (time && /^\d{1,2}:\d{2}/.test(time) ? `${date}T${time.slice(0, 5)}:00+07:00` : date) : undefined;
  const online = event.eventType === "online";
  const statusMap: Record<string, string> = {
    cancelled: "https://schema.org/EventCancelled",
  };
  const tiers = event.ticketTiers ?? [];
  const absoluteImages = [event.image, ...images]
    .filter((src): src is string => typeof src === "string" && /^https?:\/\//.test(src))
    .filter((src, i, all) => all.indexOf(src) === i)
    .slice(0, 5);
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title,
    ...(description ? { description: description.slice(0, 500) } : {}),
    ...(at(event.date, event.time) ? { startDate: at(event.date, event.time) } : {}),
    ...(at(event.endDate || event.date, event.endTime)
      ? { endDate: at(event.endDate || event.date, event.endTime) }
      : {}),
    eventStatus: statusMap[String(event.status)] ?? "https://schema.org/EventScheduled",
    eventAttendanceMode: online
      ? "https://schema.org/OnlineEventAttendanceMode"
      : "https://schema.org/OfflineEventAttendanceMode",
    location: online
      ? { "@type": "VirtualLocation", url: pageUrl }
      : {
          "@type": "Place",
          name: event.venue || event.location || place.province || "Laos",
          address: {
            "@type": "PostalAddress",
            ...(event.addressText ? { streetAddress: event.addressText } : {}),
            ...(place.district ? { addressLocality: place.district } : {}),
            ...(place.province ? { addressRegion: place.province } : {}),
            addressCountry: "LA",
          },
          ...(event.latitude && event.longitude
            ? {
                geo: {
                  "@type": "GeoCoordinates",
                  latitude: Number(event.latitude),
                  longitude: Number(event.longitude),
                },
              }
            : {}),
        },
    ...(absoluteImages.length ? { image: absoluteImages } : {}),
    ...(event.organizer
      ? { organizer: { "@type": "Organization", name: event.organizer } }
      : {}),
    ...(tiers.length
      ? {
          offers: tiers.map((tier) => ({
            "@type": "Offer",
            name: tier.name,
            price: tier.price ?? 0,
            priceCurrency: "LAK",
            availability:
              event.status === "sold_out" || tier.available === 0
                ? "https://schema.org/SoldOut"
                : "https://schema.org/InStock",
            url: pageUrl,
          })),
        }
      : {}),
    url: pageUrl,
  };
}

const formatHtmlLinks = (html: string): string => {
  if (!html) return html;

  // 1. Process existing <a> tags: ensure proper href prefix, target="_blank", rel, and styles
  let formatted = html.replace(
    /<a\b([^>]*)>(.*?)<\/a>/gi,
    (match, attrs, content) => {
      const hrefMatch = attrs.match(/href=["']([^"']+)["']/i);
      let href = hrefMatch ? hrefMatch[1] : "";
      if (
        href &&
        !/^https?:\/\//i.test(href) &&
        !href.startsWith("mailto:") &&
        !href.startsWith("tel:")
      ) {
        href = `https://${href}`;
      }
      return `<a href="${href}" target="_blank" rel="noopener noreferrer" class="text-adv-orange underline hover:text-orange-600 font-semibold transition-colors cursor-pointer">${content}</a>`;
    },
  );

  // 2. Automatically linkify standalone URLs (like https://... or www....) that aren't inside an HTML tag attribute or existing <a>
  const rawUrlRegex = /(^|[\s>(])((?:https?:\/\/|www\.)[^\s<"']+)/gi;
  formatted = formatted.replace(rawUrlRegex, (match, prefix, url) => {
    if (prefix.includes("href=") || prefix.includes("src=")) return match;
    let fullUrl = url;
    if (url.toLowerCase().startsWith("www.")) {
      fullUrl = `https://${url}`;
    }
    return `${prefix}<a href="${fullUrl}" target="_blank" rel="noopener noreferrer" class="text-adv-orange underline hover:text-orange-600 font-semibold transition-colors cursor-pointer">${url}</a>`;
  });

  return formatted;
};

const handleDescriptionClick = (e: React.MouseEvent<HTMLDivElement>) => {
  const target = e.target as HTMLElement;
  const anchor = target.closest("a");
  if (anchor) {
    let href = anchor.getAttribute("href");
    if (href) {
      if (
        !/^https?:\/\//i.test(href) &&
        !href.startsWith("mailto:") &&
        !href.startsWith("tel:")
      ) {
        href = `https://${href}`;
      }
      e.preventDefault();
      e.stopPropagation();
      window.open(href, "_blank", "noopener,noreferrer");
    }
  }
};

const renderFormattedDescription = (desc: string) => {
  if (!desc) return null;

  // If there are standard <p> tags, split and render them with separators
  if (desc.includes("<p>")) {
    const paragraphs = desc
      .split(/<\/p>/gi)
      .map((p) => p.replace(/<p>/gi, "").trim())
      .filter((p) => p.length > 0);

    return (
      <div className="space-y-5" onClick={handleDescriptionClick}>
        {paragraphs.map((para, index) => (
          <div key={index} className="space-y-5">
            {index > 0 && <div className="border-t border-gray-200/70 my-5" />}
            <div
              className="text-gray-800 leading-relaxed text-sm sm:text-[15px] rich-text-content"
              dangerouslySetInnerHTML={{ __html: sanitizeHtml(formatHtmlLinks(para)) }}
            />
          </div>
        ))}
      </div>
    );
  }

  // Otherwise, split by double line breaks or double newlines
  const paragraphs = desc
    .split(/(?:<br\s*\/?>\s*){2,}|(?:\n\s*){2,}/gi)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  return (
    <div className="space-y-5" onClick={handleDescriptionClick}>
      {paragraphs.map((para, index) => {
        const formattedPara = para.replace(/<br\s*\/?>/gi, "<br />");
        return (
          <div key={index} className="space-y-5">
            {index > 0 && <div className="border-t border-gray-200/70 my-5" />}
            <div
              className="text-gray-800 leading-relaxed text-sm sm:text-[15px] rich-text-content"
              dangerouslySetInnerHTML={{
                __html: sanitizeHtml(formatHtmlLinks(formattedPara)),
              }}
            />
          </div>
        );
      })}
    </div>
  );
};

const openInGoogleMaps = (lat?: number, lng?: number, address?: string) => {
  const dest =
    lat && lng
      ? `${lat},${lng}`
      : encodeURIComponent(address || "Vientiane, Laos");
  window.open(
    `https://www.google.com/maps/search/?api=1&query=${dest}`,
    "_blank",
    "noopener,noreferrer",
  );
};

interface EventDetailsProps {
  previewEventData?: any;
  onClosePreview?: () => void;
}

export default function EventDetails({
  previewEventData,
  onClosePreview,
}: EventDetailsProps = {}) {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const handleBack = () => {
    if (onClosePreview) {
      onClosePreview();
      return;
    }
    if (location.state?.from) {
      navigate(location.state.from);
    } else if (window.history.state && window.history.state.idx > 0) {
      navigate(-1);
    } else if (event?.category) {
      navigate(`/category/${encodeURIComponent(event.category.toLowerCase())}`);
    } else {
      navigate("/");
    }
  };
  const [searchParams] = useSearchParams();
  const { lang } = useLanguage();
  const { isAuthenticated, user } = useAuth();
  const t = translations[lang];
  const currency = lang === "lo" ? "ກີບ" : "Kip";

  const [event, setEvent] = useState<LaoEvent | null>(null);
  // The mobile and desktop title blocks are both in the DOM (one hidden by CSS);
  // only the visible one is the page's <h1>.
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const MobileTitleTag = isDesktop ? "p" : "h1";
  const DesktopTitleTag = isDesktop ? "h1" : "p";
  const [selectedTier, setSelectedTier] = useState<TicketTier | null>(null);
  const [tierQuantities, setTierQuantities] = useState<Record<string, number>>(
    {},
  );
  const [quantity, setQuantity] = useState(0);
  const [selectedVisitDate, setSelectedVisitDate] = useState("");
  const [selectedTimeSlot, setSelectedTimeSlot] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<string | null>(null);
  const [promoError, setPromoError] = useState("");
  const [missing, setMissing] = useState(false);
  const [fullscreenImageIndex, setFullscreenImageIndex] = useState<
    number | null
  >(null);
  const [activeImageIndex, setActiveImageIndex] = useState(0);

  // Mobile Touch Swipe States for Gallery Image Preview
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [touchEndX, setTouchEndX] = useState<number | null>(null);

  const handleMobileTouchStart = (e: React.TouchEvent) => {
    setTouchEndX(null);
    setTouchStartX(e.targetTouches[0].clientX);
  };

  const handleMobileTouchMove = (e: React.TouchEvent) => {
    setTouchEndX(e.targetTouches[0].clientX);
  };

  const handleMobileTouchEnd = () => {
    if (touchStartX === null || touchEndX === null) return;
    const distance = touchStartX - touchEndX;
    const minSwipeDistance = 35;
    if (distance > minSwipeDistance && galleryImages.length > 1) {
      // Swiped left -> Next Image
      setActiveImageIndex((prev) =>
        prev === galleryImages.length - 1 ? 0 : prev + 1,
      );
    } else if (distance < -minSwipeDistance && galleryImages.length > 1) {
      // Swiped right -> Previous Image
      setActiveImageIndex((prev) =>
        prev === 0 ? galleryImages.length - 1 : prev - 1,
      );
    }
    setTouchStartX(null);
    setTouchEndX(null);
  };
  const [shareSuccess, setShareSuccess] = useState(false);
  const [showOrganizerDetails, setShowOrganizerDetails] = useState<boolean>(
    () => Boolean(previewEventData),
  );

  useEffect(() => {
    if (previewEventData) {
      setShowOrganizerDetails(true);
    }
  }, [previewEventData]);

  const todayStr = useMemo(() => new Date().toISOString().split("T")[0], []);
  const isPast = useMemo(() => {
    if (!event) return false;
    const checkDate = event.endDate || event.date;
    return checkDate ? checkDate < todayStr : false;
  }, [event, todayStr]);

  const galleryImages = event ? getGalleryImages(event) : [];
  const [heroColors, setHeroColors] = useState<ExtractedColors>(
    DEFAULT_FALLBACK_COLORS,
  );
  const activeGallerySrc =
    galleryImages[activeImageIndex] || event?.image || "";

  useEffect(() => {
    if (!activeGallerySrc) return;
    extractDominantColor(activeGallerySrc, (extracted) => {
      setHeroColors(extracted);
    });
  }, [activeGallerySrc]);

  useEffect(() => {
    setActiveImageIndex(0);
  }, [id]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (fullscreenImageIndex !== null) {
        if (e.key === "ArrowLeft") {
          setFullscreenImageIndex((prev) =>
            prev === 0 || prev === null ? galleryImages.length - 1 : prev - 1,
          );
        } else if (e.key === "ArrowRight") {
          setFullscreenImageIndex((prev) =>
            prev === galleryImages.length - 1 || prev === null ? 0 : prev + 1,
          );
        } else if (e.key === "Escape") {
          setFullscreenImageIndex(null);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [fullscreenImageIndex, galleryImages.length]);

  const ticketSidebarRef = useRef<HTMLDivElement>(null);
  const [isSidebarVisible, setIsSidebarVisible] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsSidebarVisible(entry.isIntersecting);
      },
      { threshold: 0.1 },
    );

    const currentRef = ticketSidebarRef.current;
    if (currentRef) {
      observer.observe(currentRef);
    }

    return () => {
      if (currentRef) {
        observer.unobserve(currentRef);
      }
    };
  }, [event]);

  // Coupon codes are not sent with the public event. A signed-in buyer checks one
  // code at a time; the order total is validated again on the server.
  const handleApplyPromo = async () => {
    setPromoError("");
    const code = promoCode.trim();
    if (!code || !event) return;
    if (!isAuthenticated) {
      setPromoError(
        lang === "lo"
          ? "ກະລຸນາເຂົ້າສູ່ລະບົບເພື່ອໃຊ້ລະຫັດສ່ວນຫຼຸດ"
          : "Sign in to use a promo code",
      );
      return;
    }
    const res = await api.get<{ coupon: Record<string, unknown> }>(
      `/events/${encodeURIComponent(String(event.id))}/coupons/${encodeURIComponent(code)}`,
    );
    const coupon = res.data?.coupon
      ? (fromBackendCoupon(res.data.coupon) as Coupon)
      : undefined;
    if (!coupon) {
      setPromoError(res.status === 429 ? t.tooManyAttempts : t.invalidCode);
      setAppliedPromo(null);
      return;
    }
    setEvent((current) =>
      current
        ? {
            ...current,
            coupons: [
              ...(current.coupons ?? []).filter(
                (c) => c.code.toUpperCase() !== coupon.code.toUpperCase(),
              ),
              coupon,
            ],
          }
        : current,
    );
    setAppliedPromo(coupon.code.toUpperCase());
    setPromoCode("");
  };

  useEffect(() => {
    let cancelled = false;

    const applyEvent = (foundEvent: LaoEvent | undefined) => {
      if (cancelled || !foundEvent) return;
      setEvent(foundEvent);
      const availableTier = foundEvent.ticketTiers?.find(
        (tier) => tier.available > 0,
      );
      if (availableTier) setSelectedTier(availableTier);

      if (foundEvent.ticketTiers && foundEvent.ticketTiers.length > 0) {
        const initialQuantities: Record<string, number> = {};
        foundEvent.ticketTiers.forEach((t) => {
          initialQuantities[t.id] = 0;
        });
        setTierQuantities(initialQuantities);
      }
      setQuantity(0);

      // Auto-initialize the date selection (auto-select the first day of the event)
      let firstEventDate = "";
      if (foundEvent.availableDates && foundEvent.availableDates.length > 0) {
        firstEventDate = foundEvent.availableDates[0].date;
      } else if (foundEvent.date) {
        firstEventDate = foundEvent.date;
      } else if (
        foundEvent.dateType === "flexible" ||
        foundEvent.dateType === "booking"
      ) {
        const today = new Date();
        firstEventDate = formatDateString(
          today.getFullYear(),
          today.getMonth(),
          today.getDate(),
        );
      }
      setSelectedVisitDate(firstEventDate);

      // Auto-initialize time slot selection
      if (
        foundEvent.dateType === "booking" &&
        foundEvent.bookingTimeSlots &&
        foundEvent.bookingTimeSlots.length > 0
      ) {
        setSelectedTimeSlot(foundEvent.bookingTimeSlots[0]);
      } else if (
        foundEvent.hasTimeSelection &&
        foundEvent.timeSlots &&
        foundEvent.timeSlots.length > 0
      ) {
        setSelectedTimeSlot(foundEvent.timeSlots[0]);
      } else {
        setSelectedTimeSlot(foundEvent.time || "");
      }
    };

    if (previewEventData) {
      applyEvent(previewEventData);
    } else if (id) {
      const stateEvent = location.state?.event as LaoEvent | undefined;
      if (stateEvent && String(stateEvent.id) === String(id)) {
        applyEvent(stateEvent);
      }
      api.getEvent(id).then(async (res) => {
        if (res.data?.event) {
          applyEvent(fromBackendEvent(res.data.event));
          return;
        }
        const catalog = await listAllPublicEvents();
        if (cancelled || !catalog.ok) return;
        const found = catalog.events.find(
          (item) =>
            String(item.id) === String(id) ||
            String(item.slug) === String(id) ||
            String(item.legacyId) === String(id),
        );
        if (found) {
          applyEvent(fromBackendEvent(found));
        } else if (res.status === 404 && !stateEvent) {
          setMissing(true);
        }
      });
    }

    return () => {
      cancelled = true;
    };
  }, [id, previewEventData]);

  const selectedSlotCapacity = useMemo(() => {
    if (!event) return null;
    if (event.dateType === "booking") {
      if (
        selectedTimeSlot &&
        event.bookingSlotCapacities &&
        event.bookingSlotCapacities[selectedTimeSlot] !== undefined
      ) {
        return event.bookingSlotCapacities[selectedTimeSlot];
      }
      if (event.bookingCapacity) {
        const parsed = parseInt(String(event.bookingCapacity), 10);
        if (!isNaN(parsed) && parsed > 0) return parsed;
      }
      return 10;
    }
    return null;
  }, [event, selectedTimeSlot]);

  const parsedMaxTickets = event?.maxTickets
    ? parseInt(String(event.maxTickets), 10)
    : 4;
  const baseMaxTickets =
    isNaN(parsedMaxTickets) || parsedMaxTickets <= 0 ? 4 : parsedMaxTickets;
  const effectiveMaxTickets =
    selectedSlotCapacity !== null
      ? Math.min(baseMaxTickets, selectedSlotCapacity)
      : baseMaxTickets;
  const tierAvailable =
    selectedTier?.available !== undefined ? selectedTier.available : Infinity;
  const maxAllowedTickets = Math.min(effectiveMaxTickets, tierAvailable);

  const selectedTiersList = useMemo(() => {
    if (!event) return [];
    if (event.ticketTiers && event.ticketTiers.length > 0) {
      return event.ticketTiers
        .map((t) => ({ tier: t, quantity: tierQuantities[t.id] || 0 }))
        .filter((item) => item.quantity > 0);
    }
    const defaultTier: TicketTier = selectedTier || {
      id: "ga",
      name: "General Admission",
      price: event.price || 0,
      available: event.availableTickets || 100,
    };
    return quantity > 0 ? [{ tier: defaultTier, quantity }] : [];
  }, [event, tierQuantities, selectedTier, quantity]);

  const totalQuantity = useMemo(() => {
    if (event?.ticketTiers && event.ticketTiers.length > 0) {
      return (Object.values(tierQuantities) as number[]).reduce(
        (acc, q) => acc + (q || 0),
        0,
      );
    }
    return quantity;
  }, [event, tierQuantities, quantity]);

  const totalAvailableTickets = useMemo(() => {
    if (!event) return 0;
    if (event.ticketTiers && event.ticketTiers.length > 0) {
      return event.ticketTiers.reduce(
        (sum, t) =>
          sum + (t.available !== undefined ? Math.max(0, t.available) : 0),
        0,
      );
    }
    return event.availableTickets || 100;
  }, [event]);

  const subtotalPrice = useMemo(() => {
    if (!event) return 0;
    if (event.ticketTiers && event.ticketTiers.length > 0) {
      return event.ticketTiers.reduce((acc: number, t) => {
        const q = tierQuantities[t.id] || 0;
        return acc + (t.price || 0) * q;
      }, 0);
    }
    return (selectedTier?.price || event.price || 0) * quantity;
  }, [event, tierQuantities, selectedTier, quantity]);

  const discountValue = useMemo(() => {
    if (!appliedPromo || !event?.coupons) return 0;
    const coupon = event.coupons.find(
      (c) => c.code.trim().toUpperCase() === appliedPromo,
    );
    if (!coupon) return 0;
    if (coupon.type === "percentage") {
      return (subtotalPrice * Number(coupon.discount)) / 100;
    }
    return Number(coupon.discount);
  }, [appliedPromo, event, subtotalPrice]);

  const totalPrice = Math.max(0, subtotalPrice - discountValue);

  const handleUpdateTierQuantity = (
    tierId: string,
    delta: number,
    available: number = Infinity,
  ) => {
    setTierQuantities((prev) => {
      const currentQ = prev[tierId] || 0;
      const newQ = currentQ + delta;
      if (newQ < 0) return prev;

      if (delta > 0) {
        const currentTotal = (Object.values(prev) as number[]).reduce(
          (a, b) => a + (b || 0),
          0,
        );
        if (currentTotal + delta > effectiveMaxTickets) {
          alert(
            lang === "en"
              ? `You can only purchase up to ${effectiveMaxTickets} total ticket(s) per transaction.`
              : `ທ່ານສາມາດຊື້ປີ້ໄດ້ສູງສຸດ ${effectiveMaxTickets} ໃບ ໃນທັງໝົດ ຕໍ່ຄັ້ງ.`,
          );
          return prev;
        }
        if (newQ > available) {
          alert(
            lang === "en"
              ? `Only ${available} ticket(s) remaining for this tier.`
              : `ມີປີ້ເຫຼືອພຽງ ${available} ໃບ ສຳລັບລະດັບນີ້.`,
          );
          return prev;
        }
      }
      return { ...prev, [tierId]: newQ };
    });
  };

  useEffect(() => {
    if (event && quantity > maxAllowedTickets) {
      setQuantity(Math.max(0, maxAllowedTickets));
    }
  }, [selectedTier, event, maxAllowedTickets, quantity]);

  if (!event) {
    if (missing) return <NotFound />;
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <DotsLoader />
      </div>
    );
  }

  const provinceOption = laosProvinces.find(
    (province) => province.id === event.province,
  );
  const districtOption = getDistrictsForProvince(event.province || "").find(
    (district) => district.id === event.district,
  );
  const provinceDisplayName = provinceOption
    ? lang === "lo"
      ? provinceOption.nameLo
      : provinceOption.name
    : event.province?.trim() || "";
  const districtDisplayName = districtOption
    ? lang === "lo"
      ? districtOption.nameLo
      : districtOption.name
    : event.district?.trim() || "";

  const locationParts = [
    provinceDisplayName,
    districtDisplayName
      ? `${lang === "lo" ? "ເມືອງ" : "District"} ${districtDisplayName}`
      : "",
  ].filter(Boolean);

  const handleCheckout = () => {
    if (
      (event.dateType === "flexible" || event.dateType === "booking") &&
      !selectedVisitDate
    ) {
      alert(t.pleaseSelectDate);
      return;
    }
    if (
      ((event.dateType === "booking" &&
        event.bookingTimeSlots &&
        event.bookingTimeSlots.length > 0) ||
        event.hasTimeSelection) &&
      !selectedTimeSlot
    ) {
      alert(t.pleaseSelectTime);
      return;
    }
    if (totalQuantity <= 0) {
      alert(
        lang === "en"
          ? "Please select at least 1 ticket to purchase."
          : "ກະລຸນາເລືອກປີ້ຢ່າງໜ້ອຍ 1 ໃບກ່ອນ.",
      );
      return;
    }

    if (totalQuantity > effectiveMaxTickets) {
      alert(
        lang === "en"
          ? `You can only purchase up to ${effectiveMaxTickets} ticket(s) in total per transaction.`
          : `ທ່ານສາມາດຊື້ປີ້ໄດ້ສູງສຸດ ${effectiveMaxTickets} ໃບ ໃນທັງໝົດ ຕໍ່ຄັ້ງ.`,
      );
      return;
    }

    const primaryTier =
      selectedTiersList[0]?.tier ||
      selectedTier ||
      (event.ticketTiers ? event.ticketTiers[0] : null);

    const checkoutState = {
      event,
      tier: primaryTier,
      quantity: totalQuantity,
      selectedTiers: selectedTiersList,
      selectedDate: selectedVisitDate,
      selectedTime: selectedTimeSlot || event.time,
      initialDiscountCode: appliedPromo,
    };

    if (!isAuthenticated) {
      try {
        sessionStorage.setItem(LOGIN_RETURN_KEY, `/event/${event.id}`);
      } catch {}
      navigate("/login", {
        state: {
          returnTo: "/checkout",
          returnState: checkoutState,
        },
      });
      return;
    }

    navigate("/checkout", {
      state: checkoutState,
    });
  };

  const handleShare = async () => {
    if (!event) return;

    const shareUrl = window.location.href;

    // 1. Try Native Share API first (best for mobile and modern desktop browsers)
    try {
      if (navigator.share) {
        await navigator.share({
          title: event.title,
          text: `Check out ${event.title} on Pasopkan`,
          url: shareUrl,
        });
        return; // Success!
      }
    } catch (err: any) {
      // If user cancelled, don't show an error or try clipboard
      if (err.name === "AbortError") return;
      console.warn("Native share failed", err);
    }

    // 2. Fallback to Clipboard API
    let copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        copied = true;
      }
    } catch (err) {
      console.warn("Failed to use navigator.clipboard, trying fallback:", err);
    }

    // 3. Ultimate fallback to execCommand
    if (!copied) {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = shareUrl;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        const successful = document.execCommand("copy");
        document.body.removeChild(textarea);
        if (successful) {
          copied = true;
        }
      } catch (err) {
        console.error("Fallback copy failed:", err);
      }
    }

    if (copied) {
      setShareSuccess(true);
      setTimeout(() => setShareSuccess(false), 3000);
    } else {
      console.warn("Could not copy link automatically.");
    }
  };

  const rawDescription = event.description
    ? event.description.replace(/<[^>]*>?/gm, "").trim()
    : "";

  // When the event happens. Flexible events show the span of their bookable dates.
  const bookableDates = (event.availableDates || [])
    .map(({ date }) => date)
    .filter(Boolean)
    .sort();
  const eventDateText =
    event.dateType === "flexible" && bookableDates.length > 0
      ? formatEventDateRange(bookableDates[0], bookableDates[bookableDates.length - 1], lang)
      : formatEventDateRange(event.date, event.endDate, lang);
  const eventTimeText =
    event.time && event.dateType !== "booking" ? formatEventStartTime(event.time) : "";

  // Prices read "Free" instead of "0 Kip", as they do on the event cards.
  const tierPrices = (event.ticketTiers ?? [])
    .map((tier) => Number(tier.price))
    .filter((price) => Number.isFinite(price));
  const lowestPrice = tierPrices.length > 0 ? Math.min(...tierPrices) : Number(event.price || 0);
  const formatPrice = (price: number) =>
    price === 0 ? (lang === "en" ? "Free" : "ຟຣີ") : `${price.toLocaleString()} ${currency}`;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="min-h-screen bg-[#F9FAFB] pb-6 lg:pb-8"
    >
      <SEO
        title={event.title}
        description={
          rawDescription ? rawDescription.substring(0, 160) : undefined
        }
        image={
          event.image ||
          (galleryImages.length > 0 ? galleryImages[0] : undefined)
        }
        type="event"
        url={`/event/${encodeURIComponent(String(event.slug || event.id))}`}
        jsonLd={eventJsonLd(event, rawDescription, galleryImages, {
          province: provinceDisplayName,
          district: districtDisplayName,
        })}
        keywords={[
          event.category,
          event.location,
          "Pasopkan",
          "Tickets",
          event.title,
        ]}
      />
      <AnimatePresence>
        {fullscreenImageIndex !== null && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setFullscreenImageIndex(null)}
            className="fixed inset-0 z-[999] bg-black/95 backdrop-blur-sm flex items-center justify-center p-4 sm:p-8 cursor-zoom-out overflow-y-auto"
          >
            {/* Close button */}
            <motion.button
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="absolute top-6 right-6 w-12 h-12 bg-white/10 hover:bg-white/20 rounded-full flex items-center justify-center text-white transition-colors z-20"
              onClick={(e) => {
                e.stopPropagation();
                setFullscreenImageIndex(null);
              }}
            >
              <X className="w-6 h-6" />
            </motion.button>

            {/* Prev button */}
            {galleryImages.length > 1 && (
              <button
                className="absolute left-4 sm:left-8 w-12 h-12 bg-white/10 hover:bg-white/20 active:scale-95 rounded-full flex items-center justify-center text-white transition-all z-20"
                onClick={(e) => {
                  e.stopPropagation();
                  setFullscreenImageIndex((prev) =>
                    prev === 0 || prev === null
                      ? galleryImages.length - 1
                      : prev - 1,
                  );
                }}
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}

            {/* Next button */}
            {galleryImages.length > 1 && (
              <button
                className="absolute right-4 sm:right-8 w-12 h-12 bg-white/10 hover:bg-white/20 active:scale-95 rounded-full flex items-center justify-center text-white transition-all z-20"
                onClick={(e) => {
                  e.stopPropagation();
                  setFullscreenImageIndex((prev) =>
                    prev === galleryImages.length - 1 || prev === null
                      ? 0
                      : prev + 1,
                  );
                }}
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            )}

            {/* Main image container */}
            <div
              className="relative max-w-full max-h-full flex flex-col items-center gap-4 touch-pan-y select-none"
              onClick={(e) => e.stopPropagation()}
              onTouchStart={handleMobileTouchStart}
              onTouchMove={handleMobileTouchMove}
              onTouchEnd={() => {
                if (touchStartX === null || touchEndX === null) return;
                const distance = touchStartX - touchEndX;
                const minSwipeDistance = 35;
                if (distance > minSwipeDistance && galleryImages.length > 1) {
                  setFullscreenImageIndex((prev) =>
                    prev === galleryImages.length - 1 || prev === null
                      ? 0
                      : prev + 1,
                  );
                } else if (
                  distance < -minSwipeDistance &&
                  galleryImages.length > 1
                ) {
                  setFullscreenImageIndex((prev) =>
                    prev === 0 || prev === null
                      ? galleryImages.length - 1
                      : prev - 1,
                  );
                }
                setTouchStartX(null);
                setTouchEndX(null);
              }}
            >
              <motion.img
                key={fullscreenImageIndex}
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                transition={{ duration: 0.25 }}
                src={galleryImages[fullscreenImageIndex]}
                alt="Full view"
                className="max-w-full max-h-[85vh] object-contain rounded-2xl shadow-2xl border border-white/5"
              />
              {/* Pagination badge */}
              <div className="bg-black/40 backdrop-blur-md px-4 py-1.5 rounded-full text-xs font-bold text-white/95 border border-white/10">
                {fullscreenImageIndex + 1} / {galleryImages.length}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Share Toast */}
      <AnimatePresence>
        {shareSuccess && (
          <div className="fixed bottom-24 sm:bottom-12 right-1/2 translate-x-1/2 z-[300] flex flex-col gap-3 w-full max-w-sm px-6 pointer-events-none">
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
              className="p-4 sm:p-5 rounded-2xl sm:rounded-[1.5rem] shadow-2xl flex items-center gap-3.5 border relative overflow-hidden pointer-events-auto bg-white border-gray-200 text-black"
            >
              <span className="font-bold text-xs sm:text-sm flex-1 leading-snug">
                {t.linkCopied}
              </span>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-2 sm:pt-4 pb-4 sm:pb-6">
        {/* Header/Breadcrumb row */}
        <div className="hidden lg:flex items-center justify-between mb-2 sm:mb-3">
          <button
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 text-adv-orange font-bold text-xs hover:underline uppercase tracking-wider cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {t.backToEvents}
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={handleShare}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-gray-200/80 rounded-xl text-adv-slate text-xs font-bold shadow-sm hover:shadow-md transition-all active:scale-95 shrink-0 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 text-adv-orange" />
              <span>{t.share}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Main Content */}
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-white rounded-3xl overflow-hidden shadow-md border border-gray-100 relative group/hero">
              {/* Mobile Cover Image & Centered Title */}
              {event.image && (
                <div className="block lg:hidden w-full relative">
                  <div
                    className="relative w-full aspect-square sm:aspect-[4/3] overflow-hidden rounded-t-3xl touch-pan-y select-none cursor-grab active:cursor-grabbing bg-gray-50"
                    style={{
                      background: heroColors.background,
                      transition: "background 0.4s ease",
                    }}
                    onTouchStart={handleMobileTouchStart}
                    onTouchMove={handleMobileTouchMove}
                    onTouchEnd={handleMobileTouchEnd}
                    onClick={() => setFullscreenImageIndex(activeImageIndex)}
                  >
                    <img
                      src={galleryImages[activeImageIndex]}
                      alt=""
                      aria-hidden="true"
                      className="absolute inset-0 w-full h-full object-cover blur-2xl scale-135 opacity-90 saturate-150 contrast-110 pointer-events-none"
                    />
                    <div className="absolute inset-0 flex items-center justify-center">
                      <AnimatePresence mode="wait">
                        <motion.img
                          key={activeImageIndex}
                          src={galleryImages[activeImageIndex]}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.3, ease: "linear" }}
                          className="relative z-10 w-full h-full object-contain"
                          alt={event.title}
                        />
                      </AnimatePresence>
                    </div>

                    {/* Round White Back Button */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleBack();
                      }}
                      className="absolute top-4 left-4 w-11 h-11 rounded-full bg-white shadow-lg flex items-center justify-center text-adv-slate hover:bg-gray-50 active:scale-95 transition-all z-20 cursor-pointer pointer-events-auto"
                    >
                      <ArrowLeft className="w-5 h-5 text-gray-800" />
                    </button>

                    {/* Round White Action Buttons: Share */}
                    <div className="absolute top-4 right-4 flex items-center gap-2.5 z-20 pointer-events-auto">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleShare();
                        }}
                        className="w-11 h-11 rounded-full bg-white shadow-lg flex items-center justify-center text-adv-slate hover:bg-gray-50 active:scale-95 transition-all cursor-pointer"
                        title={t.share}
                      >
                        <Share2 className="w-5 h-5 text-gray-800" />
                      </button>
                    </div>

                    {/* Mobile Left / Right Chevron Controls */}
                    {galleryImages.length > 1 && (
                      <>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveImageIndex((prev) =>
                              prev === 0 ? galleryImages.length - 1 : prev - 1,
                            );
                          }}
                          className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/35 hover:bg-black/50 backdrop-blur-xs flex items-center justify-center text-white z-20 active:scale-90 transition-all cursor-pointer shadow-md pointer-events-auto"
                          aria-label="Previous image"
                        >
                          <ChevronLeft className="w-5 h-5" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveImageIndex((prev) =>
                              prev === galleryImages.length - 1 ? 0 : prev + 1,
                            );
                          }}
                          className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/35 hover:bg-black/50 backdrop-blur-xs flex items-center justify-center text-white z-20 active:scale-90 transition-all cursor-pointer shadow-md pointer-events-auto"
                          aria-label="Next image"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                      </>
                    )}

                    {/* Bottom Center Dots Carousel Indicators */}
                    {galleryImages.length > 1 && (
                      <div className="absolute bottom-5 left-1/2 -translate-x-1/2 flex items-center gap-1.5 z-20 bg-black/30 px-3 py-1.5 rounded-full backdrop-blur-xs pointer-events-auto">
                        {galleryImages.map((_, idx) => (
                          <button
                            key={idx}
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveImageIndex(idx);
                            }}
                            className={`h-2 rounded-full transition-all duration-300 shadow-sm ${idx === activeImageIndex ? "bg-adv-orange w-6" : "bg-white/60 hover:bg-white/90 w-2"}`}
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Title & Metadata Centered Section */}
                  <div className="text-center space-y-4 px-4 py-6 border-b border-gray-100 bg-gray-50/20">
                    <div className="space-y-1.5">
                      <span className="inline-block bg-adv-orange/10 text-adv-orange px-3 py-0.5 rounded-full text-xs font-black uppercase tracking-widest border border-adv-orange/20">
                        {event.category || "Event"}
                      </span>
                      <MobileTitleTag className="text-xl sm:text-2xl font-black tracking-tight text-adv-slate leading-tight font-sans px-2">
                        {event.title}
                      </MobileTitleTag>
                    </div>

                    <div className="flex flex-col items-center gap-1.5 pt-0.5">
                      <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs font-medium text-gray-400">
                        <div className="flex items-center gap-1 text-gray-500">
                          <MapPin className="w-3.5 h-3.5 text-adv-orange/70 shrink-0" />
                          <span className="truncate max-w-[260px]">
                            {event.venue || event.location}
                          </span>
                        </div>
                      </div>
                      {eventDateText && (
                        <div className="flex flex-wrap items-center justify-center gap-3 text-sm font-semibold">
                          <div className="flex items-center gap-1.5 text-adv-slate">
                            <Calendar className="w-4 h-4 text-adv-orange shrink-0" />
                            <span>{eventDateText}</span>
                          </div>
                          {eventTimeText && (
                            <div className="flex items-center gap-1.5 text-adv-slate">
                              <Clock className="w-4 h-4 text-adv-orange shrink-0" />
                              <span>{eventTimeText}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Desktop Hero Image */}
              <div className="hidden lg:block">
                {event.image ? (
                  <div className="relative">
                    {/* Ambient glow backdrop underneath */}
                    <div
                      className="absolute inset-0 -m-8 bg-cover bg-center blur-3xl opacity-15 select-none pointer-events-none rounded-[40px] transition-opacity duration-500 group-hover/hero:opacity-25"
                      style={{
                        backgroundImage: `url(${galleryImages[activeImageIndex]})`,
                      }}
                    />

                    <div
                      className="relative h-72 sm:h-[360px] md:h-[420px] lg:h-[460px] w-full cursor-zoom-in overflow-hidden rounded-3xl bg-gray-50"
                      style={{
                        background: heroColors.background,
                        transition: "background 0.4s ease",
                      }}
                      onClick={() => setFullscreenImageIndex(activeImageIndex)}
                    >
                      <img
                        src={galleryImages[activeImageIndex]}
                        alt=""
                        aria-hidden="true"
                        className="absolute inset-0 w-full h-full object-cover blur-2xl scale-135 opacity-90 saturate-150 contrast-110 pointer-events-none"
                      />
                      <div className="absolute inset-0 flex items-center justify-center">
                        <AnimatePresence mode="wait">
                          <motion.img
                            key={activeImageIndex}
                            src={galleryImages[activeImageIndex]}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.3, ease: "linear" }}
                            className="relative z-10 w-full h-full object-contain"
                            alt={event.title}
                          />
                        </AnimatePresence>
                      </div>

                      {/* Left/Right Arrows on Hover */}
                      {galleryImages.length > 1 && (
                        <>
                          <button
                            className="absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/30 hover:bg-black/60 backdrop-blur-md border border-white/10 flex items-center justify-center text-white/90 hover:text-white transition-all active:scale-90 z-20 md:opacity-0 md:group-hover/hero:opacity-100 pointer-events-auto"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveImageIndex((prev) =>
                                prev === 0
                                  ? galleryImages.length - 1
                                  : prev - 1,
                              );
                            }}
                          >
                            <ChevronLeft className="w-5 h-5" />
                          </button>
                          <button
                            className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/30 hover:bg-black/60 backdrop-blur-md border border-white/10 flex items-center justify-center text-white/90 hover:text-white transition-all active:scale-90 z-20 md:opacity-0 md:group-hover/hero:opacity-100 pointer-events-auto"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveImageIndex((prev) =>
                                prev === galleryImages.length - 1
                                  ? 0
                                  : prev + 1,
                              );
                            }}
                          >
                            <ChevronRight className="w-5 h-5" />
                          </button>
                        </>
                      )}

                      {/* Overlay Title on Image */}
                      <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-8 text-white flex flex-col justify-end h-full z-20 pointer-events-none">
                        <div className="mb-2.5 flex items-center gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1 bg-adv-orange/90 backdrop-blur-md px-3 py-1 rounded-full text-xs font-black uppercase tracking-widest text-white shadow-lg shadow-orange-500/10 border border-white/10">
                            {event.category || "Event"}
                          </span>
                        </div>

                        <DesktopTitleTag className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight mb-4 drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)] font-sans text-white">
                          {event.title}
                        </DesktopTitleTag>

                        {/* Ticket Dashboard style location on line 1, date and time on line 2 */}
                        <div className="flex flex-col items-start gap-2">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-white/85">
                            <div className="flex items-center gap-1.5 bg-black/40 backdrop-blur-md px-3 py-1 rounded-lg border border-white/15">
                              <MapPin className="w-3.5 h-3.5 text-adv-orange/90 shrink-0" />
                              <span className="truncate max-w-[280px]">
                                {event.venue || event.location}
                              </span>
                            </div>
                          </div>

                          {eventDateText && (
                            <div className="flex flex-wrap items-center gap-3 text-sm font-semibold">
                              <div className="flex items-center gap-1.5 text-white/90 bg-black/40 backdrop-blur-md px-3 py-1.5 rounded-lg border border-white/15 shadow-sm">
                                <Calendar className="w-4 h-4 text-adv-orange shrink-0" />
                                <span>{eventDateText}</span>
                              </div>
                              {eventTimeText && (
                                <div className="flex items-center gap-1.5 text-white/90 bg-black/40 backdrop-blur-md px-3 py-1.5 rounded-lg border border-white/15 shadow-sm">
                                  <Clock className="w-4 h-4 text-adv-orange shrink-0" />
                                  <span>{eventTimeText}</span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div
                        className="absolute top-4 right-4 bg-black/20 hover:bg-white/20 backdrop-blur-md border border-white/15 w-10 h-10 rounded-full flex items-center justify-center text-white shadow-lg transition-all active:scale-95 group/btn z-20 pointer-events-auto"
                        title="Full Screen"
                      >
                        <Maximize2 className="w-4 h-4 transition-transform duration-300 group-hover/btn:scale-110" />
                      </div>

                      {/* Carousel Pagination Dots inside image */}
                      {galleryImages.length > 1 && (
                        <div className="absolute bottom-6 right-6 sm:bottom-8 sm:right-8 flex items-center gap-2 z-30 pointer-events-auto">
                          {galleryImages.map((_, idx) => (
                            <button
                              key={idx}
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveImageIndex(idx);
                              }}
                              className={`h-2 rounded-full transition-all duration-300 cursor-pointer shadow-sm ${idx === activeImageIndex ? "w-8 bg-adv-orange" : "w-2 bg-white/40 hover:bg-white/70"}`}
                              aria-label={`Go to slide ${idx + 1}`}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  /* Title with NO background image - should be black / text-adv-slate */
                  <div className="p-6 border-b border-gray-200/60 bg-gray-50/50 block">
                    <DesktopTitleTag className="text-xl sm:text-3xl font-black tracking-tight leading-tight mb-4 text-adv-slate">
                      {event.title}
                    </DesktopTitleTag>

                    {/* Ticket Dashboard style location on line 1, date and time on line 2 */}
                    <div className="flex flex-col items-start gap-2">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs font-medium text-gray-500">
                        <div className="flex items-center gap-1.5 bg-white px-3 py-1 rounded-lg border border-gray-200 shadow-xs">
                          <MapPin className="w-3.5 h-3.5 text-adv-orange shrink-0" />
                          <span className="truncate max-w-[280px]">
                            {event.venue || event.location}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 bg-white px-3 py-1 rounded-lg border border-gray-200 shadow-xs text-gray-600">
                          <Languages className="w-3.5 h-3.5 text-adv-orange shrink-0" />
                          <span>
                            {(event.languages || ["Lao", "English"]).join(", ")}
                          </span>
                        </div>
                        {event.showRemainingTickets && (
                          <div className="flex items-center gap-1.5 bg-emerald-50 text-emerald-700 px-3 py-1 rounded-lg border border-emerald-200 shadow-xs font-bold">
                            <Ticket className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>
                              {lang === "en"
                                ? `${totalAvailableTickets} Available`
                                : `ເຫຼືອ ${totalAvailableTickets} ໃບ`}
                            </span>
                          </div>
                        )}
                      </div>

                      {eventDateText && (
                        <div className="flex flex-wrap items-center gap-3 text-sm font-semibold">
                          <div className="flex items-center gap-1.5 text-gray-600 bg-white px-3 py-1.5 rounded-lg border border-gray-200 shadow-xs">
                            <Calendar className="w-4 h-4 text-adv-orange shrink-0" />
                            <span>{eventDateText}</span>
                          </div>
                          {eventTimeText && (
                            <div className="flex items-center gap-1.5 text-gray-600 bg-white px-3 py-1.5 rounded-lg border border-gray-200 shadow-xs">
                              <Clock className="w-4 h-4 text-adv-orange shrink-0" />
                              <span>{eventTimeText}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Event Details Sections */}
              <div className="block">
                {/* Hidden when the organizer wrote no description, so the heading never stands alone. */}
                {(rawDescription || /<img\b/i.test(event.description || "")) && (
                  <div className="px-6 pt-3 sm:pt-4 pb-2">
                    <div className="prose prose-orange max-w-none">
                      <h2 className="text-sm font-bold text-adv-slate uppercase tracking-wider mb-2">
                        {t.aboutEvent}
                      </h2>
                      <div className="event-description text-gray-800 leading-relaxed text-sm rich-text-content">
                        {renderFormattedDescription(event.description)}
                      </div>
                    </div>
                  </div>
                )}

                {/* Public Map & Location Venue Section */}
                {event.eventType !== "online" ? (
                  <div
                    className="mt-4 mb-0 bg-white p-4 sm:p-5 rounded-2xl border border-gray-200/80 shadow-xs space-y-4"
                    id="event-map-venue"
                  >
                    <div className="pb-3 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <MapPin className="w-4 h-4 text-adv-orange shrink-0" />
                          <h3 className="font-bold text-adv-slate text-sm sm:text-base">
                            {lang === "lo"
                              ? "ສະຖານທີ່ຈັດງານ"
                              : "Event Location & Venue"}
                          </h3>
                        </div>

                        {/* Organizer Venue Name */}
                        {event.venue && (
                          <div className="mt-2 text-base sm:text-lg font-black text-adv-slate">
                            {event.venue}
                          </div>
                        )}

                        {/* Specific Address, District & Province */}
                        <p className="text-gray-700 text-xs sm:text-sm font-medium mt-1 leading-relaxed">
                          {locationParts.length > 0 ? (
                            locationParts.join(", ")
                          ) : (
                            <span className="text-gray-500 italic">
                              {lang === "lo" ? "ລາວ" : "Laos"}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <EventMapPicker
                      isReadOnly={true}
                      venue={event.venue}
                      address={event.location}
                      googleMapUrl={event.googleMapUrl}
                      province={provinceDisplayName}
                      district={districtDisplayName}
                      latitude={
                        event.latitude != null && event.latitude !== ""
                          ? Number(event.latitude)
                          : undefined
                      }
                      longitude={
                        event.longitude != null && event.longitude !== ""
                          ? Number(event.longitude)
                          : undefined
                      }
                      lang={lang as "en" | "lo"}
                    />
                  </div>
                ) : (
                  <div
                    className="mt-4 mb-0 bg-white p-4 sm:p-5 rounded-2xl border border-gray-200/80 shadow-xs space-y-3"
                    id="event-online-venue"
                  >
                    <div className="flex items-center gap-2.5 pb-2 border-b border-gray-100">
                      <div className="w-8 h-8 rounded-lg bg-orange-50 flex items-center justify-center text-adv-orange shrink-0">
                        <Video className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="font-bold text-adv-slate text-sm sm:text-base">
                          {lang === "lo" ? "ງານອອນລາຍ" : "Online Event Details"}
                        </h3>
                        <p className="text-xs text-gray-500 font-medium">
                          {event.onlinePlatform ||
                            "Online Video Conference / Livestream"}
                        </p>
                      </div>
                    </div>
                    {event.onlineMeetingUrl && (
                      <div className="p-3 bg-gray-50 rounded-xl text-xs border border-gray-200 space-y-1.5">
                        <span className="font-bold text-gray-700 block">
                          {lang === "lo"
                            ? "ລິ້ງເຂົ້າຮ່ວມກິດຈະກຳ:"
                            : "Join Link:"}
                        </span>
                        <a
                          href={event.onlineMeetingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-adv-orange hover:underline break-all font-mono font-bold flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span>{event.onlineMeetingUrl}</span>
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Event Organizer Details Section (Desktop Only - Hidden on Mobile) */}
            <div className="hidden lg:block bg-white rounded-2xl p-5 shadow-sm border border-gray-200/60">
              <div
                onClick={() => setShowOrganizerDetails(!showOrganizerDetails)}
                className="flex items-center justify-between gap-4 cursor-pointer select-none group/organizer"
              >
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-gray-50 border border-gray-200 flex items-center justify-center shrink-0 overflow-hidden shadow-inner">
                    {event.organizerLogo &&
                    (event.organizerLogo.startsWith("data:") ||
                      event.organizerLogo.startsWith("http") ||
                      event.organizerLogo.startsWith("/")) ? (
                      <img
                        src={event.organizerLogo}
                        alt={event.organizer || "Organizer"}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-tr from-adv-orange to-amber-500 flex items-center justify-center text-white font-black text-sm">
                        {(event.organizer || "P").charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-gray-400">
                        {t.organizerTitle}
                      </span>
                    </div>
                    <h3 className="font-bold text-adv-slate text-sm group-hover/organizer:text-adv-orange transition-colors">
                      {event.organizer ||
                        (lang === "en"
                          ? "Pasopkan Partner"
                          : "ພັນທະມິດ Pasopkan")}
                    </h3>
                  </div>
                </div>

                <div className="p-1.5 bg-gray-50 group-hover/organizer:bg-gray-100 rounded-lg transition-colors text-gray-400 group-hover/organizer:text-gray-600">
                  {showOrganizerDetails ? (
                    <ChevronUp className="w-4 h-4 transition-transform duration-300" />
                  ) : (
                    <ChevronDown className="w-4 h-4 transition-transform duration-300" />
                  )}
                </div>
              </div>

              {showOrganizerDetails && (
                <div className="mt-4 pt-3.5 border-t border-gray-100 animate-fadeIn space-y-3">
                  {/* Organizer Description / Bio */}
                  <div>
                    <div className="text-xs font-extrabold uppercase tracking-wider text-gray-400 mb-1.5 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-adv-orange" />
                      <span>
                        {t.aboutOrganizer ||
                          (lang === "en"
                            ? "About Organizer / Bio"
                            : "ກ່ຽວກັບຜູ້ຈັດງານ")}
                      </span>
                    </div>
                    <p className="text-xs text-gray-600 leading-relaxed font-medium bg-gray-50/80 rounded-xl p-3.5 border border-gray-100 whitespace-pre-line">
                      {event.organizerInfo ||
                        event.organizerBio ||
                        (lang === "en"
                          ? `${event.organizer || "Pasopkan Partner"} is a verified premium organizer on Pasopkan, committed to curating highly trusted, engaging, and unforgettable cultural, outdoor, or social events across Laos.`
                          : `${event.organizer || "ພັນທະມິດ Pasopkan"} ແມ່ນຜູ້ຈັດງານລະດັບພຣີມ່ຽມທີ່ໄດ້ຮັບການຢືນຢັນໃນ Pasopkan, ມຸ່ງໝັ້ນທີ່ຈະສ້າງສັນ ແລະ ນຳສະເໜີກິດຈະກຳວັດທະນະທຳ, ການຜະຈົນໄພ ແລະ ງານສັງຄົມ ທີ່ປອດໄພ ແລະ ໜ້າຈົດຈຳທີ່ສຸດໃນລາວ.`)}
                    </p>
                  </div>

                  {/* Organizer Contact & Social Links */}
                  {Boolean(
                    event.organizerEmail ||
                    event.organizerPhone ||
                    event.organizerSocialLinks?.facebook ||
                    event.organizerSocialLinks?.instagram ||
                    event.organizerSocialLinks?.whatsapp ||
                    event.organizerSocialLinks?.tiktok ||
                    event.organizerSocialLinks?.website
                  ) && (
                    <div className="pt-2 border-t border-gray-100 flex flex-wrap items-center gap-2">
                      {event.organizerEmail && (
                        <a
                          href={`mailto:${event.organizerEmail}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-gray-50 hover:bg-orange-50 text-gray-600 hover:text-adv-orange border border-gray-200/60 text-xs font-semibold transition-colors"
                          title={event.organizerEmail}
                        >
                          <Mail className="w-3 h-3 text-adv-orange" />
                          <span className="truncate max-w-[150px]">{event.organizerEmail}</span>
                        </a>
                      )}
                      {event.organizerPhone && (
                        <a
                          href={`tel:${event.organizerPhone}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-gray-50 hover:bg-orange-50 text-gray-600 hover:text-adv-orange border border-gray-200/60 text-xs font-semibold transition-colors"
                        >
                          <Phone className="w-3 h-3 text-adv-orange" />
                          <span>{event.organizerPhone}</span>
                        </a>
                      )}
                      {event.organizerSocialLinks?.facebook && (
                        <a
                          href={event.organizerSocialLinks.facebook.startsWith("http") ? event.organizerSocialLinks.facebook : `https://${event.organizerSocialLinks.facebook}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-600 border border-blue-200/50 text-xs font-bold transition-colors"
                        >
                          <Facebook className="w-3 h-3" />
                          <span>Facebook</span>
                        </a>
                      )}
                      {event.organizerSocialLinks?.instagram && (
                        <a
                          href={event.organizerSocialLinks.instagram.startsWith("http") ? event.organizerSocialLinks.instagram : `https://instagram.com/${event.organizerSocialLinks.instagram.replace(/^@/, '')}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-pink-50 hover:bg-pink-100 text-pink-600 border border-pink-200/50 text-xs font-bold transition-colors"
                        >
                          <Instagram className="w-3 h-3" />
                          <span>Instagram</span>
                        </a>
                      )}
                      {event.organizerSocialLinks?.whatsapp && (
                        <a
                          href={event.organizerSocialLinks.whatsapp.startsWith("http") ? event.organizerSocialLinks.whatsapp : `https://wa.me/${event.organizerSocialLinks.whatsapp.replace(/[^0-9]/g, '')}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-600 border border-emerald-200/50 text-xs font-bold transition-colors"
                        >
                          <MessageSquare className="w-3 h-3" />
                          <span>WhatsApp</span>
                        </a>
                      )}
                      {event.organizerSocialLinks?.website && (
                        <a
                          href={event.organizerSocialLinks.website.startsWith("http") ? event.organizerSocialLinks.website : `https://${event.organizerSocialLinks.website}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-gray-50 hover:bg-gray-100 text-gray-700 border border-gray-200/60 text-xs font-bold transition-colors"
                        >
                          <Globe className="w-3 h-3 text-adv-orange" />
                          <span>Website</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Ticket Sidebar */}
          <div className="lg:col-span-5 block" ref={ticketSidebarRef}>
            {isPast ? (
              <div className="sticky top-24 bg-white rounded-3xl p-6 shadow-sm border border-gray-200/80 space-y-4 text-center">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto text-slate-700 border border-slate-200/60 shadow-xs">
                  <Calendar className="w-6 h-6 text-slate-600" />
                </div>
                <div className="space-y-1.5">
                  <span className="inline-block px-3 py-1 rounded-full bg-slate-100 text-slate-700 font-extrabold text-xs uppercase tracking-widest border border-slate-200">
                    {lang === "en" ? "Past Event" : "ກິດຈະກຳຜ່ານມາແລ້ວ"}
                  </span>
                  <h3 className="font-extrabold text-adv-slate text-base">
                    {lang === "en" ? "Ticket Sales Closed" : "ປິດການຂາຍປີ້ແລ້ວ"}
                  </h3>
                  <p className="text-xs text-gray-500 font-medium leading-relaxed">
                    {lang === "en"
                      ? "This activity has already taken place. Ticket purchasing and pricing details are no longer available."
                      : "ກິດຈະກຳນີ້ໄດ້ຈັດຂຶ້ນຜ່ານມາແລ້ວ. ບໍ່ສາມາດຊື້ປີ້ໄດ້ອີກ."}
                  </p>
                </div>
                <div className="pt-3 border-t border-gray-100 text-xs text-gray-400 font-semibold">
                  {lang === "en"
                    ? "You can still view activity details, location map, and organizer information below."
                    : "ທ່ານຍັງສາມາດເບິ່ງລາຍລະອຽດ, ແຜນທີ່ ແລະ ຂໍ້ມູນຜູ້ຈັດງານໄດ້ຢູ່ລຸ່ມນີ້."}
                </div>
              </div>
            ) : (
              <div className="sticky top-24 bg-white rounded-3xl p-6 shadow-[0_10px_35px_rgba(0,0,0,0.06)] border border-gray-200/80 space-y-5 relative overflow-hidden">
                {/* Decorative top accent line */}
                <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-adv-orange via-amber-500 to-adv-orange" />

                {/* Calendar Selector */}
                <div className="space-y-2">
                  <label className="text-xs font-black uppercase tracking-wider text-adv-slate block">
                    {event.dateType === "booking"
                      ? lang === "en"
                        ? "Select Booking Date"
                        : "ເລືອກວັນທີຈອງ"
                      : lang === "en"
                        ? "Select Event Date"
                        : "ເລືອກວັນທີຈັດງານ"}
                  </label>
                  <InlineCalendar
                    selectedDate={selectedVisitDate}
                    onDateChange={(date) => setSelectedVisitDate(date)}
                    dateType={
                      event.dateType === "booking" ? "booking" : "flexible"
                    }
                    eventDate={event.date}
                    availableDates={event.availableDates}
                    bookingAvailableDays={event.bookingAvailableDays}
                    lang={lang}
                  />
                  {event.dateType === "fixed" && event.time && (
                    <div className="flex items-center justify-between p-3 bg-gradient-to-r from-orange-50/70 to-amber-50/40 border border-orange-100 rounded-xl text-xs shadow-xs">
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4 text-adv-orange shrink-0" />
                        <span className="font-bold text-gray-600">
                          {t.startTime}:
                        </span>
                      </div>
                      <span className="font-black text-adv-orange bg-white px-2.5 py-0.5 rounded-md border border-orange-200/60 shadow-xs">
                        {event.time}
                      </span>
                    </div>
                  )}
                  {event.dateType === "booking" && (
                    <div className="p-3 bg-amber-50/60 border border-amber-200/60 rounded-xl text-xs space-y-2">
                      {event.bookingCapacity && (
                        <div className="flex items-center justify-between text-amber-800 text-xs">
                          <span>
                            {lang === "en"
                              ? "Max Capacity / Slot / Day"
                              : "ຈຳນວນສູງສຸດ/ຮອບ/ວັນ"}
                            :
                          </span>
                          <span className="font-bold">
                            {event.bookingCapacity}{" "}
                            {lang === "en" ? "guests/day" : "ຄົນ/ວັນ"}
                          </span>
                        </div>
                      )}
                      {event.bookingApprovalMode && (
                        <div className="flex items-center justify-between text-amber-800 text-xs">
                          <span>
                            {lang === "en" ? "Confirmation" : "ການຢືນຢັນ"}:
                          </span>
                          <span className="font-bold">
                            {event.bookingApprovalMode === "manual"
                              ? lang === "en"
                                ? "Requires Approval"
                                : "ຕ້ອງໄດ້ຮັບການອະນຸມັດ"
                              : lang === "en"
                                ? "Instant Confirmation"
                                : "ຢືນຢັນທັນທີ"}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Time Slot Selector */}
                {((event.dateType === "booking" &&
                  event.bookingTimeSlots &&
                  event.bookingTimeSlots.length > 0) ||
                  (event.hasTimeSelection &&
                    event.timeSlots &&
                    event.timeSlots.length > 0)) &&
                  (() => {
                    const availableSlots =
                      event.dateType === "booking" &&
                      event.bookingTimeSlots &&
                      event.bookingTimeSlots.length > 0
                        ? event.bookingTimeSlots
                        : event.timeSlots || [];

                    return (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-black uppercase tracking-wider text-adv-slate flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-adv-orange" />
                            {t.selectTimeSlot}
                          </label>
                          {event.dateType === "booking" && (
                            <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                              {lang === "en"
                                ? "Capacity / slot / day"
                                : "ຈຳນວນຄົນ/ຮອບ/ວັນ"}
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-2">
                          {availableSlots.map((slot) => {
                            const isSelected = selectedTimeSlot === slot;
                            const slotCap =
                              event.dateType === "booking"
                                ? event.bookingSlotCapacities?.[slot] !==
                                  undefined
                                  ? event.bookingSlotCapacities[slot]
                                  : Number(event.bookingCapacity) || 10
                                : null;

                            return (
                              <button
                                key={slot}
                                type="button"
                                onClick={() => setSelectedTimeSlot(slot)}
                                className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition-all duration-200 flex flex-col items-center justify-center gap-0.5 relative ${
                                  isSelected
                                    ? "border-adv-orange bg-orange-50/90 text-adv-orange ring-2 ring-adv-orange/30 shadow-xs"
                                    : "border-gray-200 bg-white text-adv-slate hover:border-gray-300 hover:bg-gray-50/60"
                                }`}
                              >
                                <span className="font-mono font-black text-xs">
                                  {slot}
                                </span>
                                <span className="text-xs text-gray-400 font-extrabold uppercase tracking-wider">
                                  {parseInt(slot.split(":")[0], 10) < 12
                                    ? lang === "en"
                                      ? "Morning"
                                      : "ຕອນເຊົ້າ"
                                    : parseInt(slot.split(":")[0], 10) < 17
                                      ? lang === "en"
                                        ? "Afternoon"
                                        : "ຕອນບ່າຍ"
                                      : lang === "en"
                                        ? "Evening"
                                        : "ຕອນແລງ"}
                                </span>
                                {slotCap !== null && (
                                  <span
                                    className={`text-xs font-extrabold px-1.5 py-0.5 rounded-md mt-1 flex items-center gap-1 border ${
                                      isSelected
                                        ? "bg-orange-100 text-adv-orange border-orange-200"
                                        : "bg-gray-100 text-gray-600 border-gray-200"
                                    }`}
                                  >
                                    <Users className="w-2.5 h-2.5" />
                                    <span>
                                      {slotCap}{" "}
                                      {lang === "en" ? "spots/day" : "ຄົນ/ວັນ"}
                                    </span>
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {event.dateType === "booking" &&
                          selectedSlotCapacity !== null && (
                            <div className="p-2.5 bg-amber-50/80 border border-amber-200/80 rounded-xl flex items-center justify-between text-xs text-amber-900 font-semibold shadow-2xs">
                              <div className="flex items-center gap-1.5">
                                <Users className="w-3.5 h-3.5 text-adv-orange" />
                                <span>
                                  {lang === "en"
                                    ? `Daily slot limit for ${selectedTimeSlot || "selected slot"}:`
                                    : `ຄວາມຈຸຕໍ່ວັນສຳລັບຮອບ ${selectedTimeSlot || ""}:`}
                                </span>
                              </div>
                              <span className="font-extrabold text-amber-950 bg-white px-2 py-0.5 rounded-md border border-amber-200 shadow-2xs">
                                {selectedSlotCapacity}{" "}
                                {lang === "en"
                                  ? "people max / day"
                                  : "ຄົນສູງສຸດ / ວັນ"}
                              </span>
                            </div>
                          )}
                      </div>
                    );
                  })()}

                {/* Ticket Options (Multi-Tier Selection) */}
                {event.ticketTiers && event.ticketTiers.length > 0 ? (
                  <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                          <label className="text-sm font-semibold text-adv-slate block">
                          {t.selectTickets}
                        </label>
                        {event.showRemainingTickets && (
                            <span className="text-xs font-medium text-emerald-700 bg-emerald-50 px-2 py-1 rounded-md flex items-center gap-1">
                            {lang === "en"
                              ? `${totalAvailableTickets} Available`
                              : `ເຫຼືອ ${totalAvailableTickets} ໃບ`}
                          </span>
                        )}
                      </div>
                        <span className="text-xs text-gray-500">
                        {lang === "en"
                          ? `Max ${effectiveMaxTickets} total tickets`
                          : `ສູງສຸດ ${effectiveMaxTickets} ໃບທັງໝົດ`}
                      </span>
                    </div>
                    <div className="space-y-2">
                      {event.ticketTiers.map((tier) => {
                        const currentQty = tierQuantities[tier.id] || 0;
                        const isSelected = currentQty > 0;
                        const tierAvailable =
                          tier.available !== undefined
                            ? tier.available
                            : Infinity;
                        const isSoldOut = tierAvailable <= 0;

                        return (
                          <div
                            key={tier.id}
                            className={`w-full p-3 rounded-xl border flex items-center justify-between ${
                              isSelected
                                ? "border-orange-300 bg-orange-50/40"
                                : isSoldOut
                                  ? "border-gray-200 bg-gray-50 opacity-60"
                                  : "border-gray-200 bg-white hover:border-gray-300"
                            }`}
                          >
                            <div className="flex-1 min-w-0 pr-3">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="font-semibold text-sm text-adv-slate truncate">
                                  {tier.name}
                                </p>
                                {event.showRemainingTickets &&
                                  (isSoldOut ? (
                                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 bg-red-50 px-2 py-0.5 rounded-md">
                                      {lang === "en" ? "Sold Out" : "ໝົດແລ້ວ"}
                                    </span>
                                  ) : tierAvailable <= 10 ? (
                                    <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md">
                                      {lang === "en"
                                        ? `${tierAvailable} left`
                                        : `ເຫຼືອ ${tierAvailable} ໃບ`}
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">
                                      {lang === "en"
                                        ? `${tierAvailable} remaining`
                                        : `ເຫຼືອ ${tierAvailable} ໃບ`}
                                    </span>
                                  ))}
                              </div>
                              <div className="flex items-center gap-2 mt-1.5">
                                <span className="font-semibold text-sm text-adv-orange">
                                  {tier.price === 0
                                    ? lang === "en"
                                      ? "Free"
                                      : "ຟຣີ"
                                    : `${tier.price.toLocaleString()} ${currency}`}
                                </span>
                                {tier.description && (
                                  <span className="text-xs text-gray-500 font-normal truncate max-w-[180px]">
                                    • {tier.description}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Tier Quantity Controls */}
                            <div className="flex items-center gap-1.5 bg-white p-1 rounded-lg border border-gray-200 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateTierQuantity(
                                    tier.id,
                                    -1,
                                    tierAvailable,
                                  )
                                }
                                disabled={currentQty <= 0 || isSoldOut}
                                className="w-7 h-7 flex items-center justify-center rounded-md text-gray-600 hover:bg-gray-100 hover:text-adv-slate transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="font-semibold text-sm w-5 text-center text-adv-slate tabular-nums">
                                {currentQty}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateTierQuantity(
                                    tier.id,
                                    1,
                                    tierAvailable,
                                  )
                                }
                                disabled={
                                  currentQty >= tierAvailable ||
                                  isSoldOut ||
                                  totalQuantity >= effectiveMaxTickets
                                }
                                className="w-7 h-7 flex items-center justify-center rounded-md text-gray-600 hover:bg-gray-100 hover:text-adv-slate transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  /* Single quantity selector when event has no explicit ticket tiers */
                  <div className="flex items-center justify-between py-3 border-t border-b border-gray-100">
                    <div>
                      <span className="text-xs font-black text-adv-slate block">
                        {t.quantity}
                      </span>
                      <span className="text-xs text-gray-400 font-semibold block">
                        {lang === "en"
                          ? `Max ${effectiveMaxTickets} per transaction`
                          : `ສູງສຸດ ${effectiveMaxTickets} ໃບ/ຄັ້ງ`}
                      </span>
                      {event.showRemainingTickets && (
                        <div className="mt-1">
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-full">
                            <Ticket className="w-2.5 h-2.5 text-emerald-600" />
                            {lang === "en"
                              ? `${event.availableTickets || 100} available tickets`
                              : `ປີ້ທີ່ຍັງເຫຼືອ ${event.availableTickets || 100} ໃບ`}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-3 bg-gray-50/80 px-2 py-1.5 rounded-xl border border-gray-200/80 shadow-xs">
                      <button
                        type="button"
                        onClick={() => setQuantity(Math.max(0, quantity - 1))}
                        disabled={quantity <= 0}
                        className="w-7 h-7 flex items-center justify-center bg-white rounded-lg border border-gray-200 text-gray-700 hover:border-adv-orange hover:text-adv-orange active:scale-95 transition-all disabled:opacity-40 disabled:hover:border-gray-200 disabled:hover:text-gray-700 disabled:cursor-not-allowed shadow-2xs cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-black text-xs w-6 text-center text-adv-slate">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setQuantity(
                            Math.min(effectiveMaxTickets, quantity + 1),
                          )
                        }
                        disabled={quantity >= effectiveMaxTickets}
                        className="w-7 h-7 flex items-center justify-center bg-white rounded-lg border border-gray-200 text-gray-700 hover:border-adv-orange hover:text-adv-orange active:scale-95 transition-all disabled:opacity-40 disabled:hover:border-gray-200 disabled:hover:text-gray-700 disabled:cursor-not-allowed shadow-2xs cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Selected Tickets Summary Box */}
                <div className="p-4 bg-white border border-gray-200 rounded-xl space-y-3">
                  <div className="flex items-center justify-between text-sm font-semibold text-adv-slate pb-2 border-b border-gray-100">
                    <span className="flex items-center gap-2 text-adv-slate">
                      <Ticket className="w-4 h-4" />
                      <span>
                        {lang === "en" ? "Order Summary" : "ລາຍການປີ້ທີ່ເລືອກ"}
                      </span>
                    </span>
                    <span className="text-xs font-medium text-gray-500">
                      {totalQuantity}{" "}
                      {lang === "en"
                        ? totalQuantity === 1
                          ? "Ticket"
                          : "Tickets"
                        : "ໃບ"}
                    </span>
                  </div>

                  {selectedTiersList.length > 0 ? (
                    <div className="space-y-2 text-sm">
                      {selectedTiersList.map(({ tier, quantity: qty }) => (
                        <div
                          key={tier.id}
                          className="flex items-center justify-between font-medium text-gray-700"
                        >
                          <span>
                            {qty}× {tier.name}
                          </span>
                          <span className="font-medium text-adv-slate tabular-nums">
                            {(tier.price * qty).toLocaleString()} {currency}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-gray-500">
                      {lang === "en"
                        ? "Please select at least 1 ticket to proceed."
                        : "ກະລຸນາເລືອກປີ້ຢ່າງໜ້ອຍ 1 ໃບເພື່ອດຳເນີນການ."}
                    </p>
                  )}

                  {!appliedPromo && (
                    <div className="pt-3 border-t border-gray-100 mt-1">
                      <label className="block text-xs font-medium text-gray-600 mb-1.5">
                        {t.promoCode}
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={promoCode}
                          onChange={(e) =>
                            setPromoCode(e.target.value.toUpperCase())
                          }
                          placeholder={t.promoCode}
                          className="flex-1 min-w-0 bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm text-adv-slate placeholder:text-gray-400 focus:outline-none focus:border-adv-orange focus:ring-2 focus:ring-orange-100 transition-colors"
                        />
                        <button
                          onClick={handleApplyPromo}
                          disabled={!promoCode.trim()}
                          className="px-3 py-2 border border-gray-300 bg-white text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {t.apply}
                        </button>
                      </div>
                      {promoError && (
                        <p className="text-xs font-bold text-red-500 mt-1.5">
                          {promoError}
                        </p>
                      )}
                    </div>
                  )}

                  {appliedPromo && (
                    <div className="flex justify-between items-center text-adv-green text-xs font-semibold bg-emerald-50/50 px-2.5 py-1.5 rounded-lg border border-emerald-100/40 mt-2">
                      <span className="flex items-center gap-1.5">
                        <Ticket className="w-3.5 h-3.5" />
                        <span>
                          {t.discount} ({appliedPromo})
                        </span>
                      </span>
                      <div className="flex items-center gap-2">
                        <span>
                          -{discountValue.toLocaleString()} {currency}
                        </span>
                        <button
                          onClick={() => {
                            setAppliedPromo(null);
                            setPromoCode("");
                            setPromoError("");
                          }}
                          className="text-gray-400 hover:text-red-500 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-3 border-t border-gray-100 font-semibold text-sm text-adv-slate mt-1">
                    <span>{t.total}</span>
                    <span className="text-base text-adv-orange font-semibold tabular-nums">
                      {totalPrice === 0 && lowestPrice === 0
                        ? formatPrice(0)
                        : `${totalPrice.toLocaleString()} ${currency}`}
                    </span>
                  </div>
                </div>

                {/* Total Summary & Checkout Button */}
                <div className="pt-3 border-t border-gray-100 space-y-3">
                  <button
                    onClick={handleCheckout}
                    disabled={event.status === "paused"}
                    className={`w-full py-3.5 rounded-lg text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                      event.status === "paused"
                        ? "bg-gray-300 cursor-not-allowed text-gray-500"
                        : "bg-adv-orange hover:bg-orange-600"
                    }`}
                  >
                    <span>
                      {event.status === "paused"
                        ? lang === "en"
                          ? "Booking Paused"
                          : "ໂຈະການຂາຍປີ້ຊົ່ວຄາວ"
                        : t.checkout}
                    </span>
                    {event.status !== "paused" && (
                      <ArrowRight className="w-4.5 h-4.5 stroke-[2.5]" />
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Mobile Event Organizer (Visible on Mobile Only) */}
          <div className="col-span-1 block lg:hidden w-full bg-white rounded-2xl p-5 shadow-sm border border-gray-200/60">
            <div
              onClick={() => setShowOrganizerDetails(!showOrganizerDetails)}
              className="flex items-center justify-between gap-4 cursor-pointer select-none"
            >
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-gray-50 border border-gray-200 flex items-center justify-center shrink-0 overflow-hidden shadow-inner">
                  {event.organizerLogo &&
                  (event.organizerLogo.startsWith("data:") ||
                    event.organizerLogo.startsWith("http") ||
                    event.organizerLogo.startsWith("/")) ? (
                    <img
                      src={event.organizerLogo}
                      alt={event.organizer || "Organizer"}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-tr from-adv-orange to-amber-500 flex items-center justify-center text-white font-black text-sm">
                      {(event.organizer || "P").charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-gray-400">
                      {t.organizerTitle}
                    </span>
                    <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-emerald-50 text-xs font-extrabold text-emerald-600 border border-emerald-100/30">
                      <ShieldCheck className="w-2.5 h-2.5 shrink-0" />
                      {lang === "en" ? "VERIFIED" : "ຢືນຢັນແລ້ວ"}
                    </span>
                  </div>
                  <h3 className="font-bold text-adv-slate text-sm">
                    {event.organizer ||
                      (lang === "en"
                        ? "Pasopkan Partner"
                        : "ພັນທະມິດ Pasopkan")}
                  </h3>
                </div>
              </div>

              <div className="p-1.5 bg-gray-50 rounded-lg transition-colors text-gray-400">
                {showOrganizerDetails ? (
                  <ChevronUp className="w-4 h-4 transition-transform duration-300" />
                ) : (
                  <ChevronDown className="w-4 h-4 transition-transform duration-300" />
                )}
              </div>
            </div>

            {showOrganizerDetails && (
              <div className="mt-4 pt-3.5 border-t border-gray-100 animate-fadeIn space-y-3">
                {/* Organizer Description / Bio */}
                <div>
                  <div className="text-xs font-extrabold uppercase tracking-wider text-gray-400 mb-1.5 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-adv-orange" />
                    <span>
                      {t.aboutOrganizer ||
                        (lang === "en"
                          ? "About Organizer / Bio"
                          : "ກ່ຽວກັບຜູ້ຈັດງານ")}
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 leading-relaxed font-medium bg-gray-50/80 rounded-xl p-3.5 border border-gray-100 whitespace-pre-line">
                    {event.organizerInfo ||
                      event.organizerBio ||
                      (lang === "en"
                        ? `${event.organizer || "Pasopkan Partner"} is a verified premium organizer on Pasopkan, committed to curating highly trusted, engaging, and unforgettable cultural, outdoor, or social events across Laos.`
                        : `${event.organizer || "ພັນທະມິດ Pasopkan"} ແມ່ນຜູ້ຈັດງານລະດັບພຣີມ່ຽມທີ່ໄດ້ຮັບການຢືນຢັນໃນ Pasopkan, ມຸ່ງໝັ້ນທີ່ຈະສ້າງສັນ ແລະ ນຳສະເໜີກິດຈະກຳວັດທະນະທຳ, ການຜະຈົນໄພ ແລະ ງານສັງຄົມ ທີ່ປອດໄພ ແລະ ໜ້າຈົດຈຳທີ່ສຸດໃນລາວ.`)}
                  </p>
                </div>

                {/* Organizer Contact & Social Links */}
                {Boolean(
                  event.organizerEmail ||
                  event.organizerPhone ||
                  event.organizerSocialLinks?.facebook ||
                  event.organizerSocialLinks?.instagram ||
                  event.organizerSocialLinks?.whatsapp ||
                  event.organizerSocialLinks?.tiktok ||
                  event.organizerSocialLinks?.website
                ) && (
                  <div className="pt-2 border-t border-gray-100 flex flex-wrap items-center gap-2">
                    {event.organizerEmail && (
                      <a
                        href={`mailto:${event.organizerEmail}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-gray-50 hover:bg-orange-50 text-gray-600 hover:text-adv-orange border border-gray-200/60 text-xs font-semibold transition-colors"
                        title={event.organizerEmail}
                      >
                        <Mail className="w-3 h-3 text-adv-orange" />
                        <span className="truncate max-w-[150px]">{event.organizerEmail}</span>
                      </a>
                    )}
                    {event.organizerPhone && (
                      <a
                        href={`tel:${event.organizerPhone}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-gray-50 hover:bg-orange-50 text-gray-600 hover:text-adv-orange border border-gray-200/60 text-xs font-semibold transition-colors"
                      >
                        <Phone className="w-3 h-3 text-adv-orange" />
                        <span>{event.organizerPhone}</span>
                      </a>
                    )}
                    {event.organizerSocialLinks?.facebook && (
                      <a
                        href={event.organizerSocialLinks.facebook.startsWith("http") ? event.organizerSocialLinks.facebook : `https://${event.organizerSocialLinks.facebook}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-600 border border-blue-200/50 text-xs font-bold transition-colors"
                      >
                        <Facebook className="w-3 h-3" />
                        <span>Facebook</span>
                      </a>
                    )}
                    {event.organizerSocialLinks?.instagram && (
                      <a
                        href={event.organizerSocialLinks.instagram.startsWith("http") ? event.organizerSocialLinks.instagram : `https://instagram.com/${event.organizerSocialLinks.instagram.replace(/^@/, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-pink-50 hover:bg-pink-100 text-pink-600 border border-pink-200/50 text-xs font-bold transition-colors"
                      >
                        <Instagram className="w-3 h-3" />
                        <span>Instagram</span>
                      </a>
                    )}
                    {event.organizerSocialLinks?.whatsapp && (
                      <a
                        href={event.organizerSocialLinks.whatsapp.startsWith("http") ? event.organizerSocialLinks.whatsapp : `https://wa.me/${event.organizerSocialLinks.whatsapp.replace(/[^0-9]/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-600 border border-emerald-200/50 text-xs font-bold transition-colors"
                      >
                        <MessageSquare className="w-3 h-3" />
                        <span>WhatsApp</span>
                      </a>
                    )}
                    {event.organizerSocialLinks?.website && (
                      <a
                        href={event.organizerSocialLinks.website.startsWith("http") ? event.organizerSocialLinks.website : `https://${event.organizerSocialLinks.website}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-gray-50 hover:bg-gray-100 text-gray-700 border border-gray-200/60 text-xs font-bold transition-colors"
                      >
                        <Globe className="w-3 h-3 text-adv-orange" />
                        <span>Website</span>
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Floating booking CTA bar */}
      <AnimatePresence>
        {!isPast && !isSidebarVisible && (
          <motion.div
            initial={{ opacity: 0, y: 100 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 100 }}
            className="lg:hidden fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] left-4 right-4 z-50 shadow-[0_8px_30px_rgb(0,0,0,0.12)] rounded-2xl overflow-hidden"
          >
            <button
              onClick={() => {
                if (event.status !== "paused") {
                  ticketSidebarRef.current?.scrollIntoView({
                    behavior: "smooth",
                    block: "start",
                  });
                }
              }}
              disabled={event.status === "paused"}
              className={`w-full py-3 px-5 font-bold flex items-center justify-between transition-all ${
                event.status === "paused"
                  ? "bg-gray-400 cursor-not-allowed text-gray-200"
                  : "bg-adv-orange text-white active:scale-[0.98]"
              }`}
            >
              <div className="flex flex-col text-left">
                <span className="text-xs uppercase tracking-wider opacity-85 font-bold">
                  {lang === "en" ? "Starting Price" : "ລາຄາເລີ່ມຕົ້ນ"}
                </span>
                <span className="text-base font-black leading-tight">
                  {formatPrice(lowestPrice)}
                </span>
              </div>

              <div className="flex items-center gap-1.5 text-sm uppercase tracking-wider font-black">
                <span>
                  {event.status === "paused"
                    ? lang === "en"
                      ? "Booking Paused"
                      : "ໂຈະການຂາຍປີ້ຊົ່ວຄາວ"
                    : t.checkout}
                </span>
                {event.status !== "paused" && (
                  <ArrowRight className="w-4 h-4" />
                )}
              </div>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
