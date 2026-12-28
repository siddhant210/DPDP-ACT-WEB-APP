# ConsentDesk: DPDP Act consent and privacy platform

A subscription product for businesses in India: notices, consent, privacy requests, grievances, children's consent, breach response, retention, vendors, impact assessments and tamper-evident proof under the Digital Personal Data Protection Act, 2023.

**Read [docs/LAUNCH.md](docs/LAUNCH.md) before you take a real customer.** Also: [API guide](docs/API.md) · [Security and database](docs/SECURITY.md)

| Part | Where |
|---|---|
| Website, customer consent page, API | `src/` (Next.js, TypeScript) |
| Background worker: messages, webhooks, retention | `scripts/worker.ts` |
| Database | `db/migrations/` (PostgreSQL 16) |
| Android app for staff | `mobile/` (Expo, React Native) |
| Agreements | `legal/` |

## Run it on your computer

You need Node.js 22 and Docker.

```bash
npm ci
docker compose up -d
cp .env.example .env
npm run keys
```

Put the two keys in `.env`, set both database passwords (`localonly` for the owner, any new one for `dpdp_app`), then:

```bash
npm run migrate
npm run dev
```

Open http://localhost:3000. With `MESSAGE_MODE=log`, links and codes appear in the terminal. In a second terminal run `npm run worker`.

## Put it online

Follow [docs/DEPLOY.md](docs/DEPLOY.md): one server, one script.

## Tests

```bash
npm test
npm run build && npm run e2e
```

`npm run e2e` needs Playwright with Chromium. It uses a temporary database.

## Common changes

- **Name:** `APP_NAME`. **Prices and limits:** `PLANS` in `src/lib/config.ts`.
- **Industry templates:** `src/lib/templates.ts`.
- **Agreements:** edit `legal/*.md` and raise `LEGAL_VERSION` in `src/lib/legal.ts`. Every customer is then asked to accept again.
