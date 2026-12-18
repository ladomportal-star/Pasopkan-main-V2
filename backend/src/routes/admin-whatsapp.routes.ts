import { Router } from "express";
import { z } from "zod";
import { requireAdmin, requireAuth } from "../middlewares/auth.middleware.ts";
import { validate } from "../middlewares/validate.middleware.ts";
import { listWhatsAppMessagesForAdmin } from "../services/whatsapp-admin.service.ts";

const router = Router();
const query = z.object({
  filter: z.enum(["all", "failed", "waiting", "delivered"]).default("all"),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

router.get(
  "/admin/whatsapp-messages",
  requireAuth,
  requireAdmin,
  validate({ query }),
  async (req, res) => {
    const { filter, cursor, limit } = query.parse(req.query);
    res.setHeader("Cache-Control", "private, no-store");
    res.json(await listWhatsAppMessagesForAdmin({ filter, cursor, limit }));
  },
);

export default router;
