/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, Suspense } from 'react';
import { useAppUpdate } from './hooks/useAppUpdate';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { AuthProvider, useAuth } from './context/AuthContext';
import RequireAccount from './components/RequireAccount';
import { LOGIN_RETURN_KEY, safeLoginReturn, takeLoginBooking } from './lib/authAccess';
import { NotificationsProvider } from './context/NotificationsContext';
import Layout from './components/Layout';
import BottomNav from './components/BottomNav';
import { showsBottomNav } from './lib/bottomNav';
import ScrollToTop from './components/ScrollToTop';
import DotsLoader from './components/DotsLoader';
import { ThemeProvider } from './context/ThemeContext';
import { OfflineIndicator } from './components/OfflineIndicator';
import { lazyWithRetry } from './lib/lazyWithRetry';
import { mayDownloadAhead, whenIdle } from './lib/whenIdle';

// High-frequency public pages are bundled statically for instantaneous first paint
import Home from './pages/Home';

// Secondary, account, and admin routes are code-split with automatic retry to keep initial load lightweight
// Home stays in the main bundle (most visits start there); other pages load on demand.
const EventDetails = lazyWithRetry(() => import('./pages/EventDetails'));
const CategoryEvents = lazyWithRetry(() => import('./pages/CategoryEvents'));
const Login = lazyWithRetry(() => import('./pages/Login'));
const Register = lazyWithRetry(() => import('./pages/Register'));
const Checkout = lazyWithRetry(() => import('./pages/Checkout'));
const Dashboard = lazyWithRetry(() => import('./pages/Dashboard'));
const Account = lazyWithRetry(() => import('./pages/Account'));
const EditProfile = lazyWithRetry(() => import('./pages/EditProfile'));
const Notifications = lazyWithRetry(() => import('./pages/Notifications'));
const NotificationSettings = lazyWithRetry(() => import('./pages/NotificationSettings'));
const LanguageSettings = lazyWithRetry(() => import('./pages/LanguageSettings'));
const Security = lazyWithRetry(() => import('./pages/Security'));
const UpdatePassword = lazyWithRetry(() => import('./pages/UpdatePassword'));
const PaymentMethods = lazyWithRetry(() => import('./pages/PaymentMethods'));
const Help = lazyWithRetry(() => import('./pages/Help'));
const PastEvents = lazyWithRetry(() => import('./pages/PastEvents'));
const Contact = lazyWithRetry(() => import('./pages/Contact'));
const About = lazyWithRetry(() => import('./pages/About'));
const Terms = lazyWithRetry(() => import('./pages/Terms'));
const Privacy = lazyWithRetry(() => import('./pages/Privacy'));
const ApprovalCenter = lazyWithRetry(() => import('./pages/ApprovalCenter'));
const StaffScanner = lazyWithRetry(() => import('./pages/StaffScanner'));
const NotFound = lazyWithRetry(() => import('./pages/NotFound'));
const OrganizerCreateGate = lazyWithRetry(() =>
  import('./components/OrganizerPhoneModal').then((m) => ({ default: m.OrganizerCreateGate }))
);

/** The pages people usually open next, so that a tap opens them without waiting. */
function nextPages(path: string, signedIn: boolean) {
  if (path === '/') return [EventDetails, CategoryEvents, ...(signedIn ? [Dashboard] : [])];
  if (path.startsWith('/category/')) return [EventDetails];
  if (path.startsWith('/event/')) return [signedIn ? Checkout : Login];
  if (path === '/checkout') return [Dashboard];
  if (path === '/dashboard') return [EventDetails];
  return [];
}

// A wrapper to animate individual standalone pages
const PageTransition = ({ children }: { children: React.ReactNode }) => (
  <motion.div
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0, transition: { duration: 0.08 } }}
    transition={{ duration: 0.18, ease: 'easeOut' }}
    className="flex-1 flex flex-col w-full h-full min-h-screen"
  >
    {children}
  </motion.div>
);

function AnimatedRoutes() {
  const location = useLocation();
  
  // Define which paths are standalone (they don't use the main Layout component)
  const standalonePaths = ['/PskAdmin', '/admin', '/create', '/staff-scanner', '/login', '/register'];
  
  // Keep the same key for all layout routes so that the top-level AnimatePresence
  // doesn't unmount the entire layout, allowing the inner AnimatePresence in Layout.tsx to handle it.
  const isLayoutRoute = !standalonePaths.includes(location.pathname) && !/^\/(staff-scan|s)\//.test(location.pathname);
  const routeKey = isLayoutRoute ? 'layout' : location.pathname;

  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={routeKey}>
        <Route 
          path="/" 
          element={
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0, transition: { duration: 0.08 } }}
              transition={{ duration: 0.18 }}
              className="flex-1 flex flex-col w-full min-h-screen"
            >
              <Layout />
            </motion.div>
          }
        >
          <Route index element={<Home />} />
          {/* Event catalogs, event pages and information pages are public so guests
              and search engines can read them. Getting tickets requires an account. */}
          <Route path="category/:categoryId" element={<CategoryEvents />} />
          <Route path="event/:id" element={<EventDetails />} />
          <Route path="help" element={<Help />} />
          <Route path="contact" element={<Contact />} />
          <Route path="about" element={<About />} />
          <Route path="terms" element={<Terms />} />
          <Route path="privacy" element={<Privacy />} />
          <Route element={<RequireAccount />}>
            <Route path="checkout" element={<Checkout />} />
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="account" element={<Account />} />
            <Route path="organizer" element={<ApprovalCenter />} />
            <Route path="past-events" element={<PastEvents />} />
            <Route path="edit-profile" element={<EditProfile />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="notification-settings" element={<NotificationSettings />} />
            <Route path="language" element={<LanguageSettings />} />
            <Route path="security" element={<Security />} />
            <Route path="security/2fa" element={<UpdatePassword />} />
            <Route path="security/password" element={<UpdatePassword />} />
            <Route path="payment-methods" element={<PaymentMethods />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Route>
        
        {/* Standalone Pages */}
        <Route element={<RequireAccount />}>
        <Route path="/PskAdmin" element={<PageTransition><ApprovalCenter admin /></PageTransition>} />
        <Route path="/admin" element={<Navigate to="/PskAdmin" replace />} />
        <Route path="/create" element={<PageTransition><OrganizerCreateGate /></PageTransition>} />
        </Route>
        {/* Gate staff scan with their link and need no account */}
        <Route path="/staff-scan/:eventRef" element={<PageTransition><StaffScanner /></PageTransition>} />
        <Route path="/s/:staffKey" element={<PageTransition><StaffScanner /></PageTransition>} />
        {/* Staff links sent before the readable address */}
        <Route path="/staff-scanner" element={<PageTransition><StaffScanner /></PageTransition>} />
        <Route path="/login" element={<PageTransition><Login /></PageTransition>} />
        <Route path="/register" element={<PageTransition><Register /></PageTransition>} />
      </Routes>
    </AnimatePresence>
  );
}

function SessionContent() {
  const { user, isAuthenticated, loading } = useAuth();
  const location = useLocation();
  useAppUpdate();
  const navigate = useNavigate();
  // Cancelling at Google comes back to the site root with an error in the address.
  const googleFailed = useRef(/[?#&]error=/.test(window.location.search + window.location.hash));
  useEffect(() => {
    // Google returns to the configured site root; finish the saved local return there.
    if (/^\/(login|register)\/?$/i.test(location.pathname)) return;
    if (!isAuthenticated && (loading || !googleFailed.current)) return;
    googleFailed.current = false;
    try {
      const saved = sessionStorage.getItem(LOGIN_RETURN_KEY);
      if (!saved) return;
      sessionStorage.removeItem(LOGIN_RETURN_KEY);
      const booking = takeLoginBooking();
      const target = booking ? '/checkout' : safeLoginReturn(saved);
      if (!isAuthenticated) {
        navigate('/login', { replace: true, state: { reason: 'google', returnTo: target, returnState: booking } });
        return;
      }
      navigate(!booking && /^\/checkout(?:[?#]|$)/.test(target) ? '/' : target, { replace: true, state: booking });
    } catch {}
  }, [isAuthenticated, loading, location.pathname, navigate]);
  useEffect(
    () => whenIdle(() => {
      if (!loading && mayDownloadAhead()) {
        nextPages(location.pathname, isAuthenticated).forEach((page) => page.preload());
      }
    }),
    [location.pathname, isAuthenticated, loading],
  );
  return (
    <NotificationsProvider key={isAuthenticated ? user!.id : 'signed-out'}>
      <div className={`${showsBottomNav(location.pathname) ? "pb-16 md:pb-0 " : ""}min-h-screen flex flex-col bg-white text-adv-slate transition-colors duration-300`}>
        <Suspense fallback={<div className="grid min-h-screen place-items-center" role="status"><DotsLoader /></div>}>
          <AnimatedRoutes />
        </Suspense>
        <BottomNav />
        <OfflineIndicator />
      </div>
    </NotificationsProvider>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <ScrollToTop />
        <AuthProvider>
          <SessionContent />
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}
