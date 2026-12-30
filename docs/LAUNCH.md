# Before you launch

## 1. Your protection (do this first)

No contract can remove all risk. Section 8(1) keeps the main duty on your customer (the Data Fiduciary), and the agreements limit what they can claim from you. The Act's penalties can still reach you for data where you are the Data Fiduciary (your own users and staff), and customers can claim if you break the agreement.

- [ ] Register a **private limited company or LLP**. Sell only through it, so claims are against the company and not you personally.
- [ ] Have a **technology and data protection lawyer** review everything in `legal/`. These are drafts, not legal advice. Ask about: the liability cap, the customer indemnity, arbitration, consumer law, and whether any feature needs Consent Manager registration.
- [ ] Buy **cyber and professional indemnity insurance** before the first paying customer.
- [ ] Complete `legal/subprocessors.md` and sign a data agreement with each company on it.
- [ ] Check the name for trademarks. Never use a government emblem, or say "approved", "certified" or "100% compliant".

## 2. Check against the official Rules

These values came from published summaries of the DPDP Rules, 2025, not the Gazette text. Your lawyer must confirm each one.

| Value in the app | Where |
|---|---|
| Detailed breach report within 72 hours | `src/lib/domain/breach.ts` |
| Requests and grievances answered within 90 days at most | `db/migrations/001_init.sql`, settings page |
| 48-hour warning before erasure | `src/lib/domain/jobs.ts` |
| One-year minimum for logs, and whether it delays any erasure | see "Open legal points" |
| What proves that a parent is an identifiable adult | guardian check page |
| Yearly impact assessment and audit | assessments page |

**Open legal points**

- After erasure, the consent history stays under a random id, without name or contact. Confirm that this meets both the duty to erase and the duty to prove consent (section 6(10)).
- When someone is erased, their name and contact stay encrypted in the vendor's open task until you mark it confirmed. Without this the vendor would not know whom to erase. Confirm tasks promptly.
- The Rules may require some data and logs to be kept for a year even after withdrawal. If so, set a legal hold or reject the erasure with that reason until the year ends.
- When a child with a date of birth turns 18, the guardian and the business are told once, but the guardian's consent is not stopped automatically. Confirm what must happen.
- Hindi wording and all templates need review by a fluent legal reader. Bengali, Marathi, Telugu, Tamil, Gujarati, Kannada, Malayalam and Punjabi have machine-made drafts of the standard wording. The other 13 languages have none. No language except English and Hindi opens before someone ticks that a fluent speaker checked it.
- The age check asks people for their date of birth, which is not proof. Confirm when a stronger check is needed.

## 3. Hosting

Simple steps for one server are in [DEPLOY.md](DEPLOY.md). It covers the Docker, migration, HTTPS and proxy points below. The rest is still yours to do.

- [ ] PostgreSQL 16 in an Indian region (for example AWS Mumbai) with encryption, private network, point-in-time recovery and a **tested restore**.
- [ ] Run `npm run migrate` as a separate job with the owner login. The website and worker get only `DATABASE_URL`.
- [ ] Run the website and the worker from the Dockerfile. Only one worker is needed, but more are safe.
- [ ] Use a secrets manager. Keep a second, offline copy of `ENCRYPTION_KEY` and `HASH_KEY`.
- [ ] Put a firewall and rate limiting in front. Set `TRUSTED_PROXY_HOPS` to the exact number of proxies.
- [ ] Monitor `/api/health`, worker errors and disk space. `setup.sh` keeps server logs for 400 days, up to 15 GB. If the disk is small, watch that logs really cover a year.
- [ ] Run `npm run verify` daily and store its output in a different account.
- [ ] Get an independent security test (a CERT-In empanelled auditor is best) before real data.
- [ ] Write down who does what in a breach. The agreement promises customers notice within 24 hours.

The server refuses to start in production if important settings are missing.

## 4. Email, SMS and payments

- [ ] Email: a provider with SPF, DKIM and DMARC set for your domain.
- [ ] SMS: DLT registration, an approved sender and templates, and a small adapter at `SMS_GATEWAY_URL`. Until then only email works.
- [ ] Plans: there is no billing page inside a workspace. Agree the price with each business, then set its plan and end date on the Platform admin page before its 14-day trial ends.
- [ ] Razorpay, only if you bring online payment back (it needs a page with a Buy button): finish KYC, set the keys, add the webhook `APP_URL/api/razorpay` with the event `payment_link.paid`, and make one real test payment. Send GST invoices from your accounting software.

## 5. Android app

The app is for business teams who already have an account. It shows no prices and links to no payment page, to stay within Google Play's payment rules.

1. Choose your final package name, such as `in.yourcompany.consentdesk`. It can never change.
2. Create a Google Play **organisation** account. It needs a D-U-N-S number.
3. In `mobile/`, with a free Expo account:

```bash
npm ci
npx eas-cli build --platform android --profile production
```

Set `API_URL`, `APP_NAME` and `ANDROID_PACKAGE` in the Expo project's production environment first.

4. In Play Console give: privacy policy `APP_URL/legal/privacy`, account deletion page `APP_URL/account`, a demo login for reviewers, and these data safety answers: name, email and user content are collected, encrypted in transit, not shared for advertising, and can be deleted.

A demo login needs two-step login. Give reviewers the setup key for an account that holds only invented data.

## 6. Selling in other countries

The Act also covers foreign companies that offer goods or services to people in India (section 3(b)), so you can sell to them now. The app does **not** yet implement other laws such as the GDPR. Do not claim that it does.
