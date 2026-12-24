import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, CheckCircle2, ChevronDown, Download, Loader2, Plus, Search, XCircle } from 'lucide-react';
import { shownTicketCode } from '../lib/ticketCode';
import { isBookedNow, todayInLaos } from '../lib/dateFormat';
import type { LaoEvent } from '../data/events';
import { api, type SlotRequest } from '../lib/api';
import SlotRequestPanel from './SlotRequestPanel';
import { Sheet } from './scanner/Sheet';

export interface BookingAttendee {
  id: string;
  ticketId: string;
  orderId?: string;
  eventId: string;
  attendeeName: string;
  email?: string;
  phone?: string;
  ticketType: string;
  tierId?: string;
  price?: string;
  unitPriceKip?: number;
  purchaseDate?: string;
  visitDate?: string;
  timeSlot?: string;
  isCheckedIn: boolean;
  checkedInTime?: string;
  staffLabel?: string;
  /** The guest's refund waits for approval: the ticket cannot be used. */
  refundWaiting?: boolean;
  customAnswers?: Record<string, unknown>;
}

export interface WalkinCreateInput {
  attendeeName: string;
  attendeePhone?: string | null;
  attendeeEmail?: string | null;
  selectedDate: string;
  selectedTime?: string | null;
  tierId?: string;
  quantity?: number;
  markCheckedIn?: boolean;
}

interface BookingDayManagementProps {
  event: LaoEvent;
  attendees: BookingAttendee[];
  /** Resolves to false when the ticket was already checked in. */
  onCheckInAttendee: (ticketCode: string, staffLabel?: string) => Promise<boolean | void>;
  onCreateWalkin: (input: WalkinCreateInput) => Promise<void> | void;
  onRescheduleAttendee?: (itemId: string, newDate: string, newTimeSlot: string) => Promise<void> | void;
  /** The guest list is still on its way. */
  loading?: boolean;
  lang: 'en' | 'lo';
}

interface DayOverride {
  isClosed?: boolean;
  notes?: string;
  slotOverrides?: Record<string, {
    isPaused?: boolean;
    extraCapacity?: number;
  }>;
}

const t = {
  en: {
    title: 'Bookings',
    byDay: 'By day',
    allGuests: 'All guests',
    today: 'Today',
    tomorrow: 'Tomorrow',
    otherDay: 'Other day',
    closed: 'Closed',
    noDay: 'Not a booking day',
    noDayText: 'This event does not take bookings on this day.',
    dayClosed: 'Booking is closed for this day',
    dayClosedText: 'No new bookings. Guests who already booked can still come.',
    closeDay: 'Close this day',
    openDay: 'Open this day',
    guests: 'Guests',
    arrived: 'Checked in',
    sales: 'Sales (Kip)',
    walkin: 'Walk-in guest',
    addTime: 'Time slot',
    search: 'Name, phone or ticket',
    download: 'Download Excel',
    booked: 'booked',
    full: 'Full',
    fewLeft: 'left',
    stopped: 'Stopped',
    noGuests: 'No guests at this time yet.',
    noMatch: 'No guest found.',
    noBookings: 'No bookings yet.',
    stopTime: 'Stop booking',
    startTime: 'Open booking',
    removeTime: 'Remove time',
    removeWaiting: 'Waiting for admin to remove this time',
    addWaiting: 'Waiting for admin approval',
    seeRequest: 'See request',
    noTime: 'Other time',
    checkin: 'Check in',
    refund: 'Refund requested',
    notToday: 'Check in on the booked day',
    move: 'Move',
    answers: 'Answers',
    past: 'Past days',
    showMore: 'Show more',
    cancel: 'Cancel',
    close: 'Close',
    checkinTitle: 'Check in this guest?',
    closeDayTitle: 'Close this day?',
    closeDayAsk: 'Nobody can book this day until you open it again. Guests who already booked keep their tickets.',
    stopTitle: 'Stop booking for this time?',
    stopAsk: 'Nobody can book this time on this day until you open it again. Guests who already booked keep their tickets.',
    removeTitle: 'Remove this time?',
    removeAsk: 'We ask an admin first. After approval, this time is removed from every day from today on.',
    sendRequest: 'Send request',
    name: 'Full name',
    phone: 'Phone number',
    email: 'Email (optional)',
    time: 'Time',
    ticket: 'Ticket',
    count: 'Number of guests',
    markNow: 'Check in now',
    addGuest: 'Add guest',
    moveTitle: 'Move booking',
    moveNote: 'The whole order moves to the new day, and the guest gets a message.',
    newDay: 'New day',
    newTime: 'New time',
    save: 'Move booking',
    loadError: 'Could not load closed days and times. Your settings are safe.',
    retry: 'Try again',
    loading: 'Loading guests…',
    failed: 'Something went wrong. Please try again.',
    walkinTag: 'Walk-in',
    closedNote: 'Booking is closed for this time. You can still add this guest.',
    overfull: (n: number, max: number) => `This time has ${max} ${max === 1 ? 'place' : 'places'} and ${n} booked. You can still add this guest.`,
    people: (n: number) => (n === 1 ? '1 guest' : `${n} guests`),
  },
  lo: {
    title: 'ການຈອງ',
    byDay: 'ລາຍວັນ',
    allGuests: 'ແຂກທັງໝົດ',
    today: 'ມື້ນີ້',
    tomorrow: 'ມື້ອື່ນ',
    otherDay: 'ວັນອື່ນ',
    closed: 'ປິດ',
    noDay: 'ບໍ່ແມ່ນວັນເປີດຈອງ',
    noDayText: 'ກິດຈະກຳນີ້ບໍ່ຮັບຈອງໃນວັນນີ້.',
    dayClosed: 'ປິດຮັບຈອງໃນວັນນີ້',
    dayClosedText: 'ບໍ່ຮັບການຈອງໃໝ່. ແຂກທີ່ຈອງແລ້ວຍັງມາໄດ້.',
    closeDay: 'ປິດຮັບຈອງວັນນີ້',
    openDay: 'ເປີດຮັບຈອງວັນນີ້',
    guests: 'ແຂກ',
    arrived: 'ເຊັກອິນແລ້ວ',
    sales: 'ຍອດຂາຍ (ກີບ)',
    walkin: 'ແຂກໜ້າງານ',
    addTime: 'ຮອບເວລາ',
    search: 'ຊື່, ເບີໂທ ຫຼື ລະຫັດປີ້',
    download: 'ດາວໂຫຼດ Excel',
    booked: 'ຈອງແລ້ວ',
    full: 'ເຕັມ',
    fewLeft: 'ບ່ອນວ່າງ',
    stopped: 'ຢຸດຮັບຈອງ',
    noGuests: 'ຮອບນີ້ຍັງບໍ່ມີແຂກ.',
    noMatch: 'ບໍ່ພົບແຂກ.',
    noBookings: 'ຍັງບໍ່ມີການຈອງ.',
    stopTime: 'ຢຸດຮັບຈອງ',
    startTime: 'ເປີດຮັບຈອງ',
    removeTime: 'ລຶບຮອບນີ້',
    removeWaiting: 'ລໍຖ້າແອັດມິນອະນຸມັດລຶບຮອບນີ້',
    addWaiting: 'ລໍຖ້າແອັດມິນອະນຸມັດ',
    seeRequest: 'ເບິ່ງຄຳຂໍ',
    noTime: 'ເວລາອື່ນ',
    checkin: 'ເຊັກອິນ',
    refund: 'ຂໍຄືນເງິນແລ້ວ',
    notToday: 'ເຊັກອິນໄດ້ໃນວັນຈອງເທົ່ານັ້ນ',
    move: 'ຍ້າຍ',
    answers: 'ຄຳຕອບ',
    past: 'ວັນທີ່ຜ່ານມາ',
    showMore: 'ເບິ່ງເພີ່ມ',
    cancel: 'ຍົກເລີກ',
    close: 'ປິດ',
    checkinTitle: 'ເຊັກອິນແຂກຄົນນີ້?',
    closeDayTitle: 'ປິດຮັບຈອງວັນນີ້?',
    closeDayAsk: 'ຈະບໍ່ມີໃຜຈອງວັນນີ້ໄດ້ ຈົນກວ່າທ່ານຈະເປີດຄືນ. ແຂກທີ່ຈອງແລ້ວຍັງໃຊ້ປີ້ໄດ້.',
    stopTitle: 'ຢຸດຮັບຈອງຮອບນີ້?',
    stopAsk: 'ຈະບໍ່ມີໃຜຈອງຮອບນີ້ໃນວັນນີ້ໄດ້ ຈົນກວ່າທ່ານຈະເປີດຄືນ. ແຂກທີ່ຈອງແລ້ວຍັງໃຊ້ປີ້ໄດ້.',
    removeTitle: 'ລຶບຮອບນີ້?',
    removeAsk: 'ຕ້ອງໃຫ້ແອັດມິນອະນຸມັດກ່ອນ. ຫຼັງອະນຸມັດ ຮອບນີ້ຈະຖືກລຶບອອກຈາກທຸກວັນ ຕັ້ງແຕ່ມື້ນີ້ເປັນຕົ້ນໄປ.',
    sendRequest: 'ສົ່ງຄຳຂໍ',
    name: 'ຊື່ ແລະ ນາມສະກຸນ',
    phone: 'ເບີໂທລະສັບ',
    email: 'ອີເມລ (ຖ້າມີ)',
    time: 'ເວລາ',
    ticket: 'ປີ້',
    count: 'ຈຳນວນແຂກ',
    markNow: 'ເຊັກອິນເລີຍ',
    addGuest: 'ເພີ່ມແຂກ',
    moveTitle: 'ຍ້າຍການຈອງ',
    moveNote: 'ທັງອໍເດີຈະຍ້າຍໄປວັນໃໝ່ ແລະ ແຂກຈະໄດ້ຮັບຂໍ້ຄວາມແຈ້ງ.',
    newDay: 'ວັນໃໝ່',
    newTime: 'ເວລາໃໝ່',
    save: 'ຍ້າຍການຈອງ',
    loadError: 'ໂຫຼດວັນ ແລະ ເວລາທີ່ປິດໄວ້ບໍ່ໄດ້. ການຕັ້ງຄ່າຂອງທ່ານຍັງຢູ່.',
    retry: 'ລອງໃໝ່',
    loading: 'ກຳລັງໂຫຼດລາຍຊື່ແຂກ…',
    failed: 'ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.',
    walkinTag: 'ໜ້າງານ',
    closedNote: 'ຮອບນີ້ປິດຮັບຈອງຢູ່. ທ່ານຍັງເພີ່ມແຂກຄົນນີ້ໄດ້.',
    overfull: (n: number, max: number) => `ຮອບນີ້ມີ ${max} ບ່ອນ ແລະ ຈອງແລ້ວ ${n}. ທ່ານຍັງເພີ່ມແຂກຄົນນີ້ໄດ້.`,
    people: (n: number) => `ແຂກ ${n} ຄົນ`,
  },
};

const LAO_MONTHS = [
  'ມັງກອນ', 'ກຸມພາ', 'ມີນາ', 'ເມສາ', 'ພຶດສະພາ', 'ມິຖຸນາ',
  'ກໍລະກົດ', 'ສິງຫາ', 'ກັນຍາ', 'ຕຸລາ', 'ພະຈິກ', 'ທັນວາ',
];
const LAO_DAYS = ['ອາທິດ', 'ຈັນ', 'ອັງຄານ', 'ພຸດ', 'ພະຫັດ', 'ສຸກ', 'ເສົາ'];
/** The guest's own answers; walk-in guests also carry two notes from the system. */
const answersOf = (a: BookingAttendee) =>
  Object.entries(a.customAnswers ?? {}).filter(([key]) => key !== 'booking_type' && key !== 'registered_by');
const EN_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Guests can book from today up to this many days ahead (the server decides). */
const WINDOW_DAYS = 30;
const PAGE = 30;

// Days are plain YYYY-MM-DD; reading them as UTC keeps them right on every device.
const utc = (day: string) => new Date(`${day}T00:00:00Z`);
const addDays = (day: string, n: number) =>
  new Date(utc(day).getTime() + n * 86_400_000).toISOString().slice(0, 10);

const field =
  'mt-1 h-12 w-full rounded-xl border border-gray-300 bg-white px-3.5 text-base font-medium text-adv-slate outline-none focus:border-adv-orange';
const primary =
  'flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-adv-slate px-4 text-[15px] font-bold text-white disabled:opacity-50 cursor-pointer';
const secondary =
  'flex min-h-12 w-full items-center justify-center rounded-xl border border-gray-300 px-4 text-[15px] font-semibold text-adv-slate cursor-pointer disabled:opacity-50';
const card =
  'rounded-2xl border border-gray-200 bg-white text-adv-slate shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-white sm:rounded-3xl';
const link =
  'inline-flex min-h-10 cursor-pointer items-center text-[13px] font-semibold text-gray-700 underline-offset-4 hover:underline disabled:opacity-50 dark:text-zinc-300';

interface Ask {
  title: string;
  subtitle: string;
  text: string;
  button: string;
  run: () => Promise<string | null>;
}

export default function BookingDayManagement({
  event,
  attendees,
  onCheckInAttendee,
  onCreateWalkin,
  onRescheduleAttendee,
  loading = false,
  lang,
}: BookingDayManagementProps) {
  const c = lang === 'lo' ? t.lo : t.en;
  const today = todayInLaos();
  const eventId = String(event.id);

  // An event that opens later starts on its first booking day.
  const firstDay = event.bookingStartDate?.slice(0, 10) ?? '';
  const [day, setDay] = useState(firstDay > today ? firstDay : today);
  const [view, setView] = useState<'day' | 'all'>('day');
  const [query, setQuery] = useState('');
  const [allShown, setAllShown] = useState(PAGE);
  // Times the organizer opened or closed by hand, as "day|time".
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null);
  const dateInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Closed days and stopped times. Saving replaces the whole list, so nothing may be saved
  // before the current list has arrived.
  const [overrides, setOverrides] = useState<Record<string, DayOverride> | null>(null);
  const [overridesFailed, setOverridesFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    setOverrides(null);
    setOverridesFailed(false);
    api
      .getBookingOverrides(eventId)
      .then((res) => {
        if (!active) return;
        if (res.ok) setOverrides((res.data?.overrides ?? {}) as Record<string, DayOverride>);
        else setOverridesFailed(true);
      })
      .catch(() => active && setOverridesFailed(true));
    return () => {
      active = false;
    };
  }, [eventId, reload]);

  const [slotRequest, setSlotRequest] = useState<SlotRequest | null>(null);
  useEffect(() => {
    let active = true;
    void api.getSlotRequest(eventId).then((res) => {
      if (active && res.ok) setSlotRequest(res.data?.request ?? null);
    });
    return () => {
      active = false;
    };
  }, [eventId]);
  const waitingSlots = slotRequest?.status === 'pending' ? slotRequest.slots : [];
  const waitingRemovals = slotRequest?.status === 'pending' ? slotRequest.removeSlots ?? [] : [];

  const [sheet, setSheet] = useState<'walkin' | 'slot' | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [checkin, setCheckin] = useState<BookingAttendee | null>(null);
  const [moving, setMoving] = useState<BookingAttendee | null>(null);
  const [answers, setAnswers] = useState<BookingAttendee | null>(null);
  const [busy, setBusy] = useState(false);
  // Shown inside the open sheet: a message on the page would be hidden behind it.
  const [error, setError] = useState<string | null>(null);

  const slots = event.bookingTimeSlots ?? [];
  /** The event's own row for a day. Past days can have other times than today. */
  const rowOf = (d: string) => event.availableDates?.find((row) => row.date === d);
  const lastRow = event.availableDates?.at(-1)?.date ?? '';
  const slotsOn = (d: string) => rowOf(d)?.timeSlots ?? slots;
  const daySlotsList = slotsOn(day);
  /** Places at a time, or null when there is no limit. */
  const capacityOf = (time: string) => event.bookingSlotCapacities?.[time] ?? null;
  const isLive = ['published', 'sold_out'].includes(String(event.status));

  const emptyWalkin = {
    name: '',
    phone: '',
    email: '',
    slot: daySlotsList[0] ?? '',
    tierId: event.ticketTiers?.[0]?.id ?? '',
    quantity: 1,
    checkIn: true,
  };
  const [walkin, setWalkin] = useState(emptyWalkin);
  const [moveDay, setMoveDay] = useState('');
  const [moveSlot, setMoveSlot] = useState('');

  const guests = useMemo(
    () => attendees.filter((a) => String(a.eventId) === eventId),
    [attendees, eventId],
  );
  const dayOf = (a: BookingAttendee) => (a.visitDate || a.purchaseDate || '').slice(0, 10);
  const countByDay = useMemo(() => {
    const map: Record<string, number> = {};
    for (const a of guests) map[dayOf(a)] = (map[dayOf(a)] ?? 0) + 1;
    return map;
  }, [guests]);
  const dayGuests = useMemo(() => guests.filter((a) => dayOf(a) === day), [guests, day]);

  const q = query.trim().toLowerCase();
  const matches = (a: BookingAttendee) =>
    !q ||
    [a.attendeeName, a.phone, a.phone?.replace(/\D/g, ''), a.ticketId, a.orderId, shownTicketCode(a.ticketId)].some(
      (value) => value?.toLowerCase().includes(q),
    );

  const runsOn = (d: string) => {
    if (d < firstDay) return false;
    if (d <= lastRow) return Boolean(rowOf(d));
    const days = event.bookingAvailableDays;
    if (!days?.length) return true;
    const short = EN_DAYS[utc(d).getUTCDay()];
    return days.some((name) => name.slice(0, 3).toLowerCase() === short.toLowerCase());
  };
  const isPast = day < today;
  const override = overrides?.[day] ?? {};
  const isClosed = Boolean(override.isClosed);
  const isBookingDay = runsOn(day);

  const weekday = (d: string) => (lang === 'lo' ? LAO_DAYS : EN_DAYS)[utc(d).getUTCDay()];
  const monthOf = (d: string) =>
    lang === 'lo'
      ? LAO_MONTHS[utc(d).getUTCMonth()]
      : utc(d).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
  const dayLabel = (d: string) => {
    const year = d.slice(0, 4) === today.slice(0, 4) ? '' : ` ${d.slice(0, 4)}`;
    const date = `${lang === 'lo' ? 'ວັນ' : ''}${weekday(d)} ${utc(d).getUTCDate()} ${monthOf(d)}${year}`;
    if (d === today) return `${c.today}, ${date}`;
    if (d === addDays(today, 1)) return `${c.tomorrow}, ${date}`;
    return date;
  };

  const strip = useMemo(() => Array.from({ length: WINDOW_DAYS }, (_, i) => addDays(today, i)), [today]);
  const inStrip = strip.includes(day);

  const bookedAt = (d: string, time: string) => guests.filter((a) => dayOf(a) === d && a.timeSlot === time).length;
  const slotRows = daySlotsList.map((time) => {
    const list = dayGuests.filter((a) => a.timeSlot === time);
    return { time, list, capacity: capacityOf(time), stopped: Boolean(override.slotOverrides?.[time]?.isPaused) };
  });
  // Guests whose time was removed later still come, so they stay on the page.
  const otherTimes = [...new Set(dayGuests.map((a) => a.timeSlot || ''))].filter((time) => !daySlotsList.includes(time)).sort();
  const firstWaiting = slotRows.find((s) => s.list.some((a) => !a.isCheckedIn))?.time;
  const isOpen = (time: string) => {
    if (q) return true;
    const byHand = toggled[`${day}|${time}`];
    return byHand ?? time === firstWaiting;
  };

  const arrived = dayGuests.filter((a) => a.isCheckedIn).length;
  // Walk-in guests pay the organizer directly, so they are not part of the sales here or above.
  const isWalkin = (a: BookingAttendee) => Boolean(a.orderId?.startsWith('WLK-'));
  const sales = dayGuests.reduce(
    (sum, a) => isWalkin(a) ? sum : sum + (a.unitPriceKip ?? (parseInt((a.price || '0').replace(/\D/g, ''), 10) || 0)),
    0,
  );

  /** Saves one day's settings. Returns an error text, or null when it worked. */
  const saveDay = async (change: DayOverride): Promise<string | null> => {
    if (!overrides) return c.loadError;
    const next = { ...overrides, [day]: { ...overrides[day], ...change } };
    setSaving(true);
    const res = await api.saveBookingOverrides(eventId, next as Record<string, unknown>);
    setSaving(false);
    if (!res.ok) return res.error || c.failed;
    setOverrides(next);
    return null;
  };
  const saveSlot = (time: string, isPaused: boolean) =>
    saveDay({
      slotOverrides: {
        ...override.slotOverrides,
        [time]: { ...override.slotOverrides?.[time], isPaused },
      },
    });
  const orToast = async (work: Promise<string | null>) => {
    const problem = await work;
    if (problem) setToast({ text: problem, bad: true });
  };
  const removeSlot = async (time: string): Promise<string | null> => {
    // A new request replaces the waiting one, so start from what the server has now.
    const now = await api.getSlotRequest(eventId);
    if (!now.ok) return now.error || c.failed;
    const waiting = now.data?.request?.status === 'pending' ? now.data.request : null;
    const removals = new Set([...(waiting?.removeSlots ?? []), time]);
    const res = await api.requestNewSlots(eventId, waiting?.slots ?? [], [...removals]);
    if (!res.ok || !res.data?.request) return res.error || c.failed;
    setSlotRequest(res.data.request);
    return null;
  };

  const open = (action: () => void) => {
    setError(null);
    action();
  };
  /** Runs a sheet's action; keeps the sheet open with the reason when it fails. */
  const submit = async (work: () => Promise<string | null | void>, close: () => void) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const problem = await work();
      if (problem) setError(problem);
      else close();
    } catch (err) {
      setError(err instanceof Error ? err.message : c.failed);
    } finally {
      setBusy(false);
    }
  };
  const closeIfIdle = (close: () => void) => () => {
    if (!busy) close();
  };

  const openWalkin = (slot?: string) =>
    open(() => {
      setWalkin({ ...emptyWalkin, slot: slot ?? emptyWalkin.slot });
      setSheet('walkin');
    });
  const openMove = (a: BookingAttendee) =>
    open(() => {
      const current = dayOf(a);
      setMoveDay(current >= today ? current : today);
      setMoveSlot(a.timeSlot && slots.includes(a.timeSlot) ? a.timeSlot : slots[0] ?? '');
      setMoving(a);
    });

  const handleExportXLSX = async (mode: 'day' | 'all') => {
    const listToExport = mode === 'day' ? dayGuests : guests;
    if (listToExport.length === 0) return;

    const data = listToExport.map((att, idx) => ({
      'No.': idx + 1,
      'Date': att.visitDate || att.purchaseDate?.split('T')[0] || '-',
      'Time Slot': att.timeSlot || 'General',
      'Guest Name': att.attendeeName,
      'Phone': att.phone || '-',
      'Email': att.email || '-',
      'Ticket Tier': att.ticketType,
      'Price': att.price || '-',
      'Ticket Code': att.ticketId,
      'Order ID': att.orderId || '-',
      'Check-in Status': att.isCheckedIn ? 'Checked In' : 'Pending',
      'Arrival Time': att.checkedInTime || '-',
      'Staff': att.staffLabel || '-'
    }));

    const headers = Object.keys(data[0]) as (keyof (typeof data)[number])[];
    const { downloadXlsx } = await import('../lib/xlsx');
    downloadXlsx(
      [headers, ...data.map((row) => headers.map((key) => row[key]))],
      `${event.title.replace(/\s+/g, '_')}_${mode === 'day' ? day : 'All_Bookings'}.xlsx`,
      mode === 'day' ? `Day_${day}` : 'All_Bookings',
    );
  };

  /** Adding or moving a guest is the organizer's choice, so a full or stopped time only warns. */
  const slotNote = (d: string, time: string, more: number, moved?: BookingAttendee) => {
    if (!d || !time) return null;
    const limit = capacityOf(time);
    const taken = bookedAt(d, time) - (moved && dayOf(moved) === d && moved.timeSlot === time ? 1 : 0);
    const text =
      limit !== null && taken + more > limit
        ? c.overfull(taken, limit)
        : overrides?.[d]?.isClosed || overrides?.[d]?.slotOverrides?.[time]?.isPaused
          ? c.closedNote
          : null;
    return text && <p className="rounded-xl bg-amber-50 px-3.5 py-3 text-sm font-semibold text-amber-800">{text}</p>;
  };
  const errorLine = error && (
    <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-3 text-sm font-semibold text-red-700">
      {error}
    </p>
  );

  const guestRow = (a: BookingAttendee, withTime = false) => {
    const hasAnswers = answersOf(a).length > 0;
    return (
      <li key={a.id} className="py-3">
        <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words text-[15px] font-bold leading-snug">{a.attendeeName}</p>
          <p className="mt-0.5 text-[13px] text-gray-600 dark:text-zinc-400">
            {withTime && a.timeSlot ? `${a.timeSlot} · ` : ''}
            {isWalkin(a) ? `${c.walkinTag} · ` : ''}
            {a.ticketType} · #{shownTicketCode(a.ticketId)}
          </p>
        </div>
        {a.isCheckedIn ? (
          <span className="flex shrink-0 items-center gap-1 pt-0.5 text-[13px] font-semibold text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {a.checkedInTime || c.arrived}
          </span>
        ) : a.refundWaiting ? (
          <span className="max-w-28 shrink-0 pt-0.5 text-right text-[13px] text-gray-600 dark:text-zinc-400">{c.refund}</span>
        ) : !a.visitDate || isBookedNow(a.visitDate.slice(0, 10), a.timeSlot) ? (
          <button
            type="button"
            onClick={() => open(() => setCheckin(a))}
            className="min-h-11 shrink-0 cursor-pointer rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800"
          >
            {c.checkin}
          </button>
        ) : null}
        </div>
        <div className="flex flex-wrap gap-x-4">
          {a.phone && (
            <a href={`tel:${a.phone.replace(/[^\d+]/g, '')}`} className={link}>
              {a.phone}
            </a>
          )}
          {hasAnswers && (
            <button type="button" onClick={() => setAnswers(a)} className={link}>
              {c.answers}
            </button>
          )}
          {!a.isCheckedIn && onRescheduleAttendee && (
            <button type="button" onClick={() => openMove(a)} className={link}>
              {c.move}
            </button>
          )}
        </div>
      </li>
    );
  };

  const slotBlock = (time: string, list: BookingAttendee[], info?: { capacity: number | null; stopped: boolean }) => {
    const shown = list.filter(matches);
    if (q && !shown.length) return null;
    const expanded = isOpen(time);
    const left = info && info.capacity !== null ? Math.max(0, info.capacity - list.length) : null;
    const removing = waitingRemovals.includes(time);
    const canChange = info && isLive && !isPast && isBookingDay;
    const state = !info
      ? null
      : info.stopped
        ? { text: c.stopped, tone: 'text-red-700 dark:text-red-400' }
        : left === 0
          ? { text: c.full, tone: 'text-red-700 dark:text-red-400' }
          : left !== null && list.length > 0 && left <= Math.ceil((list.length + left) * 0.3)
            ? {
                text: lang === 'lo' ? `ຍັງ ${left} ${c.fewLeft}` : `${left} ${c.fewLeft}`,
                tone: 'text-amber-700 dark:text-amber-400',
              }
            : null;
    return (
      <li key={time || 'none'} className="border-t border-gray-200 first:border-t-0 dark:border-zinc-800">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setToggled({ ...toggled, [`${day}|${time}`]: !expanded })}
          className="flex min-h-16 w-full cursor-pointer items-center gap-3 px-4 py-3 text-left sm:px-6"
        >
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline gap-x-2.5">
              <span className="text-[17px] font-bold">{time || c.noTime}</span>
              {state && <span className={`text-[13px] font-semibold ${state.tone}`}>{state.text}</span>}
            </span>
            {info?.capacity && (
              <span className="mt-1.5 block h-1.5 w-full max-w-56 overflow-hidden rounded-full bg-gray-200 dark:bg-zinc-800">
                <span
                  className={`block h-full rounded-full ${info.stopped ? 'bg-gray-400' : 'bg-adv-orange'}`}
                  style={{ width: `${Math.min(100, (list.length / info.capacity) * 100)}%` }}
                />
              </span>
            )}
          </span>
          <span className="shrink-0 text-right text-[13px] text-gray-600 dark:text-zinc-400">
            <span className="text-[17px] font-bold text-adv-slate dark:text-white">{list.length}</span>
            {info?.capacity ? `/${info.capacity}` : ''} {c.booked}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={`h-5 w-5 shrink-0 text-gray-500 transition-transform ${expanded ? 'rotate-180' : ''}`}
          />
        </button>
        {expanded && (
          <div className="px-4 pb-2 sm:px-6">
            {shown.length ? (
              <ul className="divide-y divide-gray-200 border-t border-gray-200 dark:divide-zinc-800 dark:border-zinc-800">
                {shown.map((a) => guestRow(a))}
              </ul>
            ) : (
              <p className="border-t border-gray-200 py-4 text-sm text-gray-600 dark:border-zinc-800 dark:text-zinc-400">
                {c.noGuests}
              </p>
            )}
            {canChange && !q && (
              <div className="flex flex-wrap items-center gap-x-5 border-t border-gray-200 pt-1 dark:border-zinc-800">
                {!isClosed &&
                  (info.stopped ? (
                    <button type="button" disabled={saving || !overrides} onClick={() => void orToast(saveSlot(time, false))} className={link}>
                      {c.startTime}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={saving || !overrides}
                      onClick={() =>
                        open(() =>
                          setAsk({
                            title: c.stopTitle,
                            subtitle: `${time} · ${dayLabel(day)}`,
                            text: c.stopAsk,
                            button: c.stopTime,
                            run: () => saveSlot(time, true),
                          }),
                        )
                      }
                      className={link}
                    >
                      {c.stopTime}
                    </button>
                  ))}
                {removing ? (
                  <span className="flex flex-wrap items-center gap-x-2 text-[13px] text-amber-700 dark:text-amber-400">
                    {c.removeWaiting}
                    <button type="button" onClick={() => setSheet('slot')} className={link}>
                      {c.seeRequest}
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      open(() =>
                        setAsk({
                          title: c.removeTitle,
                          subtitle: time,
                          text: c.removeAsk,
                          button: c.sendRequest,
                          run: () => removeSlot(time),
                        }),
                      )
                    }
                    className={link}
                  >
                    {c.removeTime}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </li>
    );
  };

  const searchBox = (
    <label className="relative block">
      <span className="sr-only">{c.search}</span>
      <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" aria-hidden="true" />
      <input
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setAllShown(PAGE);
        }}
        placeholder={c.search}
        className="h-11 w-full rounded-xl border border-gray-300 bg-white pl-10 pr-3 text-base outline-none placeholder:text-gray-500 focus:border-adv-orange dark:border-zinc-700 dark:bg-zinc-950 sm:text-sm"
      />
    </label>
  );
  const downloadButton = (mode: 'day' | 'all', count: number) =>
    count > 0 && (
      <button type="button" onClick={() => void handleExportXLSX(mode)} className={`${link} gap-1.5`}>
        <Download className="h-4 w-4" aria-hidden="true" />
        {c.download}
      </button>
    );

  // All guests: the next days first, then the days that are over, newest first.
  const allList = useMemo(() => {
    const byTime = (a: BookingAttendee, b: BookingAttendee) => (a.timeSlot || '').localeCompare(b.timeSlot || '');
    const next = guests.filter((a) => dayOf(a) >= today).sort((a, b) => dayOf(a).localeCompare(dayOf(b)) || byTime(a, b));
    const past = guests.filter((a) => dayOf(a) < today).sort((a, b) => dayOf(b).localeCompare(dayOf(a)) || byTime(a, b));
    return [...next, ...past];
  }, [guests, today]);
  const allMatches = allList.filter(matches);
  const allGroups: [string, BookingAttendee[]][] = [];
  for (const a of allMatches.slice(0, allShown)) {
    const last = allGroups[allGroups.length - 1];
    if (last?.[0] === dayOf(a)) last[1].push(a);
    else allGroups.push([dayOf(a), [a]]);
  }

  const daySlots = [
    ...slotRows.map((s) => slotBlock(s.time, s.list, s)),
    ...otherTimes.map((time) => slotBlock(time, dayGuests.filter((a) => (a.timeSlot || '') === time))),
  ].filter(Boolean);
  const newSlots = isPast ? [] : waitingSlots.filter((s) => !slots.includes(s.time));

  return (
    <section className="space-y-4">
      {toast && (
        <div
          role="status"
          className="fixed inset-x-4 top-24 z-50 mx-auto flex max-w-md items-center gap-2.5 rounded-2xl bg-zinc-900 p-4 text-sm font-semibold text-white shadow-2xl"
        >
          {toast.bad ? (
            <XCircle className="h-5 w-5 shrink-0 text-red-400" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
          )}
          {toast.text}
        </div>
      )}

      <div className={`${card} p-4 sm:p-6`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h4 className="text-lg font-bold">{c.title}</h4>
          <div className="flex w-full gap-1 rounded-xl bg-gray-100 p-1 dark:bg-zinc-950 sm:w-auto">
            {(['day', 'all'] as const).map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={view === id}
                onClick={() => setView(id)}
                className={`min-h-10 flex-1 cursor-pointer whitespace-nowrap rounded-lg px-4 text-sm font-semibold ${
                  view === id
                    ? 'bg-white text-adv-slate shadow-sm dark:bg-zinc-800 dark:text-white'
                    : 'text-gray-600 dark:text-zinc-400'
                }`}
              >
                {id === 'day' ? c.byDay : `${c.allGuests} (${guests.length})`}
              </button>
            ))}
          </div>
        </div>

        {view === 'day' && (
          <>
            <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:-mx-6 sm:px-6">
              <div className="relative shrink-0">
                <button
                  type="button"
                  aria-pressed={!inStrip}
                  onClick={() => {
                    try {
                      dateInput.current?.showPicker();
                    } catch {
                      dateInput.current?.focus();
                    }
                  }}
                  className={`flex h-[76px] w-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border text-xs font-semibold leading-tight ${
                    inStrip
                      ? 'border-gray-300 text-gray-700 dark:border-zinc-700 dark:text-zinc-300'
                      : 'border-adv-slate bg-adv-slate text-white dark:bg-white dark:text-adv-slate'
                  }`}
                >
                  <CalendarDays className="h-5 w-5" aria-hidden="true" />
                  {inStrip ? c.otherDay : `${utc(day).getUTCDate()} ${monthOf(day)}`}
                </button>
                <input
                  ref={dateInput}
                  type="date"
                  tabIndex={-1}
                  aria-label={c.otherDay}
                  value={day}
                  onChange={(e) => e.target.value && setDay(e.target.value)}
                  className="pointer-events-none absolute inset-0 -z-10 h-full w-full opacity-0"
                />
              </div>
              {strip.map((d) => {
                const count = countByDay[d] ?? 0;
                const off = overrides?.[d]?.isClosed || !runsOn(d);
                const selected = d === day;
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={selected}
                    aria-label={`${dayLabel(d)}, ${off ? c.closed : c.people(count)}`}
                    onClick={() => setDay(d)}
                    className={`flex h-[76px] w-16 shrink-0 cursor-pointer flex-col items-center justify-center rounded-2xl border ${
                      selected
                        ? 'border-adv-slate bg-adv-slate text-white dark:bg-white dark:text-adv-slate'
                        : off
                          ? 'border-gray-200 bg-gray-100 text-gray-500 dark:border-zinc-800 dark:bg-zinc-950'
                          : 'border-gray-300 dark:border-zinc-700'
                    }`}
                  >
                    <span className="text-xs font-medium">{d === today ? c.today : weekday(d)}</span>
                    <span className="text-lg font-bold leading-tight">
                      {utc(d).getUTCDate()}
                      {(d === today || utc(d).getUTCDate() === 1) && lang !== 'lo' && (
                        <span className="ml-0.5 text-xs font-medium">{monthOf(d)}</span>
                      )}
                    </span>
                    <span
                      className={`text-xs ${
                        selected ? 'font-semibold' : count && !off ? 'font-bold text-adv-orange' : 'text-gray-500'
                      }`}
                    >
                      {off ? (count ? `${count} · ${c.closed}` : c.closed) : count || '–'}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4">
              <p className="text-base font-bold">{dayLabel(day)}</p>
              {isLive && !isPast && isBookingDay && !isClosed && (
                <button
                  type="button"
                  disabled={saving || !overrides}
                  onClick={() =>
                    open(() =>
                      setAsk({
                        title: c.closeDayTitle,
                        subtitle: dayLabel(day),
                        text: c.closeDayAsk,
                        button: c.closeDay,
                        run: () => saveDay({ isClosed: true }),
                      }),
                    )
                  }
                  className={link}
                >
                  {c.closeDay}
                </button>
              )}
            </div>

            {overridesFailed && (
              <div role="alert" className="mt-2 flex flex-wrap items-center justify-between gap-x-3 rounded-xl bg-red-50 px-3.5 py-2 text-sm text-red-700">
                {c.loadError}
                <button type="button" onClick={() => setReload(reload + 1)} className="min-h-10 cursor-pointer font-bold underline">
                  {c.retry}
                </button>
              </div>
            )}
            {!isPast && (isClosed || !isBookingDay) && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-gray-100 px-3.5 py-3 dark:bg-zinc-950">
                <div className="min-w-0 flex-1 basis-52">
                  <p className="text-sm font-bold">{isBookingDay ? c.dayClosed : c.noDay}</p>
                  <p className="text-[13px] text-gray-600 dark:text-zinc-400">{isBookingDay ? c.dayClosedText : c.noDayText}</p>
                </div>
                {isBookingDay && isLive && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void orToast(saveDay({ isClosed: false }))}
                    className="min-h-11 shrink-0 cursor-pointer rounded-xl bg-adv-slate px-4 text-sm font-bold text-white disabled:opacity-50 dark:bg-white dark:text-adv-slate"
                  >
                    {c.openDay}
                  </button>
                )}
              </div>
            )}
            {override.notes && <p className="mt-2 text-sm text-gray-700 dark:text-zinc-300">{override.notes}</p>}

            <dl className="mt-3 grid grid-cols-3 divide-x divide-gray-200 border-t border-gray-200 pt-3 dark:divide-zinc-800 dark:border-zinc-800">
              {[
                [c.guests, dayGuests.length.toLocaleString()],
                [c.arrived, `${arrived}/${dayGuests.length}`],
                [c.sales, sales.toLocaleString()],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0 px-2 text-center">
                  <dt className="text-xs text-gray-600 dark:text-zinc-400">{label}</dt>
                  <dd className="mt-0.5 break-words text-[15px] font-bold sm:text-xl">{value}</dd>
                </div>
              ))}
            </dl>

            {!isPast && isLive && (
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => openWalkin()}
                  disabled={!daySlotsList.length}
                  className="flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-adv-slate px-2 text-sm font-bold text-white disabled:opacity-50 dark:bg-white dark:text-adv-slate"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {c.walkin}
                </button>
                <button
                  type="button"
                  onClick={() => setSheet('slot')}
                  className="flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-gray-300 px-2 text-sm font-semibold dark:border-zinc-700"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {c.addTime}
                </button>
              </div>
            )}
          </>
        )}
        {view === 'all' && guests.length > 0 && <div className="mt-4">{searchBox}</div>}
      </div>

      {loading ? (
        <div className={`${card} flex items-center justify-center gap-2 p-8 text-sm text-gray-600 dark:text-zinc-400`}>
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          {c.loading}
        </div>
      ) : view === 'day' ? (
        <div className={`${card} overflow-hidden`}>
          {dayGuests.length > 5 && <div className="border-b border-gray-200 p-4 dark:border-zinc-800 sm:px-6">{searchBox}</div>}
          {daySlots.length ? (
            <ul>{daySlots}</ul>
          ) : (
            <p className="p-6 text-center text-sm text-gray-600 dark:text-zinc-400">{q ? c.noMatch : c.noBookings}</p>
          )}
          {!q &&
            newSlots.map((s) => (
              <div key={s.time} className="flex items-center justify-between gap-3 border-t border-gray-200 px-4 py-3 dark:border-zinc-800 sm:px-6">
                <div>
                  <p className="text-[17px] font-bold text-gray-500">{s.time}</p>
                  <p className="text-[13px] text-amber-700 dark:text-amber-400">{c.addWaiting}</p>
                </div>
                <button type="button" onClick={() => setSheet('slot')} className={link}>
                  {c.seeRequest}
                </button>
              </div>
            ))}
          {dayGuests.length > 0 && (
            <div className="flex justify-center border-t border-gray-200 py-1 dark:border-zinc-800">{downloadButton('day', dayGuests.length)}</div>
          )}
        </div>
      ) : (
        <div className={`${card} px-4 py-2 sm:px-6`}>
          {allGroups.length === 0 && (
            <p className="p-6 text-center text-sm text-gray-600 dark:text-zinc-400">{q ? c.noMatch : c.noBookings}</p>
          )}
          {allGroups.map(([d, list], i) => (
            <div key={d}>
              {d < today && (i === 0 || allGroups[i - 1][0] >= today) && (
                <p className="mt-4 border-t border-gray-200 pt-4 text-sm font-semibold text-gray-600 dark:border-zinc-800 dark:text-zinc-400">
                  {c.past}
                </p>
              )}
              <h5 className="pt-3 text-[15px] font-bold">{d ? dayLabel(d) : '–'}</h5>
              <ul className="divide-y divide-gray-200 dark:divide-zinc-800">{list.map((a) => guestRow(a, true))}</ul>
            </div>
          ))}
          <div className="flex flex-wrap items-center justify-center gap-x-6 border-t border-gray-200 pt-1 empty:hidden dark:border-zinc-800">
            {allMatches.length > allShown && (
              <button type="button" onClick={() => setAllShown(allShown + PAGE)} className={link}>
                {c.showMore} ({allMatches.length - allShown})
              </button>
            )}
            {downloadButton('all', guests.length)}
          </div>
        </div>
      )}

      {sheet === 'slot' && (
        <Sheet title={lang === 'lo' ? 'ເພີ່ມຮອບເວລາ' : 'Add a time slot'} closeLabel={c.close} atTop onClose={() => setSheet(null)}>
          <SlotRequestPanel
            eventId={eventId}
            currentSlots={slots}
            defaultCapacity={capacityOf(slots.at(-1) ?? '') ?? 10}
            lang={lang}
            onChange={setSlotRequest}
            onSent={() => {
              setSheet(null);
              setToast({ text: lang === 'lo' ? 'ສົ່ງແລ້ວ. ລໍຖ້າແອັດມິນອະນຸມັດ.' : 'Sent. Waiting for admin approval.' });
            }}
          />
        </Sheet>
      )}

      {sheet === 'walkin' && (
        <Sheet title={c.walkin} subtitle={dayLabel(day)} closeLabel={c.close} atTop onClose={closeIfIdle(() => setSheet(null))}>
          <form
            className="space-y-4 pb-1"
            onSubmit={(e: React.FormEvent) => {
              e.preventDefault();
              void submit(
                async () => {
                  await onCreateWalkin({
                    attendeeName: walkin.name.trim(),
                    attendeePhone: walkin.phone.trim() || null,
                    attendeeEmail: walkin.email.trim() || null,
                    selectedDate: day,
                    selectedTime: walkin.slot || null,
                    tierId: walkin.tierId || event.ticketTiers?.[0]?.id,
                    quantity: Math.max(1, Math.min(20, Number(walkin.quantity) || 1)),
                    markCheckedIn: walkin.checkIn && day === today,
                  });
                  setToggled({ ...toggled, [`${day}|${walkin.slot}`]: true });
                  setToast({ text: lang === 'lo' ? `ເພີ່ມ ${walkin.name.trim()} ແລ້ວ` : `${walkin.name.trim()} added` });
                },
                () => setSheet(null),
              );
            }}
          >
            <label className="block text-sm font-semibold">
              {c.name}
              <input data-focus required pattern=".*\S.*" value={walkin.name} onChange={(e) => setWalkin({ ...walkin, name: e.target.value })} className={field} />
            </label>
            <label className="block text-sm font-semibold">
              {c.phone}
              <input type="tel" required value={walkin.phone} onChange={(e) => setWalkin({ ...walkin, phone: e.target.value })} className={field} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm font-semibold">
                {c.time}
                <select value={walkin.slot} onChange={(e) => setWalkin({ ...walkin, slot: e.target.value })} className={field}>
                  {daySlotsList.map((time) => (
                    <option key={time} value={time}>{time}</option>
                  ))}
                </select>
              </label>
              <label className="block text-sm font-semibold">
                {c.count}
                <input
                  type="number"
                  inputMode="numeric"
                  required
                  min={1}
                  max={20}
                  value={walkin.quantity || ''}
                  onChange={(e) => setWalkin({ ...walkin, quantity: Number(e.target.value) })}
                  className={field}
                />
              </label>
            </div>
            {(event.ticketTiers?.length ?? 0) > 1 && (
              <label className="block text-sm font-semibold">
                {c.ticket}
                <select value={walkin.tierId} onChange={(e) => setWalkin({ ...walkin, tierId: e.target.value })} className={field}>
                  {event.ticketTiers?.map((tier) => (
                    <option key={tier.id} value={tier.id}>
                      {tier.name} · {(Number(tier.price) || 0).toLocaleString()} {lang === 'lo' ? 'ກີບ' : 'Kip'}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="block text-sm font-semibold">
              {c.email}
              <input type="email" value={walkin.email} onChange={(e) => setWalkin({ ...walkin, email: e.target.value })} className={field} />
            </label>
            {day === today && (
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px] font-semibold">
                <input
                  type="checkbox"
                  checked={walkin.checkIn}
                  onChange={(e) => setWalkin({ ...walkin, checkIn: e.target.checked })}
                  className="h-5 w-5 accent-adv-orange"
                />
                {c.markNow}
              </label>
            )}
            {slotNote(day, walkin.slot, Number(walkin.quantity) || 1)}
            {errorLine}
            <button type="submit" disabled={busy} className={primary}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {c.addGuest}
            </button>
          </form>
        </Sheet>
      )}

      {ask && (
        <Sheet title={ask.title} subtitle={ask.subtitle} closeLabel={c.close} onClose={closeIfIdle(() => setAsk(null))}>
          <div className="space-y-4">
            <p className="text-[15px] leading-relaxed text-gray-700">{ask.text}</p>
            {errorLine}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" data-focus disabled={busy} onClick={() => setAsk(null)} className={secondary}>
                {c.cancel}
              </button>
              <button type="button" disabled={busy} onClick={() => void submit(ask.run, () => setAsk(null))} className={primary}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {ask.button}
              </button>
            </div>
          </div>
        </Sheet>
      )}

      {checkin && (
        <Sheet title={c.checkinTitle} closeLabel={c.close} onClose={closeIfIdle(() => setCheckin(null))}>
          <div className="space-y-4">
            <div className="rounded-2xl bg-gray-100 p-4">
              <p className="break-words text-xl font-bold">{checkin.attendeeName}</p>
              <p className="mt-1 text-[15px] text-gray-700">
                {[checkin.timeSlot, checkin.ticketType, `#${shownTicketCode(checkin.ticketId)}`].filter(Boolean).join(' · ')}
              </p>
            </div>
            {errorLine}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => setCheckin(null)} className={secondary}>
                {c.cancel}
              </button>
              <button
                type="button"
                data-focus
                disabled={busy}
                onClick={() =>
                  void submit(
                    async () => {
                      const isNew = await onCheckInAttendee(checkin.ticketId || checkin.id, 'Manage Event Desk');
                      if (isNew !== false)
                        setToast({ text: lang === 'lo' ? `ເຊັກອິນ ${checkin.attendeeName} ແລ້ວ` : `${checkin.attendeeName} checked in` });
                    },
                    () => setCheckin(null),
                  )
                }
                className={`${primary} !bg-emerald-700`}
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {c.checkin}
              </button>
            </div>
          </div>
        </Sheet>
      )}

      {moving && (
        <Sheet title={c.moveTitle} subtitle={moving.attendeeName} closeLabel={c.close} atTop onClose={closeIfIdle(() => setMoving(null))}>
          <form
            className="space-y-4 pb-1"
            onSubmit={(e: React.FormEvent) => {
              e.preventDefault();
              void submit(
                async () => {
                  await onRescheduleAttendee?.(moving.id, moveDay, moveSlot);
                  setToast({
                    text: lang === 'lo' ? `ຍ້າຍໄປ ${dayLabel(moveDay)} ແລ້ວ` : `Moved to ${dayLabel(moveDay)}`,
                  });
                },
                () => setMoving(null),
              );
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <label className="block min-w-0 text-sm font-semibold">
                {c.newDay}
                <input type="date" required min={today} value={moveDay} onChange={(e) => setMoveDay(e.target.value)} className={field} />
              </label>
              <label className="block min-w-0 text-sm font-semibold">
                {c.newTime}
                <select value={moveSlot} onChange={(e) => setMoveSlot(e.target.value)} className={field}>
                  {slots.map((time) => (
                    <option key={time} value={time}>{time}</option>
                  ))}
                </select>
              </label>
            </div>
            <p className="text-sm text-gray-600">{c.moveNote}</p>
            {slotNote(moveDay, moveSlot, 1, moving)}
            {errorLine}
            <button type="submit" disabled={busy || !moveDay} className={primary}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {c.save}
            </button>
          </form>
        </Sheet>
      )}

      {answers && (
        <Sheet title={c.answers} subtitle={answers.attendeeName} closeLabel={c.close} onClose={() => setAnswers(null)}>
          <dl className="divide-y divide-gray-200">
            {answersOf(answers).map(([key, value]) => {
              const question = (event.attendeeQuestions as { id?: string; label?: string; title?: string }[] | undefined)?.find(
                (item) => item.id === key || item.label === key || item.title === key,
              );
              const shown = Array.isArray(value)
                ? value.join(', ')
                : typeof value === 'boolean'
                  ? lang === 'lo' ? (value ? 'ແມ່ນ' : 'ບໍ່') : value ? 'Yes' : 'No'
                  : String(value ?? '');
              return (
                <div key={key} className="py-3">
                  <dt className="text-[13px] text-gray-600">{question?.label || question?.title || key}</dt>
                  <dd className="mt-0.5 break-words text-base font-semibold">{shown || '–'}</dd>
                </div>
              );
            })}
          </dl>
        </Sheet>
      )}
    </section>
  );
}
