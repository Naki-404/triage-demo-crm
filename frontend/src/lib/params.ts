/**
 * Route and query parameters. Everything from the address bar is untrusted text: ids are digits only
 * ("1e3", "0x10", " 7" and "-1" are not ids) and at most 9 digits, so a hand-edited URL can never send
 * a value that overflows a database integer and turns into a 500 on the stand.
 */

const ID_RE = /^\d{1,9}$/;

/** A positive integer from a route or query parameter, or null. */
export function positiveInt(value: string | null | undefined): number | null {
  if (!value || !ID_RE.test(value)) return null;
  const n = Number(value);
  return n >= 1 ? n : null;
}

/** A positive page number from the URL; anything else is page 1. */
export function pageFrom(params: URLSearchParams): number {
  return positiveInt(params.get("page")) ?? 1;
}

/** Trimmed search text from the URL (capped at the backend's 100 characters), or undefined. */
export function queryFrom(params: URLSearchParams): string | undefined {
  const q = params.get("q")?.trim();
  return q ? q.slice(0, 100) : undefined;
}

/**
 * New params with `changes` applied (null or "" removes a key). Any change other than the page itself
 * sends the list back to page 1, so a filter never lands on an empty page.
 */
export function withChanges(params: URLSearchParams, changes: Readonly<Record<string, string | null>>): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const [key, value] of Object.entries(changes)) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  if (!("page" in changes)) next.delete("page");
  return next;
}
