import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronDown, ChevronLeft, ChevronRight, CheckCircle2 } from 'lucide-react';
import { LaoEvent, TicketTier } from '../data/events';
import { formatEventDate as formatReadableDate } from '../lib/dateFormat';
import { getTicketSponsorSettings, TicketSponsorSettings } from '../lib/siteSettings';
import { ETicketCard, formatTicketTime } from './ETicketCard';

export interface TicketItem {
  code: string;
  status: string;
  /** What the guest answered when they got the ticket. */
  answers: { label: string; value: string | string[] }[];
}

export interface PurchasedTicket {
  id: string;
  event: LaoEvent;
  tier: TicketTier;
  quantity: number;
  items: TicketItem[];
  orderNumber: string;
  bookingDate: string;
  status: 'upcoming' | 'past' | 'pending_refund' | 'refunded' | 'cancelled';
  selectedDate?: string;
  selectedTime?: string;
}

interface ETicketModalProps {
  ticket: PurchasedTicket | null;
  onClose: () => void;
  user?: {
    displayName?: string | null;
    email?: string | null;
    photoURL?: string | null;
  } | null;
  lang?: 'en' | 'lo';
  onNavigateHome?: () => void;
}

export const ETicketModal: React.FC<ETicketModalProps> = ({
  ticket,
  onClose,
  user,
  lang = 'en',
  onNavigateHome,
}) => {
  const [currentTicketIndex, setCurrentTicketIndex] = useState(0);
  const [isClosing, setIsClosing] = useState(false);
  // null until the saved settings load: no banner is shown before then, or if loading fails.
  const [sponsorSettings, setSponsorSettings] = useState<TicketSponsorSettings | null>(null);

  // Fetch ticket sponsor settings and listen for live updates
  useEffect(() => {
    let isMounted = true;
    async function loadSponsors() {
      try {
        const settings = await getTicketSponsorSettings();
        if (isMounted && settings) {
          setSponsorSettings(settings);
        }
      } catch (err) {
        console.warn('Failed to load ticket sponsors:', err);
      }
    }
    loadSponsors();

    const handleSponsorsUpdated = (e: any) => {
      if (e.detail) {
        setSponsorSettings(e.detail);
      }
    };

    window.addEventListener('pasopkan_sponsors_updated', handleSponsorsUpdated);
    return () => {
      isMounted = false;
      window.removeEventListener('pasopkan_sponsors_updated', handleSponsorsUpdated);
    };
  }, []);

  // Sync ticket state and reset closing
  useEffect(() => {
    if (ticket) {
      setIsClosing(false);
      setCurrentTicketIndex(0);
    }
  }, [ticket?.id]);

  // Handle smooth dismissal animation
  const handleDismiss = () => {
    if (isClosing) return;
    setIsClosing(true);
    setTimeout(() => {
      onClose();
    }, 220);
  };

  // Keyboard shortcut (Escape) to close with animation
  useEffect(() => {
    if (!ticket) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleDismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [ticket, isClosing]);

  // Prevent background and page scrolling on mobile when modal is active
  useEffect(() => {
    if (!ticket) return;
    const originalOverflow = document.body.style.overflow;
    const originalPosition = document.body.style.position;
    const originalTouchAction = document.body.style.touchAction;

    document.body.style.overflow = 'hidden';
    document.body.style.touchAction = 'none';

    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.position = originalPosition;
      document.body.style.touchAction = originalTouchAction;
    };
  }, [ticket]);

  const totalQuantity = ticket?.quantity || 1;
  // Friends in one order come in one by one, so each ticket has its own state.
  const current = ticket?.items[currentTicketIndex];
  const currentTicketId = current?.code ?? '';
  const isRefunded =
    ['pending_refund', 'refunded', 'cancelled'].includes(ticket?.status ?? '') ||
    current?.status === 'void' ||
    current?.status === 'refunded';
  const isScanned = !isRefunded && current?.status === 'checked_in';
  const isExpired = !isRefunded && !isScanned && ticket?.status === 'past';

  if (!ticket) return null;

  const formattedOrderId = ticket.orderNumber || ticket.id;

  // Formatted date
  const formatEventDate = () => {
    return formatReadableDate(ticket.selectedDate || ticket.event.date, lang) || '—';
  };

  // Formatted start time
  const formatEventTime = () =>
    formatTicketTime(ticket.selectedTime || (ticket as any).time || (ticket as any).selected_time || ticket.event?.time);

  return (
    <AnimatePresence>
      <div 
        className="fixed inset-0 z-[120] flex items-center justify-center p-2.5 sm:p-4 md:p-6 overflow-y-auto select-none overscroll-none"
        onClick={handleDismiss}
      >
        {/* Backdrop: White on mobile devices, dark dimmed on desktop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: isClosing ? 0 : 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: 'easeInOut' }}
          className="fixed inset-0 bg-white sm:bg-black/80 sm:backdrop-blur-md"
        />

        {/* Main Container Frame: Fits screen height perfectly matching reference design */}
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 16 }}
          animate={{ 
            opacity: isClosing ? 0 : 1, 
            scale: isClosing ? 0.98 : 1, 
            y: isClosing ? 16 : 0 
          }}
          exit={{ opacity: 0, scale: 0.98, y: 16 }}
          transition={{ 
            duration: 0.35, 
            ease: [0.22, 1, 0.36, 1]
          }}
          onClick={(e) => e.stopPropagation()}
          className="relative w-full max-w-[370px] sm:max-w-[390px] h-auto max-h-[96dvh] sm:max-h-[96vh] rounded-[32px] sm:rounded-[36px] bg-[#F24E00] text-white p-3 sm:p-4 shadow-2xl flex flex-col justify-start overflow-y-auto border border-orange-400/30 my-auto"
        >
          {/* Top Bar Header */}
          <div className="flex items-center justify-between px-1 pt-0.5 shrink-0 mb-1.5 sm:mb-2">
            <motion.button
              type="button"
              onClick={handleDismiss}
              whileTap={{ scale: 0.84, x: -4 }}
              whileHover={{ scale: 1.08, backgroundColor: 'rgba(0,0,0,0.25)' }}
              transition={{ type: 'spring', stiffness: 450, damping: 22 }}
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center bg-black/15 active:bg-black/30 transition-colors text-white cursor-pointer shadow-sm shrink-0"
              aria-label="Back"
            >
              <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />
            </motion.button>

            <h2 className="text-sm sm:text-base font-bold text-white tracking-tight leading-tight">
              {lang === 'lo' ? 'ປີ້ E-Ticket ຂອງທ່ານ' : 'Your E-Ticket'}
            </h2>

            <div className="w-7 h-7 sm:w-8 sm:h-8 shrink-0" /> {/* Spacer for centering the title */}
          </div>

          {/* Multi-Ticket Navigation Banner if quantity > 1 (Full-width / longer bar) */}
          {totalQuantity > 1 && (
            <div className="w-full flex items-center justify-between bg-black/25 backdrop-blur-xs rounded-full px-3 sm:px-4 py-1 sm:py-1.5 mb-1.5 sm:mb-2 text-xs font-bold text-white shadow-xs border border-white/15 shrink-0">
              <button
                type="button"
                disabled={currentTicketIndex === 0}
                onClick={() => setCurrentTicketIndex((prev) => prev - 1)}
                className="w-6 h-6 sm:w-6.5 sm:h-6.5 rounded-full bg-white/20 hover:bg-white/30 active:scale-95 disabled:opacity-20 transition-all cursor-pointer flex items-center justify-center shrink-0"
                aria-label="Previous ticket"
              >
                <ChevronLeft className="w-3.5 h-3.5 stroke-[2.5]" />
              </button>

              <div className="flex items-center gap-2 px-2">
                <span className="tracking-wider uppercase text-[11px] sm:text-xs font-black text-white">
                  {lang === 'lo' 
                    ? `ປີ້ທີ ${currentTicketIndex + 1} ຈາກ ${totalQuantity}` 
                    : `Ticket ${currentTicketIndex + 1} of ${totalQuantity}`}
                </span>
                {isScanned && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-500 text-white rounded-full text-[8.5px] sm:text-[9px] font-black uppercase tracking-wider shadow-xs">
                    <CheckCircle2 className="w-2.5 h-2.5 stroke-[3]" />
                    {lang === 'lo' ? 'ສະແກນແລ້ວ' : 'Scanned'}
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={currentTicketIndex === totalQuantity - 1}
                onClick={() => setCurrentTicketIndex((prev) => prev + 1)}
                className="w-6 h-6 sm:w-6.5 sm:h-6.5 rounded-full bg-white/20 hover:bg-white/30 active:scale-95 disabled:opacity-20 transition-all cursor-pointer flex items-center justify-center shrink-0"
                aria-label="Next ticket"
              >
                <ChevronRight className="w-3.5 h-3.5 stroke-[2.5]" />
              </button>
            </div>
          )}

          {/* White E-Ticket Card (shared with the admin preview) */}
          <ETicketCard
            lang={lang}
            imageUrl={ticket.event.image}
            title={ticket.event.title}
            dateText={formatEventDate()}
            timeText={formatEventTime()}
            tierName={ticket.tier.name || 'VIP A'}
            orderId={formattedOrderId}
            ticketCode={currentTicketId}
            isRefunded={isRefunded}
            isScanned={isScanned}
            isExpired={isExpired}
            sponsorSettings={sponsorSettings}
          />

          {/* Closed at first: guests send screenshots of the QR code, and answers can be private. */}
          {current && current.answers.length > 0 && (
            <details key={current.code} className="group mt-2.5 shrink-0 rounded-[22px] bg-white text-adv-slate">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 text-sm font-bold [&::-webkit-details-marker]:hidden">
                {lang === 'lo' ? 'ຄຳຕອບຂອງຂ້ອຍ' : 'My answers'}
                <ChevronDown className="h-5 w-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="px-4 pb-4">
                <dl className="divide-y divide-gray-200 border-y border-gray-200">
                  {current.answers.map(({ label, value }, index) => (
                    <div key={index} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5">
                      <dt className="min-w-0 break-words text-sm text-gray-600">{label}</dt>
                      <dd className="min-w-0 break-words text-base font-bold">
                        {Array.isArray(value)
                          ? value.join(', ')
                          : value === 'true'
                            ? lang === 'lo' ? 'ແມ່ນ' : 'Yes'
                            : value}
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-xs text-gray-600">
                  {lang === 'lo'
                    ? 'ຢາກປ່ຽນຄຳຕອບບໍ? ຕິດຕໍ່ຜູ້ຈັດງານ.'
                    : 'Need to change something? Contact the organizer.'}
                </p>
              </div>
            </details>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default ETicketModal;
