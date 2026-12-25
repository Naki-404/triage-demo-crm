import { describe, expect, it } from "vitest";
import { EMPTY_CUSTOM, customLogPayload, flagKeys, flagLabel, modeOf, modePayload, togglePayload } from "./standPayloads";

const snap = { crm_mode: "experiment", FAULT_IIN_SECOND_WEIGHTS: true, FAULT_NAME_SEARCH_RAW_SQL: false, VULN_STORED_XSS: false };

describe("stand mode and flags (legacy StandPage parity)", () => {
  it("reads the mode, falling back to clean", () => {
    expect(modeOf(snap)).toBe("experiment");
    expect(modeOf({ crm_mode: "vuln" })).toBe("vuln");
    expect(modeOf({ crm_mode: "production" })).toBe("clean");
    expect(modeOf({})).toBe("clean");
  });

  it("sends only crm_mode for a mode button", () => {
    expect(modePayload("vuln")).toEqual({ crm_mode: "vuln" });
  });

  it("sends the mode plus one flag, turning clean into experiment", () => {
    expect(togglePayload("clean", "FAULT_X", true)).toEqual({ crm_mode: "experiment", FAULT_X: true });
    expect(togglePayload("vuln", "VULN_Y", false)).toEqual({ crm_mode: "vuln", VULN_Y: false });
    expect(togglePayload("experiment", "FAULT_X", true)).toEqual({ crm_mode: "experiment", FAULT_X: true });
  });

  it("lists flags from the snapshot in server order, never from a fixed list", () => {
    expect(flagKeys(snap, "FAULT_")).toEqual(["FAULT_IIN_SECOND_WEIGHTS", "FAULT_NAME_SEARCH_RAW_SQL"]);
    expect(flagKeys(snap, "VULN_")).toEqual(["VULN_STORED_XSS"]);
    expect(flagLabel("FAULT_IIN_SECOND_WEIGHTS", "FAULT_")).toBe("IIN_SECOND_WEIGHTS");
    expect(flagLabel("VULN_STORED_XSS", "VULN_")).toBe("STORED_XSS");
  });
});

describe("customLogPayload (legacy sendCustom parity)", () => {
  it("refuses an empty message", () => {
    expect(customLogPayload(EMPTY_CUSTOM)).toBeNull();
    expect(customLogPayload({ ...EMPTY_CUSTOM, message: "   " })).toBeNull();
  });

  it("sends the defaults and leaves empty optional fields out", () => {
    expect(customLogPayload({ ...EMPTY_CUSTOM, message: " repeated 403 " })).toEqual({
      message: "repeated 403",
      level: "warning",
      method: "POST",
      path: "/api/custom",
      status_code: 500,
      action: "stand.custom_log",
      count: 1,
    });
  });

  it("falls back like the legacy page on cleared fields", () => {
    const payload = customLogPayload({ ...EMPTY_CUSTOM, message: "m", path: "", action: "", status_code: 0, count: 0 });
    expect(payload).toMatchObject({ path: "/api/custom", action: "stand.custom_log", status_code: 500, count: 1 });
  });

  it("trims and sends the optional fields when set", () => {
    const payload = customLogPayload({
      ...EMPTY_CUSTOM,
      message: "m",
      level: "error",
      method: "GET",
      status_code: 403,
      count: 5,
      attack: " T1110 ",
      client_ip: "203.0.113.10",
      user_id: "7",
      query: "name=x' OR '1'='1",
      body: '{"role":"admin"}',
      user_agent: "sqlmap/1.8",
    });
    expect(payload).toEqual({
      message: "m",
      level: "error",
      method: "GET",
      path: "/api/custom",
      status_code: 403,
      action: "stand.custom_log",
      count: 5,
      attack: "T1110",
      client_ip: "203.0.113.10",
      user_id: "7",
      query: "name=x' OR '1'='1",
      body: '{"role":"admin"}',
      user_agent: "sqlmap/1.8",
    });
  });
});
