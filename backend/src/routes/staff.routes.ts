import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRegisteredUser } from "../middlewares/auth.middleware.ts";
import { validate } from "../middlewares/validate.middleware.ts";
import {
  assignEventStaff,
  listEventStaff,
  listStaffQuestions,
  revokeEventStaff,
  setStaffQuestion,
} from "../services/staff.service.ts";

const router = Router();
const eventParams = z.object({ id: z.string().uuid() });
const staffAssignmentParams = z.object({ id: z.string().uuid(), assignmentId: z.string().uuid() });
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
    const [staff, questions] = await Promise.all([
      listEventStaff(req.params.id, req.user!.uid),
      listStaffQuestions(req.params.id, req.user!.uid),
    ]);
    res.json({ staff, questions });
  },
);

router.patch(
  "/events/:id/staff-questions",
  requireAuth,
  requireRegisteredUser,
  validate({
    params: eventParams,
    body: z.object({ questionId: z.string().min(1).max(200), showToStaff: z.boolean() }),
  }),
  async (req, res) => {
    const { questionId, showToStaff } = req.body;
    res.json({
      questions: await setStaffQuestion(req.params.id, questionId, showToStaff, req.user!.uid),
    });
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

export default router;
