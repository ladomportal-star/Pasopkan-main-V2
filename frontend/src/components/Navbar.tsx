import { useState, useRef, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import {
  Ticket,
  User,
  Plus,
  Search,
  X,
  Globe,
  Lightbulb,
  Mountain,
  PartyPopper,
  Bell,
  ChevronRight,
  AlertCircle,
  CheckCheck,
  ArrowRight,
  RotateCcw,
  Clock,
} from "lucide-react";
import Logo from "./Logo";
import SearchModal from "./SearchModal";
import { useLanguage } from "../context/LanguageContext";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import { useNotifications, timeAgo } from "../context/NotificationsContext";
import type { AppNotification } from "../types";
import { notificationStyle, formatNotificationTime } from "../lib/notificationStyle";
import { PWAInstallButton } from "./PWAInstallButton";

const translations = {
  en: {
    concerts: "Concerts",
    sports: "Adventure and Tour",
    workshop: "Workshops",
    festivals: "Festivals",
    voucher: "Voucher and Booking",
    createEvent: "Create Event",
    search: "Search destinations...",
    myTickets: "My Tickets",
    account: "Account",
    admin: "PskAdmin",
    switchLanguage: "Language",
    toggleTheme: "Appearance",
    notifications: "Notifications",
    noNotifications: "No new notifications",
    markAsRead: "Mark all as read",
    notificationDetails: "Notification Details",
    close: "Close",
    upcomingEvent: "Upcoming Event",
    noted: "Noted",
  },
  lo: {
    concerts: "ຄອນເສີດ",
    sports: "ການຜະຈົນໄພ ແລະ ທ່ອງທ່ຽວ",
    workshop: "ເວີກຊອບ",
    festivals: "ເທດສະການ",
    voucher: "Voucher ແລະ ການຈອງ",
    createEvent: "ສ້າງກິດຈະກຳ",
    search: "ຄົ້ນຫາ...",
    myTickets: "ປີ້ຂອງຂ້ອຍ",
    account: "ບັນຊີ",
    admin: "PskAdmin",
    switchLanguage: "ພາສາ",
    toggleTheme: "ໂໝດສະແດງຜົນ",
    notifications: "ການແຈ້ງເຕືອນ",
    noNotifications: "ບໍ່ມີການແແຈ້ງເຕືອນໃໝ່",
    markAsRead: "ໝາຍວ່າອ່ານແລ້ວທັງໝົດ",
    notificationDetails: "ລາຍລະອຽດການແຈ້ງເຕືອນ",
    close: "ປິດ",
    upcomingEvent: "ກິດຈະກຳໃໝ່",
    noted: "ບັນທຶກແລ້ວ",
  },
};

export default function Navbar() {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [selectedNotif, setSelectedNotif] = useState<AppNotification | null>(
    null,
  );
  const [fullscreenImage, setFullscreenImage] = useState<string | null>(null);
  const { notifications, unreadCount, loading, markRead, markAllRead, refresh, error } =
    useNotifications();
  const notificationRef = useRef<HTMLDivElement>(null);
  const detailCloseRef = useRef<HTMLButtonElement>(null);

  const hasUnread = unreadCount > 0;
  const { lang, toggleLanguage } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { isAuthenticated, token, user, loginWithGoogle } = useAuth();

  const navigate = useNavigate();
  const handleCreateEventClick = () => {
    if (!isAuthenticated || !token) {
      navigate("/login");
      return;
    }
    navigate("/create?new=1");
  };

  const t = translations[lang];

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        notificationRef.current &&
        !notificationRef.current.contains(event.target as Node)
      ) {
        setIsNotificationsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Escape closes the detail view first, then the panel.
  useEffect(() => {
    if (!isNotificationsOpen && !selectedNotif) return;
    function handleKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (selectedNotif) setSelectedNotif(null);
      else setIsNotificationsOpen(false);
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [isNotificationsOpen, selectedNotif]);

  // Move keyboard focus into the detail view when it opens.
  useEffect(() => {
    if (selectedNotif) detailCloseRef.current?.focus();
  }, [selectedNotif]);

  const markAllAsRead = () => {
    void markAllRead();
  };

  const handleNotifClick = (notif: AppNotification) => {
    setSelectedNotif(notif);
    if (notif.isUnread) void markRead(notif.id);
    setIsNotificationsOpen(false); // Close dropdown when opening detail
  };

  return (
    <>
      <nav className="fixed top-0 z-[60] w-full bg-white/95 backdrop-blur-md shadow-sm border-b border-gray-100">
        <div className="mx-auto flex h-16 sm:h-[72px] lg:h-20 max-w-7xl items-center justify-between gap-4 px-4 sm:px-8 lg:px-12">
          {/* Brand/Logo Section: on wide screens, logo | categories | actions, evenly spaced. */}
          <div className="flex min-w-0 items-center">
            <Link to="/" className="flex items-center shrink-0">
              <img
                src="/pasopkan_logo.png"
                alt="Pasopkan Logo"
                className="h-9 sm:h-11 lg:h-12 w-auto object-contain transition-transform duration-300 hover:scale-105"
                referrerPolicy="no-referrer"
              />
            </Link>
          </div>

          {/* Desktop Navigation, between the logo and the actions */}
          <div className="hidden xl:flex shrink-0 items-center gap-10 text-[15px] font-semibold text-adv-slate/80 whitespace-nowrap">
              <Link
                to="/category/workshop"
                className="py-2 hover:text-adv-orange transition-colors"
              >
                {t.workshop}
              </Link>
              <Link
                to="/category/sports"
                className="py-2 hover:text-adv-orange transition-colors"
              >
                {t.sports}
              </Link>
              <Link
                to="/category/festival"
                className="py-2 hover:text-adv-orange transition-colors"
              >
                {t.festivals}
              </Link>
              <Link
                to="/category/voucher"
                className="py-2 hover:text-adv-orange transition-colors"
              >
                {t.voucher}
              </Link>
          </div>

          {/* Action Center */}
          <div className="flex shrink-0 items-center justify-end gap-1 sm:gap-2">
            {/* Search: an icon on every screen size (the wide desktop bar was removed). */}
            <button
              type="button"
              onClick={() => setIsSearchOpen(true)}
              className="flex h-10 w-10 items-center justify-center text-adv-slate hover:text-adv-orange transition-all rounded-full hover:bg-gray-50 cursor-pointer"
              title={t.search}
              aria-label={t.search}
            >
              <Search className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-1 sm:gap-2">
              <PWAInstallButton variant="nav" />

              {/* Language switch: shows the current language, tap to change. */}
              <button
                type="button"
                onClick={toggleLanguage}
                className="flex h-10 items-center gap-1.5 min-w-10 justify-center px-2.5 rounded-full text-adv-slate hover:text-adv-orange hover:bg-gray-50 transition-all text-sm font-bold cursor-pointer"
                aria-label={lang === "lo" ? "ປ່ຽນພາສາ (Change language)" : "Change language (ປ່ຽນພາສາ)"}
                title={lang === "lo" ? "Switch to English" : "ປ່ຽນເປັນພາສາລາວ"}
              >
                <Globe className="w-5 h-5" />
                <span>{lang === "lo" ? "ລາວ" : "EN"}</span>
              </button>

              <Link
                to={isAuthenticated ? "/dashboard" : "/login"}
                className="hidden md:flex h-10 w-10 items-center justify-center rounded-full text-adv-slate hover:text-adv-orange hover:bg-gray-50 transition-all"
                title={t.myTickets}
                aria-label={t.myTickets}
              >
                <Ticket className="w-5 h-5" />
              </Link>

              {/* Notification bell and panel */}
              <div className="relative" ref={notificationRef}>
                <button
                  type="button"
                  onClick={() => {
                    if (!isAuthenticated || !token) {
                      navigate('/login');
                      return;
                    }
                    const willOpen = !isNotificationsOpen;
                    setIsNotificationsOpen(willOpen);
                    if (willOpen) void refresh();
                  }}
                  className={`flex h-10 w-10 items-center justify-center transition-all relative rounded-full cursor-pointer ${
                    isNotificationsOpen
                      ? "bg-orange-50 text-adv-orange"
                      : "text-adv-slate hover:text-adv-orange hover:bg-gray-50"
                  }`}
                  title={t.notifications}
                  aria-label={t.notifications}
                  aria-haspopup="true"
                  aria-expanded={isNotificationsOpen}
                >
                  <Bell className="w-5 h-5" />
                  {hasUnread && (
                    <span className="absolute top-1 right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-adv-orange text-white text-[10px] font-bold leading-[18px] text-center ring-2 ring-white">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  )}
                </button>

                <AnimatePresence>
                  {isNotificationsOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.97 }}
                      transition={{ duration: 0.16, ease: "easeOut" }}
                      style={{ transformOrigin: "top right" }}
                      className="absolute right-0 mt-2.5 w-[calc(100vw-2rem)] max-w-[400px] bg-white rounded-2xl shadow-2xl shadow-black/10 ring-1 ring-black/5 z-50 overflow-hidden flex flex-col"
                    >
                      {/* Header */}
                      <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <h3 className="font-bold text-base text-adv-slate truncate">
                            {t.notifications}
                          </h3>
                          {hasUnread && (
                            <span className="shrink-0 rounded-full bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-adv-orange">
                              {lang === "lo" ? `${unreadCount} ໃໝ່` : `${unreadCount} new`}
                            </span>
                          )}
                        </div>
                        {hasUnread && (
                          <button
                            type="button"
                            onClick={markAllAsRead}
                            className="shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold text-gray-500 hover:text-adv-orange hover:bg-orange-50 transition-colors cursor-pointer"
                          >
                            <CheckCheck className="w-3.5 h-3.5" />
                            {t.markAsRead}
                          </button>
                        )}
                      </div>

                      {/* List */}
                      <div className="max-h-[min(440px,calc(100vh-220px))] overflow-y-auto overscroll-contain border-t border-gray-100 [scrollbar-width:thin] [scrollbar-color:#CBD5E1_transparent]">
                        {notifications.length === 0 && loading ? (
                          <div className="p-2" aria-busy="true">
                            {[0, 1, 2].map((i) => (
                              <div key={i} className="flex items-start gap-3 p-2.5 animate-pulse">
                                <div className="w-10 h-10 rounded-xl bg-gray-100 shrink-0" />
                                <div className="flex-1 space-y-2 py-1">
                                  <div className="h-3 w-2/5 rounded bg-gray-100" />
                                  <div className="h-3 w-4/5 rounded bg-gray-100" />
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : notifications.length === 0 ? (
                          <div className="py-10 px-6 flex flex-col items-center text-center">
                            <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-3 ${error ? "bg-red-50 text-red-500" : "bg-orange-50 text-adv-orange"}`}>
                              {error ? <AlertCircle className="w-6 h-6" /> : <Bell className="w-6 h-6" />}
                            </div>
                            <p className="text-sm font-bold text-adv-slate">
                              {error
                                ? (lang === "lo" ? "ໂຫຼດການແຈ້ງເຕືອນບໍ່ສຳເລັດ" : "Could not load notifications")
                                : (lang === "lo" ? "ທ່ານອ່ານຄົບໝົດແລ້ວ" : "You're all caught up")}
                            </p>
                            <p className="mt-1 text-xs text-gray-500 max-w-[240px] leading-relaxed">
                              {error
                                ? (lang === "lo" ? "ກວດກາການເຊື່ອມຕໍ່ອິນເຕີເນັດ ແລ້ວລອງໃໝ່." : "Check your internet connection and try again.")
                                : (lang === "lo" ? "ການຢືນຢັນປີ້, ການຄືນເງິນ ແລະ ຂ່າວກິດຈະກຳຂອງທ່ານຈະສະແດງຢູ່ນີ້." : "Ticket confirmations, refunds and event updates will appear here.")}
                            </p>
                            {error && (
                              <button
                                type="button"
                                onClick={() => void refresh()}
                                className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-gray-200 px-4 py-2 text-xs font-bold text-adv-slate hover:border-adv-orange hover:text-adv-orange transition-colors cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                {lang === "lo" ? "ລອງໃໝ່" : "Try again"}
                              </button>
                            )}
                          </div>
                        ) : (
                          <ul className="p-1.5">
                            {notifications.map((notif) => {
                              const style = notificationStyle(notif, lang);
                              const NotifIcon = style.icon;
                              return (
                                <li key={notif.id}>
                                  <button
                                    type="button"
                                    data-notif-row
                                    onClick={() => handleNotifClick(notif)}
                                    className={`group relative w-full text-left flex items-start gap-3 rounded-xl p-2.5 pr-7 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-adv-orange/40 ${
                                      notif.isUnread ? "bg-orange-50/50 hover:bg-orange-50" : "hover:bg-gray-50"
                                    }`}
                                  >
                                    <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${style.tile}`}>
                                      <NotifIcon className="w-[18px] h-[18px]" />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                      <p className={`text-sm leading-snug truncate ${notif.isUnread ? "font-bold text-adv-slate" : "font-semibold text-gray-600"}`}>
                                        {lang === "lo" && notif.titleLo ? notif.titleLo : notif.title}
                                      </p>
                                      <p className={`text-xs line-clamp-2 mt-0.5 leading-relaxed ${notif.isUnread ? "text-gray-600" : "text-gray-500"}`}>
                                        {lang === "lo" && notif.messageLo ? notif.messageLo : notif.message}
                                      </p>
                                      <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-gray-400">
                                        <span className={`font-semibold ${style.labelColor}`}>{style.label}</span>
                                        <span aria-hidden="true">·</span>
                                        <span>{timeAgo(notif.createdAt, lang)}</span>
                                      </p>
                                    </div>
                                    {notif.isUnread ? (
                                      <span className="absolute right-3 top-4 w-2 h-2 rounded-full bg-adv-orange" aria-label={lang === "lo" ? "ຍັງບໍ່ໄດ້ອ່ານ" : "Unread"} />
                                    ) : (
                                      <ChevronRight className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                                    )}
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>

                      {/* Footer */}
                      <Link
                        to="/notifications"
                        onClick={() => setIsNotificationsOpen(false)}
                        className="flex items-center justify-center gap-1.5 border-t border-gray-100 py-3 text-sm font-bold text-adv-orange hover:bg-orange-50/60 transition-colors"
                      >
                        {lang === "lo" ? "ເບິ່ງການແຈ້ງເຕືອນທັງໝົດ" : "See all notifications"}
                        <ArrowRight className="w-4 h-4" />
                      </Link>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <Link
                to={isAuthenticated ? "/account" : "/login"}
                className="hidden sm:flex h-10 w-10 items-center justify-center rounded-full text-adv-slate hover:text-adv-orange hover:bg-gray-50 transition-all"
                title={t.account}
                aria-label={t.account}
              >
                <User className="w-5 h-5" />
              </Link>
            </div>

            {/* Main action, last on the right from tablet width up. */}
            <button
              type="button"
              onClick={handleCreateEventClick}
              className="hidden md:inline-flex h-10 items-center gap-1.5 rounded-full bg-adv-orange px-4 text-sm font-bold text-white shadow-sm shadow-orange-500/20 hover:bg-orange-600 transition-colors whitespace-nowrap cursor-pointer ml-1"
            >
              <Plus className="w-4 h-4" />
              {t.createEvent}
            </button>
          </div>
        </div>
      </nav>
      <SearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
      />
      {/* Notification detail */}
      <AnimatePresence>
        {selectedNotif && (() => {
          const style = notificationStyle(selectedNotif, lang);
          const DetailIcon = style.icon;
          const detailTitle = lang === "lo" && selectedNotif.titleLo ? selectedNotif.titleLo : selectedNotif.title;
          const detailMessage = lang === "lo" && selectedNotif.messageLo ? selectedNotif.messageLo : selectedNotif.message;
          // Skip what the title or message already says.
          const showLabel = !detailTitle.toLowerCase().includes(style.label.toLowerCase());
          const reason = selectedNotif.rejectionReason?.trim();
          const showReason = !!reason && !detailMessage.includes(reason);
          return (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setSelectedNotif(null)}
                className="fixed inset-0 bg-black/30 backdrop-blur-[2px] z-[100]"
              />
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-labelledby="notif-detail-title"
                initial={{ x: "100%" }}
                animate={{ x: 0 }}
                exit={{ x: "100%" }}
                transition={{ type: "spring", damping: 30, stiffness: 260 }}
                className="fixed right-0 top-0 bottom-0 w-full max-w-md bg-white shadow-2xl z-[110] flex flex-col"
              >
                <div className="flex items-center justify-between gap-3 px-5 h-16 border-b border-gray-100 shrink-0">
                  <h2 className="font-bold text-base text-adv-slate">{t.notificationDetails}</h2>
                  <button
                    type="button"
                    ref={detailCloseRef}
                    onClick={() => setSelectedNotif(null)}
                    aria-label={t.close}
                    className="w-10 h-10 -mr-2 flex items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-adv-slate transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-adv-orange/40"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-6">
                  <div className="flex items-start gap-4">
                    <div className={`w-14 h-14 rounded-2xl border flex items-center justify-center shrink-0 ${style.tile}`}>
                      <DetailIcon className="w-7 h-7" />
                    </div>
                    <div className="min-w-0 pt-1">
                      {showLabel && (
                        <span className={`block mb-0.5 text-xs font-bold ${style.labelColor}`}>{style.label}</span>
                      )}
                      <h3 id="notif-detail-title" className="text-xl font-bold text-adv-slate leading-snug break-words">
                        {detailTitle}
                      </h3>
                      <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-gray-500">
                        <Clock className="w-3.5 h-3.5" />
                        <time dateTime={selectedNotif.createdAt}>
                          {formatNotificationTime(selectedNotif.createdAt, lang)}
                        </time>
                        <span aria-hidden="true">·</span>
                        <span>{timeAgo(selectedNotif.createdAt, lang)}</span>
                      </p>
                    </div>
                  </div>

                  <p className="mt-6 text-[15px] leading-relaxed text-gray-700 whitespace-pre-line break-words">
                    {detailMessage}
                  </p>

                  {showReason && (
                    <div className="mt-5 p-4 bg-red-50 rounded-2xl border border-red-100 flex items-start gap-3">
                      <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold text-red-800">
                          {lang === "lo" ? "ເຫດຜົນ" : "Reason"}
                        </h4>
                        <p className="text-sm text-red-700 mt-1 leading-relaxed break-words">
                          {reason}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                <div className="shrink-0 border-t border-gray-100 p-4 sm:px-6 flex flex-col-reverse sm:flex-row gap-2.5 pb-[max(1rem,env(safe-area-inset-bottom))]">
                  <button
                    type="button"
                    onClick={() => setSelectedNotif(null)}
                    className={`h-12 rounded-xl font-bold text-sm transition-colors cursor-pointer ${
                      style.action
                        ? "sm:flex-1 border border-gray-200 text-adv-slate hover:bg-gray-50"
                        : "flex-1 bg-adv-slate text-white hover:bg-black"
                    }`}
                  >
                    {t.close}
                  </button>
                  {style.action && (
                    <Link
                      to={style.action.to}
                      onClick={() => setSelectedNotif(null)}
                      className="sm:flex-[1.4] h-12 inline-flex items-center justify-center gap-1.5 rounded-xl bg-adv-orange px-4 text-sm font-bold text-white hover:bg-orange-600 transition-colors shadow-sm shadow-orange-500/20"
                    >
                      {style.action.label}
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  )}
                </div>
              </motion.div>
            </>
          );
        })()}
      </AnimatePresence>

      {/* Fullscreen Image Overlay */}
      <AnimatePresence>
        {fullscreenImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[200] bg-black/95 flex items-center justify-center p-4 sm:p-10 overflow-y-auto"
            onClick={() => setFullscreenImage(null)}
          >
            <motion.button
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.8, opacity: 0 }}
              className="absolute top-6 right-6 w-12 h-12 flex items-center justify-center bg-white/10 hover:bg-white/20 rounded-full transition-colors text-white"
              onClick={() => setFullscreenImage(null)}
            >
              <X className="w-6 h-6" />
            </motion.button>

            <motion.img
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              src={fullscreenImage}
              alt="Fullscreen attachment"
              className="max-w-full max-h-full object-contain rounded-xl shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

const categories_list = [
  { id: "workshop", label: "Workshops", icon: Lightbulb },
  { id: "sports", label: "Adventure and Tour", icon: Mountain },
  { id: "festival", label: "Festivals", icon: PartyPopper },
  { id: "voucher", label: "Voucher and Booking", icon: Ticket },
];
