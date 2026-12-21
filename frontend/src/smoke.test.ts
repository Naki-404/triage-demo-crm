import { describe, expect, it } from "vitest";
import { clientsExportUrl } from "./api/customers";

describe("api helpers", () => {
  it("builds the customer export URL under /api", () => {
    expect(clientsExportUrl("csv")).toBe("/api/customers/export?fmt=csv");
    expect(clientsExportUrl("xlsx")).toBe("/api/customers/export?fmt=xlsx");
  });
});
