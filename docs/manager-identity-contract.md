# Manager identity and billing contract

This document records the Manager API contract currently used by Maxintel,
what Manager implements today, and the gap between the current per-user model
and the required per-organization billing model. Manager was not changed for
this documentation.

## Authentication

Manager authenticates these server-to-server requests with the `x-api-key`
header. Its `verifyProductApiKey(req, "maxintel")` helper compares that value
to the server-side `MAXINTEL_INTERNAL_SECRET` using a timing-safe comparison.
Missing configuration returns `503`; a missing or invalid key returns `401`.

Maxintel's Manager client sends `MANAGER_INTERNAL_SECRET` as `x-api-key`.
Therefore, the configured value of `MANAGER_INTERNAL_SECRET` in Maxintel must
match Manager's `MAXINTEL_INTERNAL_SECRET`. These are server-only secrets;
neither Maxintel's product-chat keys nor the Manager key belong in a browser.
Use HTTPS outside local development.

## Clerk identity resolution: implemented

This is the path used by Maxintel's Clerk-session chat, including the Maxnovate
chat page through its server-side proxy.

```http
POST /api/identities/resolve
x-api-key: <Maxintel internal secret>
Content-Type: application/json
```

Request:

```json
{
  "clerkUserId": "user_..."
}
```

`clerkUserId` is the subject from the authenticated Clerk session. Manager
looks up the external identity for its configured `MAXINTEL_CLERK_ISSUER`.

When the Clerk identity is not linked to a Manager user, Manager currently
returns HTTP `404`:

```json
{ "error": "Identity not linked" }
```

When the identity is linked, Manager currently returns HTTP `200`:

```json
{
  "userId": "manager-user-uuid",
  "subscriptionActive": true,
  "balance": 120
}
```

If that Manager user has no Maxintel subscription, the current endpoint still
returns HTTP `200`, with `subscriptionActive: false`. The balance is the user's
credit-account balance, or `0` if no account exists. An active subscription is
currently computed from a subscription row whose app is `maxintel`, status is
`active`, and expiry is absent or in the future.

Missing `MAXINTEL_CLERK_ISSUER` returns `503`. A database or handler failure
returns `500`.

## Manager-user UUID identity lookup: expected by product chat, missing

Maxintel's trusted product mode expects this endpoint:

```http
GET /api/apps/maxintel/users/{userId}/identity
x-api-key: <Maxintel internal secret>
```

There is no request body. `userId` is the Manager user UUID provided in the
trusted product request's `x-manager-user-id` header. The product identity is
selected by validating its own secret at Maxintel; it is not supplied as a
caller-controlled Manager parameter.

The Maxintel client expects the same success shape as the Clerk resolver:

```json
{
  "userId": "manager-user-uuid",
  "subscriptionActive": true,
  "balance": 120
}
```

The response `userId` must match the requested UUID. For a UUID that is not a
Manager user, Maxintel expects HTTP `404` with:

```json
{ "error": "User not found", "code": "USER_NOT_FOUND" }
```

For an existing user with no applicable Maxintel subscription, the compatible
response is HTTP `200` with `subscriptionActive: false` and a numeric balance
(zero when no balance is available). Maxintel then returns its
`billing_required` access state.

Manager has the Clerk resolver above and product-authenticated credit
reservation routes, and implements this UUID identity route with the response
shape above. Organization membership and billing-owner selection remain
Maxnovate responsibilities; Manager reports billing for the requested
user-level UUID. A generic `404` without
the `USER_NOT_FOUND` code is not treated as proof the user is missing.

## Organization billing: unsupported by this contract

Neither identity response includes an organization ID or an organization
subscription/credit status. Manager's current schema is user-scoped:

- subscriptions are unique by `(userId, app)`;
- `CreditAccount` is keyed by `userId`;
- credit reservations are keyed to `userId` and app;
- ledger entries record an app but still belong to a user.

Consequently, these routes do **not** establish whether an organization has an
active Maxintel subscription or sufficient organization credits. A missing
user-level Maxintel subscription yields `subscriptionActive: false`; it does
not mean "the user's organization has no subscription." Maxintel currently
reserves and settles against the resolved Manager `userId` and that user's
credit account.

If billing is per organization, the identity/billing contract must be extended
before relying on it for that policy. It needs an authoritative organization
identity (or billing-account ID), subscription status and expiry for that
organization, and the organization's available credit balance. Reservation,
settlement, and release must use that same billing-account scope. Do not infer
an organization from a Clerk subject or silently treat a user's balance as an
organization balance.

## Call sites and behavior when the UUID route is missing

1. `resolveManagerIdentity()` and `resolveManagerUserIdentity()` are defined in
   `packages/server/src/lib/manager.ts`. Both use `MANAGER_URL`, send
   `MANAGER_INTERNAL_SECRET` as `x-api-key`, and call Manager server-to-server.
2. `resolveChatBillingAccount()` in
   `packages/server/src/lib/manager-chat-billing.ts` calls
   `POST /api/identities/resolve` for Clerk-session chat. It is used by:
   - `GET /platform/chat/access` and Clerk mode of `POST /platform/chat` in
     `packages/server/src/routes/platform.ts`;
   - the CLI's OAuth-authenticated `/chat` route in
     `packages/server/src/routes/chat.ts`.
3. Maxnovate's `/api/maxintel/chat/access` proxy obtains the signed-in Clerk
   session token and forwards it to Maxintel's `/platform/chat/access`.
   Maxnovate's `/api/maxintel/chat` proxy forwards chat requests in the same
   server-side manner. Neither browser route calls Manager directly nor sends
   a Manager user ID.
4. `resolveProductChatBillingAccount()` in
   `packages/server/src/lib/manager-chat-billing.ts` calls
   `GET /api/apps/maxintel/users/{userId}/identity`. Product mode in
   `POST /platform/chat` invokes it after validating the product secret and
   Manager UUID. It then reserves, settles, or releases credits against the
   returned Manager user ID.

For Clerk mode, an unlinked identity's `404` becomes Maxintel's `not_linked`
access state. An existing user with `subscriptionActive: false` becomes
`billing_required`. For product mode, a `404` with `code: "USER_NOT_FOUND"`
becomes `user_not_found`; a mismatched user ID, generic `404`, `401`, malformed
response, network error, or Manager `5xx` becomes `manager_unavailable` (HTTP
`503` from Maxintel). Missing Manager configuration also fails closed as
`manager_unavailable`.

The implemented UUID route lets trusted product chat verify the Manager user
and subscription before reserving credits. Maxnovate must verify Clerk-org
membership and select the billing-owner Manager UUID before calling Manager.
The Clerk path continues to use the Clerk resolver. Both paths rely on
user-level rather than organization-level billing decisions.

## Maxintel shared chat-limit migration

The migration is
`packages/database/prisma/migrations/20261216090000_chat_rate_limits/migration.sql`.
It adds two PostgreSQL tables and their indexes:

| Table | Columns |
| --- | --- |
| `ChatRateLimitEvent` | `id TEXT` primary key; `dimension TEXT NOT NULL`; `createdAt TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP` |
| `ChatStreamLease` | `id TEXT` primary key; `userId TEXT NOT NULL`; `expiresAt TIMESTAMP(3) NOT NULL`; `createdAt TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP` |

Indexes:

- `ChatRateLimitEvent(dimension, createdAt)`
- `ChatRateLimitEvent(createdAt)`
- `ChatStreamLease(userId, expiresAt)`
- `ChatStreamLease(expiresAt)`

There are no foreign keys, existing-table alterations, or data backfills in
this migration. The event table stores rolling user/product limit events; the
lease table stores expiring concurrent-stream slots. Expired rows are removed
by the limiter during its normal checks.

The migration is additive and low risk relative to a destructive/data rewrite,
but it is **not automatically reversible**: Prisma migrations in this repo do
not include a down migration, and this SQL has no rollback section. A manual
rollback would need to drop the four indexes and both tables. Doing so discards
limiter events/leases and must only be considered after stopping code that
depends on them.

For production, inspect the target database and Prisma migration status, take
the normal backup, and apply this migration once through the deployment
migration process before enabling code that reads these tables. It creates
new tables and ordinary indexes, but still takes database locks while running;
schedule and monitor it under the normal production change process. Do not use
`prisma migrate reset` on a live database. The migration has not been applied
or tested against the live database as part of this documentation task.
