import {
  signAccessToken,
  verifyAccessToken,
  generateRefreshToken,
  hashToken,
  generateOpaqueToken,
} from "@/lib/auth/tokens";

describe("JWT & Opaque Tokens", () => {
  it("signs and verifies access token payload", async () => {
    const token = await signAccessToken({
      sub: "user-123",
      email: "test@example.com",
      role: "researcher",
      status: "active",
    });

    const decoded = await verifyAccessToken(token);
    expect(decoded).not.toBeNull();
    expect(decoded?.sub).toBe("user-123");
    expect(decoded?.role).toBe("researcher");
    expect(decoded?.jti).toBeTruthy();
  });

  it("returns null for tampered tokens", async () => {
    const decoded = await verifyAccessToken("invalid.jwt.token");
    expect(decoded).toBeNull();
  });

  it("generates distinct refresh tokens and deterministic SHA-256 hashes", () => {
    const t1 = generateRefreshToken();
    const t2 = generateRefreshToken();
    expect(t1.raw).not.toBe(t2.raw);
    expect(t1.family).not.toBe(t2.family);
    expect(hashToken(t1.raw)).toBe(t1.hash);
  });

  it("generates opaque tokens with matching hashes", () => {
    const op = generateOpaqueToken(32);
    expect(op.raw).toHaveLength(64);
    expect(hashToken(op.raw)).toBe(op.hash);
  });
});
