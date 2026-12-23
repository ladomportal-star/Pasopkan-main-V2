import { useEffect, useRef } from 'react';
import { CheckCircle2, QrCode, XCircle } from 'lucide-react';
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

export function verdictOf(ticket: ScannedTicket, t: ScannerText) {
  if (ticket.problem) return { good: false, title: t[ticket.problem], reason: t.doNotLetIn };
  // The time and the person are listed below, so staff can decide about a guest coming back.
  if (ticket.alreadyCheckedIn) return { good: false, title: t.used, reason: t.usedReason };
  if (ticket.wrongDay)
    return {
      good: false,
      title: t.wrongDay,
      reason: ticket.opensOn ? t.tooEarlyReason : t.wrongDayReason,
    };
  return { good: true, title: t.valid, reason: t.validReason };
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

/** The answer after a scan. The guest's details scroll if they are long; the buttons never do. */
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
  const canConfirm = verdict.good;
  const Icon = canConfirm ? CheckCircle2 : XCircle;
  const used = ticket.alreadyCheckedIn && ticket.checkedInAt ? ticket.checkedInAt : null;
  const usedOn = used ? laosDateTime(used) : null;
  const row = 'flex items-start justify-between gap-4 py-3';
  const label = 'shrink-0 text-sm text-gray-600';

  return (
    <section
      ref={panel}
      aria-labelledby="scan-verdict"
      aria-describedby="scan-reason"
      tabIndex={-1}
      className="flex min-h-0 flex-1 flex-col outline-none"
    >
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4">
        {/* The site colours every heading dark; this one needs the colour of the answer. */}
        <h2
          id="scan-verdict"
          style={{ color: canConfirm ? '#047857' : '#c10007' }}
          className="flex items-center gap-2.5 text-3xl font-black leading-tight"
        >
          <Icon className="h-10 w-10 shrink-0" strokeWidth={2.5} aria-hidden="true" />
          <span className="min-w-0">{verdict.title}</span>
        </h2>
        <p id="scan-reason" className="mt-0.5 text-base font-bold leading-snug">
          {verdict.reason}
        </p>

        {!ticket.problem && (
          <div className="pt-3">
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
              <div className="mt-3 divide-y divide-gray-200 border-t border-gray-200 text-base font-bold">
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

        {ticket.problem && (
          <p className="mt-3 break-all font-mono text-sm text-gray-600">{ticket.ticketId}</p>
        )}
      </div>

      <div className="shrink-0 space-y-2.5 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        {canConfirm && (
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="flex min-h-16 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-adv-orange text-xl font-black text-black active:scale-[0.98] disabled:opacity-60"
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
      </div>
    </section>
  );
}

export type CheckedIn = Pick<ScannedTicket, 'attendeeName' | 'ticketType' | 'group'>;

/** Shown for a moment after a check-in, then scanning goes on by itself. A tap skips it. */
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
  return (
    <div
      role="status"
      onClick={onDone}
      className="m-3 flex min-h-0 flex-1 cursor-pointer flex-col items-center justify-center gap-2 overflow-y-auto rounded-3xl bg-emerald-500 p-5 text-center text-black"
    >
      <CheckCircle2 className="h-20 w-20 shrink-0" strokeWidth={2.5} aria-hidden="true" />
      <p className="text-4xl font-black leading-tight">{t.checkedIn}</p>
      <p className="max-w-full break-words text-2xl font-black leading-tight">
        {guest.attendeeName}
      </p>
      <p className="text-lg font-bold">
        {[
          guest.ticketType,
          guest.group &&
            guest.group.total > 1 &&
            groupText({ ...guest.group, checkedIn: guest.group.checkedIn + 1 }, lang),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
    </div>
  );
}
