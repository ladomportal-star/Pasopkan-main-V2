import type { NextFunction, Request, Response } from "express";
import { requireAuth, requireRegisteredUser } from "./auth.middleware.ts";
import { HttpError } from "./error.middleware.ts";
import type { Scanner } from "../services/checkin.service.ts";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Let in gate staff holding a staff link, or a signed-in account. The services then check
 *  which event they may scan. */
export async function requireScanner(req: Request, res: Response, next: NextFunction) {
  if (req.get("x-staff-key")) return next();
  await requireAuth(req, res, () => requireRegisteredUser(req, res, next));
}

export function scannerOf(req: Request): Scanner {
  const staffKey = req.get("x-staff-key");
  if (!staffKey) return { uid: req.user!.uid };
  if (!UUID.test(staffKey))
    throw new HttpError(410, "This staff link no longer works. Ask the organizer for a new one");
  return { staffKey };
}
