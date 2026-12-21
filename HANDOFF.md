# Billing owner rewrite: implemented, unverified; not enabled

This file must be removed or moved before merge. The source checkout at
`D:\maxnovate` was left unchanged. Do not copy from it. This branch is based
on `master` at `7f5eb2b7c2c81efd73146650522ea2b0d679412d`.

## Current recovery status

The access prompts, verified-member billing summary, admin self-assignment,
and messages-only chat UI are implemented. Local tests do not establish live
Manager, Maxintel, or payment behavior. The live integration test and staging
checks below remain outstanding.
`CHAT_ENABLED` defaults off; do not enable it without the prerequisites below
and explicit approval.

The Maxintel product-chat dependency is commit 6e994df. Its deployment and
behavior in the target environment have not been verified here. Provisioning
the dedicated product chat secret is deferred; do not generate, expose, or
record its value in this handoff. Outstanding cross-repository work also
includes Manager read-only lookup, external ID and no-restore upsert; studio
owner-on-payment wiring; and a reviewed mapping import for real users. The
approved owner flow itself resolves only stored mappings. The original identity
contract contains historical descriptions of the old Maxnovate Clerk proxy;
the owner-based product flow in this handoff supersedes those details.

## TypeScript baseline

Clean as of HEAD `b995642`: `tsc --noEmit --incremental false --pretty false`
completed without diagnostics. Earlier diagnostics are under Recovery history.

## Markdown dependencies

`react-markdown` `^10.1.0` and `remark-gfm` `^4.0.1` are present in both
`package.json` and `package-lock.json`, with locked versions `10.1.0` and
`4.0.1` respectively. Commit `0ce0ebb` added them.

## Before enabling CHAT_ENABLED

- [ ] Verify Maxintel commit 6e994df is deployed to the target environment and
      validate the product-only owner trust boundary and billing signals.
- [ ] Provision the dedicated product chat secret through the approved secret
      manager, configure both services, and verify isolation from other products;
      never put its value in source control, logs, or this handoff.
- [ ] Review and approve the rollback scripts, backups, and deployment plan
      before deploying the migrations.
- [ ] Import real-user mappings from a person-reviewed file after dry-run review.
- [ ] Complete the staging checks below and the excluded integration test.
- [ ] Triage the npm audit findings, confirm deployment and rollback plans,
      and obtain explicit approval before enabling chat.

## Staging checks still needed

- [ ] With chat disabled, confirm both chat endpoints fail closed without an
      upstream call. In an isolated test configuration, verify missing-secret
      behavior and restore the disabled setting afterward.
- [ ] With test accounts, verify signed-out and organization membership checks,
      billing-owner assignment, reviewed mappings, and owner membership changes.
- [ ] Verify the owner identity is used for product billing and cannot be
      supplied by the browser or a Clerk-session call; test product isolation.
- [ ] Exercise a successful streamed response, no subscription, insufficient
      credit, rate limiting, and upstream unavailability; check the UI prompts
      and retry behavior. Verify billing and payment behavior end to end.

## Configuration and line endings

Chat configuration names and secret-handling rules are in
[README.md, Chat configuration](README.md#chat-configuration).

`.gitattributes` sets `* text=auto eol=lf`, and this clone has
`core.autocrlf=input`. The index has no `i/crlf` or `i/mixed` files; the
CR test enforces LF index content. Some working files remain CRLF in the
tree only. Do not bulk-convert working files.

The staged checker is outside the repository at
`C:\Users\Maurice Consultant\.copilot\session-state\dd1fadca-3434-4b35-9883-fc999a495895\files\check-staged.mjs`.

## Interim chat guard and owner trust boundary

Both chat handlers return 503 with code chat_disabled when CHAT_ENABLED
is not enabled, without calling Maxintel or obtaining a Clerk token. The
handlers and proxy return 401 for signed-out chat API requests, and only the
chat page was added to the public-route matcher. The chat UI sends only the
validated messages array, capped to 20 messages and 4,000 characters.
Keep CHAT_ENABLED off until the complete flow is ready and the user approves
enabling it.

The documented Maxintel `POST /platform/chat` product contract uses a
server-only product secret and an `x-manager-user-id` for the billing owner.
The UUID must come only from the stored owner and mapping tables, never from
the request body, headers, query, or Clerk token. The caller is not the
billing identity, and the secret must never be logged. A Maxnovate
secret-authenticated route requiring a user identity remains a stop condition.

## Approved recovery decisions

- Each Clerk organization has its own billing owner. Resolve Manager users
  only from stored mappings; do not query or upsert users.
- Make only the `/chat` page public in the routes/proxy step; signed-out
  chat API requests must return 401 with a test for each route.
- Validate chat requests with caps of 20 messages and 4,000 characters.
- Platform authentication is per-route; leave Clerk OAuth routes unchanged.
- Write files with LF line endings and check CR and NUL after each write.

## Access layer status

The access layer checks current caller and owner organization membership,
the stored owner, and its matching active Clerk-to-Manager mapping. There is
no owner billing preflight: the product chat call is the billing check.
The access endpoint checks local eligibility only and reports that billing
has not been checked.
Manager data is user-scoped; a positive balance alone does not establish the
cost of a chat. Keep production chat guarded by default with CHAT_ENABLED off
until the Maxintel dependency is deployed and verified, the pre-enable
checklist is complete, and the user approves enabling it.

## Owner assignment

An organization admin may assign or transfer billing ownership only to
themselves; separate consent is not required. The API requires a reviewed
Clerk-to-Manager mapping and writes owner and audit changes in one
serializable transaction. Verified current members can read a display-safe
owner summary; assignment remains admin-only and self-only.

## Owner transfer follow-up

If the business needs admins to move billing ownership to another member,
add a consent-based transfer flow: a proposal record, acceptance in the
proposed owner's own session, expiry, cancellation, audit, and notification.
Until then, an admin can assign only themselves.

## Maxintel dependency

Commit 6e994df is the required Maxintel product-chat dependency. Confirm it
is deployed and verify the following contract in staging before enabling chat:

- Maxnovate has its own server-only product secret, isolated from other products.
- The billing-owner x-manager-user-id is trusted only on secret-authenticated
  product calls, never on Clerk-session calls.
- Product chat returns HTTP 402 with code and reason billing_required for no
  subscription, or insufficient_credit for insufficient credit. The former
  maps to Maxnovate's no_subscription state.
- A secret-only billing-state route is optional; the approved chat flow does
  not depend on it.

## Environment example follow-up

Decide separately whether to add !.env.example to .gitignore so a chat
configuration example can be tracked. No ignore rule was changed here.

## Migration verification and recovery

Commit `5a6ec67` added explicit transactions to the owner and mapping audit
migrations, changing both migration checksums. On disposable PostgreSQL
17.12, normal deployment passed; forced mid-migration failures left no new
tables, and `migrate resolve --rolled-back` followed by re-deployment passed
for each migration. Prisma reported an aborted transaction during the forced
failures, and the unfinished history record could lack the original error log.
Neither migration contains `CREATE INDEX CONCURRENTLY`.

The migration-to-schema diff still shows Writer, Category, Article,
ArticleView and Bookmark plus their indexes and foreign keys; the same diff
was observed on origin/master at `7f5eb2b`, so this drift predates the branch.

A read-only check of Neon `media_blog/main/neondb` found zero history records
for either migration. The user confirmed that all Vercel environments,
including overrides and custom environments, resolve to that database; this
Vercel statement was not independently verified because its console returned
HTTP 429. Active `maxintel-dev`, `instabiz`, and `lms` Neon databases also
had zero matching records; the checked `lms` shadow database had no migration
history table. Four archived branches were not checked and not unarchived:
`dawn-king/maxhouse`, `botkit-mcp/production`, `platformer/production`, and
`lms-branch/main`. Their migration status remains unknown. The user waived
checking those archived branches for this change.

For any affected database, stop deployment, verify the target and inspect its
schema and migration history. Back up first and obtain explicit approval before
any change to `_prisma_migrations`, including use of `migrate resolve`.

- Failed migration: after backup and review, remove only confirmed leftovers
  from that failed migration, then use `prisma migrate resolve --rolled-back`
  for that migration and database before retrying deployment. Dropping objects
  deletes data; never drop unrelated or pre-existing objects.
- Manually applied migration: after confirming the schema matches, use
  `prisma migrate resolve --applied` for that migration and database.
- Checksum mismatch on an already-applied migration: investigate per database.
  Never reset, and do not edit migration history without a backup and explicit
  approval. `migrate resolve` is not a generic checksum-repair command.

## Organization billing migration

The hand-written owner migration was applied and failure-tested only on a
disposable database. The manual-only `prisma/manual/20261219120000_org_billing_owner_down.sql`
was tested in scratch; it drops four tables and deletes their data. It requires
a verified backup and does not update Prisma migration history. Review the
backup and rollback plan before deployment.

## Mapping audit migration

The hand-written audit migration was applied and failure-tested only on a
disposable database. Its original SQL comment predates those tests. The
manual-only `prisma/manual/20261219144000_maxintel_mapping_audit_down.sql`
was tested in scratch and deletes audit history. It requires a verified
backup and does not update Prisma migration history. An older down script
remains in `prisma/rollbacks`; do not run both. Decide whether Clerk webhook
mapping changes should also write MaxintelMappingAudit records.

## Mapping import

The standalone `scripts/import-maxintel-mappings.mjs` script accepts a
person-reviewed JSON array or CSV containing only `clerkUserId`,
`managerUserId` and `email`. A database connection is required even for
dry-run conflict checks. Apply the required migrations through the approved
deployment process before use; disposable tests do not apply them to the
target database.

Run `node scripts/import-maxintel-mappings.mjs <reviewed-file> --report <new-report-outside-repo>`
for a dry run. Add `--apply --actor <operator-label>` only after reviewing
the input and dry-run report. The output path must not already exist. Any
invalid, duplicate or database-conflicting row rejects the entire apply;
mappings and audit records are created together in one serializable
transaction. Investigate database audit records before retrying if a report
write fails after the database transaction has committed. No Manager calls
are made by the importer.

## Dependency vulnerability follow-up

On December 19, `npm audit` reported 51 vulnerabilities: 3 low,
16 moderate, 26 high, and 6 critical. The critical packages were:

| Package | Production dependency graph | Direct dependency |
| --- | --- | --- |
| `cross-spawn` | Yes | No |
| `lodash` | Yes | No |
| `next` | Yes | Yes |
| `proxy-addr` | Yes | No |
| `tinypool` | No | No |
| `vitest` | No | Yes |

Production status is based on `npm audit --omit=dev`, not proof that a
particular vulnerability is exploitable at runtime. Review and remediate
these separately; no `npm audit fix` was run.

## Recovery history

### Surviving untracked files

All nine files below contained no NUL bytes and were copied with their paths.
Each copy was verified for absence of NUL bytes, identical size and SHA-256:

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `app/api/maxintel/chat/access/route.ts` | 2936 | `8ff5f16de88828e2b0e823e4bb588e55f23f403137b26686231c5d4fc2d0dd24` |
| `app/api/maxintel/chat/route.ts` | 1649 | `bb052940af87463e1cf2e38c98e8c3e71f5901b8e6e17e63c5bce8bc7b16578a` |
| `app/chat/page.tsx` | 149 | `0b417848f5b238c56f7f04b784d8b2b0abdc21af8eeb0b3a916636630051b8d5` |
| `components/maxintel-chat/chat-input.tsx` | 2425 | `a5841222d02ea82214ecb93910e2f4fed186a7a126bc0d8f3f3740919abd91cf` |
| `components/maxintel-chat/chat.tsx` | 21201 | `2a0b30a0a75b8ebe40788775fb7dc1e21fe36df5aa35a3884b96c6ae668415fc` |
| `components/maxintel-chat/index.ts` | 161 | `7d8b5159a943d20aeb175119ca4239e029ff6a593154b3f40a34e2126505049d` |
| `components/maxintel-chat/message-list.tsx` | 3770 | `32fb74d7b4419a72fac03a303e4d6a4084378230fc4664553ac44a8611ba7d79` |
| `docs/manager-identity-contract.md` | 9324 | `a3cbbef93aca2f7e404b1834fdcef90f140dddc187376316528a573b33f369bb` |
| `lib/maxintel-return-path.ts` | 631 | `67a05ff6128f5d93fdafffbc23adde037f39effdf387324bbff3efc1c5c5a3f0` |

### All-NUL untracked files not copied

Each file below consisted entirely of NUL bytes:

| File | Bytes |
| --- | ---: |
| `app/(dashboard)/(routes)/org/billing/page.tsx` | 4134 |
| `app/api/org-billing/owner/route.ts` | 4107 |
| `app/api/webhooks/clerk/route.ts` | 1456 |
| `components/maxintel-chat/access-prompt.tsx` | 5767 |
| `components/maxintel-chat/types.ts` | 822 |
| `components/org-billing/owner-transfer-form.tsx` | 2773 |
| `lib/maxintel-chat-request.ts` | 2124 |
| `lib/maxintel-server.ts` | 1052 |
| `lib/org-billing/access.ts` | 1519 |
| `lib/org-billing/clerk.ts` | 1300 |
| `lib/org-billing/manager-user-resolver.ts` | 755 |
| `lib/org-billing/owners.ts` | 4529 |

### Dependencies missing at recovery

- Both copied `app/api/maxintel/chat` routes import the lost
  `lib/maxintel-server.ts`.
- `components/maxintel-chat/chat-input.tsx` and `message-list.tsx` import types
  from the lost `components/maxintel-chat/types.ts`.
- `components/maxintel-chat/chat.tsx` imports both lost
  `components/maxintel-chat/access-prompt.tsx` and `types.ts`; its calls to
  the two chat routes also depend on the missing server helper.
- `components/maxintel-chat/index.ts` directly exports the missing types and
  re-exports `chat.tsx`; `app/chat/page.tsx` depends on `chat.tsx` and
  therefore inherits its missing dependencies.
- No direct dependency on an all-NUL file was identified in the copied
  `docs/manager-identity-contract.md` or `lib/maxintel-return-path.ts`.

The original checkout also had tracked modifications that were not copied:

```text
 README.md         |   16 +
 package-lock.json | 1597 +++++++++++++++++++++++++++++++++++++++++++++++++++--
 package.json      |    2 +
 3 files changed, 1554 insertions(+), 61 deletions(-)
```

The original manifest and lockfile were not copied. The required Markdown
dependencies were installed separately in commit `0ce0ebb`.

### Reconstruction of lost files

The following commits first reconstructed each lost path; later commits may
have revised it. The original all-NUL files were not copied.

| Lost path | Reconstruction commit |
| --- | --- |
| `app/(dashboard)/(routes)/org/billing/page.tsx` | `c3eb27f`; form integrated in `b995642` |
| `app/api/org-billing/owner/route.ts` | `dbff09a`; member reads in `c3eb27f` |
| `app/api/webhooks/clerk/route.ts` | `daa4407` |
| `components/maxintel-chat/access-prompt.tsx` | `9ac35d5` |
| `components/maxintel-chat/types.ts` | `2fa114b` |
| `components/org-billing/owner-transfer-form.tsx` | `b995642` |
| `lib/maxintel-chat-request.ts` | `55b5ed8` |
| `lib/maxintel-server.ts` | `2fa114b`; rewritten for owner-based chat in `55b5ed8` |
| `lib/org-billing/access.ts` | `6fb8051` |
| `lib/org-billing/clerk.ts` | `96c3087` |
| `lib/org-billing/manager-user-resolver.ts` | `923be68` |
| `lib/org-billing/owners.ts` | Not recreated; self-assignment is implemented in the owner route from `dbff09a`. |

### TypeScript diagnostics at recovery

On the recovery branch, `tsc --noEmit --incremental false --pretty false`
exited with code 2 and reported the following 14 diagnostics. The missing
Markdown packages were pending at that time; they have since been installed.

```text
app/api/maxintel/chat/access/route.ts(5,8): error TS2307: Cannot find module '@/lib/maxintel-server' or its corresponding type declarations.
app/api/maxintel/chat/route.ts(5,8): error TS2307: Cannot find module '@/lib/maxintel-server' or its corresponding type declarations.
components/maxintel-chat/chat-input.tsx(4,32): error TS2307: Cannot find module './types' or its corresponding type declarations.
components/maxintel-chat/chat.tsx(6,30): error TS2307: Cannot find module './access-prompt' or its corresponding type declarations.
components/maxintel-chat/chat.tsx(15,8): error TS2307: Cannot find module './types' or its corresponding type declarations.
components/maxintel-chat/chat.tsx(338,50): error TS7006: Parameter 'message' implicitly has an 'any' type.
components/maxintel-chat/chat.tsx(347,48): error TS7006: Parameter 'message' implicitly has an 'any' type.
components/maxintel-chat/chat.tsx(357,50): error TS7006: Parameter 'message' implicitly has an 'any' type.
components/maxintel-chat/chat.tsx(369,50): error TS7006: Parameter 'message' implicitly has an 'any' type.
components/maxintel-chat/chat.tsx(402,44): error TS7006: Parameter 'message' implicitly has an 'any' type.
components/maxintel-chat/index.ts(8,8): error TS2307: Cannot find module './types' or its corresponding type declarations.
components/maxintel-chat/message-list.tsx(3,27): error TS2307: Cannot find module 'react-markdown' or its corresponding type declarations.
components/maxintel-chat/message-list.tsx(4,23): error TS2307: Cannot find module 'remark-gfm' or its corresponding type declarations.
components/maxintel-chat/message-list.tsx(6,45): error TS2307: Cannot find module './types' or its corresponding type declarations.
```
