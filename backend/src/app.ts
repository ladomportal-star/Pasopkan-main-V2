import "express-async-errors"; // Express 4 does not catch rejected async handlers on its own
import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import { rateLimit } from "express-rate-limit";
import { pinoHttp } from "pino-http";
import { env } from "./config/env.ts";
import apiRouter from "./routes/index.ts";
import { notFound, errorHandler } from "./middlewares/error.middleware.ts";
import { logger } from "./utils/logger.ts";
import smsHookRoutes from "./routes/sms-hook.routes.ts";
import whatsappWebhookRoutes from "./routes/whatsapp-webhook.routes.ts";
import paymentWebhookRoutes from "./routes/payment-webhook.routes.ts";

/** Build and configure the Express application. */
export function createApp() {
  const app = express();
  app.set("trust proxy", 1); // behind a load balancer / Supabase / Nginx

  // Per-request structured logging (applied only to API routes)
  if (!env.isTest) {
    app.use(
      "/api",
      pinoHttp({
        logger: logger.raw,
        // Keep dev logs terse; full detail is still in the JSON fields in prod.
        serializers: {
          req: (req) => ({ id: req.id, method: req.method, url: req.url }),
          res: (res) => ({ statusCode: res.statusCode }),
        },
        autoLogging: { ignore: (req) => req.url === "/health" || req.url === "/api/health" },
      }),
    );
  }

  // This process only ever serves JSON — Helmet's full default set is safe.
  app.use(helmet());

  // Empty CORS_ORIGIN reflects any origin in dev; production must set it
  // explicitly, since reflecting `true` with `credentials: true` would let
  // any site read authenticated responses.
  app.use(
    cors({
      origin: env.corsOrigins.length > 0 ? env.corsOrigins : !env.isProd,
      credentials: true,
      // Browsers ask permission before a signed-in request; let them remember the answer
      // instead of asking again before every one.
      maxAge: 24 * 60 * 60,
    }),
  );

  // Compress API responses
  app.use("/api", compression());

  // Basic abuse protection on the API surface
  const limiter = (limit: number) =>
    rateLimit({
      windowMs: env.rateLimit.windowMs,
      limit,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      message: { error: "Too many requests. Please wait a minute and try again." },
    });
  const general = limiter(env.rateLimit.max);
  // Every gate at a venue often shares one Wi-Fi address, together with the guests opening their
  // tickets, so scanning has its own, larger allowance.
  const scanning = limiter(env.rateLimit.max * 5);
  app.use("/api", (req, res, next) =>
    (/^\/checkins(\/|$)/i.test(req.path) ? scanning : general)(req, res, next),
  );

  // Supabase Auth hook requires the original bytes for signature verification.
  app.use("/api", smsHookRoutes);
  // Payment providers also sign the raw body. This must run before JSON parsing.
  app.use("/api", paymentWebhookRoutes);
  // WhatsApp delivery receipts are signed over the raw body too.
  app.use("/api", whatsappWebhookRoutes);

  app.use("/api", express.json({ limit: "10mb" }));
  app.use("/api", express.urlencoded({ extended: true, limit: "10mb" }));

  // API
  app.use("/api", apiRouter);
  app.use("/api", notFound);
  app.use("/api", errorHandler);

  return app;
}
