import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, ChevronDown, Copy, Link2, Loader2, Plus, QrCode, Trash2 } from 'lucide-react';
import { api, type EventStaffAssignment, type StaffQuestion } from '../lib/api';
import { copyToClipboard } from '../lib/clipboard';
import { staffLinkPath } from '../lib/staffLink';
import { Sheet } from './scanner/Sheet';

const text = {
  en: {
    title: 'Staff who scan tickets',
    desc: 'Add staff by name and send each person their own link. Each link opens this event only.',
    add: 'Add staff',
    close: 'Close',
    name: 'Staff name',
    nameExample: 'e.g. Noy',
    nameHint: 'They open the link and scan. No account needed.',
    gate: 'Gate (optional)',
    gateExample: 'e.g. Gate 1',
    submit: 'Add & get link',
    sameName: 'This name is already added to this event. Use another name, for example “Noy 2”.',
    addFailed: 'Could not add this person. Check the internet and try again.',
    linkTitle: (name: string) => `Link for ${name}`,
    linkHint: 'Send this link only to this person, or let them scan the QR code with their phone.',
    linkWarning:
      'Anyone with this link can scan tickets for this event. If you send it to the wrong person, remove this name and add it again.',
    copy: 'Copy link',
    copied: 'Copied',
    copyFailed: 'Could not copy. Press and hold the link above to copy it.',
    showLink: 'Show link',
    opened: 'Ready',
    notOpened: 'Link not opened yet',
    remove: 'Remove',
    confirmRemove: 'Remove?',
    removed: (name: string) => `${name} removed. Their link no longer works.`,
    removeFailed: 'Could not remove this person. Their link still works. Try again.',
    none: 'No staff yet. Tap “Add staff” to add the first person.',
    loadFailed: 'Could not load the staff list.',
    retry: 'Try again',
    unnamed: 'Staff',
    questions: 'What staff can see',
    questionLocked: 'Always on',
    questionsOn: (n: number) => `${n} on`,
    questionsDesc: 'Turn on only what staff need at the gate, like T-shirt size. Changes work right away.',
    questionFailed: 'Could not save. Check the internet and try again.',
  },
  lo: {
    title: 'ພະນັກງານສະແກນປີ້',
    desc: 'ເພີ່ມພະນັກງານດ້ວຍຊື່ ແລ້ວສົ່ງລິ້ງໃຫ້ແຕ່ລະຄົນ. ແຕ່ລະລິ້ງໃຊ້ໄດ້ສະເພາະງານນີ້.',
    add: 'ເພີ່ມພະນັກງານ',
    close: 'ປິດ',
    name: 'ຊື່ພະນັກງານ',
    nameExample: 'ຕົວຢ່າງ: ນ້ອຍ',
    nameHint: 'ເຂົາເປີດລິ້ງແລ້ວສະແກນໄດ້ເລີຍ, ບໍ່ຕ້ອງມີບັນຊີ.',
    gate: 'ປະຕູ (ຖ້າມີ)',
    gateExample: 'ຕົວຢ່າງ: ປະຕູ 1',
    submit: 'ເພີ່ມ ແລະ ຮັບລິ້ງ',
    sameName: 'ຊື່ນີ້ມີໃນງານນີ້ແລ້ວ. ໃຊ້ຊື່ອື່ນ, ຕົວຢ່າງ “ນ້ອຍ 2”.',
    addFailed: 'ເພີ່ມພະນັກງານບໍ່ໄດ້. ກວດເບິ່ງອິນເຕີເນັດ ແລ້ວລອງໃໝ່.',
    linkTitle: (name: string) => `ລິ້ງຂອງ ${name}`,
    linkHint: 'ສົ່ງລິ້ງນີ້ໃຫ້ຄົນນີ້ເທົ່ານັ້ນ ຫຼື ໃຫ້ເຂົາສະແກນ QR ດ້ວຍໂທລະສັບ.',
    linkWarning:
      'ໃຜກໍຕາມທີ່ມີລິ້ງນີ້ ສາມາດສະແກນປີ້ຂອງງານນີ້ໄດ້. ຖ້າສົ່ງຜິດຄົນ, ໃຫ້ລຶບຊື່ນີ້ ແລ້ວເພີ່ມໃໝ່.',
    copy: 'ຄັດລອກລິ້ງ',
    copied: 'ຄັດລອກແລ້ວ',
    copyFailed: 'ຄັດລອກບໍ່ໄດ້. ກົດຄ້າງໃສ່ລິ້ງຂ້າງເທິງເພື່ອຄັດລອກ.',
    showLink: 'ເບິ່ງລິ້ງ',
    opened: 'ໃຊ້ງານໄດ້',
    notOpened: 'ຍັງບໍ່ໄດ້ເປີດລິ້ງ',
    remove: 'ລຶບ',
    confirmRemove: 'ຢືນຢັນລຶບ?',
    removed: (name: string) => `ລຶບ ${name} ແລ້ວ. ລິ້ງຂອງເຂົາໃຊ້ບໍ່ໄດ້ອີກ.`,
    removeFailed: 'ລຶບບໍ່ໄດ້. ລິ້ງຂອງເຂົາຍັງໃຊ້ໄດ້ຢູ່. ກະລຸນາລອງໃໝ່.',
    none: 'ຍັງບໍ່ມີພະນັກງານ. ກົດ “ເພີ່ມພະນັກງານ” ເພື່ອເພີ່ມຄົນທຳອິດ.',
    loadFailed: 'ໂຫຼດລາຍຊື່ພະນັກງານບໍ່ໄດ້.',
    retry: 'ລອງໃໝ່',
    unnamed: 'ພະນັກງານ',
    questions: 'ຂໍ້ມູນທີ່ພະນັກງານເຫັນໄດ້',
    questionLocked: 'ເປີດສະເໝີ',
    questionsOn: (n: number) => `ເປີດ ${n}`,
    questionsDesc: 'ເປີດສະເພາະສິ່ງທີ່ພະນັກງານຕ້ອງຮູ້ຢູ່ປະຕູ ເຊັ່ນ ຂະໜາດເສື້ອ. ປ່ຽນແລ້ວໃຊ້ໄດ້ທັນທີ.',
    questionFailed: 'ບັນທຶກບໍ່ໄດ້. ກວດເບິ່ງອິນເຕີເນັດ ແລ້ວລອງໃໝ່.',
  },
};

const fieldClass =
  'mt-1.5 h-12 w-full rounded-xl border bg-gray-50 px-4 text-base font-semibold text-adv-slate focus:border-adv-orange focus:outline-none';

/** The organizer's list of gate staff for one event. Give it `key={event.id}`. */
export function EventStaffCard({
  event,
  token,
  lang,
  addToast,
}: {
  event: { id: string | number };
  token: string | null;
  lang: string;
  addToast: (message: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}) {
  const t = text[lang === 'lo' ? 'lo' : 'en'];
  const eventId = String(event.id);
  const [staff, setStaff] = useState<EventStaffAssignment[] | null>(null);
  const [questions, setQuestions] = useState<StaffQuestion[] | null>(null);
  const [savingQuestion, setSavingQuestion] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [gate, setGate] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [shown, setShown] = useState<EventStaffAssignment | null>(null);
  const [copy, setCopy] = useState<'copied' | 'failed' | null>(null);
  const [confirmingId, setConfirmingId] = useState('');
  const [removingId, setRemovingId] = useState('');
  // Only the newest request may fill the list.
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!token) return;
    const request = ++latest.current;
    const res = await api.listEventStaff(eventId, { token });
    if (latest.current !== request) return;
    // Keep the last good list: an empty one would look like nobody was added.
    if (res.ok && res.data?.staff) {
      setStaff(res.data.staff);
      setQuestions(res.data.questions ?? null);
    }
    setLoadFailed(!res.ok);
  }, [eventId, token]);

  useEffect(() => {
    void load();
    // Coming back from the chat app: show who has opened their link by now.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      latest.current++;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const nameOf = (entry: EventStaffAssignment) =>
    entry.staffName ||
    [entry.user?.firstName, entry.user?.lastName].filter(Boolean).join(' ') ||
    entry.user?.authEmail ||
    t.unnamed;
  /** The link itself gives access, to this event only. */
  const linkOf = (entry: EventStaffAssignment) =>
    `${window.location.origin}${staffLinkPath(entry.id)}`;

  const show = (entry: EventStaffAssignment) => {
    setCopy(null);
    setShown(entry);
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setFormError('');
    setSaving(true);
    const res = await api.assignEventStaff(eventId, name.trim(), { token }, gate.trim() || undefined);
    setSaving(false);
    if (!res.ok || !res.data?.staff) {
      setFormError(res.status === 409 ? t.sameName : t.addFailed);
      return;
    }
    setName('');
    setGate('');
    setAdding(false);
    show(res.data.staff);
    void load();
  };

  const questionsOn = questions?.filter((question) => question.showToStaff).length ?? 0;
  const toggleQuestion = async ({ id, showToStaff }: StaffQuestion) => {
    if (savingQuestion) return;
    setSavingQuestion(id);
    const res = await api.setQuestionForStaff(eventId, id, !showToStaff, { token });
    setSavingQuestion('');
    if (!res.ok || !res.data?.questions) return addToast(t.questionFailed, 'error');
    // A list asked for before this change would show the old choice.
    latest.current++;
    setQuestions(res.data.questions);
  };

  const remove = async (entry: EventStaffAssignment) => {
    // Two taps: a slip would lock staff out at the gate.
    if (confirmingId !== entry.id) return setConfirmingId(entry.id);
    setConfirmingId('');
    setRemovingId(entry.id);
    const res = await api.revokeEventStaff(eventId, entry.id, { token });
    setRemovingId('');
    // 404: already removed, for example on another phone.
    if (!res.ok && res.status !== 404) return addToast(t.removeFailed, 'error');
    setStaff((list) => list?.filter((item) => item.id !== entry.id) ?? null);
    addToast(t.removed(nameOf(entry)), 'success');
    void load();
  };

  const copyLink = async (entry: EventStaffAssignment) => {
    try {
      await copyToClipboard(linkOf(entry));
      setCopy('copied');
    } catch {
      setCopy('failed');
    }
  };

  return (
    <section
      aria-labelledby="event-staff-title"
      className="rounded-2xl border border-gray-100 bg-white p-4 text-adv-slate shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-white sm:rounded-3xl sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h4 id="event-staff-title" className="flex items-center gap-2 text-base font-bold">
            <Link2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            {t.title}
          </h4>
          <p className="mt-0.5 max-w-xl text-xs text-gray-600 dark:text-zinc-400">{t.desc}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setFormError('');
            setAdding(true);
          }}
          className="flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t.add}
        </button>
      </div>

      {loadFailed && (
        <div
          role="alert"
          className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-red-50 px-4 py-2 text-sm font-semibold text-red-800 dark:bg-red-950/40 dark:text-red-300"
        >
          {t.loadFailed}
          <button
            type="button"
            onClick={() => void load()}
            className="h-10 shrink-0 cursor-pointer font-bold underline"
          >
            {t.retry}
          </button>
        </div>
      )}
      {!staff && !loadFailed && (
        <div className="grid place-items-center py-6">
          <Loader2 className="h-5 w-5 animate-spin text-gray-400" aria-hidden="true" />
        </div>
      )}
      {staff?.length === 0 && (
        <p className="py-6 text-center text-sm text-gray-600 dark:text-zinc-400">{t.none}</p>
      )}
      {!!staff?.length && (
        <ul className="mt-4 divide-y divide-gray-100 border-t border-gray-100 dark:divide-zinc-800 dark:border-zinc-800">
          {staff.map((entry) => {
            const confirming = confirmingId === entry.id;
            return (
              <li key={entry.id} className="flex items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="break-words text-sm font-bold">
                    {nameOf(entry)}
                    {entry.gateLabel && (
                      <span className="font-medium text-gray-600 dark:text-zinc-400">
                        {' '}
                        · {entry.gateLabel}
                      </span>
                    )}
                  </p>
                  {entry.userId || entry.openedAt ? (
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      {t.opened}
                    </p>
                  ) : (
                    <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                      {t.notOpened}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => show(entry)}
                    className="flex h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-gray-100 px-3 text-xs font-bold hover:bg-gray-200 dark:bg-zinc-800 dark:hover:bg-zinc-700"
                  >
                    <QrCode className="h-4 w-4" aria-hidden="true" />
                    {t.showLink}
                  </button>
                  <button
                    type="button"
                    disabled={removingId === entry.id}
                    onClick={() => void remove(entry)}
                    onBlur={() => setConfirmingId('')}
                    aria-label={`${confirming ? t.confirmRemove : t.remove} ${nameOf(entry)}`}
                    className={`grid h-11 min-w-11 cursor-pointer place-items-center rounded-xl px-2 text-xs font-bold ${
                      confirming
                        ? 'bg-red-700 text-white'
                        : 'text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40'
                    }`}
                  >
                    {removingId === entry.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : confirming ? (
                      t.confirmRemove
                    ) : (
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {questions && (
        <details className="group mt-4 border-t border-gray-100 pt-2 dark:border-zinc-800">
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 text-sm font-bold [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1">{t.questions}</span>
            {questionsOn > 0 && (
              <span className="shrink-0 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {t.questionsOn(questionsOn)}
              </span>
            )}
            <ChevronDown
              className="h-5 w-5 shrink-0 text-gray-500 transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <p className="mt-0.5 max-w-xl text-xs text-gray-600 dark:text-zinc-400">
            {t.questionsDesc}
          </p>
          <ul className="mt-2 divide-y divide-gray-100 dark:divide-zinc-800">
            {questions.map((question) => (
              <li key={question.id}>
                <button
                  type="button"
                  role="switch"
                  disabled={question.locked}
                  aria-checked={question.showToStaff}
                  aria-busy={savingQuestion === question.id}
                  onClick={() => void toggleQuestion(question)}
                  className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-4 py-2 text-left disabled:cursor-default"
                >
                  <span className="min-w-0 flex-1 break-words text-sm font-semibold">
                    {question.label}
                    {question.locked && (
                      <span className="block text-xs font-medium text-gray-600 dark:text-zinc-400">
                        {t.questionLocked}
                      </span>
                    )}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                      question.showToStaff ? 'bg-emerald-700' : 'bg-gray-400 dark:bg-zinc-600'
                    } ${savingQuestion === question.id || question.locked ? 'opacity-50' : ''}`}
                  >
                    <span
                      className={`h-6 w-6 rounded-full bg-white shadow transition-transform ${
                        question.showToStaff ? 'translate-x-5' : ''
                      }`}
                    />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {adding && (
        <Sheet title={t.add} closeLabel={t.close} atTop onClose={() => setAdding(false)}>
          <form onSubmit={(e) => void add(e)} className="space-y-4">
            <label className="block text-sm font-bold">
              {t.name}
              <input
                data-focus
                type="text"
                autoComplete="off"
                maxLength={100}
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setFormError('');
                }}
                placeholder={t.nameExample}
                aria-invalid={Boolean(formError)}
                aria-describedby="event-staff-hint"
                className={`${fieldClass} ${formError ? 'border-red-500' : 'border-gray-300'}`}
              />
            </label>
            {formError && (
              <p role="alert" className="text-sm font-semibold text-red-700">
                {formError}
              </p>
            )}
            <label className="block text-sm font-bold">
              {t.gate}
              <input
                type="text"
                autoComplete="off"
                maxLength={100}
                value={gate}
                onChange={(e) => setGate(e.target.value)}
                placeholder={t.gateExample}
                className={`${fieldClass} border-gray-300`}
              />
            </label>
            <p id="event-staff-hint" className="text-sm text-gray-600">
              {t.nameHint}
            </p>
            <button
              type="submit"
              disabled={!name.trim() || saving}
              className="flex h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-adv-slate text-base font-bold text-white disabled:cursor-default disabled:bg-gray-300 disabled:text-gray-600"
            >
              {saving && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
              {t.submit}
            </button>
          </form>
        </Sheet>
      )}

      {shown && (
        <Sheet
          key={shown.id}
          title={t.linkTitle(nameOf(shown))}
          closeLabel={t.close}
          onClose={() => setShown(null)}
        >
          <p className="text-sm text-gray-600">{t.linkHint}</p>
          <div className="my-4 flex justify-center">
            <QRCodeSVG value={linkOf(shown)} size={200} marginSize={2} />
          </div>
          <p className="select-all break-all rounded-xl bg-gray-100 px-4 py-3 text-sm">
            {linkOf(shown)}
          </p>
          <button
            type="button"
            data-focus
            onClick={() => void copyLink(shown)}
            className="mt-3 flex h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-adv-slate text-base font-bold text-white"
          >
            {copy === 'copied' ? (
              <Check className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Copy className="h-5 w-5" aria-hidden="true" />
            )}
            <span aria-live="polite">{copy === 'copied' ? t.copied : t.copy}</span>
          </button>
          {copy === 'failed' && (
            <p role="alert" className="mt-2 text-sm font-semibold text-red-700">
              {t.copyFailed}
            </p>
          )}
          <p className="mt-3 text-sm text-gray-600">{t.linkWarning}</p>
        </Sheet>
      )}
    </section>
  );
}
