import { describe, expect, it } from "vitest";
import { isBackdropClick } from "./Dialog";

describe("isBackdropClick", () => {
  const dialog = { name: "dialog" } as unknown as EventTarget;
  const field = { name: "input" } as unknown as EventTarget;

  it("closes when the press and the click both land on the dialog (the ::backdrop)", () => {
    expect(isBackdropClick(dialog, dialog, dialog)).toBe(true);
  });

  it("stays open when a drag starts inside and ends on the backdrop", () => {
    expect(isBackdropClick(field, dialog, dialog)).toBe(false);
  });

  it("stays open for a click inside, or when there was no press", () => {
    expect(isBackdropClick(dialog, field, dialog)).toBe(false);
    expect(isBackdropClick(null, dialog, dialog)).toBe(false);
    expect(isBackdropClick(null, null, null)).toBe(false);
  });
});
