import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Clock, Loader2, Smartphone, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { api } from "../lib/api";
import { displayLaoPhone, isValidLaoMobilePhone, normalizeLaoPhone } from "../lib/phone";
import OtpInput from "../components/OtpInput";
import SEO, { SITE_ORIGIN } from "../components/SEO";
import {
  LOGIN_RETURN_KEY,
  safeLoginReturn,
  saveLoginBooking,
  type LoginBooking,
} from "../lib/authAccess";
import { formatEventDate, formatEventDateRange } from "../lib/dateFormat";
import { eventPath } from "../data/events";
import {
  getTermsSettings,
  getPrivacySettings,
  DEFAULT_TERMS_SETTINGS,
  DEFAULT_PRIVACY_SETTINGS,
} from "../lib/siteSettings";

type Lang = "lo" | "en";

const PROBLEMS = {
  google: {
    at: "google",
    lo: "ເຂົ້າລະບົບດ້ວຍ Google ບໍ່ສຳເລັດ. ລອງໃໝ່ ຫຼື ໃຊ້ເບີໂທຂອງທ່ານ.",
    en: "Google sign-in didn't finish. Try again, or use your phone number.",
  },
  phone: {
    at: "phone",
    lo: "ໃສ່ເບີມືຖືລາວ ເຊັ່ນ 020 5555 5555. ຖ້າບໍ່ມີເບີລາວ ໃຫ້ໃຊ້ Google.",
    en: "Enter a Lao mobile number, like 020 5555 5555. No Lao number? Use Google.",
  },
  sendLimit: {
    at: "phone",
    lo: "ຂໍລະຫັດຫຼາຍເທື່ອເກີນໄປ. ລໍຖ້າສອງສາມນາທີແລ້ວລອງໃໝ່ ຫຼື ໃຊ້ Google.",
    en: "Too many codes were asked for. Wait a few minutes and try again, or use Google.",
  },
  sendFailed: {
    at: "phone",
    lo: "ສົ່ງລະຫັດບໍ່ໄດ້. ລໍຖ້າບຶດໜຶ່ງແລ້ວລອງໃໝ່ ຫຼື ໃຊ້ Google.",
    en: "We couldn't send the code. Wait a moment and try again, or use Google.",
  },
  sendOffline: {
    at: "phone",
    lo: "ເຊື່ອມຕໍ່ບໍ່ໄດ້. ກວດອິນເຕີເນັດແລ້ວລອງໃໝ່.",
    en: "We couldn't connect. Check your internet and try again.",
  },
  codeWrong: {
    at: "code",
    lo: "ລະຫັດບໍ່ຖືກ ຫຼື ໝົດອາຍຸແລ້ວ. ກວດ SMS ລ່າສຸດ ແລ້ວໃສ່ໃໝ່.",
    en: "That code is wrong or too old. Check your newest SMS and enter it again.",
  },
  codeLimit: {
    at: "code",
    lo: "ລອງຫຼາຍເທື່ອເກີນໄປ. ລໍຖ້າສອງສາມນາທີແລ້ວລອງໃໝ່ ຫຼື ໃຊ້ Google.",
    en: "Too many tries. Wait a few minutes and try again, or use Google.",
  },
  codeFailed: {
    at: "code",
    lo: "ກວດລະຫັດບໍ່ໄດ້ຕອນນີ້. ກວດອິນເຕີເນັດແລ້ວລອງໃໝ່.",
    en: "We couldn't check the code just now. Check your internet and try again.",
  },
  session: {
    at: "phone",
    lo: "ເຂົ້າລະບົບບໍ່ສຳເລັດ. ກະລຸນາຂໍລະຫັດໃໝ່ແລ້ວລອງອີກເທື່ອ.",
    en: "We couldn't sign you in. Please ask for a new code and try again.",
  },
} as const;
type Problem = keyof typeof PROBLEMS;

const GoogleMark = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0">
    <path fill="#4285F4" d="M21.8 12.2c0-.7-.1-1.4-.2-2.1H12v4h5.5a4.7 4.7 0 0 1-2 3.1v2.6h3.3c1.9-1.8 3-4.4 3-7.6Z" />
    <path fill="#34A853" d="M12 22c2.7 0 5-.9 6.8-2.4l-3.3-2.6c-.9.6-2.1 1-3.5 1a6 6 0 0 1-5.6-4.1H3v2.7A10.3 10.3 0 0 0 12 22Z" />
    <path fill="#FBBC05" d="M6.4 13.9a6 6 0 0 1 0-3.8V7.4H3A10 10 0 0 0 3 16.6l3.4-2.7Z" />
    <path fill="#EA4335" d="M12 6c1.5 0 2.9.5 3.9 1.5l3-3A10 10 0 0 0 3 7.4l3.4 2.7A6 6 0 0 1 12 6Z" />
  </svg>
);

/** [left %, top %, colour, turn] */
type Paper = [number, number, string, number];
const PHONE_PAPER: Paper[] = [
  [33, 13, "bg-adv-orange", 20], [62, 8, "bg-amber-400", -25], [1.5, 47, "bg-adv-slate", 40],
  [95.5, 48, "bg-adv-orange", 60], [46, 20, "bg-adv-slate", -20], [2, 80, "bg-amber-400", 10],
  [95, 82, "bg-adv-slate", 30],
];
const DESKTOP_PAPER: Paper[] = [
  [7, 14, "bg-white", 20], [22, 8, "bg-amber-300", -30], [85, 12, "bg-adv-slate", 35],
  [92, 40, "bg-white", 15], [6, 56, "bg-adv-slate", -20], [88, 70, "bg-amber-300", 50],
  [4, 80, "bg-white", 10], [50, 6, "bg-white", 60],
];
const Confetti = ({ paper, size }: { paper: Paper[]; size: string }) => (
  <div aria-hidden="true" className="pointer-events-none absolute inset-0">
    {paper.map(([left, top, colour, turn]) => (
      <span
        key={`${left}-${top}`}
        className={`absolute rounded-xs ${size} ${colour}`}
        style={{ left: `${left}%`, top: `${top}%`, transform: `rotate(${turn}deg)` }}
      />
    ))}
  </div>
);

/** The event the guest is booking, as they will recognise it: its name, day and time. */
function bookingLines(booking: LoginBooking | null, lang: Lang) {
  if (!booking) return null;
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const { event } = booking;
  const day = text(booking.selectedDate)
    ? formatEventDate(text(booking.selectedDate), lang)
    : formatEventDateRange(text(event.date), text(event.endDate), lang);
  return { title: text(event.title), when: [day, text(booking.selectedTime)].filter(Boolean).join(", ") };
}

function PolicyDialog({ title, lang, sections, onClose }: {
  title: string;
  lang: Lang;
  sections: { title_en: string; title_lo: string; content_en: string; content_lo: string }[];
  onClose: () => void;
}) {
  const lo = lang === "lo";
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onClose={onClose}
      onClick={(event) => { if (event.target === dialog.current) dialog.current?.close(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-2xl overflow-hidden rounded-3xl bg-white p-0 text-adv-slate shadow-2xl backdrop:bg-black/50"
    >
      <div className="flex items-center justify-between gap-3 border-b border-gray-200 py-3 pl-6 pr-3">
        <h2 className="text-lg font-bold">{title}</h2>
        <button
          type="button"
          onClick={() => dialog.current?.close()}
          aria-label={lo ? "ປິດ" : "Close"}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-600 hover:bg-gray-100"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="max-h-[70dvh] space-y-5 overflow-y-auto px-6 py-5 text-sm leading-relaxed text-slate-600">
        {sections.map((section, index) => (
          <section key={index}>
            <h3 className="mb-1 text-base font-bold">{lo ? section.title_lo : section.title_en}</h3>
            <p className="whitespace-pre-wrap">{lo ? section.content_lo : section.content_en}</p>
          </section>
        ))}
      </div>
    </dialog>
  );
}

/** The number whose correct code is opening an account now. The site is hidden meanwhile, so this
 *  page starts again afterwards: still signed out then means the account could not be opened. */
let openingFor = "";

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { loginWithGoogle, loginWithPhoneSession, isAuthenticated, loading } = useAuth();
  const { lang, toggleLanguage } = useLanguage();
  const lo = lang === "lo";

  let savedReturn: string | null = null;
  try { savedReturn = sessionStorage.getItem(LOGIN_RETURN_KEY); } catch {}
  const destination = safeLoginReturn(location.state?.returnTo ?? savedReturn);
  const toCheckout = /^\/checkout(?:[?#]|$)/.test(destination);
  const booking: LoginBooking | null =
    toCheckout && location.state?.returnState?.event?.id ? location.state.returnState : null;
  const ticket = bookingLines(booking, lang);

  const redirected = useRef(false);
  useEffect(() => {
    if (!loading && isAuthenticated && !redirected.current) {
      redirected.current = true;
      try { sessionStorage.removeItem(LOGIN_RETURN_KEY); } catch {}
      saveLoginBooking(null);
      navigate(toCheckout && !location.state?.returnState ? "/" : destination, {
        replace: true,
        state: location.state?.returnState,
      });
    }
  }, [loading, isAuthenticated, destination, toCheckout, navigate, location.state]);

  const reason = location.state?.reason ?? new URLSearchParams(location.search).get("reason");
  const [busy, setBusy] = useState<"google" | "send" | "verify" | null>(null);
  const [problem, setProblem] = useState<Problem | null>(() =>
    openingFor && !isAuthenticated ? "session" : reason === "google" ? "google" : null,
  );
  const [phone, setPhone] = useState(() => displayLaoPhone(openingFor));
  const [step, setStep] = useState<"start" | "code">("start");
  /** The number the current code went to. */
  const [sentTo, setSentTo] = useState("");
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [code, setCode] = useState("");
  const [policy, setPolicy] = useState<"terms" | "privacy" | null>(null);
  const [terms, setTerms] = useState(DEFAULT_TERMS_SETTINGS);
  const [privacy, setPrivacy] = useState(DEFAULT_PRIVACY_SETTINGS);
  const phoneField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    Promise.all([getTermsSettings(), getPrivacySettings()])
      .then(([termsSettings, privacySettings]) => {
        if (!active) return;
        if (termsSettings?.sections) setTerms(termsSettings);
        if (privacySettings?.sections) setPrivacy(privacySettings);
      })
      .catch((error) => console.warn("Failed to load terms/privacy settings on login:", error));
    return () => { active = false; };
  }, []);

  // Counted from the clock: phones slow timers down while the guest reads the SMS in another app.
  const secondsLeft = Math.max(0, Math.ceil((resendAt - now) / 1000));
  useEffect(() => {
    if (resendAt <= Date.now()) return;
    const timer = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= resendAt) window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
  }, [resendAt]);

  // Pressing Back on Google's page can show this page exactly as it was left: still waiting.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => { if (event.persisted) setBusy(null); };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  useEffect(() => {
    openingFor = "";
  }, []);

  async function signInWithGoogle() {
    setBusy("google");
    setProblem(null);
    saveLoginBooking(booking);
    try {
      // Used when the booking itself cannot be kept: the event page is the next best place.
      sessionStorage.setItem(LOGIN_RETURN_KEY, booking ? eventPath(booking.event) : destination);
    } catch {}
    try {
      await loginWithGoogle();
    } catch {
      setBusy(null);
      setStep("start");
      setProblem("google");
    }
  }

  async function sendCode() {
    const number = normalizeLaoPhone(phone);
    if (!isValidLaoMobilePhone(number)) {
      setProblem("phone");
      phoneField.current?.focus();
      return;
    }
    setProblem(null);
    setCode("");
    // The code already sent to this number still works, so do not send another one yet.
    if (number === sentTo && resendAt > Date.now()) {
      setStep("code");
      return;
    }
    setBusy("send");
    const result = await api.sendPhoneOtp(number);
    setBusy(null);
    if (!result.ok) {
      setProblem(result.status === 429 ? "sendLimit" : result.status === 0 ? "sendOffline" : "sendFailed");
      return;
    }
    setSentTo(number);
    setNow(Date.now());
    setResendAt(Date.now() + (result.data?.cooldownSeconds ?? 60) * 1000);
    setStep("code");
  }

  async function verify(entered: string) {
    if (busy || entered.length !== 6) return;
    setBusy("verify");
    setProblem(null);
    const result = await api.verifyPhoneOtp(sentTo, entered);
    if (!result.ok || !result.data?.session) {
      setBusy(null);
      const wrong = result.status === 400;
      if (wrong) setCode("");
      setProblem(wrong ? "codeWrong" : result.status === 429 ? "codeLimit" : "codeFailed");
      return;
    }
    openingFor = sentTo;
    // A failure is explained when this page starts again.
    await loginWithPhoneSession(result.data.session).catch(() => {});
  }

  const back = () => {
    if (step === "code") {
      setStep("start");
      setProblem(null);
      setCode("");
    } else if (booking) {
      navigate(eventPath(booking.event), { replace: true });
    } else {
      navigate("/");
    }
  };
  const backLabel =
    step === "code"
      ? lo ? "ກັບໄປໃສ່ເບີໂທ" : "Back to phone number"
      : booking
        ? lo ? "ກັບໄປໜ້າກິດຈະກຳ" : "Back to the event"
        : lo ? "ກັບໜ້າຫຼັກ" : "Back home";

  const problemAt = (at: "google" | "phone" | "code") => {
    const shown = problem && PROBLEMS[problem];
    // Sending again happens on the code step, so its problems are shown there.
    const here = shown && (shown.at === at || (at === "code" && step === "code" && shown.at === "phone"));
    return here ? (
      <p id={`login-${at}-problem`} role="alert" className="mt-2 text-sm leading-6 text-red-700">
        {shown[lang]}
      </p>
    ) : null;
  };

  const roundButton =
    "grid h-11 min-w-11 place-items-center rounded-full bg-white px-3 text-sm font-bold text-slate-700 transition-colors hover:text-adv-orange-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-adv-orange-deep lg:bg-gray-100";
  const wideButton =
    "flex min-h-13.5 w-full items-center justify-center gap-3 rounded-2xl px-5 py-3 text-base font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-adv-orange-deep";
  const mainButton = `${wideButton} bg-adv-orange-deep text-white hover:bg-[#A83800] disabled:cursor-not-allowed`;
  const textLink =
    "font-bold text-adv-orange-deep underline-offset-4 hover:underline focus-visible:underline disabled:opacity-50";

  return (
    <main className="min-h-dvh bg-white text-adv-slate lg:grid lg:grid-cols-2">
      <SEO
        title={lo ? "ເຂົ້າສູ່ Pasopkan" : "Sign in to Pasopkan"}
        description="Sign in securely with Google or a phone OTP to discover experiences and manage Pasopkan tickets."
        noindex
      />

      {/* Computer: the large ticket */}
      <aside className="relative hidden flex-col items-center justify-center gap-14 overflow-hidden bg-[#FF6A13] px-12 py-16 lg:flex">
        <Confetti paper={DESKTOP_PAPER} size="h-2 w-4" />
        <div className="relative w-75 -rotate-5 rounded-3xl bg-white px-6 pb-6 pt-7 text-center shadow-2xl shadow-orange-950/30">
          <img src="/pasopkan_logo.png" alt="Pasopkan" className="mx-auto h-23 w-auto" />
          <div className="relative -mx-6 my-5 border-t-2 border-dashed border-orange-200">
            <span className="absolute -left-3.5 -top-3.5 h-7 w-7 rounded-full bg-[#FF6A13]" />
            <span className="absolute -right-3.5 -top-3.5 h-7 w-7 rounded-full bg-[#FF6A13]" />
          </div>
          {ticket ? (
            <>
              <p className="text-sm font-bold text-adv-orange-deep">{lo ? "ທ່ານກຳລັງຈອງ" : "You are booking"}</p>
              <p className="mt-1.5 line-clamp-3 text-xl font-bold leading-snug">{ticket.title}</p>
              {ticket.when && <p className="mt-1.5 text-sm leading-6 text-slate-600">{ticket.when}</p>}
            </>
          ) : (
            <>
              <QRCodeSVG value={SITE_ORIGIN} size={128} className="mx-auto" aria-hidden="true" />
              <p className="mt-4 font-bold">{lo ? "ປີ້ຂອງທ່ານ ຢູ່ໃນໂທລະສັບ" : "Your ticket, on your phone"}</p>
            </>
          )}
        </div>
        <p className="relative max-w-md text-balance text-center text-2xl font-bold leading-normal">
          {lo ? "ຈອງ, ຈ່າຍດ້ວຍແອັບທະນາຄານ, ສະແກນເຂົ້າງານ." : "Book it, pay with your bank app, scan at the door."}
        </p>
      </aside>

      <div className="flex min-h-dvh flex-col">
        {/* Phone: logo or the event being booked. Computer: only the two round buttons. */}
        <div className="relative min-h-56 bg-linear-to-b from-[#FFE3CC] to-[#FFF1E5] pb-12 lg:min-h-0 lg:bg-none lg:pb-0">
          <div className="lg:hidden"><Confetti paper={PHONE_PAPER} size="h-1.5 w-2.5" /></div>
          <header className="relative flex items-center justify-between p-4 lg:p-6">
            <button type="button" onClick={back} aria-label={backLabel} title={backLabel} className={roundButton}>
              <ArrowLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={toggleLanguage}
              aria-label={lo ? "Switch to English" : "ປ່ຽນເປັນພາສາລາວ"}
              className={roundButton}
            >
              {lo ? "ລາວ" : "EN"}
            </button>
          </header>
          {ticket ? (
            <div className="relative mx-auto flex max-w-100 items-stretch px-6 lg:hidden">
              <div className="min-w-0 flex-1 rounded-l-2xl bg-white p-4 shadow-lg shadow-orange-950/10">
                <p className="text-xs font-bold leading-5 text-adv-orange-deep">{lo ? "ທ່ານກຳລັງຈອງ" : "You are booking"}</p>
                <p className="line-clamp-2 text-base font-bold leading-snug">{ticket.title}</p>
                {ticket.when && <p className="mt-0.5 text-sm leading-6 text-slate-600">{ticket.when}</p>}
              </div>
              <div className="grid place-items-center rounded-r-2xl border-l-2 border-dashed border-orange-200 bg-white px-4 shadow-lg shadow-orange-950/10">
                <img src="/pasopkan_mark.png" alt="" className="h-10 w-auto" />
              </div>
            </div>
          ) : (
            <Link to="/" className="relative mx-auto block w-fit lg:hidden">
              <img src="/pasopkan_logo.png" alt="Pasopkan" className="h-25 w-auto" />
            </Link>
          )}
        </div>

        <div className="relative -mt-7 flex-1 rounded-t-[28px] bg-white px-6 pb-8 pt-7 lg:mt-0 lg:flex lg:items-center lg:justify-center lg:pb-24">
          <div className="mx-auto w-full max-w-100">
            {(reason === "timeout" || reason === "expired") && step === "start" && (
              <p className="mb-5 flex items-start gap-3 rounded-2xl bg-amber-50 p-3.5 text-sm leading-6 text-amber-900">
                <Clock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                {lo
                  ? "ເພື່ອຄວາມປອດໄພ ພວກເຮົາໄດ້ອອກຈາກລະບົບໃຫ້ທ່ານ. ກະລຸນາເຂົ້າລະບົບໃໝ່ເພື່ອສືບຕໍ່."
                  : "You were signed out to keep your account safe. Sign in again to continue."}
              </p>
            )}

            {step === "start" ? (
              <>
                <h1 className="text-2xl font-bold leading-snug lg:text-3xl lg:leading-snug">
                  {lo ? "ເຂົ້າລະບົບ ຫຼື ສ້າງບັນຊີ" : "Sign in or create an account"}
                </h1>
                <p className="mt-1.5 text-[15px] leading-6 text-slate-600">
                  {ticket
                    ? lo ? "ເຂົ້າລະບົບແລ້ວ ສິ່ງທີ່ທ່ານເລືອກຍັງຢູ່ຄືເກົ່າ." : "Sign in and we keep your choice."
                    : lo ? "ບັນຊີດຽວ ສຳລັບປີ້ ແລະ ກິດຈະກຳຂອງທ່ານ." : "One account for your tickets and events."}
                </p>

                <div className="mt-5">
                  <button
                    type="button"
                    disabled={Boolean(busy)}
                    onClick={signInWithGoogle}
                    aria-describedby={problem === "google" ? "login-google-problem" : undefined}
                    className={`${wideButton} border-[1.5px] border-slate-300 bg-white hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-60`}
                  >
                    {busy === "google" ? <Loader2 className="h-5 w-5 animate-spin text-adv-orange" /> : <GoogleMark />}
                    {lo ? "ສືບຕໍ່ດ້ວຍ Google" : "Continue with Google"}
                  </button>
                  {problemAt("google")}
                </div>

                <div className="my-4 flex items-center gap-3 text-sm text-slate-500">
                  <span className="h-px flex-1 bg-slate-200" />
                  <label htmlFor="phone">{lo ? "ຫຼື ໃຊ້ເບີໂທ" : "or use your phone number"}</label>
                  <span className="h-px flex-1 bg-slate-200" />
                </div>

                <form noValidate onSubmit={(event) => { event.preventDefault(); if (!busy) void sendCode(); }}>
                  <div
                    className={`flex h-14 items-center overflow-hidden rounded-2xl border-[1.5px] bg-white transition-shadow focus-within:ring-4 ${
                      problem && PROBLEMS[problem].at === "phone"
                        ? "border-red-600 focus-within:ring-red-600/15"
                        : "border-slate-300 focus-within:border-adv-orange focus-within:ring-adv-orange/15"
                    }`}
                  >
                    <span className="grid h-full w-12 shrink-0 place-items-center border-r border-slate-200 bg-gray-50">
                      <Smartphone className="h-5 w-5 text-adv-orange" aria-hidden="true" />
                    </span>
                    <input
                      ref={phoneField}
                      id="phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(event) => { setPhone(event.target.value); setProblem(null); }}
                      onBlur={() => setPhone((typed) => displayLaoPhone(normalizeLaoPhone(typed)))}
                      placeholder="020 5555 5555"
                      aria-invalid={problem ? PROBLEMS[problem].at === "phone" : false}
                      aria-describedby={problem && PROBLEMS[problem].at === "phone" ? "login-phone-problem" : undefined}
                      className="h-full min-w-0 flex-1 bg-transparent px-3.5 text-lg outline-none placeholder:text-slate-400"
                    />
                  </div>
                  {problemAt("phone")}
                  <button type="submit" disabled={Boolean(busy)} className={`${mainButton} mt-3 disabled:opacity-60`}>
                    {busy === "send" && <Loader2 className="h-5 w-5 animate-spin" />}
                    {busy === "send"
                      ? lo ? "ກຳລັງສົ່ງ…" : "Sending…"
                      : lo ? "ສົ່ງລະຫັດໃຫ້ຂ້ອຍ" : "Send me a code"}
                  </button>
                </form>

                <p className="mt-4 text-center text-[13px] leading-6 text-slate-500">
                  {lo ? "ການສືບຕໍ່ໝາຍເຖິງທ່ານຍອມຮັບ" : "By continuing, you agree to our"}{" "}
                  <button type="button" onClick={() => setPolicy("terms")} className="text-adv-orange-deep underline underline-offset-4">
                    {lo ? "ຂໍ້ກຳນົດ" : "Terms"}
                  </button>{" "}
                  {lo ? "ແລະ" : "and"}{" "}
                  <button type="button" onClick={() => setPolicy("privacy")} className="text-adv-orange-deep underline underline-offset-4">
                    {lo ? "ນະໂຍບາຍຄວາມເປັນສ່ວນຕົວ" : "Privacy Policy"}
                  </button>
                </p>
              </>
            ) : (
              <form noValidate onSubmit={(event) => { event.preventDefault(); void verify(code); }}>
                <h1 className="text-2xl font-bold leading-snug lg:text-3xl lg:leading-snug">
                  {lo ? "ໃສ່ລະຫັດ 6 ຕົວ" : "Enter the 6-digit code"}
                </h1>
                <p className="mt-1.5 text-[15px] leading-6 text-slate-600">
                  {lo ? "ສົ່ງ SMS ໄປທີ່" : "We sent an SMS to"}{" "}
                  <span className="whitespace-nowrap font-bold text-adv-slate">{displayLaoPhone(sentTo)}</span>{" "}
                  <button type="button" disabled={Boolean(busy)} onClick={back} className={`${textLink} ml-1 py-1`}>
                    {lo ? "ປ່ຽນ" : "Change"}
                  </button>
                </p>

                <OtpInput
                  value={code}
                  readOnly={busy === "verify"}
                  error={problem ? PROBLEMS[problem].at === "code" : false}
                  describedBy={problem ? "login-code-problem" : undefined}
                  onChange={(value) => {
                    setCode(value);
                    setProblem(null);
                    if (value.length === 6 && value !== code) void verify(value);
                  }}
                />
                {problemAt("code")}

                <button
                  type="submit"
                  disabled={Boolean(busy) || code.length !== 6}
                  className={`${mainButton} mt-4 ${busy === "verify" ? "" : "disabled:bg-orange-100 disabled:text-orange-900"}`}
                >
                  {busy === "verify" && <Loader2 className="h-5 w-5 animate-spin" />}
                  {busy === "verify"
                    ? lo ? "ກຳລັງກວດລະຫັດ…" : "Checking the code…"
                    : lo ? "ເຂົ້າລະບົບ" : "Sign in"}
                </button>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 text-sm text-slate-600">
                  {secondsLeft > 0 ? (
                    <span className="py-2.5 tabular-nums">
                      {lo ? "ຂໍລະຫັດໃໝ່ໄດ້ໃນ" : "New code in"} {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}
                    </span>
                  ) : (
                    <button type="button" disabled={Boolean(busy)} onClick={() => void sendCode()} className={`${textLink} py-2.5`}>
                      {busy === "send" ? (lo ? "ກຳລັງສົ່ງ…" : "Sending…") : lo ? "ສົ່ງລະຫັດໃໝ່" : "Send a new code"}
                    </button>
                  )}
                  <button type="button" disabled={Boolean(busy)} onClick={signInWithGoogle} className={`${textLink} py-2.5`}>
                    {lo ? "ໃຊ້ Google ແທນ" : "Use Google instead"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>

      {policy && (
        <PolicyDialog
          lang={lang}
          title={
            policy === "terms"
              ? lo ? "ຂໍ້ກຳນົດ ແລະ ເງື່ອນໄຂ" : "Terms & Conditions"
              : lo ? "ນະໂຍບາຍຄວາມເປັນສ່ວນຕົວ" : "Privacy Policy"
          }
          sections={(policy === "terms" ? terms : privacy).sections ?? []}
          onClose={() => setPolicy(null)}
        />
      )}
    </main>
  );
}
