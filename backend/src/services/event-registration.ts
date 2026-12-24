import { HttpError } from "../middlewares/error.middleware.ts";
import { attendeeQuestionsSchema } from "../validators/event.validator.ts";

export interface AttendeeInput {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  customAnswers?: Record<string, string | string[]>;
}

export function registrationQuestions(value: unknown) {
  const parsed = attendeeQuestionsSchema.safeParse(value ?? []);
  if (!parsed.success) throw new HttpError(422, "Event registration questions need correction");
  return parsed.data.filter((q) => q.label);
}

export function validateAttendees(
  questionsValue: unknown,
  requireEveryTicket: boolean,
  quantity: number,
  submitted: AttendeeInput[] = [],
  buyerFields?: unknown,
): AttendeeInput[] {
  // Events saved before organizers could choose (null) still ask for email.
  const askEmail = !Array.isArray(buyerFields) || buyerFields.includes("email");
  const questions = registrationQuestions(questionsValue);
  if (requireEveryTicket && submitted.length !== quantity)
    throw new HttpError(422, "Provide guest information for every ticket");
  const entries = requireEveryTicket ? submitted : [submitted[0]];
  for (const entry of entries) {
    if (
      requireEveryTicket &&
      (!entry?.firstName?.trim() ||
        !entry.lastName?.trim() ||
        !entry.phone?.trim() ||
        (askEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(entry.email ?? "")))
    )
      throw new HttpError(
        422,
        askEmail ? "Complete guest name, phone and email" : "Complete guest name and phone",
      );
    for (const question of questions) {
      const answer = entry?.customAnswers?.[question.id];
      const missing =
        question.type === "checkbox"
          ? answer !== "true"
          : Array.isArray(answer)
            ? !answer.length
            : !answer?.trim();
      if (missing) {
        if (question.required) throw new HttpError(422, `Answer required: ${question.label}`);
        continue;
      }
      if (["single_choice", "multi_choice", "options"].includes(question.type)) {
        const answers = Array.isArray(answer) ? answer : [answer];
        if (
          (question.type !== "multi_choice" && answers.length !== 1) ||
          answers.some((value) => !question.options?.includes(value!))
        )
          throw new HttpError(422, `Invalid answer: ${question.label}`);
      } else if (Array.isArray(answer)) {
        throw new HttpError(422, `Invalid answer: ${question.label}`);
      } else if (question.type === "url" && !/^https?:\/\/[^\s]+$/i.test(answer!)) {
        throw new HttpError(422, `Invalid URL: ${question.label}`);
      }
    }
  }
  return Array.from({ length: quantity }, (_, i) => submitted[requireEveryTicket ? i : 0] ?? {});
}

/** Checkout saves these two under their own words, not under a question id. */
const GENDER_KEY = "Gender / ເພດ";
const DOB_KEY = "Date of birth / ວັນເດືອນປີເກີດ";
const BUYER_DETAIL_KEYS = [GENDER_KEY, DOB_KEY];

/** A guest's age today in Laos. Birth dates are saved as 2002-12-31 or 31/12/2002. */
export function ageFrom(birthDate: unknown, now = new Date()): string | null {
  const text = String(birthDate ?? "");
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  const local = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  const born = iso
    ? `${iso[1]}-${iso[2]}-${iso[3]}`
    : local && `${local[3]}-${local[2]}-${local[1]}`;
  if (!born) return null;
  const today = new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
  const age =
    Number(today.slice(0, 4)) - Number(born.slice(0, 4)) - (today.slice(5) < born.slice(5) ? 1 : 0);
  return age >= 0 && age <= 120 ? String(age) : null;
}

interface GuestDetails {
  phone?: string | null;
  email?: string | null;
  given: Record<string, unknown>;
}

/** Standard checkout details the organizer may let gate staff see. Staff get the age, never the
 *  birth date itself. */
const STAFF_BUYER_FIELDS = [
  // Shown as the ticket's title, not among the answers.
  { id: "name", asks: null, label: "Name / ຊື່", contact: true, valueOf: () => null },
  {
    id: "phone",
    asks: null,
    label: "Phone / ເບີໂທ",
    contact: true,
    valueOf: (guest: GuestDetails) => guest.phone,
  },
  {
    id: "email",
    asks: "email",
    label: "Email / ອີເມວ",
    contact: true,
    valueOf: (guest: GuestDetails) => guest.email,
  },
  {
    id: "gender",
    asks: "gender",
    label: GENDER_KEY,
    contact: false,
    valueOf: ({ given }: GuestDetails) => String(given[GENDER_KEY] ?? "") || null,
  },
  {
    id: "age",
    asks: "dob",
    label: "Age / ອາຍຸ",
    contact: false,
    valueOf: ({ given }: GuestDetails) => ageFrom(given[DOB_KEY]),
  },
] as const;

/** Staff see the name unless the organizer turned it off, so only "off" is saved. */
const NAME_HIDDEN = "name:hidden";

/** The choices in the form they are saved in. */
export const savedStaffFields = (fields: { id: string; showToStaff: boolean }[]) =>
  fields.flatMap(({ id, showToStaff }) =>
    id === "name" ? (showToStaff ? [] : [NAME_HIDDEN]) : showToStaff ? [id] : [],
  );

/** The ones this event asks for, and whether staff see each. No saved choice of what to ask means
 *  everything is asked. */
export function staffBuyerFields(event: {
  buyerFields: unknown;
  privateDetails: { staffBuyerFields: unknown } | null;
}) {
  const { buyerFields } = event;
  const chosen = event.privateDetails?.staffBuyerFields;
  return STAFF_BUYER_FIELDS.filter(
    ({ asks }) => !asks || !Array.isArray(buyerFields) || buyerFields.includes(asks),
  ).map((field) => ({
    ...field,
    showToStaff:
      field.id === "name"
        ? !(Array.isArray(chosen) && chosen.includes(NAME_HIDDEN))
        : Array.isArray(chosen) && chosen.includes(field.id),
  }));
}

/** A guest's own answers for their ticket page, with each question's words. */
export function guestAnswers(answers: unknown, questionsValue: unknown) {
  const given = (answers ?? {}) as Record<string, string | string[]>;
  const questions = attendeeQuestionsSchema.safeParse(questionsValue);
  return [
    ...(questions.data ?? []).map((q) => ({ label: q.label, value: given[q.id] })),
    ...BUYER_DETAIL_KEYS.map((key) => ({ label: key, value: given[key] })),
  ].filter((row) => row.label && row.value?.length);
}

/** Dates entered in the organizer form are interpreted in Asia/Vientiane. */
export function saleBoundary(date: unknown, time: unknown, end: boolean): Date | null {
  if (!date || typeof date !== "string") return null;
  const local = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(date);
  const iso = local
    ? `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}`
    : date.slice(0, 10);
  const clock = typeof time === "string" && time ? time : end ? "23:59:59.999" : "00:00:00";
  const value = new Date(`${iso}T${clock}+07:00`);
  if (!Number.isFinite(value.getTime())) throw new HttpError(422, "Invalid ticket sale schedule");
  return value;
}
