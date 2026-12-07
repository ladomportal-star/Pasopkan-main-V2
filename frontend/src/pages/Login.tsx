import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Bell,
  CalendarPlus,
  Clock,
  FileText,
  Globe2,
  KeyRound,
  Loader2,
  Phone,
  QrCode,
  RotateCcw,
  ShieldCheck,
  Ticket,
  Wallet,
  X,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { useTheme } from "../context/ThemeContext";
import { api } from "../lib/api";
import { displayLaoPhone, isValidLaoMobilePhone, normalizeLaoPhone } from "../lib/phone";
import OtpInput from "../components/OtpInput";
import SEO from "../components/SEO";
import { LOGIN_RETURN_KEY, safeLoginReturn } from "../lib/authAccess";
import { showErrorAlert } from "../lib/alerts";
import {
  getTermsSettings,
  getPrivacySettings,
  TermsSettings,
  PrivacySettings,
  DEFAULT_TERMS_SETTINGS,
  DEFAULT_PRIVACY_SETTINGS,
} from "../lib/siteSettings";

const GoogleMark = ({ className = "h-5 w-5 shrink-0" }: { className?: string }) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className={className}>
    <path
      fill="#4285F4"
      d="M21.8 12.2c0-.7-.1-1.4-.2-2.1H12v4h5.5a4.7 4.7 0 0 1-2 3.1v2.6h3.3c1.9-1.8 3-4.4 3-7.6Z"
    />
    <path
      fill="#34A853"
      d="M12 22c2.7 0 5-.9 6.8-2.4l-3.3-2.6c-.9.6-2.1 1-3.5 1a6 6 0 0 1-5.6-4.1H3v2.7A10.3 10.3 0 0 0 12 22Z"
    />
    <path
      fill="#FBBC05"
      d="M6.4 13.9a6 6 0 0 1 0-3.8V7.4H3A10 10 0 0 0 3 16.6l3.4-2.7Z"
    />
    <path
      fill="#EA4335"
      d="M12 6c1.5 0 2.9.5 3.9 1.5l3-3A10 10 0 0 0 3 7.4l3.4 2.7A6 6 0 0 1 12 6Z"
    />
  </svg>
);

export default function Login({
  registering = false,
}: {
  registering?: boolean;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { loginWithGoogle, loginWithPhoneSession, isAuthenticated, loading } = useAuth();
  let savedReturn: string | null = null;
  try { savedReturn = sessionStorage.getItem(LOGIN_RETURN_KEY); } catch {}
  const destination = safeLoginReturn(location.state?.returnTo ?? savedReturn);
  const redirected = useRef(false);
  useEffect(() => {
    if (!loading && isAuthenticated && !redirected.current) {
      redirected.current = true;
      try { sessionStorage.removeItem(LOGIN_RETURN_KEY); } catch {}
      navigate(/^\/checkout(?:[?#]|$)/.test(destination) && !location.state?.returnState ? '/' : destination,
        { replace: true, state: location.state?.returnState });
    }
  }, [loading, isAuthenticated, destination, navigate, location.state]);
  const { lang, toggleLanguage } = useLanguage();
  const { theme } = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // "choose" shows the two sign-in options side by side; "phone" shows the OTP form.
  const [method, setMethod] = useState<"choose" | "phone">("choose");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [phoneStep, setPhoneStep] = useState<"phone" | "otp">("phone");
  const [cooldown, setCooldown] = useState(0);
  const lo = lang === "lo";
  const dark = theme === "dark";

  const [isTermsOpen, setIsTermsOpen] = useState(false);
  const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);
  const [termsSettings, setTermsSettings] = useState<TermsSettings>(DEFAULT_TERMS_SETTINGS);
  const [privacySettings, setPrivacySettings] = useState<PrivacySettings>(DEFAULT_PRIVACY_SETTINGS);

  useEffect(() => {
    let active = true;
    const loadSettings = async () => {
      try {
        const [terms, privacy] = await Promise.all([
          getTermsSettings(),
          getPrivacySettings(),
        ]);
        if (active) {
          if (terms?.sections) setTermsSettings(terms);
          if (privacy?.sections) setPrivacySettings(privacy);
        }
      } catch (err) {
        console.warn("Failed to load terms/privacy settings on login:", err);
      }
    };
    loadSettings();
    return () => {
      active = false;
    };
  }, []);

  const isTimeout =
    location.state?.reason === "timeout" ||
    new URLSearchParams(location.search).get("reason") === "timeout";
  const isExpired =
    location.state?.reason === "expired" ||
    new URLSearchParams(location.search).get("reason") === "expired";

  const copy = {
    title: registering
      ? lo
        ? "ເລີ່ມຕົ້ນກັບ Pasopkan"
        : "Start with Pasopkan"
      : lo
        ? "ຍິນດີຕ້ອນຮັບກັບຄືນ"
        : "Welcome back",
    subtitle: registering
      ? lo
        ? "ສ້າງບັນຊີຢ່າງປອດໄພດ້ວຍ Google ຫຼື ເບີໂທ"
        : "Create your secure account with Google or phone"
      : lo
        ? "ເຂົ້າລະບົບເພື່ອຈອງ ແລະ ຈັດການປີ້ຂອງທ່ານ"
        : "Sign in to book and manage your tickets",
    button: registering
      ? lo
        ? "ສ້າງບັນຊີດ້ວຍ Google"
        : "Create account with Google"
      : lo
        ? "ສືບຕໍ່ດ້ວຍ Google"
        : "Continue with Google",
  };

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  function selectMethod(next: "choose" | "phone") {
    setMethod(next);
    setError("");
  }

  async function signIn() {
    setBusy(true);
    setError("");
    try {
      try {
        const oauthReturn =
          /^\/checkout(?:[?#]|$)/.test(destination) && location.state?.returnState?.event?.id
            ? `/event/${location.state.returnState.event.id}`
            : destination;
        sessionStorage.setItem(LOGIN_RETURN_KEY, oauthReturn);
      } catch {}
      await loginWithGoogle();
    } catch {
      const message = lo
        ? "ບໍ່ສາມາດເຂົ້າລະບົບຜ່ານ Google ໄດ້. ກະລຸນາລອງໃໝ່ອີກຄັ້ງ."
        : "We couldn't sign you in with Google. Please try again.";
      setError(message);
      void showErrorAlert(message, lang, lo ? "ເຂົ້າລະບົບບໍ່ສຳເລັດ" : "Sign-in failed");
      setBusy(false);
    }
  }

  async function sendOtp() {
    const normalized = normalizeLaoPhone(phone);
    if (!isValidLaoMobilePhone(normalized)) {
      const message = lo
        ? "ກະລຸນາໃສ່ເບີ Unitel, Lao Telecom, TPlus ຫຼື ETL ໃນຮູບແບບ 020 5555 5555"
        : "Enter a Lao mobile number such as 020 5555 5555.";
      setError(message);
      void showErrorAlert(message, lang, lo ? "ເບີໂທບໍ່ຖືກຕ້ອງ" : "Check your phone number");
      return;
    }

    setBusy(true);
    setError("");
    const result = await api.sendPhoneOtp(normalized);
    setBusy(false);
    if (!result.ok) {
      const message =
        result.status === 429
          ? lo
            ? "ທ່ານຂໍ OTP ຫຼາຍເກີນໄປ. ກະລຸນາລໍຖ້າແລ້ວລອງໃໝ່."
            : "Too many OTP requests. Please wait and try again."
          : lo
            ? "ບໍ່ສາມາດສົ່ງ OTP ໄດ້. ກະລຸນາກວດການຕັ້ງຄ່າ SMS ແລ້ວລອງໃໝ່."
            : "We couldn't send your verification code. Please wait a moment and try again.";
      setError(message);
      void showErrorAlert(message, lang, lo ? "ສົ່ງລະຫັດບໍ່ສຳເລັດ" : "Couldn't send code");
      return;
    }

    setPhone(normalized);
    setOtp("");
    setPhoneStep("otp");
    setCooldown(result.data?.cooldownSeconds ?? 60);
  }

  async function verifyOtp() {
    if (!/^\d{6}$/.test(otp)) {
      const message = lo ? "ກະລຸນາໃສ່ OTP ໃຫ້ຄົບ 6 ຕົວ" : "Enter all 6 OTP digits.";
      setError(message);
      void showErrorAlert(message, lang, lo ? "ລະຫັດ OTP ບໍ່ຄົບ" : "Incomplete verification code");
      return;
    }

    setBusy(true);
    setError("");
    const result = await api.verifyPhoneOtp(phone, otp);
    if (!result.ok || !result.data?.session) {
      setBusy(false);
      const message =
        result.status === 429
          ? lo
            ? "ທ່ານລອງ OTP ຫຼາຍເກີນໄປ. ກະລຸນາລໍຖ້າ."
            : "Too many attempts. Please wait before trying again."
          : lo
            ? "OTP ບໍ່ຖືກຕ້ອງ ຫຼືໝົດອາຍຸແລ້ວ."
            : "The verification code is incorrect or has expired.";
      setError(message);
      void showErrorAlert(message, lang, lo ? "ຢືນຢັນບໍ່ສຳເລັດ" : "Verification failed");
      return;
    }

    try {
      await loginWithPhoneSession(result.data.session);
    } catch {
      setBusy(false);
      const message = lo ? "ບໍ່ສາມາດເປີດ session ໄດ້. ກະລຸນາລອງໃໝ່." : "We couldn't start your session. Please try again.";
      setError(message);
      void showErrorAlert(message, lang, lo ? "ເຂົ້າລະບົບບໍ່ສຳເລັດ" : "Sign-in failed");
    }
  }

  // What Pasopkan does and what an account gives you. Every claim here matches a live feature.
  const benefits = [
    {
      icon: Ticket,
      title: lo ? "ຈອງກິດຈະກຳທົ່ວລາວ" : "Book across Laos",
      text: lo
        ? "ງານບຸນ, ຄອນເສີດ, ເວີກຊັອບ ແລະ ທົວ ໃນບ່ອນດຽວ."
        : "Festivals, concerts, workshops and tours in one place.",
    },
    {
      icon: Wallet,
      title: lo ? "ຈ່າຍດ້ວຍແອັບທະນາຄານ" : "Pay with your bank app",
      text: lo
        ? "BCEL One, LDB ແລະ JDB Yes — ຈ່າຍງ່າຍ ແລະ ປອດໄພ."
        : "BCEL One, LDB and JDB Yes — quick and secure.",
    },
    {
      icon: QrCode,
      title: lo ? "ປີ້ QR ທັນທີ" : "Instant QR e-ticket",
      text: lo
        ? "ໄດ້ປີ້ທັນທີຫຼັງຈ່າຍ, ສະແກນເຂົ້າງານໄດ້ເລີຍ."
        : "Your ticket arrives right after payment — just scan at the door.",
    },
    {
      icon: Bell,
      title: lo ? "ປີ້ ແລະ ແຈ້ງເຕືອນໃນບ່ອນດຽວ" : "Tickets and updates together",
      text: lo
        ? "ເບິ່ງປີ້, ປະຫວັດການຈອງ ແລະ ແຈ້ງເຕືອນກ່ຽວກັບງານຂອງທ່ານ."
        : "See your tickets, order history and event notifications.",
    },
  ];

  return (
    <main
      className={`relative min-h-screen overflow-hidden transition-colors duration-300 ${
        dark ? "bg-zinc-950 text-white" : "bg-[#fffaf6] text-adv-slate"
      }`}
    >
      <SEO
        title={
          registering
            ? lo
              ? "ສ້າງບັນຊີ Pasopkan"
              : "Create a Pasopkan account"
            : lo
              ? "ເຂົ້າສູ່ Pasopkan"
              : "Sign in to Pasopkan"
        }
        description="Sign in securely with Google or a phone OTP to discover experiences and manage Pasopkan tickets."
        noindex
      />

      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute -left-28 -top-36 h-96 w-96 rounded-full bg-orange-400/20 blur-3xl" />
        <div className="absolute -bottom-44 -right-28 h-120 w-120 rounded-full bg-emerald-300/20 blur-3xl" />
        <div className="absolute inset-0 opacity-[0.035] texture-bg" />
      </div>

      <header className="relative z-20 mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-5 sm:px-8 sm:py-7">
        <button
          type="button"
          onClick={() => navigate("/")}
          className={`group inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold transition-all ${
            dark
              ? "bg-white/5 text-zinc-300 hover:bg-white/10 hover:text-white"
              : "bg-white/75 text-slate-600 shadow-sm ring-1 ring-black/5 hover:bg-white hover:text-slate-950"
          }`}
        >
          <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
          {lo ? "ກັບໜ້າຫຼັກ" : "Back home"}
        </button>
        <button
          type="button"
          onClick={toggleLanguage}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold transition-all ${
            dark
              ? "bg-white/5 text-zinc-300 hover:bg-white/10"
              : "bg-white/75 text-slate-600 shadow-sm ring-1 ring-black/5 hover:bg-white"
          }`}
          aria-label={lo ? "Switch to English" : "ປ່ຽນເປັນພາສາລາວ"}
        >
          <Globe2 className="h-4 w-4 text-adv-orange" />
          {lo ? "ລາວ" : "EN"}
        </button>
      </header>

      <div className="relative z-10 mx-auto grid min-h-[calc(100vh-96px)] w-full max-w-7xl items-center gap-10 px-5 pb-10 sm:px-8 lg:grid-cols-[1.08fr_0.92fr] lg:gap-16 lg:pb-20">
        <motion.section
          initial={{ opacity: 0, x: -24 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="hidden lg:block"
        >
          <Link to="/" className="inline-flex">
            <img
              src="/pasopkan_logo.png"
              alt="Pasopkan"
              className="h-28 w-auto object-contain"
            />
          </Link>
          <h1
            className={`mt-5 max-w-2xl text-4xl font-black leading-[1.15] tracking-[-0.04em] xl:text-5xl ${dark ? "text-white" : "text-slate-950"}`}
          >
            {lo
              ? "ຄົ້ນພົບການຈອງປີ້ ແລະ ສ້າງຄວາມຊົງຈຳ"
              : "Discover, book, and make memories."}
          </h1>
          <p
            className={`mt-4 max-w-xl text-lg leading-8 ${dark ? "text-zinc-400" : "text-slate-600"}`}
          >
            {lo
              ? "Pasopkan ແມ່ນແພລດຟອມຈອງປີ້ງານບຸນ, ກິດຈະກຳ ແລະ ປະສົບການທົ່ວປະເທດລາວ. ເຂົ້າລະບົບເພື່ອຮັບສິ່ງເຫຼົ່ານີ້:"
              : "Pasopkan is where you find and book events and experiences across Laos. With an account you get:"}
          </p>
          <ul className="mt-8 grid max-w-2xl grid-cols-2 gap-4">
            {benefits.map(({ icon: Icon, title, text }) => (
              <li
                key={title}
                className={`rounded-3xl border p-5 ${
                  dark
                    ? "border-white/10 bg-white/5"
                    : "border-white bg-white/70 shadow-sm shadow-orange-950/5"
                }`}
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-orange-500/10 text-adv-orange">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <p className={`mt-4 text-base font-black ${dark ? "text-white" : "text-slate-900"}`}>{title}</p>
                <p className={`mt-1 text-sm leading-6 ${dark ? "text-zinc-400" : "text-slate-600"}`}>{text}</p>
              </li>
            ))}
          </ul>
          <p className={`mt-6 flex items-center gap-2 text-sm font-semibold ${dark ? "text-zinc-400" : "text-slate-600"}`}>
            <CalendarPlus className="h-4 w-4 text-adv-orange" aria-hidden="true" />
            {lo ? "ເປັນຜູ້ຈັດງານບໍ? ໃຊ້ບັນຊີດຽວກັນເພື່ອສ້າງງານ ແລະ ຂາຍປີ້ ຫຼັງຜ່ານການກວດສອບ." : "Organizing an event? Use the same account to submit it and sell tickets once it's approved."}
          </p>
        </motion.section>

        <motion.section
          initial={{ opacity: 0, y: 22, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.55, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          className={`mx-auto w-full max-w-124 overflow-hidden rounded-4xl border p-6 shadow-2xl sm:p-9 ${
            dark
              ? "border-white/10 bg-zinc-900/85 shadow-black/30 backdrop-blur-xl"
              : "border-white/90 bg-white/90 shadow-orange-950/10 backdrop-blur-xl"
          }`}
        >
          <div className="mb-7 flex justify-center lg:hidden">
            <Link to="/">
              <img
                src="/pasopkan_logo.png"
                alt="Pasopkan"
                className="h-24 w-auto object-contain"
              />
            </Link>
          </div>

          <h2
            className={`mt-0 text-3xl font-black tracking-[-0.035em] sm:text-4xl ${dark ? "text-white!" : "text-slate-950!"}`}
          >
            {copy.title}
          </h2>
          <p
            className={`mt-3 text-sm leading-6 sm:text-base ${dark ? "text-zinc-400" : "text-slate-500"}`}
          >
            {copy.subtitle}
          </p>

          {(isTimeout || isExpired) && (
            <div className="mt-4 flex items-center gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs sm:text-sm text-amber-800 dark:text-amber-200">
              <Clock className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="leading-snug">
                {isTimeout
                  ? lo
                    ? "ເຊດຊັນຂອງທ່ານໝົດເວລາເນື່ອງຈາກບໍ່ມີການເຄື່ອນໄຫວ. ກະລຸນາເຂົ້າສູ່ລະບົບໃໝ່ເພື່ອສືບຕໍ່."
                    : "Your session has timed out due to inactivity. Please sign in again to continue."
                  : lo
                    ? "ເຊດຊັນຂອງທ່ານໝົດອາຍຸແລ້ວ. ກະລຸນາເຂົ້າສູ່ລະບົບໃໝ່."
                    : "Your session has expired. Please sign in again."}
              </span>
            </div>
          )}

          {method === "choose" ? (
            <div className="mt-7 space-y-3">
              <button
                type="button"
                disabled={busy}
                onClick={signIn}
                className={`flex w-full items-center justify-center gap-3 rounded-2xl border px-5 py-4 text-sm font-bold shadow-sm transition-all focus:outline-none focus:ring-4 focus:ring-orange-500/15 disabled:cursor-not-allowed disabled:opacity-60 ${
                  dark
                    ? "border-white/10 bg-white text-slate-900 hover:bg-zinc-100"
                    : "border-slate-200 bg-white text-slate-800 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-lg"
                }`}
              >
                {busy ? (
                  <Loader2 className="h-5 w-5 animate-spin text-adv-orange" />
                ) : (
                  <GoogleMark />
                )}
                <span>
                  {busy ? (lo ? "ກຳລັງເຊື່ອມຕໍ່…" : "Connecting…") : copy.button}
                </span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => selectMethod("phone")}
                className={`flex w-full items-center justify-center gap-3 rounded-2xl border px-5 py-4 text-sm font-bold shadow-sm transition-all focus:outline-none focus:ring-4 focus:ring-orange-500/15 disabled:cursor-not-allowed disabled:opacity-60 ${
                  dark
                    ? "border-white/10 bg-white text-slate-900 hover:bg-zinc-100"
                    : "border-slate-200 bg-white text-slate-800 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-lg"
                }`}
              >
                <Phone className="h-5 w-5 shrink-0 text-adv-orange" />
                <span>{lo ? "ສືບຕໍ່ດ້ວຍເບີໂທ" : "Continue with phone"}</span>
              </button>
            </div>
          ) : phoneStep === "phone" ? (
            <form
              className="mt-7"
              onSubmit={(event) => {
                event.preventDefault();
                void sendOtp();
              }}
            >
              <label
                htmlFor="phone"
                className={`mb-2 block text-sm font-bold ${dark ? "text-zinc-200" : "text-slate-700"}`}
              >
                {lo ? "ເບີໂທລະສັບ" : "Mobile number"}
              </label>
              <div className="relative">
                <Phone className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-adv-orange" />
                <input
                  id="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  disabled={busy}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="020 5555 5555"
                  className={`w-full rounded-2xl border py-4 pl-12 pr-4 text-base font-semibold outline-none transition focus:border-orange-400 focus:ring-4 focus:ring-orange-500/10 ${
                    dark
                      ? "border-white/10 bg-black/20 text-white placeholder:text-zinc-600"
                      : "border-slate-200 bg-white text-slate-900 placeholder:text-slate-400"
                  }`}
                />
              </div>
              <button
                type="submit"
                disabled={busy || !phone.trim()}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-linear-to-r from-orange-500 to-orange-600 px-5 py-4 text-sm font-bold text-white shadow-lg shadow-orange-500/20 transition hover:-translate-y-0.5 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <KeyRound className="h-5 w-5" />}
                {busy
                  ? lo
                    ? "ກຳລັງສົ່ງ…"
                    : "Sending…"
                  : lo
                    ? "ສົ່ງລະຫັດ OTP"
                    : "Send OTP"}
              </button>
            </form>
          ) : (
            <form
              className="mt-5"
              onSubmit={(event) => {
                event.preventDefault();
                void verifyOtp();
              }}
            >
              <div className={`rounded-2xl px-4 py-3 text-center text-sm ${dark ? "bg-black/20 text-zinc-300" : "bg-orange-50 text-slate-600"}`}>
                {lo ? "ສົ່ງ OTP ໄປທີ່" : "OTP sent to"}{" "}
                <strong className={dark ? "text-white" : "text-slate-900"}>{displayLaoPhone(phone)}</strong>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setPhoneStep("phone");
                    setOtp("");
                    setError("");
                  }}
                  className="ml-2 font-bold text-adv-orange hover:text-orange-600"
                >
                  {lo ? "ແກ້ໄຂ" : "Edit"}
                </button>
              </div>
              <OtpInput value={otp} onChange={setOtp} error={Boolean(error)} />
              <button
                type="submit"
                disabled={busy || otp.length !== 6}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-linear-to-r from-orange-500 to-orange-600 px-5 py-4 text-sm font-bold text-white shadow-lg shadow-orange-500/20 transition hover:-translate-y-0.5 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <ShieldCheck className="h-5 w-5" />}
                {busy
                  ? lo
                    ? "ກຳລັງກວດສອບ…"
                    : "Verifying…"
                  : lo
                    ? "ຢືນຢັນ ແລະເຂົ້າລະບົບ"
                    : "Verify and sign in"}
              </button>
              <button
                type="button"
                disabled={busy || cooldown > 0}
                onClick={() => void sendOtp()}
                className={`mt-3 flex w-full items-center justify-center gap-2 py-2 text-xs font-bold transition disabled:cursor-not-allowed ${
                  dark ? "text-zinc-400 hover:text-white" : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {cooldown > 0
                  ? lo
                    ? `ສົ່ງຄືນໄດ້ໃນ ${cooldown} ວິນາທີ`
                    : `Resend in ${cooldown}s`
                  : lo
                    ? "ສົ່ງ OTP ອີກຄັ້ງ"
                    : "Resend OTP"}
              </button>
            </form>
          )}

          {method === "phone" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                selectMethod("choose");
                setPhoneStep("phone");
                setOtp("");
              }}
              className={`mt-4 flex w-full items-center justify-center gap-1.5 min-h-11 text-sm font-bold transition disabled:cursor-not-allowed ${
                dark ? "text-zinc-400 hover:text-white" : "text-slate-500 hover:text-slate-900"
              }`}
            >
              <ArrowLeft className="h-4 w-4" />
              {lo ? "ເຂົ້າລະບົບດ້ວຍວິທີອື່ນ" : "Other ways to sign in"}
            </button>
          )}

          <p
            className={`mt-7 text-center text-xs leading-5 ${dark ? "text-zinc-500" : "text-slate-500"}`}
          >
            {lo
              ? "ການສືບຕໍ່ໝາຍເຖິງທ່ານຍອມຮັບ"
              : "By continuing, you agree to our"}{" "}
            <button
              type="button"
              onClick={() => setIsTermsOpen(true)}
              className="font-semibold text-adv-orange underline decoration-orange-300 underline-offset-4 hover:text-orange-600 cursor-pointer"
            >
              {lo ? "ຂໍ້ກຳນົດ" : "Terms"}
            </button>{" "}
            {lo ? "ແລະ" : "and"}{" "}
            <button
              type="button"
              onClick={() => setIsPrivacyOpen(true)}
              className="font-semibold text-adv-orange underline decoration-orange-300 underline-offset-4 hover:text-orange-600 cursor-pointer"
            >
              {lo ? "ນະໂຍບາຍຄວາມເປັນສ່ວນຕົວ" : "Privacy Policy"}
            </button>
          </p>

        </motion.section>

        {/* Small screens: the same benefits, compact, under the sign-in card. */}
        <section className="mx-auto w-full max-w-124 lg:hidden" aria-labelledby="login-benefits">
          <h2
            id="login-benefits"
            className={`px-1 text-base font-black ${dark ? "text-white!" : "text-slate-900!"}`}
          >
            {lo ? "ສິ່ງທີ່ທ່ານຈະໄດ້ຮັບ" : "What you get with Pasopkan"}
          </h2>
          <ul className="mt-3 space-y-2.5">
            {benefits.map(({ icon: Icon, title, text }) => (
              <li
                key={title}
                className={`flex items-start gap-3 rounded-2xl border p-3.5 ${
                  dark ? "border-white/10 bg-white/5" : "border-white bg-white/70"
                }`}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-500/10 text-adv-orange">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span>
                  <span className={`block text-sm font-black ${dark ? "text-white" : "text-slate-900"}`}>{title}</span>
                  <span className={`mt-0.5 block text-sm leading-5 ${dark ? "text-zinc-400" : "text-slate-600"}`}>{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Terms & Conditions Modal */}
      <AnimatePresence>
        {isTermsOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsTermsOpen(false)}
              className="fixed inset-0 bg-black/50 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 16 }}
              transition={{ type: "spring", duration: 0.4 }}
              className={`relative w-full max-w-2xl rounded-3xl shadow-2xl border overflow-hidden z-10 ${
                dark
                  ? "bg-zinc-900 border-zinc-800 text-zinc-100"
                  : "bg-white border-gray-100 text-slate-900"
              }`}
            >
              <div
                className={`p-5 sm:p-6 border-b flex items-center justify-between ${
                  dark ? "border-zinc-800" : "border-gray-100"
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-orange-500/10 flex items-center justify-center text-adv-orange">
                    <FileText className="w-5 h-5" />
                  </div>
                  <h3 className="text-lg sm:text-xl font-black tracking-tight">
                    {lo ? "ຂໍ້ກຳນົດ ແລະ ເງື່ອນໄຂ" : "Terms & Conditions"}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsTermsOpen(false)}
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    dark
                      ? "hover:bg-zinc-800 text-zinc-400 hover:text-white"
                      : "hover:bg-gray-100 text-gray-400 hover:text-gray-600"
                  }`}
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div
                className={`p-5 sm:p-6 max-h-[60vh] overflow-y-auto space-y-6 text-sm leading-relaxed font-sans ${
                  dark ? "text-zinc-300" : "text-gray-600"
                }`}
              >
                {termsSettings.sections &&
                  termsSettings.sections.map((section, idx) => (
                    <div key={idx} className="space-y-1.5">
                      <h4
                        className={`font-bold text-base ${
                          dark ? "text-white" : "text-adv-slate"
                        }`}
                      >
                        {lo ? section.title_lo : section.title_en}
                      </h4>
                      <p className="whitespace-pre-wrap">
                        {lo ? section.content_lo : section.content_en}
                      </p>
                    </div>
                  ))}
              </div>
              <div
                className={`p-4 border-t flex justify-end ${
                  dark
                    ? "border-zinc-800 bg-zinc-900/60"
                    : "border-gray-100 bg-gray-50"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setIsTermsOpen(false)}
                  className="px-5 py-2.5 rounded-xl bg-adv-orange hover:bg-orange-600 text-white font-bold text-xs sm:text-sm transition-colors cursor-pointer shadow-sm"
                >
                  {lo ? "ຂ້ອຍເຂົ້າໃຈແລ້ວ" : "I Understand"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Privacy Policy Modal */}
      <AnimatePresence>
        {isPrivacyOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsPrivacyOpen(false)}
              className="fixed inset-0 bg-black/50 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 16 }}
              transition={{ type: "spring", duration: 0.4 }}
              className={`relative w-full max-w-2xl rounded-3xl shadow-2xl border overflow-hidden z-10 ${
                dark
                  ? "bg-zinc-900 border-zinc-800 text-zinc-100"
                  : "bg-white border-gray-100 text-slate-900"
              }`}
            >
              <div
                className={`p-5 sm:p-6 border-b flex items-center justify-between ${
                  dark ? "border-zinc-800" : "border-gray-100"
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-orange-500/10 flex items-center justify-center text-adv-orange">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <h3 className="text-lg sm:text-xl font-black tracking-tight">
                    {lo ? "ນະໂຍບາຍຄວາມເປັນສ່ວນຕົວ" : "Privacy Policy"}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPrivacyOpen(false)}
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    dark
                      ? "hover:bg-zinc-800 text-zinc-400 hover:text-white"
                      : "hover:bg-gray-100 text-gray-400 hover:text-gray-600"
                  }`}
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div
                className={`p-5 sm:p-6 max-h-[60vh] overflow-y-auto space-y-6 text-sm leading-relaxed font-sans ${
                  dark ? "text-zinc-300" : "text-gray-600"
                }`}
              >
                {privacySettings.sections &&
                  privacySettings.sections.map((section, idx) => (
                    <div key={idx} className="space-y-1.5">
                      <h4
                        className={`font-bold text-base ${
                          dark ? "text-white" : "text-adv-slate"
                        }`}
                      >
                        {lo ? section.title_lo : section.title_en}
                      </h4>
                      <p className="whitespace-pre-wrap">
                        {lo ? section.content_lo : section.content_en}
                      </p>
                    </div>
                  ))}
              </div>
              <div
                className={`p-4 border-t flex justify-end ${
                  dark
                    ? "border-zinc-800 bg-zinc-900/60"
                    : "border-gray-100 bg-gray-50"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setIsPrivacyOpen(false)}
                  className="px-5 py-2.5 rounded-xl bg-adv-orange hover:bg-orange-600 text-white font-bold text-xs sm:text-sm transition-colors cursor-pointer shadow-sm"
                >
                  {lo ? "ຂ້ອຍເຂົ້າໃຈແລ້ວ" : "I Understand"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </main>
  );
}
