import React, { useEffect } from 'react';
import { Helmet } from 'react-helmet-async';
import { useLocation } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';

export interface SEOProps {
  title?: string;
  description?: string;
  keywords?: string | string[];
  image?: string;
  url?: string;
  type?: 'website' | 'article' | 'event' | 'profile';
  canonical?: string;
  noindex?: boolean;
  /** Structured data (schema.org) for this page; only describe what the page shows. */
  jsonLd?: Record<string, unknown> | Record<string, unknown>[];
  children?: React.ReactNode;
}

/** The one production origin. Canonical and Open Graph URLs always point here, so preview
 *  deployments never compete with the real site. It must be the address that answers itself:
 *  pasopkan.la forwards to www, and search engines distrust a canonical URL that forwards. */
export const SITE_ORIGIN = 'https://www.pasopkan.la';

const DEFAULT_META = {
  siteNameEn: 'Pasopkan - Event Tickets & Experiences in Laos',
  siteNameLo: 'Pasopkan (ປະສົບການ) - ຊື້ປີ້ງານ ແລະ ກິດຈະກຳໃນລາວ',
  defaultDescriptionEn:
    'Buy tickets for festivals, concerts, sports, workshops and experiences across Laos. Pay with local banks and get your digital ticket instantly on Pasopkan.',
  defaultDescriptionLo:
    'ຊື້ປີ້ງານເທດສະການ, ຄອນເສີດ, ກິລາ, ເວີກຊັອບ ແລະ ກິດຈະກຳທົ່ວລາວ. ຊຳລະຜ່ານທະນາຄານໃນລາວ ແລະ ຮັບປີ້ດິຈິຕອນທັນທີກັບ Pasopkan.',
  defaultKeywords:
    'Laos events, Vientiane tickets, Luang Prabang festivals, concert tickets Laos, workshops Laos, Pasopkan, ປີ້ງານ, ປີ້ຄອນເສີດ',
  defaultImage: '/og-image.png',
};

/**
 * The tags index.html came with. They describe the home page (or the event, see middleware.ts) for
 * readers that do not run JavaScript. React adds each page's own tags beside them instead of
 * replacing them, so they are removed once a page has its own.
 */
const firstTags =
  typeof document === 'undefined'
    ? []
    : [
        ...document.head.querySelectorAll(
          'meta[name="description"], meta[name^="twitter:"], meta[property^="og:"], link[rel="canonical"]',
        ),
      ];

/** Search engines should index only the production site. */
const isProductionHost =
  typeof window === 'undefined' ||
  ['pasopkan.la', 'www.pasopkan.la'].includes(window.location.hostname);

const absolute = (value: string) =>
  value.startsWith('http') ? value : `${SITE_ORIGIN}${value.startsWith('/') ? value : `/${value}`}`;

export const SEO: React.FC<SEOProps> = ({
  title,
  description,
  keywords,
  image,
  url,
  type = 'website',
  canonical,
  noindex = false,
  jsonLd,
  children,
}) => {
  const { lang } = useLanguage();
  const location = useLocation();

  useEffect(() => {
    for (const tag of firstTags.splice(0)) tag.remove();
  }, []);

  const siteName = lang === 'lo' ? DEFAULT_META.siteNameLo : DEFAULT_META.siteNameEn;
  const brand = lang === 'lo' ? 'Pasopkan (ປະສົບການ)' : 'Pasopkan';
  // Some pages already pass "... | Pasopkan"; never add the brand twice.
  const pageTitle = title ? (title.includes('Pasopkan') ? title : `${title} | ${brand}`) : siteName;

  const metaDescription =
    description || (lang === 'lo' ? DEFAULT_META.defaultDescriptionLo : DEFAULT_META.defaultDescriptionEn);

  const metaKeywords = Array.isArray(keywords) ? keywords.join(', ') : keywords || DEFAULT_META.defaultKeywords;

  // Canonical = production origin + path, without query strings or fragments.
  const canonicalUrl = absolute(canonical || url || location.pathname);
  const metaImage = absolute(image || DEFAULT_META.defaultImage);
  const robots = noindex || !isProductionHost ? 'noindex, nofollow' : 'index, follow, max-image-preview:large';

  return (
    <Helmet>
      <html lang={lang === 'lo' ? 'lo' : 'en'} />
      <title>{pageTitle}</title>
      <meta name="description" content={metaDescription} />
      <meta name="keywords" content={metaKeywords} />
      {!noindex && <link rel="canonical" href={canonicalUrl} />}
      <meta name="robots" content={robots} />

      <meta property="og:type" content={type} />
      <meta property="og:site_name" content="Pasopkan" />
      <meta property="og:title" content={pageTitle} />
      <meta property="og:description" content={metaDescription} />
      <meta property="og:image" content={metaImage} />
      <meta property="og:url" content={canonicalUrl} />
      <meta property="og:locale" content={lang === 'lo' ? 'lo_LA' : 'en_US'} />

      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={pageTitle} />
      <meta name="twitter:description" content={metaDescription} />
      <meta name="twitter:image" content={metaImage} />

      {jsonLd && (
        <script type="application/ld+json">
          {JSON.stringify(jsonLd).replace(/</g, '\\u003c')}
        </script>
      )}
      {children}
    </Helmet>
  );
};

export default SEO;
