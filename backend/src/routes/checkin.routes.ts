import { Router } from "express";
import { requireScanner, scannerOf } from "../middlewares/scanner.middleware.ts";
import { validate } from "../middlewares/validate.middleware.ts";
import {
  createCheckinBody,
  listCheckinsQuery,
  lookupQuery,
  scannerEventsQuery,
} from "../validators/checkin.validator.ts";
import { getCheckinLookup, getCheckins, postCheckin } from "../controllers/checkin.controller.ts";
import { listScannerEvents } from "../services/staff.service.ts";

const router = Router();

router.get(
  "/checkins/events",
  requireScanner,
  validate({ query: scannerEventsQuery }),
  async (req, res) => {
    const event = (req.query.event ?? req.query.eventId) as string | undefined;
    res.json({ events: await listScannerEvents(scannerOf(req), event) });
  },
);
router.get("/checkins", requireScanner, validate({ query: listCheckinsQuery }), getCheckins);
router.get(
  "/checkins/lookup/:code",
  requireScanner,
  validate({ query: lookupQuery }),
  getCheckinLookup,
);
router.post("/checkins", requireScanner, validate({ body: createCheckinBody }), postCheckin);

export default router;
