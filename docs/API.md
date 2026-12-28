# API

Create a key in **Developers**. Use it only on your server: `Authorization: Bearer ck_...`. All bodies are JSON. The limit is 1,200 calls a minute per key.

Name a person with one of `contact` (email or mobile), `external_ref` (your customer number) or `principal_id`.

## Check before using data

`POST /api/v1/consents/check` with `{"contact": "a@example.com", "purpose": "marketing"}`

Returns `{"allowed": true, "reason": "consent", ...}`. If your call fails, treat the answer as **not allowed**. Other reasons: `legitimate_use`, `no_record`, `no_consent`, `consent_declined`, `consent_withdrawn`, `guardian_not_verified`, `not_allowed_for_children`, `unknown_purpose`.

## Get the current notice

`GET /api/v1/consents` returns the notice text in every language and its `notice_version`.

## Record consent from your own screen

`POST /api/v1/consents`

```json
{"contact": "a@example.com", "name": "Asha Rao", "adult": true, "external_ref": "C-1001",
 "notice_version": "2026.1", "language": "en", "choices": {"treatment": true, "marketing": false}}
```

Show the current notice first, tick nothing in advance, and check the person's identity yourself. An old `notice_version` returns 409. Children need the hosted page.

## Withdraw

`POST /api/v1/consents/withdraw` with `{"contact": "a@example.com", "purposes": ["marketing"]}` or `"purposes": "all"`.

## Guardian checks

When a parent signs up a child, you get the webhook `guardian.pending` with the `principal_id`. If you add your check service in **Settings**, the parent also sees a **Verify now** button that opens `https://your-service/?principal_id=...`.

Your service checks that the person is an adult and the parent or guardian, for example through a DigiLocker partner. Then your server sends the result:

`POST /api/v1/guardians` with `{"principal_id": "...", "result": "verified", "method": "digilocker_token", "reference": "token-123"}`

`method` is `digilocker_token`, `verification_service` or `existing_verified_record`. Never trust a result that comes from the parent's browser, and never send an Aadhaar number.

## Webhooks

Events: `consent.updated`, `guardian.pending`, `guardian.updated`, `request.created`, `principal.corrected`, `principal.erase`. When you receive `principal.erase`, erase that person in your own systems.

Body: `{"id", "event", "data"}`. Check it like this, and ignore an `id` you have already handled:

```js
const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(`${req.headers['x-timestamp']}.${rawBody}`).digest('hex')
const valid = crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(req.headers['x-signature'])) && Math.abs(Date.now() / 1000 - req.headers['x-timestamp']) < 300
```

We try 8 times over several days until you answer with a 2xx status.

## Website button

```html
<script src="https://YOUR-SITE/widget.js" data-org="your-page-name" data-label="Privacy choices"></script>
```

Add `data-mode="inline"` to show the whole form inside your page. `data-lang="hi"` chooses the first language. Some browsers block sign-in inside another website, so a link to open it in a new window is always shown below the form.

Add your website in **Developers** to show the form inside your page and to receive the `dpdp:consent` event on your page.

## For vendors

A business can choose **Message to their system** for a vendor. The vendor then gets a signed `POST` for each task, with the same headers and signature check as above:

```json
{"id": "...", "event": "vendor.erase", "data": {"organisation": "Asha Clinic",
 "person": {"reference": "C-1001", "name": "Asha Rao", "contact": "a@example.com"},
 "purpose": null, "confirm_url": "https://YOUR-SITE/api/vendor/..."}}
```

Events are `vendor.erase` (erase everything about the person) and `vendor.stop_processing` (stop for the named `purpose`). A 2xx answer only means "received". After the work is finished, send an empty `POST` to `confirm_url`. Only then is the task closed.
