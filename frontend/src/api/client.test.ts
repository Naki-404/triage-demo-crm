import { afterEach, describe, expect, it, vi } from "vitest";
import { login } from "./auth";
import { ApiError, downloadUrl, get, parseErrorBody, post, postForm, qs, setUnauthorizedHandler } from "./client";

type Call = { url: string; init: RequestInit };

function stubFetch(response: () => Response): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return response();
  }));
  return calls;
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

async function caught(p: Promise<unknown>): Promise<ApiError> {
  try {
    await p;
  } catch (err) {
    if (err instanceof ApiError) return err;
    throw err;
  }
  throw new Error("expected the call to fail");
}

afterEach(() => {
  vi.unstubAllGlobals();
  setUnauthorizedHandler(null);
});

describe("ApiError parsing", () => {
  it("takes a string detail and the X-Request-ID header", async () => {
    stubFetch(() => json({ detail: "Not found" }, 404, { "X-Request-ID": "req-123" }));
    const err = await caught(get("/api/customers/9"));
    expect(err.status).toBe(404);
    expect(err.detail).toBe("Not found");
    expect(err.message).toBe("Not found");
    expect(err.requestId).toBe("req-123");
  });

  it("joins a FastAPI 422 list into one line and keeps the field issues", async () => {
    stubFetch(() =>
      json({ detail: [{ loc: ["body", "iin"], msg: "String should have at least 12 characters", type: "string_too_short" }] }, 422),
    );
    const err = await caught(post("/api/customers", { iin: "1" }));
    expect(err.status).toBe(422);
    expect(err.detail).toBe("iin: String should have at least 12 characters");
    expect(err.issues).toHaveLength(1);
    expect(err.requestId).toBeNull();
  });

  it("reads a wrapped 422 {message, errors} into detail and issues", () => {
    const issue = { loc: ["hour"], msg: "Input should be less than or equal to 23", type: "less_than_equal" };
    expect(parseErrorBody({ detail: { message: "Invalid request features", errors: [issue, { bogus: 1 }] } }, "x")).toEqual({
      detail: "Invalid request features",
      issues: [issue],
    });
    expect(parseErrorBody({ detail: { errors: [issue] } }, "x")).toEqual({ detail: `hour: ${issue.msg}`, issues: [issue] });
    expect(parseErrorBody({ detail: { message: "Model busy" } }, "x")).toEqual({ detail: "Model busy", issues: [] });
  });

  it("falls back to the status text for a non-JSON error body", () => {
    expect(parseErrorBody("<html>bad gateway</html>", "Bad Gateway").detail).toBe("<html>bad gateway</html>");
    expect(parseErrorBody(undefined, "Bad Gateway").detail).toBe("Bad Gateway");
    expect(parseErrorBody({ detail: { code: 7 } }, "x").detail).toBe('{"code":7}');
  });

  it("turns a network failure into status 0", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }));
    const err = await caught(get("/api/dashboard"));
    expect(err.status).toBe(0);
    expect(err.requestId).toBeNull();
  });
});

describe("request headers", () => {
  it("sends JSON with a JSON content type", async () => {
    const calls = stubFetch(() => json({ id: 1 }, 201));
    await post("/api/leads", { name: "Айгерім" });
    const headers = new Headers(calls[0]?.init.headers);
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(calls[0]?.init.body).toBe('{"name":"Айгерім"}');
  });

  it("sends FormData without a Content-Type so the browser sets the boundary", async () => {
    const calls = stubFetch(() => json({ id: 1 }, 201));
    const form = new FormData();
    form.append("kind", "passport");
    await postForm("/api/customers/1/documents", form);
    const headers = new Headers(calls[0]?.init.headers);
    expect(headers.has("Content-Type")).toBe(false);
    expect(calls[0]?.init.body).toBe(form);
  });

  it("returns undefined for 204", async () => {
    stubFetch(() => new Response(null, { status: 204 }));
    await expect(get("/api/tasks/1")).resolves.toBeUndefined();
  });
});

describe("401 handling", () => {
  it("calls the session reset handler on a 401", async () => {
    const reset = vi.fn();
    setUnauthorizedHandler(reset);
    stubFetch(() => json({ detail: "Not authenticated" }, 401));
    await caught(get("/api/dashboard"));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("does not reset the session when the login itself is refused", async () => {
    const reset = vi.fn();
    setUnauthorizedHandler(reset);
    stubFetch(() => json({ detail: "Invalid credentials" }, 401));
    const err = await caught(login("manager", "wrong"));
    expect(err.status).toBe(401);
    expect(reset).not.toHaveBeenCalled();
  });
});

describe("login", () => {
  it("returns the user and ignores X-Redirect-To", async () => {
    const calls = stubFetch(() =>
      json({ user: { id: 1, username: "admin", role: "admin" } }, 200, { "X-Redirect-To": "https://evil.example/" }),
    );
    const user = await login("admin", "secret");
    expect(user.username).toBe("admin");
    expect(Object.keys(user)).not.toContain("redirect");
    expect(calls[0]?.url).toBe("/api/auth/login");
  });
});

describe("query strings and download URLs", () => {
  it("drops empty values and false, encodes the rest", () => {
    expect(qs({ q: "Әлия Нұр", page: 2, overdue: false, status: undefined, x: "" })).toBe("?q=%D3%98%D0%BB%D0%B8%D1%8F%20%D0%9D%D2%B1%D1%80&page=2");
    expect(qs({ overdue: true })).toBe("?overdue=true");
    expect(qs({})).toBe("");
  });

  it("builds same-origin /api download links only", () => {
    expect(downloadUrl("/api/audit/export", { action: "auth.login" })).toBe("/api/audit/export?action=auth.login");
    expect(() => downloadUrl("https://example.com/file")).toThrow();
  });
});
