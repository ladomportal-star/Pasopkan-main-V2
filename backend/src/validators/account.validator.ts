import { z } from "zod";
import { isLaoMobilePhone, normalizeLaoMobilePhone } from "../utils/phone.ts";

/** Profile sync accepts editable profile fields only; auth identifiers come from the signed token. */
export const syncAccountBody = z.object({
  firstName: z.string().max(100).optional(),
  lastName: z.string().max(100).optional(),
  gender: z.enum(["male", "female", "other"]).optional(),
  // YYYY-MM-DD. The API itself returns the stored date as a full ISO timestamp, and clients send
  // their profile back as they got it, so accept that form too and keep only the calendar day.
  dateOfBirth: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}(?:T[\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?$/, "Use a YYYY-MM-DD date")
    .transform((value) => value.slice(0, 10))
    .refine((day) => {
      const date = new Date(`${day}T00:00:00Z`);
      return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day);
    }, "Not a real date")
    .optional(),
  avatarUrl: z.string().optional(),
  // Contact details (not sign-in identifiers). An empty string clears the value.
  contactEmail: z
    .string()
    .trim()
    .toLowerCase()
    .max(200)
    .refine((v) => v === "" || z.string().email().safeParse(v).success, "Enter a valid email address")
    .optional(),
  contactPhone: z
    .string()
    .trim()
    .transform((v) => (v === "" ? "" : normalizeLaoMobilePhone(v)))
    .refine((v) => v === "" || isLaoMobilePhone(v), "Use a Lao mobile number such as 020 5555 5555")
    .optional(),
});

export type SyncAccountBody = z.infer<typeof syncAccountBody>;
