import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ArrowRight, 
  ChevronLeft, 
  ChevronRight, 
  Compass, 
  Zap, 
  MapPin, 
  Wind, 
  Activity,
  Globe,
  Loader2,
  Mountain,
  Music,
  Lightbulb,
  Ticket,
  PartyPopper,
  Flame,
  Eye,
  TrendingUp,
  Sparkles,
  Search
} from 'lucide-react';
import SearchModal from '../components/SearchModal';
import { LaoEvent, getEventStatus } from '../data/events';
import { useLanguage } from '../context/LanguageContext';
import LandscapeEventCard from '../components/LandscapeEventCard';
import HomeBlogSection from '../components/HomeBlogSection';
import { listAllPublicEvents } from '../lib/publicEvents';
import { fromBackendEvent } from '../lib/eventPayload';
import { getHomeHeroSettings, heroObjectPosition, type HomeHeroSettings } from '../lib/siteSettings';
import SEO from '../components/SEO';
import { resizedImage } from '../lib/media';

const HERO_SIZES = "(max-width: 768px) 600px, (max-width: 1200px) 1200px, 100vw";
/** Resized hero candidates for Supabase-hosted slides; undefined for other URLs. */
function heroSrcSet(url: string): string | undefined {
  if (resizedImage(url, 800) === url) return undefined;
  return `${resizedImage(url, 800)} 800w, ${resizedImage(url, 1200)} 1200w, ${resizedImage(url, 1600)} 1600w`;
}

const translations = {
  en: {
    heroSub: 'Discover Great Experiences',
    heroTitle: 'Find and book things to do in Laos',
    heroText: 'Festivals, workshops and tours. Pay with your bank app and get your e-ticket instantly.',
    heroSearch: 'Search events, places or activities',
    cta: 'Book Now',
    sectionTitle: 'Popular Destinations',
    feedSub: 'Curated just for you',
    searchPlaceholder: 'Search destinations, activities...',
    searchBtn: 'Search',
    workshops: 'Workshops',
    adventure: 'Adventure and Tour',
    festivals: 'Festivals',
    vouchers: 'Voucher and Booking',
    popularEvents: 'Popular Events',
    popularEventsSub: 'Top 5 best-selling events',
    notifications: 'Notifications',
    loadingSlides: 'Loading homepage slides...',
    noSlides: 'No homepage slides configured'
  },
  lo: {
    heroSub: 'ຄົ້ນພົບປະສົບການທີ່ດີເລີດ',
    heroTitle: 'ຄົ້ນຫາ ແລະ ຈອງກິດຈະກຳທົ່ວລາວ',
    heroText: 'ເທດສະການ, ເວີກຊັອບ ແລະ ທ່ອງທ່ຽວ. ຈ່າຍຜ່ານແອັບທະນາຄານ ແລະ ຮັບປີ້ອອນລາຍທັນທີ.',
    heroSearch: 'ຄົ້ນຫາກິດຈະກຳ, ສະຖານທີ່...',
    cta: 'ຈອງດຽວນີ້',
    sectionTitle: 'ສະຖານທີ່ຍອດນິຍົມ',
    feedSub: 'ຄັດສັນມາເພື່ອທ່ານໂດຍສະເພາະ',
    searchPlaceholder: 'ຄົ້ນຫາສະຖານທີ່, ກິດຈະກຳ...',
    searchBtn: 'ຄົ້ນຫາ',
    workshops: 'ເວີກຊັອບ',
    adventure: 'ການຜະຈົນໄພ ແລະ ທ່ອງທ່ຽວ',
    festivals: 'ເທດສະການ',
    vouchers: 'Voucher ແລະ ການຈອງ',
    popularEvents: 'ກິດຈະກຳຍອດນິຍົມ',
    popularEventsSub: '5 ອັນດັບທີ່ຂາຍປີ້ໄດ້ຫຼາຍທີ່ສຸດ',
    notifications: 'ການແຈ້ງເຕືອນ',
    loadingSlides: 'ກຳລັງໂຫຼດຮູບສະໄລດ໌ໜ້າຫຼັກ...',
    noSlides: 'ຍັງບໍ່ໄດ້ຕັ້ງຄ່າຮູບສະໄລດ໌ໜ້າຫຼັກ'
  }
};

const categoryToId: Record<string, string> = {
  'Workshop': 'workshop',
  'Sports': 'sports',
  'Festival': 'festival',
  'Voucher': 'voucher'
};

const getEventStats = (event: LaoEvent) => ({
  views: event.views || 0,
  purchases: event.purchases || 0,
});

// Total tickets sold per event, summed from each tier's real `sold` count
// (Backend/src/models/schema.ts ticket_tiers.quantity_sold via fromBackendEvent).
export const getEventTicketsSold = (event: LaoEvent): number =>
  (event.ticketTiers || []).reduce((sum, tier: any) => sum + (Number(tier.sold) || 0), 0);

const LandscapeEventCardSkeleton: React.FC = () => {
  return (
    <div className="relative flex flex-col bg-white border border-gray-150/60 rounded-2xl sm:rounded-[2rem] shadow-xs shrink-0 w-[200px] sm:w-[240px] md:w-[280px] overflow-hidden">
      {/* Image header skeleton */}
      <div className="aspect-[4/5] bg-gray-100 animate-pulse" />

      {/* Body container */}
      <div className="p-3 sm:p-4 flex flex-col flex-1">
        {/* Location skeleton */}
        <div className="w-1/3 h-3 bg-gray-150 rounded-md animate-pulse mb-2" />

        {/* Title skeleton */}
        <div className="space-y-1.5 mb-3 h-9 sm:h-11 md:h-12">
          <div className="w-11/12 h-3.5 bg-gray-150 rounded-md animate-pulse" />
          <div className="w-2/3 h-3.5 bg-gray-150 rounded-md animate-pulse" />
        </div>

        {/* Footer skeleton */}
        <div className="mt-auto pt-2 sm:pt-3 border-t border-gray-150 flex items-center justify-between">
          <div className="space-y-1">
            <div className="w-10 h-2 bg-gray-150 rounded-md animate-pulse" />
            <div className="w-20 h-4 bg-gray-150 rounded-md animate-pulse" />
          </div>
          <div className="w-14 sm:w-20 h-6 sm:h-8 bg-gray-150 rounded-lg sm:rounded-xl animate-pulse" />
        </div>
      </div>
    </div>
  );
};

const CategoryRowSkeleton: React.FC<{ title: string }> = ({ title }) => {
  return (
    <div className="flex flex-col mb-0">
      {/* Row Header */}
      <div className="flex items-center justify-between mb-1 sm:mb-1.5">
        <h3 className="text-lg sm:text-2xl md:text-3xl font-display font-bold text-adv-slate leading-none">
          {title}
        </h3>
        {/* Actions */}
        <div className="flex items-center gap-2 sm:gap-6 shrink-0">
          <div className="w-16 sm:w-20 h-3.5 sm:h-4 bg-gray-150 rounded-md animate-pulse" />
          <div className="flex items-center gap-2 hidden">
            {/* Nav buttons removed from skeleton header, they appear inside carousel area now */}
          </div>
        </div>
      </div>

      {/* Horizontal List */}
      <div className="flex overflow-x-auto pb-0 sm:pb-1 -ml-5 -mr-4 pl-5 sm:mx-0 sm:pl-0 hide-scrollbar gap-3 sm:gap-6 snap-x snap-mandatory scroll-pl-5 sm:scroll-pl-0">
        {[1, 2, 3, 4].map((n) => (
          <LandscapeEventCardSkeleton key={n} />
        ))}
        <div className="w-1 shrink-0 sm:hidden"></div>
      </div>
    </div>
  );
};

const CategoryRow: React.FC<{ category: string, events: LaoEvent[], title: string }> = ({ category, events, title }) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const { lang } = useLanguage();
  const categoryId = categoryToId[category] || category.toLowerCase();
  
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);
  const [hasScrolled, setHasScrolled] = useState(false);

  const checkScroll = () => {
    if (scrollRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
      // If the content doesn't overflow the container at all, hide both buttons
      if (scrollWidth <= clientWidth + 5) {
        setCanScrollLeft(false);
        setCanScrollRight(false);
        return;
      }
      // Require a larger scroll amount to confirm intentional scrolling
      if (scrollLeft > 50) {
        setHasScrolled(true);
      } else if (scrollLeft <= 10) {
        setHasScrolled(false);
      }
      
      setCanScrollLeft(scrollLeft > 10);
      setCanScrollRight(Math.ceil(scrollLeft + clientWidth) < scrollWidth - 10);
    }
  };

  useEffect(() => {
    checkScroll();
    // Re-check after a short delay to account for layout shifts/image loads
    const timeout = setTimeout(checkScroll, 150);
    window.addEventListener('resize', checkScroll);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener('resize', checkScroll);
    }
  }, [events]);

  const scroll = (direction: 'left' | 'right') => {
    if (scrollRef.current) {
      if (direction === 'right') setHasScrolled(true);
      const { scrollLeft, clientWidth } = scrollRef.current;
      const scrollTo = direction === 'left' ? scrollLeft - clientWidth : scrollLeft + clientWidth;
      scrollRef.current.scrollTo({ left: scrollTo, behavior: 'smooth' });
      // Call checkScroll slightly after the scroll animation starts
      setTimeout(checkScroll, 350);
    }
  };

  return (
    <div className="flex flex-col mb-0 relative">
      <div className="flex items-center justify-between mb-1 sm:mb-1.5">
        <h3 className="text-lg sm:text-2xl md:text-3xl font-display font-bold text-adv-slate leading-none">
          {title}
        </h3>
        <div className="flex items-center gap-2 sm:gap-6 shrink-0">
          <Link 
            to={`/category/${categoryId.toLowerCase()}`}
            className="text-xs font-black text-adv-orange hover:text-black transition-colors uppercase tracking-wider sm:tracking-widest inline-flex items-center gap-1 group/btn"
          >
            <span>{lang === 'en' ? 'See More' : 'ເບິ່ງເພີ່ມເຕີມ'}</span>
            <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover/btn:translate-x-1" />
          </Link>
        </div>
      </div>
      
      <div className="relative group/carousel">
        <div 
          ref={scrollRef}
          onScroll={checkScroll}
          className="flex overflow-x-auto overflow-y-hidden pb-0 sm:pb-1 -ml-5 -mr-4 pl-5 sm:mx-0 sm:pl-0 hide-scrollbar gap-3 sm:gap-6 snap-x snap-mandatory scroll-pl-5 sm:scroll-pl-0 scroll-smooth hardware-accelerated"
        >
          {events.map((event, index) => (
            <LandscapeEventCard 
              key={event.id} 
              event={event} 
              index={index}
            />
          ))}
          <div className="w-1 shrink-0 sm:hidden"></div>
        </div>
        
        {/* Nav Buttons overlay */}
        {canScrollLeft && hasScrolled && (
          <button 
            onClick={() => scroll('left')} 
            className="absolute left-0 sm:-left-4 top-1/2 -translate-y-1/2 z-50 hidden sm:flex w-12 h-12 items-center justify-center rounded-full border border-gray-200 bg-white/95 text-adv-slate hover:bg-white hover:text-adv-orange hover:border-adv-orange/30 transition-all shadow-[0_4px_20px_rgba(0,0,0,0.12)] backdrop-blur-sm opacity-0 group-hover/carousel:opacity-100 hover:scale-105 cursor-pointer"
            aria-label="Previous"
          >
            <ChevronLeft className="w-6 h-6 text-current" />
          </button>
        )}
        
        {canScrollRight && (
          <button 
            onClick={() => scroll('right')} 
            className="absolute right-0 sm:-right-4 top-1/2 -translate-y-1/2 z-50 hidden sm:flex w-12 h-12 items-center justify-center rounded-full border border-gray-200 bg-white/95 text-adv-slate hover:bg-white hover:text-adv-orange hover:border-adv-orange/30 transition-all shadow-[0_4px_20px_rgba(0,0,0,0.12)] backdrop-blur-sm opacity-0 group-hover/carousel:opacity-100 hover:scale-105 cursor-pointer"
            aria-label="Next"
          >
            <ChevronRight className="w-6 h-6 text-current" />
          </button>
        )}
      </div>
    </div>
  );
}

const PopularEventsRow: React.FC<{
  popularEvents: { event: LaoEvent; ticketsSold: number }[];
  title: string;
}> = ({ popularEvents, title }) => {
  const { lang } = useLanguage();
  const scrollRef = useRef<HTMLDivElement>(null);
  
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);
  const [hasScrolled, setHasScrolled] = useState(false);

  const checkScroll = () => {
    if (scrollRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
      if (scrollWidth <= clientWidth + 5) {
        setCanScrollLeft(false);
        setCanScrollRight(false);
        return;
      }
      if (scrollLeft > 50) {
        setHasScrolled(true);
      } else if (scrollLeft <= 10) {
        setHasScrolled(false);
      }
      setCanScrollLeft(scrollLeft > 10);
      setCanScrollRight(Math.ceil(scrollLeft + clientWidth) < scrollWidth - 10);
    }
  };

  useEffect(() => {
    checkScroll();
    const timeout = setTimeout(checkScroll, 150);
    window.addEventListener('resize', checkScroll);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener('resize', checkScroll);
    }
  }, [popularEvents]);

  const scroll = (direction: 'left' | 'right') => {
    if (scrollRef.current) {
      if (direction === 'right') setHasScrolled(true);
      const { scrollLeft, clientWidth } = scrollRef.current;
      const scrollTo = direction === 'left' ? scrollLeft - clientWidth : scrollLeft + clientWidth;
      scrollRef.current.scrollTo({ left: scrollTo, behavior: 'smooth' });
      setTimeout(checkScroll, 350);
    }
  };

  return (
    <div className="flex flex-col mb-0 relative">
      <div className="flex items-center justify-between mb-1 sm:mb-1.5">
        <div className="flex items-center gap-2">
          <h3 className="text-lg sm:text-2xl md:text-3xl font-display font-bold text-adv-slate leading-none">
            {title}
          </h3>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-black bg-orange-100 text-adv-orange border border-orange-200/80 uppercase tracking-wider shrink-0">
            <Flame className="w-3.5 h-3.5 fill-adv-orange text-adv-orange" />
            {lang === 'lo' ? '5 ອັນດັບສູງສຸດ' : 'Top 5'}
          </span>
        </div>
      </div>
      
      <div className="relative group/carousel">
        <div 
          ref={scrollRef}
          onScroll={checkScroll}
          className="flex lg:grid lg:grid-cols-5 overflow-x-auto overflow-y-hidden pb-0 sm:pb-1 -ml-5 -mr-4 pl-5 sm:mx-0 sm:pl-0 lg:mx-0 lg:pl-0 lg:overflow-visible hide-scrollbar gap-3 sm:gap-6 lg:gap-4 xl:gap-5 snap-x snap-mandatory scroll-pl-5 sm:scroll-pl-0 scroll-smooth hardware-accelerated"
        >
          {popularEvents.map(({ event, ticketsSold }, index) => (
            <LandscapeEventCard 
              key={event.id} 
              event={event} 
              index={index}
              rank={index + 1}
              ticketsSold={ticketsSold}
              className="shrink-0 w-[200px] sm:w-[240px] md:w-[280px] lg:w-full"
            />
          ))}
          <div className="w-1 shrink-0 sm:hidden"></div>
        </div>
        
        {/* Nav Buttons overlay */}
        {canScrollLeft && hasScrolled && (
          <button 
            onClick={() => scroll('left')} 
            className="absolute left-0 sm:-left-4 top-1/2 -translate-y-1/2 z-50 hidden sm:flex lg:hidden w-12 h-12 items-center justify-center rounded-full border border-gray-200 bg-white/95 text-adv-slate hover:bg-white hover:text-adv-orange hover:border-adv-orange/30 transition-all shadow-[0_4px_20px_rgba(0,0,0,0.12)] backdrop-blur-sm opacity-0 group-hover/carousel:opacity-100 hover:scale-105 cursor-pointer"
            aria-label="Previous"
          >
            <ChevronLeft className="w-6 h-6 text-current" />
          </button>
        )}
        
        {canScrollRight && (
          <button 
            onClick={() => scroll('right')} 
            className="absolute right-0 sm:-right-4 top-1/2 -translate-y-1/2 z-50 hidden sm:flex lg:hidden w-12 h-12 items-center justify-center rounded-full border border-gray-200 bg-white/95 text-adv-slate hover:bg-white hover:text-adv-orange hover:border-adv-orange/30 transition-all shadow-[0_4px_20px_rgba(0,0,0,0.12)] backdrop-blur-sm opacity-0 group-hover/carousel:opacity-100 hover:scale-105 cursor-pointer"
            aria-label="Next"
          >
            <ChevronRight className="w-6 h-6 text-current" />
          </button>
        )}
      </div>
    </div>
  );
};

export default function Home() {
  const [isLoading, setIsLoading] = useState(true);
  const [fetchedEvents, setFetchedEvents] = useState<LaoEvent[]>([]);
  const [homeHeroSettings, setHomeHeroSettings] = useState<HomeHeroSettings | null>(null);
  const { lang } = useLanguage();
  const t = translations[lang];

  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [failedHeroImage, setFailedHeroImage] = useState<string | null>(null);
  // The homepage hero is managed in PskAdmin Site Settings. Event cover images
  // belong to event cards and must never be used as hero slides.
  const heroSlides = React.useMemo(
    () => (homeHeroSettings?.slides ?? [])
      .filter((slide) => typeof slide.imageUrl === 'string' && slide.imageUrl.trim().length > 0)
      .map((slide) => ({
        id: slide.id,
        image: slide.imageUrl.trim(),
        desktopPosition: heroObjectPosition(slide.desktopPosition),
        mobilePosition: heroObjectPosition(slide.mobilePosition),
        title: lang === 'lo' ? (slide.title_lo || slide.title_en || 'Pasopkan') : (slide.title_en || slide.title_lo || 'Pasopkan'),
      })),
    [homeHeroSettings?.slides, lang],
  );

  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [touchEndX, setTouchEndX] = useState<number | null>(null);

  const handleTouchStart = (e: React.TouchEvent | React.MouseEvent) => {
    setTouchEndX(null);
    if ('touches' in e) {
      setTouchStartX(e.targetTouches[0].clientX);
    } else {
      setTouchStartX((e as React.MouseEvent).clientX);
    }
  };

  const handleTouchMove = (e: React.TouchEvent | React.MouseEvent) => {
    if ('touches' in e) {
      setTouchEndX(e.targetTouches[0].clientX);
    } else if (touchStartX !== null) {
      setTouchEndX((e as React.MouseEvent).clientX);
    }
  };

  const handleTouchEnd = () => {
    if (touchStartX === null || touchEndX === null) return;
    const distance = touchStartX - touchEndX;
    const minSwipeDistance = 35;
    
    if (heroSlides.length <= 1) return;
    if (distance > minSwipeDistance) {
      setCurrentImageIndex((prev) => (prev + 1) % heroSlides.length);
    } else if (distance < -minSwipeDistance) {
      setCurrentImageIndex((prev) => prev === 0 ? heroSlides.length - 1 : prev - 1);
    }
    setTouchStartX(null);
    setTouchEndX(null);
  };

  // Load the configured homepage hero slides from the site-settings API and
  // keep the carousel in sync when an admin saves settings in this tab.
  useEffect(() => {
    let cancelled = false;
    const loadHomeHeroSettings = async () => {
      try {
        const settings = await getHomeHeroSettings();
        if (!cancelled) setHomeHeroSettings(settings);
      } catch (error) {
        // Keep the page usable, but never substitute cached settings from another source.
        console.error("Failed to load homepage hero settings from Backend API:", error);
      }
    };
    void loadHomeHeroSettings();

    const handleHomeHeroUpdated = (event: Event) => {
      const settings = (event as CustomEvent<HomeHeroSettings>).detail;
      if (settings && Array.isArray(settings.slides)) {
        setHomeHeroSettings(settings);
      } else {
        void loadHomeHeroSettings();
      }
    };
    window.addEventListener('pasopkan_home_hero_updated', handleHomeHeroUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener('pasopkan_home_hero_updated', handleHomeHeroUpdated);
    };
  }, []);

  // Preload only configured homepage slides.
  useEffect(() => {
    const isMobile = window.innerWidth <= 768;
    const width = isMobile ? '600' : '2070';
    heroSlides.forEach((slide) => {
      if (slide.image) {
        const img = new Image();
        if (slide.image.includes('images.unsplash.com')) {
          img.src = `${slide.image}&w=${width}`;
        } else if (resizedImage(slide.image, 800) !== slide.image) {
          // Same candidates as the rendered slide, so the browser reuses the download.
          img.sizes = HERO_SIZES;
          img.srcset = heroSrcSet(slide.image);
          img.src = resizedImage(slide.image, 1200);
        } else {
          img.src = slide.image;
        }
      }
    });
  }, [heroSlides]);

  // Rotate slides using the interval configured in PskAdmin.
  useEffect(() => {
    if (heroSlides.length <= 1) return;
    const intervalSeconds = Number(homeHeroSettings?.slideIntervalSeconds) || 5;
    const timer = setInterval(() => {
      setCurrentImageIndex((prev) => (prev + 1) % heroSlides.length);
    }, Math.max(1, intervalSeconds) * 1000);
    return () => clearInterval(timer);
  }, [heroSlides.length, homeHeroSettings?.slideIntervalSeconds]);

  useEffect(() => {
    setCurrentImageIndex((index) => heroSlides.length > 0 ? index % heroSlides.length : 0);
    setFailedHeroImage(null);
  }, [heroSlides]);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    listAllPublicEvents().then((res) => {
      if (cancelled) return;
      if (!res.ok) {
        setFetchedEvents([]);
        setIsLoading(false);
        return;
      }
      const allEvents: LaoEvent[] = res.events.map(fromBackendEvent);

      // Filter out events that are expired or already in the past
      const today = new Date();
      const year = today.getFullYear();
      const month = String(today.getMonth() + 1).padStart(2, '0');
      const day = String(today.getDate()).padStart(2, '0');
      const todayStr = `${year}-${month}-${day}`;

      const activeEvents = allEvents.filter(evt => {
        const checkDate = evt.endDate || evt.bookingEndDate || evt.date;
        return !checkDate || checkDate >= todayStr;
      });

      setFetchedEvents(activeEvents);
      setIsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Top 5 Popular Events sorted by tickets sold the most
  const popularEvents = React.useMemo(() => {
    if (!fetchedEvents || fetchedEvents.length === 0) return [];

    return [...fetchedEvents]
      .map(event => ({
        event,
        ticketsSold: getEventTicketsSold(event)
      }))
      .sort((a, b) => b.ticketsSold - a.ticketsSold)
      .slice(0, 5);
  }, [fetchedEvents]);

  const categoryTitles: Record<string, Record<'en' | 'lo', string>> = {
    'Sports': { en: 'Adventure and Tour', lo: 'ການຜະຈົນໄພ ແລະ ທ່ອງທ່ຽວ' },
    'Festival': { en: 'Festivals', lo: 'ເທດສະການ' },
    'Workshop': { en: 'Workshops', lo: 'ເວີກຊັອບ' },
    'Voucher': { en: 'Voucher and Booking', lo: 'Voucher ແລະ ການຈອງ' }
  };

  const categories = ['Workshop', 'Sports', 'Festival', 'Voucher'];

  const currentSlide = heroSlides.length > 0 ? heroSlides[currentImageIndex % heroSlides.length] : undefined;
  const isUnsplash = currentSlide?.image?.includes('images.unsplash.com');

  return (
    <div className="min-h-screen bg-white">
      <SEO 
        title={lang === 'lo' ? 'ຊື້ປີ້ງານ ແລະ ກິດຈະກຳໃນລາວ' : 'Event Tickets & Experiences in Laos'}
        url="/"
        description={lang === 'lo' ? 'ຄົ້ນພົບ ແລະ ຈອງປີ້ງານກິດຈະກຳ, ເວີກຊັອບ, ກິລາ ແລະ ເທດສະການຊັ້ນນຳໃນປະເທດລາວ' : 'Explore and book tickets for the best workshops, outdoor adventures, festivals, and cultural events across Laos.'}
      />
      
      {/* What the site is for, and the fastest way in: search. The slides below are
          admin-managed artwork, so the headline sits above them rather than on top. */}
      <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 pt-4 sm:pt-8 pb-4 sm:pb-6">
        <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-adv-slate leading-tight">
          {t.heroTitle}
        </h1>
        <p className="mt-2 text-sm sm:text-base text-gray-500 max-w-2xl leading-relaxed">
          {t.heroText}
        </p>
        <button
          type="button"
          onClick={() => setIsSearchOpen(true)}
          className="mt-4 sm:mt-5 w-full sm:max-w-xl flex items-center gap-3 min-h-12 pl-4 pr-1.5 py-1.5 rounded-full bg-white border border-gray-200 shadow-sm text-left hover:border-adv-orange/50 hover:shadow-md transition-all cursor-pointer"
          aria-haspopup="dialog"
        >
          <Search className="w-5 h-5 text-gray-400 shrink-0" aria-hidden="true" />
          <span className="flex-1 min-w-0 truncate text-sm sm:text-base text-gray-400">{t.heroSearch}</span>
          <span className="shrink-0 rounded-full bg-adv-orange text-white text-sm font-bold px-4 sm:px-5 py-2">
            {t.searchBtn}
          </span>
        </button>
      </div>
      <SearchModal isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />

      <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12">
        <section 
          className="relative h-[220px] sm:h-[360px] landscape:h-[260px] lg:h-[1080px] flex flex-col justify-center items-center overflow-hidden rounded-[1.5rem] sm:rounded-[2rem] touch-pan-y select-none cursor-grab active:cursor-grabbing"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onMouseDown={handleTouchStart}
          onMouseMove={handleTouchMove}
          onMouseUp={handleTouchEnd}
          onMouseLeave={() => {
            if (touchStartX !== null) handleTouchEnd();
          }}
        >
          <div className="absolute inset-0 bg-gray-100 pointer-events-none">
            <AnimatePresence mode="wait">
              {currentSlide && failedHeroImage !== currentSlide.image && <motion.img
                key={currentSlide.id}
                src={isUnsplash ? `${currentSlide.image}&w=1200` : resizedImage(currentSlide.image, 1200)}
                srcSet={isUnsplash ? `${currentSlide.image}&w=600 600w,
                         ${currentSlide.image}&w=1200 1200w,
                         ${currentSlide.image}&w=2070 2000w` : heroSrcSet(currentSlide.image)}
                sizes={HERO_SIZES}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: "linear" }}
                className="absolute inset-0 w-full h-full object-cover [object-position:var(--hero-pos-mobile)] lg:[object-position:var(--hero-pos-desktop)]"
                style={{
                  '--hero-pos-mobile': currentSlide.mobilePosition,
                  '--hero-pos-desktop': currentSlide.desktopPosition,
                } as React.CSSProperties}
                alt={currentSlide.title}
                onError={() => setFailedHeroImage(currentSlide.image)}
                fetchPriority="high"
              />}
            </AnimatePresence>
          </div>

          {!currentSlide && <div className="relative z-10 px-6 text-center text-slate-600 pointer-events-none">
            <Compass className="mx-auto mb-4 h-10 w-10 text-adv-orange" />
            <p className="text-sm sm:text-lg text-slate-500 font-medium">
              {homeHeroSettings === null ? t.loadingSlides : t.noSlides}
            </p>
          </div>}
          {/* Carousel Pagination Dots inside image */}
          {heroSlides.length > 1 && <div
            className="absolute bottom-2.5 sm:bottom-4 left-0 right-0 z-20 flex items-center justify-center pointer-events-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full bg-black/30 backdrop-blur-xs">
              {heroSlides.map((_, idx) => (
                <button 
                  key={idx}
                  onClick={(e) => {
                    e.stopPropagation();
                    setCurrentImageIndex(idx);
                  }}
                  className={`h-1 sm:h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                    idx === currentImageIndex 
                      ? 'w-4 sm:w-5 bg-adv-orange' 
                      : 'w-1 sm:w-1.5 bg-white/70 hover:bg-white'
                  }`}
                  aria-label={`Go to slide ${idx + 1}`}
                />
              ))}
            </div>
          </div>}
        </section>
      </div>

      {/* Category Icons Navigation - Hidden in desktop mode (md and up) as requested, available on mobile for touch navigation */}
      <section className="md:hidden max-w-7xl mx-auto px-5 sm:px-8 mt-5 sm:mt-6 mb-2">
        <motion.div 
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex justify-between sm:justify-center overflow-x-auto hide-scrollbar sm:gap-12 pb-1 max-w-2xl mx-auto"
        >
           {[
             { id: 'workshop', label: t.workshops, icon: Lightbulb },
             { id: 'sports', label: t.adventure, icon: Mountain },
             { id: 'festival', label: t.festivals, icon: PartyPopper },
             { id: 'voucher', label: t.vouchers, icon: Ticket },
           ].map((cat, idx) => (
             <motion.div
               key={cat.id}
               initial={{ opacity: 0, scale: 0.9 }}
               animate={{ opacity: 1, scale: 1 }}
               transition={{ delay: idx * 0.05 }}
               className="shrink-0"
             >
               <Link 
                 to={`/category/${cat.id}`}
                 className="flex flex-col items-center gap-2 sm:gap-3 group relative"
               >
                  <div className="w-[64px] h-[64px] xs:w-[72px] xs:h-[72px] sm:w-[88px] sm:h-[88px] rounded-[1.25rem] sm:rounded-[1.75rem] bg-orange-50 flex items-center justify-center transition-all duration-300 group-hover:scale-105 group-hover:bg-adv-orange group-hover:shadow-lg group-hover:shadow-adv-orange/30">
                     <cat.icon strokeWidth={1.5} className="w-7 h-7 xs:w-8 xs:h-8 sm:w-10 sm:h-10 text-adv-orange group-hover:text-white transition-colors duration-300" />
                  </div>
                  <div className="text-center w-full max-w-[72px] sm:max-w-[96px]">
                     <span className="block text-xs xs:text-xs font-bold text-gray-800 leading-tight group-hover:text-adv-orange transition-colors duration-300">
                       {cat.label}
                     </span>
                  </div>
               </Link>
             </motion.div>
           ))}
        </motion.div>
      </section>

      <section id="events-section" className="pl-5 pr-4 sm:px-8 lg:px-12 max-w-7xl mx-auto pb-0 mt-6 sm:mt-8 md:mt-10">
        <div className="flex flex-col gap-6 sm:gap-8 md:gap-10">
          {/* Popular Events Section - sorted by ticket sold the most (Top 5) */}
          {isLoading ? (
            <CategoryRowSkeleton 
              title={lang === 'lo' ? 'ກິດຈະກຳຍອດນິຍົມ' : 'Popular Events'} 
            />
          ) : (
            popularEvents.length > 0 && (
              <PopularEventsRow 
                popularEvents={popularEvents}
                title={lang === 'lo' ? 'ກິດຈະກຳຍອດນິຍົມ' : 'Popular Events'}
              />
            )
          )}

          {isLoading ? (
            categories.map((category) => (
              <CategoryRowSkeleton 
                key={category} 
                title={categoryTitles[category][lang]} 
              />
            ))
          ) : (
            categories.map((category) => {
              const categoryEvents = fetchedEvents.filter(e => e.category === category);
              if (categoryEvents.length === 0) return null;

              return (
                <CategoryRow 
                  key={category}
                  category={category}
                  events={categoryEvents}
                  title={categoryTitles[category][lang]}
                />
              );
            })
          )}
        </div>
      </section>

      <HomeBlogSection />
      
    </div>
  );
}
