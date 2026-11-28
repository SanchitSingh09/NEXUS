import { hasPermission, requirePermission, ForbiddenError } from "@/lib/auth/rbac";

describe("RBAC Permissions", () => {
  it("allows admin to manage users and view audit logs", () => {
    expect(hasPermission("admin", "users:manage")).toBe(true);
    expect(hasPermission("admin", "audit_log:view")).toBe(true);
    expect(hasPermission("admin", "problems:moderate")).toBe(true);
  });

  it("denies non-admin roles from admin permissions", () => {
    for (const role of ["citizen", "researcher", "expert"] as const) {
      expect(hasPermission(role, "users:manage")).toBe(false);
      expect(hasPermission(role, "audit_log:view")).toBe(false);
      expect(() => requirePermission(role, "users:manage")).toThrow(ForbiddenError);
    }
  });

  it("restricts profile editing to researchers, experts, and admins", () => {
    expect(hasPermission("citizen", "profile:edit_own")).toBe(false);
    expect(hasPermission("researcher", "profile:edit_own")).toBe(true);
    expect(hasPermission("expert", "profile:edit_own")).toBe(true);
  });
});
