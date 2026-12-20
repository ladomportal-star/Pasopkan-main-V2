import { useEffect, useState } from 'react';
import { Clock, Plus, Send, Trash2, X } from 'lucide-react';
import { api, type SlotRequest } from '../lib/api';

const text = {
  en: {
    title: 'Add new time slots',
    desc: 'Your event stays on sale with its current slots. New slots open for booking after an admin approves them.',
    time: 'Time',
    capacity: 'Places',
    add: 'Add',
    send: 'Send for approval',
    sending: 'Sending...',
    pending: 'Waiting for admin approval',
    approved: 'Approved and open for booking',
    rejected: 'Not approved',
    reason: 'Reason',
    withdraw: 'Withdraw request',
    exists: 'This slot already exists',
    sent: 'Sent. An admin will review your new slots.',
    failed: 'Could not send the request',
  },
  lo: {
    title: 'ເພີ່ມຮອບເວລາໃໝ່',
    desc: 'ກິດຈະກຳຍັງເປີດຂາຍຕາມຮອບເດີມ. ຮອບໃໝ່ຈະເປີດໃຫ້ຈອງ ຫຼັງຈາກແອັດມິນອະນຸມັດ.',
    time: 'ເວລາ',
    capacity: 'ຈຳນວນບ່ອນ',
    add: 'ເພີ່ມ',
    send: 'ສົ່ງໃຫ້ແອັດມິນອະນຸມັດ',
    sending: 'ກຳລັງສົ່ງ...',
    pending: 'ລໍຖ້າແອັດມິນອະນຸມັດ',
    approved: 'ອະນຸມັດແລ້ວ ເປີດໃຫ້ຈອງແລ້ວ',
    rejected: 'ບໍ່ຜ່ານການອະນຸມັດ',
    reason: 'ເຫດຜົນ',
    withdraw: 'ຖອນຄຳຂໍ',
    exists: 'ມີຮອບເວລານີ້ແລ້ວ',
    sent: 'ສົ່ງແລ້ວ. ແອັດມິນຈະກວດຮອບເວລາໃໝ່ຂອງທ່ານ.',
    failed: 'ສົ່ງຄຳຂໍບໍ່ສຳເລັດ',
  },
};

/** Organizer asks to add time slots to a live booking event; an admin approves them. */
export default function SlotRequestPanel({
  eventId,
  currentSlots,
  defaultCapacity,
  lang,
  theme,
  onChange,
}: {
  eventId: string;
  currentSlots: string[];
  defaultCapacity: number;
  lang: 'en' | 'lo';
  theme: 'dark' | 'light';
  /** Called whenever the saved request changes, so other cards can show it. */
  onChange?: (request: SlotRequest | null) => void;
}) {
  const t = text[lang];
  const [request, setRequestState] = useState<SlotRequest | null>(null);
  const setRequest = (next: SlotRequest | null) => {
    setRequestState(next);
    onChange?.(next);
  };
  const [draft, setDraft] = useState<Array<{ time: string; capacity: number }>>([]);
  const [time, setTime] = useState('');
  const [capacity, setCapacity] = useState(String(defaultCapacity || 10));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    void api.getSlotRequest(eventId).then((res) => {
      if (active && res.ok) setRequest(res.data?.request ?? null);
    });
    return () => {
      active = false;
    };
  }, [eventId]);

  const addDraft = () => {
    if (!time) return;
    if (currentSlots.includes(time) || draft.some((slot) => slot.time === time)) {
      setMessage({ text: t.exists, error: true });
      return;
    }
    setMessage(null);
    const places = Math.max(1, Number(capacity) || 1);
    setDraft((prev) => [...prev, { time, capacity: places }].sort((a, b) => a.time.localeCompare(b.time)));
    setTime('');
  };

  const send = async () => {
    if (!draft.length || busy) return;
    setBusy(true);
    const res = await api.requestNewSlots(eventId, draft);
    if (res.ok && res.data?.request) {
      setRequest(res.data.request);
      setDraft([]);
      setMessage({ text: t.sent, error: false });
    } else {
      setMessage({ text: res.error || t.failed, error: true });
    }
    setBusy(false);
  };

  const withdraw = async () => {
    if (busy) return;
    setBusy(true);
    const res = await api.cancelSlotRequest(eventId);
    if (res.ok) setRequest(null);
    setBusy(false);
  };

  const dark = theme === 'dark';
  const box = dark ? 'bg-zinc-900 border-zinc-800 text-white' : 'bg-white border-gray-100 text-adv-slate';
  const input = dark ? 'bg-zinc-950 border-zinc-700 text-white' : 'bg-gray-50 border-gray-200 text-adv-slate';
  const statusTone =
    request?.status === 'approved'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : request?.status === 'rejected'
        ? 'bg-red-50 text-red-700 border-red-200'
        : 'bg-amber-50 text-amber-800 border-amber-200';

  return (
    <div className={`rounded-3xl p-5 sm:p-6 shadow-sm border ${box}`}>
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-adv-red/10 text-adv-red flex items-center justify-center shrink-0">
          <Clock className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-black">{t.title}</h3>
          <p className={`text-xs mt-0.5 ${dark ? 'text-zinc-400' : 'text-gray-500'}`}>{t.desc}</p>
        </div>
      </div>

      {request && (
        <div className={`mt-4 rounded-2xl border p-3 text-xs ${statusTone}`}>
          <p className="font-black">
            {request.status === 'approved' ? t.approved : request.status === 'rejected' ? t.rejected : t.pending}
          </p>
          <p className="mt-1 font-mono font-bold">
            {request.slots.map((slot) => `${slot.time} (${slot.capacity})`).join(' · ')}
          </p>
          {request.status === 'rejected' && request.rejectionReason && (
            <p className="mt-1">{t.reason}: {request.rejectionReason}</p>
          )}
          {request.status === 'pending' && (
            <button
              type="button"
              onClick={() => void withdraw()}
              disabled={busy}
              className="mt-2 inline-flex items-center gap-1 font-bold underline disabled:opacity-50"
            >
              <X className="w-3.5 h-3.5" /> {t.withdraw}
            </button>
          )}
        </div>
      )}

      {request?.status !== 'pending' && (
        <>
          <div className="mt-4 flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-[11px] font-bold">
              {t.time}
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className={`h-10 rounded-xl border px-3 text-sm font-mono ${input}`}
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
                className={`h-10 w-24 rounded-xl border px-3 text-sm ${input}`}
              />
            </label>
            <button
              type="button"
              onClick={addDraft}
              disabled={!time}
              className="h-10 px-4 rounded-xl bg-adv-slate text-white text-xs font-black inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" /> {t.add}
            </button>
          </div>

          {draft.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {draft.map((slot) => (
                <span
                  key={slot.time}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold ${input}`}
                >
                  <span className="font-mono">{slot.time}</span>
                  <span className="opacity-60">({slot.capacity})</span>
                  <button
                    type="button"
                    aria-label="Remove"
                    onClick={() => setDraft((prev) => prev.filter((item) => item.time !== slot.time))}
                  >
                    <Trash2 className="w-3.5 h-3.5 text-red-500" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => void send()}
            disabled={!draft.length || busy}
            className="mt-4 h-10 px-5 rounded-xl bg-adv-red text-white text-xs font-black inline-flex items-center gap-2 disabled:opacity-40"
          >
            <Send className="w-3.5 h-3.5" /> {busy ? t.sending : t.send}
          </button>
        </>
      )}

      {message && (
        <p className={`mt-3 text-xs font-bold ${message.error ? 'text-red-600' : 'text-emerald-600'}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
