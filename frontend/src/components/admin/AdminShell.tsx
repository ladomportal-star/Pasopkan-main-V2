import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LogOut, Menu, X, ExternalLink } from "lucide-react";
import { cx } from "./AdminUI";
import { useLanguage } from "../../context/LanguageContext";
import { tr } from "../../lib/adminI18n";

export type AdminNavItem = {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Items needing attention (pending reviews, refund requests...). */
  count?: number;
};
export type AdminNavGroup = { label?: string; items: AdminNavItem[] };

/**
 * PskAdmin frame: grouped sidebar on desktop, top bar + slide-over menu on
 * phones and tablets. Content scrolls; the sidebar stays put.
 */
export default function AdminShell({
  groups,
  active,
  onSelect,
  account,
  children,
}: {
  groups: AdminNavGroup[];
  active: string;
  onSelect: (id: string) => void;
  account: { name: string; email?: string };
  children: React.ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { lang, toggleLanguage } = useLanguage();
  const activeItem = groups.flatMap((group) => group.items).find((item) => item.id === active);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => event.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const select = (id: string) => {
    onSelect(id);
    setMenuOpen(false);
    window.scrollTo({ top: 0 });
  };

  const languageSwitch = (
    <div role="group" aria-label="Language" className="flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold">
      {(["lo", "en"] as const).map((code) => (
        <button
          key={code}
          type="button"
          onClick={() => code !== lang && toggleLanguage()}
          aria-pressed={lang === code}
          className={cx(
            "rounded-md px-2.5 py-1 transition-colors",
            lang === code ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800",
          )}
        >
          {code === "lo" ? "ລາວ" : "EN"}
        </button>
      ))}
    </div>
  );

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center gap-2.5 border-b border-slate-100 px-4">
        <img src="/icon.png" alt="" className="h-7 w-7 rounded-md object-contain" />
        <div className="min-w-0 leading-tight">
          <p className="text-sm font-semibold text-slate-900">Pasopkan</p>
          <p className="text-[11px] font-medium text-slate-500">{tr("ລະບົບຜູ້ດູແລ")}</p>
        </div>
        <div className="ml-auto">{languageSwitch}</div>
      </div>
      <nav aria-label="PskAdmin" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {groups.map((group, groupIndex) => (
          <div key={group.label ?? groupIndex}>
            {group.label && (
              <p className="mb-1 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {group.label}
              </p>
            )}
            <ul className="space-y-0.5">
              {group.items.map(({ id, label, icon: Icon, count }) => {
                const isActive = id === active;
                return (
                  <li key={id}>
                    <button
                      type="button"
                      data-admin-tab={id}
                      onClick={() => select(id)}
                      aria-current={isActive ? "page" : undefined}
                      className={cx(
                        "group flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40",
                        isActive
                          ? "bg-orange-50 font-semibold text-orange-700"
                          : "font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                      )}
                    >
                      <Icon
                        className={cx(
                          "h-4 w-4 shrink-0",
                          isActive ? "text-orange-600" : "text-slate-400 group-hover:text-slate-600",
                        )}
                      />
                      <span className="min-w-0 flex-1 truncate">{label}</span>
                      {!!count && count > 0 && (
                        <span
                          className={cx(
                            "min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold tabular-nums leading-5",
                            isActive ? "bg-orange-600 text-white" : "bg-orange-100 text-orange-700",
                          )}
                        >
                          {count > 99 ? "99+" : count}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-slate-100 p-3">
        <div className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-900 text-xs font-semibold text-white">
            {(account.name.trim()[0] || "A").toUpperCase()}
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-sm font-medium text-slate-900">{account.name}</p>
            {account.email && <p className="truncate text-xs text-slate-500">{account.email}</p>}
          </div>
          <Link
            to="/"
            title={tr("ເປີດເວັບໄຊ")}
            aria-label={tr("ເປີດເວັບໄຊ")}
            className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <ExternalLink className="h-4 w-4" />
          </Link>
          <Link
            to="/account"
            title={tr("ອອກຈາກໜ້າຜູ້ດູແລ")}
            aria-label={tr("ອອກຈາກໜ້າຜູ້ດູແລ")}
            className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <LogOut className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </div>
  );

  return (
    <div className="font-admin min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-slate-200 bg-white lg:block">
        {sidebar}
      </aside>

      {/* Phone / tablet top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/95 px-4 pt-[env(safe-area-inset-top,0px)] backdrop-blur lg:hidden">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label={tr("ເປີດເມນູ")}
          aria-expanded={menuOpen}
          className="-ml-1.5 grid h-9 w-9 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"
        >
          <Menu className="h-5 w-5" />
        </button>
        <img src="/icon.png" alt="" className="h-6 w-6 rounded object-contain" />
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900">
          {activeItem?.label ?? "PskAdmin"}
        </p>
        {languageSwitch}
      </header>

      {/* Phone / tablet slide-over menu */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={tr("ເມນູ")}>
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setMenuOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-white shadow-xl">
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label={tr("ປິດເມນູ")}
              className="absolute right-2 top-2.5 grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebar}
          </div>
        </div>
      )}

      <main className="lg:pl-60">
        <div className="mx-auto w-full max-w-[1400px] space-y-5 px-4 py-5 sm:px-6 lg:px-8 lg:py-7">{children}</div>
      </main>
    </div>
  );
}
