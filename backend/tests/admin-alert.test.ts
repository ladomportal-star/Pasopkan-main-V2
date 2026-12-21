import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { db } from "../src/config/database.ts";
import { env } from "../src/config/env.ts";
import { adminAlertPhones, alertAdmins, clip } from "../src/services/admin-alert.service.ts";
import { as } from "./helpers/auth.ts";
import { createEvent, submissionProofFor } from "./helpers/seed.ts";

const app = createApp();
const settings = env as { adminAlertPhones: string };
const original = settings.adminAlertPhones;
const realFetch = globalThis.fetch;

/** Capture Wenova SMS requests; everything else goes to the real fetch (test auth server). */
function mockWenova(reply: () => Response) {
  const sent: { phoneNumber: string; message: string }[] = [];
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    if (String(input).includes("apimicroservices.wenova.fun")) {
      sent.push(JSON.parse(String(init?.body)) as { phoneNumber: string; message: string });
      return Promise.resolve(reply());
    }
    return realFetch(input, init);
  });
  return { sent, spy };
}
const accepted = () =>
  new Response(JSON.stringify({ success: true, data: { resultCode: 20000 } }), { status: 200 });

afterEach(() => {
  settings.adminAlertPhones = original;
  vi.restoreAllMocks();
});

describe("admin SMS alerts", () => {
  it("reads up to five valid Lao mobiles from ADMIN_ALERT_PHONES", () => {
    expect(adminAlertPhones("")).toEqual([]);
    expect(
      adminAlertPhones("020 5555 1234, +8562055551234; 2099998888 12345 +66812345678"),
    ).toEqual(["+8562055551234", "+8562099998888"]);
    const many = [
      "2011111111",
      "2022222222",
      "2033333333",
      "2044444444",
      "2055555555",
      "2066666666",
    ];
    expect(adminAlertPhones(many.join(","))).toHaveLength(5);
  });

  it("shortens long organizer text", () => {
    expect(clip("Short")).toBe("Short");
    expect(clip("x".repeat(60))).toHaveLength(40);
  });

  it("sends nothing when no admin number is set", async () => {
    settings.adminAlertPhones = "";
    const { sent } = mockWenova(accepted);
    expect(await alertAdmins("Event to review")).toBe(0);
    expect(sent).toEqual([]);
  });

  it("texts every admin number and never throws when the gateway fails", async () => {
    settings.adminAlertPhones = "2055551234,2099998888";
    const ok = mockWenova(accepted);
    expect(await alertAdmins("Event to review")).toBe(2);
    expect(ok.sent.map((s) => s.phoneNumber)).toEqual(["2055551234", "2099998888"]);
    expect(ok.sent[0].message).toBe("Pasopkan admin: Event to review");
    ok.spy.mockRestore();

    mockWenova(() => new Response("down", { status: 500 }));
    await expect(alertAdmins("Event to review")).resolves.toBe(0);
  });

  it("tells admins in the app and by SMS when an organizer submits an event", async () => {
    settings.adminAlertPhones = "2055551234";
    const adminUid = "alert-admin";
    await db.user.create({ data: { authId: adminUid, role: "admin" } });
    const owner = await as("alert-submit-host");
    const event = await createEvent(app, owner, { title: "Mekong Night Market", status: "draft" });
    const { sent } = mockWenova(accepted);

    const res = await request(app)
      .put(`/api/events/${event.id}`)
      .set(owner)
      .send({
        status: "pending_review",
        termsAccepted: true,
        submissionOtp: await submissionProofFor(owner),
      });
    expect(res.status).toBe(200);

    const admin = await db.user.findUniqueOrThrow({ where: { authId: adminUid } });
    const notes = await db.notification.findMany({ where: { userId: admin.id } });
    expect(notes.map((n) => n.title)).toContain("Event submitted for review");
    await vi.waitFor(() =>
      expect(sent).toContainEqual(
        expect.objectContaining({
          phoneNumber: "2055551234",
          message: 'Pasopkan admin: Event to review: "Mekong Night Market".',
        }),
      ),
    );
  });

  it("does not alert admins when an organizer only saves a draft", async () => {
    settings.adminAlertPhones = "2055551234";
    const owner = await as("alert-draft-host");
    const { sent } = mockWenova(accepted);
    await createEvent(app, owner, { title: "Just a draft", status: "draft" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(sent.filter((s) => s.message.startsWith("Pasopkan admin:"))).toEqual([]);
  });
});
