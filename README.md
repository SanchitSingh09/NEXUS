# NEXUS Match

NEXUS Match crowdsources societal challenges from communities, hospitals, municipalities, and NGOs and connects them with vetted academic researchers and industry experts through university-industry partnerships.

## Prerequisites

- **Node.js** 20+ (tested on v26.9.0)
- **PostgreSQL** 16+ running locally or via Docker
- **npm** 10+

## Quick Setup (< 10 commands)

```bash
# 1. Install dependencies
npm install

# 2. Copy environment configuration and edit DATABASE_URL / secrets
cp .env.example .env

# 3. Create PostgreSQL databases
createdb nexus_match && createdb nexus_match_test

# 4. Generate Prisma client & run migrations
npx prisma generate && npm run migrate

# 5. Seed realistic data (idempotent)
npm run seed

# 6. Start the development server
npm run dev
```

Open `http://localhost:3000` in your browser. Interactive OpenAPI docs are at `http://localhost:3000/api/docs`.

## Environment Variables

| Variable | Required | Description | Default / Example |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` | Yes | PostgreSQL connection string | `postgresql://postgres:password@localhost:5432/nexus_match` |
| `TEST_DATABASE_URL` | For tests | PostgreSQL connection string for integration tests | `postgresql://postgres:password@localhost:5432/nexus_match_test` |
| `JWT_ACCESS_SECRET` | Yes | Secret for signing 15m access JWTs | Generate with `openssl rand -base64 32` |
| `JWT_REFRESH_SECRET` | Yes | Secret for refresh token operations | Generate with `openssl rand -base64 32` |
| `JWT_ACCESS_EXPIRES_IN` | No | Access token lifetime | `15m` |
| `JWT_REFRESH_EXPIRES_IN` | No | Refresh token lifetime | `7d` |
| `GOOGLE_CLIENT_ID` | No | Google OAuth 2.0 Client ID (hidden when unset) | `""` |
| `GOOGLE_CLIENT_SECRET` | No | Google OAuth 2.0 Client Secret | `""` |
| `EMAIL_PROVIDER` | No | `console` (dev) or `smtp` (production) | `console` |
| `SMTP_HOST` / `SMTP_PORT` | Prod | SMTP relay host and port | `smtp.gmail.com` / `587` |
| `SMTP_USER` / `SMTP_PASS` | Prod | SMTP credentials | `""` |
| `APP_URL` | Yes | Public base URL of the app | `http://localhost:3000` |
| `DEV_SEED_PASSWORD` | Dev only | Shared password for seeded accounts when `APP_ENV=development` | `DevPassword@2024!` |
| `UPLOAD_DIR` | No | Upload directory outside web root | `./uploads` |
| `MAX_UPLOAD_SIZE_MB` | No | Max attachment upload size in MB | `10` |
| `NEXT_PUBLIC_MAINTENANCE_MODE` | No | Show maintenance banner when `"true"` | `false` |

## Seeding

```bash
# Idempotent seed (safe to run multiple times without duplicates)
npm run seed

# Reset all tables and reseed from scratch
npm run seed:reset
```

## Default Dev Accounts

Only enabled when `APP_ENV=development` (shared password: `DevPassword@2024!`):

- **Admin:** `admin@nexusmatch.dev`
- **Citizen:** `citizen.ravi@example.com`
- **Researcher:** `researcher.aditya@example.com`
- **Industry Expert:** `expert.arvind@example.com`

## Running Tests & Checks

```bash
npm run type-check   # TypeScript strict check
npm run lint         # ESLint
npm test             # Jest unit & DB integration tests
npm run test:e2e     # Playwright browser smoke & responsive tests
```

## Troubleshooting

- **`role "postgres" does not exist`:** On macOS Homebrew PostgreSQL, your local OS username is the default role. Set `DATABASE_URL="postgresql://$USER@localhost:5432/nexus_match"`.
- **Unverified account cannot submit problems:** In development, visit `http://localhost:3000/auth/dev-mailbox` to click verification and password-reset links printed by the console email provider.

## Running the AI Service (Phase 1)

### Option A: Local Python (CPU)

```bash
cd ai-service
cp .env.example .env
pip install -r <(python -c "import tomllib; print('\n'.join(tomllib.load(open('pyproject.toml','rb'))['project']['dependencies']))") # or pip install -e ".[dev]"
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### Option B: Docker Compose (Web + PostgreSQL + AI Service)

```bash
docker compose up --build
```

Verify both services:
- Web app: `http://localhost:3000/api/v1/health`
- AI service: `http://localhost:8000/ready`
- AI unit/model tests: `cd ai-service && ruff check app && mypy app && pytest -v`
