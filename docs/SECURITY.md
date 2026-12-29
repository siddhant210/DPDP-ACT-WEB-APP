# Security and database

## How data is protected

| Risk | Protection |
|---|---|
| One customer sees another's data | PostgreSQL row-level security on every tenant table, forced even for the owner. The app's login cannot bypass it. |
| Database copy is stolen | Names, contacts, guardians, nominees, request text and message text use AES-256-GCM. The keys are not in the database. |
| Finding people without storing plain contacts | A keyed hash per organisation, so the same person has a different hash at each business |
| Someone edits consent history | No update or delete rights, triggers that refuse changes, and a SHA-256 chain that shows edits, even by a database administrator |
| Stolen passwords | scrypt hashes, two-step login required, one-time recovery codes stored only as keyed hashes, attempt limits, 2-hour idle logout |
| Code guessing | 6-digit codes last 10 minutes, allow 5 tries, and are limited per person and per address |
| Script injection and clickjacking | Strict content security policy with a nonce. Only websites that a business approved can show its consent page inside their page; nothing else can be framed. |
| Webhooks used to reach private servers | HTTPS only, public addresses only, checked at connection time, redirects not followed |
| Spreadsheet formula attacks | Exported cells are made safe |

## What this cannot do

- Someone with both the database owner login **and** time can rebuild the whole chain. That is why you should store the daily `npm run verify` output elsewhere. People's receipts also carry fingerprints.
- Someone who controls the running server can read data. Limit and log that access.
- There is one encryption key. Values carry a version (`v1.`), but key rotation is not built yet.
- The app tells vendors to erase and records their confirmation. It cannot check that a vendor really did it, and it cannot erase data in the customer's other systems.
- A vendor's email link shows names and contacts to anyone who has the link. It works for 14 days, and can be cancelled on the Vendors page.
- A date of birth is what the person typed. It is not proof of age.

## Main tables

`organisations`, `users`, `memberships`, `sessions`, `api_keys`, `payments`, `agreement_acceptances` hold business accounts. `purposes`, `notice_versions`, `principals`, `consent_events`, `requests`, `breaches`, `processors`, `processor_tasks`, `data_assets`, `assessments`, `safeguards`, `webhooks`, `messages`, `audit_log` hold each customer's data.

`consent_events` is the proof. `current_consents` is a view of the latest choice for each person and purpose.
