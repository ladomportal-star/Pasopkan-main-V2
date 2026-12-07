import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../config/env.ts";
import { prisma } from "../lib/prisma.ts";
import { logger } from "../utils/logger.ts";
import { isLaoMobilePhone, normalizeLaoMobilePhone } from "../utils/phone.ts";

export class SmsHookError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly uncertain = false,
  ) {
    super(message);
  }
}

type HookHeaders = { id?: string; timestamp?: string; signature?: string };
type HookPayload = {
  user?: { phone?: unknown; phone_change?: unknown };
  sms?: { phone?: unknown; otp?: unknown };
};

function signingKeys(secret: string): Buffer[] {
  return secret
    .split("|")
    .map((part) => part.trim().replace(/^v1,/, ""))
    .filter((part) => /^whsec_[A-Za-z0-9+/]+={0,2}$/.test(part))
    .map((part) => Buffer.from(part.slice("whsec_".length), "base64"))
    .filter((key) => key.length >= 24);
}

/** Verify Standard Webhooks using the unmodified body, before JSON parsing. */
export function verifySmsHook(
  body: Buffer,
  headers: HookHeaders,
  secret: string,
  now = Date.now(),
) {
  const { id, timestamp, signature } = headers;
  if (!id || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) return false;
  if (!timestamp || !/^\d{10}$/.test(timestamp)) return false;
  const seconds = Number(timestamp);
  if (!Number.isSafeInteger(seconds) || Math.abs(now - seconds * 1000) > 5 * 60_000) return false;
  if (!signature) return false;

  const signed = Buffer.concat([Buffer.from(`${id}.${timestamp}.`), body]);
  const provided = signature
    .split(/\s+/)
    .filter((part) => /^v1,[A-Za-z0-9+/]+={0,2}$/.test(part))
    .map((part) => Buffer.from(part.slice(3), "base64"));

  for (const key of signingKeys(secret)) {
    const expected = createHmac("sha256", key).update(signed).digest();
    if (
      provided.some((value) => value.length === expected.length && timingSafeEqual(value, expected))
    )
      return true;
  }
  return false;
}

function parsePayload(body: Buffer) {
  let payload: HookPayload;
  try {
    payload = JSON.parse(body.toString("utf8")) as HookPayload;
  } catch {
    throw new SmsHookError(400, "Invalid SMS hook payload");
  }
  // sms.phone is the actual recipient for phone_change; user.phone may still be the old number.
  // Supabase can include phone_change as an empty string for ordinary sign-in.
  const recipient = [
    payload.sms?.phone,
    payload.user?.phone_change,
    payload.user?.phone,
    (payload as { phone?: unknown }).phone,
  ].find((value): value is string => typeof value === "string" && value.trim().length > 0);
  const rawOtp = payload.sms?.otp;
  const otp = rawOtp !== undefined && rawOtp !== null ? String(rawOtp).trim() : "";
  // Supabase may store a Lao phone with or without its leading +. Normalize only
  // recognized Lao mobile formats; never send to an arbitrary recipient.
  if (typeof recipient !== "string") throw new SmsHookError(400, "Invalid SMS hook recipient");
  const normalized = normalizeLaoMobilePhone(recipient);
  if (!isLaoMobilePhone(normalized)) throw new SmsHookError(400, "Invalid SMS hook recipient");
  if (!/^\d{4,10}$/.test(otp)) {
    throw new SmsHookError(400, "Invalid SMS hook OTP");
  }
  return { phoneNumber: normalized.slice(4), otp };
}

function checkedWenovaConfig() {
  const { wenovaToken, wenovaScriptId, header, apiUrl } = env.smsHook;
  const cleanScriptId = wenovaScriptId ? Number(wenovaScriptId.replace(/\D/g, "")) : undefined;
  const scriptId = !wenovaToken && cleanScriptId ? cleanScriptId : undefined;
  if (
    (!wenovaToken && !scriptId) ||
    (!wenovaToken && wenovaScriptId && (!Number.isSafeInteger(scriptId) || (scriptId ?? 0) <= 0)) ||
    !/^[A-Za-z0-9_-]{2,32}$/.test(header) ||
    !apiUrl.startsWith("https://")
  ) {
    throw new SmsHookError(503, "SMS delivery is not configured");
  }
  return { wenovaToken, scriptId, header, apiUrl };
}

function checkedConfig() {
  const secret = env.smsHook.secret;
  if (!signingKeys(secret).length) throw new SmsHookError(503, "SMS delivery is not configured");
  return { secret, ...checkedWenovaConfig() };
}

/**
 * Provider text for logs only: digit runs (OTPs, phone numbers) are masked and the
 * length is capped so a reflected request can never leak a code into the logs.
 */
export function redactProviderText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const clean = value
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\d{4,}/g, "[digits]");
  return clean.length > 200 ? `${clean.slice(0, 200)}…` : clean || undefined;
}

function providerSummary(
  httpStatus: number,
  envelope: { success?: unknown; code?: unknown; statusCode?: unknown } | null,
  resultCode: unknown,
) {
  const fields = envelope as { message?: unknown; error?: unknown } | null;
  return {
    httpStatus,
    success: envelope?.success,
    topCode: envelope?.code,
    statusCode: envelope?.statusCode,
    resultCode,
    providerMessage: redactProviderText(fields?.message ?? fields?.error),
  };
}

class WenovaExplicitRejection extends SmsHookError {}

async function sendThroughWenova(
  phoneNumber: string,
  message: string,
  config: ReturnType<typeof checkedWenovaConfig>,
  timeoutMs = 3200, // Supabase HTTP hooks have a 5-second deadline; direct calls allow longer.
) {
  const body = {
    header: config.header,
    phoneNumber,
    message,
    ...(config.wenovaToken ? { token: config.wenovaToken } : { scriptId: config.scriptId }),
    usePackage: true,
  };
  let response: Response;
  try {
    response = await fetch(config.apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    logger.warn(
      {
        errorName: (error as { name?: unknown })?.name,
        errorCode: (error as { cause?: { code?: unknown } })?.cause?.code,
        timeoutMs,
      },
      "Wenova SMS request failed before a response",
    );
    // The gateway might have accepted the request before a timeout. Do not automatically resend.
    throw new SmsHookError(503, "SMS gateway response is uncertain", true);
  }

  const contentType = response.headers?.get?.("content-type") ?? undefined;
  let text: string;
  try {
    text = await response.text();
  } catch {
    logger.warn(
      { httpStatus: response.status, contentType },
      "Wenova SMS response body could not be read",
    );
    throw new SmsHookError(502, "SMS gateway response is uncertain", true);
  }
  let result: unknown;
  try {
    result = JSON.parse(text);
  } catch {
    logger.warn(
      { httpStatus: response.status, contentType, body: redactProviderText(text) },
      "Wenova SMS response was not JSON",
    );
    throw new SmsHookError(502, "SMS gateway response is uncertain", true);
  }
  const envelope =
    result !== null && typeof result === "object" && !Array.isArray(result)
      ? (result as {
          success?: unknown;
          code?: unknown;
          statusCode?: unknown;
          data?: unknown;
        })
      : null;
  const data = envelope?.data;
  const hasData = data !== null && typeof data === "object" && !Array.isArray(data);
  const hasResultCode = hasData && Object.hasOwn(data, "resultCode");
  const resultCode = hasResultCode ? (data as { resultCode?: unknown }).resultCode : undefined;
  const topCode = envelope?.code == null ? undefined : Number(envelope.code);
  const reportedStatus = envelope?.statusCode == null ? undefined : Number(envelope.statusCode);
  const statusAgrees =
    reportedStatus === undefined ||
    (Number.isInteger(reportedStatus) && reportedStatus >= 200 && reportedStatus < 300);
  const topCodeAgrees = topCode === undefined || topCode === 90001 || topCode === 20000;
  // Wenova documents both a gateway resultCode of 20000 and a successful
  // envelope with data: {}. A null resultCode means delivery is queued/pending;
  // the provider has accepted the request even though handset delivery is not confirmed.
  if (
    response.ok &&
    envelope?.success === true &&
    statusAgrees &&
    topCodeAgrees &&
    (hasResultCode ? resultCode === null || Number(resultCode) === 20000 : hasData)
  )
    return;

  // Explicit Wenova business errors may be retried after configuration/balance is fixed.
  const code = Number(resultCode ?? topCode);
  const hasGatewayResult = resultCode !== null && resultCode !== undefined;
  const explicitlyRejected =
    (hasGatewayResult && Number.isInteger(code) && code !== 20000) ||
    (topCode !== undefined && Number.isInteger(topCode) && !topCodeAgrees) ||
    envelope?.success === false ||
    (response.status >= 400 && response.status < 500);
  if (explicitlyRejected) {
    logger.warn(
      {
        ...providerSummary(response.status, envelope, resultCode),
        code: Number.isInteger(code) ? code : undefined,
      },
      "Wenova rejected SMS delivery",
    );
    throw new WenovaExplicitRejection(code === 30501 ? 429 : 502, "SMS gateway rejected delivery");
  }
  // A pending/unknown response must not be treated as delivered or retried automatically.
  logger.warn(
    { ...providerSummary(response.status, envelope, resultCode), hasData, hasResultCode },
    "Wenova SMS response was not confirmed",
  );
  throw new SmsHookError(502, "SMS gateway response is uncertain", true);
}

/** Send a fresh event-submission code to an already confirmed account phone. */
export async function sendEventSubmissionOtp(phone: string, code: string) {
  const normalized = normalizeLaoMobilePhone(phone);
  if (!isLaoMobilePhone(normalized)) throw new SmsHookError(400, "Invalid phone number");
  const config = checkedWenovaConfig();
  await sendThroughWenova(
    normalized.slice(4),
    `Pasopkan event submission code: ${code}`,
    config,
    8000,
  );
}

/** Send a non-OTP transactional alert to an already-verified Lao mobile. */
export async function sendTransactionalSms(phone: string, message: string) {
  const normalized = normalizeLaoMobilePhone(phone);
  if (!isLaoMobilePhone(normalized) || !message.trim() || message.length > 320)
    throw new SmsHookError(400, "Invalid SMS notification");
  await sendThroughWenova(normalized.slice(4), message.trim(), checkedWenovaConfig(), 8000);
}

/** Signed, idempotent Supabase Auth SMS delivery. Never store or log the OTP. */
export async function deliverSmsHook(body: Buffer, headers: HookHeaders) {
  const config = checkedConfig();
  if (!verifySmsHook(body, headers, config.secret)) {
    throw new SmsHookError(401, "Invalid SMS hook signature");
  }
  const { phoneNumber, otp } = parsePayload(body);
  const id = headers.id!;
  // Keyed digest prevents offline guessing of a short OTP if the database is exposed.
  const payloadHash = createHmac("sha256", signingKeys(config.secret)[0])
    .update(body)
    .digest("hex");

  try {
    await prisma.smsHookDelivery.create({ data: { id, payloadHash } });
  } catch (error) {
    if ((error as { code?: string }).code !== "P2002") throw error;
    const previous = await prisma.smsHookDelivery.findUnique({ where: { id } });
    if (previous?.payloadHash === payloadHash && previous.status === "sent") return;
    throw new SmsHookError(503, "SMS hook delivery already in progress or needs review");
  }

  try {
    await sendThroughWenova(phoneNumber, `Pasopkan verification code: ${otp}`, config);
    // "sent" records provider acceptance (including a queued SMS), not handset delivery.
    await prisma.smsHookDelivery.update({
      where: { id },
      data: { status: "sent", completedAt: new Date() },
    });
  } catch (error) {
    if (error instanceof WenovaExplicitRejection) {
      await prisma.smsHookDelivery.delete({ where: { id } });
    }
    // On timeout/ambiguous response, retain 'pending' to prevent duplicate paid SMS.
    throw error;
  }
}
