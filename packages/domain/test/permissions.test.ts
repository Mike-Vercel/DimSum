import { describe, expect, it } from "vitest";
import { can, isStaffRole, permissionsOf } from "../src/permissions";

describe("permissions", () => {
  it("gives the developer everything the owner has, and nothing of the rider", () => {
    expect(permissionsOf("DEVELOPER")).toEqual(permissionsOf("SUPER_ADMIN"));
    expect(can("DEVELOPER", "staff:manage")).toBe(true);
    expect(can("DEVELOPER", "rider:self")).toBe(false);
    expect(isStaffRole("DEVELOPER")).toBe(true);
  });

  it("keeps team management to owners and the developer", () => {
    expect(can("ADMIN", "staff:manage")).toBe(false);
    expect(can("STAFF", "staff:manage")).toBe(false);
    expect(isStaffRole("RIDER")).toBe(false);
    expect(isStaffRole("CUSTOMER")).toBe(false);
  });
});
