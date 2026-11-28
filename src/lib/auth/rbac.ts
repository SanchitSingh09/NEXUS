export type UserRole = "citizen" | "researcher" | "expert" | "admin";

export const PERMISSIONS = {
  // Problems
  "problems:create": ["citizen", "researcher", "expert", "admin"],
  "problems:edit_own": ["citizen", "researcher", "expert", "admin"],
  "problems:moderate": ["admin"],
  "problems:view_private": ["admin"],
  // Profiles
  "profile:edit_own": ["researcher", "expert", "admin"],
  // Matches
  "matches:view_own_problem": ["citizen", "researcher", "expert", "admin"],
  "matches:respond": ["researcher", "expert", "admin"],
  "matches:override": ["admin"],
  // Users
  "users:manage": ["admin"],
  "audit_log:view": ["admin"],
  "ai_requests:view": ["admin"],
  // Teams
  "teams:create": ["citizen", "researcher", "expert", "admin"],
  "teams:manage": ["admin"],
} as const;

export type Permission = keyof typeof PERMISSIONS;

export function hasPermission(role: UserRole, permission: Permission): boolean {
  const allowedRoles = PERMISSIONS[permission] as readonly string[];
  return allowedRoles.includes(role);
}

export function requirePermission(role: UserRole, permission: Permission): void {
  if (!hasPermission(role, permission)) {
    throw new ForbiddenError(`Role '${role}' lacks permission '${permission}'`);
  }
}

export class ForbiddenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ForbiddenError";
  }
}

export class UnauthorizedError extends Error {
  constructor(message = "Authentication required") {
    super(message);
    this.name = "UnauthorizedError";
  }
}
