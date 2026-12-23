import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import { AlertCircle, Camera, Flashlight, FlashlightOff, Loader2, ShieldCheck, X } from 'lucide-react';
import { LaoEvent } from '../data/events';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { api, type BackendCheckIn, type ScannerEvent } from '../lib/api';
import { fromBackendEvent } from '../lib/eventPayload';
import { formatEventDateDDMMYYYY, todayInLaos } from '../lib/dateFormat';
import SEO from '../components/SEO';
import { CheckinList } from '../components/scanner/CheckinList';
import {
  ScanResult,
  ScanSuccess,
  type CheckedIn,
  type ScannedTicket,
  type TicketProblem,
} from '../components/scanner/ScanResult';
import { answerRows, laosDateTime, scannerText } from '../components/scanner/scannerText';
import { hasAccountSession } from '../lib/authAccess';
import { fromStaffKey, inChatAppBrowser, savedStaffPass, scannerPath, toStaffKey } from '../lib/staffLink';
import { playScanSound, unlockScanSound } from '../lib/scanSound';
import { safeStorage } from '../lib/storage';
import { cameraConstraints } from '../lib/cameraConstraints';

/** Stands in for the camera when its code could not be downloaded. */
function CameraFailed({ onError }: { onError?: (err: unknown) => void }) {
  useEffect(() => onError?.(new Error('The scanner did not load')), []);
  return null;
}

const LazyScanner = React.lazy(
  () =>
    import('../lib/qrScanner')
      .then((module) => ({ default: module.Scanner }))
      .catch(() => ({ default: CameraFailed })) as Promise<{ default: React.ComponentType<any> }>,
);

// How long the green "checked in" screen stays before the camera goes on.
const SUCCESS_MS = 1800;
// The guest often still holds the ticket in front of the camera. It is ignored until it has been
// out of view this long, so its own guest is not reported as "already used".
const SAME_TICKET_MS = 2500;

export default function StaffScanner() {
  const [searchParams] = useSearchParams();
  const { eventRef } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { lang, toggleLanguage } = useLanguage();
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
  const t = scannerText[lang === 'lo' ? 'lo' : 'en'];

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
  const [cameraError, setCameraError] = useState(false);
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
    ignored.current = { code: ticket.code, until: Date.now() + SUCCESS_MS + SAME_TICKET_MS, held: true };
    setSuccess(ticket);
    clearTimeout(successTimer.current);
    successTimer.current = window.setTimeout(() => setSuccess(null), SUCCESS_MS);
  };

  const nextTicket = () => {
    if (scannedTicket)
      ignored.current = { code: scannedTicket.code, until: Date.now() + SAME_TICKET_MS, held: false };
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

      const refuse = (problem: TicketProblem, ticketId = code) => {
        signal('stop');
        setScannedTicket({ code, ticketId, attendeeName: '', ticketType: '', problem, answers: [] });
      };
      const ticket = res.data?.ticket;
      if (!res.ok || !ticket) return refuse(res.status === 409 ? 'otherEvent' : 'unknown');
      if (ticket.eventId && String(ticket.eventId) !== String(eventId))
        return refuse('otherEvent', ticket.ticketCode);
      if (ticket.itemStatus === 'refunded' || ticket.itemStatus === 'void')
        return refuse('cancelled', ticket.ticketCode);
      if (ticket.orderStatus !== 'confirmed') return refuse('unpaid', ticket.ticketCode);

      const known = checkins.find((c) => c.ticketCode === ticket.ticketCode);
      const scanned: ScannedTicket = {
        code,
        ticketId: ticket.ticketCode,
        attendeeName: ticket.attendeeName || t.guest,
        ticketType: ticket.tierName,
        alreadyCheckedIn: Boolean(ticket.alreadyCheckedIn || known),
        checkedInAt: ticket.checkedInAt || known?.checkedInAt || undefined,
        checkedInStaff: ticket.checkedInBy || known?.checkedInBy || known?.gate || undefined,
        visitDate: ticket.selectedDate?.slice(0, 10) || ticket.opensOn || undefined,
        visitTime: ticket.selectedTime || undefined,
        wrongDay: Boolean(ticket.wrongDay || ticket.opensOn),
        opensOn: ticket.opensOn || undefined,
        group: ticket.group,
        answers: answerRows(ticket.customAnswers || known?.customAnswers, selectedEvent.attendeeQuestions, t),
      };
      const good = !scanned.alreadyCheckedIn && !scanned.wrongDay;

      // Only a ticket with nothing to question goes through without a tap.
      if (fastMode && fromCamera && good) {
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
          showToast(t.noLight);
        }
      }
    } catch (err) {
      console.error('Failed to toggle torch', err);
      showToast(t.noLight);
    }
  };

  const handleScan = (text: string) => {
    const now = Date.now();
    const skip = ignored.current;
    if (text.trim() === skip.code && now < skip.until) {
      if (skip.held) skip.until = Math.max(skip.until, now + SAME_TICKET_MS);
      return;
    }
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
    setIsTorchOn(false);
    setIsCameraActive(true);
  };

  // A booking event runs for weeks, so its number is about today.
  const isBooking = selectedEvent.dateType === 'booking';
  const today = todayInLaos();
  const insideCount = isBooking
    ? checkins.filter((c) => laosDateTime(c.checkedInAt).day === today).length
    : checkins.length;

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

  return (
    <div className="min-h-dvh bg-adv-gray text-adv-slate" inert={Boolean(scannedTicket || success)}>
      <SEO
        title={lang === 'lo' ? 'ສະແກນກວດປີ້' : 'Staff Ticket Scanner'}
        description="Gate staff QR ticket verification scanner for Pasopkan events."
        noindex={true}
      />

      <header className="sticky top-0 z-40 border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2.5">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-black leading-tight">{selectedEvent.title}</h1>
            <p className="truncate text-sm text-gray-600">
              {[
                staffLabel,
                !isBooking && selectedEvent.date && formatEventDateDDMMYYYY(selectedEvent.date),
                selectedEvent.venue || selectedEvent.location,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          {languageButton}
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl grid-cols-1 gap-4 p-4 lg:grid-cols-2 lg:items-start">
        <div className="min-w-0 space-y-4">
          <div className="relative h-[min(46dvh,26rem)] min-h-72 overflow-hidden rounded-3xl bg-adv-deep text-white">
            {isCameraActive ? (
              <>
                <React.Suspense
                  fallback={
                    <div className="grid h-full place-items-center">
                      <Loader2 className="h-8 w-8 animate-spin" aria-hidden="true" />
                    </div>
                  }
                >
                  <LazyScanner
                    components={{ finder: false, torch: false }}
                    allowMultiple
                    constraints={cameraConstraints}
                    paused={Boolean(scannedTicket || success)}
                    // Its own beep is the same for good and bad tickets.
                    sound={false}
                    onScan={(results: Array<{ rawValue?: string }>) => {
                      if (results?.[0]?.rawValue) handleScan(results[0].rawValue);
                    }}
                    onError={(err: unknown) => {
                      console.error('Camera error:', err);
                      setIsCameraActive(false);
                      setCameraError(true);
                    }}
                  />
                </React.Suspense>

                <div className="pointer-events-none absolute inset-0 grid place-items-center pb-14">
                  <div className="relative aspect-square h-[72%]">
                    {[
                      'left-0 top-0 rounded-tl-2xl border-l-4 border-t-4',
                      'right-0 top-0 rounded-tr-2xl border-r-4 border-t-4',
                      'bottom-0 left-0 rounded-bl-2xl border-b-4 border-l-4',
                      'bottom-0 right-0 rounded-br-2xl border-b-4 border-r-4',
                    ].map((corner) => (
                      <span key={corner} className={`absolute h-10 w-10 border-adv-orange ${corner}`} />
                    ))}
                  </div>
                </div>

                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-black/70 p-2">
                  <button
                    type="button"
                    onClick={toggleTorch}
                    aria-label={isTorchOn ? t.lightOff : t.lightOn}
                    aria-pressed={isTorchOn}
                    className={`grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full ${
                      isTorchOn ? 'bg-adv-orange text-black' : 'bg-white/20'
                    }`}
                  >
                    {isTorchOn ? (
                      <FlashlightOff className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <Flashlight className="h-5 w-5" aria-hidden="true" />
                    )}
                  </button>
                  <span role="status" className="min-w-0 text-center text-sm font-bold">
                    {busy ? t.checking : t.pointCamera}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsCameraActive(false)}
                    aria-label={t.closeCamera}
                    className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full bg-white/20"
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
              </>
            ) : (
              <button
                type="button"
                onClick={openCamera}
                className="flex h-full w-full cursor-pointer flex-col items-center justify-center gap-4 p-6 text-center"
              >
                <span className="grid h-20 w-20 place-items-center rounded-full bg-adv-orange text-black">
                  <Camera className="h-10 w-10" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-2xl font-black">{t.openCamera}</span>
                  {!cameraError && (
                    <span className="mt-1 block text-base text-gray-300">{t.openCameraHint}</span>
                  )}
                </span>
                {cameraError && (
                  <span
                    role="alert"
                    className="flex items-start gap-2 rounded-xl bg-white p-3 text-left text-sm font-bold text-red-700"
                  >
                    <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
                    {t.cameraError}
                  </span>
                )}
              </button>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (soundOn) unlockScanSound();
              void lookupTicket(manualCode);
            }}
          >
            <label htmlFor="ticket-code" className="block pb-1.5 text-sm font-bold">
              {t.typeCode}
            </label>
            <div className="flex gap-2">
              <input
                id="ticket-code"
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="PSK-123456789012-1"
                autoCapitalize="characters"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="search"
                className="h-12 min-w-0 flex-1 rounded-2xl border border-gray-300 bg-white px-4 font-mono text-base text-adv-slate placeholder:text-gray-500 focus:border-adv-orange focus:outline-none focus:ring-2 focus:ring-adv-orange/40"
              />
              <button
                type="submit"
                disabled={busy || !manualCode.trim()}
                className="h-12 shrink-0 cursor-pointer rounded-2xl bg-adv-slate px-5 text-base font-black text-white disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600"
              >
                {t.check}
              </button>
            </div>
          </form>

          <div className="grid grid-cols-2 gap-3">
            {options.map((option) => (
              <button
                key={option.label}
                type="button"
                role="switch"
                aria-checked={option.on}
                onClick={() => option.change(!option.on)}
                className="cursor-pointer rounded-2xl bg-white p-3.5 text-left shadow-sm"
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-base font-black">{option.label}</span>
                  <span
                    aria-hidden="true"
                    className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                      option.on ? 'bg-emerald-600' : 'bg-gray-400'
                    }`}
                  >
                    <span
                      className={`h-5 w-5 rounded-full bg-white transition-transform ${
                        option.on ? 'translate-x-5' : ''
                      }`}
                    />
                  </span>
                </span>
                <span className="mt-1 block text-sm text-gray-600">{option.hint}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="min-w-0 space-y-4">
          <CheckinList
            title={isBooking ? t.checkedInToday : t.checkedIn}
            count={insideCount}
            total={isBooking ? 0 : totalCapacity}
            checkins={checkins}
            questions={selectedEvent.attendeeQuestions}
            t={t}
          />
          <img src="/pasopkan_logo.png" alt="Pasopkan" className="mx-auto h-9 w-auto pb-1" />
        </div>
      </main>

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
      {success && <ScanSuccess guest={success} t={t} lang={lang} onDone={() => setSuccess(null)} />}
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
