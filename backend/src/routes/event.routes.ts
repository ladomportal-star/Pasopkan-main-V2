import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import {
  optionalAuth,
  requireAuth,
  requireRegisteredUser,
} from "../middlewares/auth.middleware.ts";
import { validate } from "../middlewares/validate.middleware.ts";
import {
  createEventBody,
  eventIdParam,
  listEventsQuery,
  updateEventBody,
} from "../validators/event.validator.ts";
import { getEventById, getEvents, postEvent, putEvent } from "../controllers/event.controller.ts";
import { findEventCoupon } from "../services/event.service.ts";
import { env } from "../config/env.ts";

const router = Router();

router.get("/events", optionalAuth, validate({ query: listEventsQuery }), getEvents);
router.get("/events/:id", optionalAuth, validate({ params: eventIdParam }), getEventById);
// Promo codes are secret, so they are checked one at a time by exact code
// (signed-in buyers only, enforced by the API's default-deny gate) and
// rate-limited against guessing. The order is validated again at checkout.
const couponLookupLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: env.isTest ? 1000 : 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many coupon attempts. Please wait and try again" },
  // requireAuth runs first, so there is always a signed-in user to count by.
  keyGenerator: (req) => req.user!.uid,
});
router.get(
  "/events/:id/coupons/:code",
  requireAuth,
  requireRegisteredUser,
  couponLookupLimit,
  validate({ params: eventIdParam.extend({ code: z.string().trim().min(1).max(100) }) }),
  async (req, res) => {
    const coupon = await findEventCoupon(req.params.id, req.params.code);
    if (!coupon) return res.status(404).json({ error: "This promo code is not valid" });
    res.json({ coupon });
  },
);
router.post(
  "/events",
  requireAuth,
  requireRegisteredUser,
  validate({ body: createEventBody }),
  postEvent,
);
router.put(
  "/events/:id",
  requireAuth,
  requireRegisteredUser,
  validate({ params: eventIdParam, body: updateEventBody }),
  putEvent,
);

export default router;
