import type { Request, Response } from "express";
import { ok } from "../utils/response.util.ts";
import { upsertUserProfile } from "../services/user.service.ts";
import type { SyncAccountBody } from "../validators/account.validator.ts";

/** Sync the authenticated user's profile into the database.
 *  Body is validated by `validate(syncAccountBody)`. */
export async function syncAccount(req: Request, res: Response) {
  // Copy the editable fields by name: nothing else from the request may reach the user row.
  const { firstName, lastName, gender, dateOfBirth, avatarUrl, contactEmail, contactPhone } =
    req.body as SyncAccountBody;
  const user = await upsertUserProfile(
    req.user!.uid,
    { firstName, lastName, gender, dateOfBirth, avatarUrl, contactEmail, contactPhone },
    req.user!.email,
    req.user!.phone,
  );
  return ok(res, { success: true, user });
}
