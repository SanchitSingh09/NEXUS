import {
  validatePasswordPolicy,
  hashPassword,
  verifyPassword,
} from "@/lib/auth/password";

describe("Password Policy & Hashing", () => {
  it("rejects passwords shorter than 10 characters", () => {
    const res = validatePasswordPolicy("Ab1!short");
    expect(res.valid).toBe(false);
    expect(res.errors[0]).toContain("at least 10");
  });

  it("rejects missing uppercase, lowercase, digit, or special char", () => {
    expect(validatePasswordPolicy("alllowercase12!").valid).toBe(false);
    expect(validatePasswordPolicy("ALLUPPERCASE12!").valid).toBe(false);
    expect(validatePasswordPolicy("NoNumbersHere!!").valid).toBe(false);
    expect(validatePasswordPolicy("NoSpecialChar12").valid).toBe(false);
  });

  it("rejects common passwords even if they meet length", () => {
    const res = validatePasswordPolicy("Password@1");
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.toLowerCase().includes("common"))).toBe(true);
  });

  it("accepts strong unique passwords", () => {
    const res = validatePasswordPolicy("C0mpl3x!Nexus#2026");
    expect(res.valid).toBe(true);
    expect(res.errors).toHaveLength(0);
  });

  it("hashes with argon2id and verifies correctly", async () => {
    const raw = "C0mpl3x!Nexus#2026";
    const hashed = await hashPassword(raw);
    expect(hashed).toContain("$argon2id$");
    expect(await verifyPassword(raw, hashed)).toBe(true);
    expect(await verifyPassword("WrongPassword!1", hashed)).toBe(false);
  });
});
