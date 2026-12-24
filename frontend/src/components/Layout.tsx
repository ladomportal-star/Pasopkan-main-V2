import { Suspense, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { ArrowUp } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import Navbar from './Navbar';
import Footer from './Footer';
import DotsLoader from './DotsLoader';

const isPhone = () => window.innerWidth <= 768;

export default function Layout() {
  const location = useLocation();
  const isAdminDashboard = location.pathname === '/PskAdmin';
  const isEventDetailsPage = location.pathname.startsWith('/event/');
  const [showScrollTop, setShowScrollTop] = useState(false);

  const getDirection = (prev: string, curr: string) => {
    if (curr.startsWith('/event/') && !prev.startsWith('/event/')) return 1;
    if (!curr.startsWith('/event/') && prev.startsWith('/event/')) return -1;
    return 0;
  };

  const [pathState, setPathState] = useState({ prev: location.pathname, curr: location.pathname, dir: 0 });
  if (location.pathname !== pathState.curr) {
    setPathState({
      prev: pathState.curr,
      curr: location.pathname,
      dir: getDirection(pathState.curr, location.pathname)
    });
  }

  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 300) {
        setShowScrollTop(true);
      } else {
        setShowScrollTop(false);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo(0, 0);
  };

  // Short and simple on purpose: the next page only appears after the old one has left, and
  // blurring or scaling a whole page makes phones drop frames.
  const pageVariants = {
    initial: (dir: number) => ({ opacity: 0, x: isPhone() ? dir * 24 : 0 }),
    animate: {
      opacity: 1,
      x: 0,
      transition: { duration: 0.18, ease: 'easeOut' },
      transitionEnd: { transform: 'none' },
    },
    exit: { opacity: 0, transition: { duration: 0.08 } },
  };

  return (
    <div className="flex-1 bg-white text-adv-slate selection:bg-adv-orange/30 font-sans flex flex-col">
      <Navbar />
      <main className="flex-1 pt-16 sm:pt-[72px] lg:pt-20 pb-0 flex flex-col overflow-x-hidden">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={location.pathname}
            custom={pathState.dir}
            variants={pageVariants as any}
            initial="initial"
            animate="animate"
            exit="exit"
            className="flex-1 flex flex-col w-full h-full"
          >
            {/* The menu stays in place while the file of the next page downloads. */}
            <Suspense fallback={<div className="grid min-h-[60vh] place-items-center" role="status"><DotsLoader /></div>}>
              <Outlet />
            </Suspense>
          </motion.div>
        </AnimatePresence>
      </main>
      {!isAdminDashboard && !isEventDetailsPage && <Footer />}

      {/* Elegant floating Back to Top button */}
      <AnimatePresence>
        {showScrollTop && (
          <motion.button
            initial={{ opacity: 0, scale: 0.8, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8, y: 15 }}
            whileHover={{ scale: 1.08, translateY: -2 }}
            whileTap={{ scale: 0.95 }}
            onClick={scrollToTop}
            className="fixed right-5 bottom-24 md:right-8 md:bottom-8 z-50 p-3 sm:p-3.5 rounded-full bg-adv-orange text-white shadow-lg shadow-orange-500/20 border border-white/10 hover:bg-orange-600 transition-colors focus:outline-none cursor-pointer group"
            aria-label="Scroll to top"
          >
            <ArrowUp className="w-5 h-5 transition-transform group-hover:-translate-y-0.5" />
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
