# Sign-in and access

Status: accepted (2026-11-25; the owner chose the mechanism on issue #2); amended by
`2026-12-07-guided-journeys.md`.

## Context

Sign-in is by e-mail code [D] (foundations, E1). Rights come from three kinds of rows:
`access_grant` (investor side, scopes client group, holder, one subscription),
`firm_membership` (partner side) and `staff_role` (back office) (foundations, section 5).
Four apps on four host names.

## Decision

- **Sign-in by a one-time code issued by `core`**: the e-mail carries a code and a
  link (foundations E1); six digits, valid ten minutes, stored hashed, three attempts (investor
  PRD, section 9.1), then a new code. At most five codes an hour per hashed inbox and twenty
  per IP, successes counted (with a mark: 20 per visitor, 200 per IP). The e-mail goes through the
  outbox and the demo mailbox like every other message (a guided journey's is kept, its codes
  read in the demonstration mailbox: its ADR). A session secret joins the boot check. A successful code opens a server-side session: an
  opaque random token, stored hashed in `app`, with the user, the audience and an expiry.
  Supabase Auth's one-time password is not used: it mails outside the outbox and its
  labels, and keeps a second store of users.
- **The code e-mail's template is a CMS entry**, edited by the builders in Payload in French and
  English; the outbox renders it with the code and the link. It holds no amount, holding or
  attachment (foundations 12).
- **The session carries an identity only.** Rights are read from the grant, membership and
  role rows at each request; revoking is one row.
- **One audience per app.** A session opened on the partner portal is a partner session; core
  refuses it on an investor route. A person with two audiences signs in twice.
- **Cookies are host-only**, `HttpOnly`, `Secure`, `SameSite=Lax`, set by each portal's server,
  but the visitor mark `iv_visitor` on `1vest.app`, which is no right. The portal
  forwards the token to `core` as a bearer token, server to server.
- **Every access function starts from a refusal.** Anonymous routes are a named list: on the
  domain API, health, a code asked or verified, the invitation link, « Aide à la connexion »
  (capped, #1242), and for a portal's server only the demo profiles, CMS texts,
  the app's version and store links,
  the capture page, the calendar feed, agreement model and `/v1/demo/` (their ADRs:
  `portal-sign-in`, `interface-texts`, `app-device`, `capture-links`, `calendar-feed`,
  `attributions`, `guided-journeys`); on Payload's API, `login`, `forgot-password`,
  `reset-password`, `init`, `unlock`, `first-register` (a hook refuses it); `cms-connector`'s (OAuth as a builder).
- **The builders' CMS admin** uses Payload's password login on the `builders` collection, a
  separate population from the demo's users. An anonymous create is refused, so the first
  builder is created by `core`'s loader; a builder cannot delete themself. The basis is
  foundations 2 [D]: `core` runs Payload as the builders' CMS and admin, with its own
  login. The lockout (ten failed attempts, ten minutes) is ours.
- **Refusals are identical:** another scope's object and a missing object both answer 404.
- **Staff** have no tenant and see all, within their roles; every staff read of a personal
  document or file writes a timeline row.
- **Accounts are born by invitation** (an adviser's client, sales' LP contact, a team admin's
  colleague) or by the direct-channel sign-up of the investor portal, the one open door, which
  creates the user (and, for a new person, its holder, grant and file) once its code is used
  (`2026-11-30-file-confirmation.md`).
- **No second factor** in the demo; it blocks nothing the scenarios show. Face ID on mobile is
  a local lock and a signature confirmation.
- Machines: one service account per kind (`salesforce`, `scheduler`, and `payment_bank`, the
  payment connector to replace the simulation), each with its own key; what each kind may
  reach is a table in code, keyed by kind, not a database row. Every use writes a timeline row.

## How it is built

- **Code and link** (`apps/core/src/domain/auth/signIn.ts`, table `sign_in_code`). Each request
  writes a row, for an unknown address too; only a known, active user of the audience gets an
  e-mail, or a complete sign-up at an address no account holds (guards ADR). The code, the link token, the address and the IP are stored as keyed digests (HMAC,
  one key per purpose, derived from `AUTH_SECRET`). The latest request of an address and an
  audience holds the only live code; a sign-in by code or link ends every pending one. The link
  works once, within the code's ten minutes (#12: the brand guide's draft gave the link
  fifteen). A link dies with a newer
  request of its address and after three wrong codes. The link is the portal's
  `/auth/link?token=…`, built from `INVESTOR_URL`, `PARTNER_URL` or `BACKOFFICE_URL`, never
  from the request; the inbox is the address itself, but for a plain address outside the demo
  mailbox, whose variants share it (guards ADR). What the limits
  allow: whoever knows an address can use up its five hourly codes and keep its owner
  out that hour, and the time an answer takes can tell a known address from an unknown one
  (only a known one, or a pending sign-up, writes an e-mail); both accepted under the daily caps
  (`2026-11-29-demo-guards.md`).
- **The outbox never holds the code in clear.** The e-mail's code and link travel sealed
  (AES-256-GCM, a key derived from `AUTH_SECRET`); the sender opens them. The row carries the
  template key (`sign-in.<audience>`), the reader's locale, the time and device of the request,
  the persona label and the sending app.
- **The per-IP limit counts the visitor's IP** (#12): a portal forwards it in `x-client-ip` with the
  portals' key (`PORTAL_KEY`, header `x-portal-key`); without the key, the caller's own address
  as Vercel sets it. The limits are serialised per address and per IP (transaction locks).
- **Sessions** (table `session`): a 32-byte random token, stored as a digest; one audience;
  ended after `auth.session_idle_minutes` without activity (a house parameter, 30 by default)
  and after twelve hours whatever the activity (#12); revoked at sign-out; refused when the user is
  disabled. Mobile sessions follow the app lock (investor PRD 9.1), with the mobile track.
- **Routes** (#12): `POST /v1/auth/{audience}/code` `{email}` answers 202 for any address, 429 past a
  limit; `POST /v1/auth/{audience}/session` `{email, code}` or `{token}` answers 201 with the
  token and its end, or 400 with `invalid_code` (and the attempts left), `code_expired` or
  `link_invalid`; `DELETE` on the same path signs out; `GET /v1/{audience}/me` returns the user
  and the rows its rights come from. Every other route wraps its handler in `withSession`
  (or `machineRoute`; but the video worker's turn, `2026-12-01-video-session.md`): 401 before
  any database without a token.
- **Access** (`apps/core/src/domain/access`): the role table of foundations 5.2 as data
  (`policy.ts`), each action with the kinds of target it applies to, narrower for a staff
  role (sales starts on a client group, 5.2; the middle office opens a retail order on a
  holder, 7.4 rule 1; owner, #17); another payer's payment is compliance's to accept
  (`payment.accept_payer`, BO-80, #16; "never alone" holds while a user has one staff role,
  as the seed gives; no service grants one); a debit above the threshold, asked by the middle
  office, is compliance's to decide, by another user than the asker
  (`payment.decide_debit_exception`, #82, `2026-11-28-debit-above-threshold.md`); `authorize` loads the
  target, decides from the rows read for this request, answers 404 for what the session cannot
  read and 403 for what it reads but may not do (#12), and traces a staff read of a file or a personal
  document. `holderScope` gives the same holders as a condition for lists. The vigilance level,
  the risk score and reasons are shown to compliance only (back-office PRD, BO-30, BO-31), and
  with them what tells the level (`readsSensitive`): the second look; a first approval (who
  approved is read once the file is approved, and is then the last approver, as the history
  says); the history's lines about a screening, the vigilance, a first approval or a review
  reopened (a list in `reads`: a new line that tells the level is added there, review holds
  it); the rule that asked an item; the screening's runs and hits, the PEP block (`reads/getFile`, BO-31). The rest
  of the staff reads the file's status. Still read as specified, though they tell the level
  (owner, #20): the next review date, the items asked at the enhanced level
  only, and "nothing has changed" approved at once below it. KYC documents follow the file's read right, and a document's subscription counts only when it is its holder's; a deleted
  document is not found. On the investor file, the internal rejection reason is shown to staff
  only (foundations 7.1); the same field of a subscription likewise, and a timeline line
  shows a non-staff reader a reason only where it is the shared one (`reads`). An adviser's client is the holder's firm, whatever a
  subscription names (#12). A fund's reports open to holders with units in it or a
  commitment to it, not to a draft (#12). Rights read from the requirements: a
  signatory cancels what it signs and a preparer opens a subscription it then fills
  (foundations 5.2); a team admin invites (foundations 5.2, E4); an adviser cancels and uploads on its clients' subscriptions (partner PRD,
  PAR-33); middle office cancels, and middle office and administrators manage LP teams and send
  invitations (back-office PRD, BO-34); administrators read documents (foundations 10).
- **The code e-mail's template**: Payload collection `email-templates`, keys `sign-in.investor`,
  `sign-in.partner`, `sign-in.backoffice`, fields localised in French and English; a save is
  refused when a field is empty, uses a placeholder the domain does not fill, puts the code or
  the link outside the body (a subject shows on a locked phone), or the body lacks `{{code}}`;
  no delete. The seed creates the missing ones from `packages/i18n` and never
  rewrites an edited one. E2 to E9 joined them (#371, `2026-11-26-email-delivery.md`).

## Proposed, waiting for the owner

Issue #12 puts seven points to the owner, each marked (#12) with the code's default
meanwhile.

## How it is held

- `apps/core/src/domain/access/isolation.db.test.ts`: the isolation matrix against a real
  database (two client groups, three entities, two adviser firms and their clients, an outside
  adviser on one subscription, revoked and ended grants, the four staff roles), every action on
  every target against rights written by hand; the brief's two rules by name; lists; a revoked
  grant at the next request; the sensitive fields; the staff-read trace.
- `apps/core/src/domain/reads/sensitive.db.test.ts`: what only compliance reads of a file, by
  the holder, the adviser, the middle office and compliance; `apps/core/src/api/answers.db.test.ts`
  and `tests/structure/answers.test.ts`: a write answers with no field its read hides.
- `apps/core/src/domain/auth/signIn.db.test.ts`: codes, attempts, limits (a burst included),
  the link, the same answer for an unknown address, nothing in clear, sessions by audience,
  inactivity, the twelve hours, sign-out, a disabled user, and the routes end to end.
- `apps/core/src/api/routes.test.ts`: the domain API's anonymous list equals the named one, and
  every other method refuses a caller without a session; the forwarded IP is believed only with
  the key. `apps/core/src/cms/anonymous.test.ts`: Payload's half, every collection, endpoint and
  access verb it serves an anonymous caller.
- `apps/core/src/cms/email/templates.test.ts` and the seed's tests: the templates, their checks
  and their seeding.
