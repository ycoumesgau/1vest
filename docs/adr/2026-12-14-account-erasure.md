# Erasing one's own account

Status: accepted (2026-12-14, issue #1105: the owner's cards « Effacement immédiat, journal
gardé » and « Oui, effacer dans tous les cas » for an account a firm follows since). The first
card is the product decision that the address and data are erased at confirmation; the closed
account, the outbox guard and the answers below are the session's, as its form. Foundations 8.5,
point 7 leaves erasure open for a real use [V]: this decision is for the demonstration only.

## Context

Google Play asks that an app which lets a person create an account lets them delete it, from
the app and from a web page, and that the data is erased, not frozen; what is kept must be said.
In the demonstration an account is created by the direct sign-up only (`auth/signIn.ts`,
`bornDirect`); every other account is a demo profile or an invited one. The timeline is an
append-only register chained by SHA-256 (`2026-11-29-register.md`). A sent outbox row was
append-only too (`2026-11-25-data-and-migrations.md`, `0001_guards.sql`).

## Decision

- **At once, the log kept.** `domain/account/erase.ts`, `eraseOwnAccount`, behind
  `POST /v1/investor/me/erase`, erases in one transaction. No timeline row is changed.
- **Only an account born of the sign-up**, as `accountBornOfSignUp` reads it. Otherwise 409
  `wrong_status`, status `not_own_account`.
- **Only an account of its own.** Its person stands in direct holders of its own, which a firm
  may follow since an introduction: those are erased too, the firm keeping the holder, emptied
  (owner's second card). An account tied to another tenant answers 409, status
  `linked_account`: an invitation it took other than an introduction, a live right on another
  holder or team, its person a party or file person of another holder, or in a relationship, a
  register of beneficial owners or a decision on one. Erasing would take from that tenant what
  is theirs; the page sends such a person to the demo contact.
- **What is erased.** The person: names, civility, birth, nationalities, tax residences,
  address, contact, PEP flag, CRM id. Its holders: file blocks and file persons, aid and
  appropriateness drafts, a subscription's answers and custodian, suitability answers, the payer
  of every payment to them (order, redemption, distribution), a mandate's holder and IBAN
  (« — », the columns are not nullable), documents' titles, names, readings and stored objects
  (unless another holder's document names the same object). What the account wrote: contact
  requests and attachments, request messages, capture uploads, deposit files, pinned views,
  assistant conversations, proposals and reports of its answers, notification parameters. Its ways in: sessions and
  devices revoked (user agent, push token, signing key, label cleared), rights revoked, sign-in
  codes, address changes and notification preferences deleted, calendar feeds revoked; the
  invitation it took and a guided run at an address it held, readdressed.
- **Every address it held** is the current one and those its own messages went to, but an
  address it asked for and never confirmed, which may be someone else's.
- **Its outbox rows.** Not sent: deleted. Sent: kept, readdressed, parameters emptied, so the
  record of what was sent and when stays (`2026-11-26-email-delivery.md`).
- **An order not yet signed is cancelled**, as the client may (`cancelRefusal`), through
  `actLocked`, a payment received refunded with it; each in a savepoint, so one refusal does not
  stop the erasure. A signed order stays, emptied (D1 suite v42: « n'est pas retirée »): it is
  the fund's and the firm's record of a signed order. `GET /v1/investor/me/erase` tells INV-103
  before the click: `open`, `demo` or `linked`, and each order's fate.
- **The account is closed, not deleted.** The user row keeps its id, the timeline's actor; its
  address becomes `erased-{id}@erased.invalid` (RFC 2606: no mail reaches it), its name « — »,
  `disabledAt` set. The address it held is free again, as a new sign-up. A second call answers
  409, status `closed`.
- **A sent outbox row takes one update** (migration 0080): when `app.erase` names the row's
  user (or, for the sign-up's first code, which no account named, `app.erase_address` lists its
  address), the new address is that account's erased one, the parameters `{}`, and nothing else
  changes. Both flags are local to the transaction; like `app.reset`, they guard against a
  mistake, not against the owner role.
- **Storage after the commit**, so that a rollback never leaves rows naming removed objects. The
  keys are on the `user.account_erased` row, found again if the process stops; a key the store
  refuses, or all when none is configured, is written as `user.account_erase_files_left`. Both
  rows are for staff only.
- **No confirmation in the route.** The confirmation, the explanations and the state after are
  the screens' (#1105, D1).

## Kept

The timeline's rows, under the account's id, as written; signatures; screening runs and hits;
sign-in codes of the sign-up, as keyed digests; the closed user and person rows; sent messages
without address or parameters; what the CRM connector already copied, outside the demo's
database. The page says what of this a person would see.

## How it is held

`domain/account/erase.db.test.ts`: the refusals (demo profile, holder born of a firm, a right on
another team, a relationship), an account a firm follows erased, the main erasure (person's names
and contact, file blocks, documents and stored objects with a shared one kept, a contact request,
a device, sessions, an order cancelled, outbox rows, the register intact, `closed`), the files
left, an address held before a change, and the outbox guard's cases. Held by review only: the
person's other fields, drafts, subscription and suitability answers, payers, mandate, request
messages, captures, deposits, assistant rows, notifications, rights, codes, feeds, invitation,
guided run. The page: `packages/portal/src/legal.test.tsx`.
