import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, Search, X } from 'lucide-react';
import type { BackendCheckIn } from '../../lib/api';
import { formatEventDateDDMMYYYY, todayInLaos } from '../../lib/dateFormat';
import { answerRows, laosDateTime, type ScannerText } from './scannerText';

const PAGE = 10;

/** Guests already inside, newest first. A guest with answers opens them on tap. */
export function CheckinList({
  title,
  count,
  total,
  checkins,
  questions,
  t,
}: {
  title: string;
  count: number;
  /** 0 when the event has no fixed number of places. */
  total: number;
  checkins: BackendCheckIn[];
  questions?: { id?: string; label?: string; title?: string }[];
  t: ScannerText;
}) {
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<BackendCheckIn | null>(null);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return checkins;
    return checkins.filter((c) =>
      [c.attendeeName, c.ticketCode, c.attendeeEmail, c.attendeePhone].some((value) =>
        (value || '').toLowerCase().includes(q),
      ),
    );
  }, [checkins, query]);

  const today = todayInLaos();
  const whenOf = (at: string) => {
    const { day, time } = laosDateTime(at);
    return day === today ? time : `${formatEventDateDDMMYYYY(day)} ${time}`;
  };

  return (
    <section className="rounded-3xl bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-black">{title}</h2>
        <p className="shrink-0 font-black tabular-nums">
          <span className="text-4xl leading-none text-emerald-700">{count.toLocaleString()}</span>
          {total > 0 && <span className="text-lg text-gray-600"> / {total.toLocaleString()}</span>}
        </p>
      </div>
      {checkins.length === 0 ? (
        <p className="py-6 text-center text-sm font-medium text-gray-600">{t.noCheckins}</p>
      ) : (
        <>
          <label className="relative mt-3 block">
            <span className="sr-only">{t.search}</span>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setShown(PAGE);
              }}
              placeholder={t.search}
              className="h-11 w-full rounded-xl bg-gray-100 pl-10 pr-3 text-base font-medium text-adv-slate placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-adv-orange"
            />
          </label>

          {matches.length === 0 ? (
            <p className="py-6 text-center text-sm font-medium text-gray-600">{t.noMatch}</p>
          ) : (
            <ul className="mt-2 divide-y divide-gray-100">
              {matches.slice(0, shown).map((checkin) => {
                const hasAnswers = answerRows(checkin.customAnswers, questions, t).length > 0;
                const content = (
                  <>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-base font-bold leading-snug">
                        {checkin.attendeeName || t.guest}
                      </span>
                      <span className="block break-words text-sm text-gray-600">
                        {[checkin.ticketType, checkin.ticketCode].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-bold tabular-nums text-emerald-700">
                      {whenOf(checkin.checkedInAt)}
                    </span>
                    {hasAnswers && (
                      <ChevronRight className="h-5 w-5 shrink-0 text-gray-500" aria-hidden="true" />
                    )}
                  </>
                );
                const row = 'flex min-h-14 w-full items-center gap-3 py-2.5 text-left';
                return (
                  <li key={checkin.id || checkin.ticketCode}>
                    {hasAnswers ? (
                      <button
                        type="button"
                        onClick={() => setOpen(checkin)}
                        className={`${row} cursor-pointer`}
                      >
                        {content}
                      </button>
                    ) : (
                      <div className={row}>{content}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {matches.length > shown && (
            <button
              type="button"
              onClick={() => setShown((n) => n + 20)}
              className="mt-2 min-h-11 w-full cursor-pointer rounded-xl bg-gray-100 text-sm font-bold"
            >
              {t.showMore} ({matches.length - shown})
            </button>
          )}
        </>
      )}
      {open && (
        <AnswersWindow
          checkin={open}
          rows={answerRows(open.customAnswers, questions, t)}
          t={t}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  );
}

function AnswersWindow({
  checkin,
  rows,
  t,
  onClose,
}: {
  checkin: BackendCheckIn;
  rows: { label: string; value: string }[];
  t: ScannerText;
  onClose: () => void;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeButton.current?.focus();
    return () => before?.focus();
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-[150] flex items-end justify-center bg-black/60 sm:items-center sm:p-4"
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        // The close button is the only control in here.
        if (e.key === 'Tab') e.preventDefault();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="answers-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-t-3xl bg-white text-adv-slate sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3 p-5 pb-3">
          <div className="min-w-0">
            <h2 id="answers-title" className="break-words text-xl font-black leading-tight">
              {checkin.attendeeName || t.guest}
            </h2>
            <p className="mt-0.5 text-sm text-gray-600">
              {checkin.ticketType} · {t.answers}
            </p>
          </div>
          <button
            ref={closeButton}
            type="button"
            aria-label={t.close}
            onClick={onClose}
            className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full bg-gray-100"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <dl className="divide-y divide-gray-200 overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {rows.map((row) => (
            <div key={row.label} className="py-3">
              <dt className="text-sm text-gray-600">{row.label}</dt>
              <dd className="break-words text-base font-bold">{row.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>,
    document.body,
  );
}
