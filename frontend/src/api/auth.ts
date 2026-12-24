/** /api/auth: login, session, profile (routers/auth.py). */
import { del, get, patch, post, type CallOptions } from "./client";
import type { AccountLinkInfo, AuthOut, PasswordChangeIn, ProfilePatch, SessionOut, StatusOk, User, WebhookTestOut } from "./types";

/**
 * POST /api/auth/login. No `next` parameter is sent and the X-Redirect-To response header is
 * ignored: after login the SPA always stays where its own router puts it.
 */
export async function login(username: string, password: string, remember = false, opts?: CallOptions): Promise<User> {
  const out = await post<AuthOut>("/api/auth/login", { username, password, remember }, { ...opts, resetOn401: false });
  return out.user;
}

export function logout(): Promise<{ status: string }> {
  return post<{ status: string }>("/api/auth/logout", undefined, { resetOn401: false });
}

/** GET /api/auth/me; a 401 here just means "not signed in". */
export function me(opts?: CallOptions): Promise<User> {
  return get<User>("/api/auth/me", undefined, { ...opts, resetOn401: false });
}

/** Copies only the profile fields; anything else (a stray `role` from a spread object) is dropped before the request. */
export function profileBody(input: ProfilePatch): ProfilePatch {
  const out: ProfilePatch = {};
  if (input.email !== undefined) out.email = input.email;
  if (input.phone !== undefined) out.phone = input.phone;
  if (input.full_name !== undefined) out.full_name = input.full_name;
  if (input.webhook_url !== undefined) out.webhook_url = input.webhook_url;
  return out;
}

/** PATCH /api/auth/me (AMV). Never sends `role`. */
export function updateProfile(input: ProfilePatch): Promise<User> {
  return patch<User>("/api/auth/me", profileBody(input));
}

/** POST /api/auth/password; 403 when the current password is wrong. */
export function changePassword(body: PasswordChangeIn): Promise<StatusOk> {
  return post<StatusOk>("/api/auth/password", body);
}

export function listSessions(opts?: CallOptions): Promise<SessionOut[]> {
  return get<SessionOut[]>("/api/auth/sessions", undefined, opts);
}

export function revokeSession(id: number): Promise<StatusOk> {
  return del<StatusOk>(`/api/auth/sessions/${id}`);
}

/** DELETE /api/auth/sessions: signs the user out everywhere except here. */
export function revokeOtherSessions(): Promise<StatusOk & { ended: number }> {
  return del<StatusOk & { ended: number }>("/api/auth/sessions");
}

/** Who a one-time link is for; 410 when it is used, expired or replaced. The token travels in the body, never in a URL. */
export function checkAccountLink(token: string, opts?: CallOptions): Promise<AccountLinkInfo> {
  return post<AccountLinkInfo>("/api/auth/link/check", { token }, opts);
}

/** Sets the password with a one-time link and signs the person in. */
export async function consumeAccountLink(token: string, newPassword: string): Promise<User> {
  const out = await post<AuthOut>("/api/auth/link/use", { token, new_password: newPassword });
  return out.user;
}

/** POST /api/auth/me/webhook/test (AM only; 400 without a webhook, 429 when repeated quickly). */
export function testWebhook(): Promise<WebhookTestOut> {
  return post<WebhookTestOut>("/api/auth/me/webhook/test");
}
