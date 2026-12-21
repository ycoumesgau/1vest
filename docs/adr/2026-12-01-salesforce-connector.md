# The Salesforce connector: lives in Salesforce, calls core, polls every two minutes

Status: accepted (2026-12-01), by the Salesforce workstream (#376, lot 6 #146). The contract it
asked of `core` (#390) is built by #451, whose comment on #390 is the contract as built.

## Context

Scenario S-C (foundations, section 4): sales start an institutional subscription from an
opportunity in Salesforce; the platform invites the LP; Salesforce receives the stage, the
vehicle, the signatories and the beneficial owners (foundations 7.2, 13). The org is a real
Developer Edition (about 15,000 API calls a day). New apps are External Client Apps; Connected
Apps can no longer be created. The platform must not hold a Salesforce credential, and the
connector uses only `core`'s API, never its database.

## Decision

- **Where it lives.** An `sf` project in `integrations/salesforce/`, deployed with
  `sf project deploy start`; all configuration is metadata in the repository. No External Client
  App is needed: Salesforce is the only caller, and `core` never signs in to Salesforce.
- **Direction of each call: Salesforce → core, always.** Named Credential `Onevest_Core`
  (`https://api.1vest.app`) over External Credential `Onevest_Core` (custom
  protocol, named principal `Service`, parameter `Key`), which adds `Authorization: Bearer <key>`
  (the service account's key, 43 characters, kept by `core` as a digest, #451).
  The key's value is entered on the principal by `scripts/set-key.mjs` (from
  `SALESFORCE_SERVICE_KEY`) or the setup page, never in metadata. Routes: `/v1/machine/salesforce/…`
  (#451).
- **Starting.** Record type « Souscription institutionnelle » (`Institutional_Subscription`) with
  its business process. Quick action « Lancer la souscription » (headless LWC → Apex) sends the
  group (with its `Core_Id__c` when known), its account owner, `Share_Class__c`, the commitment
  (`Amount`, in minor units, in euros: every share class offered is in euros, and a Developer
  Edition starts in US dollars), the contact to invite (`Invitee__c`, with its function, `Title`, which `core` requires, at
  most 120 characters) and the name to pre-fill (`Invite_Name__c`, else the contact's name). The
  user must be able to edit the opportunity; its account must be tagged a client group, and the
  contact to invite must belong to it and have a function: the action says what is missing
  before any call. A refusal of `core` (400, 404, 409 `taken`, 422) shows « refused »; 401 and
  403 « not allowed »; 429 the day's cap; anything else « unreachable ». Once
  the platform holds the subscription, a validation rule locks the opportunity's client group,
  under which the vehicle and the people come back.
- **Share class.** `Share_Class__c` is a picklist whose API values are `core`'s share class ids
  and whose labels are the funds' published names, generated from the seed's `funds.json` by
  `scripts/generate.mjs` (the institutional classes have no published ISIN to match on).
  `scripts/check.mjs` fails when the picklist drifts from the seed.
- **Idempotency.** `core` is idempotent on the opportunity id (#390): a second click answers the
  subscription already made (200, label « déjà sa souscription »). Records coming back are
  upserted on `Core_Id__c` (external id, unique) on Account and Contact, and opportunities are
  found by `Core_Subscription_Id__c` or by their own id; replaying a page changes nothing.
- **The pull and its cursor.** `CoreSyncScheduler` runs every 2 minutes (each run schedules the
  next and removes itself; Scheduled Apex cannot fire more often than hourly per cron entry) and
  queues `CoreSyncJob`: up to 5 pages of 50 changes from the cursor stored in the protected
  custom setting `Core_Sync_State__c`. Each change is a subscription's whole state. Apex refuses
  a callout after a write, so pages are read first, written next, and the ids made are written
  back to `core` by `CoreLinksJob` (`PUT /links`, at most 100 a call, each call all or none;
  a refused call does not stop the next, and the first refusal is said in `Last_Error__c`). « Synchroniser » on an opportunity queues the
  pull now. About 720 calls a day. The pull's classes run **without sharing**: the cursor is
  org-wide, and a pull queued by a sales user who cannot see every opportunity would otherwise
  skip changes and still move it. Who may queue it is held by the permission set.
- **What is written.** Stage per foundations 7.2 (`StageMap`); `rejected` and `cancelled` close
  lost (table 7.2 has no row for them [P]) with the shareable reason only, never the internal
  one. The vehicle becomes a child account (`ParentId` = the group, `Organisation_Kind__c` =
  `legal_entity`, `Entity_Kind__c` = the kind the LP chose, owned by the group's owner).
  Signatories and beneficial owners become contacts of the vehicle (of the group before it),
  with `Subscription_Roles__c`, `Ownership_Pct__c`, `Signed_At__c`. The platform's fields are
  read only for users (permission set `Onevest_Core_Connector`) and written by the connector,
  but `Organisation_Kind__c`, which sales set on the accounts they create (the start needs
  `client_group`); the connector writes `legal_entity` on the vehicles it makes.
- **Addresses.** The connector writes the e-mail `core` sends for a signatory or a beneficial
  owner as it comes. `core` sends no outside address (a created account's own), only the demo
  mailbox's aliases, as the back office masks them (`2026-11-29-demo-guards.md`); asked on #390.
  The Developer Edition is hosted on instance CAN98, outside the EU: it holds only invented
  people and the demo mailbox's aliases, and the message of an invented person's
  contact request, never a file's name.
- **Account owner.** The group's `OwnerId` is the card « Votre contact 1vest » (INV-70,
  BO-32): sent with the start, and on every change by `AccountOwnerTrigger` →
  `AccountOwnerJob` (`PUT /client-groups/{id}/account-owner`). In the demo it is the invented
  sales user of the seed (Grégoire Aubertin-Lesueur, `+bo-sales` alias), created by
  `scripts/create-sales-user.mjs`; never the org's administrator (rule 9). The connector sends
  an owner only when it is an invented user (username at `@1vest.invalid`): another
  owner stops the start before any call, and the trigger sends nothing for it and says so in
  `Last_Error__c`. `core` matches the owner by e-mail to a sales user and refuses an unknown one
  (400 `accountOwner`), which the action says.
- **« Resynchroniser » (BO-93).** `core` cannot call Salesforce, so the button only marks a
  request (a `CAPS` entry, #390); the next pull sees `resyncRequested` and reads from the start.
  Served by the next scheduled run, about 2 minutes later: enough for a demonstration where the
  presenter clicks and then opens Salesforce; « Synchroniser » in Salesforce queues a run at
  once. The flag's life (#451): `core` serves `resyncRequested` once, on the first page that reads it.
  The connector then reads from the start in the same run; if that read fails, the run stores
  an empty cursor, so the next run reads from the start and the request is not lost.
- **Contact requests (INV-105).** `core` keeps the request and its reference (D1 v239); the
  pull makes the case later, so a Salesforce outage never shows the investor an error. Built
  on the shape asked on #721 (point 11), not yet answered. Once on
  (`Core_Sync_State__c.Read_Contact_Requests__c`, `scripts/set-contact-requests.mjs`, read back), each run
  reads `GET /contact-requests` (no case yet, oldest first) before any write and makes a `Case`
  (`Origin = 'Web'`, « reference · subject », the message, a line for an attachment; its file
  and name stay in `core`), made once and found by `Case.Core_Id__c`. Contact and account by
  `Core_Id__c` (the group, else the entity it was sent for; a retail investor has none,
  foundations 13); the account's owner owns it. Each case is saved alone, and case links go
  in `PUT /links` calls of their own, so a refusal holds back nothing else. No cursor: a
  failure is said in `Last_Error__c` and the next run reads them again. Turned on only once
  `core` lists only invented people's requests (rule 9).
- **When either side is down.** A failed pull keeps its cursor and stores the error in
  `Core_Sync_State__c.Last_Error__c`; the next run reads the same changes again. A write the
  org refuses (a validation rule, a required field left empty) undoes the whole batch to a
  savepoint and is stored the same way, the cursor kept: a run that keeps failing says why. A failed start
  says so on the action and keeps `core`'s answer in `Core_Error__c`; nothing is half made,
  since `core` is idempotent. A failed write-back is retried by the next pull, which sees the
  id still missing. Salesforce down: `core` loses nothing; the pull catches up from its cursor.
- **Default record type.** The Admin and Standard profiles make « Souscription
  institutionnelle » their default opportunity record type: Salesforce refuses a profile that
  names a visible record type without a default, and the demo org holds only these
  opportunities. Another org keeps its own default by editing the two profiles before deploying.
- **Duplicate rules.** The platform is the source of the vehicles and contacts it sends: the
  connector writes them past the org's duplicate rules (`allowSave`), as an insert and an update
  on `Core_Id__c`, since an upsert statement takes no such option.
- **Texts.** Every message the connector shows is a custom label, French by default with an
  English translation (rule 1, in Salesforce's own mechanism). Field, picklist, record type,
  layout section, quick action and validation labels are French with an English translation;
  the stages' values keep the English names of foundations 7.2 with a French translation, as
  do the admin-only labels of `Core_Sync_State__c`. The fund names in `Share_Class__c` are the
  same in both. The texts are Salesforce metadata, not keys of `packages/i18n`: the connector
  shows them through Salesforce's translation, and `packages/**` is outside this workstream.
  The org needs French and English active in the Translation Workbench for them to deploy.
- **Data.** Rule 9 holds in Salesforce: `scripts/seed.mjs` puts only the seed's invented
  client groups and LP contacts there (at the demo mailbox's aliases), upserted on
  `Core_Id__c` with `core`'s seeded ids, each group owned by the invented sales user.
- **Checks.** `node scripts/check.mjs` in `integrations/salesforce/`: the scripts' tests, the
  generated picklist, then a validation deploy running every local Apex test, which enforces
  Salesforce's 75 % coverage. Without an org it says « NOT RUN ». It is not in `verify.mjs` or
  CI (a tier-2 change, to ask by an `ext-request` if wanted).

## Reasons

- Keeping the connector in Salesforce leaves `core` with no Salesforce credential, token
  refresh or Salesforce outage to handle; its only new surface is the machine routes of #390.
- Polling over an inbound webhook: a public Salesforce endpoint (a Site guest user calling
  Apex) would open the org to the internet for a two-minute gain.
- Two minutes rather than fifteen: a demo shows the stage moving; 720 calls a day is under 5 %
  of the edition's limit.

## How it is held

The Apex tests (callouts mocked by `CoreApiMock`): stage mapping and its presence in the
business process (`StageMapTest`), the start, its refusals and the second click
(`StartSubscriptionServiceTest`), the pull, the upserts, a replayed change, a resync, a failure
keeping the cursor (`CoreSyncJobTest`), the schedule (`CoreSyncSchedulerTest`), the account owner
(`AccountOwnerJobTest`), the contact requests' cases and their links (`CoreCaseApplierTest`).
`scripts/lib.test.mjs` for what the scripts derive from the seed. The
start and the pull ran on production on 2026-12-01 (#376).
