import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Ticket, Calendar, MapPin, QrCode, User, Settings, LogOut, X, CheckCircle2, XCircle, Loader2, Users, DollarSign, PieChart, Plus, RefreshCcw, ChevronLeft, ChevronRight, Clock, Star, Share2, FileText } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { LaoEvent, TicketTier } from '../data/events';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { api } from '../lib/api';
import { fromBackendEvent } from '../lib/eventPayload';
import { formatEventDateDDMMYYYY } from '../lib/dateFormat';
import SEO from '../components/SEO';
import ETicketModal, { type TicketItem } from '../components/ETicketModal';
import { showConfirmAlert, showErrorAlert } from '../lib/alerts';
import { smallImage } from '../lib/media';

const translations = {
    en: {
      dashboard: 'Ticket Dashboard',
      myTickets: 'My Tickets',
      upcoming: 'Upcoming',
      past: 'Past',
      upcomingEvents: 'Upcoming',
      pastEvents: 'Past',
      noTickets: 'No tickets found',
      loadFailed: 'Could not load your tickets',
      loadFailedDesc: 'Your tickets are safe. Check the internet and try again.',
      tryAgain: 'Try again',
      noTicketsDesc: "You don't have any {tab} activities.",
      browseEvents: 'Explore Activities',
      ticketDetails: 'Ticket Details',
      orderId: 'Order ID',
      bookingDate: 'Ticket Date',
      quantity: 'Quantity',
      totalPaid: 'Total Paid',
      downloadPdf: 'Download PDF',
      close: 'Close',
      scanTickets: 'Scan Tickets',
      scanQrCode: 'Scan QR Code',
      scanDesc: 'Position the QR code within the frame to scan.',
      validTicket: 'Valid Ticket!',
      ticketId: 'Ticket ID',
      invalidTicket: 'Invalid Ticket',
      scanAnother: 'Scan Another Ticket',
      myEvents: 'My Events',
      registered: 'Registered',
      scanned: 'Scanned',
      recentRegistrations: 'Recent Registrations',
      name: 'Name',
      email: 'Email',
      ticketType: 'Ticket Type',
      status: 'Status',
      viewAll: 'View All',
      loading: 'Loading your dashboard...',
      ticket: 'Ticket',
      viewTicket: 'View Ticket',
      eventDetails: 'Activity Details',
      manageTickets: 'Manage your tickets.',
      settings: 'Settings',
      signOut: 'Sign Out',
      organizerTools: 'Organizer Tools',
      yourUpcomingTickets: 'Your Upcoming Activities',
      scanToEnter: 'Scan to enter',
      alreadyScanned: 'Ticket Already Scanned',
      attendeeMode: 'Customer',
      organizerMode: 'Manager',
      createEvent: 'Post Activity',
      netRevenue: 'Net Revenue',
      ticketsSold: 'Sales',
      activeEvents: 'Active Items',
      manageEvent: 'Manage Item',
      refund: 'Request Refund',
      refundConfirmTitle: 'Request Refund?',
      refundConfirmDesc: 'Are you sure you want to refund your tickets for {event}? Your QR code stops working as soon as you ask. Refunds will be processed 4-5 business days after the event ends.',
      confirmRefund: 'Confirm Refund',
      cancelFree: 'Cancel ticket',
      cancelFreeTitle: 'Cancel your free ticket?',
      cancelFreeDesc: 'Your ticket(s) for {event} will be cancelled and the seat goes to someone else. This cannot be undone.',
      confirmCancelFree: 'Yes, cancel it',
      keepTicket: 'Keep ticket',
      cancelledBadge: 'Cancelled',
      cancel: 'Cancel',
      refundSuccess: 'Refund request submitted successfully!',
      refundInProgress: 'Refund in Progress',
      refundWaiting: 'Refund waiting for approval',
      refundWaitingDesc: 'Your ticket cannot be used while we check your request. If it is not approved, your ticket works again.',
      refundStepSubmitted: 'Request Sent',
      refundStepProcessing: 'Bank Review',
      refundStepCompleted: 'Funds Credited',
      refundStepCounter: 'Step 2 of 3',
      refundEstimatedArrival: 'Refund will be deposited 4–5 business days after the event ends.',
      refundDisabledTooltip: 'Refund unavailable (event starts in less than 48 hours)',
      refundNotAllowed: 'The organizer does not allow refunds for this event',
      refundSuccessBadge: 'Refunded Successfully',
      ticketRefundSuccessStatus: 'This ticket was refunded successfully',
      saveTicket: 'SAVE TICKET',
      ticketCount: 'Ticket {current} of {total}',
      activity: 'Activity',
      venue: 'Venue',
      reference: 'Reference',
      bookmarks: 'Saved Activities',
      noBookmarks: 'No saved activities',
      noBookmarksDesc: 'You have not saved any activities yet.',
      removeBookmark: 'Remove Saved',
    },
    lo: {
      dashboard: 'ແຜງຄວບຄຸມປີ້',
      myTickets: 'ປີ້ຂອງຂ້ອຍ',
      upcoming: 'ກຳລັງຈະມາເຖິງ',
      past: 'ຜ່ານມາແລ້ວ',
      upcomingEvents: 'ກຳລັງຈະມາເຖິງ',
      pastEvents: 'ຜ່ານມາແລ້ວ',
      noTickets: 'ບໍ່ພົບປີ້',
      loadFailed: 'ໂຫຼດປີ້ບໍ່ໄດ້',
      loadFailedDesc: 'ປີ້ຂອງທ່ານຍັງຢູ່. ກວດເບິ່ງອິນເຕີເນັດ ແລ້ວລອງໃໝ່.',
      tryAgain: 'ລອງໃໝ່',
      noTicketsDesc: 'ທ່ານບໍ່ມີກິດຈະກຳ {tab}.',
      browseEvents: 'ຄົ້ນຫາກິດຈະກຳ',
      ticketDetails: 'ລາຍລະອຽດປີ້',
      orderId: 'ລະຫັດຄຳສັ່ງຊື້',
      bookingDate: 'ວັນທີຊື້ປີ້',
      quantity: 'ຈຳນວນ',
      totalPaid: 'ຈ່າຍທັງໝົດ',
      downloadPdf: 'ດາວໂຫຼດ PDF',
      close: 'ປິດ',
      scanTickets: 'ສະແກນປີ້',
      scanQrCode: 'ສະແກນ QR Code',
      scanDesc: 'ວາງ QR code ໃຫ້ຢູ່ໃນກອບເພື່ອສະແກນ.',
      validTicket: 'ປີ້ຖືກຕ້ອງ!',
      ticketId: 'ລະຫັດປີ້',
      invalidTicket: 'ປີ້ບໍ່ຖືກຕ້ອງ',
      scanAnother: 'ສະແກນປີ້ອື່ນ',
      myEvents: 'ກິດຈະກຳຂອງຂ້ອຍ',
      registered: 'ລົງທະບຽນແລ້ວ',
      scanned: 'ສະແກນແລ້ວ',
      recentRegistrations: 'ການລົງທະບຽນຫຼ້າສຸດ',
      name: 'ຊື່',
      email: 'ອີເມວ',
      ticketType: 'ປະເພດປີ້',
      status: 'ສະຖານະ',
      viewAll: 'ເບິ່ງທັງໝົດ',
      loading: 'ກຳລັງໂຫຼດຂໍ້ມູນ...',
      ticket: 'ປີ້',
      viewTicket: 'ເບິ່ງປີ້',
      eventDetails: 'ລາຍລະອຽດກິດຈະກຳ',
      manageTickets: 'ຈັດການປີ້ຂອງທ່ານ.',
      settings: 'ຕັ້ງຄ່າ',
      signOut: 'ອອກຈາກລະບົບ',
      organizerTools: 'ເຄື່ອງມືຜູ້ຈັດງານ',
      yourUpcomingTickets: 'ກິດຈະກຳກຳລັງຈະມາເຖິງຂອງທ່ານ',
      scanToEnter: 'ສະແກນເພື່ອເຂົ້າງານ',
      alreadyScanned: 'ປີ້ຖືກສະແກນແລ້ວ',
      attendeeMode: 'ຜູ້ເຂົ້າຮ່ວມ',
      organizerMode: 'ຜູ້ຈັດງານ',
      createEvent: 'ສ້າງກິດຈະກຳ',
      netRevenue: 'ລາຍຮັບສຸດທິ',
      ticketsSold: 'ປີ້ທີ່ຂາຍແລ້ວ',
      activeEvents: 'ກິດຈະກຳທີ່ກຳລັງດຳເນີນ',
      manageEvent: 'ຈັດການກິດຈະກຳ',
      refund: 'ຂໍຄືນເງິນ',
      refundConfirmTitle: 'ຕ້ອງການຄືນເງິນປີ້?',
      refundConfirmDesc: 'ທ່ານແນ່ໃຈບໍ່ວ່າຕ້ອງການຄືນເງິນປີ້ສຳລັບ {event}? QR ຈະໃຊ້ບໍ່ໄດ້ທັນທີທີ່ທ່ານຂໍ. ການຄືນເງິນຈະຖືກປະມວນຜົນພາຍໃນ 4-5 ມື້ລັດຖະການ ຫຼັງຈາກກິດຈະກຳສິ້ນສຸດ.',
      confirmRefund: 'ຢືນຢັນການຄືນເງິນ',
      cancelFree: 'ຍົກເລີກປີ້',
      cancelFreeTitle: 'ຍົກເລີກປີ້ຟຣີຂອງທ່ານບໍ?',
      cancelFreeDesc: 'ປີ້ຂອງທ່ານສຳລັບ {event} ຈະຖືກຍົກເລີກ ແລະ ບ່ອນນັ່ງຈະເປີດໃຫ້ຄົນອື່ນ. ບໍ່ສາມາດກັບຄືນໄດ້.',
      confirmCancelFree: 'ຢືນຢັນຍົກເລີກ',
      keepTicket: 'ເກັບປີ້ໄວ້',
      cancelledBadge: 'ຍົກເລີກແລ້ວ',
      cancel: 'ຍົກເລີກ',
      refundSuccess: 'ສົ່ງຄຳຮ້ອງຂໍຄືນເງິນສຳເລັດແລ້ວ!',
      refundInProgress: 'ກຳລັງດຳເນີນການຄືນເງິນ',
      refundWaiting: 'ລໍຖ້າອະນຸມັດຄືນເງິນ',
      refundWaitingDesc: 'ປີ້ໃຊ້ບໍ່ໄດ້ໃນລະຫວ່າງກວດສອບຄຳຂໍ. ຖ້າບໍ່ໄດ້ຮັບອະນຸມັດ ປີ້ຈະໃຊ້ໄດ້ຄືເກົ່າ.',
      refundStepSubmitted: 'ສົ່ງຄຳຮ້ອງແລ້ວ',
      refundStepProcessing: 'ກວດສອບທະນາຄານ',
      refundStepCompleted: 'ໂອນເງິນສຳເລັດ',
      refundStepCounter: 'ຂັ້ນຕອນ 2 / 3',
      refundEstimatedArrival: 'ເງິນຈະໂອນຄືນພາຍໃນ 4-5 ມື້ລັດຖະການຫຼັງກິດຈະກຳສິ້ນສຸດ.',
      refundDisabledTooltip: 'ບໍ່ສາມາດຄືນເງິນໄດ້ (ກິດຈະກຳຈະເລີ່ມພາຍໃນ 48 ຊົ່ວໂມງ)',
      refundNotAllowed: 'ຜູ້ຈັດງານບໍ່ອະນຸຍາດໃຫ້ຄືນເງິນສຳລັບກິດຈະກຳນີ້',
      refundSuccessBadge: 'ຄືນເງິນສຳເລັດແລ້ວ',
      ticketRefundSuccessStatus: 'ປີ້ໃບນີ້ໄດ້ຮັບການຄືນເງິນສຳເລັດແລ້ວ',
      saveTicket: 'ບັນທຶກປີ້',
      ticketCount: 'ປີ້ທີ {current} ຈາກທັງໝົດ {total}',
      activity: 'ກິດຈະກຳ',
      venue: 'ສະຖານທີ່',
      reference: 'ລະຫັດອ້າງອີງ',
      bookmarks: 'ບັນທຶກໄວ້',
      noBookmarks: 'ບໍ່ມີກິດຈະກຳທີ່ບັນທຶກໄວ້',
      noBookmarksDesc: 'ທ່ານຍັງບໍ່ມີກິດຈະກຳທີ່ບັນທຶກໄວ້ເທື່ອ.',
      removeBookmark: 'ລຶບທີ່ບັນທຶກໄວ້',
    }
};

interface PurchasedTicket {
  id: string;
  event: LaoEvent;
  tier: TicketTier;
  quantity: number;
  /** Each ticket of the order has its own QR and is scanned on its own. */
  items: TicketItem[];
  orderNumber: string;
  bookingDate: string;
  status: 'upcoming' | 'past' | 'pending_refund' | 'refunded' | 'cancelled';
  /** How many of the tickets are already used. */
  scannedCount: number;
  selectedDate?: string;
  selectedTime?: string;
  /** Asked for a refund that nobody approved yet. The ticket works again if it is rejected. */
  refundWaiting: boolean;
  /** Nothing was paid, so it is cancelled on the spot instead of refunded. */
  isFree: boolean;
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { lang } = useLanguage();
  const { theme } = useTheme();
  const t = translations[lang as keyof typeof translations];
  const [tickets, setTickets] = useState<PurchasedTicket[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'upcoming' | 'past'>('upcoming');
  const [openTicketId, setOpenTicketId] = useState<string | null>(null);
  const [refundingId, setRefundingId] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const reload = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let cancelled = false;
    let latest = 0;
    let askAgain = 0;
    const eventById = new Map<string, LaoEvent>();

    // The buyer may be back from the bank app before the payment is confirmed. Ask about orders
    // still waiting for payment until they are paid or run out of time, then show the ticket.
    const askAboutPayment = async (orders: any[]) => {
      const run = latest;
      const waiting = orders
        .filter((o) => o.status === 'pending' && o.totalKip > 0 && new Date(o.expiresAt).getTime() > Date.now())
        .slice(0, 3);
      if (waiting.length === 0 || document.visibilityState !== 'visible') return;
      const answers = await Promise.all(waiting.map((o) => api.getPaymentStatus(String(o.id))));
      if (cancelled || run !== latest) return;
      if (answers.some((a) => a.ok && a.data?.verified)) void load();
      else askAgain = window.setTimeout(() => void askAboutPayment(orders), 5000);
    };
    setIsLoading(true);

    const load = async () => {
      const run = ++latest;
      window.clearTimeout(askAgain);
      const res = await api.listOrders();
      if (cancelled || run !== latest) return;
      if (!res.ok) {
        // "No tickets" would be wrong at the gate: say it did not load, and keep what is shown.
        setLoadFailed(true);
        setIsLoading(false);
        return;
      }
      const orders = (res.data?.tickets ?? []) as any[];

      // Orders only carry a denormalized eventId/eventTitle snapshot; fetch
      // each distinct event once for its image/venue/etc.
      const uniqueEventIds = Array.from(new Set(orders.map((o) => String(o.eventId))));
      const missing = uniqueEventIds.filter((id) => !eventById.has(id));
      const eventResults = await Promise.all(missing.map((id) => api.getEvent(id)));
      missing.forEach((id, i) => {
        const ev = eventResults[i].data?.event;
        if (ev) eventById.set(id, fromBackendEvent(ev));
      });

      const mapped: PurchasedTicket[] = orders
        // A "pending" order is an unpaid reservation and a "cancelled" one ran out of time
        // before it was paid. Neither is a ticket. (Refunded tickets are "refunded".)
        .filter((o) => o.status !== 'pending' && o.status !== 'cancelled')
        .map((o) => {
          const event: LaoEvent = eventById.get(String(o.eventId)) ?? ({
            id: String(o.eventId),
            title: o.eventTitle,
            date: o.selectedDate || '',
            time: o.selectedTime || '',
            location: '',
            venue: '',
            image: '',
            category: 'Other',
            description: '',
            ticketTiers: [],
          } as unknown as LaoEvent);
          const items: any[] = o.items ?? [];
          const firstItem = items[0];
          const tier: TicketTier = {
            id: firstItem?.tierId ?? 'tier',
            name: firstItem?.tierName ?? 'Ticket',
            price: firstItem?.unitPriceKip ?? 0,
            available: 0,
          };
          // The event was cancelled: its tickets stop working before any refund is sent.
          const isVoid = items.length > 0 && items.every((item) => item.status === 'void');
          const refundStatus = o.payments?.[0]?.refunds?.[0]?.status;
          const status: PurchasedTicket['status'] =
            // Approval marks the order refunded before the money is sent, so "refunded" is
            // only shown once PhaJay confirms it.
            refundStatus === 'pending_approval' ||
            refundStatus === 'approved' ||
            refundStatus === 'processing' ||
            (refundStatus === 'failed' && o.status === 'refunded')
              ? 'pending_refund'
              : o.status === 'refunded' || refundStatus === 'succeeded'
                ? 'refunded'
                : isVoid
                  ? 'cancelled'
                  : o.isOver
                    ? 'past'
                    : 'upcoming';

          return {
            id: o.id,
            event,
            tier,
            quantity: items.length || 1,
            items: items.map((item) => ({
              code: String(item.ticketCode ?? ''),
              status: String(item.status),
              answers: item.answers ?? [],
            })),
            orderNumber: String(o.orderNumber ?? o.id),
            bookingDate: o.createdAt,
            status,
            scannedCount: items.filter((it) => it.status === 'checked_in').length,
            selectedDate: o.selectedDate,
            selectedTime: o.selectedTime,
            refundWaiting: refundStatus === 'pending_approval' && o.status === 'confirmed' && !isVoid,
            isFree: Number(o.totalKip) === 0,
          };
        });

      if (cancelled || run !== latest) return;
      setLoadFailed(false);
      setTickets(mapped);
      setIsLoading(false);
      void askAboutPayment(orders);
    };

    reload.current = load;
    void load();
    // Coming back to the page shows tickets that were scanned in the meantime.
    const onVisible = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.clearTimeout(askAgain);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // Helper to format event date cleanly without UTC timezone shift
  const formatTicketEventDate = (dateStr?: string, fallback = '') => {
    return dateStr ? formatEventDateDDMMYYYY(dateStr) : fallback;
  };

  // Helper to format event start time cleanly (extracting start time from slots, ranges, or event.time)
  const formatTicketStartTime = (ticket: PurchasedTicket): string => {
    let raw = ticket.selectedTime || (ticket as any).time || (ticket as any).selected_time || ticket.event?.time || '';
    if (!raw) return '';

    // If it contains a range like "18:00 - 23:00" or "09:00-12:00", take the start time
    if (typeof raw === 'string' && raw.includes('-')) {
      raw = raw.split('-')[0].trim();
    }

    // Extract standard HH:MM time if embedded in text like "Check-in 14:00" or "Starts at 19:30"
    if (typeof raw === 'string') {
      const match = raw.match(/\b\d{1,2}:\d{2}\b/);
      if (match) {
        return match[0];
      }
    }

    // If "18:00:00", trim to "18:00"
    if (typeof raw === 'string' && /^\d{2}:\d{2}:\d{2}$/.test(raw.trim())) {
      return raw.trim().substring(0, 5);
    }

    return String(raw).trim();
  };

  const isTicketRefunded = (ticket: PurchasedTicket): boolean => {
    return ['refunded', 'pending_refund', 'cancelled'].includes(ticket.status);
  };

  // The server decides when a ticket's day is over, with the same rules as the gate.
  const getEffectiveStatus = (ticket: PurchasedTicket): 'upcoming' | 'past' =>
    ticket.status === 'upcoming' ? 'upcoming' : 'past';

  const filteredTickets = tickets.filter(t => getEffectiveStatus(t) === activeTab);

  const openTicket = (ticket: PurchasedTicket) => {
    setOpenTicketId(ticket.id);
    void reload.current();
  };

  const isRefundEligible = (ticket: PurchasedTicket): boolean => {
    if (isTicketRefunded(ticket)) return false;
    if (ticket.scannedCount > 0) return false;
    if (!ticket.isFree && ticket.event && ticket.event.allowRefunds === false) return false;
    return true;
  };

  const handleRefundTicket = async (ticket: PurchasedTicket) => {
    if (refundingId) return;
    if (!ticket.isFree && ticket.event && ticket.event.allowRefunds === false) {
      void showErrorAlert(
        lang === 'lo'
          ? 'ຜູ້ຈັດງານບໍ່ອະນຸຍາດໃຫ້ຄືນເງິນສຳລັບກິດຈະກຳນີ້'
          : 'The organizer does not allow refunds for this event.',
        lang as 'en' | 'lo',
      );
      return;
    }
    if (!isRefundEligible(ticket)) {
      void showErrorAlert(
        ticket.isFree
          ? lang === 'lo'
            ? 'ປີ້ໃບນີ້ຍົກເລີກບໍ່ໄດ້ (ຖືກສະແກນ ຫຼື ຖືກຍົກເລີກແລ້ວ).'
            : 'This ticket cannot be cancelled. It was already scanned or cancelled.'
          : lang === 'lo'
          ? 'ປີ້ໃບນີ້ບໍ່ສາມາດຄືນເງິນໄດ້ (ອາດຖືກສະແກນ ຫຼື ຢູ່ໃນຂັ້ນຕອນຄືນເງິນແລ້ວ)'
          : 'This ticket cannot be refunded.',
        lang as 'en' | 'lo',
      );
      return;
    }
    const confirmed = await showConfirmAlert({
      title: ticket.isFree ? t.cancelFreeTitle : t.refundConfirmTitle,
      message: (ticket.isFree ? t.cancelFreeDesc : t.refundConfirmDesc).replace('{event}', () => ticket.event.title),
      confirmText: ticket.isFree ? t.confirmCancelFree : t.confirmRefund,
      cancelText: t.keepTicket,
    });
    if (!confirmed) return;
    setRefundingId(ticket.id);
    try {
      const res = await api.requestOrderRefund(ticket.id);
      if (!res.ok) {
        void showErrorAlert(
          (lang === 'lo' && /48 hours/.test(res.error ?? '')
            ? `${ticket.isFree ? 'ຍົກເລີກປີ້' : 'ຂໍຄືນເງິນ'}ໄດ້ເຖິງ 48 ຊົ່ວໂມງກ່ອນກິດຈະກຳເລີ່ມເທົ່ານັ້ນ.`
            : res.error) ||
            (ticket.isFree
              ? lang === 'lo' ? 'ຍົກເລີກປີ້ບໍ່ສຳເລັດ' : 'Could not cancel the ticket'
              : lang === 'lo' ? 'ບໍ່ສາມາດສົ່ງຄຳຮ້ອງຂໍຄືນເງິນໄດ້' : 'Could not submit refund request'),
          lang as 'en' | 'lo',
        );
        return;
      }
      const nextStatus: PurchasedTicket['status'] = res.data?.refund
        ? 'pending_refund'
        : 'refunded';
      setTickets((prev) =>
        prev.map((t) => (t.id === ticket.id ? { ...t, status: nextStatus, refundWaiting: nextStatus === 'pending_refund' } : t)),
      );
      setActiveTab('past');
    } catch (err) {
      void showErrorAlert(
        err instanceof Error ? err.message : ticket.isFree ? 'Could not cancel the ticket' : 'Refund request failed',
        lang as 'en' | 'lo',
      );
    } finally {
      setRefundingId(null);
    }
  };

  if (isLoading) {
    return (
      <div className={`min-h-screen pt-2 sm:pt-3 pb-6 sm:pb-8 animate-pulse ${
        theme === 'dark' ? 'bg-zinc-950' : 'bg-white'
      }`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-0">
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 sm:gap-8">
            <div className="lg:col-span-1 space-y-4">
              <div className={`w-full h-12 rounded-2xl shadow-sm ${theme === 'dark' ? 'bg-zinc-900' : 'bg-gray-50'}`}></div>
              <div className={`w-full h-12 rounded-2xl shadow-sm ${theme === 'dark' ? 'bg-zinc-900' : 'bg-gray-50'}`}></div>
            </div>
            <div className="lg:col-span-3 space-y-6">
              {[1, 2].map(i => (
                <div key={i} className={`rounded-3xl h-64 shadow-sm border ${
                  theme === 'dark' ? 'bg-zinc-900 border-zinc-800' : 'bg-gray-50/50 border-gray-100'
                }`}></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen transition-colors duration-300 pt-2 sm:pt-3 pb-6 sm:pb-8 px-4 sm:px-6 lg:px-8 ${
      theme === 'dark' ? 'bg-zinc-950 text-white' : 'bg-white text-adv-slate'
    }`}>
      <SEO
        title={t.dashboard}
        description="View and manage your registered activity tickets, barcodes, and QR codes on Pasopkan."
        noindex={true}
      />
      <div className="max-w-7xl mx-auto pt-0">
        
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 mb-4 sm:mb-6">
          <div>
            <h1 className={`text-2xl sm:text-3xl font-bold mb-1 sm:mb-1.5 transition-colors ${
              theme === 'dark' ? 'text-white' : 'text-adv-slate'
            }`}>{t.dashboard}</h1>
            <p className={`text-xs sm:text-sm font-medium transition-colors ${
              theme === 'dark' ? 'text-gray-400' : 'text-gray-500'
            }`}>{t.manageTickets}</p>
          </div>
        </div>

        {/* Main Content */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 sm:gap-8">
          
          {/* Sidebar Nav */}
          <div className="lg:col-span-1">
            <nav className={`grid grid-cols-2 lg:flex lg:flex-col gap-1 lg:gap-2 p-1.5 lg:p-0 rounded-2xl lg:rounded-none border lg:border-none transition-colors duration-300 ${
              theme === 'dark' 
                ? 'bg-zinc-900/50 border-zinc-800' 
                : 'bg-gray-100/60 border-gray-200/40'
            }`}>
              {[
                { id: 'upcoming', label: t.upcomingEvents, icon: Ticket },
                { id: 'past', label: t.pastEvents, icon: Calendar }
              ].map((tab) => (
                <button 
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`flex items-center justify-center lg:justify-between px-3 py-2.5 sm:px-4 sm:py-3 lg:px-5 lg:py-3.5 rounded-xl lg:rounded-2xl text-xs sm:text-sm font-bold transition-all w-full cursor-pointer ${
                    activeTab === tab.id 
                      ? 'bg-adv-orange text-white shadow-sm lg:shadow-md lg:shadow-orange-500/10' 
                      : theme === 'dark' 
                        ? 'text-zinc-400 hover:text-white bg-transparent' 
                        : 'text-gray-500 hover:text-adv-slate bg-transparent'
                  }`}
                >
                  <div className="flex items-center gap-1.5 sm:gap-2.5">
                    <tab.icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    <span>{tab.label}</span>
                  </div>
                  <span className={`ml-2 px-1.5 py-0.5 rounded-md text-[9px] sm:text-[10px] transition-colors ${
                    activeTab === tab.id 
                      ? 'bg-white/20 text-white' 
                      : theme === 'dark' 
                        ? 'bg-zinc-800 text-zinc-400' 
                        : 'bg-white text-gray-500 border border-gray-100'
                  }`}>
                    {tickets.filter(t => getEffectiveStatus(t) === tab.id).length}
                  </span>
                </button>
              ))}
            </nav>
          </div>

          {/* Content Area */}
          <div className="lg:col-span-3 space-y-4 sm:space-y-6">
            <AnimatePresence mode="wait">
              {filteredTickets.length > 0 ? (
                <motion.div 
                  key={activeTab}
                  initial={{ opacity: 0, y: 12, scale: 0.99 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -12, scale: 0.99 }}
                  transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-3 sm:space-y-4"
                >
                  {filteredTickets.map((ticket) => {
                    const isTicketPastStatus = getEffectiveStatus(ticket) === 'past';
                    return (
                    <div 
                      key={ticket.id} 
                      className={`group rounded-xl sm:rounded-2xl border transition-all duration-300 overflow-hidden flex flex-row w-full ${
                        theme === 'dark' 
                          ? 'bg-zinc-900 border-zinc-800/80 shadow-none hover:border-orange-500/30' 
                          : 'bg-white border-gray-200/70 shadow-xs hover:border-orange-500/20 hover:shadow-md'
                      }`}
                    >
                                            {/* Image Section */}
                      <div className="w-28 sm:w-40 md:w-48 relative shrink-0 overflow-hidden">
                        <img 
                          src={smallImage(ticket.event.image)}
                          alt={ticket.event.title}
                          className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-r from-transparent to-black/10 pointer-events-none" />
                      </div>

                      {/* Info Section */}
                      <div className="flex-1 p-3 sm:p-4 flex flex-col justify-between gap-2.5 min-w-0">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 mb-1.5">
                            <span className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded-md border ${
                              theme === 'dark' 
                                ? 'bg-orange-950/40 text-orange-400 border-orange-900/30' 
                                : 'bg-orange-50 text-adv-orange border-orange-100/60'
                            }`}>
                              {ticket.event.category}
                            </span>
                            {isTicketRefunded(ticket) && (
                              <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                                <CheckCircle2 className="w-2.5 h-2.5 stroke-[2.5]" />
                                <span>{ticket.isFree || ticket.status === 'cancelled' ? t.cancelledBadge : ticket.refundWaiting ? t.refundWaiting : ticket.status === 'pending_refund' ? t.refundInProgress : t.refundSuccessBadge}</span>
                              </span>
                            )}
                            {!isTicketPastStatus && !isTicketRefunded(ticket) && ticket.scannedCount > 0 && (
                              <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                                <CheckCircle2 className="w-2.5 h-2.5 stroke-[2.5]" />
                                <span>
                                  {lang === 'lo' ? 'ສະແກນແລ້ວ' : 'Scanned'}
                                  {ticket.quantity > 1 && ` ${ticket.scannedCount}/${ticket.quantity}`}
                                </span>
                              </span>
                            )}
                          </div>

                          <h3 className={`text-sm sm:text-base font-bold line-clamp-2 group-hover:text-adv-orange transition-colors mb-2 ${
                            theme === 'dark' ? 'text-zinc-100' : 'text-adv-slate'
                          }`}>
                            {ticket.event.title}
                          </h3>

                          <div className="flex flex-wrap items-center gap-3 text-[10px] sm:text-xs font-semibold mb-1">
                            <div className="flex items-center gap-1 text-gray-500 dark:text-gray-400">
                              <Calendar className="w-3.5 h-3.5 text-adv-orange shrink-0" />
                              <span>
                                {formatTicketEventDate(ticket.selectedDate || ticket.event?.date, ticket.event?.date || '')}
                              </span>
                            </div>
                            {formatTicketStartTime(ticket) && (
                              <div className="flex items-center gap-1 text-adv-orange font-mono pl-3 border-l border-gray-200 dark:border-zinc-750">
                                <Clock className="w-3.5 h-3.5 shrink-0" />
                                <span>{formatTicketStartTime(ticket)}</span>
                              </div>
                            )}
                          </div>

                          <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium ${theme === 'dark' ? 'text-zinc-500' : 'text-gray-400'}`}>
                            <div className="flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-adv-orange/70 shrink-0" />
                              <span className="truncate max-w-[120px] sm:max-w-[200px]">{ticket.event.venue}</span>
                            </div>
                            <span className="hidden sm:inline text-gray-200 dark:text-zinc-800">•</span>
                            <div className="flex items-center gap-1">
                              <Ticket className="w-3.5 h-3.5 text-gray-400/70 shrink-0" />
                              <span>{ticket.quantity}x {ticket.tier.name}</span>
                            </div>
                          </div>
                        </div>

                        {ticket.refundWaiting && (
                          <p className={`text-xs font-medium ${theme === 'dark' ? 'text-zinc-300' : 'text-gray-600'}`}>
                            {t.refundWaitingDesc}
                          </p>
                        )}
                        {!isTicketRefunded(ticket) && (
                          <div className={`pt-2.5 mt-2 border-t ${theme === 'dark' ? 'border-zinc-800/80' : 'border-gray-100'}`}>
                            {!isTicketPastStatus ? (
                              <div className="flex items-center justify-between w-full flex-wrap gap-2">
                                <button 
                                  onClick={() => openTicket(ticket)}
                                  className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wider transition-all duration-200 cursor-pointer ${
                                    theme === 'dark' 
                                      ? 'bg-adv-orange/15 text-adv-orange border border-adv-orange/30 hover:bg-adv-orange hover:text-white' 
                                      : 'bg-adv-orange/10 text-adv-orange border border-adv-orange/20 hover:bg-adv-orange hover:text-white hover:shadow-xs'
                                  }`}
                                >
                                  <QrCode className="w-3.5 h-3.5" />
                                  <span>{t.viewTicket}</span>
                                </button>
                                
                                {ticket.scannedCount === 0 && (
                                <button
                                  type="button"
                                  onClick={() => void handleRefundTicket(ticket)}
                                  disabled={refundingId !== null}
                                  title={ticket.isFree ? t.cancelFree : t.refund}
                                  className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wider border cursor-pointer ${theme === 'dark' ? 'bg-zinc-800/60 text-zinc-400 border-zinc-700/60' : 'bg-gray-50 text-gray-500 border-gray-200'}`}
                                >
                                  {refundingId === ticket.id ? <Loader2 className="w-3 h-3 animate-spin" /> : ticket.isFree ? <XCircle className="w-3 h-3" /> : <RefreshCcw className="w-3 h-3" />}
                                  <span>{ticket.isFree ? t.cancelFree : t.refund}</span>
                                </button>
                                )}
                              </div>
                            ) : (
                              <div className="flex items-center justify-between w-full flex-wrap gap-2">
                                {(() => {
                                  const isScanned = ticket.scannedCount > 0;
                                  return isScanned ? (
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-zinc-500 flex items-center gap-1.5">
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                                      <span>{lang === 'lo' ? 'ກິດຈະກຳສຳເລັດແລ້ວ' : 'Event Completed'}</span>
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-zinc-500 flex items-center gap-1.5">
                                      <XCircle className="w-3.5 h-3.5 text-red-500" />
                                      <span>{lang === 'lo' ? 'ໝົດອາຍຸ' : 'Expired'}</span>
                                    </span>
                                  );
                                })()}
                                <button 
                                  onClick={() => openTicket(ticket)}
                                  className={`flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all duration-200 cursor-pointer ${
                                    theme === 'dark' 
                                      ? 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700' 
                                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                  }`}
                                >
                                  <QrCode className="w-3 h-3 text-adv-orange" />
                                  <span>{t.viewTicket}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
                </motion.div>
              ) : (
                <motion.div 
                  key="empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className={`rounded-3xl sm:rounded-[3rem] border p-8 sm:p-20 flex flex-col items-center text-center w-full ${
                    theme === 'dark' 
                      ? 'bg-zinc-900 border-zinc-800' 
                      : 'bg-white border-gray-100 shadow-sm'
                  }`}
                >
                  <div className={`w-16 h-16 sm:w-24 sm:h-24 rounded-2xl sm:rounded-[2.5rem] flex items-center justify-center mb-4 sm:mb-8 border ${
                    theme === 'dark' ? 'bg-zinc-800 border-zinc-750' : 'bg-white border-gray-200 shadow-sm'
                  }`}>
                    <Ticket className="w-8 h-8 sm:w-10 sm:h-10 text-gray-300" />
                  </div>
                  <h3 className={`text-xl sm:text-2xl font-bold mb-2 sm:mb-3 ${theme === 'dark' ? 'text-white' : 'text-adv-slate'}`}>
                    {loadFailed ? t.loadFailed : t.noTickets}
                  </h3>
                  <p className="text-gray-400 font-medium mb-6 sm:mb-10 max-w-sm text-sm sm:text-base">
                    {loadFailed ? t.loadFailedDesc : t.noTicketsDesc.replace('{tab}', activeTab === 'upcoming' ? 'upcoming' : 'past')}
                  </p>
                  {loadFailed ? (
                    <button
                      type="button"
                      onClick={() => {
                        setIsLoading(true);
                        void reload.current();
                      }}
                      className="px-6 py-3 sm:px-10 sm:py-4 bg-adv-slate text-white rounded-2xl font-bold text-sm cursor-pointer"
                    >
                      {t.tryAgain}
                    </button>
                  ) : (
                  <Link 
                    to="/" 
                    className="px-6 py-3 sm:px-10 sm:py-4 bg-adv-slate text-white rounded-2xl font-bold tracking-widest text-xs hover:bg-black transition-all shadow-xl shadow-adv-slate/10"
                  >
                    {t.browseEvents}
                  </Link>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Redesigned E-Ticket Modal */}
        <ETicketModal
          ticket={tickets.find((ticket) => ticket.id === openTicketId) ?? null}
          onClose={() => setOpenTicketId(null)}
          user={user}
          lang={lang}
          onNavigateHome={() => navigate('/')}
        />

      </div>
    </div>
  );
}
