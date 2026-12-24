// Maps the organizer-facing event object to the backend `/api/events` payload.
// Unknown/empty fields are omitted so validation never rejects a partial draft.
// `fromBackendEvent` reverses this: backend row -> the `LaoEvent`-ish shape
// every page component already renders, so wiring a page to the real API is
// a data-source swap, not a rewrite.

import { todayInLaos } from "./dateFormat";
import { formatLocationDisplay } from "./laosLocations";

const CATEGORIES = ["Sports", "Workshop", "Festival", "Voucher", "Other"] as const;
type Category = (typeof CATEGORIES)[number];

const toCategory = (c: unknown): Category =>
  (CATEGORIES as readonly string[]).includes(String(c)) ? (c as Category) : "Other";

const toStatus = (s: unknown): "draft" | "pending_review" => {
  const v = String(s ?? "").toLowerCase();
  return ["active", "published", "pending", "pending_review"].includes(v) ? "pending_review" : "draft";
};

const num = (v: unknown): number => Number(String(v ?? "").replace(/[^0-9.-]/g, "")) || 0;
const str = (v: unknown): string | undefined => {
  const s = String(v ?? "").trim();
  return s === "" ? undefined : s;
};

// Form dates may be DD/MM/YYYY; the API and database use calendar ISO dates.
const day = (v: unknown): string | undefined => {
  const value = str(v);
  if (!value) return undefined;
  const local = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value);
  return local ? `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}` : value.slice(0, 10);
};
/** A calendar date (YYYY-MM-DD) the API accepts, or undefined. Never sends "Mon" or "". */
const isoDay = (v: unknown): string | undefined => {
  const d = day(v);
  return d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) ? d : undefined;
};
const boundary = (value: unknown, end = false): string | null => {
  if (typeof value === "string" && value.includes("T")) return new Date(value).toISOString();
  const date = day(value);
  return date ? new Date(`${date}T${end ? "23:59:59.999" : "00:00:00"}+07:00`).toISOString() : null;
};
// Booking events open on weekdays ("Mon", "Tue", ...). The API sells by calendar
// date, so each chosen weekday becomes a real date for the next BOOKING_WINDOW_DAYS.
export const BOOKING_WINDOW_DAYS = 30;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const isIsoDay = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const weekdayOf = (v: unknown) => {
  const key = String(v ?? "").trim().slice(0, 3).toLowerCase();
  return WEEKDAYS.find((w) => w.toLowerCase() === key);
};
export function expandBookingDays(values: unknown[], now = new Date()): string[] {
  const picked = new Set(values.map(weekdayOf).filter(Boolean));
  const dates = new Set(values.map(day).filter(isIsoDay) as string[]);
  if (picked.size) {
    // Today in Vientiane (UTC+7), counted in whole UTC days.
    const local = new Date(now.getTime() + 7 * 3600_000);
    const start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
    for (let i = 0; i < BOOKING_WINDOW_DAYS; i++) {
      const date = new Date(start + i * 86_400_000);
      if (picked.has(WEEKDAYS[date.getUTCDay()])) dates.add(date.toISOString().slice(0, 10));
    }
  }
  return [...dates].sort();
}
/** Weekday names ("Mon", ...) found in a list of booking dates, in week order. */
export function bookingWeekdays(dates: string[]): string[] {
  const found = new Set(
    dates.filter(isIsoDay).map((d) => WEEKDAYS[new Date(`${d}T00:00:00Z`).getUTCDay()]),
  );
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].filter((w) => found.has(w as never));
}
/** Times on sale from today on. Past days keep times that were removed later. */
export function currentSlots(dates: { date: string; timeSlots?: string[] }[]): string[] {
  const today = todayInLaos();
  const next = dates.filter((d) => d.date >= today);
  return Array.from(new Set((next.length ? next : dates).flatMap((d) => d.timeSlots ?? [])));
}
const optionalLimit = (value: unknown): number | null =>
  value == null || value === "" || value === "unlimited" ? null : num(value) || null;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type FeEvent = any;

export function toEventPayload(e: FeEvent): Record<string, unknown> {
  const canonicalImage = (url: string) => e.mediaReferences?.[url] ?? url;
  const dateType = ["fixed", "flexible", "booking"].includes(e.dateType) ? e.dateType : "fixed";
  const bookingDates = dateType === "booking" ? expandBookingDays(e.bookingAvailableDays ?? []) : [];
  const calendarDates = (dateType === "booking" ? bookingDates :
    dateType === "flexible" ? (e.availableDates ?? []).map((d: FeEvent) => d.date) : [])
    .map(isoDay).filter(Boolean).sort();
  const sessions = dateType === "flexible" ? [...(e.availableDates ?? [])]
    .sort((a, b) => String(day(a.date)).localeCompare(String(day(b.date)))) : [];

  return {
    title: str(e.title) ?? "Untitled event",
    description: String(e.description ?? ""),
    category: toCategory(e.category),
    eventType: str(e.eventType),
    eventPrivacy: e.eventPrivacy === "private" ? "private" : "public",
    durationEn: str(e.durationEn),
    durationLo: str(e.durationLo),
    cancellationPolicy: str(e.cancellationPolicy) ?? null,
    attendeeMessage: str(e.attendeeMessage) ?? null,
    status: toStatus(e.status),

    dateType,
    startDate: calendarDates[0] ?? isoDay(e.date) ?? isoDay(e.startDate) ?? isoDay(e.bookingStartDate) ?? null,
    startTime: str(sessions[0]?.startTime) ?? (dateType === "booking" ? str(e.bookingTimeSlots?.[0]) : undefined) ?? str(e.time) ?? str(e.startTime) ?? null,
    endDate: calendarDates.at(-1) ?? isoDay(e.endDate) ?? isoDay(e.bookingEndDate) ?? null,
    endTime: str(sessions.at(-1)?.endTime) ?? str(e.endTime) ?? null,
    flexibleDateDesc: dateType === "flexible" ? str(e.flexibleDateDesc) ?? null : null,

    venueName: str(e.venue) ?? str(e.venueName) ?? null,
    addressText: str(e.addressText) ?? str(e.location) ?? str(e.streetAddress) ?? null,
    province: str(e.province),
    district: str(e.district),
    latitude: e.latitude === "" || e.latitude == null ? undefined : Number(e.latitude),
    longitude: e.longitude === "" || e.longitude == null ? undefined : Number(e.longitude),
    googleMapUrl: str(e.googleMapUrl) ?? str(e.googleMapsLink) ?? null,

    coverImageUrl: str(canonicalImage(e.image)) ?? null,
    galleryUrls: Array.isArray(e.exampleImages) ? e.exampleImages.map(canonicalImage) : undefined,
    languages: Array.isArray(e.languages) ? e.languages : undefined,

    hasSeating: !!e.hasSeating,
    zoneImageUrl: str(canonicalImage(e.zoneImage)) ?? null,
    allowReviews: e.allowReviews !== false,
    allowRefunds: !!e.allowRefunds,
    showRemainingTickets: e.showRemainingTickets !== false,
    enableCountdown: !!e.enableCountdown,
    requireEveryTicketInfo: !!e.requireEveryTicketInfo,
    buyerFields: Array.isArray(e.buyerFields) ? e.buyerFields : null,
    maxTicketsPerOrder: optionalLimit(e.maxTickets),

    privateDetails: {
      bankName: str(e.bankName) ?? null,
      accountNumber: str(e.accountNumber) ?? null,
      accountHolder: str(e.accountHolder) ?? null,
      onlinePlatform: str(e.onlinePlatform) ?? null,
      onlineMeetingUrl: str(e.onlineMeetingUrl) ?? null,
      onlinePasscode: str(e.onlinePasscode) ?? null,
      onlineInstructions: str(e.onlineInstructions) ?? null,
      bookingSlotCapacities: dateType === "booking" ? e.bookingSlotCapacities ?? {} : {},
      attendeeQuestions: (e.attendeeQuestions ?? []).filter((q: FeEvent) => str(q.label)),
      // Booking events have no sale dates: buyers may book any day in the rolling window.
      ticketSaleWindows: dateType === "booking" ? [] : (e.ticketTiers ?? []).filter((t: FeEvent) => t?.name).map((t: FeEvent) => ({
        saleStartDate: t.saleStartDate, saleEndDate: t.saleEndDate,
        saleStartTime: t.saleStartTime, saleEndTime: t.saleEndTime,
      })),
      organizerSocialLinks: {
        ...(typeof e.organizerSocialLinks === "object" ? withoutDisplayUrls(e.organizerSocialLinks) : {}),
        // The host shown on this event. Kept with the event, so what the form says is what
        // appears, and another event's host details never change this one.
        ...(e.organizer ? {
          eventOrganizerName: String(e.organizer),
          eventOrganizerBio: String(e.organizerInfo ?? ""),
          eventOrganizerLogo: str(canonicalImage(e.organizerLogo)) ?? "",
          eventOrganizerEmail: str(e.organizerEmail) ?? "",
          eventOrganizerPhone: str(e.organizerPhone) ?? str(e.organizerContact) ?? "",
        } : {}),
      },
    },

    organizer: e.organizer
      ? {
          name: String(e.organizer),
          description: String(e.organizerInfo ?? ""),
          contactEmail: str(e.organizerEmail) ?? null,
          contactPhone: str(e.organizerPhone) ?? str(e.organizerContact) ?? null,
          logoUrl: str(canonicalImage(e.organizerLogo)) ?? null,
        }
      : undefined,

    tiers: (e.ticketTiers ?? [])
      .filter((t: FeEvent) => t?.name)
      .map((t: FeEvent, index: number) => ({
        name: String(t.name),
        sortOrder: index,
        priceKip: num(t.price),
        // An empty quantity box means unlimited (null), never 0.
        quantityTotal: t.quantity === "unlimited" || (typeof t.quantity === "string" && t.quantity.trim() === "")
          ? null
          : t.quantity != null
          ? num(t.quantity)
          : t.available != null && Number.isFinite(Number(t.available))
          ? num(t.available) + num(t.sold)
          : null,
      })),

    dates: (dateType === "booking"
      ? bookingDates.map((date) => ({ date, timeSlots: e.bookingTimeSlots ?? [] }))
      : dateType === "flexible" ? e.availableDates ?? [] : [])
      .filter((d: FeEvent) => isoDay(d?.date))
      .map((d: FeEvent) => ({
        date: isoDay(d.date),
        startTime: str(d.startTime),
        endTime: str(d.endTime),
        timeSlots: Array.isArray(d.timeSlots) ? d.timeSlots : undefined,
      })),

    coupons: (e.coupons ?? [])
      .filter((c: FeEvent) => c?.code)
      .map((c: FeEvent) => ({
        code: String(c.code),
        discountType: c.discountType === "fixed" || c.type === "fixed" ? "fixed" : "percent",
        discountValue: num(c.discountValue ?? c.discount ?? c.percentage ?? c.amount ?? c.value),
        maxRedemptions: optionalLimit(c.maxUses ?? c.maxRedemptions),
        maxUsesPerUser: optionalLimit(c.maxUsesPerUser),
        maxDiscountAmount: optionalLimit(c.maxDiscountAmount),
        startsAt: boundary(c.validFrom ?? c.startsAt),
        expiresAt: boundary(c.validUntil ?? c.expiresAt, true),
        isActive: c.isActive !== false,
      })),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type BackendEvent = any;

/** Backend coupon row -> the page-facing coupon shape (dates shown in Laos time). */
export function fromBackendCoupon(c: BackendEvent) {
  const laosDate = (value?: string | null) =>
    value ? new Date(new Date(value).getTime() + 7 * 60 * 60_000).toISOString().slice(0, 10) : "";
  return {
    id: c.id,
    code: c.code,
    type: c.discountType === "fixed" ? "fixed" : "percentage",
    discount: c.discountValue,
    isActive: c.isActive,
    maxUses: c.maxRedemptions ?? "",
    maxUsesPerUser: c.maxUsesPerUser ?? "",
    maxDiscountAmount: c.maxDiscountAmount ?? "",
    validFrom: laosDate(c.startsAt),
    validUntil: laosDate(c.expiresAt),
  };
}

/** Drop the temporary display URLs that loading added; only the stored values are saved. */
export function withoutDisplayUrls(links: Record<string, any> | null | undefined): Record<string, any> {
  return Object.fromEntries(Object.entries(links ?? {}).filter(([key]) => !key.endsWith("Display")));
}

/** Backend `events` row (+ nested tiers/dates/coupons/organizer) -> the page-facing event shape. */
export function fromBackendEvent(e: BackendEvent): FeEvent {
  const mediaReferences: Record<string, string> = {};
  const remember = (ref: unknown, display: unknown) => {
    if (typeof ref === 'string' && ref.startsWith('storage://') && typeof display === 'string' && display) mediaReferences[display] = ref;
  };
  for (const key of ['coverImageUrl', 'zoneImageUrl']) remember(e[key], e[key + 'Display']);
  (e.galleryUrls ?? []).forEach((ref: string, i: number) => remember(ref, e.galleryUrlsDisplay?.[i]));
  const osl = (e.organizerSocialLinks ?? e.privateDetails?.organizerSocialLinks ?? {}) as Record<string, any>;
  remember(osl.eventOrganizerLogo, osl.eventOrganizerLogoDisplay);
  remember(e.organizer?.logoUrl, e.organizer?.logoUrlDisplay);

  // An empty value saved for this event means "none"; only a missing one uses the account's.
  const eventOrganizerName = osl.eventOrganizerName || e.organizer?.name || "";
  const eventOrganizerBio = osl.eventOrganizerBio ?? osl.eventOrganizerInfo ?? e.organizer?.description ?? "";
  const eventOrganizerLogo = osl.eventOrganizerLogo === undefined
    ? e.organizer?.logoUrlDisplay || e.organizer?.logoUrl || ""
    : osl.eventOrganizerLogo && (osl.eventOrganizerLogoDisplay || osl.eventOrganizerLogo);
  const eventOrganizerEmail = osl.eventOrganizerEmail ?? e.organizer?.contactEmail ?? "";
  const eventOrganizerPhone = osl.eventOrganizerPhone ?? e.organizer?.contactPhone ?? "";
  const availableDates = (e.dates ?? []).map((d: BackendEvent) => ({
    date: day(d.date) ?? "",
    startTime: d.startTime ?? "",
    endTime: d.endTime ?? "",
    timeSlots: d.timeSlots ?? [],
  }));

  const sortedDates = availableDates
    .map((d: any) => d.date)
    .filter(Boolean)
    .sort();

  const rawStartDate = day(e.startDate) || sortedDates[0] || day(e.date) || "";
  const rawEndDate = day(e.endDate) || sortedDates.at(-1) || day(e.endDate) || "";

  const venue = e.venueName ?? e.venue ?? "";
  const addressText = e.addressText ?? "";
  const province = e.province ?? "";
  const district = e.district ?? "";
  const resolvedLocation =
    formatLocationDisplay({ venue, addressText, province, district }, "lo") ||
    addressText ||
    venue ||
    province ||
    "";

  return {
    id: e.id,
    mediaReferences,
    legacyId: e.legacyId,
    slug: e.slug,
    title: e.title,
    description: e.description ?? "",
    category: e.category ?? "Other",
    eventType: e.eventType,
    eventPrivacy: e.eventPrivacy ?? "public",
    durationEn: e.durationEn ?? "",
    durationLo: e.durationLo ?? "",
    cancellationPolicy: e.cancellationPolicy ?? "",
    attendeeMessage: e.attendeeMessage ?? "",
    status: e.status,

    dateType: e.dateType,
    date: rawStartDate,
    startDate: rawStartDate,
    endDate: rawEndDate,
    bookingStartDate: rawStartDate,
    bookingEndDate: rawEndDate,
    time: e.startTime,
    endTime: e.endTime,
    flexibleDateDesc: e.flexibleDateDesc ?? "",
    availableDates,
    hasTimeSelection: availableDates.some((d: FeEvent) => !!d.startTime),
    timeSlots: Array.from(new Set(availableDates.flatMap((d: FeEvent) => d.timeSlots))),
    bookingAvailableDays:
      e.dateType === "booking"
        ? (Array.isArray(e.bookingAvailableDays) && e.bookingAvailableDays.length
            ? e.bookingAvailableDays
            : bookingWeekdays(sortedDates))
        : [],
    bookingTimeSlots:
      e.dateType === "booking" ? currentSlots(availableDates) : [],
    salesPaused: !!e.salesPausedAt,
    bookingClosures: e.dateType === "booking" ? e.bookingClosures ?? {} : {},
    bookingSlotCapacities:
      e.dateType === "booking"
        ? (e.bookingSlotCapacities ?? e.privateDetails?.bookingSlotCapacities ?? Object.fromEntries((e.dates ?? []).map((d: BackendEvent) => [d.date, d.capacity ?? 0])))
        : {},
    attendeeQuestions: e.attendeeQuestions ?? e.privateDetails?.attendeeQuestions ?? [],
    bankName: e.privateDetails?.bankName ?? "",
    accountNumber: e.privateDetails?.accountNumber ?? "",
    accountHolder: e.privateDetails?.accountHolder ?? "",
    onlinePlatform: e.privateDetails?.onlinePlatform ?? "",
    onlineMeetingUrl: e.privateDetails?.onlineMeetingUrl ?? "",
    onlinePasscode: e.privateDetails?.onlinePasscode ?? "",
    onlineInstructions: e.privateDetails?.onlineInstructions ?? "",
    organizerSocialLinks: osl,
    eventOrganizerName,
    eventOrganizerBio,
    eventOrganizerLogo,
    eventOrganizerEmail,
    eventOrganizerPhone,

    venue,
    location: resolvedLocation,
    addressText,
    province,
    district,
    latitude: e.latitude ?? undefined,
    longitude: e.longitude ?? undefined,
    googleMapUrl: e.googleMapUrl,

    image: e.coverImageUrlDisplay ?? e.coverImageUrl ?? "",
    exampleImages: e.galleryUrlsDisplay ?? e.galleryUrls ?? [],
    languages: e.languages ?? ["Lao", "English"],

    hasSeating: !!e.hasSeating,
    zoneImage: e.zoneImageUrlDisplay ?? e.zoneImageUrl,
    allowReviews: e.allowReviews !== false,
    allowRefunds: !!e.allowRefunds,
    showRemainingTickets: e.showRemainingTickets !== false,
    enableCountdown: !!e.enableCountdown,
    requireEveryTicketInfo: !!e.requireEveryTicketInfo,
    buyerFields: Array.isArray(e.buyerFields) ? e.buyerFields : null,
    maxTickets: e.maxTicketsPerOrder == null ? "unlimited" : String(e.maxTicketsPerOrder),

    organizer: eventOrganizerName,
    organizerInfo: eventOrganizerBio,
    organizerBio: eventOrganizerBio,
    organizerEmail: eventOrganizerEmail,
    organizerPhone: eventOrganizerPhone,
    organizerContact: eventOrganizerPhone,
    organizerLogo: eventOrganizerLogo,
    organizerId: e.organizerId,

    ticketTiers: (e.tiers ?? []).map((t: BackendEvent, index: number) => ({
      id: t.id,
      name: t.name,
      price: t.priceKip,
      available: t.quantityTotal == null ? Infinity : Math.max(t.quantityTotal - t.quantitySold, 0),
      quantity: t.quantityTotal == null ? "unlimited" : String(t.quantityTotal),
      description: t.description ?? `${t.name} Access`,
      sold: t.quantitySold ?? 0,
      ...((e.ticketSaleWindows ?? e.privateDetails?.ticketSaleWindows)?.[index] ?? {}),
    })),
    coupons: (e.coupons ?? []).map(fromBackendCoupon),

    createdAt: e.createdAt,
    views: e.viewsCount ?? 0,
  };
}
