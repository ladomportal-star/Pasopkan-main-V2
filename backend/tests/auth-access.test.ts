import { createRequire } from "node:module";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  hasAccountSession,
  safeLoginReturn,
  saveLoginBooking,
  takeLoginBooking,
} from "../../frontend/src/lib/authAccess.ts";

const auth = vi.hoisted(() => ({
  user: null as null | { id: string; is_anonymous?: boolean },
  token: null as string | null,
  loading: false,
}));
vi.mock("../../frontend/src/context/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../../frontend/src/components/DotsLoader", () => ({ default: () => "Checking session" }));
import RequireAccount from "../../frontend/src/components/RequireAccount.tsx";

const frontendRequire = createRequire(new URL("../../frontend/package.json", import.meta.url));
const { createElement: h } = frontendRequire("react");
const { renderToString } = frontendRequire("react-dom/server");
const { MemoryRouter, Routes, Route } = frontendRequire("react-router-dom");

describe("protected application pages", () => {
  beforeEach(() => {
    auth.user = null;
    auth.token = null;
    auth.loading = false;
  });
  function render(path: string) {
    let mounted = false;
    const DataPage = () => {
      mounted = true;
      return "PROTECTED DATA";
    };
    const html = renderToString(
      h(
        MemoryRouter,
        { initialEntries: [path] },
        h(
          Routes,
          null,
          h(Route, { element: h(RequireAccount) }, h(Route, { path: "*", element: h(DataPage) })),
          h(Route, { path: "/login", element: "Sign in" }),
        ),
      ),
    );
    return { html, mounted };
  }
  it.each([
    "/checkout",
    "/account",
    "/dashboard",
    "/create?new=1",
    "/admin",
    "/organizer",
    "/past-events",
    "/edit-profile",
    "/notifications",
    "/language",
    "/security",
    "/security/2fa",
    "/security/password",
    "/payment-methods",
    "/help",
    "/contact",
    "/about",
    "/terms",
    "/privacy",
    "/unknown-page",
  ])("does not mount data on %s before login", (path) => {
    // RequireAccount shows a loading indicator while it redirects to /login;
    // what matters is that the protected page never renders.
    const { html, mounted } = render(path);
    expect(mounted).toBe(false);
    expect(html).not.toContain("PROTECTED DATA");
  });
  it.each(["/", "/category/festival", "/event/one"])(
    "allows public event discovery at %s",
    (path) => {
      const html = renderToString(
        h(
          MemoryRouter,
          { initialEntries: [path] },
          h(Routes, null, h(Route, { path: "*", element: "PUBLIC EVENT CATALOG" })),
        ),
      );
      expect(html).toBe("PUBLIC EVENT CATALOG");
    },
  );
  it("does not flash protected pages while session loading or for anonymous sessions", () => {
    auth.loading = true;
    expect(render("/checkout").mounted).toBe(false);
    auth.loading = false;
    auth.user = { id: "guest", is_anonymous: true };
    auth.token = "guest-token";
    expect(render("/checkout").mounted).toBe(false);
  });
  it("requires both an account and its session and stops rendering after logout", () => {
    auth.token = "stored-token-only";
    expect(render("/").mounted).toBe(false);
    auth.user = { id: "account" };
    expect(render("/").mounted).toBe(true);
    auth.token = null;
    expect(render("/").mounted).toBe(false);
    expect(hasAccountSession({ id: "guest", is_anonymous: true }, "token")).toBe(false);
  });
  it("keeps login reachable", () => {
    expect(render("/login")).toEqual({ html: "Sign in", mounted: false });
  });
  it.each([
    "https://evil.test",
    "//evil.test",
    "/%2f%2fevil.test",
    "/\\evil.test",
    "/login",
    "/register?x=1",
  ])("rejects unsafe or looping login return targets: %s", (target) => {
    expect(safeLoginReturn(target)).toBe("/");
  });
  it("preserves safe local destinations with query and hash", () => {
    expect(safeLoginReturn("/create?new=1#details")).toBe("/create?new=1#details");
  });
});

describe("the chosen ticket while a guest signs in with Google", () => {
  const booking = {
    event: { id: "evt-1", title: "Pottery" },
    quantity: 2,
    selectedDate: "2026-12-26",
    selectedTime: "14:00",
  };
  let saved: Map<string, string>;
  beforeEach(() => {
    saved = new Map();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
      removeItem: (key: string) => void saved.delete(key),
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("comes back once, exactly as it was chosen", () => {
    saveLoginBooking(booking);
    expect(takeLoginBooking()).toEqual(booking);
    expect(takeLoginBooking()).toBeNull();
  });

  it("is forgotten after 30 minutes", () => {
    vi.useFakeTimers({ now: new Date("2026-12-24T03:00:00Z") });
    saveLoginBooking(booking);
    vi.setSystemTime(new Date("2026-12-24T03:31:00Z"));
    expect(takeLoginBooking()).toBeNull();
    expect(saved.size).toBe(0);
  });

  it("is replaced when the next sign-in has no ticket", () => {
    saveLoginBooking(booking);
    saveLoginBooking(undefined);
    expect(takeLoginBooking()).toBeNull();
  });

  it("ignores broken or foreign data", () => {
    for (const value of ["{", "null", "[]", '{"savedAt":1}', '{"booking":{"event":{}}}']) {
      saved.set("pasopkan:login-booking", value);
      expect(takeLoginBooking()).toBeNull();
    }
  });

  it("never stops sign-in when the browser refuses storage", () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("full"); },
      removeItem: () => { throw new Error("blocked"); },
    });
    expect(() => saveLoginBooking(booking)).not.toThrow();
    expect(takeLoginBooking()).toBeNull();
  });
});
