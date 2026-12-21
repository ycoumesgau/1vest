# What a demo session may reach outside the screens

Status: accepted (2026-11-29, issue #160: the owner's cards « Oui, comme proposé » on the
guards, « Oui, une fois les plafonds en place » on a created account's other e-mails, « Oui,
comme proposé » on the three complements, and « Oui, une colonne chiffrée » on the pending
sign-up, and « Oui, les deux » on the column `sign_in_code.inbox_hash` and the 429 answer).
Foundations 1.29, section 12. Amended by `2026-12-07-guided-journeys.md` (owner's answer 2):
with a visitor mark on a shared profile, a cap with a ceiling counts per visitor under the day's
ceiling over all visitors. Amended 2026-12-08: caps in the CMS.

## Context

A demo persona opens in one click from the picker (`2026-11-29-portal-sign-in.md`), so anyone
who reaches a portal acts as any persona, staff included. An account created from scratch
receives its code at the address typed, which is a real person's. Until now every e-mail had to
be the demo mailbox or one of its aliases (rule 9), and nothing capped what a session spends:
storage, inference, the CRM. Issue #160 lists the guards the owner accepted.

## Decision

- **Only a created account's own e-mails leave the demo mailbox** (`domain/outbox/outside.ts`,
  checked at delivery by `email/deliver.ts`). A row to an outside address leaves when it is the
  sign-up's own code (no account yet, template `sign-in.investor`, marked `origin: sign_up` by
  `requestCode` only) or when it goes to an account born of the direct sign-up, at the very
  address that account holds, or the code that confirms a new address such an account asked
  for, to that address (`2026-11-30-account-settings.md`). Never by a template's name alone; an invitation never leaves,
  even to a created account. Anything else fails for good as `outside_demo_mailbox`.
- **The address must be plain** (`plainAddress`), as the issue's reading gives it: a local part
  of ASCII letters, digits, `.`, `_`, `+` and `-`, one « @ », a domain of letters, digits, `.`
  and `-`, 254 characters at most. The transport gets that same string.
- **A day's cap on all e-mail outside the mailbox**, `demo.outside_emails_per_day` (40 by
  default), inside the cap on every e-mail below, so that outside e-mail alone does not stop
  the personas'. The
  day turns at midnight in Paris, the « demain » of the design system's DemoLimits states (D0
  v93 to v96, copied in the repository’s kit). Past it a row
  fails for good as `daily_cap`; two deliveries running at once can each pass the last batch, so
  the cap may be passed by one batch at most.
- **A day's cap on every e-mail**, `demo.emails_per_day` (80 by default; the owner's card of 2026-11-30, issue #234, then
  #378), the aliases of the mailbox included and the outside cap inside it, so that the service's quota
  is never the limit that is met. Resend's account is on the free plan (read on 2026-12-01):
  100 a day and 3,000 a month; 80 a day stays under both over 31 days, the one batch (20) two
  deliveries at once may pass it by included, and the outside cap (40) keeps half of it for
  the personas. A test holds the defaults under the plan
  (`outbox/outside.test.ts`). Its intent: codes asked in a loop at aliases still stop the day's later
  e-mails, as `daily_cap` in BO-92, but the service is never refused on the demo's behalf. Checked at delivery
  after the outside cap (`totalVerdict`, `email/deliver.ts`); past it a row fails for good as
  `daily_cap`, carried through a reset like the outside count (`emails` in
  `demo.carried_today`).
- **The sign-up is born at its code** (point 9). The form is sealed on the code
  (`sign_in_code.sign_up`, AES-256-GCM with the sign-in's key); the account, its person and the
  consent's row (`auth.account_created`, `by: sign_up`, its `consentAt` the request's) are
  written when the code or the link is used, and the sealed form is erased then; an expired one
  is erased at the next code request. A code never used leaves no account and no person.
  The sign-up opens to a plain outside address and to the demo mailbox; an address any investor
  account holds, even disabled, signs nothing up. A code asked again without the form carries
  that address's live sign-up forward. A sign-up to an outside address while the day's cap is
  reached is refused at once, 429 `{ error: 'daily_cap', feature: 'outside_emails' }`, whether
  the address has an account or not (`2026-11-30-file-confirmation.md`).
- **Codes are counted per inbox for outside addresses only.** The hour's count and the request's
  lock take `sign_in_code.inbox_hash`, a digest of its own: for a plain outside address, the
  address lowercased with its `+tag` dropped, and for gmail.com its dots too, googlemail.com
  folded into gmail.com; otherwise the address itself, so that each alias of the mailbox keeps
  its count. A code is still checked and consumed by the exact address (`email_hash`).
  `insideDemoMailbox` stays as it is: case and `+tag` ignored, dots and domain exact.
- **A daily cap per feature** (`domain/demo/caps.ts`), per account, from midnight in Paris. A created account at an outside address shares its count with every
  created account of its inbox; one at an alias of the mailbox counts alone, as a persona does.
  Uploads are capped now (`demo.uploads_per_day`, 20 by default): each signed URL
  `prepareUpload` issues spends the share, registered or not, since the URL alone lets bytes
  into storage; counted and written (`document.upload_prepared`, staff-only) under the chain's
  lock, so a burst cannot pass the cap. Statements the platform generates are not uploads and
  are not counted. The automatic readings of documents (`demo.readings_per_day`, 30): on
  an order (#243, #239), and a piece on an item of a file or an order (piece-refusal ADR), the
  same way: each reading request spends one share before the
  engine is called (a form and its mandate in one, each call retried once at most), counted
  and written (`subscription.document_read`, staff-only) under the same lock. The assistant's
  turns (`demo.assistant_turns_per_day`, 50, a proposal; #144) the same way:
  each turn spends one share before the model is called, counted and written
  (`assistant.turn`, staff-only, no words) under the same lock. The video sessions
  (`demo.video_sessions_per_day`, 2, `2026-12-01-video-session.md`) the same way.
  BO-93's « Resynchroniser » on its staff-only rows: Salesforce's (`demo.salesforce_resyncs_per_day`,
  20; #390), the other links' (`demo.integration_resyncs_per_day`, 10). The dictation
  takes an entry of `CAPS` when built; no check makes it, review holds it. A
  refusal answers 429 `{ error: 'daily_cap', feature }` (domain API ADR).
- **Every cap is set in the CMS only** (the owner, 2026-12-08): the back office is public. The
  collection `demo-caps` holds one entry per cap of `domain/demo/limits.ts` (e-mails, pushes,
  `CAPS`, `CEILINGS`, journey starts, live screening), written at each build with the code's
  value (`ensureDemoCaps`), never a builder's. A builder writes 0 to 1,000,000 (admin or connector); empty, the code's value. The
  domain reads it per request (`limitOf`). BO-94 refuses every such key; a reset touches `app`
  only. A text stating a cap's number is a CMS text too.
- **A reset or a checkpoint keeps the day's use** (`carriedCaps`): the outside e-mails sent
  today and each account's use of every entry of `CAPS` are read before the tables are emptied and written back
  as `demo.carried_today`, so « Réinitialiser » gives no cap back, however many times it runs in
  a day. The row is a JSON value in the existing `parameter` table, no new column or table;
  no check accepts it and the parameters' list leaves it out, so the administrator neither sees
  nor changes it. The hour's code limits restart with it; the day's cap still bounds what leaves.
  The guided journeys' ceilings and per-visitor counts are carried the same way.
- **Every outside address is masked in the back office** (`shownAddress`): no part before the
  « @ », the domain shown, in the e-mail log's lines, the preview's recipient and the file's
  contact block, an address whose code was never used included. The contact block of a holder
  an account born of the sign-up reaches (its person, or a live grant) is masked by that origin
  whatever address it holds, its phone showing its last two digits only. An outside address gets no persona tag. A delivery's reason or error is
  stored as a code, a snake_case word with at most a class name (`thrown:TypeError`), and
  `transport_error` for any other text, so no address or local part with a dot is quoted. The
  register's export and the timeline hold no address.
- **The two weaknesses the auth ADR accepted stay accepted**, under the caps: anyone who knows
  an address can use up its codes of the hour, and an answer's time tells a known address.

## Reasons

- Delivery decides by the account's origin, recorded when it is born, because a template name
  is written by many paths and the account is the one thing a visitor cannot forge.
- Born at use, so that typing a stranger's address creates nothing; a column on the code rather
  than a re-read outbox row, because it is erased at its use and tested on its own (the
  owner's card).
- The inbox for the count and not for the code, so that the variants of one inbox cannot
  multiply a limit, while a code typed for one variant opens nothing for another.
- Caps per account, because the picker opens any persona to anyone and a session method is not
  stored; the day in Paris, because the screens say « demain ».
- Caps read in the CMS: the reset cannot bring an old value back.

## How it is held

- `domain/outbox/outside.db.test.ts`: the cap on every e-mail, an alias's notice stopped at it,
  a reset's carried count counted; the own code and a created account's e-mails let out,
  every template refused otherwise (sign-in, invitation, notice), the cap from midnight in
  Paris, yesterday's and the personas' rows not counted.
- `domain/auth/signIn.db.test.ts`: the inbox counted together, each alias apart, a loose
  address not folded, a code tied to its exact address, no persona tag outside.
- `domain/invitations/invitations.db.test.ts`: nothing born before the code, the account, the
  person and the consent once the code or the link is used, a disabled address given nothing.
- `domain/demo/caps.db.test.ts`: the upload cap per account from midnight in Paris, the inbox's
  created accounts together, an alias alone, a persona never joined, the 429; every entry of
  `CAPS` carried through a reset. `subscriptions/paper-reading.db.test.ts`: the readings cap on
  each way in that reads, before the engine. `api/salesforce-routes.db.test.ts`: the
  « Resynchroniser » cap's 429; `integrations-resync.db.test.ts` the others'.
- `parameters/parameters.db.test.ts`, `demo/limits.test.ts`: no cap in BO-94, every cap listed;
  `mcp/connector.db.test.ts`: a cap set and emptied through the connector, read at once.
- `domain/account/account.db.test.ts`: a new address's code let out to the address asked only,
  for an account born of the sign-up; a demo profile's own session only.
- `domain/demo/caps.db.test.ts` again: a burst at the edge of the share, the day's use kept
  through three resets in a row, the carried row left out of the parameters; `outside.db.test.ts`: the day in Paris on the days the clocks change.
- `email/outbox.db.test.ts`, `domain/reads/sensitive.db.test.ts`, `domain/outbox/mailbox.test.ts`,
  `domain/outbox/delivery.test.ts`: the masking, by address and by origin, and a transport's
  text kept as a code.
- Not held yet: the caps of the features not built. The sending
  service's log (Resend's, and Brevo's before 2026-12-01) keeps each code e-mail's
  address, which neither the reset nor erasure reaches, for a time the service sets [V];
  point 8 accepted it of the mailbox's sent folder, which this replaces.
