import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireAdmin } from "../middlewares/auth.middleware.ts";
import { validate } from "../middlewares/validate.middleware.ts";
import {
  listPayouts,
  updatePayoutFee,
  recordPayout,
  replacePayoutBill,
  getPayoutBillUrl,
} from "../services/payout.service.ts";
import { paymentService } from "../services/payment.service.ts";

const router = Router();
const eventParams = z.object({ eventId: z.string().uuid() });
export const payoutBillQuery = z.object({ payoutId: z.string().uuid().optional() });

router.get("/admin/payouts/readiness", requireAuth, requireAdmin, (_req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.json(paymentService.getReadiness().payout);
});

router.get("/admin/payouts", requireAuth, requireAdmin, async (_req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ payouts: await listPayouts() });
});

router.patch(
  "/admin/payouts/:eventId",
  requireAuth,
  requireAdmin,
  validate({
    params: eventParams,
    body: z.object({ feePercent: z.number().int().min(0).max(100) }),
  }),
  async (req, res) => {
    await updatePayoutFee(req.user!.uid, req.params.eventId, req.body.feePercent);
    res.setHeader("Cache-Control", "private, no-store");
    res.json({ success: true });
  },
);

router.post(
  "/admin/payouts/:eventId/bill",
  requireAuth,
  requireAdmin,
  validate({
    params: eventParams,
    // Say which: a new payout of a known amount, or a new receipt for a recorded one. Pages
    // loaded before several payouts existed send neither, and must not record a payout by accident.
    body: z
      .object({
        dataUrl: z.string().max(7 * 1024 * 1024),
        expectedPayoutKip: z.number().int().min(0).optional(),
        payoutId: z.string().uuid().optional(),
      })
      .refine((body) => (body.expectedPayoutKip === undefined) !== (body.payoutId === undefined), {
        message: "Reload the page and try again",
      }),
  }),
  async (req, res) => {
    const { dataUrl, expectedPayoutKip, payoutId } = req.body;
    if (payoutId) await replacePayoutBill(req.user!.uid, req.params.eventId, payoutId, dataUrl);
    else await recordPayout(req.user!.uid, req.params.eventId, dataUrl, expectedPayoutKip);
    res.setHeader("Cache-Control", "private, no-store");
    res.status(201).json({ success: true });
  },
);

router.get(
  "/admin/payouts/:eventId/bill",
  requireAuth,
  requireAdmin,
  validate({ params: eventParams, query: payoutBillQuery }),
  async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const { payoutId } = req.query as z.infer<typeof payoutBillQuery>;
    res.json({ url: await getPayoutBillUrl(req.params.eventId, payoutId) });
  },
);

export default router;
