import { Router } from "express";
import { requireAuth, requireRegisteredUser } from "../middlewares/auth.middleware.ts";
import { validate } from "../middlewares/validate.middleware.ts";
import {
  createCheckinBody,
  listCheckinsQuery,
  lookupQuery,
} from "../validators/checkin.validator.ts";
import { getCheckinLookup, getCheckins, postCheckin } from "../controllers/checkin.controller.ts";
import { listScannerEvents } from "../services/staff.service.ts";

const router = Router();

router.get(
  "/checkins/events",
  requireAuth,
  requireRegisteredUser,
  validate({ query: lookupQuery }),
  async (req, res) => {
    const eventId = req.query.eventId as string | undefined;
    res.json({ events: await listScannerEvents(req.user!.uid, eventId) });
  },
);
router.get(
  "/checkins",
  requireAuth,
  requireRegisteredUser,
  validate({ query: listCheckinsQuery }),
  getCheckins,
);
router.get(
  "/checkins/lookup/:code",
  requireAuth,
  requireRegisteredUser,
  validate({ query: lookupQuery }),
  getCheckinLookup,
);
router.post(
  "/checkins",
  requireAuth,
  requireRegisteredUser,
  validate({ body: createCheckinBody }),
  postCheckin,
);

export default router;
