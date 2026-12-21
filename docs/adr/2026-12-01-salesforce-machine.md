# The Salesforce connector's way into core

Status: **accepted** (1 December 2026). On the Salesforce track's request #390 (lot 6, #146).
The key is the auth ADR's rule for machines (one service account per kind, its own key, a table
in code), applied by the core track; the routes, fields and names are a technical contract,
decided by the core session under the owner's standing rule of 30 November. This decision adds
`/v1/machine/salesforce/…` to the domain API ADR.

## Context

Salesforce is the source of commercial accounts (foundations 13). Its connector lives in
Salesforce and calls `core` only: `core` never calls Salesforce and keeps no Salesforce
credential, only its ids. The connector starts an institutional subscription from an
opportunity, keeps the group's account owner, reads what changed on its subscriptions every
two minutes, and writes back the ids of the records it made. BO-93 shows the exchanges and
offers « Resynchroniser ».

## Decision

- **The key.** 32 random bytes in base64url (43 characters), sent as `Authorization: Bearer`.
  `core` keeps its keyed digest only (`AUTH_SECRET`, purpose `service`, as every derived key of
  the auth ADR) in `app.service_account.key_hash`, one row per kind. A bearer not of that form
  is refused before the database is reached; an unknown, revoked or other kind's key: 401.
- **Provisioned from the environment.** The seed, at each production build, reads each kind
  the auth ADR names (`SALESFORCE_SERVICE_KEY`, `CRON_SECRET` for the scheduler,
  `PAYMENT_BANK_SERVICE_KEY`) on Vercel `core`: creates the account, replaces its digest when
  the key changed (a rotation), leaves it as it is otherwise. It prints what it did, never the
  key. The reset keeps the accounts.
- **Revocation.** `revoked_at` ends a key without a deploy, and no build lifts it: a new
  `AUTH_SECRET` changes every digest, so a build cannot tell a new key from a new secret. The
  owner clears `revoked_at` by hand once a new key is set and a build has run with it (the
  seed prints `revoked` for that account). Removing the variable revokes nothing.
- **What a kind reaches** is `MACHINE_ROUTES` in `domain/machine/accounts.ts`, by route name;
  for `salesforce`: `subscriptions.start`, `client_groups.account_owner`, `changes.read`,
  `links.write`; the scheduler's, `2026-12-06-scheduler.md`. The payment bank reaches nothing yet.
- **The machine's authority is its key and its kind's table**, as the auth ADR rules: within
  its routes it creates a client group, sets a group's account owner, opens an institutional
  subscription and sends its invitation, reads the projection below and writes ids. It has no
  session and no user: the subscription and its invitation are written in the name of the
  account owner Salesforce names, so that BO-23's checks (`subscription.create`, the class,
  the fund, the status) apply as for that user, with the machine named on every row
  (`actor_service_kind`, source `system`). Every answered call writes a staff-only timeline
  row, which BO-93 reads as the last exchange; a refusal writes none, as on every route.
- **`POST /v1/machine/salesforce/subscriptions`**, idempotent on `opportunityId`: 201 the
  first time, 200 after (checked again under the chain's lock, so two calls at once open one).
  - The group is found by `core`'s id, else by the account's Salesforce id, else created as a
    `client_group`; its Salesforce id is set. A group holding another account, or an account
    another organisation holds: 409 `taken`.
  - The owner is matched by e-mail to an active back-office user of role `sales`, never another
    role, so never the administrator: otherwise 400 `accountOwner: unknown` (the contract's
    400 for every invalid field, not the request's 422).
  - The subscription opens as BO-23's (`openInstitutional`): the class's checks, the fund,
    the currency (another: 400 `not_the_class`), `salesforce_id`. Then BO-23's invitation goes
    to the contact, with `contact.title` as its position; a call that finds the subscription
    still `initiated` sends it, so a failed first call is repaired by the next.
- **`PUT …/client-groups/{id}/account-owner`**: the same matching; 404 for anything but a
  client group.
- **`GET …/changes?cursor=&limit=`** (50 at most): the institutional subscriptions carrying an
  opportunity, and those an LP started from the investor portal (initiator of audience
  `investor`, `2026-12-07-salesforce-lp-subscriptions.md`; BO-23's stay out), whose subscription, vehicle (holder or organisation) or rows on behalf of it
  changed after the cursor, each as its whole current state: status, the reason shared with
  the client once refused or cancelled, the vehicle (its kind as INV-60's `vehicle.kind`), its
  signatories (live `signatory` grants, in their window, their signature) and beneficial owners
  (validated, INV-63), `startedBy` (`salesforce` or `lp`), the client group (core and Salesforce
  ids, name) and the class. No amount, internal reason, file or document, but an LP's
  subscription's amount and the LP who started it (Salesforce holds neither: the connector makes
  that opportunity); `opportunityId` is null until written back. An address outside the
  demo mailbox leaves masked, as the back office shows it (guards ADR). A row changing the
  subscription, the vehicle (holder, organisation, a row on its behalf) or an invitation on
  them moves the cursor. A row is taken whole, so a page can pass the limit by the
  subscriptions of its first row; the cursor always moves. The cursor is opaque: the chain's
  first row and the last `seq` read. BO-94's reset opens a new chain: a former chain's cursor
  reads from the start with `resyncRequested`.
- **`PUT …/links`**: up to 100 links of an organisation, person or subscription, each a row
  Salesforce reads (a vehicle, signatory or beneficial owner of a tracked subscription, a
  subscription it tracks, and for an LP's subscription its client group and the LP): a link never adds a row to what it reads. All or none;
  idempotent; a row holding another id or an id another row holds: 409 `taken`.
- **`POST /v1/backoffice/integrations/salesforce/resync`**, BO-93's « Resynchroniser »: an
  administrator only (403 otherwise), 202. The next `changes` answers `resyncRequested: true`
  once. Capped per account and day (`CAPS.salesforce_resync`, 20 by default, the request's
  proposal), counted on its row `salesforce.resync_requested`.
- **Refusal shape.** The domain API's, with one new status: 409 `{ error: 'taken', fields }`.

## Consequences

- The owner sets `SALESFORCE_SERVICE_KEY` on Vercel `core` (production) and the same value as
  the principal of Salesforce's External Credential; a new build provisions it.
- Whoever holds the key has BO-23's power of a sales user: it can take a client group with no
  Salesforce id, set its owner, and send its start link (preparer, and team administrator when the group has none, D1 v252, #598)
  to an address of the demo mailbox; it reads the tracked subscriptions' projection. Revoking
  the row ends it at once.
- A grant reaching its end, or its start, writes no row: the signatories it changes reach
  Salesforce with the next change of that subscription, or a « Resynchroniser ».
- Polling every two minutes answers « Resynchroniser » within two minutes, and writes about
  720 rows a day into the chain, each under the register's lock.
- A change found past the 1,000 rows read per call is served at the next call.

## How it is held

- `apps/core/src/api/salesforce-routes.db.test.ts`: the key (none, malformed, unknown,
  another kind's, revoked through a new key or secret, rotated, provisioning's answers, the
  digest only, a route outside the table, kept by the reset), the start (fields, owner, a
  disabled or former sales user, currency, the group by each id, `taken`, idempotency, two
  calls at once, one link sent, the rows), the owner, the changes (projection, the kind, the
  grants' window, masking, the shared reason only, cursor, limit, a shared vehicle, an
  invitation, a former chain, an LP's subscription and BO-23's left out), « Resynchroniser »
  (rights, once, cap), the links (reachable, an LP's opportunity, group and contact, all or none,
  `taken`).
- `apps/core/src/api/routes.test.ts`: the machine routes refuse an anonymous call.
