import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle, ArrowLeft, Check, CircleX, Layers3, LoaderCircle,
  Bell, MessageCircle, Plus, Save, Settings, ShieldCheck, SlidersHorizontal, Wallet, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import SEO from '../components/SEO';
import { api } from '../lib/api';
import type { NotificationPreferences } from '../types';

const preferenceKeys = [
  'pushEnabled', 'emailEnabled', 'systemUpdatesEnabled',
  'eventStatusEnabled', 'refundsEnabled', 'payoutsEnabled',
] as const;

const copy = {
  en: {
    title: 'Notification Settings', subtitle: 'Manage how and which notifications you receive on Pasopkan.', back: 'Back to Account',
    channels: 'Where notifications appear', channelsDesc: 'Pasopkan notifications appear in the bell at the top of the site when you are signed in. Email and phone push notifications are not available yet.',
    always: 'You always receive payment confirmations, cancelled events and new orders for your events.',
    types: 'Notification types and content', typesDesc: 'Choose which activity you want to be notified about.',
    system: 'System updates and announcements', systemDesc: 'Service updates, announcements, and important information.',
    events: 'Event status', eventsDesc: 'Updates about event review, approval, and publishing.',
    refunds: 'Refunds and cancellations', refundsDesc: 'Updates about refund requests and cancelled orders.',
    payouts: 'Payouts', payoutsDesc: 'Updates about organizer payout processing.',
    save: 'Save changes', loading: 'Loading your notification settings…',
    loadError: 'Could not load notification settings from the server.', retry: 'Try again',
    saveError: 'Could not save your changes. Please try again.', saved: 'Notification settings saved.',
    whatsapp: 'WhatsApp sales alerts', whatsappDesc: 'Get a WhatsApp message from Pasopkan when attendees buy tickets for your events.',
    waOff: 'Off', waOffDesc: 'No WhatsApp messages.',
    waInstant: 'Every paid order', waInstantDesc: 'One message for each paid order, right after payment.',
    waDaily: 'Daily summary', waDailyDesc: 'Booking events: one message for every paid booking, right away. Standard events: one message every day at 16:00 with the orders, tickets and total of the last 24 hours. Nothing on days without sales.',
    waBooking: 'Booking events always alert you right away, with the booked date and time, so you can prepare.',
    waPhone: 'WhatsApp numbers', waPhoneHint: 'Up to 5 numbers, e.g. you and your team. Lao mobile (020 5555 1234) or international with + (e.g. +66 81 234 5678).',
    waAddPhone: 'Add number', waRemovePhone: 'Remove number',
    waLanguage: 'Message language', waConsent: 'By turning this on, you agree to receive these WhatsApp messages from Pasopkan, and you confirm that everyone whose number you add agrees too. Each number gets its own messages. You can turn them off or remove a number here at any time.',
    waPhoneRequired: 'Enter your WhatsApp number to turn on alerts.',
    waRecommended: 'Recommended',
  },
  lo: {
    title: 'ຕັ້ງຄ່າການແຈ້ງເຕືອນ', subtitle: 'ຈັດການວິທີ ແລະ ເນື້ອຫາການແຈ້ງເຕືອນຂອງທ່ານໃນ Pasopkan.', back: 'ກັບຄືນໄປໜ້າບັນຊີ',
    channels: 'ບ່ອນທີ່ຈະເຫັນການແຈ້ງເຕືອນ', channelsDesc: 'ການແຈ້ງເຕືອນຂອງ Pasopkan ຈະສະແດງຢູ່ປຸ່ມກະດິ່ງດ້ານເທິງຂອງເວັບໄຊ ເມື່ອທ່ານເຂົ້າລະບົບ. ຍັງບໍ່ມີການແຈ້ງເຕືອນທາງອີເມວ ຫຼື Push ໃນໂທລະສັບ.',
    always: 'ທ່ານຈະໄດ້ຮັບການແຈ້ງເຕືອນສະເໝີ ສຳລັບການຊຳລະເງິນ, ກິດຈະກຳທີ່ຖືກຍົກເລີກ ແລະ ຄຳສັ່ງຊື້ໃໝ່ຂອງກິດຈະກຳທ່ານ.',
    types: 'ປະເພດ ແລະ ເນື້ອຫາການແຈ້ງເຕືອນ', typesDesc: 'ເລືອກກິດຈະກຳທີ່ທ່ານຕ້ອງການຮັບການແຈ້ງເຕືອນ.',
    system: 'ອັບເດດລະບົບ ແລະ ການປະກາດ', systemDesc: 'ການແຈ້ງເຕືອນຂ່າວສານ ແລະ ການອັບເດດຈາກລະບົບ.',
    events: 'ການອະນຸມັດກິດຈະກຳ', eventsDesc: 'ການແຈ້ງເຕືອນເມື່ອກິດຈະກຳຜ່ານການກວດສອບ ແລະ ອະນຸມັດ.',
    refunds: 'ການຄືນເງິນ ແລະ ການຍົກເລີກ', refundsDesc: 'ອັບເດດຄຳຂໍຄືນເງິນ ແລະ ລາຍການສັ່ງຊື້ທີ່ຍົກເລີກ.',
    payouts: 'ການຈ່າຍເງິນ (Payout)', payoutsDesc: 'ອັບເດດການດຳເນີນການຈ່າຍເງິນໃຫ້ຜູ້ຈັດງານ.',
    save: 'ບັນທຶກການຕັ້ງຄ່າ', loading: 'ກຳລັງໂຫຼດຄ່າການແຈ້ງເຕືອນ…',
    loadError: 'ໂຫຼດຄ່າການແຈ້ງເຕືອນຈາກ Server ບໍ່ສຳເລັດ.', retry: 'ລອງອີກຄັ້ງ',
    saveError: 'ບັນທຶກບໍ່ສຳເລັດ. ກະລຸນາລອງອີກຄັ້ງ.', saved: 'ບັນທຶກຄ່າການແຈ້ງເຕືອນແລ້ວ.',
    whatsapp: 'ແຈ້ງເຕືອນຍອດຂາຍທາງ WhatsApp', whatsappDesc: 'ຮັບຂໍ້ຄວາມ WhatsApp ຈາກ Pasopkan ເມື່ອມີຜູ້ຊື້ປີ້ກິດຈະກຳຂອງທ່ານ.',
    waOff: 'ປິດ', waOffDesc: 'ບໍ່ສົ່ງຂໍ້ຄວາມ WhatsApp.',
    waInstant: 'ທຸກຄຳສັ່ງຊື້ທີ່ຊຳລະແລ້ວ', waInstantDesc: 'ໜຶ່ງຂໍ້ຄວາມຕໍ່ໜຶ່ງຄຳສັ່ງຊື້ທີ່ຊຳລະແລ້ວ ທັນທີຫຼັງຊຳລະເງິນ.',
    waDaily: 'ສະຫຼຸບປະຈຳວັນ', waDailyDesc: 'ກິດຈະກຳແບບຈອງ: ໜຶ່ງຂໍ້ຄວາມຕໍ່ທຸກການຈອງທີ່ຊຳລະແລ້ວ ທັນທີ. ກິດຈະກຳທົ່ວໄປ: ໜຶ່ງຂໍ້ຄວາມທຸກມື້ ເວລາ 16:00 ສະຫຼຸບຄຳສັ່ງຊື້, ຈຳນວນປີ້ ແລະ ຍອດລວມຂອງ 24 ຊົ່ວໂມງທີ່ຜ່ານມາ. ບໍ່ສົ່ງໃນມື້ທີ່ບໍ່ມີຍອດຂາຍ.',
    waBooking: 'ກິດຈະກຳແບບຈອງ ຈະແຈ້ງເຕືອນທັນທີທຸກຄັ້ງທີ່ມີຜູ້ຈອງ ພ້ອມວັນ ແລະ ເວລາທີ່ຈອງ ເພື່ອໃຫ້ທ່ານກຽມພ້ອມ.',
    waPhone: 'ເບີ WhatsApp', waPhoneHint: 'ໄດ້ສູງສຸດ 5 ເບີ ເຊັ່ນ ເບີຂອງທ່ານ ແລະ ທີມງານ. ເບີມືຖືລາວ (020 5555 1234) ຫຼື ເບີຕ່າງປະເທດທີ່ມີ + (ເຊັ່ນ +66 81 234 5678).',
    waAddPhone: 'ເພີ່ມເບີ', waRemovePhone: 'ລຶບເບີ',
    waLanguage: 'ພາສາຂອງຂໍ້ຄວາມ', waConsent: 'ເມື່ອເປີດໃຊ້ ທ່ານຍິນຍອມຮັບຂໍ້ຄວາມ WhatsApp ເຫຼົ່ານີ້ຈາກ Pasopkan ແລະ ຢືນຢັນວ່າເຈົ້າຂອງທຸກເບີທີ່ທ່ານເພີ່ມກໍ່ຍິນຍອມເຊັ່ນກັນ. ແຕ່ລະເບີຈະໄດ້ຮັບຂໍ້ຄວາມແຍກກັນ. ທ່ານສາມາດປິດ ຫຼື ລຶບເບີໄດ້ທຸກເວລາຢູ່ໜ້ານີ້.',
    waPhoneRequired: 'ກະລຸນາໃສ່ເບີ WhatsApp ເພື່ອເປີດການແຈ້ງເຕືອນ.',
    waRecommended: 'ແນະນຳ',
  },
};

const MAX_WHATSAPP_PHONES = 5;

/** The numbers to show, main number first; older servers only send whatsappPhone. */
const phonesOf = (preferences: NotificationPreferences) =>
  preferences.whatsappPhones ?? (preferences.whatsappPhone ? [preferences.whatsappPhone] : []);

/** Server data plus a phone list the form can edit (always at least one, possibly blank, row). */
const forForm = (preferences: NotificationPreferences): NotificationPreferences => {
  const phones = phonesOf(preferences);
  return { ...preferences, whatsappPhones: phones.length ? phones : [''] };
};

/** "+85620XXXXXXXX" for a Lao mobile stored with or without the plus or leading 0. */
const accountWhatsApp = (phone: string) => {
  const digits = phone.replace(/\D/g, '');
  if (/^85620\d{8}$/.test(digits)) return `+${digits}`;
  if (/^020\d{8}$/.test(digits)) return `+856${digits.slice(1)}`;
  if (/^20\d{8}$/.test(digits)) return `+856${digits}`;
  return '';
};

export default function NotificationSettings() {
  const navigate = useNavigate();
  const { token, user } = useAuth();
  const { lang } = useLanguage();
  const t = copy[lang === 'lo' ? 'lo' : 'en'];
  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error: boolean } | null>(null);
  // True while the WhatsApp choice is only the suggested default (never set up, not touched yet).
  const [whatsappSuggested, setWhatsappSuggested] = useState(false);

  // The suggested start for organizers who never set up WhatsApp: the daily summary (which still
  // alerts for every paid booking right away), sent to their account phone. Nothing is sent
  // until they press Save.
  const accountPhone = user?.phone ? accountWhatsApp(user.phone) : '';
  const suggested = useCallback(
    (prefs: NotificationPreferences): NotificationPreferences => ({
      ...prefs,
      whatsappMode: 'daily',
      whatsappPhones: accountPhone ? [accountPhone] : prefs.whatsappPhones,
    }),
    [accountPhone],
  );

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError(false);
    const result = await api.getNotificationPreferences({ token, signal });
    if (signal?.aborted) return;
    if (!result.ok || !result.data?.preferences) {
      setPreferences(null);
      setLoadError(true);
    } else {
      const loaded = result.data.preferences;
      // Organizers who never set up WhatsApp alerts start on the recommended choice: daily summary
      // for standard events, which still alerts right away for every booking, sent to their
      // account phone. Nothing is sent until they press Save.
      const neverSetUp = loaded.whatsappAvailable && (loaded.whatsappMode ?? 'off') === 'off'
        && phonesOf(loaded).length === 0 && !loaded.whatsappOptInAt;
      setWhatsappSuggested(Boolean(neverSetUp));
      setPreferences(forForm(neverSetUp ? suggested(loaded) : loaded));
    }
    setLoading(false);
  }, [token, suggested]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const toggle = (key: typeof preferenceKeys[number]) => {
    setPreferences((current) => current ? { ...current, [key]: !current[key] } : current);
  };

  const save = async () => {
    if (!preferences || saving) return;
    setSaving(true);
    setFeedback(null);
    const values = Object.fromEntries(preferenceKeys.map((key) => [key, preferences[key]])) as unknown as NotificationPreferences;
    if (preferences.whatsappAvailable) {
      const phones = (preferences.whatsappPhones ?? []).map((phone) => phone.trim()).filter(Boolean);
      // An untouched suggestion with no number simply stays off, so saving other settings works.
      const mode = whatsappSuggested && phones.length === 0 ? 'off' : preferences.whatsappMode ?? 'off';
      if (mode !== 'off' && phones.length === 0) {
        setFeedback({ message: t.waPhoneRequired, error: true });
        setSaving(false);
        return;
      }
      values.whatsappMode = mode;
      values.whatsappPhones = phones;
      values.whatsappPhone = phones[0] ?? null;
      values.whatsappLanguage = preferences.whatsappLanguage ?? 'lo';
    }
    const result = await api.saveNotificationPreferences(values, { token });
    if (result.ok && result.data?.preferences) {
      const saved = result.data.preferences;
      const stillSuggested = whatsappSuggested && (saved.whatsappMode ?? 'off') === 'off' && phonesOf(saved).length === 0;
      setWhatsappSuggested(stillSuggested);
      setPreferences(forForm(stillSuggested ? suggested(saved) : saved));
      setFeedback({ message: t.saved, error: false });
    } else {
      setFeedback({ message: result.error || t.saveError, error: true });
    }
    setSaving(false);
  };

  const whatsappModes = [
    { value: 'daily', title: t.waDaily, description: t.waDailyDesc, recommended: true },
    { value: 'instant', title: t.waInstant, description: t.waInstantDesc, recommended: false },
    { value: 'off', title: t.waOff, description: t.waOffDesc, recommended: false },
  ] as const;
  const whatsappMode = preferences?.whatsappMode ?? 'off';
  const formPhones = preferences?.whatsappPhones?.length ? preferences.whatsappPhones : [''];
  const setPhones = (phones: string[]) => setWhatsApp({ whatsappPhones: phones.length ? phones : [''] });
  const setWhatsApp = (patch: Partial<NotificationPreferences>) => {
    if (patch.whatsappMode) setWhatsappSuggested(false);
    setPreferences((current) => current ? { ...current, ...patch } : current);
  };

  const categoryRows = [
    { key: 'systemUpdatesEnabled', title: t.system, description: t.systemDesc, icon: Layers3, tone: 'text-purple-500 bg-purple-50' },
    { key: 'eventStatusEnabled', title: t.events, description: t.eventsDesc, icon: ShieldCheck, tone: 'text-emerald-500 bg-emerald-50' },
    { key: 'refundsEnabled', title: t.refunds, description: t.refundsDesc, icon: CircleX, tone: 'text-red-500 bg-red-50' },
    { key: 'payoutsEnabled', title: t.payouts, description: t.payoutsDesc, icon: Wallet, tone: 'text-teal-500 bg-teal-50' },
  ] as const;

  const renderRows = (items: typeof categoryRows) => items.map((row, index) => {
    const Icon = row.icon;
    const isEnabled = preferences?.[row.key] ?? false;
    return (
      <div key={row.key} className={`flex items-center gap-3 py-3 ${index ? 'border-t border-gray-100' : ''}`}>
        <div className={`w-9 h-9 shrink-0 rounded-xl flex items-center justify-center ${row.tone}`}><Icon className="w-[18px] h-[18px]" /></div>
        <div className="min-w-0 flex-1">
          <h3 className="text-xs font-bold text-slate-900">{row.title}</h3>
          <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">{row.description}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={isEnabled}
          aria-label={row.title}
          disabled={loading || loadError || saving || !preferences}
          onClick={() => toggle(row.key)}
          className={`relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${isEnabled ? 'bg-[#ff5a00]' : 'bg-slate-300'}`}
        >
          <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${isEnabled ? 'translate-x-4' : 'translate-x-0'}`} />
        </button>
      </div>
    );
  });

  return (
    <div className="min-h-screen bg-[#F8F9FB] py-4 md:py-6">
      <SEO title={`${t.title} | Pasopkan`} description={t.title} noindex />
      <div className="mx-auto max-w-2xl px-4 pb-12 pt-4 sm:px-6 sm:pt-6">
        <button onClick={() => navigate('/account')} className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-slate-900">
          <ArrowLeft className="h-4 w-4" />{t.back}
        </button>
        <div className="mb-6 flex items-center gap-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-gray-100 bg-white text-[#ff5a00] shadow-sm"><Settings className="h-[18px] w-[18px]" /></div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">{t.title}</h1>
            <p className="mt-0.5 text-xs text-slate-500">{t.subtitle}</p>
          </div>
        </div>

        {loadError ? (
          <div role="alert" className="rounded-3xl border border-red-100 bg-white p-6 text-center shadow-sm">
            <AlertCircle className="mx-auto mb-3 h-8 w-8 text-red-500" />
            <p className="mb-4 text-sm font-semibold text-slate-700">{t.loadError}</p>
            <button onClick={() => void load()} className="rounded-xl bg-[#ff5a00] px-5 py-2.5 text-sm font-bold text-white">{t.retry}</button>
          </div>
        ) : loading || !preferences ? (
          <div role="status" className="flex min-h-56 items-center justify-center gap-3 rounded-3xl border border-gray-100 bg-white text-sm font-semibold text-slate-500 shadow-sm">
            <LoaderCircle className="h-5 w-5 animate-spin text-[#ff5a00]" />{t.loading}
          </div>
        ) : (
          <>
        <section className="mb-5 rounded-3xl border border-gray-100 bg-white px-5 py-5 shadow-sm sm:px-6">
              <div className="mb-2 flex items-center gap-3 border-b border-gray-100 pb-4">
                <Bell className="h-5 w-5 text-[#ff5a00]" />
            <div><h2 className="text-sm font-bold text-slate-900">{t.channels}</h2><p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">{t.channelsDesc}</p></div>
              </div>
              <p className="pt-1 text-[11px] leading-relaxed text-slate-600">{t.always}</p>
            </section>
            <section className="rounded-3xl border border-gray-100 bg-white px-5 py-5 shadow-sm sm:px-6">
              <div className="mb-2 flex items-center gap-3 border-b border-gray-100 pb-4">
            <SlidersHorizontal className="h-5 w-5 text-[#ff5a00]" />
            <div><h2 className="text-sm font-bold text-slate-900">{t.types}</h2><p className="mt-0.5 text-[10px] text-slate-500">{t.typesDesc}</p></div>
              </div>
              {renderRows(categoryRows)}
            </section>
            {preferences.whatsappAvailable && (
              <section className="mt-5 rounded-3xl border border-gray-100 bg-white px-5 py-5 shadow-sm sm:px-6">
                <div className="mb-4 flex items-center gap-3 border-b border-gray-100 pb-4">
                  <MessageCircle className="h-5 w-5 text-emerald-600" />
                  <div><h2 className="text-sm font-bold text-slate-900">{t.whatsapp}</h2><p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">{t.whatsappDesc}</p></div>
                </div>
                <div role="radiogroup" aria-label={t.whatsapp} className="grid gap-2 sm:grid-cols-3">
                  {whatsappModes.map((option) => {
                    const selected = whatsappMode === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={saving}
                        onClick={() => setWhatsApp({ whatsappMode: option.value })}
                        className={`rounded-2xl border px-3 py-2.5 text-left transition-colors disabled:opacity-60 ${selected ? 'border-[#ff5a00] bg-orange-50' : 'border-gray-200 bg-white hover:bg-gray-50'}`}
                      >
                        <span className="flex items-center gap-2 text-xs font-bold text-slate-900">
                          <span className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${selected ? 'border-[#ff5a00]' : 'border-slate-300'}`}>
                            {selected && <span className="h-1.5 w-1.5 rounded-full bg-[#ff5a00]" />}
                          </span>
                          {option.title}
                          {option.recommended && (
                            <span className="ml-auto rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">{t.waRecommended}</span>
                          )}
                        </span>
                        <span className="mt-1 block text-[10px] leading-relaxed text-slate-500">{option.description}</span>
                      </button>
                    );
                  })}
                </div>
                {whatsappMode !== 'off' && (
                  <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-[10px] font-semibold leading-relaxed text-emerald-800">{t.waBooking}</p>
                )}
                {whatsappMode !== 'off' && (
                  <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
                    <div>
                      <span className="text-[11px] font-bold text-slate-700">{t.waPhone}</span>
                      <div className="mt-1 space-y-2">
                        {formPhones.map((phone, index) => (
                          <div key={index} className="flex items-center gap-2">
                            <input
                              type="tel"
                              inputMode="tel"
                              autoComplete={index === 0 ? 'tel' : 'off'}
                              aria-label={`${t.waPhone} ${index + 1}`}
                              value={phone}
                              onChange={(event) => setPhones(formPhones.map((value, i) => (i === index ? event.target.value : value)))}
                              placeholder="020 5555 1234"
                              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#ff5a00] focus:ring-2 focus:ring-orange-100"
                            />
                            {formPhones.length > 1 && (
                              <button
                                type="button"
                                aria-label={`${t.waRemovePhone} ${index + 1}`}
                                title={t.waRemovePhone}
                                onClick={() => setPhones(formPhones.filter((_, i) => i !== index))}
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-gray-200 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                      {formPhones.length < MAX_WHATSAPP_PHONES && (
                        <button
                          type="button"
                          onClick={() => setPhones([...formPhones, ''])}
                          className="mt-2 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-[#ff5a00] hover:bg-orange-50"
                        >
                          <Plus className="h-3.5 w-3.5" />{t.waAddPhone}
                        </button>
                      )}
                      <span className="mt-1 block text-[10px] leading-relaxed text-slate-500">{t.waPhoneHint}</span>
                    </div>
                    <div>
                      <span className="text-[11px] font-bold text-slate-700">{t.waLanguage}</span>
                      <div className="mt-1 flex rounded-xl border border-gray-200 p-0.5">
                        {(['lo', 'en'] as const).map((code) => (
                          <button
                            key={code}
                            type="button"
                            aria-pressed={(preferences.whatsappLanguage ?? 'lo') === code}
                            onClick={() => setWhatsApp({ whatsappLanguage: code })}
                            className={`rounded-lg px-3 py-1.5 text-xs font-bold ${(preferences.whatsappLanguage ?? 'lo') === code ? 'bg-[#ff5a00] text-white' : 'text-slate-600 hover:bg-gray-50'}`}
                          >
                            {code === 'lo' ? 'ລາວ' : 'English'}
                          </button>
                        ))}
                      </div>
                    </div>
                    <p className="text-[10px] leading-relaxed text-slate-500 sm:col-span-2">{t.waConsent}</p>
                  </div>
                )}
              </section>
            )}
            <div className="mt-5 flex flex-col items-end gap-3">
              {feedback && <p role={feedback.error ? 'alert' : 'status'} className={`flex items-center gap-2 text-sm ${feedback.error ? 'text-red-600' : 'text-emerald-700'}`}>
                {feedback.error ? <AlertCircle className="h-4 w-4" /> : <Check className="h-4 w-4" />}{feedback.message}
              </p>}
              <button onClick={() => void save()} disabled={saving} className="flex items-center gap-2 rounded-2xl bg-[#ff5a00] px-4 py-2 text-xs font-bold text-white shadow-md shadow-orange-200 transition hover:bg-orange-600 disabled:opacity-60">
                {saving ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}{t.save}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
