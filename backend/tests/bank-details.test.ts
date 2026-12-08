import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { db } from "../src/config/database.ts";
import { as } from "./helpers/auth.ts";

const app = createApp();

async function organizer() {
  const uid = `bank-org-${randomUUID()}`;
  const user = await db.user.create({ data: { authId: uid, role: "organizer" } });
  return { uid, user, auth: await as(uid) };
}

const bank = { bankName: "BCEL", accountHolder: "Noy Phan", accountNumber: "0101000012345678" };

async function bankNotices(userId: string) {
  return db.notification.findMany({
    where: { userId, title: "Payout bank account changed" },
  });
}

describe("organizer payout bank details", () => {
  it("records when the bank first gets set, without a change warning", async () => {
    const { user, auth } = await organizer();
    const res = await request(app).put("/api/organizer/bank-details").set(auth).send(bank);

    expect(res.status).toBe(200);
    expect(res.body.bankAccount.updatedAt).toEqual(expect.any(String));
    const row = await db.organizer.findUniqueOrThrow({ where: { userId: user.id } });
    expect(row.bankUpdatedAt).not.toBeNull();
    expect(await bankNotices(user.id)).toHaveLength(0);
  });

  it("stamps a real change and tells the owner, but leaves an identical save alone", async () => {
    const { user, auth } = await organizer();
    await request(app).put("/api/organizer/bank-details").set(auth).send(bank);
    const old = new Date("2026-01-01T00:00:00Z");
    await db.organizer.update({ where: { userId: user.id }, data: { bankUpdatedAt: old } });

    // Same details (whitespace aside): nothing changed.
    const same = await request(app)
      .put("/api/organizer/bank-details")
      .set(auth)
      .send({ ...bank, accountHolder: ` ${bank.accountHolder} ` });
    expect(same.status).toBe(200);
    expect(same.body.bankAccount.updatedAt).toBe(old.toISOString());
    expect(await bankNotices(user.id)).toHaveLength(0);

    const changed = await request(app)
      .put("/api/organizer/bank-details")
      .set(auth)
      .send({ ...bank, accountNumber: "0202000099998888" });
    expect(changed.status).toBe(200);
    const row = await db.organizer.findUniqueOrThrow({ where: { userId: user.id } });
    expect(row.bankUpdatedAt!.getTime()).toBeGreaterThan(old.getTime());
    const notices = await bankNotices(user.id);
    expect(notices).toHaveLength(1);
    expect(notices[0].message).toContain("8888");
    expect(notices[0].message).not.toContain("0202000099998888");
  });

  it("does not treat other organizer profile edits as a bank change", async () => {
    const { user, auth } = await organizer();
    await request(app).put("/api/organizer/bank-details").set(auth).send(bank);
    const old = new Date("2026-01-01T00:00:00Z");
    const org = await db.organizer.update({
      where: { userId: user.id },
      data: { bankUpdatedAt: old },
    });

    const adminUid = `bank-admin-${randomUUID()}`;
    await db.user.create({ data: { authId: adminUid, role: "admin" } });
    const edit = await request(app)
      .patch(`/api/admin/organizers/${org.id}`)
      .set(await as(adminUid))
      .send({ name: "Renamed organizer" });
    expect(edit.status).toBe(200);
    const after = await db.organizer.findUniqueOrThrow({ where: { id: org.id } });
    expect(after.name).toBe("Renamed organizer");
    expect(after.bankUpdatedAt?.toISOString()).toBe(old.toISOString());

    const payouts = await request(app).get("/api/organizer/payouts").set(auth);
    expect(payouts.status).toBe(200);
    expect(payouts.body.bankAccount.updatedAt).toBe(old.toISOString());
  });
});
