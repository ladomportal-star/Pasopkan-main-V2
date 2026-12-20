import { useEffect, useState } from 'react';
import { Clock, Send, Trash2 } from 'lucide-react';
import { api, type SlotRequest } from '../lib/api';

const text = {
  en: {
    title: 'Add a time slot',
    desc: 'Your event stays on sale with its current slots. A new slot opens for booking after an admin approves it.',
    time: 'Time',
    capacity: 'Places',
    send: 'Add time slot',
    sending: 'Sending...',
    waiting: 'Waiting for admin approval',
    approved: 'Approved and open for booking',
    rejected: 'Not approved',
    reason: 'Reason',
    remove: 'Remove',
    removing: 'To be removed after admin approval',
    undo: 'Keep',
    exists: 'This time slot already exists',
    pickTime: 'Choose a time',
    failed: 'Could not send the request',
  },
  lo: {
    title: 'ເພີ່ມຮອບເວລາ',
    desc: 'ກິດຈະກຳຍັງເປີດຂາຍຕາມຮອບເດີມ. ຮອບໃໝ່ຈະເປີດໃຫ້ຈອງ ຫຼັງຈາກແອັດມິນອະນຸມັດ.',
    time: 'ເວລາ',
    capacity: 'ຈຳນວນບ່ອນ',
    send: 'ເພີ່ມຮອບເວລາ',
    sending: 'ກຳລັງສົ່ງ...',
    waiting: 'ລໍຖ້າແອັດມິນອະນຸມັດ',
    approved: 'ອະນຸມັດແລ້ວ ເປີດໃຫ້ຈອງແລ້ວ',
    rejected: 'ບໍ່ຜ່ານການອະນຸມັດ',
    reason: 'ເຫດຜົນ',
    remove: 'ລຶບ',
    removing: 'ຈະລຶບ ຫຼັງແອັດມິນອະນຸມັດ',
    undo: 'ຍົກເລີກ',
    exists: 'ມີຮອບເວລານີ້ແລ້ວ',
    pickTime: 'ກະລຸນາເລືອກເວລາ',
    failed: 'ສົ່ງຄຳຂໍບໍ່ສຳເລັດ',
  },
};

type Slot = { time: string; capacity: number };

/**
 * Organizer adds a time slot to a live booking event in one step: it is sent for admin approval
 * straight away. Slots already waiting stay in the same request.
 */
export default function SlotRequestPanel({
  eventId,
  currentSlots,
  defaultCapacity,
  lang,
  theme,
  onChange,
  onSent,
}: {
  eventId: string;
  currentSlots: string[];
  defaultCapacity: number;
  lang: 'en' | 'lo';
  theme: 'dark' | 'light';
  /** Called whenever the saved request changes, so other cards can show it. */
  onChange?: (request: SlotRequest | null) => void;
  /** Called after a slot was sent, e.g. to close the popup. */
  onSent?: () => void;
}) {
  const t = text[lang];
  const [request, setRequestState] = useState<SlotRequest | null>(null);
  const setRequest = (next: SlotRequest | null) => {
    setRequestState(next);
    onChange?.(next);
  };
  const [time, setTime] = useState('');
  const [capacity, setCapacity] = useState(String(defaultCapacity || 10));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void api.getSlotRequest(eventId).then((res) => {
      if (active && res.ok) setRequest(res.data?.request ?? null);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  const waiting: Slot[] = request?.status === 'pending' ? request.slots : [];
  const removing: string[] = request?.status === 'pending' ? request.removeSlots ?? [] : [];

  const save = async (slots: Slot[], removeSlots: string[] = removing) => {
    setBusy(true);
    setError(null);
    const empty = !slots.length && !removeSlots.length;
    const res = empty
      ? await api.cancelSlotRequest(eventId)
      : await api.requestNewSlots(eventId, slots, removeSlots);
    setBusy(false);
    if (!res.ok) {
      setError(res.error || t.failed);
      return false;
    }
    setRequest(empty ? null : (res.data as { request: SlotRequest }).request);
    return true;
  };

  const add = async () => {
    if (busy) return;
    if (!time) return setError(t.pickTime);
    if (currentSlots.includes(time) || waiting.some((slot) => slot.time === time)) return setError(t.exists);
    const places = Math.max(1, Number(capacity) || 1);
    if (await save([...waiting, { time, capacity: places }])) {
      setTime('');
      onSent?.();
    }
  };

  const remove = (slotTime: string) => {
    if (!busy) void save(waiting.filter((slot) => slot.time !== slotTime));
  };

  const dark = theme === 'dark';
  const box = dark ? 'bg-zinc-900 border-zinc-800 text-white' : 'bg-white border-gray-100 text-adv-slate';
  const input = dark ? 'bg-zinc-950 border-zinc-700 text-white' : 'bg-gray-50 border-gray-200 text-adv-slate';

  return (
    <div className={`rounded-3xl p-5 sm:p-6 shadow-sm border ${box}`}>
      <div className="flex items-start gap-3 pr-8">
        <div className="w-9 h-9 rounded-xl bg-orange-500/10 text-adv-orange flex items-center justify-center shrink-0">
          <Clock className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-black">{t.title}</h3>
          <p className={`text-xs mt-0.5 ${dark ? 'text-zinc-400' : 'text-gray-500'}`}>{t.desc}</p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-[11px] font-bold">
          {t.time}
          <input
            type="time"
            value={time}
            onChange={(e) => {
              setTime(e.target.value);
              setError(null);
            }}
            className={`h-11 rounded-xl border px-3 text-sm font-mono ${input}`}
          />
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-bold">
          {t.capacity}
          <input
            type="number"
            min={1}
            inputMode="numeric"
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            className={`h-11 rounded-xl border px-3 text-sm ${input}`}
          />
        </label>
      </div>

      <button
        type="button"
        onClick={() => void add()}
        disabled={busy}
        className="mt-3 w-full h-11 rounded-xl bg-adv-orange hover:bg-orange-600 text-white text-sm font-black inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
      >
        <Send className="w-4 h-4" /> {busy ? t.sending : t.send}
      </button>

      {error && <p className="mt-2 text-xs font-bold text-red-600">{error}</p>}

      {waiting.length > 0 && (
        <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          <p className="font-black mb-2">{t.waiting}</p>
          <div className="flex flex-wrap gap-2">
            {waiting.map((slot) => (
              <span
                key={slot.time}
                className="inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-white px-3 py-1.5 font-bold"
              >
                <span className="font-mono">{slot.time}</span>
                <span className="opacity-60">({slot.capacity})</span>
                <button type="button" aria-label={t.remove} disabled={busy} onClick={() => remove(slot.time)}>
                  <Trash2 className="w-3.5 h-3.5 text-red-500" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {removing.length > 0 && (
        <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          <p className="font-black mb-2">{t.removing}</p>
          <div className="flex flex-wrap gap-2">
            {removing.map((slotTime) => (
              <span
                key={slotTime}
                className="inline-flex items-center gap-2 rounded-xl border border-rose-300 bg-white px-3 py-1.5 font-bold"
              >
                <span className="font-mono line-through">{slotTime}</span>
                <button
                  type="button"
                  disabled={busy}
                  className="underline"
                  onClick={() => void save(waiting, removing.filter((time) => time !== slotTime))}
                >
                  {t.undo}
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {request && request.status !== 'pending' && (
        <div
          className={`mt-4 rounded-2xl border p-3 text-xs ${
            request.status === 'approved'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-red-50 text-red-700 border-red-200'
          }`}
        >
          <p className="font-black">{request.status === 'approved' ? t.approved : t.rejected}</p>
          <p className="mt-1 font-mono font-bold">
            {request.slots.map((slot) => `${slot.time} (${slot.capacity})`).join(' · ')}
          </p>
          {request.status === 'rejected' && request.rejectionReason && (
            <p className="mt-1">{t.reason}: {request.rejectionReason}</p>
          )}
        </div>
      )}
    </div>
  );
}
