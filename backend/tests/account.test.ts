import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { db } from "../src/config/database.ts";
import { as } from "./helpers/auth.ts";

const app = createApp();

describe("account profile", () => {
  it("assigns a stable, distinct short public ID without changing the private auth ID", async () => {
    const firstAuth = await as("public-id-first");
    const secondAuth = await as("public-id-second");
    const first = await request(app).post("/api/account/sync").set(firstAuth).send({});
    const second = await request(app).post("/api/account/sync").set(secondAuth).send({});
    const again = await request(app).post("/api/account/sync").set(firstAuth).send({
      firstName: "Mali",
    });

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(again.status).toBe(200);
    expect(first.body.user.publicId).toMatch(/^P\d{9}$/);
    expect(second.body.user.publicId).toMatch(/^P\d{9}$/);
    expect(second.body.user.publicId).not.toBe(first.body.user.publicId);
    expect(again.body.user.publicId).toBe(first.body.user.publicId);
    expect(again.body.user.authId).toBe("public-id-first");
    expect(again.body.user.firstName).toBe("Mali");
  });

  it("backfills an existing account on its next sync", async () => {
    await db.user.upsert({
      where: { authId: "existing-public-id-user" },
      create: { authId: "existing-public-id-user", firstName: "Noy" },
      update: { publicId: null },
    });
    const response = await request(app)
      .post("/api/account/sync")
      .set(await as("existing-public-id-user"))
      .send({});
    expect(response.status).toBe(200);
    expect(response.body.user.publicId).toMatch(/^P\d{9}$/);
    expect(response.body.user.firstName).toBe("Noy");
  });

  it("uses only verified auth identifiers, never contact values supplied in profile data", async () => {
    const auth = await as("identity-source-of-truth", {
      email: "verified@example.test",
      phone: "+8562091234567",
    });
    const response = await request(app)
      .post("/api/account/sync")
      .set(auth)
      .send({ email: "attacker@example.test", phone: "+8562099999999", firstName: "Noy" });

    expect(response.status).toBe(200);
    expect(response.body.user.email).toBe("verified@example.test");
    expect(response.body.user.authEmail).toBe("verified@example.test");
    expect(response.body.user.phone).toBe("+8562091234567");
    expect(response.body.user.firstName).toBe("Noy");
  });

  it("does not create a second profile when a verified phone is already owned by another auth ID", async () => {
    const phone = "+8562098765432";
    const first = await request(app)
      .post("/api/account/sync")
      .set(await as("phone-owner-one", { phone }))
      .send({});
    const duplicate = await request(app)
      .post("/api/account/sync")
      .set(await as("phone-owner-two", { phone }))
      .send({});

    expect(first.status).toBe(200);
    expect(duplicate.status).toBe(409);
    expect(await db.user.count({ where: { phone } })).toBe(1);
  });
});

describe("account profile sync input", () => {
  it("ignores fields outside the editable profile, such as role", async () => {
    const auth = await as("sync-role-escalation");
    const res = await request(app)
      .post("/api/account/sync")
      .set(auth)
      .send({ firstName: "Noy", role: "admin", isSuspended: false, publicId: "P000000001" });
    expect(res.status).toBe(200);
    const row = await db.user.findUniqueOrThrow({ where: { authId: "sync-role-escalation" } });
    expect(row.role).toBe("user");
    expect(row.publicId).not.toBe("P000000001");
    expect(row.firstName).toBe("Noy");
  });

  it("accepts the date of birth in the form the API returns it, and stores only the day", async () => {
    const auth = await as("sync-dob-roundtrip");
    const first = await request(app)
      .post("/api/account/sync")
      .set(auth)
      .send({ dateOfBirth: "1995-03-12" });
    expect(first.status).toBe(200);
    // Send the profile back exactly as the API returned it, with a new photo-free edit.
    const again = await request(app)
      .post("/api/account/sync")
      .set(auth)
      .send({ firstName: "Mali", dateOfBirth: first.body.user.dateOfBirth });
    expect(again.status).toBe(200);
    expect(String(again.body.user.dateOfBirth)).toMatch(/^1995-03-12/);
    expect(again.body.user.firstName).toBe("Mali");
  });

  it("rejects a date of birth that is not a real day", async () => {
    const auth = await as("sync-dob-invalid");
    for (const dateOfBirth of ["1995-02-31", "12/03/1995", "not a date"]) {
      const res = await request(app).post("/api/account/sync").set(auth).send({ dateOfBirth });
      expect(res.status).toBe(400);
    }
  });

  it("saves contact email and phone separately from the verified sign-in identity", async () => {
    const auth = await as("contact-separate", { email: "signin@example.test" });
    const response = await request(app)
      .post("/api/account/sync")
      .set(auth)
      .send({ contactPhone: "020 9123 4567", contactEmail: "Other@Example.test" });

    expect(response.status).toBe(200);
    expect(response.body.user.contactPhone).toBe("+8562091234567");
    expect(response.body.user.contactEmail).toBe("other@example.test");
    expect(response.body.user.email).toBe("signin@example.test");
    expect(response.body.user.phone).toBeNull();
    expect(response.body.user.contactPhoneChangedAt).toBeTruthy();
  });

  it("lets two accounts list the same contact phone without touching phone sign-in", async () => {
    const one = await request(app)
      .post("/api/account/sync")
      .set(await as("contact-dup-1"))
      .send({ contactPhone: "02055501111" });
    const two = await request(app)
      .post("/api/account/sync")
      .set(await as("contact-dup-2"))
      .send({ contactPhone: "02055501111" });
    expect(one.status).toBe(200);
    expect(two.status).toBe(200);
    expect(two.body.user.phone).toBeNull();
  });

  it("rejects invalid contact values", async () => {
    const auth = await as("contact-invalid");
    const badPhone = await request(app)
      .post("/api/account/sync")
      .set(auth)
      .send({ contactPhone: "12345" });
    const badEmail = await request(app)
      .post("/api/account/sync")
      .set(auth)
      .send({ contactEmail: "not-an-email" });
    expect(badPhone.status).toBe(400);
    expect(badEmail.status).toBe(400);
  });

  it("allows one contact change every 30 days per field", async () => {
    const auth = await as("contact-cooldown");
    const first = await request(app)
      .post("/api/account/sync")
      .set(auth)
      .send({ contactPhone: "02055502222" });
    expect(first.status).toBe(200);

    // Same value again is not a change; other profile edits still work.
    const same = await request(app)
      .post("/api/account/sync")
      .set(auth)
      .send({ contactPhone: "020 5550 2222", firstName: "Kham" });
    expect(same.status).toBe(200);
    expect(same.body.user.contactPhoneChangedAt).toBe(first.body.user.contactPhoneChangedAt);

    const tooSoon = await request(app)
      .post("/api/account/sync")
      .set(auth)
      .send({ contactPhone: "02055503333" });
    expect(tooSoon.status).toBe(429);
    const unchanged = await db.user.findUniqueOrThrow({ where: { authId: "contact-cooldown" } });
    expect(unchanged.contactPhone).toBe("+8562055502222");

    // The email has its own 30-day clock.
    const email = await request(app)
      .post("/api/account/sync")
      .set(auth)
      .send({ contactEmail: "me@example.test" });
    expect(email.status).toBe(200);

    await db.user.update({
      where: { authId: "contact-cooldown" },
      data: { contactPhoneChangedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000) },
    });
    const later = await request(app)
      .post("/api/account/sync")
      .set(auth)
      .send({ contactPhone: "02055503333" });
    expect(later.status).toBe(200);
    expect(later.body.user.contactPhone).toBe("+8562055503333");
  });
});
