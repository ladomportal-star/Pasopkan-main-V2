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
  go: { page: 'bg-emerald-500 text-black', main: 'bg-black text-white', Icon: CheckCircle2 },
  care: { page: 'bg-amber-400 text-black', main: 'bg-black text-white', Icon: AlertCircle },
  stop: { page: 'bg-red-700 text-white', main: 'bg-white text-black', Icon: XCircle },
} as const;

function verdictOf(ticket: ScannedTicket, t: ScannerText) {
  if (ticket.problem) return { tone: 'stop', title: t.stop, reason: t[ticket.problem] } as const;
  if (ticket.alreadyCheckedIn) return { tone: 'care', title: t.stop, reason: t.used } as const;
  if (ticket.wrongDay)
    return {
      tone: 'stop',
      title: t.wrongDay,
      reason: ticket.opensOn ? t.tooEarlyReason : t.wrongDayReason,
    } as const;
  return { tone: 'go', title: t.letIn, reason: t.letInReason } as const;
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

/** The answer after a scan. It fills the phone, so staff never scroll to find it. */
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
      className={`fixed inset-0 z-[200] overflow-y-auto overscroll-contain outline-none ${tone.page}`}
    >
      <div className="mx-auto flex min-h-full w-full max-w-md flex-col px-5 pt-[max(1.5rem,env(safe-area-inset-top))]">
        <div className="flex flex-1 flex-col items-center justify-center pb-5 text-center">
          <tone.Icon className="h-20 w-20 shrink-0" strokeWidth={2.25} aria-hidden="true" />
          {/* The site colours every heading dark; this one needs the page's colour. */}
          <h2
            id="scan-verdict"
            style={{ color: 'inherit' }}
            className="mt-2 text-5xl font-black uppercase leading-tight"
          >
            {verdict.title}
          </h2>
          <p id="scan-reason" className="mt-1 text-lg font-bold leading-snug">
            {verdict.reason}
          </p>
        </div>

        {!ticket.problem && (
          <div className="rounded-3xl bg-white p-5 text-adv-slate">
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

        <div
          className={`sticky bottom-0 space-y-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 ${tone.page}`}
        >
          {canConfirm && (
            <button
              type="button"
              disabled={busy}
              onClick={onConfirm}
              className={`flex min-h-16 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl text-xl font-black active:scale-[0.98] disabled:opacity-60 ${tone.main}`}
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
              canConfirm ? 'min-h-12 border-2 border-black text-base' : `min-h-16 text-xl ${tone.main}`
            }`}
          >
            <QrCode className="h-5 w-5" aria-hidden="true" />
            {t.next}
          </button>
          <p className="break-all text-center font-mono text-xs">{ticket.ticketId}</p>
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
    <div
      role="status"
      onClick={onDone}
      className="fixed inset-0 z-[200] flex cursor-pointer flex-col items-center justify-center gap-3 bg-emerald-500 p-6 text-center text-black"
    >
      <CheckCircle2 className="h-28 w-28 shrink-0" strokeWidth={2.25} aria-hidden="true" />
      <p className="text-4xl font-black uppercase leading-tight">{t.checkedIn}</p>
      <p className="max-w-full break-words text-3xl font-black leading-tight">{guest.attendeeName}</p>
      <p className="rounded-lg bg-black px-3 py-1 text-lg font-black text-white">{guest.ticketType}</p>
      {guest.group && guest.group.total > 1 && (
        <p className="text-base font-bold">
          {groupText({ ...guest.group, checkedIn: guest.group.checkedIn + 1 }, lang)}
        </p>
      )}
    </div>,
    document.body,
  );
}
