import { db } from "../config/database.ts";
import { HttpError } from "../middlewares/error.middleware.ts";
import { uploadImage, resolvePrivateImageAsAdmin } from "./media.service.ts";
import { env } from "../config/env.ts";
import { createNotification } from "./notification.service.ts";

/** Default platform fee (percent of gross ticket sales) before an admin edits it. */
export const DEFAULT_PAYOUT_FEE_PERCENT = 10;

/** Events that can be paid out: they have sold tickets and are live or finished. */
const PAYABLE_EVENT_STATUSES = ["published", "sold_out", "completed"] as const;

export function computePayout(grossKip: number, feePercent: number) {
  const feeKip = Math.round((grossKip * feePercent) / 100);
  return { feeKip, payoutKip: grossKip - feeKip };
}

type PayoutRow = {
  eventId: string;
  eventTitle: string;
  eventStatus: string;
  /** Event dates, so the admin can see whether the event has already taken place. */
  eventDateType: string;
  eventStartDate: string | null;
  eventStartTime: string | null;
  eventEndDate: string | null;
  organizer: {
    id: string;
    name: string;
    bankName: string | null;
    accountNumber: string | null;
    accountHolder: string | null;
    /** When the bank details last changed; a recent change should be confirmed before paying. */
    bankUpdatedAt: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
    /** The account that owns the organizer profile: the person who will be paid. */
    owner: {
      publicId: string | null;
      name: string;
      email: string;
      phone: string | null;
    };
  };
  /** Confirmed orders with a provider-verified payment, and the valid tickets in them. */
  paidOrders: number;
  ticketsSold: number;
  /** Refunds approved, in progress or completed (already subtracted from grossKip). */
  refundedKip: number;
  /** Admin who recorded the transfer. */
  paidBy: string | null;
  grossKip: number;
  feePercent: number;
  feeKip: number;
  payoutKip: number;
  status: "pending" | "paid";
  hasBill: boolean;
  paidAt: string | null;
  /** Refund requests still awaiting a decision; the payout cannot be marked paid until 0. */
  pendingRefunds: number;
  /** Net sales made after this event was paid out. They are not part of any payout yet. */
  salesAfterPayoutKip: number;
};

type Client = Pick<typeof db, "$queryRaw">;

/**
 * Net sales per event: provider-verified payments of confirmed orders, minus refunds that are
 * approved, in progress or completed. Order totals are not used: an order can be marked
 * confirmed without money ever arriving. Orders that are not confirmed never count: a late
 * payment gave no ticket, and an approved refund stays owed to the buyer even while PhaJay
 * reports it as failed.
 */
export async function netSalesByEvent(eventIds?: string[], client: Client = db) {
  const ids = eventIds ?? null;
  const rows = await client.$queryRaw<Array<{ eventId: string; netKip: bigint }>>`
    SELECT o."eventId" AS "eventId",
           (SUM(p."amountKip") - COALESCE(SUM(r.refunded), 0))::bigint AS "netKip"
    FROM "Payment" p
    JOIN "Order" o ON o.id = p."orderId"
    LEFT JOIN LATERAL (
      SELECT SUM(r0."amountKip") AS refunded FROM "Refund" r0
      WHERE r0."paymentId" = p.id AND r0.status IN ('approved', 'processing', 'succeeded')
    ) r ON true
    WHERE p.state = 'completed' AND p."verifiedAt" IS NOT NULL
      AND o.status = 'confirmed'
      AND (${ids}::uuid[] IS NULL OR o."eventId" = ANY(${ids}::uuid[]))
    GROUP BY o."eventId"
  `;
  return new Map(rows.map((row) => [row.eventId, Math.max(0, Number(row.netKip))]));
}

export async function listPayouts(): Promise<PayoutRow[]> {
  const gross = await netSalesByEvent();
  // Paid payouts stay listed whatever happens to the event later: they are the payment record.
  const paidPayouts = await db.eventPayout.findMany({
    where: { status: "paid" },
    select: { eventId: true },
  });
  const paidIds = paidPayouts.map((row) => row.eventId);
  const eventIds = [
    ...new Set([
      ...[...gross.entries()].filter(([, total]) => total > 0).map(([id]) => id),
      ...paidIds,
    ]),
  ];
  if (eventIds.length === 0) return [];
  const events = await db.event.findMany({
    where: {
      id: { in: eventIds },
      OR: [{ status: { in: [...PAYABLE_EVENT_STATUSES] } }, { id: { in: paidIds } }],
    },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      title: true,
      status: true,
      dateType: true,
      startDate: true,
      startTime: true,
      endDate: true,
      organizer: {
        select: {
          id: true,
          name: true,
          bankName: true,
          accountNumber: true,
          accountHolder: true,
          bankUpdatedAt: true,
          contactEmail: true,
          contactPhone: true,
          user: {
            select: { publicId: true, firstName: true, lastName: true, email: true, phone: true },
          },
        },
      },
      payout: {
        include: { paidBy: { select: { firstName: true, lastName: true, email: true } } },
      },
    },
  });
  const sales = await db.$queryRaw<
    Array<{ eventId: string; paidOrders: number; ticketsSold: number }>
  >`
    SELECT o."eventId" AS "eventId",
           COUNT(*)::int AS "paidOrders",
           COALESCE(SUM((
             SELECT COUNT(*) FROM "OrderItem" oi
             WHERE oi."orderId" = o.id AND oi.status IN ('valid', 'checked_in')
           )), 0)::int AS "ticketsSold"
    FROM "Order" o
    WHERE o."eventId" = ANY(${eventIds}::uuid[]) AND o.status = 'confirmed'
      AND EXISTS (
        SELECT 1 FROM "Payment" p
        WHERE p."orderId" = o.id AND p.state = 'completed' AND p."verifiedAt" IS NOT NULL
      )
    GROUP BY o."eventId"
  `;
  const refunded = await db.$queryRaw<Array<{ eventId: string; refundedKip: bigint }>>`
    SELECT o."eventId" AS "eventId", SUM(p."amountKip")::bigint AS "refundedKip"
    FROM "Payment" p
    JOIN "Order" o ON o.id = p."orderId"
    WHERE EXISTS (
        SELECT 1 FROM "Refund" r
        WHERE r."paymentId" = p.id
          AND r.status IN ('approved', 'processing', 'succeeded', 'failed')
      )
      AND o."eventId" = ANY(${eventIds}::uuid[])
    GROUP BY o."eventId"
  `;
  const salesByEvent = new Map(sales.map((row) => [row.eventId, row]));
  const refundedByEvent = new Map(refunded.map((row) => [row.eventId, Number(row.refundedKip)]));
  const personName = (
    person: { firstName: string | null; lastName: string | null; email: string } | null | undefined,
  ) =>
    person
      ? [person.firstName, person.lastName].filter(Boolean).join(" ").trim() || person.email
      : null;
  const day = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : null);
  const waiting = await db.refund.findMany({
    where: {
      status: "pending_approval",
      payment: { order: { eventId: { in: eventIds }, status: "confirmed" } },
    },
    select: { payment: { select: { order: { select: { eventId: true } } } } },
  });
  const pendingByEvent = new Map<string, number>();
  for (const refund of waiting) {
    const id = refund.payment.order.eventId;
    pendingByEvent.set(id, (pendingByEvent.get(id) ?? 0) + 1);
  }
  return events.map((event) => {
    const paid = event.payout?.status === "paid";
    const feePercent = event.payout?.feePercent ?? DEFAULT_PAYOUT_FEE_PERCENT;
    const liveGross = gross.get(event.id) ?? 0;
    // Paid payouts keep the amounts frozen at payment time.
    const grossKip = paid ? (event.payout?.grossKip ?? liveGross) : liveGross;
    const computed = computePayout(grossKip, feePercent);
    return {
      eventId: event.id,
      eventTitle: event.title,
      eventStatus: event.status,
      eventDateType: event.dateType,
      eventStartDate: day(event.startDate),
      eventStartTime: event.startTime,
      eventEndDate: day(event.endDate),
      organizer: {
        id: event.organizer.id,
        name: event.organizer.name,
        bankName: event.organizer.bankName,
        accountNumber: event.organizer.accountNumber,
        accountHolder: event.organizer.accountHolder,
        bankUpdatedAt: event.organizer.bankUpdatedAt?.toISOString() ?? null,
        contactEmail: event.organizer.contactEmail,
        contactPhone: event.organizer.contactPhone,
        owner: {
          publicId: event.organizer.user.publicId,
          name: personName(event.organizer.user) ?? "",
          email: event.organizer.user.email,
          phone: event.organizer.user.phone,
        },
      },
      paidOrders: salesByEvent.get(event.id)?.paidOrders ?? 0,
      ticketsSold: salesByEvent.get(event.id)?.ticketsSold ?? 0,
      refundedKip: refundedByEvent.get(event.id) ?? 0,
      paidBy: paid ? personName(event.payout?.paidBy) : null,
      grossKip,
      feePercent,
      feeKip: paid ? (event.payout?.feeKip ?? computed.feeKip) : computed.feeKip,
      payoutKip: paid ? (event.payout?.payoutKip ?? computed.payoutKip) : computed.payoutKip,
      status: paid ? "paid" : "pending",
      hasBill: Boolean(event.payout?.billImageRef),
      paidAt: event.payout?.paidAt?.toISOString() ?? null,
      pendingRefunds: pendingByEvent.get(event.id) ?? 0,
      salesAfterPayoutKip: paid ? Math.max(0, liveGross - grossKip) : 0,
    };
  });
}

async function requirePayableEvent(
  eventId: string,
  client: Client & Pick<typeof db, "event"> = db,
) {
  const event = await client.event.findUnique({
    where: { id: eventId },
    select: { id: true, status: true },
  });
  if (!event) throw new HttpError(404, "Event not found");
  const gross = (await netSalesByEvent([eventId], client)).get(eventId) ?? 0;
  if (!(PAYABLE_EVENT_STATUSES as readonly string[]).includes(event.status) || gross <= 0)
    throw new HttpError(409, "This event has no payable sales");
  return gross;
}

export async function updatePayoutFee(adminUid: string, eventId: string, feePercent: number) {
  await requirePayableEvent(eventId);
  await db.$transaction(async (tx) => {
    const [actor, existing] = await Promise.all([
      tx.user.findUnique({ where: { authId: adminUid } }),
      tx.eventPayout.findUnique({ where: { eventId } }),
    ]);
    if (!actor || actor.role !== "admin") throw new HttpError(403, "Admins only");
    if (existing?.status === "paid")
      throw new HttpError(409, "A paid payout's fee can no longer be changed");
    await tx.eventPayout.upsert({
      where: { eventId },
      create: { eventId, feePercent },
      update: { feePercent },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "payout.fee_updated",
        entityType: "Event",
        entityId: eventId,
        metadata: { previousFeePercent: existing?.feePercent ?? null, feePercent },
      },
    });
  });
}

/**
 * Attaches a proof-of-transfer bill. The first bill marks the payout as paid and
 * freezes gross/fee/payout; later uploads only replace the bill image.
 */
export async function attachPayoutBill(
  adminUid: string,
  eventId: string,
  dataUrl: string,
  /** The amount the admin saw and transferred; a sale or refund since then changes it. */
  expectedPayoutKip?: number,
) {
  if (env.payment.credentialsComplete && env.payment.payoutMode === "split_payment")
    throw new HttpError(
      409,
      "This payout is managed by PhaJay Split Payment; do not record a second manual transfer",
    );
  const current = await db.eventPayout.findUnique({
    where: { eventId },
    select: { status: true },
  });
  if (current?.status !== "paid") await requirePayableEvent(eventId);
  const reference = await uploadImage(adminUid, dataUrl, "private");
  await db.$transaction(async (tx) => {
    // Same lock refund approval takes, so a refund cannot slip in between
    // computing the payout and marking it paid.
    await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;
    const [actor, existing] = await Promise.all([
      tx.user.findUnique({ where: { authId: adminUid } }),
      tx.eventPayout.findUnique({ where: { eventId } }),
    ]);
    if (!actor || actor.role !== "admin") throw new HttpError(403, "Admins only");
    const firstPayment = existing?.status !== "paid";
    // Replacing a receipt never recalculates: the amounts were frozen when it was paid.
    const gross = firstPayment ? await requirePayableEvent(eventId, tx) : (existing?.grossKip ?? 0);
    if (firstPayment) {
      const pendingRefunds = await tx.refund.count({
        where: {
          status: "pending_approval",
          payment: { order: { eventId, status: "confirmed" } },
        },
      });
      if (pendingRefunds > 0)
        throw new HttpError(
          409,
          `Approve or reject this event's ${pendingRefunds} pending refund request(s) before paying out`,
        );
    }
    const feePercent = existing?.feePercent ?? DEFAULT_PAYOUT_FEE_PERCENT;
    const amounts = computePayout(gross, feePercent);
    if (firstPayment && expectedPayoutKip !== undefined && expectedPayoutKip !== amounts.payoutKip)
      throw new HttpError(
        409,
        `The payout amount changed to ${amounts.payoutKip.toLocaleString("en-US")} LAK because of a new sale, refund or fee change. Nothing was saved. Reload and check the amount.`,
      );
    const bank = await tx.event.findUniqueOrThrow({
      where: { id: eventId },
      select: {
        organizer: { select: { bankName: true, accountNumber: true, accountHolder: true } },
      },
    });
    await tx.eventPayout.upsert({
      where: { eventId },
      create: {
        eventId,
        feePercent,
        status: "paid",
        grossKip: gross,
        feeKip: amounts.feeKip,
        payoutKip: amounts.payoutKip,
        billImageRef: reference,
        paidAt: new Date(),
        paidByUserId: actor.id,
      },
      update: firstPayment
        ? {
            status: "paid",
            grossKip: gross,
            feeKip: amounts.feeKip,
            payoutKip: amounts.payoutKip,
            billImageRef: reference,
            paidAt: new Date(),
            paidByUserId: actor.id,
          }
        : { billImageRef: reference },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: firstPayment ? "payout.marked_paid" : "payout.bill_replaced",
        entityType: "Event",
        entityId: eventId,
        metadata: {
          feePercent,
          grossKip: gross,
          payoutKip: amounts.payoutKip,
          // The organizer can change bank later; keep which account this transfer was for.
          ...(firstPayment ? { bank: bank.organizer } : {}),
        },
      },
    });
    if (firstPayment) {
      const event = await tx.event.findUniqueOrThrow({
        where: { id: eventId },
        select: { title: true, organizer: { select: { user: { select: { authId: true } } } } },
      });
      const amount = amounts.payoutKip.toLocaleString("en-US");
      await createNotification(
        event.organizer.user.authId,
        {
          type: "verified",
          topic: "payouts",
          title: "Payout transferred",
          titleLo: "ໂອນເງິນໃຫ້ທ່ານແລ້ວ",
          message: `Pasopkan transferred ${amount} LAK for "${event.title}" (after the ${feePercent}% fee). The transfer receipt is in Account › Payout Bills.`,
          messageLo: `Pasopkan ໄດ້ໂອນເງິນ ${amount} ກີບ ສຳລັບ "${event.title}" (ຫັກຄ່າທຳນຽມ ${feePercent}% ແລ້ວ). ໃບບິນການໂອນຢູ່ໃນ ບັນຊີ › ໃບບິນເບີກຈ່າຍ.`,
          data: { eventId },
        },
        tx,
      );
    }
  });
}

export async function getPayoutBillUrl(eventId: string) {
  const payout = await db.eventPayout.findUnique({
    where: { eventId },
    select: { billImageRef: true },
  });
  if (!payout?.billImageRef) throw new HttpError(404, "No bill image uploaded");
  return resolvePrivateImageAsAdmin(payout.billImageRef);
}
