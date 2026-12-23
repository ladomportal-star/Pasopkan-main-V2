import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRegisteredUser } from "../middlewares/auth.middleware.ts";
import { validate } from "../middlewares/validate.middleware.ts";
import {
  assignEventStaff,
  claimStaffLink,
  listEventStaff,
  revokeEventStaff,
} from "../services/staff.service.ts";

const router = Router();
const eventParams = z.object({ id: z.string().uuid() });
const staffAssignmentParams = z.object({ id: z.string().uuid(), assignmentId: z.string().uuid() });
const claimParams = z.object({ assignmentId: z.string().uuid() });
const assignStaffBody = z.object({
  identifier: z.string().trim().min(1, "Enter a staff name").max(100),
  gateLabel: z.string().trim().max(100).optional(),
});

router.get(
  "/events/:id/staff",
  requireAuth,
  requireRegisteredUser,
  validate({ params: eventParams }),
  async (req, res) => {
    res.json({ staff: await listEventStaff(req.params.id, req.user!.uid) });
  },
);

router.post(
  "/events/:id/staff",
  requireAuth,
  requireRegisteredUser,
  validate({
    params: eventParams,
    body: assignStaffBody,
  }),
  async (req, res) => {
    res.status(201).json({
      staff: await assignEventStaff(
        req.params.id,
        req.body.identifier,
        req.body.gateLabel,
        req.user!.uid,
      ),
    });
  },
);

router.delete(
  "/events/:id/staff/:assignmentId",
  requireAuth,
  requireRegisteredUser,
  validate({ params: staffAssignmentParams }),
  async (req, res) => {
    res.json({
      staff: await revokeEventStaff(req.params.id, req.params.assignmentId, req.user!.uid),
    });
  },
);

router.post(
  "/staff-links/:assignmentId/claim",
  requireAuth,
  requireRegisteredUser,
  validate({ params: claimParams }),
  async (req, res) => {
    res.json(await claimStaffLink(req.params.assignmentId, req.user!.uid));
  },
);

export default router;
