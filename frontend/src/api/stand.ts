/** Stand control (routers/stand.py, admin + stand_ui) and the public mode signal (main.py). */
import { get, patch, post, type CallOptions } from "./client";
import type { CustomLogIn, SimulateResult, SimulateScenario, StandPatch, StandPublic, StandState } from "./types";

/** GET /api/stand/public: no auth; tells the SPA whether to show the Stand screen. */
export function getStandPublic(opts?: CallOptions): Promise<StandPublic> {
  return get<StandPublic>("/api/stand/public", undefined, { ...opts, resetOn401: false });
}

export function getStand(opts?: CallOptions): Promise<StandState> {
  return get<StandState>("/api/stand", undefined, opts);
}

/** PATCH replaces the whole stand state: every flag not named is switched off. */
export function patchStand(body: StandPatch): Promise<StandState> {
  return patch<StandState>("/api/stand", body);
}

export function listScenarios(opts?: CallOptions): Promise<SimulateScenario[]> {
  return get<{ scenarios: SimulateScenario[] }>("/api/stand/simulate", undefined, opts).then((r) => r.scenarios);
}

export function simulate(scenario: string, count?: number): Promise<SimulateResult> {
  return post<SimulateResult>("/api/stand/simulate", count ? { scenario, count } : { scenario });
}

export function simulateCustom(body: CustomLogIn): Promise<SimulateResult> {
  return post<SimulateResult>("/api/stand/simulate/custom", body);
}
