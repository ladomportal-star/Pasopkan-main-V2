import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, Pause, Play, Ticket } from 'lucide-react';
import { api, type SalesPause } from '../lib/api';
import { Sheet } from './scanner/Sheet';

const text = {
  en: {
    title: 'Ticket sales',
    onSale: 'On sale',
    waiting: 'Waiting for approval',
    paused: 'Paused',
    onSaleHint: 'Need to stop selling for a while? Ask to pause. The Pasopkan team approves it first.',
    waitingHint: 'We are checking your request. Tickets are still on sale until it is approved.',
    pausedHint: 'Nobody can buy new tickets. Tickets already sold still work.',
    rejected: 'Your last request was not approved:',
    pause: 'Pause ticket sales',
    reason: 'Why do you want to pause?',
    reasonExample: 'e.g. The bus is being repaired this week',
    send: 'Send request',
    back: 'Cancel',
    pauseTitle: 'Pause ticket sales?',
    pauseText: 'After the Pasopkan team approves, nobody can buy new tickets until you open sales again.',
    openTitle: 'Open sales again?',
    openText: 'Guests can buy tickets right away. To pause again, you must ask again.',
    openYes: 'Yes, open sales',
    adminPaused: 'The Pasopkan team paused the ticket sales. Contact us to open them again. Tickets already sold still work.',
    withdraw: 'Cancel request',
    open: 'Open sales again',
    failed: 'Could not save. Check the internet and try again.',
    loadFailed: 'Could not load the ticket sales status.',
    retry: 'Try again',
    yourReason: 'Reason:',
  },
  lo: {
    title: 'ການຂາຍປີ້',
    onSale: 'ກຳລັງຂາຍ',
    waiting: 'ລໍຖ້າອະນຸມັດ',
    paused: 'ຢຸດຂາຍຊົ່ວຄາວ',
    onSaleHint: 'ຢາກຢຸດຂາຍຊົ່ວຄາວບໍ? ສົ່ງຄຳຂໍໄດ້ເລີຍ. ທີມງານ Pasopkan ຈະອະນຸມັດກ່ອນ.',
    waitingHint: 'ພວກເຮົາກຳລັງກວດຄຳຂໍ. ປີ້ຍັງເປີດຂາຍຢູ່ ຈົນກວ່າຈະອະນຸມັດ.',
    pausedHint: 'ບໍ່ມີໃຜຊື້ປີ້ໃໝ່ໄດ້. ປີ້ທີ່ຂາຍແລ້ວຍັງໃຊ້ໄດ້ປົກກະຕິ.',
    rejected: 'ຄຳຂໍຄັ້ງກ່ອນບໍ່ຜ່ານການອະນຸມັດ:',
    pause: 'ຢຸດຂາຍປີ້ຊົ່ວຄາວ',
    reason: 'ເປັນຫຍັງຈຶ່ງຢາກຢຸດຂາຍ?',
    reasonExample: 'ຕົວຢ່າງ: ລົດກຳລັງສ້ອມແປງອາທິດນີ້',
    send: 'ສົ່ງຄຳຂໍ',
    back: 'ຍົກເລີກ',
    pauseTitle: 'ຢຸດຂາຍປີ້ຊົ່ວຄາວບໍ?',
    pauseText: 'ຫຼັງຈາກທີມງານ Pasopkan ອະນຸມັດ, ຈະບໍ່ມີໃຜຊື້ປີ້ໃໝ່ໄດ້ ຈົນກວ່າທ່ານຈະເປີດຂາຍຄືນ.',
    openTitle: 'ເປີດຂາຍປີ້ຄືນບໍ?',
    openText: 'ລູກຄ້າຈະຊື້ປີ້ໄດ້ທັນທີ. ຖ້າຢາກຢຸດອີກ ຕ້ອງສົ່ງຄຳຂໍໃໝ່.',
    openYes: 'ເປີດຂາຍເລີຍ',
    adminPaused: 'ທີມງານ Pasopkan ຢຸດຂາຍປີ້ຊົ່ວຄາວ. ກະລຸນາຕິດຕໍ່ພວກເຮົາເພື່ອເປີດຂາຍຄືນ. ປີ້ທີ່ຂາຍແລ້ວຍັງໃຊ້ໄດ້.',
    withdraw: 'ຖອນຄຳຂໍ',
    open: 'ເປີດຂາຍຄືນ',
    failed: 'ບັນທຶກບໍ່ໄດ້. ກວດເບິ່ງອິນເຕີເນັດ ແລ້ວລອງໃໝ່.',
    loadFailed: 'ໂຫຼດສະຖານະການຂາຍປີ້ບໍ່ໄດ້.',
    retry: 'ລອງໃໝ່',
    yourReason: 'ເຫດຜົນ:',
  },
};

const button =
  'flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold disabled:cursor-wait disabled:opacity-60';
const green = `${button} bg-emerald-700 text-white hover:bg-emerald-800`;
const quiet = `${button} bg-gray-100 text-adv-slate hover:bg-gray-200 dark:bg-zinc-800 dark:text-white`;

/**
 * The sales of one live event. Organizers ask to pause booking events (`canAsk`); for other events
 * the card shows only when an admin paused the sales. Give it `key={event.id}`.
 */
export function SalesPauseCard({
  eventId,
  canAsk,
  lang,
}: {
  eventId: string;
  canAsk: boolean;
  lang: string;
}) {
  const t = text[lang === 'lo' ? 'lo' : 'en'];
  const [state, setState] = useState<SalesPause | null>(null);
  const [failed, setFailed] = useState<'load' | 'save' | null>(null);
  const [asking, setAsking] = useState<'pause' | 'open' | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let active = true;
    void api.getSalesPause(eventId).then((res) => {
      if (!active) return;
      if (res.ok && res.data) setState(res.data);
      setFailed(res.ok ? null : 'load');
    });
    return () => {
      active = false;
    };
  }, [eventId, tries]);

  const save = async (change: ReturnType<typeof api.getSalesPause>) => {
    setBusy(true);
    setFailed(null);
    const res = await change;
    setBusy(false);
    if (!res.ok || !res.data) return setFailed('save');
    setState(res.data);
    setAsking(null);
  };
  const ask = (what: 'pause' | 'open') => {
    setReason('');
    setFailed(null);
    setAsking(what);
  };
  const confirm = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (asking === 'open') void save(api.endSalesPause(eventId));
    else if (reason.trim()) void save(api.requestSalesPause(eventId, reason.trim()));
  };

  const request = state?.request;
  const now = state?.paused ? 'paused' : request?.status === 'pending' ? 'waiting' : 'onSale';
  const badge = {
    onSale: 'bg-emerald-50 text-emerald-800',
    waiting: 'bg-amber-50 text-amber-800',
    paused: 'bg-red-50 text-red-800',
  }[now];
  const spinner = busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />;

  if (!canAsk && !state?.paused) return null;
  return (
    <section
      aria-labelledby="sales-pause-title"
      className="rounded-2xl border border-gray-100 bg-white p-4 text-adv-slate shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-white sm:rounded-3xl sm:p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h4 id="sales-pause-title" className="flex items-center gap-2 text-base font-bold">
          <Ticket className="h-4 w-4 shrink-0 text-adv-orange" aria-hidden="true" />
          {t.title}
        </h4>
        {state && (
          <span role="status" className={`rounded-full px-3 py-1 text-xs font-bold ${badge}`}>
            {t[now]}
          </span>
        )}
      </div>

      {state && (
        <>
          <p className="mt-1 text-sm text-gray-600 dark:text-zinc-400">{now === 'paused' && request?.byAdmin ? t.adminPaused : t[`${now}Hint`]}</p>
          {now !== 'onSale' && request?.reason && (
            <p className="mt-2 break-words text-sm">
              <span className="font-bold">{t.yourReason}</span> {request.reason}
            </p>
          )}
          {now === 'onSale' && request?.status === 'rejected' && (
            <p className="mt-2 break-words rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              <span className="font-bold">{t.rejected}</span> {request.rejectionReason}
            </p>
          )}
          {now === 'onSale' ? (
            <button type="button" onClick={() => ask('pause')} className={`${quiet} mt-3 w-full sm:w-auto`}>
              <Pause className="h-4 w-4" aria-hidden="true" />
              {t.pause}
            </button>
          ) : now === 'waiting' ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void save(api.endSalesPause(eventId))}
              className={`${quiet} mt-3 w-full sm:w-auto`}
            >
              {spinner}
              {t.withdraw}
            </button>
          ) : (
            !request?.byAdmin && (
              <button type="button" onClick={() => ask('open')} className={`${green} mt-3 w-full sm:w-auto`}>
                <Play className="h-4 w-4" aria-hidden="true" />
                {t.open}
              </button>
            )
          )}
        </>
      )}

      {failed && !asking && (
        <p role="alert" className="mt-3 text-sm font-semibold text-red-700 dark:text-red-300">
          {failed === 'load' ? t.loadFailed : t.failed}{' '}
          {failed === 'load' && (
            <button type="button" onClick={() => setTries((n) => n + 1)} className="min-h-11 cursor-pointer underline">
              {t.retry}
            </button>
          )}
        </p>
      )}

      {/* A second step, so one wrong tap never changes the sales. */}
      {asking && (
        <Sheet
          title={asking === 'pause' ? t.pauseTitle : t.openTitle}
          closeLabel={t.back}
          atTop={asking === 'pause'}
          onClose={() => setAsking(null)}
        >
          <form onSubmit={confirm}>
            <p className="text-base text-gray-700">{asking === 'pause' ? t.pauseText : t.openText}</p>
            {asking === 'pause' && (
              <label className="mt-4 block text-sm font-bold">
                {t.reason}
                <input
                  required
                  maxLength={300}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={t.reasonExample}
                  className="mt-1.5 h-12 w-full rounded-xl border bg-gray-50 px-4 text-base font-medium text-adv-slate focus:border-adv-orange focus:outline-none"
                />
              </label>
            )}
            {failed === 'save' && (
              <p role="alert" className="mt-3 text-sm font-semibold text-red-700">
                {t.failed}
              </p>
            )}
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button type="button" data-focus onClick={() => setAsking(null)} className={quiet}>
                {t.back}
              </button>
              <button
                type="submit"
                disabled={busy || (asking === 'pause' && !reason.trim())}
                className={asking === 'pause' ? `${button} bg-red-700 text-white hover:bg-red-800` : green}
              >
                {spinner}
                {asking === 'pause' ? t.send : t.openYes}
              </button>
            </div>
          </form>
        </Sheet>
      )}
    </section>
  );
}
