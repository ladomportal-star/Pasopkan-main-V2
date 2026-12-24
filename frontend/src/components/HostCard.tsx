import { useState } from "react";
import { Facebook, Globe, Instagram, MessageCircle, Music2, ShieldCheck } from "lucide-react";
import type { LaoEvent } from "../data/events";
import { smallImage } from "../lib/media";

type Lang = "en" | "lo" | string;

const tr = (lang: Lang, en: string, lo: string) => (lang === "en" ? en : lo);

const withScheme = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);

/** Organizer links as buttons; handles like "@name" become profile links. */
function hostLinks(links: Record<string, string> = {}) {
  const handle = (v: string) => v.trim().replace(/^@/, "");
  const out: { key: string; label: string; href: string; icon: typeof Globe; tone: string }[] = [];
  const add = (
    key: string,
    label: string,
    icon: typeof Globe,
    tone: string,
    toUrl: (v: string) => string,
  ) => {
    const value = links[key]?.trim();
    if (value) out.push({ key, label, icon, tone, href: toUrl(value) });
  };
  add("facebook", "Facebook", Facebook, "text-[#1877F2] bg-[#1877F2]/10", (v) =>
    /[./]/.test(v) ? withScheme(v) : `https://facebook.com/${handle(v)}`,
  );
  add("instagram", "Instagram", Instagram, "text-[#E1306C] bg-[#E1306C]/10", (v) =>
    /[./]/.test(v) ? withScheme(v) : `https://instagram.com/${handle(v)}`,
  );
  add("tiktok", "TikTok", Music2, "text-slate-900 bg-slate-900/10", (v) =>
    /[./]/.test(v) ? withScheme(v) : `https://www.tiktok.com/@${handle(v)}`,
  );
  add("whatsapp", "WhatsApp", MessageCircle, "text-[#25D366] bg-[#25D366]/10", (v) =>
    /^https?:/i.test(v) ? v : `https://wa.me/${v.replace(/\D/g, "").replace(/^0/, "856")}`,
  );
  add("website", "Website", Globe, "text-adv-orange bg-adv-orange/10", withScheme);
  return out;
}

const isImage = (src?: string) =>
  Boolean(src && (src.startsWith("data:") || src.startsWith("http") || src.startsWith("/")));

/** "About the host" card on the event page. */
export default function HostCard({
  event,
  lang,
  className = "",
}: {
  event: LaoEvent;
  lang: Lang;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const name = event.organizer || tr(lang, "Pasopkan Partner", "ພັນທະມິດ Pasopkan");
  const bio = (event.organizerInfo || event.organizerBio || "").trim();
  const longBio = bio.length > 220 || bio.split("\n").length > 4;
  const links = hostLinks(event.organizerSocialLinks);

  return (
    <section
      className={`bg-white rounded-2xl border border-gray-200/70 shadow-sm overflow-hidden ${className}`}
      aria-label={tr(lang, "About the host", "ກ່ຽວກັບຜູ້ຈັດງານ")}
    >
      <div className="h-14 bg-gradient-to-r from-orange-50 via-amber-50 to-orange-50" />
      <div className="px-5 pb-5 -mt-8">
        <div className="flex items-end gap-3.5">
          <div className="w-16 h-16 rounded-2xl ring-4 ring-white bg-white shadow-md overflow-hidden shrink-0">
            {isImage(event.organizerLogo) ? (
              <img
                src={smallImage(event.organizerLogo)}
                alt={name}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-adv-orange to-amber-500 flex items-center justify-center text-white text-xl font-black">
                {name.charAt(0).toUpperCase()}
              </div>
            )}
          </div>
          <div className="min-w-0 pb-0.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
              {tr(lang, "Hosted by", "ຈັດໂດຍ")}
            </p>
            <div className="flex items-center gap-1.5 min-w-0">
              <h3 className="font-extrabold text-adv-slate text-base leading-tight truncate">
                {name}
              </h3>
              <ShieldCheck
                className="w-4 h-4 text-emerald-500 shrink-0"
                aria-label={tr(lang, "Verified organizer", "ຜູ້ຈັດງານຢືນຢັນແລ້ວ")}
              />
            </div>
          </div>
        </div>

        {bio && (
          <div className="mt-4">
            <p
              className={`text-sm text-gray-600 leading-relaxed whitespace-pre-line ${
                longBio && !expanded ? "line-clamp-4" : ""
              }`}
            >
              {bio}
            </p>
            {longBio && (
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="mt-1.5 text-xs font-bold text-adv-orange hover:underline"
              >
                {expanded ? tr(lang, "Show less", "ສະແດງໜ້ອຍລົງ") : tr(lang, "Read more", "ອ່ານຕໍ່")}
              </button>
            )}
          </div>
        )}

        {links.length > 0 && (
          <div className="mt-4 pt-4 border-t border-gray-100 flex flex-wrap gap-2">
            {links.map(({ key, label, href, icon: Icon, tone }) => (
              <a
                key={key}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-full border border-gray-200 bg-white hover:border-gray-300 hover:shadow-sm text-xs font-semibold text-gray-700 transition"
              >
                <span className={`w-6 h-6 rounded-full flex items-center justify-center ${tone}`}>
                  <Icon className="w-3.5 h-3.5" />
                </span>
                {label}
              </a>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
