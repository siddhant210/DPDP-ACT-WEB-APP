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

## Webhooks

Events: `consent.updated`, `guardian.updated`, `request.created`, `principal.corrected`, `principal.erase`. When you receive `principal.erase`, erase that person in your own systems.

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

Add your website in **Developers** to receive the `dpdp:consent` event on your page.
