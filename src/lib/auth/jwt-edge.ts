import { SignJWT, jwtVerify } from "jose";
import { v4 as uuidv4 } from "uuid";

const ACCESS_SECRET = new TextEncoder().encode(
  process.env.JWT_ACCESS_SECRET || "dev-access-secret-change-me"
);

export type AccessTokenPayload = {
  sub: string;
  email: string;
  role: string;
  status: string;
  jti: string;
};

export async function signAccessToken(
  payload: Omit<AccessTokenPayload, "jti">
): Promise<string> {
  const jti = uuidv4();
  return new SignJWT({ ...payload, jti })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(process.env.JWT_ACCESS_EXPIRES_IN || "15m")
    .setIssuer("nexus-match")
    .setAudience("nexus-match-client")
    .sign(ACCESS_SECRET);
}

export async function verifyAccessToken(
  token: string
): Promise<AccessTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, ACCESS_SECRET, {
      issuer: "nexus-match",
      audience: "nexus-match-client",
    });
    return payload as unknown as AccessTokenPayload;
  } catch {
    return null;
  }
}
