export interface BankAccountInfo {
  bankName: string;
  accountName: string;
  accountNumber: string;
  /** When the bank details last changed; null when no change has been recorded. */
  updatedAt?: string | null;
}

export interface PayoutBill {
  id: string;
  status: string;
  eventTitle?: string;
  organizer?: string;
  revenue?: number;
  platformFeePercent?: number;
  platformFeeAmount?: number;
  payoutAmount?: number;
  bankInfo?: BankAccountInfo;
  billImage?: string;
  completedDate?: string;
  reference?: string;
  // Alternate display shape used by the payout-history table
  date?: string;
  event?: string;
  account?: string;
  accountName?: string;
  grossAmount?: number;
  platformFee?: number;
  amount?: number;
  receiptUrl?: string;
}

export interface TicketZone {
  name: string;
  price: number;
  capacity: number;
  sold: number;
}

export interface EventData {
  id: string | number;
  title: string;
  date: string;
  time?: string;
  image: string;
  location?: string;
  status?: string;
  totalTickets?: number;
  soldTickets?: number;
  revenue?: number;
  zones?: TicketZone[];
}

export interface UserProfile {
  name: string;
  email: string;
  phone?: string;
  avatar?: string;
}

export interface EventReview {
  id: string;
  eventId: string;
  userId: string;
  rating: number;
  comment: string;
  date: string;
}

export interface AppNotification {
  id: string;
  title: string;
  titleLo?: string;
  message: string;
  messageLo?: string;
  type?: 'upcomingEvent' | 'noted' | 'ticket' | 'promo' | 'verified' | 'system' | string;
  /** Deep-link context, e.g. { eventId, orderId } */
  data?: Record<string, string>;
  isUnread: boolean;
  /** ISO timestamp from the server; the "x minutes ago" text is derived from it. */
  createdAt: string;
  eventId?: string;
  organizerEmail?: string;
  rejectionReason?: string;
  status?: 'approved' | 'rejected' | 'pending' | string;
  link?: string;
}

export interface NotificationPreferences {
  pushEnabled: boolean;
  emailEnabled: boolean;
  systemUpdatesEnabled: boolean;
  eventStatusEnabled: boolean;
  refundsEnabled: boolean;
  payoutsEnabled: boolean;
  /** Organizer WhatsApp sales alerts: off, every paid order, or a daily summary at 16:00 (Laos time). */
  whatsappMode?: 'off' | 'instant' | 'daily';
  whatsappPhone?: string | null;
  /** Every number that gets the alerts, main number first (up to 5). */
  whatsappPhones?: string[];
  whatsappLanguage?: 'lo' | 'en';
  whatsappOptInAt?: string | null;
  /** True for organizers once the server has WhatsApp set up. Read-only. */
  whatsappAvailable?: boolean;
  updatedAt?: string;
}
