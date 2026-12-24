import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { setAdminLanguage } from '../lib/adminI18n/language';

type Language = 'en' | 'lo';

interface LanguageContextType {
  lang: Language;
  toggleLanguage: () => void;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

const STORAGE_KEY = 'pasopkan-lang';

/**
 * The visitor's saved choice; otherwise Lao for people in Laos (by time zone, since many
 * phones there run in English or Thai) or with Lao/Thai browsers, and English for the rest.
 */
function initialLanguage(): Language {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'lo') return saved;
  } catch {
    // Storage can be unavailable (private mode); fall through to detection.
  }
  try {
    if (Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Vientiane') return 'lo';
  } catch {
    // Ignore: very old browsers without Intl time zones.
  }
  const preferred = navigator.languages?.length ? navigator.languages : [navigator.language];
  return preferred.some((code) => /^(lo|th)\b/i.test(code ?? '')) ? 'lo' : 'en';
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Language>(initialLanguage);
  // Admin strings are translated during render, so this must be set before children render.
  setAdminLanguage(lang);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // Not saved; the choice still applies until the page is closed.
    }
    document.documentElement.lang = lang;
    if (lang === 'lo') {
      document.body.classList.add('lang-lo');
      document.body.classList.remove('lang-en');
    } else {
      document.body.classList.add('lang-en');
      document.body.classList.remove('lang-lo');
    }
  }, [lang]);

  const toggleLanguage = () => {
    setLang(prev => prev === 'en' ? 'lo' : 'en');
  };

  return (
    <LanguageContext.Provider value={{ lang, toggleLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (context === undefined) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
}
