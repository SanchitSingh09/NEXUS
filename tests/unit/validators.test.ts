import { SignUpSchema, LoginSchema, ResetPasswordSchema } from "@/lib/validations/auth";

describe("Auth Validation Schemas", () => {
  it("blocks admin self-registration in SignUpSchema", () => {
    const res = SignUpSchema.safeParse({
      email: "admin-try@example.com",
      password: "ValidPassword@2026",
      fullName: "Test User",
      role: "admin",
    });
    expect(res.success).toBe(false);
  });

  it("lowercases and trims emails", () => {
    const res = LoginSchema.safeParse({
      email: "  USER@Example.COM ",
      password: "secret",
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.email).toBe("user@example.com");
    }
  });

  it("requires matching password confirmation on ResetPasswordSchema", () => {
    const res = ResetPasswordSchema.safeParse({
      token: "abc",
      password: "ValidPassword@2026",
      confirmPassword: "DifferentPassword@2026",
    });
    expect(res.success).toBe(false);
  });
});
