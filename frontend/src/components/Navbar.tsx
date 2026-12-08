import { useState, useRef, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import {
  Ticket,
  User,
  Plus,
  Search,
  Shield,
  Moon,
  Sun,
  Menu,
  X,
  Compass,
  Globe,
  Activity,
  MapPin,
  Zap,
  Lightbulb,
  Mountain,
  PartyPopper,
  Bell,
  Calendar,
  Info,
  Star,
  ChevronRight,
  ArrowLeft,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";
import Logo from "./Logo";
import SearchModal from "./SearchModal";
import { useLanguage } from "../context/LanguageContext";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import { useNotifications, timeAgo } from "../context/NotificationsContext";
import type { AppNotification } from "../types";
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

function getNavbarNotifIcon(
  notif: any,
): React.ComponentType<{ className?: string }> {
  if (typeof notif?.icon === "function") {
    return notif.icon;
  }
  if (
    notif?.icon &&
    typeof notif.icon === "object" &&
    (notif.icon.$$typeof || notif.icon.render)
  ) {
    return notif.icon;
  }
  const status = notif?.status;
  const type = notif?.type;
  if (status === "approved" || type === "verified") return ShieldCheck;
  if (status === "rejected") return AlertCircle;
  if (type === "upcomingEvent") return Calendar;
  if (type === "ticket") return Ticket;
  if (type === "promo") return Star;
  if (type === "noted") return Info;
  if (type === "system") return AlertCircle;
  return Bell;
}

export default function Navbar() {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [selectedNotif, setSelectedNotif] = useState<AppNotification | null>(
    null,
  );
  const [fullscreenImage, setFullscreenImage] = useState<string | null>(null);
  const { notifications, unreadCount, markRead, markAllRead, refresh, error } =
    useNotifications();
  const notificationRef = useRef<HTMLDivElement>(null);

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

              {/* Notification Bell with Dropdown */}
              <div className="relative" ref={notificationRef}>
                <button
                  onClick={() => {
                    if (!isAuthenticated || !token) {
                      navigate('/login');
                      return;
                    }
                    const willOpen = !isNotificationsOpen;
                    setIsNotificationsOpen(willOpen);
                    if (willOpen) void refresh();
                  }}
                  className="flex h-10 w-10 items-center justify-center text-adv-slate hover:text-adv-orange transition-all relative rounded-full hover:bg-gray-50 cursor-pointer"
                  title={t.notifications}
                  aria-label={t.notifications}
                >
                  <Bell className="w-5 h-5" />
                  {hasUnread && (
                    <span className="absolute top-2 right-2 w-2.5 h-2.5 bg-adv-orange rounded-full ring-2 ring-white animate-pulse" />
                  )}
                </button>

                {/* Notifications Dropdown */}
                <AnimatePresence>
                  {isNotificationsOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 10, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 10, scale: 0.95 }}
                      transition={{ duration: 0.15 }}
                      className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-xl border border-gray-100 py-3 z-50 overflow-hidden"
                    >
                      <div className="flex items-center justify-between px-4 pb-2 border-b border-gray-100">
                        <div className="flex items-center gap-2">
                          <Bell className="w-4 h-4 text-adv-orange" />
                          <h3 className="font-bold text-sm text-adv-slate">
                            {t.notifications}
                          </h3>
                        </div>
                        {hasUnread && (
                          <button
                            onClick={markAllAsRead}
                            className="text-xs font-bold text-adv-orange hover:text-orange-600 transition-colors"
                          >
                            {t.markAsRead}
                          </button>
                        )}
                      </div>

                      <div
                        className={`overflow-y-auto overscroll-contain divide-y divide-gray-50 [scrollbar-width:thin] [scrollbar-color:#CBD5E1_transparent] ${
                          notifications.length > 4
                            ? "max-h-[295px]"
                            : "max-h-none"
                        }`}
                      >
                        {notifications.length === 0 ? (
                          <div className="py-8 px-4 flex flex-col items-center justify-center text-center">
                            <div className="w-11 h-11 rounded-2xl bg-orange-50 border border-orange-100 flex items-center justify-center text-adv-orange mb-2.5 shadow-sm">
                              <Bell className="w-5 h-5 text-adv-orange" />
                            </div>
                            <p className="text-xs font-bold text-adv-slate mb-0.5">
                              {error
                                ? (lang === "lo" ? "ໂຫຼດການແຈ້ງເຕືອນບໍ່ສຳເລັດ" : "Could not load notifications")
                                : (lang === "lo" ? "ຍັງບໍ່ມີການແຈ້ງເຕືອນໃໝ່" : "No new notifications")}
                            </p>
                            <p className="text-xs text-gray-400">
                              {error
                                ? (lang === "lo" ? "ກວດກາການເຊື່ອມຕໍ່ ແລ້ວເປີດແຖບນີ້ອີກຄັ້ງ" : "Check your connection and reopen this panel to retry")
                                : t.noNotifications}
                            </p>
                          </div>
                        ) : (
                          notifications.map((notif) => {
                            const NotifIcon = getNavbarNotifIcon(notif);
                            return (
                              <div
                                key={notif.id}
                                onClick={() => handleNotifClick(notif)}
                                className={`p-3 hover:bg-gray-50 cursor-pointer transition-colors flex items-start gap-3 ${
                                  notif.isUnread ? "bg-orange-50/30" : ""
                                }`}
                              >
                                <div className="w-8 h-8 rounded-xl bg-orange-100/60 text-adv-orange flex items-center justify-center shrink-0 mt-0.5">
                                  <NotifIcon className="w-4 h-4" />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center justify-between gap-1">
                                    <p className="text-xs font-bold text-adv-slate truncate">
                                      {lang === "lo" && notif.titleLo
                                        ? notif.titleLo
                                        : notif.title}
                                    </p>
                                    {notif.isUnread && (
                                      <span className="w-1.5 h-1.5 rounded-full bg-adv-orange shrink-0" />
                                    )}
                                  </div>
                                  <p className="text-xs text-gray-500 line-clamp-2 mt-0.5 leading-relaxed">
                                    {lang === "lo" && notif.messageLo
                                      ? notif.messageLo
                                      : notif.message}
                                  </p>
                                  <span className="text-xs text-gray-400 font-medium mt-1 block">
                                    {timeAgo(notif.createdAt, lang)}
                                  </span>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>

                      <div className="px-3 py-2 border-t border-gray-100 flex items-center justify-between bg-gray-50/70">
                        <Link
                          to="/notifications"
                          onClick={() => setIsNotificationsOpen(false)}
                          className="text-xs font-bold text-gray-500 hover:text-adv-orange transition-colors px-1 py-0.5"
                        >
                          {lang === "lo" ? "ເບິ່ງທັງໝົດ" : "View All"}
                        </Link>
                      </div>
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
      {/* Notification Detail Slide-over */}
      <AnimatePresence>
        {selectedNotif && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedNotif(null)}
              className="fixed inset-0 bg-adv-slate/20 backdrop-blur-sm z-[100]"
            />

            {/* Panel */}
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="fixed right-0 top-0 bottom-0 w-full max-w-md bg-white shadow-2xl z-[110] flex flex-col"
            >
              <div className="p-6 border-b border-gray-100 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setSelectedNotif(null)}
                    className="p-2 hover:bg-gray-100 rounded-xl transition-colors"
                  >
                    <ArrowLeft className="w-5 h-5 text-adv-slate" />
                  </button>
                  <h2 className="font-bold text-lg text-adv-slate">
                    {t.notificationDetails}
                  </h2>
                </div>
                <button
                  onClick={() => setSelectedNotif(null)}
                  className="w-10 h-10 flex items-center justify-center hover:bg-gray-100 rounded-full transition-colors"
                >
                  <X className="w-5 h-5 text-gray-400" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-8">
                <div
                  className={`w-16 h-16 rounded-[2rem] flex items-center justify-center mb-8 ${
                    selectedNotif.type === "upcomingEvent"
                      ? "bg-blue-50 text-blue-500"
                      : selectedNotif.type === "verified" ||
                          selectedNotif.status === "approved"
                        ? "bg-emerald-50 text-emerald-600"
                        : selectedNotif.status === "rejected"
                          ? "bg-red-50 text-red-600"
                          : "bg-orange-50 text-adv-orange"
                  }`}
                >
                  {(() => {
                    const ModalIcon = getNavbarNotifIcon(selectedNotif);
                    return <ModalIcon className="w-8 h-8" />;
                  })()}
                </div>

                <div className="space-y-6">
                  <div>
                    <span className="text-xs font-black uppercase tracking-widest text-adv-orange mb-2 block">
                      {selectedNotif.status === "approved" ||
                      selectedNotif.type === "verified"
                        ? lang === "lo"
                          ? "ກິດຈະກຳໄດ້ຮັບອະນຸມັດ"
                          : "Event Approved"
                        : selectedNotif.status === "rejected"
                          ? lang === "lo"
                            ? "ກິດຈະກຳຖືກປະຕິເສດ"
                            : "Event Rejected"
                          : selectedNotif.type === "upcomingEvent"
                            ? t.upcomingEvent
                            : t.noted}
                    </span>
                    <h3 className="text-2xl font-bold text-adv-slate leading-tight font-display">
                      {lang === "lo" && selectedNotif.titleLo
                        ? selectedNotif.titleLo
                        : selectedNotif.title}
                    </h3>
                    <p className="text-sm text-gray-400 font-medium mt-2">
                      {timeAgo(selectedNotif.createdAt, lang)}
                    </p>
                  </div>

                  <div className="p-6 bg-gray-50 rounded-3xl border border-gray-100">
                    <p className="text-adv-slate leading-relaxed font-medium">
                      {lang === "lo" && selectedNotif.messageLo
                        ? selectedNotif.messageLo
                        : selectedNotif.message}
                    </p>
                  </div>

                  {selectedNotif.rejectionReason && (
                    <div className="p-4 bg-red-50 rounded-2xl border border-red-100 flex items-start gap-3">
                      <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
                      <div>
                        <h5 className="text-xs font-bold text-red-800 uppercase tracking-wider">
                          {lang === "lo"
                            ? "ເຫດຜົນການປະຕິເສດ"
                            : "Rejection Reason"}
                        </h5>
                        <p className="text-xs text-red-700 mt-1">
                          {selectedNotif.rejectionReason}
                        </p>
                      </div>
                    </div>
                  )}

                  {selectedNotif.link && (
                    <Link
                      to={selectedNotif.link}
                      onClick={() => setSelectedNotif(null)}
                      className="w-full flex items-center justify-center gap-2 py-3.5 px-4 bg-adv-orange text-white font-bold text-sm rounded-2xl hover:bg-orange-600 transition-colors shadow-sm"
                    >
                      <span>
                        {lang === "lo"
                          ? "ເບິ່ງລາຍລະອຽດໃນບັນຊີ"
                          : "View in Account"}
                      </span>
                      <ChevronRight className="w-4 h-4" />
                    </Link>
                  )}

                  {selectedNotif.type === "upcomingEvent" && (
                    <div className="bg-blue-50/50 p-6 rounded-3xl border border-blue-100 flex items-start gap-4">
                      <div className="w-10 h-10 bg-blue-50 rounded-xl flex items-center justify-center shrink-0">
                        <Calendar className="w-5 h-5 text-blue-500" />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-blue-600 mb-1">
                          Event Preparation
                        </h4>
                        <p className="text-xs text-blue-400 leading-relaxed font-medium">
                          Make sure to check the local weather and have your
                          digital ticket ready for scanning.
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="pt-8">
                    <button
                      onClick={() => setSelectedNotif(null)}
                      className="w-full py-4 bg-adv-slate text-white rounded-2xl font-bold hover:bg-black transition-all shadow-lg shadow-adv-slate/10"
                    >
                      {t.close}
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </>
        )}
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
