import { describe, expect, it } from "vitest";
import { normalizeUserRole } from "./auth";

describe("managed account roles", () => {
  it("maps legacy and invalid account roles to Store", () => {
    expect(normalizeUserRole()).toBe("store");
    expect(normalizeUserRole("user")).toBe("store");
  });

  it("preserves managed roles", () => {
    expect(normalizeUserRole("admin")).toBe("admin");
    expect(normalizeUserRole("store")).toBe("store");
    expect(normalizeUserRole("store_admin")).toBe("store_admin");
    expect(normalizeUserRole("account")).toBe("account");
  });
});
