import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import {
  requestHeaders,
  startEarlyRequest,
  takeEarlyRequest,
} from "../../frontend/src/lib/earlyRequests.ts";
import { largeImage, resizedImage, smallImage } from "../../frontend/src/lib/media.ts";
import { freshToken, maySignIn } from "../../frontend/src/lib/savedSession.ts";
import { LOGIN_PICTURE_PATH, startPlan } from "../../frontend/src/lib/startPlan.ts";

const URL_ = "https://api.example.com/api/events?limit=100";
const jwt = (exp: number) => `x.${Buffer.from(JSON.stringify({ exp })).toString("base64url")}.y`;

describe("requests started before the app", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    vi.stubGlobal("window", {});
    fetchMock = vi.fn(async () => new Response('{"events":[]}'));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("hands each answer over once", async () => {
    void startEarlyRequest("GET", URL_, null);
    expect(await (await takeEarlyRequest("GET", URL_, null))?.json()).toEqual({ events: [] });
    expect(await takeEarlyRequest("GET", URL_, null)).toBeNull();
  });

  it("never hands one account's answer to another, or to a signed-out visitor", async () => {
    void startEarlyRequest("GET", URL_, "token-a");
    expect(await takeEarlyRequest("GET", URL_, "token-b")).toBeNull();
    void startEarlyRequest("GET", URL_, "token-a");
    expect(await takeEarlyRequest("GET", URL_, null)).toBeNull();
  });

  it("ignores old answers, refusals and lost connections, so the app asks again", async () => {
    vi.useFakeTimers();
    void startEarlyRequest("GET", URL_, null);
    vi.setSystemTime(Date.now() + 16_000);
    expect(await takeEarlyRequest("GET", URL_, null)).toBeNull();
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 429 }));
    void startEarlyRequest("GET", URL_, null);
    expect(await takeEarlyRequest("GET", URL_, null)).toBeNull();
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    void startEarlyRequest("GET", URL_, null);
    expect(await takeEarlyRequest("GET", URL_, null)).toBeNull();
  });

  it("tells requests with different contents apart", async () => {
    void startEarlyRequest("POST", URL_, "t", "{}");
    expect(await takeEarlyRequest("POST", URL_, "t", '{"firstName":"A"}')).toBeNull();
    expect(await takeEarlyRequest("POST", URL_, "t", "{}")).not.toBeNull();
  });

  it("keeps a signed-out read free of headers the browser must ask permission for", () => {
    expect(requestHeaders(null, false)).toEqual({});
    expect(requestHeaders("t", true)).toEqual({
      Authorization: "Bearer t",
      "Content-Type": "application/json",
    });
  });
});

describe("what an opened address loads first", () => {
  it("knows the public pages", () => {
    expect(startPlan("/", false).data).toEqual([
      "/events?limit=100",
      "/site-settings/home_hero",
      "/blogs",
    ]);
    expect(startPlan("/event/my-event/", false)).toEqual({
      page: "EventDetails",
      data: ["/events/my-event"],
    });
    expect(startPlan("/category/workshop", false).page).toBe("CategoryEvents");
    expect(startPlan("/somewhere/else", true)).toEqual({ data: [] });
  });

  it("asks for account data only when someone may be signed in", () => {
    expect(startPlan("/dashboard", true)).toEqual({ page: "Dashboard", data: ["/tickets"] });
    for (const path of ["/dashboard", "/checkout", "/account", "/PskAdmin"]) {
      expect(startPlan(path, false)).toEqual({ page: "Login", data: [LOGIN_PICTURE_PATH] });
    }
  });
});

describe("whether a saved sign-in must be checked first", () => {
  const open = (keys: string[], address = "") => {
    const [search, hash] = [
      address.split("#")[0],
      address.includes("#") ? `#${address.split("#")[1]}` : "",
    ];
    vi.stubGlobal("window", {
      location: { search, hash },
      localStorage: { length: keys.length, key: (i: number) => keys[i] },
    });
  };
  afterEach(() => vi.unstubAllGlobals());

  it("waits for a saved session and for the return from Google", () => {
    open(["pasopkan-lang", "sb-abc-auth-token"]);
    expect(maySignIn()).toBe(true);
    open([], "#access_token=1&refresh_token=2");
    expect(maySignIn()).toBe(true);
    open([], "?error=access_denied");
    expect(maySignIn()).toBe(true);
  });

  it("opens at once for a visitor without one", () => {
    open(["pasopkan-lang"], "?from=facebook#tickets");
    expect(maySignIn()).toBe(false);
  });

  it("waits when the browser does not let us look", () => {
    vi.stubGlobal("window", {
      location: { search: "", hash: "" },
      get localStorage() {
        throw new Error("blocked");
      },
    });
    expect(maySignIn()).toBe(true);
  });

  it("uses a token early only while it stays valid", () => {
    const now = Date.now();
    const good = jwt(now / 1000 + 600);
    expect(freshToken(good, now)).toBe(good);
    expect(freshToken(jwt(now / 1000 + 60), now)).toBeNull();
    expect(freshToken("not-a-token", now)).toBeNull();
    expect(freshToken(null, now)).toBeNull();
  });
});

describe("picture sizes", () => {
  const photo =
    "https://abc.supabase.co/storage/v1/object/public/listing-media/site-media/a68ab7b6-fb14-43ad-9fcc-b2b0e36640b4.jpeg";
  it("offers resized copies of our own pictures and leaves others alone", () => {
    expect(largeImage(photo).src).toBe(resizedImage(photo, 1200));
    expect(largeImage(photo).srcSet).toContain("width=800&resize=contain&quality=75 800w");
    expect(largeImage("https://other.example/a.jpg")).toEqual({
      src: "https://other.example/a.jpg",
    });
    expect(smallImage(photo)).toContain("width=400");
    expect(smallImage("data:image/png;base64,AA==")).toBe("data:image/png;base64,AA==");
    expect(smallImage("")).toBeUndefined();
  });
});

describe("the API's permission answer", () => {
  it("may be remembered by the browser for a day", async () => {
    const response = await request(createApp())
      .options("/api/tickets")
      .set("Origin", "http://localhost:5173")
      .set("Access-Control-Request-Method", "GET");
    expect(response.headers["access-control-max-age"]).toBe("86400");
  });
});
