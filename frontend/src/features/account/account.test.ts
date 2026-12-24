import { describe, expect, it } from "vitest";
import { linkToken, passwordRules, rulesMet } from "./passwordRules";

const failed = (password: string, name = "aigerim") => passwordRules(password, name).filter((r) => !r.ok).map((r) => r.id);

describe("passwordRules", () => {
  it("accepts what the server accepts", () => {
    expect(rulesMet(passwordRules("Fresh-pass-2027", "aigerim"))).toBe(true);
    expect(rulesMet(passwordRules("пароль-степь-2", "aigerim"))).toBe(true);
  });
  it("names the rule that is not met", () => {
    expect(failed("short1")).toEqual(["length"]);
    expect(failed("onlyletterslong")).toEqual(["mix"]);
    expect(failed("xxAIGERIM2027")).toEqual(["name"]);
  });
  it("ticks nothing for an empty field", () => expect(failed("")).toEqual(["length", "mix", "name"]));
});

describe("linkToken", () => {
  it("reads the fragment", () => expect(linkToken("#abcDEF_123-abcDEF_123-abc")).toBe("abcDEF_123-abcDEF_123-abc"));
  it("refuses anything else", () => {
    for (const bad of ["", "#", "#short", "#<script>alert(1)</script>aaaaaaaa"]) expect(linkToken(bad)).toBeNull();
  });
});
