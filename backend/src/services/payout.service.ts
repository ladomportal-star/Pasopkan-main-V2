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

type PayoutBank = {
  bankName: string | null;
  accountNumber: string | null;
  accountHolder: string | null;
};

type PayoutRow = {
  /** The recorded payout, or null for the sales still waiting to be paid. */
  payoutId: string | null;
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
  /** Net sales this event's recorded payouts already covered. */
  alreadyPaidGrossKip: number;
  /** The account a recorded payout went to; the organizer may have changed it since. */
  paidTo: PayoutBank | null;
};

type Client = Pick<typeof db, "$queryRaw">;
type SalesClient = Client & Pick<typeof db, "eventPayout">;

type StoredPayout = {
  id: string;
  feePercent: number;
  status: "pending" | "paid";
  grossKip: number | null;
  feeKip: number | null;
  payoutKip: number | null;
  billImageRef: string | null;
  paidAt: Date | null;
};

const paidGross = (payouts: Pick<StoredPayout, "status" | "grossKip">[]) =>
  payouts.reduce((sum, row) => (row.status === "paid" ? sum + (row.grossKip ?? 0) : sum), 0);

/** The fee for the next payout: the one an admin set for it, else the last one used. */
export function nextPayoutFee(
  payouts: Pick<StoredPayout, "status" | "feePercent" | "paidAt">[],
): number {
  const open = payouts.find((row) => row.status === "pending");
  if (open) return open.feePercent;
  const last = [...payouts].sort(
    (a, b) => (b.paidAt?.getTime() ?? 0) - (a.paidAt?.getTime() ?? 0),
  )[0];
  return last?.feePercent ?? DEFAULT_PAYOUT_FEE_PERCENT;
}

/**
 * An event's payouts as shown to admins and organizers: the sales still waiting to be paid
 * first, then each recorded payout with the amounts frozen when it was paid, newest first.
 */
export function payoutEntries<T extends StoredPayout>(
  payouts: T[],
  netSalesKip: number,
  payable: boolean,
) {
  const alreadyPaidGrossKip = paidGross(payouts);
  const entries: Array<{
    stored: T | null;
    grossKip: number;
    feePercent: number;
    feeKip: number;
    payoutKip: number;
    status: "pending" | "paid";
    hasBill: boolean;
    paidAt: string | null;
  }> = payouts
    .filter((row) => row.status === "paid")
    .sort((a, b) => (b.paidAt?.getTime() ?? 0) - (a.paidAt?.getTime() ?? 0))
    .map((row) => {
      const grossKip = row.grossKip ?? 0;
      const computed = computePayout(grossKip, row.feePercent);
      return {
        stored: row,
        grossKip,
        feePercent: row.feePercent,
        feeKip: row.feeKip ?? computed.feeKip,
        payoutKip: row.payoutKip ?? computed.payoutKip,
        status: "paid" as const,
        hasBill: Boolean(row.billImageRef),
        paidAt: row.paidAt?.toISOString() ?? null,
      };
    });
  const waiting = netSalesKip - alreadyPaidGrossKip;
  if (payable && waiting > 0) {
    const feePercent = nextPayoutFee(payouts);
    entries.unshift({
      stored: null,
      grossKip: waiting,
      feePercent,
      ...computePayout(waiting, feePercent),
      status: "pending",
      hasBill: false,
      paidAt: null,
    });
  }
  return { alreadyPaidGrossKip, entries };
}

/** Net sales of an event that no recorded payout covers yet. Lock the Event row first when the
 *  answer decides whether money moves. */
export async function unpaidNetSales(eventId: string, client: SalesClient = db) {
  const [net, payouts] = await Promise.all([
    netSalesByEvent([eventId], client),
    client.eventPayout.findMany({
      where: { eventId, status: "paid" },
      select: { status: true, grossKip: true },
    }),
  ]);
  return (net.get(eventId) ?? 0) - paidGross(payouts);
}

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
    distinct: ["eventId"],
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
      payouts: {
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
  const paidTo = new Map<string, PayoutBank>();
  for (const { metadata } of await db.auditLog.findMany({
    where: { action: "payout.marked_paid", entityType: "Event", entityId: { in: paidIds } },
    select: { metadata: true },
  })) {
    const { payoutId, bank } = (metadata ?? {}) as { payoutId?: string; bank?: PayoutBank };
    if (payoutId && bank) paidTo.set(payoutId, bank);
  }
  return events.flatMap((event) => {
    const { alreadyPaidGrossKip, entries } = payoutEntries(
      event.payouts,
      gross.get(event.id) ?? 0,
      (PAYABLE_EVENT_STATUSES as readonly string[]).includes(event.status),
    );
    return entries.map(({ stored, ...amounts }) => ({
      payoutId: stored?.id ?? null,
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
      paidBy: personName(stored?.paidBy),
      ...amounts,
      pendingRefunds: pendingByEvent.get(event.id) ?? 0,
      alreadyPaidGrossKip,
      paidTo: (stored && paidTo.get(stored.id)) ?? null,
    }));
  });
}

async function requirePayableEvent(
  eventId: string,
  client: SalesClient & Pick<typeof db, "event"> = db,
) {
  const event = await client.event.findUnique({
    where: { id: eventId },
    select: { id: true, status: true },
  });
  if (!event) throw new HttpError(404, "Event not found");
  const gross = await unpaidNetSales(eventId, client);
  if (!(PAYABLE_EVENT_STATUSES as readonly string[]).includes(event.status) || gross <= 0)
    throw new HttpError(409, "This event has no sales waiting to be paid out");
  return gross;
}

const lockEvent = (tx: Client, eventId: string) =>
  tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;

/** Set the fee for the event's next payout. Payouts already recorded keep theirs. */
export async function updatePayoutFee(adminUid: string, eventId: string, feePercent: number) {
  await db.$transaction(async (tx) => {
    await lockEvent(tx, eventId);
    const actor = await tx.user.findUnique({ where: { authId: adminUid } });
    if (!actor || actor.role !== "admin") throw new HttpError(403, "Admins only");
    await requirePayableEvent(eventId, tx);
    const payouts = await tx.eventPayout.findMany({ where: { eventId } });
    const open = payouts.find((row) => row.status === "pending");
    if (open) await tx.eventPayout.update({ where: { id: open.id }, data: { feePercent } });
    else await tx.eventPayout.create({ data: { eventId, feePercent } });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "payout.fee_updated",
        entityType: "Event",
        entityId: eventId,
        metadata: {
          previousFeePercent: payouts.length > 0 ? nextPayoutFee(payouts) : null,
          feePercent,
        },
      },
    });
  });
}

/**
 * Record a bank transfer to the organizer with its receipt. It covers every net sale no earlier
 * payout covered, and freezes gross/fee/payout. Later sales go into the next payout.
 */
export async function recordPayout(
  adminUid: string,
  eventId: string,
  dataUrl: string,
  /** The amount the admin saw and transferred; a sale or refund since then changes it. */
  expectedPayoutKip: number,
) {
  if (env.payment.credentialsComplete && env.payment.payoutMode === "split_payment")
    throw new HttpError(
      409,
      "This payout is managed by PhaJay Split Payment; do not record a second manual transfer",
    );
  await requirePayableEvent(eventId);
  const reference = await uploadImage(adminUid, dataUrl, "private");
  await db.$transaction(async (tx) => {
    // Same lock refund approval takes, so a refund or a second admin cannot slip in between
    // computing the payout and recording it.
    await lockEvent(tx, eventId);
    const actor = await tx.user.findUnique({ where: { authId: adminUid } });
    if (!actor || actor.role !== "admin") throw new HttpError(403, "Admins only");
    const gross = await requirePayableEvent(eventId, tx);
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
    const payouts = await tx.eventPayout.findMany({ where: { eventId } });
    const feePercent = nextPayoutFee(payouts);
    const amounts = computePayout(gross, feePercent);
    if (expectedPayoutKip !== amounts.payoutKip)
      throw new HttpError(
        409,
        `The payout amount changed to ${amounts.payoutKip.toLocaleString("en-US")} LAK because of a new sale, refund or fee change. Nothing was saved. Reload and check the amount.`,
      );
    const event = await tx.event.findUniqueOrThrow({
      where: { id: eventId },
      select: {
        title: true,
        organizer: {
          select: {
            bankName: true,
            accountNumber: true,
            accountHolder: true,
            user: { select: { authId: true } },
          },
        },
      },
    });
    if (!event.organizer.bankName || !event.organizer.accountNumber)
      throw new HttpError(
        409,
        "The organizer has no bank account saved. Add it before recording the payout",
      );
    const data = {
      feePercent,
      status: "paid" as const,
      grossKip: gross,
      feeKip: amounts.feeKip,
      payoutKip: amounts.payoutKip,
      billImageRef: reference,
      paidAt: new Date(),
      paidByUserId: actor.id,
    };
    const open = payouts.find((row) => row.status === "pending");
    const row = open
      ? await tx.eventPayout.update({ where: { id: open.id }, data })
      : await tx.eventPayout.create({ data: { eventId, ...data } });
    const { user, ...bank } = event.organizer;
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "payout.marked_paid",
        entityType: "Event",
        entityId: eventId,
        metadata: {
          payoutId: row.id,
          feePercent,
          grossKip: gross,
          payoutKip: amounts.payoutKip,
          // The organizer can change bank later; keep which account this transfer was for.
          bank,
        },
      },
    });
    const amount = amounts.payoutKip.toLocaleString("en-US");
    await createNotification(
      user.authId,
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
  });
}

/** Swap the receipt image of a recorded payout. Its amounts never change. */
export async function replacePayoutBill(
  adminUid: string,
  eventId: string,
  payoutId: string,
  dataUrl: string,
) {
  const where = { id: payoutId, eventId, status: "paid" as const };
  const payout = await db.eventPayout.findFirst({ where });
  if (!payout) throw new HttpError(404, "Payout not found");
  const reference = await uploadImage(adminUid, dataUrl, "private");
  await db.$transaction(async (tx) => {
    const actor = await tx.user.findUnique({ where: { authId: adminUid } });
    if (!actor || actor.role !== "admin") throw new HttpError(403, "Admins only");
    await tx.eventPayout.update({ where: { id: payout.id }, data: { billImageRef: reference } });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "payout.bill_replaced",
        entityType: "Event",
        entityId: eventId,
        metadata: { payoutId, payoutKip: payout.payoutKip },
      },
    });
  });
}

/** The receipt of one payout, or of the event's latest payout when none is named. */
export async function getPayoutBillUrl(eventId: string, payoutId?: string) {
  const payout = await db.eventPayout.findFirst({
    where: { eventId, billImageRef: { not: null }, ...(payoutId ? { id: payoutId } : {}) },
    orderBy: { paidAt: "desc" },
    select: { billImageRef: true },
  });
  if (!payout?.billImageRef) throw new HttpError(404, "No bill image uploaded");
  return resolvePrivateImageAsAdmin(payout.billImageRef);
}
