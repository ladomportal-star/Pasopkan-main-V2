import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Camera,
  Flashlight,
  FlashlightOff,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Ticket as TicketIcon,
  Calendar,
  MapPin,
  Clock,
  Search,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  QrCode,
  Users,
  UserCheck,
  X,
  Eye,
  CheckSquare,
} from 'lucide-react';
import { LaoEvent } from '../data/events';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { api, type BackendCheckIn, type ScannerEvent } from '../lib/api';
import { fromBackendEvent } from '../lib/eventPayload';
import { formatEventDateDDMMYYYY, todayInLaos } from '../lib/dateFormat';
import SEO from '../components/SEO';

import { hasAccountSession } from '../lib/authAccess';
import { fromStaffKey, inChatAppBrowser, savedStaffPass, scannerPath, toStaffKey } from '../lib/staffLink';
import { playScanSound, unlockScanSound } from '../lib/scanSound';
import { safeStorage } from '../lib/storage';
import { cameraConstraints } from '../lib/cameraConstraints';

const LazyScanner = React.lazy(
  () =>
    import('../lib/qrScanner')
      .then((module) => ({ default: module.Scanner }))
      .catch((err) => {
        console.error('Failed to dynamically import react-qr-scanner:', err);
        return {
          default: () => (
            <div className="absolute inset-0 bg-zinc-900 flex flex-col items-center justify-center p-6 text-center z-20">
              <div className="w-16 h-16 rounded-3xl bg-red-500/10 text-red-500 shrink-0 flex items-center justify-center mb-4 border border-red-500/20">
                <AlertCircle className="w-8 h-8" />
              </div>
              <h4 className="text-lg font-black text-white uppercase tracking-tight mb-2">
                Scanner Camera Unavailable
              </h4>
              <p className="text-zinc-400 mb-6 font-bold text-xs leading-relaxed max-w-xs">
                Camera scanner requires HTTPS or camera permissions in browser.
              </p>
            </div>
          ),
        };
      }) as Promise<{ default: React.ComponentType<any> }>,
);

const formatTimeToHHMM = (timeStr?: string | null, timestamp?: number): string => {
  if (!timeStr && !timestamp) return '';
  if (timeStr) {
    const d = new Date(timeStr);
    if (!isNaN(d.getTime())) {
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
    const match = timeStr.match(/(\d{1,2}):(\d{2})(?::\d{2})?/);
    if (match) {
      return `${match[1].padStart(2, '0')}:${match[2]}`;
    }
  }
  if (timestamp) {
    const d = new Date(timestamp);
    if (!isNaN(d.getTime())) {
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
  }
  return timeStr || '';
};

// Fast mode: how long the green result stays, and how long the ticket still held in front of
// the camera is ignored so its own guest is not reported as "already checked in".
const FAST_RESULT_MS = 1800;
const FAST_SAME_TICKET_MS = 6000;

type TicketProblem = 'unknown' | 'otherEvent' | 'unpaid' | 'cancelled';


const translations = {
  en: {
    staffPortal: 'Staff Entry & Ticket Verification',
    scanTitle: 'Scan Ticket QR Code',
    scanDesc: 'Point staff camera at attendee ticket QR code or enter ticket code manually below.',
    manualTitle: 'Manual Ticket Verification',
    enterCodePlaceholder: 'Enter ticket code (e.g., PSK-123456789012-1)',
    verifyBtn: 'Verify Code',
    validTicket: 'VALID TICKET - UNCHECKED',
    alreadyScanned: 'ALREADY CHECKED IN',
    invalidTicket: 'INVALID OR UNKNOWN TICKET',
    confirmCheckIn: 'Confirm Entry',
    letIn: 'LET IN',
    letInReason: 'Valid ticket. Tap confirm first.',
    stop: 'STOP',
    usedReason: 'This ticket was already used.',
    cancelledReason: 'Cancelled ticket. Do not let in.',
    wrongDay: 'WRONG DAY',
    wrongDayReason: 'Do not let in. Only the organizer can change the day.',
    tooEarlyReason: 'Do not let in. Check-in opens on the event day.',
    checkInSuccess: 'Attendee Checked In Successfully!',
    attendeeName: 'Attendee Name',
    contactEmail: 'Contact Email',
    ticketTier: 'Ticket Tier',
    seatZone: 'Zone / Seat',
    purchasePrice: 'Ticket Price',
    eventInfo: 'Event Info',
    recentCheckins: 'Staff Verified Attendees List',
    noCheckins: 'No check-ins recorded yet by staff.',
    totalCheckedIn: 'Total Checked In',
    capacity: 'Capacity',
    gateStaff: 'Gate Staff',
    searchAttendee: 'Search Name, Phone, Ticket ID...',
    resetScan: 'Scan Next Ticket',
    backToHome: 'Back to Home',
    openCamera: 'Open Camera to Scan',
    closeCamera: 'Turn Off Camera',
    cameraInactiveDesc: 'Click the button below to turn on the camera for QR code scanning.',
    viewAnswers: 'View Answers',
    checkedIn: 'Checked In',
    questionnaireAnswers: 'Questionnaire Answers',
    close: 'Close',
    time: 'Time',
    phone: 'Phone',
    email: 'Email',
  },
  lo: {
    staffPortal: 'ລະບົບກວດສອບປີ້ ແລະ ເຊັກອິນສຳລັບພະນັກງານ',
    scanTitle: 'ສະແກນ QR Code ຂອງປີ້',
    scanDesc: 'ສ່ອງກ້ອງໃສ່ QR Code ຂອງປີ້ ຫຼື ປ້ອນລະຫັດປີ້ດ້ວຍຕົນເອງຢູ່ດ້ານລຸ່ມ.',
    manualTitle: 'ກວດສອບປີ້ດ້ວຍຕົນເອງ',
    enterCodePlaceholder: 'ປ້ອນລະຫັດປີ້ (ເຊັ່ນ: PSK-123456789012-1)',
    verifyBtn: 'ກວດສອບລະຫັດ',
    validTicket: 'ປີ້ຖືກຕ້ອງ - ຍັງບໍ່ທັນເຊັກອິນ',
    alreadyScanned: 'ເຊັກອິນແລ້ວ',
    invalidTicket: 'ປີ້ບໍ່ຖືກຕ້ອງ ຫຼື ບໍ່ພົບໃນລະບົບ',
    confirmCheckIn: 'ຢືນຢັນການເຂົ້າ',
    letIn: 'ໃຫ້ເຂົ້າ',
    letInReason: 'ປີ້ຖືກຕ້ອງ. ກົດຢືນຢັນກ່ອນ.',
    stop: 'ຢຸດ',
    usedReason: 'ປີ້ນີ້ຖືກໃຊ້ແລ້ວ.',
    cancelledReason: 'ປີ້ຖືກຍົກເລີກແລ້ວ. ຫ້າມໃຫ້ເຂົ້າ.',
    wrongDay: 'ຜິດວັນ',
    wrongDayReason: 'ຫ້າມໃຫ້ເຂົ້າ. ມີແຕ່ຜູ້ຈັດງານທີ່ປ່ຽນວັນໄດ້.',
    tooEarlyReason: 'ຫ້າມໃຫ້ເຂົ້າ. ເຊັກອິນໄດ້ໃນວັນງານ.',
    checkInSuccess: 'ເຊັກອິນຜູ້ເຂົ້າຮ່ວມສຳເລັດແລ້ວ!',
    attendeeName: 'ຊື່ຜູ້ເຂົ້າຮ່ວມ',
    contactEmail: 'ອີເມວຕິດຕໍ່',
    ticketTier: 'ປະເພດປີ້',
    seatZone: 'ເຂດ / ບ່ອນນັ່ງ',
    purchasePrice: 'ລາຄາປີ້',
    eventInfo: 'ຂໍ້ມູນກິດຈະກຳ',
    recentCheckins: 'ລາຍຊື່ຜູ້ເຂົ້າຮ່ວມທີ່ກວດສອບແລ້ວ',
    noCheckins: 'ຍັງບໍ່ມີຂໍ້ມູນການເຊັກອິນເທື່ອ.',
    totalCheckedIn: 'ເຊັກອິນແລ້ວທັງໝົດ',
    capacity: 'ຄວາມຈຸ',
    gateStaff: 'ພະນັກງານປະຕູ',
    searchAttendee: 'ຄົ້ນຫາຕາມຊື່, ເບີໂທ, ລະຫັດປີ້...',
    resetScan: 'ສະແກນປີ້ຖັດໄປ',
    backToHome: 'ກັບຄືນໜ້າຫຼັກ',
    openCamera: 'ເປີດກ້ອງເພື່ອສະແກນ',
    closeCamera: 'ປິດກ້ອງ',
    cameraInactiveDesc: 'ກົດປຸ່ມດ້ານລຸ່ມເພື່ອເປີດກ້ອງຖ່າຍຮູບສຳລັບສະແກນ QR Code.',
    viewAnswers: 'ເບິ່ງຄຳຕອບ',
    checkedIn: 'ເຊັກອິນແລ້ວ',
    questionnaireAnswers: 'ຄຳຕອບແບບສອບຖາມ',
    close: 'ປິດ',
    time: 'ເວລາ',
    phone: 'ເບີໂທລະສັບ',
    email: 'ອີເມວ',
  },
};

export default function StaffScanner() {
  const [searchParams] = useSearchParams();
  const { eventRef } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { lang, toggleLanguage } = useLanguage();
  const { theme } = useTheme();
  const { user, token, loading: accountLoading } = useAuth();
  // A staff link is a pass of its own: it works with no account and wins over a signed-in one.
  const [pass] = useState(() => {
    const key = searchParams.get('k');
    const linked = key ? fromStaffKey(key) : searchParams.get('staff');
    const ref = eventRef || searchParams.get('eventId') || '';
    return { id: linked || (key ? null : savedStaffPass.get(ref)), broken: Boolean(key) && !linked, ref };
  });
  const usesLink = Boolean(pass.id) || pass.broken;
  const signedIn = hasAccountSession(user, token);
  const authLoading = !usesLink && accountLoading;
  const canScan = usesLink || signedIn;
  const auth = useMemo(
    () => (pass.id ? { token: null, staffKey: pass.id } : { token }),
    [pass.id, pass.id ? null : token],
  );
  const t = translations[lang] as unknown as Record<string, string>;


  const [scannerEvents, setScannerEvents] = useState<ScannerEvent[]>([]);
  const [eventId, setEventId] = useState<string>('');
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState(false);
  const [eventsAttempt, setEventsAttempt] = useState(0);
  // Why the scanner did not open: each staff link is for one event.
  const [linkProblem, setLinkProblem] = useState<'noAccess' | 'removed' | 'noEvent' | null>(null);
  const staffLabel =
    scannerEvents.find((ev) => ev.id === eventId)?.gateLabel ||
    searchParams.get('staffLabel') ||
    searchParams.get('gate') ||
    (lang === 'lo' ? 'ປະຕູທາງເຂົ້າ' : 'Entrance');

  const emptyEvent = useMemo(
    () =>
      ({
        id: eventId,
        title: '',
        date: '',
        time: '',
        location: '',
        venue: '',
        image: '',
        category: 'Other',
        description: '',
        ticketTiers: [],
      }) as unknown as LaoEvent,
    [eventId],
  );
  const [selectedEvent, setSelectedEvent] = useState<LaoEvent>(emptyEvent);

  useEffect(() => {
    if (authLoading || !canScan) {
      setEventsLoading(false);
      return;
    }
    let active = true;
    setEventsLoading(true);
    const load = async () => {
      setEventsError(false);
      setLinkProblem(null);
      if (pass.broken) return setLinkProblem('removed');
      const requested = pass.ref;
      const res = await api.listScannerEvents(requested || undefined, auth);
      if (!active) return;
      if (res.status === 410) {
        savedStaffPass.remove(pass.ref);
        setEventId('');
        return setLinkProblem('removed');
      }
      if (!res.ok) return setEventsError(true);
      const allowed = res.data?.events ?? [];
      // One scanner is for one event. Never pick one: staff would scan at the wrong gate.
      const match = requested || allowed.length === 1 ? allowed[0] : undefined;
      setScannerEvents(match ? [match] : []);
      setEventId(match?.id ?? '');
      if (match) {
        if (pass.id) savedStaffPass.set(match.slug || match.id, pass.id);
        // Show only the event name. This also keeps the private key out of the address bar.
        const address =
          scannerPath(match) + (pass.id && inChatAppBrowser() ? `?k=${toStaffKey(pass.id)}` : '');
        if (address !== location.pathname + location.search) navigate(address, { replace: true });
      }
      if (!match) setLinkProblem(!requested && allowed.length > 1 ? 'noEvent' : 'noAccess');
    };
    load()
      .finally(() => {
        if (active) setEventsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, canScan, usesLink ? null : user?.id, auth, eventsAttempt]);

  useEffect(() => {
    if (!eventId) {
      setSelectedEvent(emptyEvent);
      return;
    }
    let cancelled = false;
    api.getEvent(eventId, { token: auth.token }).then((res) => {
      if (cancelled) return;
      if (res.data?.event) {
        const event = fromBackendEvent(res.data.event);
        const summary = scannerEvents.find((item) => item.id === eventId);
        // Scanner event summaries include the venue even when the full event
        // response omits it, so preserve that real API value for the header.
        if (!event.venue && summary?.venueName) {
          event.venue = summary.venueName;
        }
        if (!event.location && summary?.venueName) {
          event.location = summary.venueName;
        }
        setSelectedEvent(event);
      } else {
        const summary = scannerEvents.find((ev) => ev.id === eventId);
        if (summary) {
          setSelectedEvent({
            ...emptyEvent,
            id: summary.id,
            title: summary.title,
            date: summary.startDate ? summary.startDate.slice(0, 10) : '',
            location: summary.venueName || '',
            venue: summary.venueName || '',
          });
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [eventId, auth, scannerEvents, emptyEvent]);

  const totalCapacity = useMemo(() => {
    if (selectedEvent.ticketTiers && selectedEvent.ticketTiers.length > 0) {
      const sumTiers = selectedEvent.ticketTiers.reduce((sum, tier) => {
        const qty =
          (tier as { quantity?: string | number }).quantity !== 'unlimited' &&
          (tier as { quantity?: string | number }).quantity != null &&
          (tier as { quantity?: string | number }).quantity !== ''
            ? Number((tier as { quantity?: string | number }).quantity) || 0
            : Number.isFinite(Number(tier.available))
              ? Number(tier.available) + (Number((tier as { sold?: number }).sold) || 0)
              : 0;
        return sum + qty;
      }, 0);
      if (sumTiers > 0) return sumTiers;
    }
    if (selectedEvent.seatingZones && selectedEvent.seatingZones.length > 0) {
      const sumZones = selectedEvent.seatingZones.reduce((sum, z) => sum + (Number(z.capacity) || 0), 0);
      if (sumZones > 0) return sumZones;
    }
    if (
      selectedEvent.maxTickets &&
      !isNaN(parseInt(selectedEvent.maxTickets, 10)) &&
      parseInt(selectedEvent.maxTickets, 10) > 0
    ) {
      return parseInt(selectedEvent.maxTickets, 10);
    }
    return 0;
  }, [selectedEvent]);

  const [manualCode, setManualCode] = useState('');
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isTorchOn, setIsTorchOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [scannerPage, setScannerPage] = useState(1);
  const [checkins, setCheckins] = useState<BackendCheckIn[]>([]);
  const [selectedAttendeeForAnswers, setSelectedAttendeeForAnswers] = useState<{
    attendeeName: string;
    ticketType?: string;
    ticketId: string;
    email?: string;
    phone?: string;
    time?: string;
    timestamp?: number;
    customAnswers?: Record<string, string | string[]>;
  } | null>(null);

  const [scannedTicket, setScannedTicket] = useState<{
    ticketId: string;
    attendeeName: string;
    email: string;
    phone: string;
    ticketType: string;
    zone: string;
    seat: string;
    price: string;
    bookingDate: string;
    alreadyCheckedIn: boolean;
    checkedInTime?: string;
    checkedInStaff?: string;
    customAnswers?: Record<string, string | string[]>;
    isValid: boolean;
    problem?: TicketProblem;
    visitDate?: string;
    visitTime?: string;
    wrongDay?: boolean;
    /** The event's first day, when it has not come yet. */
    opensOn?: string;
    /** Checked in by this scan, so it is good news and not a ticket used twice. */
    justCheckedIn?: boolean;
    checkedInAt?: string;
    group?: { position: number; total: number; checkedIn: number };
  } | null>(null);
  const [soundOn, setSoundOn] = useState(() => safeStorage.getItem('scannerSound') !== 'off');
  const [fastMode, setFastMode] = useState(() => safeStorage.getItem('scannerFast') === 'on');
  // Fast mode shows its result over the camera, then goes on by itself.
  const [fastResult, setFastResult] = useState<{ name: string; ticketType: string } | null>(null);
  const fastTimerRef = useRef<number | undefined>(undefined);
  const lastFastTicket = useRef({ code: '', until: 0 });
  useEffect(() => () => clearTimeout(fastTimerRef.current), []);

  /** Tell staff the result without looking at the phone. iPhones cannot vibrate from a website. */
  const signal = (kind: 'ok' | 'stop') => {
    if (soundOn) playScanSound(kind);
    if ('vibrate' in navigator) navigator.vibrate(kind === 'ok' ? [100, 50, 100] : [300, 100, 300]);
  };
  // A check-in whose reply was lost: it may have worked on the server.
  const lostReplyFor = useRef('');
  const [cameraError, setCameraError] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  const lastListAt = useRef(0);
  const activeEventRef = useRef(eventId);
  activeEventRef.current = eventId;

  // On a phone the result is below the camera, so bring it into view.
  useEffect(() => {
    if (scannedTicket?.ticketId) resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [scannedTicket?.ticketId]);

  const problemText: Record<TicketProblem, string> =
    lang === 'lo'
      ? {
          unknown: 'ບໍ່ພົບປີ້ນີ້',
          otherEvent: 'ປີ້ນີ້ແມ່ນຂອງງານອື່ນ',
          unpaid: 'ປີ້ນີ້ຍັງບໍ່ໄດ້ຊຳລະເງິນ',
          cancelled: 'ປີ້ນີ້ຖືກຍົກເລີກແລ້ວ',
        }
      : {
          unknown: 'Ticket not found',
          otherEvent: 'This ticket is for another event',
          unpaid: 'This ticket is not paid',
          cancelled: 'This ticket was cancelled',
        };

  const [toastMessage, setToastMessage] = useState<{
    text: string;
    type: 'success' | 'error' | 'warning';
  } | null>(null);
  const toastTimerRef = useRef<number | undefined>(undefined);
  const lastScanTimeRef = useRef<number>(0);

  const showToast = useCallback((text: string, type: 'success' | 'error' | 'warning') => {
    setToastMessage({ text, type });
    // An older message's timer must not hide this one.
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 5000);
  }, []);

  const refreshCheckins = useCallback(
    async (targetEventId: string) => {
      if (!targetEventId) {
        setCheckins([]);
        return;
      }
      lastListAt.current = Date.now();
      const res = await api.listCheckins(targetEventId, auth);
      if (res.ok && res.data && activeEventRef.current === targetEventId) {
        const rows = res.data.checkIns ?? [];
        const known = new Set(rows.map((row) => row.id));
        // Keep a check-in made while this list was loading.
        setCheckins((prev) => [
          ...prev.filter((row) => row.eventId === targetEventId && !known.has(row.id)),
          ...rows,
        ]);
      }
    },
    [auth],
  );

  /** Add one check-in to the list. The whole list, with the other gates, is loaded again at most
   *  every 30 seconds: at a big event it is too much to download for every guest. */
  const addCheckin = (row: BackendCheckIn) => {
    setCheckins((prev) => (prev.some((c) => c.id === row.id) ? prev : [row, ...prev]));
    if (Date.now() - lastListAt.current > 30_000) void refreshCheckins(eventId);
  };

  useEffect(() => {
    setScannedTicket(null);
    setManualCode('');
    if (!eventId) return;
    void refreshCheckins(eventId);
  }, [eventId, refreshCheckins]);

  const lookupTicket = async (code: string, fromCamera = false) => {
    const cleanCode = code.trim();
    if (!cleanCode || !eventId || busy) return;

    setBusy(true);
    try {
      const res = await api.lookupTicket(cleanCode, eventId, auth);
      if (activeEventRef.current !== eventId) return;
      // A bad connection says nothing about the ticket, so never call it invalid.
      if (!res.ok && res.status !== 404 && res.status !== 409) {
        setScannedTicket(null);
        signal('stop');
        // The camera still sees this ticket: wait before trying it again.
        lastFastTicket.current = { code: cleanCode, until: Date.now() + 3000 };
        showToast(
          res.status === 403 || res.status === 410
            ? lang === 'lo'
              ? 'ທ່ານບໍ່ມີສິດສະແກນງານນີ້ແລ້ວ. ຕິດຕໍ່ຜູ້ຈັດງານ.'
              : 'You can no longer scan this event. Contact the organizer.'
            : res.status === 401
              ? lang === 'lo'
                ? 'ໝົດເວລາເຂົ້າສູ່ລະບົບ. ກະລຸນາເຂົ້າສູ່ລະບົບໃໝ່.'
                : 'You are signed out. Please sign in again.'
              :
          lang === 'lo'
            ? 'ກວດສອບປີ້ບໍ່ໄດ້. ກວດເບິ່ງອິນເຕີເນັດ ແລ້ວລອງໃໝ່.'
            : 'Could not check this ticket. Check the internet and try again.',
          'warning',
        );
        return;
      }
      if (!res.ok || !res.data?.ticket) {
        const problem: TicketProblem = res.status === 409 ? 'otherEvent' : 'unknown';
        setScannedTicket({
          ticketId: cleanCode,
          attendeeName: 'Unknown Attendee',
          email: 'N/A',
          phone: 'N/A',
          ticketType: 'N/A',
          zone: 'N/A',
          seat: 'N/A',
          price: '0 LAK',
          bookingDate: 'N/A',
          alreadyCheckedIn: false,
          isValid: false,
          problem,
        });
        signal('stop');
        showToast(problemText[problem], 'error');
        return;
      }

      const ticket = res.data.ticket;
      if (ticket.eventId && String(ticket.eventId) !== String(eventId)) {
        setScannedTicket({
          ticketId: ticket.ticketCode,
          attendeeName: ticket.attendeeName || 'Guest',
          email: ticket.attendeeEmail || 'N/A',
          phone: ticket.attendeePhone || 'N/A',
          ticketType: ticket.tierName,
          zone: 'N/A',
          seat: 'N/A',
          price: `${ticket.unitPriceKip.toLocaleString()} LAK`,
          bookingDate: 'N/A',
          alreadyCheckedIn: false,
          isValid: false,
          problem: 'otherEvent',
        });
        signal('stop');
        showToast(problemText.otherEvent, 'error');
        return;
      }

      const isRefunded = ticket.itemStatus === 'refunded' || ticket.itemStatus === 'void';
      const isUnpaid = ticket.orderStatus !== 'confirmed' && ticket.orderStatus !== 'paid';
      const bookingDate = ticket.orderCreatedAt
        ? new Date(ticket.orderCreatedAt).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })
        : 'N/A';
      const existingCheckin = checkins.find(
        (c) => c.ticketCode.toLowerCase() === cleanCode.toLowerCase(),
      );

      if (isRefunded || isUnpaid) {
        setScannedTicket({
          ticketId: ticket.ticketCode,
          attendeeName: ticket.attendeeName || 'Guest',
          email: ticket.attendeeEmail || 'N/A',
          phone: ticket.attendeePhone || 'N/A',
          ticketType: ticket.tierName,
          zone: ticket.zoneName || '',
          seat: ticket.seatLabel || '',
          price: `${ticket.unitPriceKip.toLocaleString()} LAK`,
          bookingDate,
          alreadyCheckedIn: false,
          isValid: false,
          problem: isRefunded ? 'cancelled' : 'unpaid',
        });
        signal('stop');
        showToast(problemText[isRefunded ? 'cancelled' : 'unpaid'], 'error');
        return;
      }

      const visitDate = ticket.selectedDate?.slice(0, 10) || ticket.opensOn || '';
      const wrongDay = Boolean(ticket.wrongDay || ticket.opensOn);
      const alreadyChecked = Boolean(ticket.alreadyCheckedIn || existingCheckin);
      const checked = {
        ticketId: ticket.ticketCode,
        attendeeName: ticket.attendeeName || 'Guest',
        email: ticket.attendeeEmail || 'N/A',
        phone: ticket.attendeePhone || 'N/A',
        ticketType: ticket.tierName,
        zone: ticket.zoneName || '',
        seat: ticket.seatLabel || '',
        price: `${ticket.unitPriceKip.toLocaleString()} LAK`,
        bookingDate,
        alreadyCheckedIn: alreadyChecked,
        checkedInTime: formatTimeToHHMM(ticket.checkedInAt || existingCheckin?.checkedInAt),
        checkedInStaff:
          ticket.checkedInBy || existingCheckin?.checkedInBy || existingCheckin?.gate || staffLabel,
        customAnswers: ticket.customAnswers || existingCheckin?.customAnswers || undefined,
        isValid: true,
        visitDate,
        visitTime: ticket.selectedTime || '',
        wrongDay,
        opensOn: ticket.opensOn || undefined,
        checkedInAt: ticket.checkedInAt || existingCheckin?.checkedInAt || undefined,
        group: ticket.group,
      };

      // Only a ticket with nothing to question goes through without a tap.
      if (fastMode && fromCamera && !alreadyChecked && !wrongDay) {
        const result = await sendCheckIn(checked);
        if (activeEventRef.current !== eventId) return;
        if (result?.isNew) {
          signal('ok');
          setToastMessage(null);
          lastFastTicket.current = { code: cleanCode, until: Date.now() + FAST_SAME_TICKET_MS };
          setFastResult({ name: checked.attendeeName, ticketType: checked.ticketType });
          clearTimeout(fastTimerRef.current);
          fastTimerRef.current = window.setTimeout(() => setFastResult(null), FAST_RESULT_MS);
          return;
        }
        // Used at another gate a moment ago, or no reply: stop and let staff decide.
        signal('stop');
        setScannedTicket(result ? { ...checked, ...result.shown } : checked);
        if (result) showToast(t.alreadyScanned, 'warning');
        return;
      }

      setScannedTicket(checked);
      if (alreadyChecked) {
        signal('stop');
        showToast(t.alreadyScanned, 'warning');
      } else {
        signal(wrongDay ? 'stop' : 'ok');
        showToast(
          wrongDay
            ? lang === 'lo'
              ? 'ປີ້ນີ້ແມ່ນຂອງວັນອື່ນ'
              : 'This ticket is for another day'
            : t.validTicket,
          wrongDay ? 'warning' : 'success',
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleTorch = async () => {
    try {
      const videoElement = document.querySelector('video');
      if (!videoElement) return;
      const stream = videoElement.srcObject as MediaStream;
      if (!stream) return;

      const track = stream.getVideoTracks()[0];
      if (track) {
        const capabilities =
          (track.getCapabilities && (track.getCapabilities() as Record<string, unknown>)) || {};
        if (capabilities.torch) {
          const currentSettings = track.getSettings() as Record<string, unknown>;
          const newTorchState = !currentSettings.torch;
          await track.applyConstraints({
            advanced: [{ torch: newTorchState } as unknown as MediaTrackConstraintSet],
          });
          setIsTorchOn(Boolean(newTorchState));
        } else {
          showToast(
            lang === 'lo' ? 'ອຸປະກອນນີ້ບໍ່ຮອງຮັບໄຟສາຍ' : 'Flashlight not supported on this device',
            'error',
          );
        }
      }
    } catch (err) {
      console.error('Failed to toggle torch', err);
      showToast(lang === 'lo' ? 'ບໍ່ສາມາດເປີດໄຟສາຍໄດ້' : 'Failed to toggle flashlight', 'error');
    }
  };

  const handleScan = (text: string) => {
    const now = Date.now();
    // Fast mode has its own pause, so the next guest does not wait for this one.
    if (now - lastScanTimeRef.current < (fastMode ? 500 : 2000)) return;
    const last = lastFastTicket.current;
    if (text.trim() === last.code && now < last.until) return;
    lastScanTimeRef.current = now;
    void lookupTicket(text, true);
  };

  /** Check one ticket in. Returns null, with a message shown, when it did not work. */
  const sendCheckIn = async (ticket: {
    ticketId: string;
    attendeeName: string;
    ticketType: string;
    seat: string;
  }) => {
    const res = await api.scanCheckin(
      {
        ticketCode: ticket.ticketId,
        eventId: String(eventId),
        attendeeName: ticket.attendeeName || undefined,
        ticketType: ticket.ticketType || undefined,
        seatLabel: ticket.seat || undefined,
        gate: staffLabel || undefined,
      },
      auth,
    );

    if (!res.ok || !res.data?.checkIn) {
      if (res.status === 0) lostReplyFor.current = ticket.ticketId;
      showToast(
        res.status === 0
          ? lang === 'lo'
            ? 'ບໍ່ໄດ້ຮັບຄຳຕອບ. ກວດເບິ່ງອິນເຕີເນັດ ແລ້ວກົດຢືນຢັນອີກຄັ້ງ.'
            : 'No reply. Check the internet, then press confirm again.'
          : lang === 'lo'
            ? 'ເຊັກອິນບໍ່ສຳເລັດ. ສະແກນປີ້ນີ້ອີກຄັ້ງ.'
            : res.error || 'Check-in failed',
        'error',
      );
      return null;
    }

    const confirmed = res.data.checkIn;
    if (activeEventRef.current === eventId) addCheckin(confirmed);
    // The first try did go through, so this guest is not using a ticket twice.
    const isNew =
      res.data.status === 'checked_in' ||
      (lostReplyFor.current === ticket.ticketId && Boolean(res.data.checkedInByYou));
    lostReplyFor.current = '';
    return {
      isNew,
      shown: {
        alreadyCheckedIn: true,
        justCheckedIn: isNew,
        checkedInTime: formatTimeToHHMM(confirmed.checkedInAt),
        checkedInAt: confirmed.checkedInAt,
        checkedInStaff: confirmed.checkedInBy || staffLabel,
      },
    };
  };

  const confirmCheckIn = async () => {
    if (!scannedTicket || !scannedTicket.isValid || scannedTicket.alreadyCheckedIn || scannedTicket.wrongDay || !eventId || busy)
      return;

    setBusy(true);
    try {
      const result = await sendCheckIn(scannedTicket);
      if (!result) {
        signal('stop');
        return;
      }
      setScannedTicket((prev) => (prev ? { ...prev, ...result.shown } : null));
      signal(result.isNew ? 'ok' : 'stop');
      showToast(
        result.isNew ? t.checkInSuccess : t.alreadyScanned,
        result.isNew ? 'success' : 'warning',
      );
    } finally {
      setBusy(false);
    }
  };

  // One answer staff can read at arm's length, and the reason under it.
  const verdict = !scannedTicket
    ? null
    : scannedTicket.justCheckedIn
      ? { tone: 'go', title: t.checkedIn, reason: '' }
      : !scannedTicket.isValid
        ? {
            tone: 'stop',
            title: t.stop,
            reason:
              scannedTicket.problem === 'cancelled'
                ? t.cancelledReason
                : problemText[scannedTicket.problem ?? 'unknown'],
          }
        : scannedTicket.alreadyCheckedIn
          ? { tone: 'care', title: t.stop, reason: t.usedReason }
          : scannedTicket.wrongDay
            ? { tone: 'stop', title: t.wrongDay, reason: scannedTicket.opensOn ? t.tooEarlyReason : t.wrongDayReason }
            : { tone: 'go', title: t.letIn, reason: t.letInReason };

  /** "5 minutes ago": seconds means a double scan, hours may mean a shared ticket. */
  const usedAgo = (at: string) => {
    const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(at)) / 60_000));
    const count = (n: number, en: string, lo: string) =>
      lang === 'lo' ? `${n} ${lo}ກ່ອນ` : `${n} ${en}${n === 1 ? '' : 's'} ago`;
    if (minutes < 1) return lang === 'lo' ? 'ຫາກໍໃຊ້' : 'Just now';
    if (minutes < 60) return count(minutes, 'minute', 'ນາທີ');
    if (minutes < 1440) return count(Math.floor(minutes / 60), 'hour', 'ຊົ່ວໂມງ');
    return count(Math.floor(minutes / 1440), 'day', 'ມື້');
  };
  const laosDateTime = (at: string) => {
    const lao = new Date(Date.parse(at) + 7 * 3_600_000).toISOString();
    return `${formatEventDateDDMMYYYY(lao.slice(0, 10))} ${lao.slice(11, 16)}`;
  };

  const filteredCheckins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return checkins;
    return checkins.filter(
      (c) =>
        (c.attendeeName || '').toLowerCase().includes(q) ||
        c.ticketCode.toLowerCase().includes(q) ||
        (c.attendeeEmail || '').toLowerCase().includes(q) ||
        (c.attendeePhone || '').toLowerCase().includes(q),
    );
  }, [checkins, searchQuery]);

  if (authLoading || eventsLoading) {
    return (
      <div className="min-h-screen grid place-items-center bg-gray-50 text-adv-slate font-bold text-sm">
        {lang === 'lo' ? 'ກຳລັງໂຫຼດ...' : 'Loading...'}
      </div>
    );
  }

  if (!canScan) {
    return (
      <div className="min-h-screen grid place-items-center bg-gray-50 p-6 text-adv-slate">
        <div className="max-w-md w-full bg-white rounded-3xl border border-gray-200 p-8 text-center shadow-sm space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-adv-orange/10 text-adv-orange flex items-center justify-center mx-auto">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-black">{t.staffPortal}</h1>
          <p className="text-sm text-gray-500 font-medium">
            {lang === 'lo'
              ? 'ພະນັກງານ: ເປີດລິ້ງທີ່ຜູ້ຈັດງານສົ່ງໃຫ້ທ່ານອີກຄັ້ງ. ບໍ່ຕ້ອງມີບັນຊີ.'
              : 'Staff: open the link the organizer sent you again. You do not need an account.'}
          </p>
          <Link
            to="/login"
            state={{ returnTo: location.pathname + location.search }}
            className="inline-block px-6 py-3 rounded-xl bg-adv-orange text-black font-black text-xs shadow-sm hover:opacity-90"
          >
            {lang === 'lo' ? 'ຜູ້ຈັດງານ: ເຂົ້າສູ່ລະບົບ' : 'Organizer: sign in'}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen transition-colors ${
        theme === 'dark' ? 'bg-zinc-950 text-black' : 'bg-gray-50 text-adv-slate'
      }`}
    >
      <SEO
        title={lang === 'lo' ? 'ສະແກນກວດປີ້' : 'Staff Ticket Scanner'}
        description="Gate staff QR ticket verification scanner for Pasopkan events."
        noindex={true}
      />

      {/* Toast Notification Bar */}
      <AnimatePresence>
        {toastMessage && (
          <div className="fixed bottom-24 sm:bottom-12 right-1/2 translate-x-1/2 z-[300] flex flex-col gap-3 w-full max-w-sm px-6 pointer-events-none">
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
              className="p-4 sm:p-5 rounded-2xl sm:rounded-[1.5rem] shadow-2xl flex items-center gap-3.5 border relative overflow-hidden pointer-events-auto bg-white border-gray-200 text-black"
            >
              <span className="font-bold text-xs sm:text-sm flex-1 leading-snug">
                {toastMessage.text}
              </span>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Top Header Bar */}
      <header
        className={`sticky top-0 z-[60] w-full border-b backdrop-blur-md transition-colors ${
          theme === 'dark' ? 'bg-zinc-900/95 border-zinc-800' : 'bg-white/95 border-gray-100 shadow-sm'
        }`}
      >
        <div className="mx-auto flex h-16 sm:h-20 lg:h-24 max-w-[1400px] items-center justify-between px-3 sm:px-8 lg:px-12">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/"
              className="flex items-center shrink-0 mt-3 sm:mt-4 transition-transform hover:scale-[1.03] duration-300"
            >
              <img
                src="/pasopkan_logo.png"
                alt="Pasopkan Logo"
                className="h-10 sm:h-12 lg:h-14 w-auto object-contain transition-transform duration-300 hover:scale-105"
                referrerPolicy="no-referrer"
              />
            </Link>
          </div>

          <button
            onClick={toggleLanguage}
            className="hover:text-adv-orange shrink-0 p-2 transition-colors text-sm font-bold animate-fade-in cursor-pointer"
          >
            {lang === 'lo' ? 'LA' : lang.toUpperCase()}
          </button>
        </div>
      </header>

      {/* Main Body */}
      <main className="max-w-6xl mx-auto px-3 sm:px-4 pt-3 pb-3 space-y-3.5">
        {eventsError ? (
          <div role="alert" className="rounded-2xl border border-gray-200 bg-white p-8 text-center space-y-4">
            <p className="text-sm font-semibold text-gray-600">
              {lang === 'lo' ? 'ໂຫຼດງານຂອງທ່ານບໍ່ໄດ້.' : 'Could not load your events.'}
            </p>
            <button
              type="button"
              onClick={() => setEventsAttempt((n) => n + 1)}
              className="min-h-11 rounded-xl bg-adv-orange px-6 text-sm font-bold text-white cursor-pointer"
            >
              {lang === 'lo' ? 'ລອງໃໝ່' : 'Try again'}
            </button>
          </div>
        ) : scannerEvents.length === 0 ? (
          <div
            className={`p-8 rounded-2xl border text-center space-y-2 ${
              theme === 'dark' ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-gray-200'
            }`}
          >
            <ShieldCheck className="w-10 h-10 text-adv-orange mx-auto" />
            <h2 className="text-base font-black">
              {lang === 'lo' ? 'ເປີດເຄື່ອງສະແກນບໍ່ໄດ້' : 'The scanner cannot open'}
            </h2>
            <p className="text-sm text-gray-600 font-medium">
              {{
                noAccess:
                  lang === 'lo'
                    ? 'ບັນຊີນີ້ບໍ່ມີສິດສະແກນງານນີ້. ຂໍລິ້ງພະນັກງານຈາກຜູ້ຈັດງານ.'
                    : 'This account cannot scan this event. Ask the organizer for your staff link.',
                removed:
                  lang === 'lo'
                    ? 'ລິ້ງນີ້ໃຊ້ບໍ່ໄດ້ແລ້ວ. ຂໍລິ້ງໃໝ່ຈາກຜູ້ຈັດງານ.'
                    : 'This link no longer works. Ask the organizer for a new one.',
                noEvent:
                  lang === 'lo'
                    ? 'ເປີດເຄື່ອງສະແກນຈາກລິ້ງພະນັກງານຂອງງານນັ້ນ.'
                    : 'Open the scanner from the staff link of the event.',
              }[linkProblem ?? 'noAccess']}
            </p>
          </div>
        ) : (
          <>
            {/* Compact Event Info Header & Metrics Banner */}
            <div
              className={`p-3.5 sm:p-4 rounded-2xl border shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-3 transition-colors ${
                theme === 'dark' ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-gray-200'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0 w-full md:w-auto">
                {selectedEvent.image ? (
                  <img
                    src={selectedEvent.image}
                    alt={selectedEvent.title}
                    className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-cover shrink-0 shadow-sm"
                  />
                ) : (
                  <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-adv-orange/10 text-adv-orange flex items-center justify-center shrink-0">
                    <QrCode className="w-6 h-6" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm sm:text-base font-black truncate">
                      {selectedEvent.title}
                    </h2>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-0.5 text-[11px] sm:text-xs text-gray-500 dark:text-zinc-400 font-medium">
                    {selectedEvent.date && (
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-adv-orange shrink-0" />{' '}
                        {formatEventDateDDMMYYYY(selectedEvent.date)}
                      </span>
                    )}
                    {(selectedEvent.venue || selectedEvent.location) && (
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-adv-orange shrink-0" />{' '}
                        {selectedEvent.venue || selectedEvent.location}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="w-full md:w-auto flex flex-wrap items-center justify-between md:justify-end gap-2.5 pt-2.5 md:pt-0 border-t md:border-t-0 border-gray-100 dark:border-zinc-800">
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-500/10 text-emerald-500 shrink-0 text-xs font-bold border border-emerald-500/20">
                    <UserCheck className="w-3.5 h-3.5" />
                    <span className="font-mono">{checkins.length}</span>
                    <span className="text-[10px] text-emerald-600/70 dark:text-emerald-400/70 font-semibold">
                      {t.checkedIn}
                    </span>
                  </div>

                  {totalCapacity > 0 && (
                    <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-adv-orange/10 text-adv-orange shrink-0 text-xs font-bold border border-adv-orange/20">
                      <Users className="w-3.5 h-3.5" />
                      <span className="font-mono">{totalCapacity.toLocaleString()}</span>
                      <span className="text-[10px] text-adv-orange/70 font-semibold">
                        {t.capacity}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-gray-700 dark:text-zinc-300 text-xs font-bold border border-gray-200 dark:border-zinc-700">
                  <ShieldCheck className="w-3.5 h-3.5 text-adv-orange shrink-0" />
                  <span className="truncate max-w-[130px]">{staffLabel}</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
              {/* Left Column: QR Scanner & Manual Input */}
              <div className="lg:col-span-5 space-y-3">
                {/* QR Scanner Container */}
                <div
                  className={`p-3 sm:p-3.5 rounded-2xl border shadow-sm transition-colors ${
                    theme === 'dark' ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-gray-200'
                  }`}
                >
                  {isCameraActive ? (
                    <div className="relative aspect-[4/3] sm:aspect-square w-full rounded-2xl overflow-hidden bg-zinc-950 border border-zinc-800 flex items-center justify-center mx-auto shadow-inner">
                      <React.Suspense
                        fallback={
                          <div className="flex flex-col items-center gap-2 text-zinc-500">
                            <QrCode className="w-8 h-8 animate-pulse" />
                            <span className="text-xs font-bold">Initializing Camera...</span>
                          </div>
                        }
                      >
                        <LazyScanner
                          components={{ finder: false, torch: false }}
                      allowMultiple
                      constraints={cameraConstraints}
                      paused={Boolean(scannedTicket || fastResult)}
                      // Its own beep is the same for good and bad tickets.
                      sound={false}
                          onScan={(results: Array<{ rawValue?: string }>) => {
                            if (results && results.length > 0 && results[0].rawValue) {
                              handleScan(results[0].rawValue);
                            }
                          }}
                          onError={(err: unknown) => {
                        console.error('Camera error:', err);
                        setIsCameraActive(false);
                        setCameraError(true);
                      }}
                        />
                      </React.Suspense>

                      {fastResult && (
                        <div
                          role="status"
                          className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 bg-emerald-500 p-6 text-center text-black"
                        >
                          <CheckCircle2 className="h-16 w-16 shrink-0" />
                          <span className="text-lg font-black">{t.checkedIn}</span>
                          <span className="max-w-full break-words text-xl font-black">{fastResult.name}</span>
                          <span className="text-sm font-bold">{fastResult.ticketType}</span>
                        </div>
                      )}

                      {/* Overlay Actions */}
                      <div className="absolute top-2.5 right-2.5 z-20 flex flex-col gap-2">
                        <button
                          type="button"
                          onClick={() => setIsCameraActive(false)}
                          className="px-2.5 py-1 bg-zinc-900/85 hover:bg-zinc-900 text-white font-extrabold text-[11px] rounded-lg backdrop-blur-md border border-white/20 transition-all cursor-pointer flex items-center justify-center gap-1 shadow-lg active:scale-95"
                        >
                          <X className="w-3.5 h-3.5 text-red-400" />
                          <span>{t.closeCamera}</span>
                        </button>

                        <button
                          type="button"
                          onClick={toggleTorch}
                          className={`px-2.5 py-1.5 font-extrabold text-[11px] rounded-lg backdrop-blur-md border transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-lg active:scale-95 ${
                            isTorchOn
                              ? 'bg-adv-orange text-white border-adv-orange'
                              : 'bg-zinc-900/85 hover:bg-zinc-900 text-white border-white/20'
                          }`}
                        >
                          {isTorchOn ? (
                            <FlashlightOff className="w-3.5 h-3.5 text-white" />
                          ) : (
                            <Flashlight className="w-3.5 h-3.5 text-white" />
                          )}
                          <span>
                            {isTorchOn
                              ? lang === 'lo'
                                ? 'ປິດໄຟ'
                                : 'Flashlight Off'
                              : lang === 'lo'
                                ? 'ເປີດໄຟ'
                                : 'Flashlight On'}
                          </span>
                        </button>
                      </div>

                      {/* Overlay Scanning Sight Frame */}
                      <div className="absolute inset-0 border-2 border-dashed border-adv-orange/40 pointer-events-none rounded-xl m-4 flex items-center justify-center">
                        <div className="w-full h-0.5 bg-adv-orange/80 shadow-[0_0_15px_#ff6b00] animate-pulse" />
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                      if (soundOn) unlockScanSound();
                      setCameraError(false);
                      setIsCameraActive(true);
                    }}
                      className="w-full aspect-[4/3] sm:aspect-square mx-auto flex flex-col items-center justify-center gap-3 p-6 rounded-2xl border-2 border-dashed border-gray-300 dark:border-zinc-700 hover:border-adv-orange hover:bg-adv-orange/5 dark:hover:bg-adv-orange/10 transition-all cursor-pointer group active:scale-[0.98]"
                    >
                      <div className="w-16 h-16 rounded-full bg-adv-orange/10 flex items-center justify-center group-hover:scale-110 transition-transform">
                        <Camera className="w-8 h-8 text-adv-orange shrink-0" />
                      </div>
                      <div className="text-center space-y-1">
                        <span className="block text-sm sm:text-base font-black text-gray-700 dark:text-gray-200">
                          {t.openCamera}
                        </span>
                        <span className="block text-[10px] sm:text-xs text-gray-500 dark:text-zinc-500 font-semibold max-w-[200px] mx-auto leading-relaxed">
                          {t.cameraInactiveDesc}
                      </span>
                      {cameraError && (
                        <span role="alert" className="block max-w-xs mx-auto pt-1 text-xs font-bold text-red-600">
                          {lang === 'lo'
                            ? 'ເປີດກ້ອງບໍ່ໄດ້. ອະນຸຍາດກ້ອງໃນການຕັ້ງຄ່າບຣາວເຊີ ແລ້ວລອງໃໝ່, ຫຼື ພິມລະຫັດປີ້ດ້ານລຸ່ມ.'
                            : 'The camera did not open. Allow the camera in your browser settings and try again, or type the ticket code below.'}
                        </span>
                      )}
                    </div>
                    </button>
                  )}
                </div>

                <div className="divide-y divide-gray-200 rounded-2xl border border-gray-200 bg-white px-3.5 text-adv-slate shadow-sm">
                  {[
                    {
                      label: lang === 'lo' ? 'ສຽງ' : 'Sound',
                      hint:
                        lang === 'lo'
                          ? 'ສຽງສູງ = ໃຫ້ເຂົ້າ. ສຽງຕ່ຳ = ຢຸດ ແລ້ວເບິ່ງໜ້າຈໍ.'
                          : 'High sound = let them in. Low sound = stop and look.',
                      on: soundOn,
                      change: (on: boolean) => {
                        setSoundOn(on);
                        safeStorage.setItem('scannerSound', on ? 'on' : 'off');
                        if (!on) return;
                        unlockScanSound();
                        playScanSound('ok');
                      },
                    },
                    {
                      label: lang === 'lo' ? 'ໂໝດໄວ' : 'Fast mode',
                      hint:
                        lang === 'lo'
                          ? 'ປີ້ທີ່ໃຊ້ໄດ້ຈະເຊັກອິນທັນທີເມື່ອກ້ອງສະແກນ, ບໍ່ຕ້ອງກົດຢືນຢັນ.'
                          : 'The camera checks in valid tickets at once, with no confirm tap.',
                      on: fastMode,
                      change: (on: boolean) => {
                        setFastMode(on);
                        safeStorage.setItem('scannerFast', on ? 'on' : 'off');
                      },
                    },
                  ].map((option) => (
                    <button
                      key={option.label}
                      type="button"
                      role="switch"
                      aria-checked={option.on}
                      onClick={() => option.change(!option.on)}
                      className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 py-2.5 text-left"
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-bold">{option.label}</span>
                        <span className="block text-xs font-medium text-gray-600">{option.hint}</span>
                      </span>
                      <span
                        aria-hidden="true"
                        className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                          option.on ? 'bg-emerald-600' : 'bg-gray-300'
                        }`}
                      >
                        <span
                          className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${
                            option.on ? 'translate-x-5' : ''
                          }`}
                        />
                      </span>
                    </button>
                  ))}
                </div>

                {/* Compact Manual Ticket Verification Card */}
                <div
                  className={`p-3 rounded-2xl border shadow-sm transition-colors ${
                    theme === 'dark' ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-gray-200'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <h3 className="text-[10px] font-black uppercase tracking-wider text-gray-400 dark:text-zinc-400">
                      {t.manualTitle}
                    </h3>
                  </div>

                  <div className="flex gap-1.5 min-w-0">
                    <input
                      type="text"
                      value={manualCode}
                      onChange={(e) => setManualCode(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter') return;
                        if (soundOn) unlockScanSound();
                        void lookupTicket(manualCode);
                      }}
                      placeholder={t.enterCodePlaceholder}
                      className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-adv-orange/30 transition-all ${
                        theme === 'dark'
                          ? 'bg-zinc-950 border-zinc-800 text-black placeholder-zinc-600'
                          : 'bg-gray-50 border-gray-200 text-adv-slate'
                      }`}
                    />
                    <button
                      type="button"
                      disabled={busy || !manualCode.trim()}
                      onClick={() => {
                        if (soundOn) unlockScanSound();
                        void lookupTicket(manualCode);
                      }}
                      className="px-3 py-1.5 bg-adv-orange hover:bg-orange-600 disabled:opacity-50 text-black font-bold text-xs rounded-xl shadow-sm transition-all cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      {t.verifyBtn}
                    </button>
                  </div>
                </div>
              </div>

              {/* Right Column: Ticket & Attendee Verification Card + Checked-in List */}
              <div className="lg:col-span-7 space-y-3.5">
                {scannedTicket && verdict ? (
                  <motion.div
                  ref={resultRef}
                  initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="overflow-hidden rounded-2xl border border-gray-200 bg-white text-adv-slate shadow-md"
                  >
                    <div
                      role="status"
                      className={`flex items-center gap-3 p-4 ${
                        verdict.tone === 'go'
                          ? 'bg-emerald-500 text-black'
                          : verdict.tone === 'care'
                            ? 'bg-amber-400 text-black'
                            : 'bg-red-700 text-white'
                      }`}
                    >
                      {verdict.tone === 'go' ? (
                        <CheckCircle2 className="h-12 w-12 shrink-0" />
                      ) : verdict.tone === 'care' ? (
                        <AlertCircle className="h-12 w-12 shrink-0" />
                      ) : (
                        <XCircle className="h-12 w-12 shrink-0" />
                      )}
                      <div className="min-w-0">
                        {/* The site colours every heading dark; this one needs its box's colour. */}
                        <h4 className="text-3xl font-black uppercase leading-tight" style={{ color: 'inherit' }}>
                          {verdict.title}
                        </h4>
                        {verdict.reason && (
                          <p className="text-sm font-bold leading-snug">{verdict.reason}</p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-3 p-4">
                    {scannedTicket.isValid && (
                      <div className="space-y-3">
                        <div className="space-y-2">
                          <div className="break-words text-2xl font-black leading-tight">
                            {scannedTicket.attendeeName}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                            <span className="rounded-lg bg-adv-slate px-3 py-1 text-base font-black text-white">
                              {scannedTicket.ticketType}
                            </span>
                            {scannedTicket.group && scannedTicket.group.total > 1 && (
                              <span className="text-sm font-bold">
                                {lang === 'lo'
                                  ? `ໃບທີ ${scannedTicket.group.position} ຈາກ ${scannedTicket.group.total} · ເຂົ້າແລ້ວ ${scannedTicket.group.checkedIn + (scannedTicket.justCheckedIn ? 1 : 0)}`
                                  : `Ticket ${scannedTicket.group.position} of ${scannedTicket.group.total} · ${scannedTicket.group.checkedIn + (scannedTicket.justCheckedIn ? 1 : 0)} already in`}
                              </span>
                            )}
                          </div>
                        </div>

                        {scannedTicket.customAnswers &&
                          Object.keys(scannedTicket.customAnswers).length > 0 && (
                            <div
                              className={`p-2.5 rounded-xl border ${
                                theme === 'dark'
                                  ? 'bg-blue-950/20 border-blue-900/30 text-blue-200'
                                  : 'bg-blue-50/60 border-blue-100 text-blue-900'
                              }`}
                            >
                              <div className="text-[9px] font-black uppercase tracking-wider text-blue-500 mb-1.5 flex items-center gap-1">
                                <TicketIcon className="w-3 h-3" />
                                <span>Questionnaire Info</span>
                              </div>
                              <div className="space-y-1">
                                {Object.entries(scannedTicket.customAnswers).map(([k, v], qIdx) => {
                                  const qConfig = (selectedEvent as any)?.attendeeQuestions?.find(
                                    (q: any) => q.id === k || q.label === k || q.title === k,
                                  );
                                  const label = qConfig?.label || qConfig?.title || k;
                                  return (
                                    <div key={qIdx} className="text-[11px] flex justify-between gap-2">
                                      <span className="font-semibold opacity-75 truncate">
                                        {label}:
                                      </span>
                                      <span className="font-black text-right truncate">
                                        {Array.isArray(v) ? v.join(', ') : String(v)}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                        {(scannedTicket.visitDate || scannedTicket.visitTime) && (
                        <div
                          className={`rounded-xl border p-3 text-sm font-bold ${
                            scannedTicket.wrongDay && !scannedTicket.alreadyCheckedIn
                              ? 'border-red-300 bg-red-50 text-red-800'
                              : 'border-gray-200 bg-white text-adv-slate'
                          }`}
                        >
                          {scannedTicket.opensOn
                            ? lang === 'lo' ? 'ວັນງານ: ' : 'Event day: '
                            : lang === 'lo' ? 'ຈອງໄວ້: ' : 'Booked for: '}
                          {[formatEventDateDDMMYYYY(scannedTicket.visitDate), scannedTicket.visitTime]
                            .filter(Boolean)
                            .join(' · ')}
                          {scannedTicket.wrongDay && !scannedTicket.alreadyCheckedIn && (
                            <span className="block pt-0.5 text-sm font-semibold">
                              {lang === 'lo'
                                ? `ມື້ນີ້ແມ່ນ ${formatEventDateDDMMYYYY(todayInLaos())}`
                                : `Today is ${formatEventDateDDMMYYYY(todayInLaos())}`}
                            </span>
                          )}
                        </div>
                      )}
                        {scannedTicket.alreadyCheckedIn ? (
                          <div
                            className={`rounded-xl border p-3 text-sm font-bold ${
                              verdict.tone === 'go'
                                ? 'border-emerald-400 bg-emerald-100 text-emerald-900'
                                : 'border-amber-400 bg-amber-100 text-amber-900'
                            }`}
                          >
                            {scannedTicket.checkedInAt && !scannedTicket.justCheckedIn && (
                              <span className="block text-lg font-black">
                                {usedAgo(scannedTicket.checkedInAt)}
                              </span>
                            )}
                            {[
                              scannedTicket.checkedInAt && laosDateTime(scannedTicket.checkedInAt),
                              scannedTicket.checkedInStaff || staffLabel,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        ) : (
                          !scannedTicket.wrongDay && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void confirmCheckIn()}
                              className="flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 text-lg font-black text-black transition-colors hover:bg-emerald-400 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-6 w-6" />
                              <span>{t.confirmCheckIn}</span>
                            </button>
                          )
                        )}
                      </div>
                    )}
                  <button
                    type="button"
                    onClick={() => {
                      setScannedTicket(null);
                      setManualCode('');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-gray-300 bg-white text-sm font-bold text-adv-slate cursor-pointer"
                  >
                    <QrCode className="h-4 w-4 text-adv-orange" />
                    {t.resetScan}
                  </button>
                  <p className="text-center font-mono text-xs text-gray-600">{scannedTicket.ticketId}</p>
                  </div>
                </motion.div>
              ) : null}

                {/* Staff Check-Ins Live List */}
                <div
                  className={`rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 shadow-sm border transition-all ${
                    theme === 'dark'
                      ? 'bg-zinc-900 border-zinc-800 text-black'
                      : 'bg-white border-gray-100 text-adv-slate'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-3 pb-2.5 border-b border-gray-100/50 dark:border-zinc-800/50">
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs sm:text-sm font-bold text-gray-950 dark:text-black">
                        {t.recentCheckins}
                      </h4>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative w-full sm:w-auto">
                        <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => {
                            setSearchQuery(e.target.value);
                            setScannerPage(1);
                          }}
                          placeholder={t.searchAttendee}
                          className={`w-full sm:w-56 pl-8 pr-2.5 py-2 sm:py-1.5 rounded-xl border text-[11px] font-semibold focus:outline-none focus:ring-2 focus:ring-adv-orange/30 transition-all ${
                            theme === 'dark'
                              ? 'bg-zinc-950 border-zinc-800 text-black placeholder-zinc-500'
                              : 'bg-gray-50 border-gray-200 text-adv-slate placeholder-gray-400'
                          }`}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 pr-0.5">
                    {filteredCheckins.length === 0 ? (
                      <div className="py-6 text-center text-gray-400 font-bold text-xs">
                        {t.noCheckins}
                      </div>
                    ) : (
                      (() => {
                        const CHECKINS_PER_PAGE = 10;
                        const totalScannerPages =
                          Math.ceil(filteredCheckins.length / CHECKINS_PER_PAGE) || 1;
                        const safePage = Math.min(scannerPage, totalScannerPages);
                        const currentCheckins = filteredCheckins.slice(
                          (safePage - 1) * CHECKINS_PER_PAGE,
                          safePage * CHECKINS_PER_PAGE,
                        );

                        return (
                          <>
                            {currentCheckins.map((checkin, index) => {
                              const combinedAnswers = checkin.customAnswers || {};
                              const answerCount = Object.keys(combinedAnswers).filter((k) => {
                                const v = combinedAnswers[k];
                                return Array.isArray(v)
                                  ? v.length > 0
                                  : v !== '' && v !== null && v !== undefined;
                              }).length;
                              const priceDisplay =
                                typeof checkin.unitPriceKip === 'number'
                                  ? `${checkin.unitPriceKip.toLocaleString()} LAK`
                                  : '';

                              return (
                                <motion.div
                                  key={checkin.id || checkin.ticketCode || index}
                                  initial={{ opacity: 0, y: 8 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  transition={{ delay: index * 0.02 }}
                                  className={`p-3.5 sm:p-4 rounded-2xl border transition-all ${
                                    theme === 'dark'
                                      ? 'bg-zinc-900/60 border-zinc-800/80 hover:border-orange-500/30'
                                      : 'bg-white border-gray-100 hover:border-orange-200 shadow-2xs'
                                  }`}
                                >
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 mb-1.5">
                                        <span className="text-sm sm:text-base font-black text-gray-900 dark:text-black break-words">
                                          {checkin.attendeeName || 'Attendee'}
                                        </span>
                                        <span className="w-fit px-2 py-0.5 bg-adv-slate dark:bg-zinc-800 text-white rounded-lg text-[9px] font-black uppercase tracking-widest">
                                          {checkin.ticketType || 'Standard'}
                                        </span>
                                        <span className="px-2 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-black uppercase tracking-wider border border-emerald-500/20 flex items-center gap-1 shrink-0">
                                          <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                                          <span>
                                            {lang === 'lo' ? 'ເຊັກອິນແລ້ວ' : 'Checked In'}
                                          </span>
                                        </span>
                                      </div>

                                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-gray-500 dark:text-zinc-400 mb-2">
                                        <span className="text-[11px] font-mono text-gray-400 dark:text-zinc-500 shrink-0">
                                          Ticket ID:{' '}
                                          <strong className="font-bold text-adv-slate dark:text-black">
                                            {checkin.ticketCode}
                                          </strong>
                                        </span>
                                      </div>

                                      <div className="flex items-center gap-x-2.5 text-[10px] sm:text-[11px] font-bold text-gray-400 dark:text-zinc-400 uppercase tracking-wider">
                                        {priceDisplay && (
                                          <span className="text-adv-orange shrink-0 font-mono font-black">
                                            {priceDisplay}
                                          </span>
                                        )}
                                        {checkin.checkedInAt && (
                                          <>
                                            {priceDisplay && (
                                              <span className="w-1 h-1 rounded-full bg-gray-300 dark:bg-zinc-700" />
                                            )}
                                            <span className="flex items-center gap-1 font-mono font-bold lowercase text-emerald-500 shrink-0">
                                              <Clock className="w-3 h-3 shrink-0" />
                                              <span>{formatTimeToHHMM(checkin.checkedInAt)}</span>
                                            </span>
                                          </>
                                        )}
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-2 border-t sm:border-t-0 pt-2.5 sm:pt-0 border-gray-100 dark:border-zinc-800/80 shrink-0 w-full sm:w-auto">
                                      <div
                                        className={`grid ${answerCount > 0 ? 'grid-cols-2' : 'grid-cols-1'} sm:flex sm:flex-col items-center sm:items-end gap-2 w-full sm:w-auto`}
                                      >
                                        {answerCount > 0 ? (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setSelectedAttendeeForAnswers({
                                                attendeeName: checkin.attendeeName || 'Attendee',
                                                ticketType: checkin.ticketType,
                                                ticketId: checkin.ticketCode,
                                                email: checkin.attendeeEmail || undefined,
                                                phone: checkin.attendeePhone || undefined,
                                                time: checkin.checkedInAt,
                                                customAnswers: combinedAnswers,
                                              })
                                            }
                                            className="w-full sm:w-[138px] h-9 px-3 rounded-xl bg-orange-500/10 hover:bg-orange-500/20 text-adv-orange shrink-0 border border-orange-500/20 text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap active:scale-95 shadow-2xs"
                                          >
                                            <Eye className="w-3.5 h-3.5 shrink-0" />
                                            <span>{t.viewAnswers}</span>
                                          </button>
                                        ) : null}

                                        <div
                                          className="w-full sm:w-[138px] h-9 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60 shadow-2xs select-none shrink-0 whitespace-nowrap"
                                          title={
                                            checkin.checkedInAt
                                              ? `${t.checkedIn} @ ${formatTimeToHHMM(checkin.checkedInAt)}`
                                              : t.checkedIn
                                          }
                                        >
                                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                          <span>{t.checkedIn}</span>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                </motion.div>
                              );
                            })}

                            {totalScannerPages > 1 ? (
                              <div className="flex flex-col xs:flex-row items-center justify-between gap-3 pt-3 mt-2.5 border-t border-gray-100 dark:border-zinc-800/80">
                                <div className="text-xs font-semibold text-gray-500 dark:text-zinc-400 text-center xs:text-left">
                                  {lang === 'lo'
                                    ? `ສະແດງ ${(safePage - 1) * CHECKINS_PER_PAGE + 1}-${Math.min(safePage * CHECKINS_PER_PAGE, filteredCheckins.length)} ຈາກ ${filteredCheckins.length} ຄົນ`
                                    : `Showing ${(safePage - 1) * CHECKINS_PER_PAGE + 1}-${Math.min(safePage * CHECKINS_PER_PAGE, filteredCheckins.length)} of ${filteredCheckins.length}`}
                                </div>

                                <div className="flex items-center gap-1.5 select-none">
                                  <button
                                    type="button"
                                    onClick={() => setScannerPage((prev) => Math.max(prev - 1, 1))}
                                    disabled={safePage === 1}
                                    className="h-9 px-2.5 sm:px-3 rounded-xl border border-gray-200 dark:border-zinc-800 text-xs font-bold flex items-center gap-1 text-gray-700 dark:text-zinc-300 hover:bg-gray-100 dark:hover:bg-zinc-800 disabled:opacity-35 disabled:hover:bg-transparent transition-all cursor-pointer disabled:cursor-not-allowed active:scale-95"
                                  >
                                    <ChevronLeft className="w-4 h-4" />
                                    <span className="hidden xs:inline">
                                      {lang === 'lo' ? 'ກ່ອນໜ້າ' : 'Prev'}
                                    </span>
                                  </button>

                                  <div className="flex items-center gap-1">
                                    {Array.from({ length: totalScannerPages }, (_, i) => i + 1)
                                      .filter(
                                        (p) =>
                                          p === 1 ||
                                          p === totalScannerPages ||
                                          Math.abs(p - safePage) <= 1,
                                      )
                                      .map((pageNum, idx, arr) => (
                                        <React.Fragment key={pageNum}>
                                          {idx > 0 && arr[idx - 1] !== pageNum - 1 && (
                                            <span className="text-gray-400 dark:text-zinc-500 text-xs px-0.5">
                                              ...
                                            </span>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() => setScannerPage(pageNum)}
                                            className={`min-w-9 h-9 px-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                                              safePage === pageNum
                                                ? 'bg-adv-orange text-black shadow-xs'
                                                : 'border border-gray-200 dark:border-zinc-800 text-gray-700 dark:text-zinc-300 hover:bg-gray-100 dark:hover:bg-zinc-800'
                                            }`}
                                          >
                                            {pageNum}
                                          </button>
                                        </React.Fragment>
                                      ))}
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      setScannerPage((prev) =>
                                        Math.min(prev + 1, totalScannerPages),
                                      )
                                    }
                                    disabled={safePage === totalScannerPages}
                                    className="h-9 px-2.5 sm:px-3 rounded-xl border border-gray-200 dark:border-zinc-800 text-xs font-bold flex items-center gap-1 text-gray-700 dark:text-zinc-300 hover:bg-gray-100 dark:hover:bg-zinc-800 disabled:opacity-35 disabled:hover:bg-transparent transition-all cursor-pointer disabled:cursor-not-allowed active:scale-95"
                                  >
                                    <span className="hidden xs:inline">
                                      {lang === 'lo' ? 'ຖັດໄປ' : 'Next'}
                                    </span>
                                    <ChevronRight className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            ) : filteredCheckins.length > 0 ? (
                              <div className="pt-2.5 mt-2 border-t border-gray-100 dark:border-zinc-800/80 text-[11px] font-bold text-gray-400 dark:text-zinc-400 text-center sm:text-left">
                                {lang === 'lo'
                                  ? `ສະແດງທັງໝົດ ${filteredCheckins.length} ຄົນ`
                                  : `Showing all ${filteredCheckins.length} verified attendees`}
                              </div>
                            ) : null}
                          </>
                        );
                      })()
                    )}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </main>

      {/* Questionnaire Answers Modal */}
      <AnimatePresence>
        {selectedAttendeeForAnswers && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
            onClick={() => setSelectedAttendeeForAnswers(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className={`max-w-2xl w-full max-h-[90vh] flex flex-col rounded-3xl sm:rounded-[2.5rem] shadow-2xl border overflow-hidden ${
                theme === 'dark'
                  ? 'bg-zinc-900 border-zinc-800 text-black'
                  : 'bg-white border-gray-200 text-gray-900'
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="p-5 sm:p-6 border-b border-gray-200 dark:border-zinc-800 flex items-start justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base sm:text-lg font-black truncate text-gray-900 dark:text-black">
                        {selectedAttendeeForAnswers.attendeeName}
                      </h3>
                      <span className="w-fit px-2 py-0.5 bg-adv-slate dark:bg-zinc-800 text-white rounded-lg text-[9px] font-black uppercase tracking-widest">
                        {selectedAttendeeForAnswers.ticketType || 'Standard'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-gray-500 dark:text-zinc-400 mt-0.5 font-medium">
                      <span>
                        <strong className="font-mono text-gray-900 dark:text-zinc-200">
                          {selectedAttendeeForAnswers.ticketId}
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedAttendeeForAnswers(null)}
                  className="p-2 rounded-xl text-gray-400 hover:text-gray-600 dark:hover:text-black hover:bg-gray-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-4">
                <div
                  className={`p-4 rounded-2xl border grid grid-cols-2 gap-3 text-xs ${
                    theme === 'dark'
                      ? 'bg-zinc-950/60 border-zinc-800 text-black'
                      : 'bg-gray-50 border-gray-200 text-gray-900'
                  }`}
                >
                  <div>
                    <span className="text-gray-500 dark:text-zinc-400 block text-[10px] uppercase font-bold">
                      {t.time}
                    </span>
                    <span className="font-bold text-gray-900 dark:text-zinc-100 truncate block font-mono">
                      {formatTimeToHHMM(
                        selectedAttendeeForAnswers.time,
                        selectedAttendeeForAnswers.timestamp,
                      ) || '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-500 dark:text-zinc-400 block text-[10px] uppercase font-bold">
                      {t.checkedIn}
                    </span>
                    <span className="font-bold flex items-center gap-1 text-emerald-500 shrink-0">
                      <CheckCircle2 className="w-3 h-3" />
                      Verified
                    </span>
                  </div>
                </div>

                <div className="space-y-3 pt-2">
                  <h4 className="text-xs font-black uppercase tracking-wider text-gray-900 dark:text-zinc-100 flex items-center gap-1.5">
                    <CheckSquare className="w-3.5 h-3.5 text-adv-orange shrink-0" />
                    <span>
                      {t.questionnaireAnswers} (
                      {Object.keys(selectedAttendeeForAnswers.customAnswers || {}).length})
                    </span>
                  </h4>

                  {!selectedAttendeeForAnswers.customAnswers ||
                  Object.keys(selectedAttendeeForAnswers.customAnswers).length === 0 ? (
                    <div className="py-8 text-center text-gray-500 dark:text-zinc-400 text-xs font-bold">
                      {lang === 'lo'
                        ? 'ບໍ່ມີຂໍ້ມູນຄຳຕອບແບບສອບຖາມສຳລັບປີ້ໃບນີ້'
                        : 'No questionnaire answers recorded for this ticket.'}
                    </div>
                  ) : (
                    Object.entries(selectedAttendeeForAnswers.customAnswers).map(
                      ([key, val], idx) => {
                        const qConfig = (selectedEvent as any)?.attendeeQuestions?.find(
                          (q: any) => q.id === key || q.label === key || q.title === key,
                        );
                        const qTitle = qConfig?.label || qConfig?.title || key;
                        const qType = qConfig?.type || 'text';
                        const formattedVal = Array.isArray(val)
                          ? val.join(', ')
                          : typeof val === 'boolean'
                            ? val
                              ? 'Yes'
                              : 'No'
                            : String(val);

                        return (
                          <div
                            key={idx}
                            className={`p-4 rounded-2xl border transition-all ${
                              theme === 'dark'
                                ? 'bg-zinc-950/40 border-zinc-800 text-zinc-100'
                                : 'bg-white border-gray-200 text-gray-900 shadow-xs'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <span className="text-xs font-black text-gray-900 dark:text-zinc-100 flex items-center gap-1.5">
                                <span className="w-5 h-5 rounded-full bg-orange-500/10 text-adv-orange shrink-0 text-[10px] font-black flex items-center justify-center">
                                  {idx + 1}
                                </span>
                                <span className="text-gray-900 dark:text-black font-black">
                                  {qTitle}
                                </span>
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[9px] font-bold uppercase ${
                                  theme === 'dark'
                                    ? 'bg-zinc-800 text-zinc-300'
                                    : 'bg-gray-100 text-gray-700'
                                }`}
                              >
                                {qType}
                              </span>
                            </div>

                            <div
                              className={`p-3.5 rounded-xl border text-sm font-semibold leading-relaxed ${
                                theme === 'dark'
                                  ? 'bg-zinc-900 border-zinc-750 text-zinc-100'
                                  : 'bg-gray-50 border-gray-200 text-gray-900'
                              }`}
                            >
                              {formattedVal || '-'}
                            </div>
                          </div>
                        );
                      },
                    )
                  )}
                </div>
              </div>

              {/* Footer */}
              <div className="p-4 sm:p-5 border-t border-gray-200 dark:border-zinc-800 bg-gray-50 dark:bg-zinc-950/40 flex items-center justify-end gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedAttendeeForAnswers(null)}
                  className="px-5 py-2 rounded-xl bg-adv-orange text-black font-bold text-xs shadow-xs hover:opacity-90 transition-opacity cursor-pointer"
                >
                  {t.close}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
