import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Keyboard,
  Loader2,
  Settings,
  ShieldCheck,
  UserRound,
  Users,
} from 'lucide-react';
import { LaoEvent } from '../data/events';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { api, type BackendCheckIn, type ScannerEvent } from '../lib/api';
import { fromBackendEvent } from '../lib/eventPayload';
import { formatEventDateDDMMYYYY, todayInLaos } from '../lib/dateFormat';
import SEO from '../components/SEO';
import { Sheet } from '../components/scanner/Sheet';
import { CheckinList } from '../components/scanner/CheckinList';
import { ScanCamera } from '../components/scanner/ScanCamera';
import {
  ScanResult,
  ScanSuccess,
  type CheckedIn,
  type ScannedTicket,
  type TicketProblem,
} from '../components/scanner/ScanResult';
import {
  answerRows,
  laosDateTime,
  scannerText,
  typedTicketCode,
  whenOf,
} from '../components/scanner/scannerText';
import { hasAccountSession } from '../lib/authAccess';
import {
  fromStaffKey,
  inChatAppBrowser,
  savedStaffPass,
  scannerPath,
  staffLinkPath,
} from '../lib/staffLink';
import { playScanSound, unlockScanSound } from '../lib/scanSound';
import { safeStorage } from '../lib/storage';

// How long the green "checked in" screen stays before the camera goes on.
const SUCCESS_MS = 1800;
// The guest often still holds the ticket in front of the camera. It is ignored until it has been
// out of view this long, so its own guest is not reported as "already used".
const SAME_TICKET_MS = 2500;

export default function StaffScanner() {
  const [searchParams] = useSearchParams();
  const { eventRef, staffKey } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { lang, toggleLanguage } = useLanguage();
  const { user, token, loading: accountLoading } = useAuth();
  // A staff link is a pass of its own: it works with no account and wins over a signed-in one.
  const [pass] = useState(() => {
    const key = staffKey || searchParams.get('k');
    const linked = key ? fromStaffKey(key) : searchParams.get('staff');
    const ref = eventRef || searchParams.get('eventId') || '';
    return {
      id: linked || (key ? null : savedStaffPass.get(ref)),
      broken: Boolean(key) && !linked,
      ref,
    };
  });
  const usesLink = Boolean(pass.id) || pass.broken;
  const signedIn = hasAccountSession(user, token);
  const authLoading = !usesLink && accountLoading;
  const canScan = usesLink || signedIn;
  const auth = useMemo(
    () => (pass.id ? { token: null, staffKey: pass.id } : { token }),
    [pass.id, pass.id ? null : token],
  );
  const t = scannerText[lang === 'lo' ? 'lo' : 'en'];

  const [scannerEvents, setScannerEvents] = useState<ScannerEvent[]>([]);
  const [eventId, setEventId] = useState<string>('');
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState(false);
  const [eventsAttempt, setEventsAttempt] = useState(0);
  // Why the scanner did not open: each staff link is for one event.
  const [linkProblem, setLinkProblem] = useState<'noAccess' | 'removed' | 'noEvent' | null>(null);
  const staffName = scannerEvents.find((ev) => ev.id === eventId)?.staffName;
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
          pass.id && inChatAppBrowser() ? staffLinkPath(pass.id) : scannerPath(match);
        if (address !== location.pathname + location.search) navigate(address, { replace: true });
      }
      if (!match) setLinkProblem(!requested && allowed.length > 1 ? 'noEvent' : 'noAccess');
    };
    load().finally(() => {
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
      // One ticket type without a limit means the event has no total to count towards.
      if (selectedEvent.ticketTiers.some((tier) => tier.available === Infinity)) return 0;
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
      const sumZones = selectedEvent.seatingZones.reduce(
        (sum, z) => sum + (Number(z.capacity) || 0),
        0,
      );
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
  const [cameraError, setCameraError] = useState(false);
  const [sheet, setSheet] = useState<'code' | 'guests' | 'settings' | null>(null);
  const [busy, setBusy] = useState(false);
  const [checkins, setCheckins] = useState<BackendCheckIn[]>([]);
  const [scannedTicket, setScannedTicket] = useState<ScannedTicket | null>(null);
  const [success, setSuccess] = useState<CheckedIn | null>(null);
  const [soundOn, setSoundOn] = useState(() => safeStorage.getItem('scannerSound') !== 'off');
  const [fastMode, setFastMode] = useState(() => safeStorage.getItem('scannerFast') === 'on');
  const successTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(successTimer.current), []);
  // The code the camera must not read again yet. `held`: keep ignoring it while it stays in view.
  const ignored = useRef({ code: '', until: 0, held: false });
  // A check-in whose reply was lost: it may have worked on the server.
  const lostReplyFor = useRef('');
  const lastListAt = useRef(0);
  const activeEventRef = useRef(eventId);
  activeEventRef.current = eventId;

  /** Tell staff the result without looking at the phone. iPhones cannot vibrate from a website. */
  const signal = (kind: 'ok' | 'stop') => {
    if (soundOn) playScanSound(kind);
    if ('vibrate' in navigator) navigator.vibrate(kind === 'ok' ? [100, 50, 100] : [300, 100, 300]);
  };

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | undefined>(undefined);

  const showToast = useCallback((text: string) => {
    setToastMessage(text);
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

  /** Show the green screen, then let the camera go on by itself. */
  const showSuccess = (ticket: ScannedTicket) => {
    signal('ok');
    setScannedTicket(null);
    setManualCode('');
    setToastMessage(null);
    ignored.current = {
      code: ticket.code,
      until: Date.now() + SUCCESS_MS + SAME_TICKET_MS,
      held: true,
    };
    setSuccess(ticket);
    clearTimeout(successTimer.current);
    successTimer.current = window.setTimeout(() => setSuccess(null), SUCCESS_MS);
  };

  const nextTicket = () => {
    if (scannedTicket)
      ignored.current = {
        code: scannedTicket.code,
        until: Date.now() + SAME_TICKET_MS,
        held: false,
      };
    setScannedTicket(null);
    setManualCode('');
  };

  const lookupTicket = async (text: string, fromCamera = false) => {
    const code = text.trim();
    if (!code || !eventId || busy) return;

    setBusy(true);
    try {
      const res = await api.lookupTicket(code, eventId, auth);
      if (activeEventRef.current !== eventId) return;
      // A bad connection says nothing about the ticket, so never call it invalid.
      if (!res.ok && res.status !== 404 && res.status !== 409) {
        signal('stop');
        // The camera still sees this ticket: wait before trying it again.
        ignored.current = { code, until: Date.now() + 3000, held: false };
        showToast(
          res.status === 403 || res.status === 410
            ? lang === 'lo'
              ? 'ທ່ານບໍ່ມີສິດສະແກນງານນີ້ແລ້ວ. ຕິດຕໍ່ຜູ້ຈັດງານ.'
              : 'You can no longer scan this event. Contact the organizer.'
            : res.status === 401
              ? lang === 'lo'
                ? 'ໝົດເວລາເຂົ້າສູ່ລະບົບ. ກະລຸນາເຂົ້າສູ່ລະບົບໃໝ່.'
                : 'You are signed out. Please sign in again.'
              : lang === 'lo'
                ? 'ກວດສອບປີ້ບໍ່ໄດ້. ກວດເບິ່ງອິນເຕີເນັດ ແລ້ວລອງໃໝ່.'
                : 'Could not check this ticket. Check the internet and try again.',
        );
        return;
      }

      const refuse = (
        problem: TicketProblem,
        ticketId = code,
        guest?: { attendeeName?: string | null; tierName?: string | null },
      ) => {
        signal('stop');
        setScannedTicket({
          code,
          ticketId,
          attendeeName: guest?.attendeeName || '',
          ticketType: guest?.tierName || '',
          problem,
          answers: [],
        });
      };
      const ticket = res.data?.ticket;
      if (!res.ok || !ticket) return refuse(res.status === 409 ? 'otherEvent' : 'unknown');
      if (ticket.eventId && String(ticket.eventId) !== String(eventId))
        return refuse('otherEvent', ticket.ticketCode);
      if (ticket.itemStatus === 'refunded' || ticket.itemStatus === 'void')
        return refuse('cancelled', ticket.ticketCode, ticket);
      if (ticket.orderStatus !== 'confirmed') return refuse('unpaid', ticket.ticketCode, ticket);
      if (ticket.refundWaiting && !ticket.alreadyCheckedIn)
        return refuse('refundWaiting', ticket.ticketCode, ticket);

      const known = checkins.find((c) => c.ticketCode === ticket.ticketCode);
      const scanned: ScannedTicket = {
        code,
        ticketId: ticket.ticketCode,
        attendeeName: ticket.attendeeName || t.guest,
        ticketType: ticket.tierName,
        alreadyCheckedIn: Boolean(ticket.alreadyCheckedIn || known),
        checkedInAt: ticket.checkedInAt || known?.checkedInAt || undefined,
        checkedInStaff: ticket.checkedInBy || known?.checkedInBy || known?.gate || undefined,
        visitDate: ticket.selectedDate?.slice(0, 10) || ticket.opensOn || ticket.endedOn || undefined,
        visitTime: ticket.selectedTime || undefined,
        wrongDay: Boolean(ticket.wrongDay || ticket.opensOn || ticket.endedOn),
        opensOn: ticket.opensOn || undefined,
        endedOn: ticket.endedOn || undefined,
        group: ticket.group,
        answers: answerRows(
          ticket.customAnswers || known?.customAnswers,
          t,
        ),
      };
      const good = !scanned.alreadyCheckedIn && !scanned.wrongDay;

      const mustRead = ticket.mustRead ?? scanned.answers.length > 0;
      // Only a ticket with nothing to question or read goes through without a tap.
      if (fastMode && fromCamera && good && !mustRead) {
        const result = await sendCheckIn(scanned);
        if (activeEventRef.current !== eventId) return;
        if (result?.isNew) return showSuccess(scanned);
        // Used at another gate a moment ago, or no reply: stop and let staff decide.
        signal('stop');
        setScannedTicket(result ? { ...scanned, ...result.used } : scanned);
        return;
      }

      signal(good ? 'ok' : 'stop');
      setScannedTicket(scanned);
    } finally {
      setBusy(false);
    }
  };

  const handleScan = (text: string) => {
    const now = Date.now();
    const skip = ignored.current;
    if (text.trim() === skip.code && now < skip.until) {
      if (skip.held) skip.until = Math.max(skip.until, now + SAME_TICKET_MS);
      return;
    }
    // The camera stays on behind an answer, but reads nothing new until it is closed.
    if (scannedTicket || success) return;
    void lookupTicket(text, true);
  };

  /** Check one ticket in. Returns null, with a message shown, when it did not work. */
  const sendCheckIn = async (ticket: ScannedTicket) => {
    const res = await api.scanCheckin(
      { ticketCode: ticket.ticketId, eventId: String(eventId), gate: staffLabel || undefined },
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
      used: {
        alreadyCheckedIn: true,
        checkedInAt: confirmed.checkedInAt,
        checkedInStaff: confirmed.checkedInBy || confirmed.gate || undefined,
      },
    };
  };

  const confirmCheckIn = async () => {
    const ticket = scannedTicket;
    if (!ticket || ticket.problem || ticket.alreadyCheckedIn || ticket.wrongDay || !eventId || busy)
      return;

    setBusy(true);
    try {
      const result = await sendCheckIn(ticket);
      if (result?.isNew) return showSuccess(ticket);
      signal('stop');
      if (result) setScannedTicket({ ...ticket, ...result.used });
    } finally {
      setBusy(false);
    }
  };

  const openCamera = () => {
    if (soundOn) unlockScanSound();
    setCameraError(false);
    setIsCameraActive(true);
  };

  // A booking event runs for weeks, so its number is about today.
  const isBooking = selectedEvent.dateType === 'booking';
  const today = todayInLaos();
  const insideCount = isBooking
    ? checkins.filter((c) => laosDateTime(c.checkedInAt).day === today).length
    : checkins.length;
  const total = isBooking ? 0 : totalCapacity;

  const languageButton = (
    <button
      type="button"
      onClick={toggleLanguage}
      aria-label={lang === 'lo' ? 'Switch to English' : 'ປ່ຽນເປັນພາສາລາວ'}
      className="grid h-11 min-w-11 shrink-0 cursor-pointer place-items-center rounded-full bg-gray-100 px-3 text-sm font-bold"
    >
      {lang === 'lo' ? 'LA' : 'EN'}
    </button>
  );
  const notice = (content: React.ReactNode) => (
    <div className="grid min-h-dvh place-items-center bg-adv-gray p-4 text-adv-slate">
      <main className="w-full max-w-sm space-y-4 rounded-3xl bg-white p-6 text-center shadow-sm">
        {content}
        <div className="flex items-center justify-center gap-4 pt-2">
          <img src="/pasopkan_logo.png" alt="Pasopkan" className="h-9 w-auto" />
          {languageButton}
        </div>
      </main>
    </div>
  );

  if (authLoading || eventsLoading) {
    return (
      <div role="status" className="grid min-h-dvh place-items-center bg-adv-gray text-adv-slate">
        <Loader2 className="h-8 w-8 animate-spin text-adv-orange" aria-hidden="true" />
        <span className="sr-only">{lang === 'lo' ? 'ກຳລັງໂຫຼດ...' : 'Loading...'}</span>
      </div>
    );
  }

  if (!canScan) {
    return notice(
      <>
        <ShieldCheck className="mx-auto h-12 w-12 text-adv-orange" aria-hidden="true" />
        <h1 className="text-xl font-black">
          {lang === 'lo' ? 'ສະແກນປີ້ສຳລັບພະນັກງານ' : 'Staff ticket scan'}
        </h1>
        <p className="text-base text-gray-600">
          {lang === 'lo'
            ? 'ພະນັກງານ: ເປີດລິ້ງທີ່ຜູ້ຈັດງານສົ່ງໃຫ້ທ່ານອີກຄັ້ງ. ບໍ່ຕ້ອງມີບັນຊີ.'
            : 'Staff: open the link the organizer sent you again. You do not need an account.'}
        </p>
        <Link
          to="/login"
          state={{ returnTo: location.pathname + location.search }}
          className="flex min-h-12 items-center justify-center rounded-2xl bg-adv-orange px-6 text-base font-black text-black"
        >
          {lang === 'lo' ? 'ຜູ້ຈັດງານ: ເຂົ້າສູ່ລະບົບ' : 'Organizer: sign in'}
        </Link>
      </>,
    );
  }

  if (eventsError) {
    return notice(
      <>
        <p role="alert" className="text-lg font-bold">
          {lang === 'lo' ? 'ໂຫຼດງານຂອງທ່ານບໍ່ໄດ້.' : 'Could not load your events.'}
        </p>
        <button
          type="button"
          onClick={() => setEventsAttempt((n) => n + 1)}
          className="min-h-12 w-full cursor-pointer rounded-2xl bg-adv-orange text-base font-black text-black"
        >
          {lang === 'lo' ? 'ລອງໃໝ່' : 'Try again'}
        </button>
      </>,
    );
  }

  if (scannerEvents.length === 0) {
    return notice(
      <>
        <ShieldCheck className="mx-auto h-12 w-12 text-adv-orange" aria-hidden="true" />
        <h1 className="text-xl font-black">
          {lang === 'lo' ? 'ເປີດເຄື່ອງສະແກນບໍ່ໄດ້' : 'The scanner cannot open'}
        </h1>
        <p className="text-base text-gray-600">
          {
            {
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
            }[linkProblem ?? 'noAccess']
          }
        </p>
      </>,
    );
  }

  const options = [
    {
      label: t.sound,
      hint: t.soundHint,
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
      label: t.fastMode,
      hint: t.fastHint,
      on: fastMode,
      change: (on: boolean) => {
        setFastMode(on);
        safeStorage.setItem('scannerFast', on ? 'on' : 'off');
      },
    },
  ];

  const answered = Boolean(scannedTicket || success);
  const last = checkins[0];
  const tools = [
    { id: 'code', label: t.typeCode, Icon: Keyboard },
    { id: 'guests', label: t.guestList, Icon: Users },
    { id: 'settings', label: t.settings, Icon: Settings },
  ] as const;

  return (
    // One screen that never scrolls. The camera is always on top: large while staff look for a
    // code, small when there is an answer to read below it.
    <div className="flex h-dvh flex-col overflow-hidden bg-adv-gray text-adv-slate">
      <SEO
        title={lang === 'lo' ? 'ສະແກນກວດປີ້' : 'Staff Ticket Scanner'}
        description="Gate staff QR ticket verification scanner for Pasopkan events."
        noindex={true}
      />

      <header className="shrink-0 bg-white">
        <div className="mx-auto w-full max-w-xl px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <div className="flex items-center gap-3">
            <img src="/pasopkan_mark.png" alt="Pasopkan" className="h-11 w-auto shrink-0" />
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-lg font-black leading-tight">{selectedEvent.title}</h1>
              {staffName && (
                <p className="flex items-center gap-1.5 text-sm font-bold">
                  <UserRound className="h-4 w-4 shrink-0 text-adv-orange" aria-hidden="true" />
                  <span className="sr-only">{t.staff}: </span>
                  <span className="truncate">
                    {staffName}
                    {/* Without a gate of its own, the label is the name again. */}
                    {staffLabel !== staffName && ` · ${staffLabel}`}
                  </span>
                </p>
              )}
              <p className="truncate text-sm text-gray-600">
                {[
                  !staffName && staffLabel,
                  !isBooking && selectedEvent.date && formatEventDateDDMMYYYY(selectedEvent.date),
                  selectedEvent.venue || selectedEvent.location,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            {selectedEvent.image && (
              <img
                src={selectedEvent.image}
                alt=""
                className="h-12 w-12 shrink-0 rounded-2xl bg-gray-100 object-cover"
              />
            )}
          </div>
          <p className="mt-2.5 flex items-baseline gap-1.5 text-sm font-bold text-gray-600">
            <span className="text-2xl font-black leading-none tabular-nums text-emerald-700">
              {insideCount.toLocaleString()}
            </span>
            <span>{isBooking ? t.checkedInToday : t.checkedIn}</span>
            {total > 0 && (
              <span className="ml-auto tabular-nums">
                {t.of} {total.toLocaleString()} {t.places}
              </span>
            )}
          </p>
          {total > 0 && (
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-gray-200" aria-hidden="true">
              <div
                className="h-full rounded-full bg-emerald-500 transition-[width]"
                style={{ width: `${Math.min(100, (insideCount / total) * 100)}%` }}
              />
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col gap-3 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div
          className={`overflow-hidden rounded-3xl bg-adv-deep text-white ${
            answered ? `h-[15dvh] shrink-0 ${isCameraActive ? '' : 'hidden'}` : 'min-h-0 flex-1'
          }`}
        >
          {isCameraActive ? (
            <ScanCamera
              t={t}
              busy={busy}
              answered={answered}
              fast={fastMode}
              onCode={handleScan}
              onClose={() => setIsCameraActive(false)}
              onError={() => {
                setIsCameraActive(false);
                setCameraError(true);
              }}
              onNoLight={() => showToast(t.noLight)}
            />
          ) : (
            <button
              type="button"
              onClick={openCamera}
              className="flex h-full w-full cursor-pointer flex-col items-center justify-center gap-5 overflow-y-auto p-5 text-center text-white"
            >
              <span className="grid h-24 w-24 shrink-0 place-items-center rounded-full bg-adv-orange text-black">
                {busy ? (
                  <Loader2 className="h-12 w-12 animate-spin" aria-hidden="true" />
                ) : (
                  <Camera className="h-12 w-12" aria-hidden="true" />
                )}
              </span>
              <span>
                <span className="block text-3xl font-black leading-tight">{t.openCamera}</span>
                {!cameraError && (
                  <span className="mt-1 block text-base text-gray-300">{t.openCameraHint}</span>
                )}
              </span>
              {cameraError && (
                <span
                  role="alert"
                  className="flex items-start gap-2 rounded-2xl bg-white p-3 text-left text-sm font-bold text-red-700"
                >
                  <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
                  {t.cameraError}
                </span>
              )}
            </button>
          )}
        </div>

        {scannedTicket && (
          <ScanResult
            key={scannedTicket.ticketId}
            ticket={scannedTicket}
            t={t}
            lang={lang}
            busy={busy}
            onConfirm={() => void confirmCheckIn()}
            onNext={nextTicket}
          />
        )}
        {success && (
          <ScanSuccess guest={success} t={t} lang={lang} onDone={() => setSuccess(null)} />
        )}
        {!answered && (
          <>
            {last && (
              <p className="flex shrink-0 items-center gap-3 rounded-2xl bg-white px-4 py-3">
                <CheckCircle2 className="h-7 w-7 shrink-0 text-emerald-600" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-gray-600">{t.lastGuest}</span>
                  <span className="block truncate text-base font-black">
                    {[last.attendeeName || t.guest, last.ticketType].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-bold tabular-nums text-emerald-700">
                  {whenOf(last.checkedInAt)}
                </span>
              </p>
            )}
            <div className="grid shrink-0 grid-cols-3 gap-3">
              {tools.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setSheet(id)}
                  className="flex min-h-[4.5rem] min-w-0 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl bg-white px-1 py-2 text-sm font-bold active:scale-[0.98]"
                >
                  <Icon className="h-6 w-6 text-adv-orange" aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
          </>
        )}
      </main>

      {sheet === 'code' && (
        <Sheet title={t.typeCodeTitle} closeLabel={t.close} atTop onClose={() => setSheet(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (soundOn) unlockScanSound();
              setSheet(null);
              void lookupTicket(typedTicketCode(manualCode));
            }}
          >
            <label htmlFor="ticket-code" className="block pb-3 text-base text-gray-600">
              {t.typeCodeHint}
            </label>
            <div className="space-y-3">
              <input
                id="ticket-code"
                data-focus
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="48291736-1"
                autoCapitalize="characters"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="search"
                className="h-16 w-full rounded-2xl border-2 border-gray-300 bg-white px-4 font-mono text-xl text-adv-slate placeholder:text-gray-500 focus:border-adv-orange focus:outline-none focus:ring-2 focus:ring-adv-orange/40"
              />
              <button
                type="submit"
                disabled={busy || !manualCode.trim()}
                className="h-14 w-full cursor-pointer rounded-2xl bg-adv-orange px-5 text-lg font-black text-black disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600"
              >
                {t.check}
              </button>
            </div>
          </form>
        </Sheet>
      )}
      {sheet === 'guests' && (
        <Sheet
          title={t.guestList}
          subtitle={`${checkins.length.toLocaleString()} ${t.checkedIn}`}
          closeLabel={t.close}
          onClose={() => setSheet(null)}
        >
          <CheckinList checkins={checkins} t={t} />
        </Sheet>
      )}
      {sheet === 'settings' && (
        <Sheet title={t.settings} closeLabel={t.close} onClose={() => setSheet(null)}>
          <div className="divide-y divide-gray-200">
            {options.map((option) => (
              <button
                key={option.label}
                type="button"
                role="switch"
                aria-checked={option.on}
                onClick={() => option.change(!option.on)}
                className="flex min-h-20 w-full cursor-pointer items-center justify-between gap-4 py-3 text-left"
              >
                <span>
                  <span className="block text-lg font-black">{option.label}</span>
                  <span className="block text-sm text-gray-600">{option.hint}</span>
                </span>
                <span
                  aria-hidden="true"
                  className={`flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition-colors ${
                    option.on ? 'bg-emerald-600' : 'bg-gray-400'
                  }`}
                >
                  <span
                    className={`h-6 w-6 rounded-full bg-white transition-transform ${
                      option.on ? 'translate-x-6' : ''
                    }`}
                  />
                </span>
              </button>
            ))}
            <div className="flex min-h-20 items-center justify-between gap-4 py-3">
              <span className="text-lg font-black">{t.language}</span>
              <div
                role="group"
                aria-label={t.language}
                className="flex shrink-0 rounded-xl bg-gray-100 p-1"
              >
                {(['lo', 'en'] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    lang={code}
                    aria-pressed={lang === code}
                    onClick={() => lang !== code && toggleLanguage()}
                    className={`h-11 cursor-pointer rounded-lg px-4 text-sm font-bold ${
                      lang === code ? 'bg-adv-slate text-white' : 'text-gray-700'
                    }`}
                  >
                    {code === 'lo' ? 'ລາວ' : 'English'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Sheet>
      )}
      {toastMessage &&
        createPortal(
          <div
            role="alert"
            className="pointer-events-none fixed inset-x-0 top-[max(1rem,env(safe-area-inset-top))] z-[300] mx-auto w-full max-w-md px-4"
          >
            <p className="flex items-start gap-2.5 rounded-2xl bg-adv-deep p-4 text-base font-bold leading-snug text-white shadow-2xl">
              <AlertCircle className="h-6 w-6 shrink-0 text-amber-400" aria-hidden="true" />
              {toastMessage}
            </p>
          </div>,
          document.body,
        )}
    </div>
  );
}
