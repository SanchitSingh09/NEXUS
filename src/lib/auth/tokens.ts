import { createHash, randomBytes } from "crypto";
import { v4 as uuidv4 } from "uuid";
export { signAccessToken, verifyAccessToken, type AccessTokenPayload } from "./jwt-edge";

export function generateRefreshToken(): { raw: string; hash: string; family: string } {
  const raw = randomBytes(64).toString("hex");
  const hash = createHash("sha256").update(raw).digest("hex");
  const family = uuidv4();
  return { raw, hash, family };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generateOpaqueToken(bytes = 32): { raw: string; hash: string } {
  const raw = randomBytes(bytes).toString("hex");
  const hash = createHash("sha256").update(raw).digest("hex");
  return { raw, hash };
}
