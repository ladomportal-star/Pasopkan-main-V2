import express, { Router } from "express";
import { env } from "../config/env.ts";
import {
  recordWhatsAppStatuses,
  verifyWhatsAppSignature,
  verifyWhatsAppSubscription,
} from "../services/whatsapp-webhook.service.ts";
import { logger } from "../utils/logger.ts";

// Meta's WhatsApp webhook (delivery receipts). Keep this before express.json(): the signature
// covers the exact bytes Meta sent.
const router = Router();

router.get("/webhooks/whatsapp", (req, res) => {
  const challenge = verifyWhatsAppSubscription(req.query as Record<string, unknown>);
  if (challenge === null) {
    res.sendStatus(403);
    return;
  }
  res.type("text/plain").send(challenge);
});

router.post(
  "/webhooks/whatsapp",
  express.raw({ type: "application/json", limit: "256kb" }),
  async (req, res) => {
    if (!env.whatsapp.appSecret) {
      res.sendStatus(503);
      return;
    }
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!verifyWhatsAppSignature(raw, req.get("x-hub-signature-256"))) {
      res.sendStatus(401);
      return;
    }
    let payload: unknown;
    try {
      payload = JSON.parse(raw.toString("utf8"));
    } catch {
      res.sendStatus(400);
      return;
    }
    try {
      await recordWhatsAppStatuses(payload);
      res.sendStatus(200);
    } catch (err) {
      // Non-2xx makes Meta retry later, which is what we want if the database is briefly down.
      logger.error("[whatsapp] recording delivery receipts failed:", (err as Error).message);
      res.sendStatus(500);
    }
  },
);

export default router;
