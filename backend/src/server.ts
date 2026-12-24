import { env, checkEnv } from "./config/env.ts";
import { createApp } from "./app.ts";
import { logger } from "./utils/logger.ts";
import { pool } from "./config/database.ts";
import { releaseExpiredOrders } from "./services/ticket.service.ts";
import { printStartupBanner } from "./utils/startupBanner.ts";
import { paymentService } from "./services/payment.service.ts";
import { extendBookingWindows } from "./services/booking-window.service.ts";
import { backfillEventSlugs } from "./services/event-slug.service.ts";
import { processWhatsAppOutbox, queueDailyWhatsAppSummaries } from "./services/whatsapp.service.ts";

checkEnv((msg) => logger.warn("[env]", msg));
paymentService.configureFromEnvironment();

const app = createApp();
const startedAt = Date.now();

const server = app.listen(env.port, env.host, async () => {
  let database: { ok: boolean; detail: string };

  if (env.databaseUrl || env.sql.host) {
    const dbStartedAt = Date.now();
    try {
      await pool.query("select 1");
      database = { ok: true, detail: `(${Date.now() - dbStartedAt}ms)` };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      database = { ok: false, detail: message };
      logger.error(`[Database] connection failed: ${message}`);
    }
  } else {
    database = { ok: false, detail: "database connection unavailable" };
  }

  printStartupBanner({
    url: `http://localhost:${env.port}`,
    mode: env.nodeEnv,
    readyMs: Date.now() - startedAt,
    database,
    auth: env.supabaseUrl
      ? { ok: true, detail: new URL(env.supabaseUrl).hostname }
      : { ok: false, detail: "SUPABASE_URL not set - authenticated endpoints return 503" },
  });
});

// Reservations that never got paid must not hold stock forever.
const sweep = setInterval(
  () =>
    releaseExpiredOrders().catch((err) =>
      logger.error("[tickets] expiring stale orders failed:", err.message),
    ),
  5 * 60 * 1000,
);
sweep.unref();

// A guest may close the payment page before PhaJay confirms, and a webhook can be lost: ask
// PhaJay about unpaid orders every minute so nobody pays without getting a ticket or a refund.
const paymentSync = setInterval(
  () =>
    paymentService
      .settlePendingPayments()
      .catch((err) => logger.error("[payments] automatic check failed:", err.message)),
  60 * 1000,
);
paymentSync.unref();

// Refunds sent to PhaJay settle on PhaJay's side; check the open ones every 15 minutes so
// buyers hear the outcome without an admin clicking "Check status".
const refundSync = setInterval(
  () =>
    paymentService
      .syncProcessingRefunds()
      .catch((err) => logger.error("[refunds] automatic status check failed:", err.message)),
  15 * 60 * 1000,
);
refundSync.unref();

// WhatsApp alerts for organizers (no-op until WHATSAPP_* credentials are set): deliver queued
// messages every minute, and queue the morning summaries once their hour has passed.
const whatsappOutbox = setInterval(
  () =>
    processWhatsAppOutbox().catch((err) =>
      logger.error("[whatsapp] sending queued messages failed:", err.message),
    ),
  60 * 1000,
);
whatsappOutbox.unref();
const whatsappDaily = setInterval(
  () =>
    queueDailyWhatsAppSummaries()
      .then((queued) => (queued > 0 ? processWhatsAppOutbox() : undefined))
      .catch((err) => logger.error("[whatsapp] daily summaries failed:", err.message)),
  10 * 60 * 1000,
);
whatsappDaily.unref();

// Booking events have no end date: keep their bookable days rolling forward.
const rollBookingWindows = () =>
  extendBookingWindows().catch((err) =>
    logger.error("[booking] extending booking dates failed:", err.message),
  );
void rollBookingWindows();
const bookingWindow = setInterval(rollBookingWindows, 6 * 60 * 60 * 1000);
bookingWindow.unref();

// Events made before name-based web addresses get a slug once.
void backfillEventSlugs().catch((err) =>
  logger.error("[slug] backfilling event slugs failed:", err.message),
);

// Listen-time errors (e.g. port already taken) - clear message, clean exit
server.on("error", (err: NodeJS.ErrnoException) => {
  if (err.code === "EADDRINUSE") {
    logger.error(
      `Port ${env.port} is already in use. Stop the other process, ` +
        `or start on another port:  PORT=3001 npm run dev`,
    );
  } else {
    logger.error("Failed to start server:", err.message);
  }
  process.exit(1);
});

// Graceful shutdown
function shutdown(signal: string) {
  logger.info(`${signal} received - shutting down...`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

process.on("unhandledRejection", (reason) => logger.warn("unhandledRejection:", reason));
process.on("uncaughtException", (error) => logger.error("uncaughtException:", error));
