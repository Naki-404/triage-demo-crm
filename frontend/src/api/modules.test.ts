import { afterEach, describe, expect, it, vi } from "vitest";
import { checkAccountLink, consumeAccountLink, profileBody, updateProfile } from "./auth";
import { leadSortParam, listLeads } from "./leads";
import { ApiError } from "./client";
import { ML_BOUNDS, getMlStatus, scoreRecent, scoreRequest } from "./ml";
import { listTaskComments } from "./tasks";
import type { ProfilePatch } from "./types";

function stubFetch(): { url: string; init: RequestInit }[] {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ items: [], total: 0, page: 1, page_size: 50 }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }));
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("profile PATCH never carries role", () => {
  it("drops role from an object that sneaks it in", () => {
    const sneaky = { full_name: "Әсем", role: "admin" } as ProfilePatch & { role: string };
    expect(profileBody(sneaky)).toEqual({ full_name: "Әсем" });
  });

  it("sends only profile fields over the wire", async () => {
    const calls = stubFetch();
    const sneaky = { email: "a@b.kz", role: "admin" } as ProfilePatch & { role: string };
    await updateProfile(sneaky);
    expect(calls[0]?.init.method).toBe("PATCH");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ email: "a@b.kz" });
  });
});

describe("leads sort whitelist", () => {
  it("formats whitelisted columns", () => {
    expect(leadSortParam({ column: "name", direction: "asc" })).toBe("name:asc");
    expect(leadSortParam({ column: "created_at", direction: "desc" })).toBe("created_at:desc");
  });

  it("drops anything outside the whitelist", async () => {
    const calls = stubFetch();
    const hostile = { column: "id;drop table leads", direction: "asc" } as unknown as Parameters<typeof leadSortParam>[0];
    expect(leadSortParam(hostile)).toBeUndefined();
    await listLeads({ sort: hostile, q: "Нұр" });
    expect(calls[0]?.url).not.toContain("sort=");
  });
});

describe("task comments", () => {
  it("are requested for a task object the user already has", async () => {
    const calls = stubFetch();
    await listTaskComments({ id: 42 });
    expect(calls[0]?.url).toBe("/api/tasks/42/comments");
  });
});

describe("security / ML", () => {
  const vector = { method: "GET", route: "/api/customers", status: 200, latency_ms: 25, response_bytes: 2048, role: "manager", hour: 6 } as const;

  it("reads the status with a GET and scores with POST bodies of the contract", async () => {
    const calls = stubFetch();
    await getMlStatus();
    await scoreRequest(vector);
    await scoreRecent({ limit: 10 });
    expect(calls.map((c) => [c.init.method, c.url])).toEqual([
      ["GET", "/api/ml/status"],
      ["POST", "/api/ml/score"],
      ["POST", "/api/ml/score/recent"],
    ]);
    expect(JSON.parse(String(calls[1]?.init.body))).toEqual(vector);
    expect(JSON.parse(String(calls[2]?.init.body))).toEqual({ limit: 10 });
  });

  it("keeps the recent limit inside the backend range", () => {
    expect(ML_BOUNDS.recentLimit).toEqual({ min: 1, max: 500, default: 50 });
  });

  it("reads the field errors of an ML 422 body {message, errors}", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(
      JSON.stringify({ detail: { message: "Invalid request features", errors: [{ loc: ["hour"], msg: "Input should be less than or equal to 23", type: "less_than_equal" }] } }),
      { status: 422, headers: { "content-type": "application/json", "X-Request-ID": "req-422" } },
    )));
    const err = await scoreRequest({ ...vector, hour: 24 }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    const apiErr = err as ApiError;
    expect(apiErr.requestId).toBe("req-422");
    expect(apiErr.detail).toBe("Invalid request features");
    expect(apiErr.issues).toEqual([{ loc: ["hour"], msg: "Input should be less than or equal to 23", type: "less_than_equal" }]);
  });
});

describe("one-time links", () => {
  it("send the token in the body, never in the address", async () => {
    const calls = stubFetch();
    await checkAccountLink("secret-token");
    await consumeAccountLink("secret-token", "Fresh-pass-2027");
    expect(calls.map((c) => c.url)).toEqual(["/api/auth/link/check", "/api/auth/link/use"]);
    expect(JSON.parse(String(calls[1]?.init.body))).toEqual({ token: "secret-token", new_password: "Fresh-pass-2027" });
  });
});
