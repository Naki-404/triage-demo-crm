/**
 * Request bodies of the Stand screen, ported 1:1 from the legacy pages/StandPage.tsx.
 * Flags and scenarios are never listed here: they come from GET /api/stand and GET /api/stand/simulate.
 */
import type { CrmMode, CustomLogIn, StandPatch, StandState } from "../../api/types";

/** The mode buttons, in the legacy order. */
export const CRM_MODES: readonly CrmMode[] = ["clean", "experiment", "vuln"];

/** crm_mode of a snapshot; anything unexpected counts as "clean", as in the legacy page. */
export function modeOf(snap: StandState): CrmMode {
  const m = String(snap.crm_mode || "clean");
  return m === "experiment" || m === "vuln" || m === "clean" ? m : "clean";
}

/** PATCH body of a mode button. */
export function modePayload(next: CrmMode): StandPatch {
  return { crm_mode: next };
}

/**
 * PATCH body of a flag switch: the current mode (clean becomes experiment) plus this one flag.
 * The server treats the body as the whole stand, so every other flag is switched off.
 */
export function togglePayload(mode: CrmMode, key: string, value: boolean): StandPatch {
  return { crm_mode: mode === "clean" ? "experiment" : mode, [key]: value };
}

/** Keys of the snapshot with a prefix, in the server's order. */
export function flagKeys(snap: StandState, prefix: "FAULT_" | "VULN_"): string[] {
  return Object.keys(snap).filter((k) => k.startsWith(prefix));
}

/** Flag name without its prefix, as the legacy page shows it. */
export function flagLabel(key: string, prefix: "FAULT_" | "VULN_"): string {
  return key.replace(prefix, "");
}

export type CustomLogDraft = {
  message: string;
  level: NonNullable<CustomLogIn["level"]>;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  status_code: number;
  action: string;
  attack: string;
  client_ip: string;
  user_id: string;
  query: string;
  body: string;
  user_agent: string;
  count: number;
};

/** The legacy EMPTY_CUSTOM. */
export const EMPTY_CUSTOM: Readonly<CustomLogDraft> = {
  message: "",
  level: "warning",
  method: "POST",
  path: "/api/custom",
  status_code: 500,
  action: "stand.custom_log",
  attack: "",
  client_ip: "",
  user_id: "",
  query: "",
  body: "",
  user_agent: "",
  count: 1,
};

export const CUSTOM_LEVELS: readonly CustomLogDraft["level"][] = ["info", "warning", "error"];
export const CUSTOM_METHODS: readonly CustomLogDraft["method"][] = ["GET", "POST", "PUT", "PATCH", "DELETE"];

/** POST /api/stand/simulate/custom body, built exactly as the legacy sendCustom(); null when the message is empty. */
export function customLogPayload(custom: CustomLogDraft): CustomLogIn | null {
  if (!custom.message.trim()) return null;
  const payload: CustomLogIn = {
    message: custom.message.trim(),
    level: custom.level || "warning",
    method: custom.method || "POST",
    path: custom.path || "/api/custom",
    status_code: Number(custom.status_code) || 500,
    action: custom.action || "stand.custom_log",
    count: Number(custom.count) || 1,
  };
  if (custom.attack.trim()) payload.attack = custom.attack.trim();
  if (custom.client_ip.trim()) payload.client_ip = custom.client_ip.trim();
  if (custom.user_id.trim()) payload.user_id = custom.user_id.trim();
  if (custom.query.trim()) payload.query = custom.query.trim();
  if (custom.body.trim()) payload.body = custom.body.trim();
  if (custom.user_agent.trim()) payload.user_agent = custom.user_agent.trim();
  return payload;
}
