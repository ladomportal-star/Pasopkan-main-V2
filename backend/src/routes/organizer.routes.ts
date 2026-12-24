import { payoutBillQuery } from "./payout.routes.ts";
import { Router } from "express";
import {
  requireAdmin,
  requireAuth,
  requireRegisteredUser,
} from "../middlewares/auth.middleware.ts";
import { validate } from "../middlewares/validate.middleware.ts";
import {
  createOrganizerWalkinBooking,
  getBookingDayOverrides,
  getOrganizerAnalytics,
  getOrganizerPayoutBill,
  getOrganizerPayoutsAndBank,
  listOrganizerAttendees,
  rescheduleOrganizerBooking,
  saveBookingDayOverrides,
  updateOrganizerBankDetails,
} from "../services/organizer.service.ts";
import {
  cancelSlotRequest,
  getSlotRequest,
  listPendingSlotRequests,
  requestNewSlots,
  reviewSlotRequest,
} from "../services/slot-request.service.ts";
import {
  endSalesPause,
  getSalesPause,
  listPendingSalesPauses,
  pauseSalesByAdmin,
  requestSalesPause,
  reviewSalesPause,
} from "../services/sales-pause.service.ts";
import {
  bookingOverridesBody,
  salesPauseBody,
  slotRequestBody,
  slotReviewBody,
  createWalkinBody,
  organizerAttendeeItemParams,
  organizerAttendeesParams,
  organizerAttendeesQuery,
  organizerBankDetailsBody,
  rescheduleAttendeeBody,
} from "../validators/organizer.validator.ts";

const router = Router();

router.get(
  "/organizer/events/:eventId/attendees",
  requireAuth,
  requireRegisteredUser,
  validate({ params: organizerAttendeesParams, query: organizerAttendeesQuery }),
  async (req, res) => {
    const query = organizerAttendeesQuery.parse(req.query);
    const data = await listOrganizerAttendees(req.params.eventId, req.user!.uid, query);
    res.json(data);
  },
);

router.patch(
  "/organizer/events/:eventId/attendees/:itemId/schedule",
  requireAuth,
  requireRegisteredUser,
  validate({ params: organizerAttendeeItemParams, body: rescheduleAttendeeBody }),
  async (req, res) => {
    const body = rescheduleAttendeeBody.parse(req.body);
    const data = await rescheduleOrganizerBooking(
      req.params.eventId,
      req.params.itemId,
      req.user!.uid,
      body,
    );
    res.json(data);
  },
);

router.post(
  "/organizer/events/:eventId/walkin",
  requireAuth,
  requireRegisteredUser,
  validate({ params: organizerAttendeesParams, body: createWalkinBody }),
  async (req, res) => {
    const body = createWalkinBody.parse(req.body);
    const data = await createOrganizerWalkinBooking(req.params.eventId, req.user!.uid, body);
    res.status(201).json(data);
  },
);

router.get(
  "/organizer/events/:eventId/booking-overrides",
  requireAuth,
  requireRegisteredUser,
  validate({ params: organizerAttendeesParams }),
  async (req, res) => {
    const data = await getBookingDayOverrides(req.params.eventId, req.user!.uid);
    res.json(data);
  },
);

router.put(
  "/organizer/events/:eventId/booking-overrides",
  requireAuth,
  requireRegisteredUser,
  validate({ params: organizerAttendeesParams, body: bookingOverridesBody }),
  async (req, res) => {
    const body = bookingOverridesBody.parse(req.body);
    const data = await saveBookingDayOverrides(req.params.eventId, req.user!.uid, body.overrides);
    res.json(data);
  },
);

router.get(
  "/organizer/events/:eventId/slot-request",
  requireAuth,
  requireRegisteredUser,
  validate({ params: organizerAttendeesParams }),
  async (req, res) => {
    res.json(await getSlotRequest(req.params.eventId, req.user!.uid));
  },
);

router.post(
  "/organizer/events/:eventId/slot-request",
  requireAuth,
  requireRegisteredUser,
  validate({ params: organizerAttendeesParams, body: slotRequestBody }),
  async (req, res) => {
    const body = slotRequestBody.parse(req.body);
    res
      .status(201)
      .json(await requestNewSlots(req.params.eventId, req.user!.uid, body.slots, body.removeSlots));
  },
);

router.delete(
  "/organizer/events/:eventId/slot-request",
  requireAuth,
  requireRegisteredUser,
  validate({ params: organizerAttendeesParams }),
  async (req, res) => {
    res.json(await cancelSlotRequest(req.params.eventId, req.user!.uid));
  },
);

router.get("/admin/slot-requests", requireAuth, requireAdmin, async (_req, res) => {
  res.json(await listPendingSlotRequests());
});

router.post(
  "/admin/slot-requests/:eventId/review",
  requireAuth,
  requireAdmin,
  validate({ params: organizerAttendeesParams, body: slotReviewBody }),
  async (req, res) => {
    const body = slotReviewBody.parse(req.body);
    res.json(await reviewSlotRequest(req.params.eventId, req.user!.uid, body));
  },
);

const salesPausePath = "/organizer/events/:eventId/sales-pause";
const salesPauseGuards = [
  requireAuth,
  requireRegisteredUser,
  validate({ params: organizerAttendeesParams }),
];
router.get(salesPausePath, ...salesPauseGuards, async (req, res) => {
  res.json(await getSalesPause(String(req.params.eventId), req.user!.uid));
});
router.post(
  salesPausePath,
  ...salesPauseGuards,
  validate({ body: salesPauseBody }),
  async (req, res) => {
    const { reason } = salesPauseBody.parse(req.body);
    res
      .status(201)
      .json(await requestSalesPause(String(req.params.eventId), req.user!.uid, reason));
  },
);
router.delete(salesPausePath, ...salesPauseGuards, async (req, res) => {
  res.json(await endSalesPause(String(req.params.eventId), req.user!.uid));
});

router.get("/admin/sales-pauses", requireAuth, requireAdmin, async (_req, res) => {
  res.json(await listPendingSalesPauses());
});
router.post(
  "/admin/sales-pauses/:eventId",
  requireAuth,
  requireAdmin,
  validate({ params: organizerAttendeesParams, body: salesPauseBody }),
  async (req, res) => {
    const { reason } = salesPauseBody.parse(req.body);
    res.status(201).json(await pauseSalesByAdmin(req.params.eventId, req.user!.uid, reason));
  },
);
router.post(
  "/admin/sales-pauses/:eventId/review",
  requireAuth,
  requireAdmin,
  validate({ params: organizerAttendeesParams, body: slotReviewBody }),
  async (req, res) => {
    const body = slotReviewBody.parse(req.body);
    res.json(await reviewSalesPause(req.params.eventId, req.user!.uid, body));
  },
);

router.get("/organizer/payouts", requireAuth, requireRegisteredUser, async (req, res) => {
  const data = await getOrganizerPayoutsAndBank(req.user!.uid);
  res.json(data);
});

router.get(
  "/organizer/payouts/:eventId/bill",
  requireAuth,
  requireRegisteredUser,
  validate({ params: organizerAttendeesParams, query: payoutBillQuery }),
  async (req, res) => {
    const { payoutId } = req.query as { payoutId?: string };
    const url = await getOrganizerPayoutBill(req.user!.uid, req.params.eventId, payoutId);
    res.json({ url });
  },
);

router.put(
  "/organizer/bank-details",
  requireAuth,
  requireRegisteredUser,
  validate({ body: organizerBankDetailsBody }),
  async (req, res) => {
    const body = organizerBankDetailsBody.parse(req.body);
    const data = await updateOrganizerBankDetails(req.user!.uid, body);
    res.json(data);
  },
);

router.get("/organizer/analytics", requireAuth, requireRegisteredUser, async (req, res) => {
  const data = await getOrganizerAnalytics(req.user!.uid);
  res.json(data);
});

export default router;
