import { api } from "./api";

// ==========================================

// TYPES DEFINITIONS

// ==========================================

export interface ContactSettings {
  contactUs_en: string;

  contactUs_lo: string;

  contactDesc_en: string;

  contactDesc_lo: string;

  facebook: string;

  instagram: string;

  tiktok: string;

  youtube: string;

  whatsapp: string; // e.g. "https://wa.me/8562091951529"

  email: string;

  phone: string;

  officeAddress1_en: string;

  officeAddress1_lo: string;

  officeAddress2_en: string;

  officeAddress2_lo: string;
}

export interface FAQItem {
  q_en: string;

  q_lo: string;

  a_en: string;

  a_lo: string;
}

export interface SupportSettings {
  helpSupport_en: string;

  helpSupport_lo: string;

  whatsappNumber: string; // e.g. "8562091951529"

  whatsappLabel_en: string;

  whatsappLabel_lo: string;

  emailAddress: string;

  faqs: FAQItem[];
}

export interface TermSection {
  title_en: string;

  title_lo: string;

  content_en: string;

  content_lo: string;
}

export interface TermsSettings {
  sections: TermSection[];
}

export interface PrivacySection {
  title_en: string;

  title_lo: string;

  content_en: string;

  content_lo: string;
}

export interface PrivacySettings {
  sections: PrivacySection[];
}

export interface HeroSlide {
  id: string;

  imageUrl: string;

  title_en?: string;

  title_lo?: string;

  /** Focal point (0-100 %, CSS object-position) on desktop screens (lg and up). */
  desktopPosition?: HeroImagePosition;

  /** Focal point (0-100 %, CSS object-position) on phones and tablets. */
  mobilePosition?: HeroImagePosition;
}

export interface HeroImagePosition {
  x: number;
  y: number;
}

export const DEFAULT_HERO_IMAGE_POSITION: HeroImagePosition = { x: 50, y: 50 };

/** Clamp a stored position to a valid 0-100 % object-position value. */
export function normalizeHeroImagePosition(value: unknown): HeroImagePosition {
  const source = (value ?? {}) as Partial<HeroImagePosition>;
  const clamp = (n: unknown) =>
    typeof n === 'number' && Number.isFinite(n)
      ? Math.min(100, Math.max(0, Math.round(n * 10) / 10))
      : 50;
  return { x: clamp(source.x), y: clamp(source.y) };
}

export function heroObjectPosition(value: unknown): string {
  const { x, y } = normalizeHeroImagePosition(value);
  return `${x}% ${y}%`;
}

export interface HomeHeroSettings {
  mainTitle_en: string;

  mainTitle_lo: string;

  heroSub_en?: string;

  heroSub_lo?: string;

  slideIntervalSeconds: number;

  slides: HeroSlide[];
}

export interface OrganizerTermItem {
  id?: string;

  title_en: string;

  title_lo: string;

  content_en: string;

  content_lo: string;

  icon?: string;
}

export interface OrganizerTermsSettings {
  title_en: string;

  title_lo: string;

  intro_en: string;

  intro_lo: string;

  sections: OrganizerTermItem[];
}

export interface SponsorItem {
  id: string;

  name: string;

  logoUrl: string;

  websiteUrl?: string;

  isActive: boolean;

  startDate?: string;

  endDate?: string;

  hasSchedule?: boolean;
}

export interface TicketSponsorSettings {
  isEnabled: boolean;

  label_en: string;

  label_lo: string;

  adName?: string;

  adBannerUrl?: string;

  adWebsiteUrl?: string;

  isActive?: boolean;

  hasSchedule?: boolean;

  startDate?: string;

  endDate?: string;

  defaultBannerUrl?: string;

  defaultWebsiteUrl?: string;

  sponsors?: SponsorItem[];
}

export interface ResolvedTicketAd {
  isDisplayed: boolean;

  bannerUrl: string;

  websiteUrl?: string;

  name: string;

  isDefaultFallback: boolean;

  status:
    | "active_custom"
    | "scheduled_future"
    | "expired_fallback"
    | "inactive_fallback"
    | "default_fallback";

  reason?: string;
}

// Falls back to '/Pasopkan ads.png' when expired or no custom ad is active.

export function resolveTicketAd(
  settings?: TicketSponsorSettings | null,
): ResolvedTicketAd {
  const DEFAULT_BANNER = "/Pasopkan ads.png";

  const DEFAULT_NAME = "Pasopkan";

  const DEFAULT_LINK = "https://pasopkan.com";

  if (!settings || !settings.isEnabled) {
    return {
      isDisplayed: false,

      bannerUrl: DEFAULT_BANNER,

      websiteUrl: DEFAULT_LINK,

      name: DEFAULT_NAME,

      isDefaultFallback: true,

      status: "default_fallback",
    };
  }

  // Retrieve single custom ad properties (supporting both top-level and first sponsor item)

  const customName = settings.adName || settings.sponsors?.[0]?.name || "";

  const customBannerUrl =
    settings.adBannerUrl || settings.sponsors?.[0]?.logoUrl || "";

  const customWebsiteUrl =
    settings.adWebsiteUrl || settings.sponsors?.[0]?.websiteUrl || "";

  const isCustomActive =
    settings.isActive !== undefined
      ? settings.isActive
      : (settings.sponsors?.[0]?.isActive ?? true);

  const hasSchedule =
    settings.hasSchedule ?? settings.sponsors?.[0]?.hasSchedule ?? false;

  const startDate = settings.startDate || settings.sponsors?.[0]?.startDate;

  const endDate = settings.endDate || settings.sponsors?.[0]?.endDate;

  const fallbackBanner = settings.defaultBannerUrl || DEFAULT_BANNER;

  const fallbackLink = settings.defaultWebsiteUrl || DEFAULT_LINK;

  // If no custom banner image or custom ad is explicitly disabled:

  if (!customBannerUrl || !isCustomActive) {
    return {
      isDisplayed: true,

      bannerUrl: fallbackBanner,

      websiteUrl: fallbackLink,

      name: DEFAULT_NAME,

      isDefaultFallback: true,

      status: "inactive_fallback",
    };
  }

  // Check schedule validity

  if (hasSchedule) {
    const now = new Date().getTime();

    if (startDate) {
      const startTime = new Date(startDate).getTime();

      if (!isNaN(startTime) && now < startTime) {
        // Not started yet

        return {
          isDisplayed: true,

          bannerUrl: fallbackBanner,

          websiteUrl: fallbackLink,

          name: DEFAULT_NAME,

          isDefaultFallback: true,

          status: "scheduled_future",

          reason: "Ad schedule has not started yet",
        };
      }
    }

    if (endDate) {
      const endTime = new Date(endDate).getTime();

      if (!isNaN(endTime) && now > endTime) {
        // Over time / Expired -> Fallback to default Pasopkan ads

        return {
          isDisplayed: true,

          bannerUrl: fallbackBanner,

          websiteUrl: fallbackLink,

          name: DEFAULT_NAME,

          isDefaultFallback: true,

          status: "expired_fallback",

          reason: "Ad schedule has expired",
        };
      }
    }
  }

  // Custom ad is active and within schedule!

  return {
    isDisplayed: true,

    bannerUrl: customBannerUrl,

    websiteUrl: customWebsiteUrl,

    name: customName || "Sponsor Ad",

    isDefaultFallback: false,

    status: "active_custom",
  };
}

// ==========================================

// DEFAULT VALUE FALLBACKS (FROM ORIGINAL CODE)

// ==========================================

export const DEFAULT_CONTACT_SETTINGS: ContactSettings = {
  contactUs_en: "Contact Us",

  contactUs_lo: "ຕິດຕໍ່ພວກເຮົາ",

  contactDesc_en:
    "We'd love to hear from you. Get in touch with us through any of the platforms below or visit our office.",

  contactDesc_lo:
    "ພວກເຮົາຢາກໄດ້ຍິນຈາກທ່ານ. ຕິດຕໍ່ຫາພວກເຮົາຜ່ານເວທີໃດໜຶ່ງລຸ່ມນີ້ ຫຼື ເຂົ້າມາຫາພວກເຮົາທີ່ຫ້ອງການ.",

  facebook: "https://facebook.com/pasopkan.la",

  instagram: "https://instagram.com/pasopkan",

  tiktok: "https://tiktok.com/@pasopkans",

  youtube: "https://youtube.com/@pasopkan",

  whatsapp: "https://wa.me/8562091951529",

  email: "Ladomportal@gmail.com",

  phone: "+856 20 91 951 529",

  officeAddress1_en: "Buengkhayong Village, Sisattanak district",

  officeAddress1_lo: "ບ້ານບຶງຂະຫຍອງ, ເມືອງສີສັດຕະນາກ",

  officeAddress2_en: "Vientiane Capital, Laos",

  officeAddress2_lo: "ນະຄອນຫຼວງວຽງຈັນ, ລາວ",
};

export const DEFAULT_SUPPORT_SETTINGS: SupportSettings = {
  helpSupport_en: "Help & Support",

  helpSupport_lo: "ຊ່ວຍເຫຼືອ ແລະ ສະໜັບສະໜູນ",

  whatsappNumber: "8562091951529",

  whatsappLabel_en: "Chat on WhatsApp",

  whatsappLabel_lo: "ສົນທະນາທາງ WhatsApp",

  emailAddress: "Ladomportal@gmail.com",

  faqs: [
    {
      q_en: "How do I get a refund?",

      q_lo: "ຂ້ອຍຈະຂໍເງິນຄືນໄດ້ແນວໃດ?",

      a_en: "If the organizer allows refunds for the event, you can request one up to 48 hours before the event starts. Go to your Dashboard, select the ticket, and click 'Request Refund'. The whole order is refunded once the request is approved. If the event is cancelled, you get a full refund.",

      a_lo: "ຖ້າຜູ້ຈັດງານອະນຸຍາດໃຫ້ຄືນເງິນ, ທ່ານສາມາດຮ້ອງຂໍໄດ້ເຖິງ 48 ຊົ່ວໂມງກ່ອນງານເລີ່ມ. ໄປທີ່ Dashboard ຂອງທ່ານ, ເລືອກປີ້ ແລະ ກົດ 'ຂໍເງິນຄືນ'. ເມື່ອຄຳຮ້ອງຖືກອະນຸມັດ ຈະຄືນເງິນທັງຄຳສັ່ງຊື້. ຖ້າງານຖືກຍົກເລີກ, ທ່ານຈະໄດ້ຮັບເງິນຄືນເຕັມຈຳນວນ.",
    },

    {
      q_en: "Where can I find my tickets?",

      q_lo: "ຂ້ອຍຈະຊອກຫາປີ້ຂອງຂ້ອຍໄດ້ຢູ່ໃສ?",

      a_en: "All your purchased tickets are available in the Dashboard tab. You can view the QR code there for entry.",

      a_lo: "ປີ້ທັງໝົດທີ່ທ່ານຊື້ແມ່ນຢູ່ໃນແຖບ Dashboard. ທ່ານສາມາດເບິ່ງ QR code ຢູ່ບ່ອນນັ້ນເພື່ອເຂົ້າງານ.",
    },

    {
      q_en: "Can I transfer my ticket to someone else?",

      q_lo: "ຂ້ອຍສາມາດໂອນປີ້ໃຫ້ຄົນອື່ນໄດ້ບໍ?",

      a_en: "Ticket transfer is not available in Pasopkan yet. If you can no longer attend, check whether the event allows refunds, or contact support.",

      a_lo: "ຕອນນີ້ Pasopkan ຍັງບໍ່ມີຟັງຊັນໂອນປີ້. ຖ້າທ່ານບໍ່ສາມາດເຂົ້າຮ່ວມໄດ້, ກະລຸນາກວດເບິ່ງວ່າງານອະນຸຍາດໃຫ້ຄືນເງິນຫຼືບໍ່ ຫຼື ຕິດຕໍ່ຝ່າຍຊ່ວຍເຫຼືອ.",
    },

    {
      q_en: "How do I create an event?",

      q_lo: "ຂ້ອຍຈະສ້າງກິດຈະກຳໄດ້ແນວໃດ?",

      a_en: "You can create an event by clicking the 'Create Event' button in the navigation bar. You will need to provide event details, location, and ticket information.",

      a_lo: "ທ່ານສາມາດສ້າງກິດຈະກຳໄດ້ໂດຍການຄລິກທີ່ປຸ່ມ 'ສ້າງກິດຈະກຳ' ໃນແຖບນຳທາງ. ທ່ານຈະຕ້ອງໃຫ້ລາຍລະອຽດຂອງກິດຈະກຳ, ສະຖານທີ່, ແລະຂໍ້ມູນປີ້.",
    },

    {
      q_en: "Is my payment secure?",

      q_lo: "ການຊຳລະເງິນຂອງຂ້ອຍປອດໄພບໍ?",

      a_en: "Yes. Payments are processed by PhaJay through your own bank app (such as BCEL One, LDB or JDB Yes) over encrypted connections. Pasopkan never sees your bank login.",

      a_lo: "ແມ່ນແລ້ວ. ການຊຳລະເງິນດຳເນີນການໂດຍ PhaJay ຜ່ານແອັບທະນາຄານຂອງທ່ານເອງ (ເຊັ່ນ BCEL One, LDB ຫຼື JDB Yes) ດ້ວຍການເຊື່ອມຕໍ່ແບບເຂົ້າລະຫັດ. Pasopkan ບໍ່ເຫັນຂໍ້ມູນເຂົ້າລະບົບທະນາຄານຂອງທ່ານ.",
    },
  ],
};

export const DEFAULT_TERMS_SETTINGS: TermsSettings = {
  sections: [
    {
      title_en: "1. About Pasopkan and These Terms",
      title_lo: "1. ກ່ຽວກັບ Pasopkan ແລະ ຂໍ້ກຳນົດນີ້",
      content_en:
        "Pasopkan (https://pasopkan.la) is an online platform, based in Vientiane Capital, Lao PDR, where organizers list events and sell tickets and the public discover and book them. By using our website or services you agree to these Terms & Conditions and to our Privacy Policy. If you do not agree, please do not use Pasopkan. Contact: ladomportal@gmail.com.",
      content_lo:
        "Pasopkan (https://pasopkan.la) ແມ່ນແພລດຟອມອອນລາຍ ທີ່ຕັ້ງຢູ່ນະຄອນຫຼວງວຽງຈັນ, ສປປ ລາວ ເຊິ່ງຜູ້ຈັດງານສາມາດລົງລາຍການກິດຈະກຳ ແລະ ຂາຍປີ້ ແລະ ປະຊາຊົນທົ່ວໄປສາມາດຄົ້ນຫາ ແລະ ຈອງປີ້ໄດ້. ໂດຍການນຳໃຊ້ເວັບໄຊ ຫຼື ບໍລິການຂອງພວກເຮົາ, ທ່ານຕົກລົງເຫັນດີກັບຂໍ້ກຳນົດ ແລະ ເງື່ອນໄຂນີ້ ແລະ ນະໂຍບາຍຄວາມເປັນສ່ວນຕົວຂອງພວກເຮົາ. ຖ້າທ່ານບໍ່ເຫັນດີ, ກະລຸນາຢ່ານຳໃຊ້ Pasopkan. ຕິດຕໍ່: ladomportal@gmail.com.",
    },
    {
      title_en: "2. Accounts and Age",
      title_lo: "2. ບັນຊີຜູ້ໃຊ້ ແລະ ອາຍຸ",
      content_en:
        "You need an account to buy tickets or create events. Give accurate information, keep your login and verification codes private, and tell us if you suspect someone else is using your account; you are responsible for activity on your account. If you are under 18, you may buy tickets or create events only with the permission of a parent or guardian. We may suspend or close an account that breaks these Terms, is used for fraud, or puts other users at risk.",
      content_lo:
        "ທ່ານຕ້ອງມີບັນຊີເພື່ອຊື້ປີ້ ຫຼື ສ້າງກິດຈະກຳ. ກະລຸນາໃຫ້ຂໍ້ມູນທີ່ຖືກຕ້ອງ, ຮັກສາຂໍ້ມູນເຂົ້າລະບົບ ແລະ ລະຫັດຢືນຢັນເປັນຄວາມລັບ ແລະ ແຈ້ງພວກເຮົາຖ້າສົງໄສວ່າມີຄົນອື່ນໃຊ້ບັນຊີຂອງທ່ານ; ທ່ານຮັບຜິດຊອບຕໍ່ທຸກການເຄື່ອນໄຫວໃນບັນຊີຂອງທ່ານ. ຖ້າທ່ານອາຍຸຕ່ຳກວ່າ 18 ປີ, ທ່ານສາມາດຊື້ປີ້ ຫຼື ສ້າງກິດຈະກຳໄດ້ສະເພາະເມື່ອໄດ້ຮັບອະນຸຍາດຈາກພໍ່ແມ່ ຫຼື ຜູ້ປົກຄອງ. ພວກເຮົາອາດລະງັບ ຫຼື ປິດບັນຊີທີ່ລະເມີດຂໍ້ກຳນົດນີ້, ຖືກໃຊ້ເພື່ອສໍ້ໂກງ ຫຼື ສ້າງຄວາມສ່ຽງໃຫ້ຜູ້ໃຊ້ອື່ນ.",
    },
    {
      title_en: "3. Pasopkan's Role",
      title_lo: "3. ບົດບາດຂອງ Pasopkan",
      content_en:
        "Pasopkan is a marketplace. Each event is organized by its organizer, who sets the price, decides whether refunds are allowed, and is responsible for running the event, its safety, and what is said about it. Pasopkan reviews events before they are published, sells tickets on the organizer's behalf, and checks tickets at entry through its scanner, but it is not the organizer of the event.",
      content_lo:
        "Pasopkan ແມ່ນຕະຫຼາດກາງອອນລາຍ. ແຕ່ລະກິດຈະກຳແມ່ນຈັດໂດຍຜູ້ຈັດງານ, ເຊິ່ງເປັນຜູ້ກຳນົດລາຄາ, ຕັດສິນວ່າຈະອະນຸຍາດໃຫ້ຄືນເງິນຫຼືບໍ່ ແລະ ຮັບຜິດຊອບຕໍ່ການຈັດງານ, ຄວາມປອດໄພ ແລະ ຂໍ້ມູນທີ່ແຈ້ງກ່ຽວກັບງານ. Pasopkan ກວດສອບກິດຈະກຳກ່ອນເຜີຍແຜ່, ຂາຍປີ້ແທນຜູ້ຈັດງານ ແລະ ກວດປີ້ເຂົ້າງານຜ່ານລະບົບສະແກນ, ແຕ່ບໍ່ແມ່ນຜູ້ຈັດກິດຈະກຳ.",
    },
    {
      title_en: "4. Tickets, Prices and Payment",
      title_lo: "4. ປີ້, ລາຄາ ແລະ ການຊຳລະເງິນ",
      content_en:
        "Prices are set by the organizer and shown in Lao Kip (LAK). Payments are processed by our payment provider, PhaJay, through your bank app (such as BCEL One, LDB or JDB Yes); Pasopkan never sees your bank login. An order is confirmed only after the payment provider confirms the payment. Unpaid orders expire and the tickets are released. Your QR code is your ticket: keep it private, because it can be checked in only once.",
      content_lo:
        "ລາຄາປີ້ແມ່ນກຳນົດໂດຍຜູ້ຈັດງານ ແລະ ສະແດງເປັນເງິນກີບ (LAK). ການຊຳລະເງິນດຳເນີນການໂດຍຜູ້ໃຫ້ບໍລິການຊຳລະເງິນຂອງພວກເຮົາ PhaJay ຜ່ານແອັບທະນາຄານຂອງທ່ານ (ເຊັ່ນ BCEL One, LDB ຫຼື JDB Yes); Pasopkan ບໍ່ເຫັນຂໍ້ມູນເຂົ້າລະບົບທະນາຄານຂອງທ່ານ. ຄຳສັ່ງຊື້ຈະຢືນຢັນກໍ່ຕໍ່ເມື່ອຜູ້ໃຫ້ບໍລິການຊຳລະເງິນຢືນຢັນການຈ່າຍເງິນແລ້ວ. ຄຳສັ່ງຊື້ທີ່ບໍ່ໄດ້ຈ່າຍຈະໝົດອາຍຸ ແລະ ປີ້ຈະຖືກປ່ອຍຄືນ. QR code ຄືປີ້ຂອງທ່ານ: ກະລຸນາເກັບເປັນຄວາມລັບ ເພາະມັນສາມາດສະແກນເຂົ້າງານໄດ້ພຽງຄັ້ງດຽວ.",
    },
    {
      title_en: "5. Refunds",
      title_lo: "5. ການຄືນເງິນ",
      content_en:
        "Refunds are available only for events whose organizer allows refunds. You can request a refund from your tickets page until 48 hours before the event (or your booked session) starts, Vientiane time. A refund covers the whole order; partial refunds are not possible, and an order cannot be refunded once any of its tickets has been checked in. Each request is reviewed before it is approved. Approved refunds are returned to the original payment method through the payment provider; the time it takes depends on your bank. If the organizer cancels the event, you can get a full refund of your order even after the 48-hour deadline.",
      content_lo:
        "ການຄືນເງິນສາມາດເຮັດໄດ້ສະເພາະກິດຈະກຳທີ່ຜູ້ຈັດງານອະນຸຍາດໃຫ້ຄືນເງິນເທົ່ານັ້ນ. ທ່ານສາມາດຮ້ອງຂໍຄືນເງິນໄດ້ຈາກໜ້າປີ້ຂອງທ່ານ ຈົນເຖິງ 48 ຊົ່ວໂມງກ່ອນກິດຈະກຳ (ຫຼື ຮອບທີ່ທ່ານຈອງ) ເລີ່ມ, ຕາມເວລາວຽງຈັນ. ການຄືນເງິນແມ່ນຄືນທັງຄຳສັ່ງຊື້; ບໍ່ສາມາດຄືນບາງສ່ວນໄດ້ ແລະ ບໍ່ສາມາດຄືນເງິນໄດ້ ຖ້າມີປີ້ໃດໜຶ່ງໃນຄຳສັ່ງຊື້ນັ້ນຖືກສະແກນເຂົ້າງານແລ້ວ. ທຸກຄຳຮ້ອງຈະຖືກກວດສອບກ່ອນອະນຸມັດ. ເງິນທີ່ອະນຸມັດແລ້ວຈະຖືກໂອນຄືນຫາຊ່ອງທາງທີ່ທ່ານໃຊ້ຈ່າຍ ຜ່ານຜູ້ໃຫ້ບໍລິການຊຳລະເງິນ; ໄລຍະເວລາຂຶ້ນກັບທະນາຄານຂອງທ່ານ. ຖ້າຜູ້ຈັດງານຍົກເລີກກິດຈະກຳ, ທ່ານສາມາດຮັບເງິນຄືນເຕັມຈຳນວນຂອງຄຳສັ່ງຊື້ ເຖິງວ່າຈະກາຍກຳນົດ 48 ຊົ່ວໂມງແລ້ວກໍ່ຕາມ.",
    },
    {
      title_en: "6. Organizer Responsibilities",
      title_lo: "6. ຄວາມຮັບຜິດຊອບຂອງຜູ້ຈັດງານ",
      content_en:
        "Organizers must give accurate event information, hold any licences and permits the event needs, pay their own taxes, keep attendees safe, honour valid tickets, and handle cancellations and changes fairly. Organizers also agree to the Organizer Terms shown when they create an event.",
      content_lo:
        "ຜູ້ຈັດງານຕ້ອງໃຫ້ຂໍ້ມູນກິດຈະກຳທີ່ຖືກຕ້ອງ, ມີໃບອະນຸຍາດທີ່ຈຳເປັນສຳລັບການຈັດງານ, ຮັບຜິດຊອບການເສຍພາສີຂອງຕົນເອງ, ຮັກສາຄວາມປອດໄພຂອງຜູ້ເຂົ້າຮ່ວມ, ຮັບປີ້ທີ່ຖືກຕ້ອງ ແລະ ຈັດການການຍົກເລີກ ຫຼື ການປ່ຽນແປງຢ່າງຍຸຕິທຳ. ຜູ້ຈັດງານຍັງຕ້ອງຍອມຮັບຂໍ້ກຳນົດສຳລັບຜູ້ຈັດງານ ທີ່ສະແດງໃນເວລາສ້າງກິດຈະກຳ.",
    },
    {
      title_en: "7. Content",
      title_lo: "7. ເນື້ອຫາ",
      content_en:
        "You keep ownership of the text, images and other content you upload. You allow Pasopkan to display and promote it on Pasopkan and in related promotion of your event. You must have the rights to everything you upload. We may remove content that is false, unlawful, infringing or harmful.",
      content_lo:
        "ທ່ານຍັງເປັນເຈົ້າຂອງຂໍ້ຄວາມ, ຮູບພາບ ແລະ ເນື້ອຫາອື່ນໆທີ່ທ່ານອັບໂຫຼດ. ທ່ານອະນຸຍາດໃຫ້ Pasopkan ສະແດງ ແລະ ໂຄສະນາເນື້ອຫານັ້ນເທິງ Pasopkan ແລະ ໃນການໂຄສະນາກິດຈະກຳຂອງທ່ານ. ທ່ານຕ້ອງມີສິດໃນທຸກສິ່ງທີ່ທ່ານອັບໂຫຼດ. ພວກເຮົາອາດລຶບເນື້ອຫາທີ່ບໍ່ຖືກຕ້ອງ, ຜິດກົດໝາຍ, ລະເມີດລິຂະສິດ ຫຼື ເປັນອັນຕະລາຍ.",
    },
    {
      title_en: "8. Prohibited Conduct",
      title_lo: "8. ຂໍ້ຫ້າມໃນການນຳໃຊ້",
      content_en:
        "Do not list fake or misleading events, use stolen payment methods, copy or forge QR codes, upload abusive or infringing material, scrape data, interfere with the service, or use Pasopkan for anything illegal under the laws of the Lao PDR.",
      content_lo:
        "ຫ້າມລົງລາຍການກິດຈະກຳປອມ ຫຼື ເຮັດໃຫ້ເຂົ້າໃຈຜິດ, ໃຊ້ຊ່ອງທາງຊຳລະເງິນທີ່ລັກມາ, ສຳເນົາ ຫຼື ປອມແປງ QR code, ອັບໂຫຼດເນື້ອຫາທີ່ບໍ່ເໝາະສົມ ຫຼື ລະເມີດລິຂະສິດ, ດຶງຂໍ້ມູນອັດຕະໂນມັດ, ລົບກວນລະບົບ ຫຼື ນຳໃຊ້ Pasopkan ເພື່ອສິ່ງທີ່ຜິດກົດໝາຍຂອງ ສປປ ລາວ.",
    },
    {
      title_en: "9. Limitation of Liability",
      title_lo: "9. ຂອບເຂດຄວາມຮັບຜິດຊອບ",
      content_en:
        "Pasopkan is provided as it is. We work to keep it available and accurate, but we cannot promise it will always be error-free. Pasopkan is not responsible for how an event is run, its quality, changes to it, or injury, loss or damage at the event; these are the organizer's responsibility. For any claim about an order, Pasopkan's total liability is limited to the service fee Pasopkan received for that order. Nothing in these Terms removes rights that cannot be excluded under the law of the Lao PDR.",
      content_lo:
        "Pasopkan ໃຫ້ບໍລິການຕາມສະພາບທີ່ເປັນຢູ່. ພວກເຮົາພະຍາຍາມໃຫ້ລະບົບໃຊ້ງານໄດ້ ແລະ ຖືກຕ້ອງ, ແຕ່ບໍ່ສາມາດຮັບປະກັນວ່າຈະບໍ່ມີຂໍ້ຜິດພາດເລີຍ. Pasopkan ບໍ່ຮັບຜິດຊອບຕໍ່ການຈັດງານ, ຄຸນນະພາບ, ການປ່ຽນແປງ ຫຼື ການບາດເຈັບ, ການສູນເສຍ ຫຼື ຄວາມເສຍຫາຍໃນງານ; ສິ່ງເຫຼົ່ານີ້ແມ່ນຄວາມຮັບຜິດຊອບຂອງຜູ້ຈັດງານ. ສຳລັບການຮ້ອງຮຽນໃດໆກ່ຽວກັບຄຳສັ່ງຊື້, ຄວາມຮັບຜິດຊອບທັງໝົດຂອງ Pasopkan ຈຳກັດຢູ່ທີ່ຄ່າບໍລິການທີ່ Pasopkan ໄດ້ຮັບຈາກຄຳສັ່ງຊື້ນັ້ນ. ບໍ່ມີຂໍ້ໃດໃນຂໍ້ກຳນົດນີ້ ທີ່ຕັດສິດທີ່ກົດໝາຍຂອງ ສປປ ລາວ ບໍ່ອະນຸຍາດໃຫ້ຕັດອອກ.",
    },
    {
      title_en: "10. Governing Law and Disputes",
      title_lo: "10. ກົດໝາຍທີ່ນຳໃຊ້ ແລະ ການແກ້ໄຂຂໍ້ຂັດແຍ່ງ",
      content_en:
        "These Terms are governed by the laws of the Lao PDR. If you have a problem, contact us first at ladomportal@gmail.com and we will try to resolve it within 30 days. If it cannot be resolved by discussion, it will be decided by the competent court in Vientiane Capital.",
      content_lo:
        "ຂໍ້ກຳນົດນີ້ຢູ່ພາຍໃຕ້ກົດໝາຍຂອງ ສປປ ລາວ. ຖ້າທ່ານມີບັນຫາ, ກະລຸນາຕິດຕໍ່ພວກເຮົາກ່ອນທີ່ ladomportal@gmail.com ແລະ ພວກເຮົາຈະພະຍາຍາມແກ້ໄຂພາຍໃນ 30 ວັນ. ຖ້າບໍ່ສາມາດແກ້ໄຂດ້ວຍການປຶກສາຫາລືໄດ້, ຈະໃຫ້ສານທີ່ມີອຳນາດຢູ່ນະຄອນຫຼວງວຽງຈັນເປັນຜູ້ຕັດສິນ.",
    },
    {
      title_en: "11. Changes to These Terms",
      title_lo: "11. ການປ່ຽນແປງຂໍ້ກຳນົດ",
      content_en:
        "We may update these Terms when our service or the law changes. The current version is always on this page, and we will announce important changes on the website. Continuing to use Pasopkan after a change means you accept the updated Terms. Changes do not affect orders already confirmed.",
      content_lo:
        "ພວກເຮົາອາດປັບປຸງຂໍ້ກຳນົດນີ້ ເມື່ອບໍລິການ ຫຼື ກົດໝາຍມີການປ່ຽນແປງ. ສະບັບປັດຈຸບັນຈະຢູ່ໃນໜ້ານີ້ສະເໝີ ແລະ ພວກເຮົາຈະແຈ້ງການປ່ຽນແປງທີ່ສຳຄັນໃນເວັບໄຊ. ການນຳໃຊ້ Pasopkan ຕໍ່ຫຼັງຈາກມີການປ່ຽນແປງ ໝາຍຄວາມວ່າທ່ານຍອມຮັບຂໍ້ກຳນົດສະບັບໃໝ່. ການປ່ຽນແປງບໍ່ມີຜົນຕໍ່ຄຳສັ່ງຊື້ທີ່ຢືນຢັນແລ້ວ.",
    },
  ],
};

export const DEFAULT_PRIVACY_SETTINGS: PrivacySettings = {
  sections: [
    {
      title_en: "1. About Pasopkan",
      title_lo: "1. ກ່ຽວກັບ Pasopkan",
      content_en:
        "Pasopkan (https://pasopkan.la), based in Vientiane Capital, Lao PDR, is a platform where organizers list events and sell tickets and the public discover, register for, and buy tickets to events. This Privacy Policy explains how information is collected, used, shared, stored, and protected when you use our website and related services. It applies to visitors, ticket buyers, and event organizers, and is written with the Lao Law on Electronic Data Protection in mind.",
      content_lo:
        "Pasopkan (https://pasopkan.la) ທີ່ຕັ້ງຢູ່ນະຄອນຫຼວງວຽງຈັນ, ສປປ ລາວ ແມ່ນແພລດຟອມທີ່ຜູ້ຈັດງານລົງລາຍການກິດຈະກຳ ແລະ ຂາຍປີ້ ແລະ ປະຊາຊົນທົ່ວໄປຄົ້ນຫາ, ລົງທະບຽນ ແລະ ຊື້ປີ້ເຂົ້າຮ່ວມກິດຈະກຳ. ນະໂຍບາຍນີ້ອະທິບາຍການເກັບ, ນຳໃຊ້, ແບ່ງປັນ, ເກັບຮັກສາ ແລະ ປ້ອງກັນຂໍ້ມູນຂອງຜູ້ເຂົ້າຊົມ, ຜູ້ຊື້ປີ້ ແລະ ຜູ້ຈັດງານ ໂດຍອີງຕາມກົດໝາຍວ່າດ້ວຍການປົກປ້ອງຂໍ້ມູນເອເລັກໂຕຣນິກຂອງ ສປປ ລາວ.",
    },
    {
      title_en: "2. Information We Collect",
      title_lo: "2. ຂໍ້ມູນທີ່ພວກເຮົາເກັບກຳ",
      content_en:
        "Depending on how you use Pasopkan, we collect your name, email address, phone number (verified with a one-time SMS code), account identifiers, profile picture, event registrations and answers to organizer questions, booking and ticket details, check-in records, the information you submit when creating events or setting up payouts, and messages to support. For payments we receive the transaction reference, amount and status from our payment provider; we do not receive or store your bank app login or card details. Technical information such as device type, browser, IP address, and service logs is processed to operate and protect the service.",
      content_lo:
        "ຕາມຮູບແບບການໃຊ້ງານ Pasopkan, ພວກເຮົາເກັບຊື່, ອີເມວ, ເບີໂທ (ຢືນຢັນດ້ວຍລະຫັດ SMS ແບບໃຊ້ຄັ້ງດຽວ), ລະຫັດລະບຸບັນຊີ, ຮູບໂປຣໄຟລ໌, ຂໍ້ມູນລົງທະບຽນ ແລະ ຄຳຕອບຄຳຖາມຂອງຜູ້ຈັດງານ, ຂໍ້ມູນການຈອງ ແລະ ປີ້, ບັນທຶກການເຂົ້າງານ, ຂໍ້ມູນທີ່ທ່ານສົ່ງເມື່ອສ້າງກິດຈະກຳ ຫຼື ຕັ້ງຄ່າການຮັບເງິນ ແລະ ຂໍ້ຄວາມທີ່ສົ່ງຫາຝ່າຍຊ່ວຍເຫຼືອ. ສຳລັບການຊຳລະເງິນ ພວກເຮົາໄດ້ຮັບເລກອ້າງອີງທຸລະກຳ, ຈຳນວນເງິນ ແລະ ສະຖານະຈາກຜູ້ໃຫ້ບໍລິການຊຳລະເງິນ; ພວກເຮົາບໍ່ໄດ້ຮັບ ຫຼື ເກັບຂໍ້ມູນເຂົ້າລະບົບແອັບທະນາຄານ ຫຼື ບັດຂອງທ່ານ. ຂໍ້ມູນດ້ານເຕັກນິກ ເຊັ່ນ ປະເພດອຸປະກອນ, Browser, IP ແລະ Log ຈະຖືກປະມວນຜົນເພື່ອດຳເນີນ ແລະ ປ້ອງກັນບໍລິການ.",
    },
    {
      title_en: "3. Google Sign-In",
      title_lo: "3. ການເຂົ້າລະບົບດ້ວຍ Google",
      content_en:
        "If you choose Sign in with Google, Google may provide Pasopkan with your name, email address, profile picture, and a Google account identifier, according to the permissions shown on the Google consent screen. We use this information to authenticate you and create or link your Pasopkan account. We use Supabase Auth to support account authentication. We do not request access to Gmail messages, Google Drive files, or Google contacts for basic Google Sign-In.",
      content_lo:
        "ຖ້າທ່ານເລືອກ Sign in with Google, Google ອາດສົ່ງຊື່, ອີເມວ, ຮູບໂປຣໄຟລ໌ ແລະລະຫັດລະບຸບັນຊີ Google ຕາມສິດທີ່ສະແດງໃນໜ້າຍິນຍອມ. ພວກເຮົາໃຊ້ຂໍ້ມູນນີ້ເພື່ອຢືນຢັນຕົວຕົນ ແລະສ້າງ ຫຼືເຊື່ອມບັນຊີ Pasopkan. ພວກເຮົາໃຊ້ Supabase Auth ສຳລັບການຢືນຢັນບັນຊີ. ການເຂົ້າລະບົບພື້ນຖານບໍ່ໄດ້ຂໍເຂົ້າເຖິງຂໍ້ຄວາມ Gmail, ໄຟລ໌ Google Drive ຫຼືລາຍຊື່ຕິດຕໍ່ Google.",
    },
    {
      title_en: "4. How We Use Information",
      title_lo: "4. ຈຸດປະສົງການນຳໃຊ້ຂໍ້ມູນ",
      content_en:
        "We use information to operate accounts, process event registrations and bookings, issue and validate tickets or QR codes, support event organizers, send necessary service and event updates, respond to support requests, detect misuse, and maintain service security and reliability. Where required by applicable law, we seek consent for optional communications.",
      content_lo:
        "ພວກເຮົາໃຊ້ຂໍ້ມູນເພື່ອຈັດການບັນຊີ, ດຳເນີນການລົງທະບຽນ ແລະຈອງປີ້, ອອກ ແລະກວດປີ້ ຫຼື QR Code, ຊ່ວຍຜູ້ຈັດງານ, ແຈ້ງຂ່າວຈຳເປັນກ່ຽວກັບບໍລິການ ແລະກິດຈະກຳ, ຕອບຄຳຖາມ, ປ້ອງກັນການໃຊ້ງານຜິດວິທີ ແລະຮັກສາຄວາມປອດໄພ. ໃນກໍລະນີທີ່ກົດໝາຍກຳນົດ ພວກເຮົາຈະຂໍຄວາມຍິນຍອມສຳລັບການສື່ສານທີ່ບໍ່ຈຳເປັນ.",
    },
    {
      title_en: "5. Sharing and Service Providers",
      title_lo: "5. ການແບ່ງປັນຂໍ້ມູນ ແລະຜູ້ໃຫ້ບໍລິການ",
      content_en:
        "We share information only as needed to run the service. The organizer of an event you book receives the attendee names, booking details and registration answers needed for entry. We use these service providers: PhaJay and your bank to process payments and refunds; Wenova to send SMS verification codes; Supabase for sign-in, database and file storage; Railway and Vercel to host our servers and website; and Google if you choose Sign in with Google. Organizer contact details are visible only to Pasopkan administrators. We may disclose information where required by Lao law or to protect users and the service. We do not sell personal information.",
      content_lo:
        "ພວກເຮົາແບ່ງປັນຂໍ້ມູນເທົ່າທີ່ຈຳເປັນຕໍ່ການດຳເນີນບໍລິການ. ຜູ້ຈັດກິດຈະກຳທີ່ທ່ານຈອງຈະໄດ້ຮັບຊື່ຜູ້ເຂົ້າຮ່ວມ, ຂໍ້ມູນການຈອງ ແລະ ຄຳຕອບການລົງທະບຽນທີ່ຈຳເປັນສຳລັບການເຂົ້າງານ. ພວກເຮົາໃຊ້ຜູ້ໃຫ້ບໍລິການດັ່ງນີ້: PhaJay ແລະ ທະນາຄານຂອງທ່ານ ສຳລັບການຊຳລະເງິນ ແລະ ການຄືນເງິນ; Wenova ສຳລັບສົ່ງລະຫັດຢືນຢັນທາງ SMS; Supabase ສຳລັບການເຂົ້າລະບົບ, ຖານຂໍ້ມູນ ແລະ ການເກັບໄຟລ໌; Railway ແລະ Vercel ສຳລັບ Server ແລະ ເວັບໄຊ; ແລະ Google ຖ້າທ່ານເລືອກເຂົ້າລະບົບດ້ວຍ Google. ຂໍ້ມູນຕິດຕໍ່ຂອງຜູ້ຈັດງານ ສະແດງໃຫ້ສະເພາະຜູ້ດູແລລະບົບ Pasopkan ເທົ່ານັ້ນ. ພວກເຮົາອາດເປີດເຜີຍຂໍ້ມູນເມື່ອກົດໝາຍລາວກຳນົດ ຫຼື ເພື່ອປົກປ້ອງຜູ້ໃຊ້ ແລະ ບໍລິການ. ພວກເຮົາບໍ່ຂາຍຂໍ້ມູນສ່ວນຕົວ.",
    },
    {
      title_en: "6. Cookies and Browser Storage",
      title_lo: "6. Cookies ແລະ Browser Storage",
      content_en:
        "Pasopkan uses only essential browser storage and cookies: to keep you signed in (Supabase), remember your language, and keep the site working, for example returning you to the right page after login. We do not use advertising cookies, tracking pixels, or third-party analytics. Sponsor banners shown on e-tickets are plain images and do not track you. You can clear this storage in your browser settings, but you will be signed out and some features may stop working.",
      content_lo:
        "Pasopkan ໃຊ້ສະເພາະ Browser Storage ແລະ Cookies ທີ່ຈຳເປັນເທົ່ານັ້ນ: ເພື່ອຮັກສາສະຖານະການເຂົ້າລະບົບ (Supabase), ຈື່ພາສາທີ່ທ່ານເລືອກ ແລະ ໃຫ້ເວັບເຮັດວຽກໄດ້ ເຊັ່ນ ພາທ່ານກັບໄປໜ້າເດີມຫຼັງເຂົ້າລະບົບ. ພວກເຮົາບໍ່ໃຊ້ Cookies ໂຄສະນາ, Tracking pixel ຫຼື ລະບົບວິເຄາະຂອງບຸກຄົນທີສາມ. ປ້າຍຜູ້ສະໜັບສະໜູນທີ່ສະແດງເທິງປີ້ ແມ່ນຮູບພາບທຳມະດາ ແລະ ບໍ່ໄດ້ຕິດຕາມທ່ານ. ທ່ານສາມາດລຶບຂໍ້ມູນນີ້ໄດ້ໃນການຕັ້ງຄ່າ Browser, ແຕ່ທ່ານຈະອອກຈາກລະບົບ ແລະ ບາງຟັງຊັນອາດໃຊ້ບໍ່ໄດ້.",
    },
    {
      title_en: "7. Data Security",
      title_lo: "7. ຄວາມປອດໄພຂອງຂໍ້ມູນ",
      content_en:
        "We use reasonable technical and organizational safeguards intended to protect personal information, including encrypted connections where supported and access controls appropriate to our systems. No online service can guarantee absolute security. Please protect your account credentials and contact us if you suspect unauthorized access.",
      content_lo:
        "ພວກເຮົານຳໃຊ້ມາດຕະການດ້ານເຕັກນິກ ແລະການຈັດການຕາມຄວາມເໝາະສົມ ເຊັ່ນ ການເຊື່ອມຕໍ່ແບບເຂົ້າລະຫັດ ແລະການຄວບຄຸມສິດເຂົ້າເຖິງ. ບໍ່ມີບໍລິການອອນລາຍໃດຮັບປະກັນຄວາມປອດໄພໄດ້ 100%. ກະລຸນາປ້ອງກັນບັນຊີຂອງທ່ານ ແລະແຈ້ງພວກເຮົາຖ້າສົງໄສວ່າມີການເຂົ້າເຖິງທີ່ບໍ່ໄດ້ຮັບອະນຸຍາດ.",
    },
    {
      title_en: "8. Data Retention",
      title_lo: "8. ໄລຍະເວລາເກັບຮັກສາຂໍ້ມູນ",
      content_en:
        "We retain personal information for as long as reasonably necessary to provide services, manage bookings and records, resolve disputes, maintain security, and meet applicable legal obligations. Retention periods depend on the type of information and the reason it is needed. We delete or de-identify information when it is no longer required, subject to legitimate retention obligations.",
      content_lo:
        "ພວກເຮົາເກັບຂໍ້ມູນສ່ວນຕົວເທົ່າທີ່ຈຳເປັນຕໍ່ການໃຫ້ບໍລິການ, ຈັດການການຈອງ, ເກັບບັນທຶກ, ແກ້ໄຂຂໍ້ຂັດແຍ່ງ, ຮັກສາຄວາມປອດໄພ ແລະປະຕິບັດຕາມກົດໝາຍ. ໄລຍະເວລາຂຶ້ນກັບປະເພດຂໍ້ມູນ ແລະຈຸດປະສົງ. ເມື່ອບໍ່ຈຳເປັນ ພວກເຮົາຈະລຶບ ຫຼືປັບຂໍ້ມູນໃຫ້ບໍ່ລະບຸຕົວຕົນ ພາຍໃຕ້ພັນທະທາງກົດໝາຍທີ່ກ່ຽວຂ້ອງ.",
    },
    {
      title_en: "9. Access, Correction, and Deletion Requests",
      title_lo: "9. ການຂໍເບິ່ງ, ແກ້ໄຂ ແລະລຶບຂໍ້ມູນ",
      content_en:
        "You may contact us at ladomportal@gmail.com to request access to, correction of, or deletion of personal information associated with your Pasopkan account. We may need to verify your identity before responding. Some booking, financial, or security records may need to be retained where legally required. Removing access to Pasopkan does not automatically delete information retained by Google under Google's own policies.",
      content_lo:
        "ທ່ານສາມາດຕິດຕໍ່ ladomportal@gmail.com ເພື່ອຂໍເບິ່ງ, ແກ້ໄຂ ຫຼືລຶບຂໍ້ມູນສ່ວນຕົວທີ່ກ່ຽວຂ້ອງກັບບັນຊີ Pasopkan. ພວກເຮົາອາດຕ້ອງຢືນຢັນຕົວຕົນກ່ອນດຳເນີນການ. ບັນທຶກການຈອງ, ການເງິນ ຫຼືຄວາມປອດໄພບາງຢ່າງອາດຕ້ອງເກັບໄວ້ຕາມກົດໝາຍ. ການຢຸດໃຊ້ Pasopkan ບໍ່ໄດ້ລຶບຂໍ້ມູນທີ່ Google ເກັບຕາມນະໂຍບາຍຂອງ Google ໂດຍອັດຕະໂນມັດ.",
    },
    {
      title_en: "10. International Processing",
      title_lo: "10. ການປະມວນຜົນຂໍ້ມູນຂ້າມປະເທດ",
      content_en:
        "Our service providers (Supabase, Railway, Vercel and Google) store and process data on servers outside Laos. By creating an account or buying a ticket, you consent to your information being transferred to and processed in those countries for the purposes in this policy. We choose providers that protect data with encryption and access controls.",
      content_lo:
        "ຜູ້ໃຫ້ບໍລິການຂອງພວກເຮົາ (Supabase, Railway, Vercel ແລະ Google) ເກັບ ແລະ ປະມວນຜົນຂໍ້ມູນຢູ່ໃນ Server ນອກ ສປປ ລາວ. ໂດຍການສ້າງບັນຊີ ຫຼື ຊື້ປີ້, ທ່ານຍິນຍອມໃຫ້ຂໍ້ມູນຂອງທ່ານຖືກໂອນໄປ ແລະ ປະມວນຜົນຢູ່ປະເທດເຫຼົ່ານັ້ນ ຕາມຈຸດປະສົງໃນນະໂຍບາຍນີ້. ພວກເຮົາເລືອກຜູ້ໃຫ້ບໍລິການທີ່ປົກປ້ອງຂໍ້ມູນດ້ວຍການເຂົ້າລະຫັດ ແລະ ການຄວບຄຸມສິດເຂົ້າເຖິງ.",
    },
    {
      title_en: "11. Policy Changes and Contact",
      title_lo: "11. ການປ່ຽນແປງນະໂຍບາຍ ແລະການຕິດຕໍ່",
      content_en:
        "We may update this Privacy Policy as our services or legal requirements change. The latest version will be available at https://pasopkan.la/privacy. For privacy questions or requests, email ladomportal@gmail.com.",
      content_lo:
        "ພວກເຮົາອາດປັບປຸງນະໂຍບາຍນີ້ເມື່ອບໍລິການ ຫຼືຂໍ້ກຳນົດທາງກົດໝາຍປ່ຽນແປງ. ສະບັບຫຼ້າສຸດຈະຢູ່ທີ່ https://pasopkan.la/privacy. ຖ້າມີຄຳຖາມ ຫຼືຄຳຮ້ອງກ່ຽວກັບຂໍ້ມູນ ກະລຸນາສົ່ງອີເມວຫາ ladomportal@gmail.com.",
    },
  ],
};

export const DEFAULT_HERO_SLIDES: HeroSlide[] = [
  {
    id: "slide-3",

    imageUrl:
      "https://images.unsplash.com/photo-1540611025311-01df3cef54b5?auto=format&fit=crop&q=80",

    title_en: "Vientiane Patuxai Exploration",

    title_lo: "ປະຕູໄຊ ນະຄອນຫຼວງວຽງຈັນ",
  },

  {
    id: "slide-4",

    imageUrl:
      "https://images.unsplash.com/photo-1544644181-1484b3fdfc62?auto=format&fit=crop&q=80",

    title_en: "Luang Prabang Kuang Si Falls",

    title_lo: "ຕາດກວາງຊີ ຫຼວງພະບາງ",
  },

  {
    id: "slide-5",

    imageUrl:
      "https://images.unsplash.com/photo-1579451861283-a2239070aaa9?auto=format&fit=crop&q=80",

    title_en: "Vang Vieng Kayaking",

    title_lo: "ພາຍເຮືອຄາຍັກ ວັງວຽງ",
  },
];

export const DEFAULT_HOME_HERO_SETTINGS: HomeHeroSettings = {
  mainTitle_en: "Your Next Adventure Awaits",

  mainTitle_lo: "ປະສົບການໃໝ່ໆລໍຖ້າທ່ານຢູ່",

  heroSub_en: "Discover Great Experiences",

  heroSub_lo: "ຄົ້ນພົບປະສົບການທີ່ດີເລີດ",

  slideIntervalSeconds: 5,

  slides: DEFAULT_HERO_SLIDES,
};

export const DEFAULT_ORGANIZER_TERMS_SETTINGS: OrganizerTermsSettings = {
  title_en: "Organizer Terms & Conditions",

  title_lo: "ຂໍ້ກຳນົດ ແລະ ເງື່ອນໄຂສຳລັບຜູ້ຈັດງານ",

  intro_en:
    "By creating events on Pasopkan, you agree to the following terms and conditions:",

  intro_lo:
    "ໂດຍການສ້າງ event ເທິງ Pasopkan, ທ່ານຕົກລົງເຫັນດີກັບຂໍ້ກຳນົດ ແລະ ເງື່ອນໄຂດັ່ງຕໍ່ໄປນີ້:",

  sections: [
    {
      id: "term-1",

      title_en: "Information Accuracy",

      title_lo: "ຄວາມຖືກຕ້ອງຂອງຂໍ້ມູນ",

      content_en:
        "You are responsible for the accuracy of all event information provided.",

      content_lo:
        "ທ່ານຕ້ອງຮັບຜິດຊອບຕໍ່ຄວາມຖືກຕ້ອງຂອງຂໍ້ມູນ event ທັງໝົດທີ່ໃຫ້ມາ.",

      icon: "file-check",
    },

    {
      id: "term-2",

      title_en: "Review & Approval",

      title_lo: "ການກວດສອບ ແລະ ອະນຸມັດ",

      content_en:
        "Pasopkan reserves the right to review and approve all events before they are published.",

      content_lo:
        "Pasopkan ສະຫງວນສິດໃນການກວດສອບ ແລະ ອະນຸມັດທຸກ event ກ່ອນທີ່ຈະຖືກເຜີຍແຜ່.",

      icon: "shield-check",
    },

    {
      id: "term-3",

      title_en: "Legal Compliance",

      title_lo: "ການປະຕິບັດຕາມກົດໝາຍ",

      content_en:
        "You must comply with all local laws and regulations regarding event organization and ticket sales.",

      content_lo:
        "ທ່ານຕ້ອງປະຕິບັດຕາມກົດໝາຍ ແລະ ລະບຽບການທ້ອງຖິ່ນທັງໝົດກ່ຽວກັບການຈັດ event ແລະ ການຂາຍປີ້.",

      icon: "alert-circle",
    },

    {
      id: "term-4",

      title_en: "Processing Fees",

      title_lo: "ຄ່າທຳນຽມການປະມວນຜົນ",

      content_en:
        "Pasopkan deducts a service fee from your ticket sales before paying you out. The standard fee is 10% of ticket sales, unless a different rate is agreed with Pasopkan in writing.",

      content_lo:
        "Pasopkan ຈະຫັກຄ່າບໍລິການຈາກຍອດຂາຍປີ້ຂອງທ່ານກ່ອນໂອນເງິນໃຫ້ທ່ານ. ຄ່າບໍລິການມາດຕະຖານແມ່ນ 10% ຂອງຍອດຂາຍປີ້, ເວັ້ນເສຍແຕ່ໄດ້ຕົກລົງອັດຕາອື່ນກັບ Pasopkan ເປັນລາຍລັກອັກສອນ.",

      icon: "dollar-sign",
    },

    {
      id: "term-5",

      title_en: "Cancellations & Refunds",

      title_lo: "ການຍົກເລີກ ແລະ ການຄືນເງິນ",

      content_en:
        "You choose whether your event allows refunds. If it does, buyers can request a refund of their whole order until 48 hours before the event starts, and Pasopkan reviews each request. If you cancel the event, every buyer is entitled to a full refund. Refunded orders are not included in your payout. If you postpone or change the event, tell Pasopkan and your buyers promptly.",

      content_lo:
        "ທ່ານເປັນຜູ້ເລືອກວ່າກິດຈະກຳຂອງທ່ານອະນຸຍາດໃຫ້ຄືນເງິນຫຼືບໍ່. ຖ້າອະນຸຍາດ, ຜູ້ຊື້ສາມາດຮ້ອງຂໍຄືນເງິນທັງຄຳສັ່ງຊື້ໄດ້ຈົນເຖິງ 48 ຊົ່ວໂມງກ່ອນງານເລີ່ມ ແລະ Pasopkan ຈະກວດສອບທຸກຄຳຮ້ອງ. ຖ້າທ່ານຍົກເລີກກິດຈະກຳ, ຜູ້ຊື້ທຸກຄົນມີສິດໄດ້ຮັບເງິນຄືນເຕັມຈຳນວນ. ຄຳສັ່ງຊື້ທີ່ຄືນເງິນແລ້ວຈະບໍ່ຖືກນັບເຂົ້າໃນຍອດເງິນທີ່ໂອນໃຫ້ທ່ານ. ຖ້າທ່ານເລື່ອນ ຫຼື ປ່ຽນແປງກິດຈະກຳ, ກະລຸນາແຈ້ງ Pasopkan ແລະ ຜູ້ຊື້ໂດຍໄວ.",

      icon: "refresh-ccw",
    },

    {
      id: "term-6",

      title_en: "Payout Schedule",

      title_lo: "ກຳນົດເວລາການຖອນເງິນ",

      content_en:
        "Ticket sale payouts are processed weekly or within 3-5 business days after the successful completion of the event.",

      content_lo:
        "ການໂອນເງິນຍອດຂາຍປີ້ຈະຖືກດຳເນີນການເປັນລາຍອາທິດ ຫຼື ພາຍໃນ 3-5 ວັນລັດຖະການຫຼັງຈາກ event ສິ້ນສຸດລົງຢ່າງສຳເລັດ.",

      icon: "calendar",
    },

    {
      id: "term-7",

      title_en: "Content & Copyright",

      title_lo: "ລິຂະສິດ ແລະ ເນື້ອຫາ",

      content_en:
        "You must own or have explicit rights to all media, trademarks, and content uploaded for your event listing.",

      content_lo:
        "ທ່ານຕ້ອງເປັນເຈົ້າຂອງ ຫຼື ມີສິດຢ່າງຖືກຕ້ອງໃນການນຳໃຊ້ສື່, ເຄື່ອງໝາຍການຄ້າ ແລະ ເນື້ອຫາທັງໝົດທີ່ອັບໂຫຼດ.",

      icon: "file-text",
    },

    {
      id: "term-8",

      title_en: "Safety & Security",

      title_lo: "ຄວາມປອດໄພ ແລະ ຄວາມສະຫງົບ",

      content_en:
        "Organizers must ensure adequate security, health, and safety protocols are in place for physical attendees.",

      content_lo:
        "ຜູ້ຈັດງານຕ້ອງຮັບປະກັນວ່າມີມາດຕະການຮັກສາຄວາມປອດໄພ, ສຸຂະພາບ ແລະ ຄວາມສະຫງົບຮຽບຮ້ອຍທີ່ພຽງພໍ.",

      icon: "shield-alert",
    },

    {
      id: "term-9",

      title_en: "Community Guidelines",

      title_lo: "ແນວທາງປະຕິບັດ ແລະ ກົດລະບຽບຊຸມຊົນ",

      content_en:
        "You must maintain professional conduct and adhere to our community guidelines, promoting respectful interactions with all attendees.",

      content_lo:
        "ທ່ານຕ້ອງຮັກສາການປະພຶດທີ່ເປັນມືອາຊີບ ແລະ ປະຕິບັດຕາມແນວທາງຂອງຊຸມຊົນຂອງພວກເຮົາ, ສົ່ງເສີມການພົວພັນທີ່ດີກັບຜູ້ເຂົ້າຮ່ວມທຸກຄົນ.",

      icon: "globe",
    },
  ],
};

export const DEFAULT_TICKET_SPONSOR_SETTINGS: TicketSponsorSettings = {
  // Safe empty state for the E-Ticket preview. Sponsor data must come from the
  // backend; do not seed a real partner name/image into the UI as demo data.
  isEnabled: true,

  label_en: "Sponsored by",

  label_lo: "ສະໜັບສະໜູນໂດຍ",

  adName: "",

  adBannerUrl: "",

  adWebsiteUrl: "",

  isActive: false,

  hasSchedule: false,

  startDate: "",

  endDate: "",

  defaultBannerUrl: "/Pasopkan ads.png",

  defaultWebsiteUrl: "https://pasopkan.com",

  sponsors: [],
};

// ==========================================

// PERSISTENCE HELPER FUNCTIONS

// ==========================================

// Backend is the single source of truth for remotely managed site settings.
// Defaults are used only when the Backend confirms no value has been saved yet.

async function getSettings<T>(docId: string, defaultValue: T): Promise<T> {
  const res = await api.get<{ data: T | null }>(
    `/site-settings/${encodeURIComponent(docId)}`,
    { throwOnError: true },
  );
  if (!res.ok) {
    throw new Error(res.error || `Unable to load site setting: ${docId}`);
  }
  return res.data?.data ?? defaultValue;
}

// Save remotely managed settings only through the Backend API.

async function saveSettings<T extends object>(
  docId: string,
  data: T,
): Promise<void> {
  try {
    await api.put<{ data: T }>(
      `/admin/site-settings/${encodeURIComponent(docId)}`,
      { data },
      { throwOnError: true },
    );
  } catch (error) {
    console.error(`Backend API save failed for site_settings/${docId}:`, error);
    throw error;
  }
}

// Contact

export async function getContactSettings(): Promise<ContactSettings> {
  return getSettings<ContactSettings>("contact_us", DEFAULT_CONTACT_SETTINGS);
}

export async function saveContactSettings(
  settings: ContactSettings,
): Promise<void> {
  await saveSettings<ContactSettings>("contact_us", settings);
}

// Support

export async function getSupportSettings(): Promise<SupportSettings> {
  return getSettings<SupportSettings>("support", DEFAULT_SUPPORT_SETTINGS);
}

export async function saveSupportSettings(
  settings: SupportSettings,
): Promise<void> {
  await saveSettings<SupportSettings>("support", settings);
}

// Terms

export async function getTermsSettings(): Promise<TermsSettings> {
  return getSettings<TermsSettings>("terms_conditions", DEFAULT_TERMS_SETTINGS);
}

export async function saveTermsSettings(
  settings: TermsSettings,
): Promise<void> {
  await saveSettings<TermsSettings>("terms_conditions", settings);
}

// Privacy

export async function getPrivacySettings(): Promise<PrivacySettings> {
  return getSettings<PrivacySettings>("privacy_policy", DEFAULT_PRIVACY_SETTINGS);
}

export async function savePrivacySettings(
  settings: PrivacySettings,
): Promise<void> {
  await saveSettings<PrivacySettings>("privacy_policy", settings);
}

// Organizer Terms & Conditions

export async function getOrganizerTermsSettings(): Promise<OrganizerTermsSettings> {
  return getSettings<OrganizerTermsSettings>(
    "organizer_terms",
    DEFAULT_ORGANIZER_TERMS_SETTINGS,
  );
}

export async function saveOrganizerTermsSettings(
  settings: OrganizerTermsSettings,
): Promise<void> {
  await saveSettings<OrganizerTermsSettings>("organizer_terms", settings);
}

// Home Hero & Slides

export async function getHomeHeroSettings(): Promise<HomeHeroSettings> {
  return getSettings<HomeHeroSettings>("home_hero", DEFAULT_HOME_HERO_SETTINGS);
}

export async function saveHomeHeroSettings(
  settings: HomeHeroSettings,
): Promise<void> {
  await saveSettings<HomeHeroSettings>("home_hero", settings);

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("pasopkan_home_hero_updated", { detail: settings }),
    );
  }
}

// Login page picture (the left side, on computers)

export interface LoginPictureSettings {
  /** Empty: the page shows its orange ticket. */
  imageUrl: string;
  /** The logo and a sentence on top; off when the picture already has them. */
  showText: boolean;
  /** Another sentence than the usual one; may be empty. */
  text_en: string;
  text_lo: string;
}

export const DEFAULT_LOGIN_PICTURE_SETTINGS: LoginPictureSettings = {
  imageUrl: "",
  showText: true,
  text_en: "",
  text_lo: "",
};

export async function getLoginPictureSettings(): Promise<LoginPictureSettings> {
  const saved = await getSettings<Partial<LoginPictureSettings>>("login_picture", {});
  return { ...DEFAULT_LOGIN_PICTURE_SETTINGS, ...saved };
}

/** Returns the settings as stored: the server swaps an uploaded picture for its address. */
export async function saveLoginPictureSettings(
  settings: LoginPictureSettings,
): Promise<LoginPictureSettings> {
  await saveSettings<LoginPictureSettings>("login_picture", settings);
  return getLoginPictureSettings();
}

// Ticket Sponsors Settings

export async function getTicketSponsorSettings(): Promise<TicketSponsorSettings> {
  // Unlike general site content, sponsor settings must never silently fall
  // back to cached or hardcoded partner data when the backend is unavailable.
  const response = await api.get<{ data: TicketSponsorSettings | null }>(
    "/site-settings/ticket_sponsors",
    { throwOnError: true },
  );
  if (!response.data) throw new Error("Empty ticket sponsor settings response");
  if (!response.data.data) {
    localStorage.removeItem("pasopkan_setting_ticket_sponsors");
    return { ...DEFAULT_TICKET_SPONSOR_SETTINGS, sponsors: [] };
  }
  return response.data.data;
}

export async function saveTicketSponsorSettings(
  settings: TicketSponsorSettings,
): Promise<void> {
  await saveSettings<TicketSponsorSettings>("ticket_sponsors", settings);

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("pasopkan_sponsors_updated", { detail: settings }),
    );
  }
}
