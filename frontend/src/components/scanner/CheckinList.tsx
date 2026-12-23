import { useMemo, useState } from 'react';
import { shownTicketCode } from '../../lib/ticketCode';
import { ChevronRight, Search } from 'lucide-react';
import type { BackendCheckIn } from '../../lib/api';
import { Sheet } from './Sheet';
import { answerRows, whenOf, type ScannerText } from './scannerText';

const PAGE = 10;

/** Guests already inside, newest first. A guest with answers opens them on tap. */
export function CheckinList({
  checkins,
  questions,
  t,
}: {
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

  return (
    <>
      {checkins.length === 0 ? (
        <p className="py-6 text-center text-sm font-medium text-gray-600">{t.noCheckins}</p>
      ) : (
        <>
          <label className="relative block">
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
              className="h-12 w-full rounded-2xl bg-gray-100 pl-10 pr-3 text-base font-medium text-adv-slate placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-adv-orange"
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
                        {checkin.ticketType && `${checkin.ticketType} · `}
                        <span className="whitespace-nowrap">
                          {shownTicketCode(checkin.ticketCode || '')}
                        </span>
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
        <Sheet
          title={open.attendeeName || t.guest}
          subtitle={[open.ticketType, t.answers].filter(Boolean).join(' · ')}
          closeLabel={t.close}
          onClose={() => setOpen(null)}
        >
          <dl className="divide-y divide-gray-200">
            {answerRows(open.customAnswers, questions, t).map((row) => (
              <div key={row.label} className="py-3">
                <dt className="text-sm text-gray-600">{row.label}</dt>
                <dd className="break-words text-lg font-bold">{row.value}</dd>
              </div>
            ))}
          </dl>
        </Sheet>
      )}
    </>
  );
}
