import { createHmac, timingSafeEqual } from "node:crypto";
import { HttpError } from "../middlewares/error.middleware.ts";
import {
  ProviderRefusedError,
  type PaymentCheckoutMethod,
  type PaymentProvider,
  type VerifiedPaymentWebhook,
} from "./payment-provider.ts";

type Json = Record<string, unknown>;

const asObject = (value: unknown): Json =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {};
const asString = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const asNumber = (value: unknown) => {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : NaN;
};

/** PhaJay reports card payments (JDB / 2C2P) with paymentMethod CREDIT_CARD, usually in USD. */
const isCardMethod = (value: unknown) =>
  asString(value).toUpperCase().replace(/[\s-]/g, "_") === "CREDIT_CARD";

const BANK_QR_METHODS = new Set(["bcel", "ldb", "jdb", "ib", "stb", "apb", "m-money"]);

function mapPaymentStatus(value: unknown): "paid" | "failed" | "pending" | "refunded" {
  const status = asString(value).toUpperCase();
  if (["PAYMENT_COMPLETED", "COMPLETED", "SUCCESS", "SUCCESSFULLY", "PAID"].includes(status))
    return "paid";
  if (["REFUNDED", "REFUND_COMPLETED", "REFUND_SUCCESS"].includes(status)) return "refunded";
  if (["FAILED", "PAYMENT_FAILED", "CANCEL", "CANCELLED", "CANCELED"].includes(status))
    return "failed";
  return "pending";
}

function mapRefundStatus(value: unknown): "succeeded" | "processing" | "failed" {
  const status = asString(value).toUpperCase();
  if (["SUCCESS", "SUCCESSFULLY", "SUCCEEDED", "COMPLETED", "REFUNDED"].includes(status))
    return "succeeded";
  if (["FAILED", "REJECTED", "CANCEL", "CANCELLED", "CANCELED"].includes(status)) return "failed";
  return "processing";
}

function safeDigestMatch(supplied: string, expected: string): boolean {
  const left = Buffer.from(supplied.trim());
  const right = Buffer.from(expected.trim());
  return left.length === right.length && timingSafeEqual(left, right);
}

/** 4xx answers that do not prove the request was refused: timeout, conflict, too early, rate limit. */
const UNCLEAR_CLIENT_ERRORS = new Set([408, 409, 425, 429]);

export class PhajayProvider implements PaymentProvider {
  readonly id = "phajay";
  private readonly config: {
    baseUrl: string;
    apiKey: string;
    webhookSecret: string;
    environment: "sandbox" | "production";
  };

  constructor(config: {
    baseUrl: string;
    apiKey: string;
    webhookSecret: string;
    environment: "sandbox" | "production";
  }) {
    this.config = config;
  }

  private async request(path: string, init: RequestInit, auth: "basic" | "secretKey") {
    const response = await fetch(new URL(path, this.config.baseUrl), {
      ...init,
      signal: AbortSignal.timeout(15_000),
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(auth === "basic"
          ? { Authorization: `Basic ${Buffer.from(this.config.apiKey).toString("base64")}` }
          : { secretKey: this.config.apiKey }),
        ...init.headers,
      },
    });
    const payload = asObject(await response.json().catch(() => ({})));
    if (!response.ok) {
      const message =
        asString(payload.message) || asString(payload.error) || "PhaJay request failed";
      if (
        response.status >= 400 &&
        response.status < 500 &&
        !UNCLEAR_CLIENT_ERRORS.has(response.status)
      )
        throw new ProviderRefusedError(message);
      throw new HttpError(502, message);
    }
    return payload;
  }

  private async createPaymentLink(input: {
    merchantReference: string;
    amountKip: number;
    idempotencyKey: string;
  }) {
    const path =
      this.config.environment === "sandbox"
        ? "/v1/api/test/payment/get-payment-link"
        : "/v1/api/link/payment-link";
    const data = await this.request(
      path,
      {
        method: "POST",
        body: JSON.stringify({
          orderNo: input.merchantReference,
          amount: input.amountKip,
          description: `Pasopkan order ${input.merchantReference}`,
          tag1: input.merchantReference,
          tag2: input.idempotencyKey,
        }),
      },
      "basic",
    );
    const row = asObject(data.data);
    const checkoutUrl =
      asString(data.redirectURL) ||
      asString(data.paymentUrl) ||
      asString(row.redirectURL) ||
      asString(row.paymentUrl);
    const qrCode = asString(data.qrCode) || asString(row.qrCode) || null;
    if (!checkoutUrl && !qrCode) throw new HttpError(502, "PhaJay did not return a payment link");
    return {
      // Payment Link creation returns linkCode rather than the settled
      // transactionId. Persist the actual transactionId only after the signed
      // callback unless transactionId is explicitly returned.
      transactionId: asString(data.transactionId) || asString(row.transactionId) || null,
      checkoutUrl: checkoutUrl || null,
      ...(qrCode ? { qrCode } : {}),
    };
  }

  async createCheckout(input: {
    merchantReference: string;
    amountKip: number;
    currency: string;
    idempotencyKey: string;
    returnUrl: string;
    paymentMethod?: PaymentCheckoutMethod;
  }) {
    if (input.currency !== "LAK") throw new HttpError(422, "PhaJay Payment Link requires LAK");

    const method = input.paymentMethod;
    const bodyPayload = JSON.stringify({
      orderNo: input.merchantReference,
      amount: input.amountKip,
      description: `Pasopkan order ${input.merchantReference}`,
      tag1: input.merchantReference,
      tag2: input.idempotencyKey,
    });

    if (method && BANK_QR_METHODS.has(method)) {
      try {
        const data = await this.request(
          `/v1/api/payment/generate-${method}-qr`,
          { method: "POST", body: bodyPayload },
          "secretKey",
        );
        const row = asObject(data.data);
        const qrCode = asString(data.qrCode) || asString(row.qrCode) || null;
        const deepLink =
          asString(data.link) ||
          asString(row.link) ||
          asString(data.deepLink) ||
          asString(row.deepLink) ||
          asString(data.deeplink) ||
          asString(row.deeplink) ||
          null;
        const checkoutUrl =
          asString(data.redirectURL) ||
          asString(data.paymentUrl) ||
          asString(row.redirectURL) ||
          asString(row.paymentUrl) ||
          (deepLink && /^https?:\/\//i.test(deepLink) ? deepLink : null);
        const transactionId =
          asString(data.transactionId) ||
          asString(row.transactionId) ||
          asString(data.linkCode) ||
          asString(row.linkCode) ||
          null;
        if (qrCode || checkoutUrl || deepLink) {
          return {
            transactionId,
            checkoutUrl,
            deepLink,
            ...(qrCode ? { qrCode } : {}),
          };
        }
      } catch (err) {
        if (this.config.environment !== "sandbox") throw err;
      }
      if (this.config.environment === "sandbox") {
        return this.createPaymentLink(input);
      }
      throw new HttpError(502, "PhaJay did not return a QR code");
    }

    if (method === "credit_card") {
      try {
        const data = await this.request(
          "/v1/api/jdb2c2p/payment/payment-link",
          { method: "POST", body: bodyPayload },
          "basic",
        );
        const row = asObject(data.data);
        const checkoutUrl =
          asString(data.paymentUrl) ||
          asString(data.redirectURL) ||
          asString(row.paymentUrl) ||
          asString(row.redirectURL) ||
          null;
        const transactionId =
          asString(data.transactionId) ||
          asString(row.transactionId) ||
          asString(data.linkCode) ||
          asString(row.linkCode) ||
          null;
        if (checkoutUrl) {
          return {
            transactionId,
            checkoutUrl,
          };
        }
      } catch (err) {
        if (this.config.environment !== "sandbox") throw err;
      }
      if (this.config.environment === "sandbox") {
        return this.createPaymentLink(input);
      }
      throw new HttpError(502, "PhaJay did not return a credit card payment link");
    }

    return this.createPaymentLink(input);
  }

  async verifyWebhook(input: {
    rawBody: Buffer;
    headers: import("node:http").IncomingHttpHeaders;
    webhookSecret: string;
  }): Promise<VerifiedPaymentWebhook> {
    const header =
      input.headers["x-signature"] ??
      input.headers["x-phajay-signature"] ??
      input.headers["x-webhook-signature"];
    const suppliedRaw = Array.isArray(header) ? header[0] : header;
    const supplied = asString(suppliedRaw).replace(/^sha256=/i, "");
    if (!supplied) throw new HttpError(401, "Missing PhaJay webhook signature");
    const expectedBase64 = createHmac("sha256", input.webhookSecret)
      .update(input.rawBody)
      .digest("base64");
    const expectedHex = createHmac("sha256", input.webhookSecret)
      .update(input.rawBody)
      .digest("hex");
    if (!safeDigestMatch(supplied, expectedBase64) && !safeDigestMatch(supplied, expectedHex))
      throw new HttpError(401, "Invalid PhaJay webhook signature");

    let payload: Json;
    try {
      payload = asObject(JSON.parse(input.rawBody.toString("utf8")));
    } catch {
      throw new HttpError(400, "Invalid PhaJay webhook JSON");
    }
    const nested = asObject(payload.data);
    const transactionId =
      asString(payload.transactionId) ||
      asString(nested.transactionId) ||
      asString(payload.linkCode) ||
      asString(nested.linkCode);
    const merchantReference =
      asString(payload.orderNo) ||
      asString(nested.orderNo) ||
      asString(payload.tag1) ||
      asString(nested.tag1) ||
      transactionId;
    const amountKip = asNumber(
      payload.txnAmount ?? payload.amount ?? nested.txnAmount ?? nested.amount,
    );
    const currency = (
      asString(
        payload.sourceCurrency ?? payload.currency ?? nested.sourceCurrency ?? nested.currency,
      ) || "LAK"
    ).toUpperCase();
    const isCardPayment = isCardMethod(payload.paymentMethod ?? nested.paymentMethod);
    const linkCode = asString(payload.linkCode) || asString(nested.linkCode);
    // Kip amounts are whole numbers; a card payment reported in USD can have cents.
    const amountValid =
      currency === "LAK" || !isCardPayment
        ? Number.isSafeInteger(amountKip) && amountKip > 0
        : Number.isFinite(amountKip) && amountKip > 0;
    if (!transactionId || !merchantReference || !amountValid)
      throw new HttpError(400, "Incomplete PhaJay webhook payload");
    return {
      transactionId,
      merchantReference,
      amountKip,
      currency,
      outcome: mapPaymentStatus(payload.status ?? nested.status ?? payload.message),
      ...(isCardPayment ? { isCardPayment: true } : {}),
      ...(linkCode && linkCode !== transactionId ? { linkCode } : {}),
    };
  }

  async checkTransaction(transactionId: string) {
    let data: Json;
    try {
      data = await this.request(
        `/v1/api/payment/check-transaction/status/${encodeURIComponent(transactionId)}`,
        { method: "GET" },
        "basic",
      );
    } catch {
      data = await this.request(
        `/v1/api/payment/status/${encodeURIComponent(transactionId)}`,
        { method: "GET" },
        "secretKey",
      );
    }
    const row = asObject(data.data);
    const source = Object.keys(row).length ? row : data;
    return {
      transactionId: asString(source.transactionId) || transactionId,
      outcome: mapPaymentStatus(
        source.status ??
          data.status ??
          (source.isPaid === true || data.isPaid === true ? "PAID" : "PENDING"),
      ),
      amountKip: Number.isSafeInteger(asNumber(source.txnAmount ?? source.amount ?? data.amount))
        ? asNumber(source.txnAmount ?? source.amount ?? data.amount)
        : undefined,
      currency:
        asString(source.sourceCurrency ?? source.currency ?? data.currency).toUpperCase() ||
        undefined,
      ...(isCardMethod(source.paymentMethod ?? data.paymentMethod) ? { isCardPayment: true } : {}),
    };
  }

  async refund(input: {
    transactionId: string;
    amountKip: number;
    currency: string;
    idempotencyKey: string;
  }) {
    const data = await this.request(
      "/v1/api/refund",
      { method: "POST", body: JSON.stringify({ transactionId: input.transactionId }) },
      "secretKey",
    );
    const row = asObject(data.data);
    const refundId = asString(row.id) || asString(data.id);
    if (!refundId) throw new HttpError(502, "PhaJay did not return a refund bill ID");
    return { refundId, status: mapRefundStatus(row.status ?? data.status) };
  }

  async checkRefund(refundId: string) {
    const data = await this.request(
      `/v1/api/refund/${encodeURIComponent(refundId)}`,
      { method: "GET" },
      "secretKey",
    );
    const row = asObject(data.data);
    return { status: mapRefundStatus(row.status ?? data.status) };
  }
}
