import React from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { TicketSponsorSettings, resolveTicketAd } from '../lib/siteSettings';
import { shownTicketCode } from '../lib/ticketCode';

/** Start time of a ticket, e.g. "18:00 - 23:00" or "18:00:00" becomes "18:00". */
export function formatTicketTime(raw?: string | null): string {
  if (!raw) return '—';
  let time = raw;
  if (time.includes('-')) time = time.split('-')[0].trim();
  if (/^\d{2}:\d{2}:\d{2}$/.test(time)) return time.substring(0, 5);
  return time || '—';
}

export interface ETicketCardProps {
  lang: 'en' | 'lo';
  imageUrl?: string;
  title: string;
  dateText: string;
  timeText: string;
  tierName: string;
  orderId: string;
  /** Code encoded in the QR; when missing, `qrFallback` (or a default notice) is shown instead. */
  ticketCode?: string;
  isRefunded?: boolean;
  isScanned?: boolean;
  isExpired?: boolean;
  /** The sponsor banner follows the same rule as buyers see: shown only when ads are on. */
  sponsorSettings: TicketSponsorSettings | null;
  qrFallback?: React.ReactNode;
  /** Shown where the banner would be when no banner is displayed (admin preview only). */
  emptyAdSlot?: React.ReactNode;
}

/**
 * The white e-ticket card buyers see. Used by the buyer's e-ticket (ETicketModal) and by the
 * admin preview in Site settings, so the two always look the same.
 */
export function ETicketCard({
  lang,
  imageUrl,
  title,
  dateText,
  timeText,
  tierName,
  orderId,
  ticketCode,
  isRefunded = false,
  isScanned = false,
  isExpired = false,
  sponsorSettings,
  qrFallback,
  emptyAdSlot,
}: ETicketCardProps) {
  const resolvedAd = resolveTicketAd(sponsorSettings);

  return (
    <div className="relative w-full bg-white rounded-[24px] sm:rounded-[28px] text-gray-900 shadow-xl overflow-visible px-3.5 sm:px-4 pt-3 pb-3.5 flex flex-col justify-start shrink-0">
      {/* Top Ticket Details */}
      <div className="w-full flex flex-col justify-start shrink-0">
        {/* Event Image Banner Header */}
        <div className="w-full h-28 sm:h-32 rounded-xl sm:rounded-2xl overflow-hidden mb-2 sm:mb-2.5 shrink-0 bg-gray-100 shadow-2xs border border-gray-100">
          <img
            src={imageUrl || '/pasopkan_logo.png'}
            alt={title}
            className="w-full h-full object-cover object-center"
            referrerPolicy="no-referrer"
            onError={(e) => {
              (e.target as HTMLImageElement).src = '/pasopkan_logo.png';
            }}
          />
        </div>

        {/* Event Title */}
        <h1 className="text-base sm:text-lg font-bold text-gray-950 leading-snug tracking-tight mb-2 sm:mb-2.5 line-clamp-2">
          {title}
        </h1>

        {/* 2-Column Info Grid */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 mb-2">
          <div>
            <p className="text-[11px] font-medium text-gray-400">{lang === 'lo' ? 'ວັນທີ' : 'Date'}</p>
            <p className="text-sm sm:text-base font-bold text-gray-950 mt-0.5 truncate">{dateText}</p>
          </div>

          <div>
            <p className="text-[11px] font-medium text-gray-400">
              {lang === 'lo' ? 'ເວລາເລີ່ມງານ' : 'Start Time'}
            </p>
            <p className="text-sm sm:text-base font-bold text-gray-950 mt-0.5 truncate">{timeText}</p>
          </div>

          <div>
            <p className="text-[11px] font-medium text-gray-400">
              {lang === 'lo' ? 'ປະເພດການເຂົ້າ' : 'Check In Type'}
            </p>
            <p className="text-sm sm:text-base font-bold text-gray-950 mt-0.5 truncate" title={tierName}>
              {tierName}
            </p>
          </div>

          <div>
            <p className="text-[11px] font-medium text-gray-400">
              {ticketCode
                ? lang === 'lo' ? 'ລະຫັດປີ້' : 'Ticket ID'
                : lang === 'lo' ? 'ລະຫັດອໍເດີ' : 'Order ID'}
            </p>
            <p className="text-[13px] leading-5 sm:text-base font-bold text-gray-950 font-mono mt-0.5 break-words">
              {ticketCode ? shownTicketCode(ticketCode) : orderId}
            </p>
          </div>
        </div>
      </div>

      {/* Bottom QR Section: Cutting Line placed directly near the QR Code */}
      <div className="w-full flex flex-col shrink-0 pt-0.5">
        {/* Perforated Divider with Circular Concave Cutouts */}
        <div className="relative -mx-3.5 sm:-mx-4 py-0.5 my-1.5 sm:my-2 flex items-center shrink-0">
          <div className="absolute -left-3.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-[#F24E00] z-10" />
          <div className="w-full border-t border-dashed border-gray-300 mx-3.5" />
          <div className="absolute -right-3.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-[#F24E00] z-10" />
        </div>

        {/* Direct QR Code Section */}
        <div className="flex flex-col items-center justify-center min-h-0 py-0.5">
          {/* Scanned / Status Notification Badge */}
          {isRefunded ? (
            <div className="mb-1.5 flex items-center justify-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-0.5 sm:px-4 sm:py-1 bg-red-600 text-white rounded-full text-[10px] sm:text-xs font-black uppercase tracking-wider shadow-xs animate-in fade-in zoom-in-95 duration-200">
                <XCircle className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>{lang === 'lo' ? 'ປີ້ຖືກຍົກເລີກແລ້ວ (ໂມຄະ)' : 'CANCELLED - QR VOIDED'}</span>
              </span>
            </div>
          ) : isScanned ? (
            <div className="mb-1.5 flex items-center justify-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-0.5 sm:px-4 sm:py-1 bg-emerald-600 dark:bg-emerald-500 text-white rounded-full text-[10px] sm:text-xs font-black uppercase tracking-wider shadow-xs animate-in fade-in zoom-in-95 duration-200">
                <CheckCircle2 className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>{lang === 'lo' ? 'ສະແກນແລ້ວ' : 'ALREADY SCANNED'}</span>
              </span>
            </div>
          ) : isExpired ? (
            <div className="mb-1.5 flex items-center justify-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-0.5 sm:px-4 sm:py-1 bg-red-500 dark:bg-red-500 text-white rounded-full text-[10px] sm:text-xs font-black uppercase tracking-wider shadow-xs animate-in fade-in zoom-in-95 duration-200">
                <XCircle className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>{lang === 'lo' ? 'ໝົດອາຍຸ' : 'EXPIRED'}</span>
              </span>
            </div>
          ) : (
            <div className="mb-1.5 text-xs font-medium text-gray-500 text-center">
              {lang === 'lo' ? 'ສະແກນ QR ເພື່ອເຂົ້າງານ' : 'Scan to enter'}
            </div>
          )}

          {/* Subtitle / Notice for Refunded */}
          {isRefunded && (
            <div className="mb-1 text-[10px] sm:text-[11px] font-bold text-red-500 uppercase tracking-wider text-center">
              {lang === 'lo' ? 'QR Code ຖືກຍົກເລີກແລ້ວ ບໍ່ສາມາດສະແກນໄດ້' : 'QR code deactivated - Entry prohibited'}
            </div>
          )}

          <div className="relative bg-white rounded-2xl border border-gray-200 shadow-xs p-2.5 sm:p-3 flex items-center justify-center overflow-hidden shrink-0 mx-auto">
            {isRefunded ? (
              <div className="w-[180px] h-[180px] sm:w-[195px] sm:h-[195px] flex flex-col items-center justify-center text-center p-2.5 bg-red-50/70 rounded-xl border-2 border-dashed border-red-300">
                <div className="w-9 h-9 rounded-full bg-red-100 flex items-center justify-center text-red-600 mb-1.5 shadow-inner">
                  <XCircle className="w-5 h-5 stroke-[2.5]" />
                </div>
                <div className="text-xs font-black text-red-600 uppercase tracking-wider">
                  {lang === 'lo' ? 'QR Code ຖືກຍົກເລີກແລ້ວ' : 'QR CODE VOIDED'}
                </div>
                <p className="text-[9.5px] sm:text-[10px] font-medium text-gray-500 mt-1 leading-relaxed max-w-[170px]">
                  {lang === 'lo'
                    ? 'ປີ້ໃບນີ້ຖືກຍົກເລີກແລ້ວ ລະຫັດຖືກຍົກເລີກ ແລະ ບໍ່ສາມາດສະແກນເຂົ້າງານໄດ້.'
                    : 'This ticket was cancelled. The QR code has been deactivated.'}
                </p>
              </div>
            ) : ticketCode ? (
              <>
                <QRCodeSVG
                  value={ticketCode}
                  size={210}
                  className={`w-[180px] h-[180px] sm:w-[195px] sm:h-[195px] transition-all duration-300 ${
                    isScanned || isExpired ? 'opacity-35 grayscale-[40%]' : 'opacity-100'
                  }`}
                  level="H"
                  includeMargin={false}
                />

                {/* Scanned Badge Stamp Overlay */}
                {isScanned && (
                  <motion.div
                    initial={{ scale: 0.85, opacity: 0, rotate: -4 }}
                    animate={{ scale: 1, opacity: 1, rotate: -4 }}
                    transition={{ type: 'spring', damping: 20, stiffness: 300 }}
                    className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none p-2"
                  >
                    <div className="bg-emerald-600 text-white px-3.5 py-1.5 rounded-xl shadow-xl border-2 border-white flex flex-col items-center justify-center text-center">
                      <div className="flex items-center gap-1.5 font-black text-xs sm:text-sm tracking-wider uppercase drop-shadow-xs">
                        <CheckCircle2 className="w-4 h-4 stroke-[2.5]" />
                        <span>{lang === 'lo' ? 'ສະແກນແລ້ວ' : 'ALREADY SCANNED'}</span>
                      </div>
                      <span className="text-[8.5px] sm:text-[9.5px] font-bold text-emerald-100 tracking-wide mt-0.5">
                        {lang === 'lo' ? 'ກວດສອບການເຂົ້າຮ່ວມແລ້ວ' : 'Entry Verified'}
                      </span>
                    </div>
                  </motion.div>
                )}

                {/* Expired Badge Stamp Overlay */}
                {isExpired && (
                  <motion.div
                    initial={{ scale: 0.85, opacity: 0, rotate: -4 }}
                    animate={{ scale: 1, opacity: 1, rotate: -4 }}
                    transition={{ type: 'spring', damping: 20, stiffness: 300 }}
                    className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none p-2"
                  >
                    <div className="bg-red-500 text-white px-3.5 py-1.5 rounded-xl shadow-xl border-2 border-white flex flex-col items-center justify-center text-center">
                      <div className="flex items-center gap-1.5 font-black text-xs sm:text-sm tracking-wider uppercase drop-shadow-xs">
                        <XCircle className="w-4 h-4 stroke-[2.5]" />
                        <span>{lang === 'lo' ? 'ໝົດອາຍຸ' : 'EXPIRED'}</span>
                      </div>
                      <span className="text-[8.5px] sm:text-[9.5px] font-bold text-red-100 tracking-wide mt-0.5">
                        {lang === 'lo' ? 'ກິດຈະກຳສິ້ນສຸດແລ້ວ' : 'Event Ended'}
                      </span>
                    </div>
                  </motion.div>
                )}
              </>
            ) : (
              qrFallback ?? (
                <p className="px-5 py-8 text-center text-sm font-semibold text-gray-500">
                  {lang === 'lo' ? 'ບໍ່ພົບ QR ປີ້ຈາກ Backend' : 'Ticket QR is unavailable from the backend'}
                </p>
              )
            )}
          </div>
        </div>

        {/* Sponsor banner: only when the admin has ads switched on (Site settings) */}
        {resolvedAd.isDisplayed ? (
          <div className="shrink-0 w-full mt-2 sm:mt-2.5 flex items-center justify-center">
            {(() => {
              const bannerUrl = resolvedAd.bannerUrl || '/Pasopkan ads.png';
              const websiteUrl =
                resolvedAd.websiteUrl ||
                (resolvedAd.status === 'default_fallback' ? undefined : 'https://pasopkan.com');
              const adName = resolvedAd.name || 'Pasopkan Sponsor Ad';
              const image = (
                <img
                  src={bannerUrl}
                  alt={adName}
                  title={adName}
                  className={`w-full h-full object-cover object-center rounded-xl sm:rounded-2xl ${
                    websiteUrl ? 'group-hover:scale-[1.02] transition-transform duration-200' : ''
                  }`}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = '/Pasopkan ads.png';
                  }}
                />
              );
              return (
                <div className="w-full h-11 sm:h-12 rounded-xl sm:rounded-2xl overflow-hidden bg-gray-50 border border-gray-200/80 shadow-2xs">
                  {websiteUrl ? (
                    <a
                      href={websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full h-full block relative group"
                      title={adName}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {image}
                    </a>
                  ) : (
                    image
                  )}
                </div>
              );
            })()}
          </div>
        ) : (
          emptyAdSlot && <div className="shrink-0 w-full mt-2 sm:mt-2.5">{emptyAdSlot}</div>
        )}
      </div>
    </div>
  );
}

export default ETicketCard;
