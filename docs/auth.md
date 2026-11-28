# Authentication & Authorisation Architecture

## Token Lifetimes & Storage

| Token | Lifetime | Storage | Format |
| :--- | :--- | :--- | :--- |
| **Access Token** (`nexus_access`) | 15 minutes | `httpOnly`, `SameSite=Lax`, `Secure` (prod) cookie | Signed JWT (HS256 via `jose`) |
| **Refresh Token** (`nexus_refresh`) | 7 days (30 days if Remember Me) | `httpOnly`, `SameSite=Lax`, `Secure` (prod) cookie; SHA-256 hash in `refresh_tokens` | 64-byte CSPRNG hex |
| **CSRF Token** (`nexus_csrf`) | Matches refresh token | Readable cookie (`httpOnly: false`) + `x-csrf-token` header | 16-byte CSPRNG hex |
| **Email Verification Token** | 24 hours | SHA-256 hash in `email_verification_tokens` | Single-use 32-byte hex |
| **Password Reset Token** | 30 minutes | SHA-256 hash in `password_reset_tokens` | Single-use 32-byte hex |

No tokens are stored in `localStorage` or `sessionStorage`.

## Core Flows

1. **Sign Up & Verification:** Users self-select `citizen`, `researcher`, or `expert` (`admin` is never self-selectable). Passwords require ≥10 chars, upper/lowercase, digit, special character, and common-password rejection, hashed with `argon2id`. Unverified users can sign in but cannot submit problems (`403`).
2. **Login & Lockout:** Generic `"Invalid email or password"` on failure. Rate-limited to 5 attempts / 15 min per IP and per email (`429` with `Retry-After`). 10 consecutive failures lock the account for 15 minutes.
3. **Refresh Rotation & Reuse Detection:** Every `/api/v1/auth/refresh` call revokes the presented token and issues a new token in the same `family`. Presenting an already-revoked token revokes the entire `family` and logs `auth.refresh_token.reuse_detected` to `audit_log`.
4. **Google OAuth (OIDC):** Optional `/api/v1/auth/google` flow with CSRF `state` cookie; links verified Google emails to existing accounts and hides the UI button when `GOOGLE_CLIENT_ID` is unset.
5. **Logout & Password Reset:** `/api/v1/auth/logout` revokes the current refresh token (`?all=true` revokes all user sessions). Password reset revokes all active sessions.

## Threat Model Summary

- **XSS:** Mitigated by `httpOnly` auth cookies (tokens inaccessible to JS) and security headers.
- **CSRF:** Mitigated by `SameSite=Lax` cookies plus double-submit `x-csrf-token` header check on state-changing routes.
- **Account Enumeration:** Mitigated by generic login errors and constant-response forgot-password endpoint.
- **Privilege Escalation:** Enforced server-side via `requireRole(...)`, `requireVerified(...)`, and `requireOwnership(...)` in `src/lib/api/handler.ts`.
