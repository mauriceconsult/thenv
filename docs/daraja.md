# Maxnovate Daraja Gateway

The Maxnovate Daraja Gateway is the centralized Safaricom M-Pesa integration
for the Maxnovate ecosystem.

The current implementation supports STK Push, durable callback persistence and
verification, retryable product notifications, transaction status, and a
configuration health check. C2B and B2C are not implemented.

Maxnovate owns provider communication, payment verification, and notification
delivery. Products remain responsible for their own subscriptions, orders,
wallets, customer balances, and financial records.

## Supported products

| Product | Product code | Application host |
| --- | --- | --- |
| InstaSkul | `INSTASKUL` | `https://instaskul.com` |
| Studio | `STUDIO` | `https://studio.maxnovate.com` |
| Zuria | `ZURIA` | `https://zuria.maxnovate.com` |
| MaxIntel | `MAXINTEL` | `https://maxintel.maxnovate.com` |

These product codes are accepted by the gateway. Product callback paths are
intentionally not prescribed here; each product must implement and test its
receiving handler before its destination is enabled for delivery.

## Deployment configuration

Set these as server-side Vercel environment variables. Use separate Safaricom
credentials for sandbox and production deployments.

| Variable | Purpose |
| --- | --- |
| `DARAJA_ENV` | `sandbox` or `production` |
| `DARAJA_CONSUMER_KEY` | Safaricom OAuth consumer key |
| `DARAJA_CONSUMER_SECRET` | Safaricom OAuth consumer secret |
| `DARAJA_SHORTCODE` | M-Pesa business shortcode |
| `DARAJA_PASSKEY` | STK Push passkey |
| `DARAJA_TRANSACTION_TYPE` | `CustomerPayBillOnline` (default) or `CustomerBuyGoodsOnline` |
| `DARAJA_CALLBACK_URL` | Defaults to `https://maxnovate.com/daraja/webhook` |
| `DARAJA_PLATFORM_API_KEY` | At least 32 characters; shared only with authorized product servers |
| `DARAJA_CRON_SECRET` | At least 32 characters; protects the background worker |
| `DARAJA_PRODUCT_WEBHOOKS` | JSON map of product callback URLs and independent signing secrets |

### Product webhook registry

`DARAJA_PRODUCT_WEBHOOKS` is a JSON object keyed by product code. Each entry
has a public HTTPS `url` and a product-specific `secret` of at least 32
characters. Generate a different cryptographically random secret for each
product and store it only on Maxnovate and that product's server.

Example shape (replace each path placeholder and secret before configuring a
destination; do not commit real credentials):

```json
{
  "INSTASKUL": {
    "url": "https://instaskul.com/<daraja-handler>",
    "secret": "<unique-instaskul-webhook-secret>"
  },
  "STUDIO": {
    "url": "https://studio.maxnovate.com/<daraja-handler>",
    "secret": "<unique-studio-webhook-secret>"
  },
  "ZURIA": {
    "url": "https://zuria.maxnovate.com/<daraja-handler>",
    "secret": "<unique-zuria-webhook-secret>"
  },
  "MAXINTEL": {
    "url": "https://maxintel.maxnovate.com/<daraja-handler>",
    "secret": "<unique-maxintel-webhook-secret>"
  }
}
```

The gateway accepts requests for these product codes independently of whether
a destination is configured. A verified payment with no configured destination
remains in the durable pending-delivery queue; configure the product entry once
its receiver is ready. Do not set an unresolved placeholder path as a real
destination.

The worker validates each configured entry when dispatching: URLs must use
HTTPS and a public hostname, and each entry needs its own signing secret. Do
not expose webhook secrets through client-side environment variables or send
them to any product other than their owner.

## Product API authentication

`POST /daraja/stk-push` requires `x-api-key`, `x-daraja-timestamp` (Unix
seconds), and `x-daraja-signature`. Sign the exact UTF-8 request body with
HMAC-SHA256 using `DARAJA_PLATFORM_API_KEY` as the signing key:

```text
hex(HMAC_SHA256(key, timestamp + "." + raw_request_body))
```

Timestamps must be within five minutes. Product references are unique per
product and idempotent: retrying the same reference and payment details returns
the existing payment rather than starting another STK prompt. Reusing the
reference with different details returns `409`.

Request examples:

```json
{
  "productCode": "INSTASKUL",
  "productReference": "SUB-10021",
  "phoneNumber": "0712345678",
  "amount": 100
}
```

Use the corresponding code (`STUDIO`, `ZURIA`, or `MAXINTEL`) for requests
from those products. Amount is an integer KES value (1–150,000); Kenyan mobile
numbers are normalized to `254...`.

A successful initiation returns `202` with the Maxnovate `reference` and
current status. Products must retain that reference and use the authenticated
status endpoint:

```text
GET /daraja/status/{reference}
```

Sign status requests with the same headers and an empty request body. `FAILED`
means the gateway recorded a definitive provider/configuration failure.
`INITIATION_UNKNOWN` means the provider outcome was ambiguous; do not retry as a
new payment without reconciliation. If Daraja accepted a request but its
correlation IDs could not be saved after bounded retries, the response includes
the checkout request ID; retain it and contact the gateway operator to
reconcile.

## Callback verification and notification delivery

Safaricom calls `POST https://maxnovate.com/daraja/webhook`. The handler stores
the callback before acknowledging it. Callback data alone is not treated as
proof of payment: the worker queries Daraja, compares the result code, and for
successful payments checks the amount, phone number, and receipt against the
stored transaction before creating a product delivery.

Verified notifications include a unique event ID, Maxnovate transaction
reference, product code and reference, amount, `KES` currency, M-Pesa receipt,
payment status, result details, and event timestamp.

Product notifications use the corresponding product's HMAC secret and these
headers:

- `x-maxnovate-timestamp`
- `x-maxnovate-signature`
- `idempotency-key` (the Maxnovate reference)

The signature format is:

```text
hex(HMAC_SHA256(product_webhook_secret, timestamp + "." + raw_request_body))
```

Product handlers must verify the signature and process each Maxnovate
reference idempotently so retries cannot activate a subscription, credit a
wallet, or fulfill an order more than once.

Invoke `GET` or `POST /api/daraja/process` periodically with:

```text
Authorization: Bearer <DARAJA_CRON_SECRET>
```

Configure Vercel Cron or another trusted scheduler to invoke this endpoint.
The worker retries callback verification and product notification delivery
with exponential backoff. If a destination is missing or temporarily
unavailable, the delivery remains pending and is retried.

## Database rollout and endpoints

Run `npx prisma migrate deploy` against the target database before enabling
Daraja. Back up the production database and check migration status before
applying the migration. Do not use `prisma db push` in place of the migration.
The migration creates transaction, callback-event, and webhook-delivery
tables.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/daraja/stk-push` | Authenticated payment initiation |
| `POST` | `/daraja/webhook` | Safaricom STK callback |
| `GET` | `/daraja/status/{reference}` | Authenticated transaction status |
| `GET` | `/daraja/health` | Configuration readiness; no secret values |
| `GET` or `POST` | `/api/daraja/process` | Authenticated verification and delivery worker |

## Deployment strategy

Deploy the gateway centrally at `https://maxnovate.com/daraja`; all four
products use the same gateway.

1. Configure Safaricom sandbox credentials in Maxnovate's Vercel Preview environment.
2. Deploy the database migration and verify the tables are present.
3. Configure each product webhook entry after its receiver is implemented and tested.
4. Test successful, failed, cancelled, duplicate, and delayed-callback STK Push scenarios.
5. Test notification signatures, idempotency, and retry behavior for each product.
6. Configure production Daraja credentials and progressively enable products.

## Architectural principle

Products send signed payment requests to Maxnovate. Maxnovate communicates
with Safaricom, persists and verifies the provider callback, and dispatches a
signed result to the originating product. Products independently confirm the
notification and update their own financial records. Products do not hold
Maxnovate's Daraja credentials or implement their own Safaricom callbacks.
