import { describe, expect, it } from "vitest";
import { isChunkLoadError } from "./ErrorBoundary";
import { roleLabel } from "./roles";

describe("isChunkLoadError", () => {
  it("recognises a failed lazy route import in Chromium, Firefox and Safari", () => {
    expect(isChunkLoadError(new TypeError("Failed to fetch dynamically imported module: /assets/StandPage-x1.js"))).toBe(true);
    expect(isChunkLoadError(new TypeError("error loading dynamically imported module: /assets/a.js"))).toBe(true);
    expect(isChunkLoadError(new TypeError("Importing a module script failed."))).toBe(true);
  });
  it("leaves ordinary render errors alone", () => {
    expect(isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'tone')"))).toBe(false);
  });
});

describe("roleLabel", () => {
  it("names the three roles and shows an unknown one as is", () => {
    expect(roleLabel("admin")).toEqual({ ru: "Администратор", en: "Administrator" });
    expect(roleLabel("viewer").en).toBe("Viewer");
    expect(roleLabel("auditor")).toEqual({ ru: "auditor", en: "auditor" });
  });
});
