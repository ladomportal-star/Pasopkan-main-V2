import { HttpError } from "../middlewares/error.middleware.ts";
import type { IncomingHttpHeaders } from "node:http";

export type PaymentCheckoutMethod =
  "bcel" | "ldb" | "jdb" | "ib" | "stb" | "apb" | "m-money" | "credit_card" | "payment_link";

/** Provider-neutral, verified webhook data. Implementations MUST verify the
 * exact raw request bytes and reject invalid signatures before returning. */
export interface VerifiedPaymentWebhook {
  transactionId: string;
  merchantReference: string;
  /** Amount in the reported currency. Whole kip for LAK; may have decimals for a card
   *  payment reported in USD. */
  amountKip: number;
  currency: string;
  outcome: "paid" | "failed" | "pending" | "refunded";
  /** True for a card payment. Card gateways may report the charge in USD, so the amount
   *  cannot be compared with the order's LAK total; match on the transaction ID instead. */
  isCardPayment?: boolean;
  /** PhaJay payment-link code, when the webhook carries one alongside the transaction ID. */
  linkCode?: string;
}

export interface PaymentProvider {
  readonly id: string;
  verifyWebhook(input: {
    rawBody: Buffer;
    headers: IncomingHttpHeaders;
    webhookSecret: string;
  }): Promise<VerifiedPaymentWebhook>;
  createCheckout(input: {
    merchantReference: string;
    amountKip: number;
    currency: string;
    idempotencyKey: string;
    returnUrl: string;
    paymentMethod?: PaymentCheckoutMethod;
  }): Promise<{
    transactionId: string | null;
    checkoutUrl: string | null;
    deepLink?: string | null;
    qrCode?: string | null;
  }>;
  checkTransaction(transactionId: string): Promise<{
    outcome: "paid" | "failed" | "pending" | "refunded";
    transactionId: string;
    amountKip?: number;
    currency?: string;
    isCardPayment?: boolean;
  }>;
  refund(input: {
    transactionId: string;
    amountKip: number;
    currency: string;
    idempotencyKey: string;
  }): Promise<{ refundId: string; status: "succeeded" | "processing" | "failed" }>;
  checkRefund(refundId: string): Promise<{ status: "succeeded" | "processing" | "failed" }>;
}

/** The provider answered and clearly refused the request, so it did nothing. A timeout, a lost
 *  reply or a provider-side error is never this: the request may still have gone through. */
export class ProviderRefusedError extends HttpError {
  constructor(message: string) {
    super(502, message);
  }
}
