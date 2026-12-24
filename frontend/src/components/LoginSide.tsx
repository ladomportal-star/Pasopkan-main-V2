import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { SITE_ORIGIN } from "./SEO";
import { largeImage } from "../lib/media";
import type { LoginPictureSettings } from "../lib/siteSettings";

type Lang = "lo" | "en";

/** The event a guest is booking: its name, and its day and time. */
export interface BookingLines {
  title: string;
  when: string;
}

/** [left %, top %, colour, turn] */
export type Paper = [number, number, string, number];
const PAPER: Paper[] = [
  [7, 14, "bg-white", 20], [22, 8, "bg-amber-300", -30], [85, 12, "bg-adv-slate", 35],
  [92, 40, "bg-white", 15], [6, 56, "bg-adv-slate", -20], [88, 70, "bg-amber-300", 50],
  [4, 80, "bg-white", 10], [50, 6, "bg-white", 60],
];
export const Confetti = ({ paper, size }: { paper: Paper[]; size: string }) => (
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

/** Shown when the admin has not written another sentence. */
export const LOGIN_SENTENCE: Record<Lang, string> = {
  lo: "ຈອງ, ຈ່າຍດ້ວຍແອັບທະນາຄານ, ສະແກນເຂົ້າງານ.",
  en: "Book it, pay with your bank app, scan at the door.",
};

/**
 * The left half of the login page on a computer: the picture an admin uploaded, or else the
 * orange ticket. The admin page shows this same component as its preview.
 */
export default function LoginSide({ lang, booking, picture, className = "" }: {
  lang: Lang;
  booking?: BookingLines | null;
  /** null while it is not known yet: only the orange shows, so the ticket never flashes past. */
  picture: LoginPictureSettings | null;
  className?: string;
}) {
  const lo = lang === "lo";
  const [broken, setBroken] = useState("");
  const base = `relative flex-col overflow-hidden bg-[#FF6A13] text-adv-slate ${className}`;
  const youAreBooking = lo ? "ທ່ານກຳລັງຈອງ" : "You are booking";
  const sentence = (lo ? picture?.text_lo : picture?.text_en)?.trim() || LOGIN_SENTENCE[lang];

  if (picture?.imageUrl && picture.imageUrl !== broken) {
    return (
      <aside className={`${base} justify-between gap-10 p-10`}>
        <img
          {...largeImage(picture.imageUrl)}
          sizes="50vw"
          alt=""
          fetchPriority="high"
          onError={() => setBroken(picture.imageUrl)}
          className="absolute inset-0 h-full w-full object-cover"
        />
        {picture.showText && (
          <>
            {!booking && (
              <div className="absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-black/85 via-black/50 to-transparent" />
            )}
            <div className="relative self-start rounded-2xl bg-white px-4 py-3 shadow-lg shadow-black/20">
              <img src="/pasopkan_logo.png" alt="Pasopkan" className="h-15 w-auto" />
            </div>
          </>
        )}
        {booking ? (
          <div className="relative mt-auto w-full max-w-md rounded-2xl bg-white p-5 shadow-lg shadow-black/20">
            <p className="text-sm font-bold text-adv-orange-deep">{youAreBooking}</p>
            <p className="mt-1 line-clamp-3 text-xl font-bold leading-snug">{booking.title}</p>
            {booking.when && <p className="mt-1 text-sm leading-6 text-slate-600">{booking.when}</p>}
          </div>
        ) : (
          picture.showText && (
            <p className="relative max-w-xl text-balance text-4xl font-bold leading-snug text-white">{sentence}</p>
          )
        )}
      </aside>
    );
  }

  return (
    <aside className={`${base} items-center justify-center gap-14 px-12 py-16`}>
      <Confetti paper={PAPER} size="h-2 w-4" />
      {picture && (
        <>
          <div className="relative w-75 -rotate-5 rounded-3xl bg-white px-6 pb-6 pt-7 text-center shadow-2xl shadow-orange-950/30">
            <img src="/pasopkan_logo.png" alt="Pasopkan" className="mx-auto h-23 w-auto" />
            <div className="relative -mx-6 my-5 border-t-2 border-dashed border-orange-200">
              <span className="absolute -left-3.5 -top-3.5 h-7 w-7 rounded-full bg-[#FF6A13]" />
              <span className="absolute -right-3.5 -top-3.5 h-7 w-7 rounded-full bg-[#FF6A13]" />
            </div>
            {booking ? (
              <>
                <p className="text-sm font-bold text-adv-orange-deep">{youAreBooking}</p>
                <p className="mt-1.5 line-clamp-3 text-xl font-bold leading-snug">{booking.title}</p>
                {booking.when && <p className="mt-1.5 text-sm leading-6 text-slate-600">{booking.when}</p>}
              </>
            ) : (
              <>
                <QRCodeSVG value={SITE_ORIGIN} size={128} className="mx-auto" aria-hidden="true" />
                <p className="mt-4 font-bold">{lo ? "ປີ້ຂອງທ່ານ ຢູ່ໃນໂທລະສັບ" : "Your ticket, on your phone"}</p>
              </>
            )}
          </div>
          <p className="relative max-w-md text-balance text-center text-2xl font-bold leading-normal">
            {LOGIN_SENTENCE[lang]}
          </p>
        </>
      )}
    </aside>
  );
}
