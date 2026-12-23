import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, QrCode, XCircle } from 'lucide-react';
import { formatEventDateDDMMYYYY, todayInLaos } from '../../lib/dateFormat';
import { laosDateTime, type ScannerText } from './scannerText';

export type TicketProblem = 'unknown' | 'otherEvent' | 'unpaid' | 'cancelled';
export type Group = { position: number; total: number; checkedIn: number };

export interface ScannedTicket {
  /** What the camera read or staff typed. */
  code: string;
  ticketId: string;
  attendeeName: string;
  ticketType: string;
  problem?: TicketProblem;
  alreadyCheckedIn?: boolean;
  checkedInAt?: string;
  checkedInStaff?: string;
  visitDate?: string;
  visitTime?: string;
  wrongDay?: boolean;
  /** The event's first day, when it has not come yet. */
  opensOn?: string;
  group?: Group;
  answers: { label: string; value: string }[];
}

const TONES = {
  go: { band: 'bg-emerald-500 text-black', edge: 'border-emerald-500', Icon: CheckCircle2 },
  care: { band: 'bg-amber-400 text-black', edge: 'border-amber-400', Icon: AlertCircle },
  stop: { band: 'bg-red-700 text-white', edge: 'border-red-700', Icon: XCircle },
} as const;

/** A card that slides up over the camera. The screen's edge takes the colour of the answer too. */
const SHEET =
  'mx-auto flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-white text-adv-slate shadow-2xl transition-transform duration-200 starting:translate-y-full motion-reduce:transition-none';
const backdrop = (edge: string) =>
  `fixed inset-0 z-[200] flex flex-col justify-end border-8 bg-black/60 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] outline-none sm:justify-center ${edge}`;

function verdictOf(ticket: ScannedTicket, t: ScannerText) {
  if (ticket.problem) return { tone: 'stop', title: t.stop, reason: t[ticket.problem] } as const;
  if (ticket.alreadyCheckedIn) return { tone: 'care', title: t.stop, reason: t.used } as const;
  if (ticket.wrongDay)
    return {
      tone: 'stop',
      title: t.wrongDay,
      reason: ticket.opensOn ? t.tooEarlyReason : t.wrongDayReason,
    } as const;
  return { tone: 'go', title: t.valid, reason: t.validReason } as const;
}

/** "5 minutes ago": minutes mean a double scan, hours may mean a shared ticket. */
function timeAgo(at: string, lang: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(at)) / 60_000));
  const count = (n: number, en: string, lo: string) =>
    lang === 'lo' ? `${n} ${lo}ກ່ອນ` : `${n} ${en}${n === 1 ? '' : 's'} ago`;
  if (minutes < 1) return lang === 'lo' ? 'ຫາກໍໃຊ້' : 'Just now';
  if (minutes < 60) return count(minutes, 'minute', 'ນາທີ');
  if (minutes < 1440) return count(Math.floor(minutes / 60), 'hour', 'ຊົ່ວໂມງ');
  return count(Math.floor(minutes / 1440), 'day', 'ມື້');
}

const groupText = (group: Group, lang: string) =>
  lang === 'lo'
    ? `ໃບທີ ${group.position} ຈາກ ${group.total} · ເຂົ້າແລ້ວ ${group.checkedIn}`
    : `Ticket ${group.position} of ${group.total} · ${group.checkedIn} already in`;

/** The answer after a scan, at the bottom of the screen where the thumb is. */
export function ScanResult({
  ticket,
  t,
  lang,
  busy,
  onConfirm,
  onNext,
}: {
  ticket: ScannedTicket;
  t: ScannerText;
  lang: string;
  busy: boolean;
  onConfirm: () => void;
  onNext: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  // Focus the panel, not a button: the Enter key that sent a typed code must not confirm it too.
  useEffect(() => panel.current?.focus(), []);

  const verdict = verdictOf(ticket, t);
  const tone = TONES[verdict.tone];
  const canConfirm = verdict.tone === 'go';
  const used = ticket.alreadyCheckedIn && ticket.checkedInAt ? ticket.checkedInAt : null;
  const usedOn = used ? laosDateTime(used) : null;
  const row = 'flex items-start justify-between gap-4 py-3';
  const label = 'shrink-0 text-sm text-gray-600';

  return createPortal(
    <div
      ref={panel}
      role="dialog"
      aria-modal="true"
      aria-labelledby="scan-verdict"
      aria-describedby="scan-reason"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !busy) onNext();
      }}
      className={backdrop(tone.edge)}
    >
      <div className={SHEET}>
        <div className={`flex shrink-0 items-center gap-3 p-4 ${tone.band}`}>
          <tone.Icon className="h-14 w-14 shrink-0" strokeWidth={2.5} aria-hidden="true" />
          <div className="min-w-0">
            {/* The site colours every heading dark; this one needs its band's colour. */}
            <h2
              id="scan-verdict"
              style={{ color: 'inherit' }}
              className="text-3xl font-black uppercase leading-tight"
            >
              {verdict.title}
            </h2>
            <p id="scan-reason" className="text-base font-bold leading-snug">
              {verdict.reason}
            </p>
          </div>
        </div>

        {!ticket.problem && (
          <div className="min-h-0 overflow-y-auto px-5 pt-5">
            <p className="break-words text-3xl font-black leading-tight">{ticket.attendeeName}</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="rounded-lg bg-adv-slate px-3 py-1 text-lg font-black text-white">
                {ticket.ticketType}
              </span>
              {ticket.group && ticket.group.total > 1 && (
                <span className="text-base font-bold">{groupText(ticket.group, lang)}</span>
              )}
            </div>

            {(used || ticket.visitDate || ticket.answers.length > 0) && (
              <div className="mt-4 divide-y divide-gray-200 border-t border-gray-200 text-base font-bold">
                {used && usedOn && (
                  <div className={row}>
                    <span className={label}>{t.usedAt}</span>
                    <span className="min-w-0 text-right">
                      <span className="block text-xl font-black">{timeAgo(used, lang)}</span>
                      <span className="block text-sm">
                        {[
                          `${formatEventDateDDMMYYYY(usedOn.day)} ${usedOn.time}`,
                          ticket.checkedInStaff,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                  </div>
                )}
                {ticket.visitDate && (
                  <div className={row}>
                    <span className={label}>{ticket.opensOn ? t.eventDay : t.bookedFor}</span>
                    <span className="min-w-0 text-right">
                      <span className="block">{formatEventDateDDMMYYYY(ticket.visitDate)}</span>
                      {ticket.visitTime && <span className="block">{ticket.visitTime}</span>}
                    </span>
                  </div>
                )}
                {ticket.wrongDay && !used && (
                  <div className={row}>
                    <span className={label}>{t.today}</span>
                    <span>{formatEventDateDDMMYYYY(todayInLaos())}</span>
                  </div>
                )}
                {ticket.answers.map((answer) => (
                  <div key={answer.label} className={row}>
                    <span className="text-sm text-gray-600">{answer.label}</span>
                    <span className="min-w-0 break-words text-right">{answer.value}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="shrink-0 space-y-2.5 p-4">
          {canConfirm && (
            <button
              type="button"
              disabled={busy}
              onClick={onConfirm}
              className="flex min-h-16 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-xl font-black text-black active:scale-[0.98] disabled:opacity-60"
            >
              <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
              {t.confirm}
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={onNext}
            className={`flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl font-black active:scale-[0.98] disabled:opacity-60 ${
              canConfirm
                ? 'min-h-12 bg-gray-100 text-base text-adv-slate'
                : 'min-h-16 bg-adv-slate text-xl text-white'
            }`}
          >
            <QrCode className="h-5 w-5" aria-hidden="true" />
            {t.next}
          </button>
          <p className="break-all text-center font-mono text-xs text-gray-600">{ticket.ticketId}</p>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export type CheckedIn = Pick<ScannedTicket, 'attendeeName' | 'ticketType' | 'group'>;

/** Shown for a moment after a check-in, then the camera goes on by itself. A tap skips it. */
export function ScanSuccess({
  guest,
  t,
  lang,
  onDone,
}: {
  guest: CheckedIn;
  t: ScannerText;
  lang: string;
  onDone: () => void;
}) {
  return createPortal(
    <div role="status" onClick={onDone} className={`cursor-pointer ${backdrop(TONES.go.edge)}`}>
      <div className="mx-auto flex w-full max-w-md flex-col items-center gap-2 rounded-3xl bg-emerald-500 px-5 py-8 text-center text-black shadow-2xl">
        <CheckCircle2 className="h-24 w-24 shrink-0" strokeWidth={2.5} aria-hidden="true" />
        <p className="text-4xl font-black uppercase leading-tight">{t.checkedIn}</p>
        <p className="max-w-full break-words text-2xl font-black leading-tight">{guest.attendeeName}</p>
        <p className="rounded-lg bg-black px-3 py-1 text-lg font-black text-white">{guest.ticketType}</p>
        {guest.group && guest.group.total > 1 && (
          <p className="text-base font-bold">
            {groupText({ ...guest.group, checkedIn: guest.group.checkedIn + 1 }, lang)}
          </p>
        )}
      </div>
    </div>,
    document.body,
  );
}
