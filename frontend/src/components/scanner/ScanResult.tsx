import { useEffect, useRef } from 'react';
import { CheckCircle2, QrCode, XCircle } from 'lucide-react';
import { formatEventDateDDMMYYYY, todayInLaos } from '../../lib/dateFormat';
import { shownTicketCode } from '../../lib/ticketCode';
import { laosDateTime, type ScannerText } from './scannerText';

export type TicketProblem = 'unknown' | 'otherEvent' | 'unpaid' | 'cancelled' | 'refundWaiting';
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
  /** The event's last day, when it is over. */
  endedOn?: string;
  group?: Group;
  answers: { label: string; value: string }[];
}

function verdictOf(ticket: ScannedTicket, t: ScannerText) {
  if (ticket.problem) return { good: false, title: t[ticket.problem], reason: t.doNotLetIn };
  // The time and the person are listed below, so staff can decide about a guest coming back.
  if (ticket.alreadyCheckedIn) return { good: false, title: t.used, reason: t.usedReason };
  if (ticket.endedOn) return { good: false, title: t.ended, reason: t.endedReason };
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

const alreadyIn = (group: Group, lang: string) =>
  lang === 'lo' ? `ເຂົ້າແລ້ວ ${group.checkedIn}` : `${group.checkedIn} already in`;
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
  const inGroup = Boolean(ticket.group && ticket.group.total > 1);
  const used = ticket.alreadyCheckedIn && ticket.checkedInAt ? ticket.checkedInAt : null;
  const usedOn = used ? laosDateTime(used) : null;
  const tile = 'rounded-2xl bg-gray-100 px-4 py-3';
  const label = 'block text-sm text-gray-600';
  const value = 'block break-words text-lg font-black leading-snug';

  return (
    <section
      ref={panel}
      aria-labelledby="scan-verdict"
      aria-describedby="scan-reason"
      tabIndex={-1}
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl bg-white outline-none"
    >
      <div
        className={`flex shrink-0 items-center gap-3 px-4 py-3.5 ${
          canConfirm ? 'bg-emerald-500 text-black' : 'bg-red-700 text-white'
        }`}
      >
        <Icon className="h-14 w-14 shrink-0" strokeWidth={2.5} aria-hidden="true" />
        <div className="min-w-0">
          {/* The site colours every heading dark; this one needs its band's colour. */}
          <h2
            id="scan-verdict"
            style={{ color: 'inherit' }}
            className="text-3xl font-black leading-tight"
          >
            {verdict.title}
          </h2>
          <p id="scan-reason" className="text-base font-bold leading-snug">
            {verdict.reason}
          </p>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4">
        {ticket.attendeeName && (
          <p className="break-words text-3xl font-black leading-tight">{ticket.attendeeName}</p>
        )}
        {/* The same number as on the guest's ticket, so the two can be compared. */}
        <p className="mt-1 break-all font-mono text-base text-gray-600">
          {shownTicketCode(ticket.ticketId)}
        </p>
        {ticket.problem ? (
          ticket.ticketType && (
            <div className={`${tile} mt-3`}>
              <span className={label}>{t.ticketType}</span>
              <span className={value}>{ticket.ticketType}</span>
            </div>
          )
        ) : (
          <>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {used && usedOn && (
                <div className={`${tile} col-span-2`}>
                  <span className={label}>{t.usedAt}</span>
                  <span className={value}>{timeAgo(used, lang)}</span>
                  <span className="block text-sm font-bold">
                    {[
                      `${formatEventDateDDMMYYYY(usedOn.day)} ${usedOn.time}`,
                      ticket.checkedInStaff,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
              )}
              {/* The organizer wants staff to read these, so they come before the ticket details. */}
              {ticket.answers.length > 0 && (
                <dl className="col-span-2 divide-y divide-amber-300 rounded-2xl border-2 border-amber-400 bg-amber-50 px-4">
                  {ticket.answers.map((answer) => (
                    <div key={answer.label} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5">
                      <dt className="min-w-0 break-words text-sm text-gray-700">{answer.label}</dt>
                      <dd className="min-w-0 break-words text-lg font-black leading-snug">{answer.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              <div className={`${tile} ${inGroup ? '' : 'col-span-2'}`}>
                <span className={label}>{t.ticketType}</span>
                <span className={value}>{ticket.ticketType}</span>
              </div>
              {inGroup && ticket.group && (
                <div className={tile}>
                  <span className={label}>{t.group}</span>
                  <span className={value}>
                    {ticket.group.position} {t.of} {ticket.group.total}
                  </span>
                  <span className="block text-sm font-bold">{alreadyIn(ticket.group, lang)}</span>
                </div>
              )}
              {ticket.visitDate && (
                <div className={`${tile} ${ticket.wrongDay && !used ? '' : 'col-span-2'}`}>
                  <span className={label}>{ticket.endedOn ? t.lastDay : ticket.opensOn ? t.eventDay : t.bookedFor}</span>
                  <span className={value}>
                    {[formatEventDateDDMMYYYY(ticket.visitDate), ticket.visitTime]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
              )}
              {ticket.wrongDay && !used && (
                <div className={tile}>
                  <span className={label}>{t.today}</span>
                  <span className={value}>{formatEventDateDDMMYYYY(todayInLaos())}</span>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <div className="shrink-0 space-y-2.5 p-4 pt-3">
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
      className="flex min-h-0 flex-1 cursor-pointer flex-col items-center justify-center gap-2 overflow-y-auto rounded-3xl bg-emerald-500 p-5 text-center text-black"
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
