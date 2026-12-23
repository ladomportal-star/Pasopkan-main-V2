import { motion } from 'motion/react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, BarChart3, Bell, CalendarClock, CreditCard, HeartHandshake, LifeBuoy,
  Mail, MapPin, QrCode, RotateCcw, ScanLine, Search, ShieldCheck, Ticket, Wallet,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import SEO from '../components/SEO';

const translations = {
  en: {
    back: 'Back',
    badge: 'About Pasopkan',
    seoDescription: 'Pasopkan is a Lao platform for buying event tickets and selling them: workshops, tours, festivals and bookings, paid with Lao bank apps or card.',
    heroTitle: 'Event tickets in Laos, made simple',
    heroText: 'Pasopkan brings workshops, tours, festivals and bookings in Laos together in one place. Attendees find an event, pay with the bank app they already use and get a QR ticket on their phone. Organizers create an event in minutes and see every sale as it happens.',
    ctaExplore: 'Explore events',
    ctaCreate: 'Create an event',
    madeIn: 'Vang Vieng, Laos',
    heroImageAlt: 'Hot air balloon over the mountains of Vang Vieng, Laos',

    missionTitle: 'Why we built Pasopkan',
    missionText: 'Too many good events in Laos are still sold through chat messages, bank transfer slips and paper lists at the door. We want buying a ticket to take a minute, and hosting an event to feel professional, whether it is a small class or a big festival.',

    buyersTag: 'For attendees',
    buyersTitle: 'Buy with confidence',
    buyers: [
      { title: 'Find something to do', desc: 'Browse workshops, tours, festivals and bookable experiences across Laos, in Lao or English.' },
      { title: 'Pay the way you already pay', desc: 'BCEL One, JDB Yes, LAPNet and other Lao bank apps, or Visa and Mastercard. Payments are processed by PhaJay.' },
      { title: 'Your ticket is on your phone', desc: 'Every ticket has a QR code in your account. Show it at the door, no printing needed.' },
      { title: 'Refunded if an event is canceled', desc: 'If an organizer cancels, your payment is refunded in full.' },
    ],

    organizersTag: 'For organizers',
    organizersTitle: 'Run your event from your phone',
    organizers: [
      { title: 'Fixed dates or bookings', desc: 'Sell tickets for a set date, or let people book a day and time slot that suits them.' },
      { title: 'See sales as they happen', desc: 'Orders, tickets sold and revenue in your dashboard, with WhatsApp alerts if you want them.' },
      { title: 'Fast check-in at the door', desc: 'Scan tickets with your phone camera, or give your staff their own scanner link.' },
      { title: 'Get paid', desc: 'Pasopkan transfers your ticket sales, minus the fee, to your bank account after the event.' },
    ],

    stepsTitle: 'How it works',
    steps: [
      { title: 'Choose an event', desc: 'Pick the date, time and number of tickets.' },
      { title: 'Pay securely', desc: 'Scan the QR code with your bank app, or pay by card.' },
      { title: 'Show your QR ticket', desc: 'Open My Tickets and show it at the entrance.' },
    ],

    trustTitle: 'What you can count on',
    trust: [
      { title: 'Secure payments', desc: 'Bank app and card payments are processed by PhaJay, a Lao payment gateway, and every ticket is linked to a confirmed payment.' },
      { title: 'Fair refunds', desc: 'Canceled events are refunded in full, and refunds are checked by our team before they are sent.' },
      { title: 'Real people to help', desc: 'Questions about a ticket or an event? Our team answers in Lao and English.' },
    ],

    helpTitle: 'Questions? We are here to help.',
    helpText: 'Read the answers to common questions, or contact our team directly.',
    helpCenter: 'Help center',
    contact: 'Contact us',
  },
  lo: {
    back: 'ກັບຄືນ',
    badge: 'ກ່ຽວກັບ Pasopkan',
    seoDescription: 'Pasopkan ແມ່ນແພລດຟອມຂອງຄົນລາວ ສຳລັບຊື້ ແລະ ຂາຍປີ້ກິດຈະກຳ: ເວີກຊັອບ, ທ່ອງທ່ຽວ, ເທດສະການ ແລະ ການຈອງ, ຊຳລະຜ່ານແອັບທະນາຄານລາວ ຫຼື ບັດ.',
    heroTitle: 'ຊື້ປີ້ກິດຈະກຳໃນລາວ ງ່າຍ ແລະ ໄວ',
    heroText: 'Pasopkan ລວມເວີກຊັອບ, ທ່ອງທ່ຽວ, ເທດສະການ ແລະ ການຈອງຕ່າງໆໃນລາວໄວ້ໃນບ່ອນດຽວ. ຜູ້ເຂົ້າຮ່ວມຊອກຫາກິດຈະກຳ, ຊຳລະເງິນຜ່ານແອັບທະນາຄານທີ່ໃຊ້ຢູ່ແລ້ວ ແລະ ໄດ້ຮັບປີ້ QR ໃນມືຖືທັນທີ. ຜູ້ຈັດງານສ້າງກິດຈະກຳໄດ້ພາຍໃນບໍ່ເທົ່າໃດນາທີ ແລະ ເຫັນທຸກຍອດຂາຍທັນທີ.',
    ctaExplore: 'ຄົ້ນຫາກິດຈະກຳ',
    ctaCreate: 'ສ້າງກິດຈະກຳ',
    madeIn: 'ວັງວຽງ, ລາວ',
    heroImageAlt: 'ບານລົມລອຍຢູ່ເໜືອພູຜາ ວັງວຽງ, ລາວ',

    missionTitle: 'ເປັນຫຍັງພວກເຮົາສ້າງ Pasopkan',
    missionText: 'ກິດຈະກຳດີໆຫຼາຍງານໃນລາວ ຍັງຂາຍປີ້ຜ່ານແຊັດ, ສະລິບໂອນເງິນ ແລະ ລາຍຊື່ໃສ່ເຈ້ຍຢູ່ໜ້າປະຕູ. ພວກເຮົາຢາກໃຫ້ການຊື້ປີ້ໃຊ້ເວລາພຽງໜຶ່ງນາທີ ແລະ ການຈັດງານເປັນມືອາຊີບ ບໍ່ວ່າຈະເປັນຫ້ອງຮຽນນ້ອຍໆ ຫຼື ເທດສະການໃຫຍ່.',

    buyersTag: 'ສຳລັບຜູ້ເຂົ້າຮ່ວມ',
    buyersTitle: 'ຊື້ປີ້ຢ່າງໝັ້ນໃຈ',
    buyers: [
      { title: 'ຊອກຫາສິ່ງທີ່ຢາກເຮັດ', desc: 'ເບິ່ງເວີກຊັອບ, ທ່ອງທ່ຽວ, ເທດສະການ ແລະ ປະສົບການທີ່ຈອງໄດ້ທົ່ວລາວ ເປັນພາສາລາວ ຫຼື ອັງກິດ.' },
      { title: 'ຊຳລະແບບທີ່ທ່ານຄຸ້ນເຄີຍ', desc: 'BCEL One, JDB Yes, LAPNet ແລະ ແອັບທະນາຄານລາວອື່ນໆ ຫຼື ບັດ Visa ແລະ Mastercard. ການຊຳລະເງິນດຳເນີນການໂດຍ PhaJay.' },
      { title: 'ປີ້ຢູ່ໃນມືຖືຂອງທ່ານ', desc: 'ທຸກປີ້ມີ QR code ຢູ່ໃນບັນຊີຂອງທ່ານ. ສະແດງຢູ່ໜ້າປະຕູໄດ້ເລີຍ ບໍ່ຕ້ອງພິມ.' },
      { title: 'ຄືນເງິນເມື່ອງານຖືກຍົກເລີກ', desc: 'ຖ້າຜູ້ຈັດງານຍົກເລີກງານ, ທ່ານຈະໄດ້ຮັບເງິນຄືນເຕັມຈຳນວນ.' },
    ],

    organizersTag: 'ສຳລັບຜູ້ຈັດງານ',
    organizersTitle: 'ຈັດການງານຂອງທ່ານຈາກມືຖື',
    organizers: [
      { title: 'ວັນທີແນ່ນອນ ຫຼື ແບບຈອງ', desc: 'ຂາຍປີ້ສຳລັບວັນທີທີ່ກຳນົດ ຫຼື ໃຫ້ລູກຄ້າຈອງວັນ ແລະ ເວລາທີ່ສະດວກ.' },
      { title: 'ເຫັນຍອດຂາຍທັນທີ', desc: 'ຄຳສັ່ງຊື້, ຈຳນວນປີ້ ແລະ ລາຍຮັບໃນໜ້າຈັດການ ພ້ອມແຈ້ງເຕືອນທາງ WhatsApp ຖ້າຕ້ອງການ.' },
      { title: 'ກວດປີ້ໜ້າປະຕູໄດ້ໄວ', desc: 'ສະແກນປີ້ດ້ວຍກ້ອງມືຖື ຫຼື ສົ່ງລິ້ງສະແກນໃຫ້ທີມງານຂອງທ່ານ.' },
      { title: 'ຮັບເງິນ', desc: 'Pasopkan ໂອນຍອດຂາຍປີ້ (ຫັກຄ່າທຳນຽມແລ້ວ) ເຂົ້າບັນຊີທະນາຄານຂອງທ່ານຫຼັງຈົບງານ.' },
    ],

    stepsTitle: 'ວິທີການໃຊ້ງານ',
    steps: [
      { title: 'ເລືອກກິດຈະກຳ', desc: 'ເລືອກວັນທີ, ເວລາ ແລະ ຈຳນວນປີ້.' },
      { title: 'ຊຳລະເງິນຢ່າງປອດໄພ', desc: 'ສະແກນ QR ດ້ວຍແອັບທະນາຄານ ຫຼື ຈ່າຍດ້ວຍບັດ.' },
      { title: 'ສະແດງປີ້ QR', desc: 'ເປີດໜ້າປີ້ຂອງຂ້ອຍ ແລະ ສະແດງຢູ່ທາງເຂົ້າ.' },
    ],

    trustTitle: 'ສິ່ງທີ່ທ່ານໝັ້ນໃຈໄດ້',
    trust: [
      { title: 'ຊຳລະເງິນປອດໄພ', desc: 'ການຊຳລະຜ່ານແອັບທະນາຄານ ແລະ ບັດ ດຳເນີນການໂດຍ PhaJay ເຊິ່ງເປັນລະບົບຊຳລະເງິນຂອງລາວ ແລະ ທຸກປີ້ເຊື່ອມກັບການຊຳລະເງິນທີ່ຢືນຢັນແລ້ວ.' },
      { title: 'ຄືນເງິນຢ່າງຍຸຕິທຳ', desc: 'ງານທີ່ຖືກຍົກເລີກຈະໄດ້ຄືນເງິນເຕັມຈຳນວນ ແລະ ທີມງານຂອງພວກເຮົາກວດສອບທຸກການຄືນເງິນກ່ອນສົ່ງ.' },
      { title: 'ມີທີມງານຊ່ວຍເຫຼືອແທ້', desc: 'ມີຄຳຖາມກ່ຽວກັບປີ້ ຫຼື ກິດຈະກຳ? ທີມງານຂອງພວກເຮົາຕອບເປັນພາສາລາວ ແລະ ອັງກິດ.' },
    ],

    helpTitle: 'ມີຄຳຖາມ? ພວກເຮົາພ້ອມຊ່ວຍເຫຼືອ.',
    helpText: 'ອ່ານຄຳຕອບຂອງຄຳຖາມທີ່ພົບເລື້ອຍ ຫຼື ຕິດຕໍ່ທີມງານຂອງພວກເຮົາໂດຍກົງ.',
    helpCenter: 'ສູນຊ່ວຍເຫຼືອ',
    contact: 'ຕິດຕໍ່ພວກເຮົາ',
  },
};

const buyerIcons = [Search, CreditCard, QrCode, RotateCcw];
const organizerIcons = [CalendarClock, BarChart3, ScanLine, Wallet];
const trustIcons = [ShieldCheck, HeartHandshake, LifeBuoy];

const reveal = {
  initial: { opacity: 0, y: 16 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-60px' },
  transition: { duration: 0.4 },
} as const;

export default function About() {
  const navigate = useNavigate();
  const { lang } = useLanguage();
  const t = translations[lang === 'lo' ? 'lo' : 'en'];

  const audiences = [
    { tag: t.buyersTag, title: t.buyersTitle, items: t.buyers, icons: buyerIcons, accent: 'bg-orange-50 text-adv-orange', tagTone: 'text-adv-orange', icon: Ticket },
    { tag: t.organizersTag, title: t.organizersTitle, items: t.organizers, icons: organizerIcons, accent: 'bg-emerald-50 text-emerald-600', tagTone: 'text-emerald-600', icon: Bell },
  ];

  return (
    <div className="min-h-screen bg-[#F9FAFB] pb-16 pt-4 sm:pt-6">
      <SEO
        title={t.badge}
        description={t.seoDescription}
        keywords={['About Pasopkan', 'Event Ticketing Platform Laos', 'Event Management Laos', 'Pasopkan Story']}
      />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="group mb-6 flex cursor-pointer items-center gap-2 text-gray-500 transition-colors hover:text-adv-slate"
        >
          <ArrowLeft className="h-5 w-5 transition-transform group-hover:-translate-x-1" />
          <span className="text-sm font-bold">{t.back}</span>
        </button>

        {/* Hero */}
        <section className="relative mb-8 overflow-hidden rounded-[2rem] border border-gray-100 bg-white p-6 shadow-sm sm:rounded-[3rem] sm:p-12 md:p-16">
          <div className="pointer-events-none absolute right-0 top-0 h-96 w-96 rounded-full bg-adv-orange/5 blur-[100px]" />
          <div className="relative z-10 grid grid-cols-1 items-center gap-10 lg:grid-cols-2 lg:gap-12">
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} className="space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full bg-orange-50 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-adv-orange">
                <Ticket className="h-4 w-4" />
                <span>{t.badge}</span>
              </div>
              <h1 className="text-3xl font-black leading-[1.15] tracking-tight text-adv-slate sm:text-4xl md:text-5xl">
                {t.heroTitle}
              </h1>
              <p className="max-w-xl text-base font-medium leading-relaxed text-gray-500 sm:text-lg">{t.heroText}</p>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Link
                  to="/"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-adv-orange px-5 py-3 text-sm font-bold text-white shadow-md shadow-orange-200 transition hover:bg-orange-600"
                >
                  {t.ctaExplore}
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/create"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-white px-5 py-3 text-sm font-bold text-adv-slate transition hover:bg-gray-50"
                >
                  {t.ctaCreate}
                </Link>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.15 }}
              className="relative"
            >
              <div className="aspect-[4/3] overflow-hidden rounded-[2rem] border border-gray-100 bg-white p-2 shadow-xl">
                <img
                  src="https://images.unsplash.com/photo-1540611025311-01df3cef54b5?q=80&w=1200&auto=format&fit=crop"
                  alt={t.heroImageAlt}
                  referrerPolicy="no-referrer"
                  className="h-full w-full rounded-[1.5rem] object-cover"
                />
              </div>
              <div className="absolute -bottom-4 left-4 flex items-center gap-2 rounded-2xl border border-gray-100 bg-white px-4 py-3 shadow-lg sm:left-8">
                <MapPin className="h-4 w-4 text-adv-orange" />
                <span className="text-sm font-bold text-adv-slate">{t.madeIn}</span>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Mission */}
        <motion.section {...reveal} className="mx-auto mb-14 max-w-3xl py-6 text-center sm:mb-16">
          <h2 className="mb-4 text-2xl font-black tracking-tight text-adv-slate sm:text-3xl">{t.missionTitle}</h2>
          <p className="text-base font-medium leading-relaxed text-gray-500 sm:text-lg">{t.missionText}</p>
        </motion.section>

        {/* For attendees / for organizers */}
        <div className="mb-14 grid grid-cols-1 gap-4 sm:mb-16 sm:gap-6 lg:grid-cols-2">
          {audiences.map((audience) => (
            <motion.section
              key={audience.tag}
              {...reveal}
              className="rounded-[2rem] border border-gray-100 bg-white p-6 shadow-sm sm:p-8"
            >
              <p className={`text-xs font-bold uppercase tracking-wider ${audience.tagTone}`}>{audience.tag}</p>
              <h2 className="mb-6 mt-1 text-xl font-black tracking-tight text-adv-slate sm:text-2xl">{audience.title}</h2>
              <ul className="space-y-5">
                {audience.items.map((item, index) => {
                  const Icon = audience.icons[index];
                  return (
                    <li key={item.title} className="flex gap-4">
                      <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${audience.accent}`}>
                        <Icon className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="font-bold text-adv-slate">{item.title}</h3>
                        <p className="mt-1 text-sm font-medium leading-relaxed text-gray-500">{item.desc}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </motion.section>
          ))}
        </div>

        {/* How it works */}
        <motion.section {...reveal} className="mb-14 sm:mb-16">
          <h2 className="mb-8 text-center text-2xl font-black tracking-tight text-adv-slate sm:text-3xl">{t.stepsTitle}</h2>
          <ol className="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-3">
            {t.steps.map((step, index) => (
              <li key={step.title} className="relative rounded-[2rem] border border-gray-100 bg-white p-6 shadow-sm">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-adv-orange text-base font-black text-white">
                  {index + 1}
                </span>
                <h3 className="mt-4 text-lg font-bold text-adv-slate">{step.title}</h3>
                <p className="mt-1 text-sm font-medium leading-relaxed text-gray-500">{step.desc}</p>
              </li>
            ))}
          </ol>
        </motion.section>

        {/* Trust */}
        <motion.section {...reveal} className="mb-14 rounded-[2rem] bg-adv-slate p-6 text-white sm:mb-16 sm:rounded-[3rem] sm:p-12">
          <h2 className="mb-8 text-2xl font-black tracking-tight text-white sm:text-3xl">{t.trustTitle}</h2>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3 md:gap-8">
            {t.trust.map((item, index) => {
              const Icon = trustIcons[index];
              return (
                <div key={item.title}>
                  <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10">
                    <Icon className="h-5 w-5 text-orange-300" />
                  </div>
                  <h3 className="text-lg font-bold text-white">{item.title}</h3>
                  <p className="mt-1 text-sm font-medium leading-relaxed text-white/70">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </motion.section>

        {/* Help */}
        <motion.section
          {...reveal}
          className="flex flex-col items-start justify-between gap-6 rounded-[2rem] border border-gray-100 bg-white p-6 shadow-sm sm:p-10 md:flex-row md:items-center"
        >
          <div>
            <h2 className="text-xl font-black tracking-tight text-adv-slate sm:text-2xl">{t.helpTitle}</h2>
            <p className="mt-2 font-medium text-gray-500">{t.helpText}</p>
          </div>
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Link
              to="/help"
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-white px-5 py-3 text-sm font-bold text-adv-slate transition hover:bg-gray-50"
            >
              <LifeBuoy className="h-4 w-4" />
              {t.helpCenter}
            </Link>
            <Link
              to="/contact"
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-adv-orange px-5 py-3 text-sm font-bold text-white shadow-md shadow-orange-200 transition hover:bg-orange-600"
            >
              <Mail className="h-4 w-4" />
              {t.contact}
            </Link>
          </div>
        </motion.section>
      </div>
    </div>
  );
}
