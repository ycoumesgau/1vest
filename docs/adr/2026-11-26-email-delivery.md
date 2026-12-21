# How the outbox leaves

Status: accepted for the delivery (2026-11-26, lot 0) and for the SMTP transport through Resend
(2026-12-01, the owner's choice), replacing the stub once its key and sender are set. The three routes of the log are part of the domain API's contract, proposed
to the owner with it (ADR `2026-11-26-domain-api.md`, issue #12). Amended by
`2026-12-07-guided-journeys.md`: a guided journey's e-mail is `kept`.

## Context

Every e-mail and push is written to the outbox with the business change (AGENTS.md rule 7). The
lot 0 brief says the e-mails leave from the demo mailbox, which the owner creates, and that until
it exists "the outbox is filled and sending is a stub". Foundations 12 asks for a log of what was
sent in the back office (BO-92), labels per persona and per app (build plan 9), « Démo » in the
sender's name, and nothing sent to a real person but a created account's own e-mails (rule 9,
`2026-11-29-demo-guards.md`).

## Decision

- **One path.** `deliverPending` (`apps/core/src/domain/outbox/delivery.ts`) claims the
  pending rows that are due, oldest first, in a short transaction: locked with `SKIP LOCKED`,
  their attempt counted and a lease of 15 minutes set, then committed. Each row is handed to
  the transport outside any transaction, and what became of it is written on its own: `sent`,
  `held` (not sent: no mailbox, no transport, no push service) or `failed`. A thrown error
  is transient: tried again after 2, then 4 minutes, three tries in all; the log keeps its
  kind only (`thrown:TypeError`), the server's log its text (it may name a host or a user). A row whose lease ran
  out after its third try (a run stopped before recording) is failed without being handed
  over. The delivery is at least once: a run that stops after a send and before its record
  leaves the message to send again after the lease; that second send carries the same message
  id, the row's (`<outbox.{id}@{sender's domain}>`); a mailbox may still show it twice. A delivery writes no timeline row: it is not a
  business change. A row `kept` (a guided journey's) is never claimed; the demonstration
  mailbox renders it.
- **When.** After the response of every write through `route()` (`api/domain.ts`) and of a
  sign-in code request not refused for too many requests (Next's `after`); the session routes
  and Payload's writes add nothing to the outbox and do not trigger it, so a message leaves
  within the request that caused it; `POST /v1/backoffice/outbox/deliver` runs it on demand (`schedule.run`, the administrator's), and
  the platform's scheduler every five minutes (`2026-12-06-scheduler.md`).
- **Rendering** (`apps/core/src/email`): the sign-in e-mail from its CMS template, its code and
  link unsealed only here; E2 to E11 from theirs too (#371: subject, body, button, footer;
  seeded from `packages/i18n`, or a builder's fitting wording in `texts`; an invitation's body
  says when it was sent and how long its link works, a notice takes no placeholder, but `file.reminder` (ADR of 2026-12-05); their
  default when the CMS has none or cannot be read), the security notice N15 (`notice.E1` since
  #13) from `packages/i18n` as `texts` replace it; an adviser's wording where it reads about a client (E6, E8),
  signed « L'équipe Investor Relations » for an LP's user (brand guide 6.2),
  general words only, a button to a page of the reader's own portal (another origin falls back
  to the portal's home), the line that the space opens without the link, R12 and R10. Sender
  « 1vest · Espace investisseur · Démo » (the owner's choice of 28/11/2026, issue #87, as
  D0 v53 writes it; the partner and back-office senders follow the same order); labels
  `Persona / <alias>` and `App / investisseur|partenaire|back-office`, named by the composer;
  the message carries them in an `X-Demo-Labels` header, which the mailbox's rules read
  (below).
- **The frame** (`email/layout.ts`, #99), as D0 v53 builds the e-mail: one column of 560 px
  at most in tables (fixed at 560 for Outlook), every style inline (no stylesheet, so no rule
  under 600 px), meant to stay light (each ground and ink written out, `color-scheme: light
  only). The logo (22 px high) and app, the title (the subject), paragraphs, the button, the
  lines under it, E2's referent adviser and firm, the signature; under the card « ignorez cet
  e-mail », R12, R10 over a rule, then, for a notice that can be turned off (not E1), « Choisir
  mes notifications ». The text version: the same sentences in order, each whole link, not the
  title nor the app. The logo is a PNG at `/email/onevest-logo.png` (`CORE_URL`, HTTPS; none,
  no image): most clients drop an SVG or a data URI. Fetched at opening, it leaves the reader's
  address, client and time in the platform's request log, as any page of `core` does. It is the design
  system's SVG drawn at twice its size by `apps/core/scripts/email-logo.mjs`. Wording: #87.
- **A code beside any link** (foundations 12, brand guide 6.1 rule 3) is read as: a link that
  opens a session (the sign-in) carries its code; a notice's link opens no session, only a page
  that asks for the sign-in code, and the e-mail says the space can be opened without it.
- **The guard.** An address that is not `DEMO_MAILBOX` or one of its "plus" aliases fails for
  good (`outside_demo_mailbox`), whatever the transport, unless it is a created account's own
  e-mail under the day's cap (`daily_cap` past it; `2026-11-29-demo-guards.md`). Both parts allow letters, digits,
  dots, dashes and underscores only, matched on the address as written, so that one string
  never holds a second recipient. A `DEMO_MAILBOX` that is not a plain address counts as
  missing. Header fields (subject, sender's name, labels) hold one line.
  Without `DEMO_MAILBOX`, everything is held.
- **The transport** (`apps/core/src/email/smtp.ts`, issue #3): SMTP with Nodemailer, through
  Resend's relay (`smtp.resend.com`, 465, login `resend`), signed in with `RESEND_API_KEY`,
  which Resend's Vercel integration sets on `core`. The demo mailbox only receives: it is a
  personal Outlook.com mailbox, which has no SMTP by password. The sender is `MAIL_FROM`, an
  address of a domain the owner verified on Resend (DKIM, SPF), with no default: the sending
  domain is the owner's to name, under foundations 12 (`demo@1vest.app`, 2026-12-01); its
  name is the app's. Only production sends (`VERCEL_ENV`): the key is on preview and
  development too, whose deliveries keep the stub. `MAIL_SMTP_*` are not read.
  Implicit TLS on 465, STARTTLS required on any other port. It only sends: the guards are
  passed before it. A 5xx answer fails for good
  (`smtp_rejected`, `smtp_auth`), a 4xx answer, a timeout or a lost connection is tried again
  (`smtp_deferred`, `smtp_connection`, `smtp_tls`); the log keeps the code, the server's log
  the error's kind and command, never its text nor an address. Without the key, the stub
  stays, without an error; with the key but no `MAIL_FROM`, or one that is not a plain
  address, every row is held as `smtp_settings_invalid` and the server's log says so.
  « Envoyé » in BO-92 means accepted by the service: a message it drops later is read in its
  own log (the owner's card of 2026-11-30).
- **The labels** are the mailbox's rules (SMTP cannot set one): a persona's matches the alias
  the message is sent to, an app's the `X-Demo-Labels` header.
- **The held rows stay held** when the transport arrives: only the rows written after it leave.
  A held sign-in code is long expired, and a notice of days ago would arrive out of its
  moment.
- **The stub.** Every row is rendered before it is held, by the missing mailbox or by the
  transport (`no_transport`), so a template that cannot be rendered fails now, not on the day
  the mailbox arrives.
- **The log** (BO-92, the administrator's and the middle office's, `outbox.read`):
  `GET /v1/backoffice/outbox` lists the e-mails (`?channel=push` the pushes) with template,
  recipient, status, dates and the reason it was held or failed, and only the parameters the
  e-mail shows in clear, listed per kind of template;
  `GET …/outbox/{id}` adds the preview, the sign-in's code and link masked, because a code
  opens a session. An address outside the mailbox shows nothing before its « @ », in the list
  and the preview; a reason or an error is a code only.

## Reasons

- One path with row locks and a bounded retry, because two runs at once (a write's `after`
  and the on-demand run) must never take a message twice, and a mailbox that refuses for a
  minute must not lose it. The claim is committed before anything is sent, because a run that
  rolled back after sending would send again what already left; the lease outlasts any
  Vercel function (800 s), so only a run that stopped leaves a message to the next.
- Delivery after the response, not by a cron alone: an e-mail leaves with its request.
- The guard at delivery and not only at seeding, because a test fixture or a typed address
  must never reach a real person (rule 9), whatever transport is plugged in; only a created
  account's own e-mails pass it, under the day's cap (`2026-11-29-demo-guards.md`).
- Render in the stub, because a broken template must fail before the mailbox exists.

## How it is held

- `apps/core/src/email/compose.test.ts`: the mailbox guard, the notices' texts, origin and
  signature, the masked preview, the sealed code, the stub and the push held.
- `apps/core/src/email/layout.test.ts`: every e-mail in both languages one column, inline,
  its colours, its logo; the same sentences in the same order, each link's; R10, signature,
  E2's adviser, preferences; no amount, holding nor attachment; every text escaped; the logo's
  address, its PNG and SVG.
- `apps/core/src/email/smtp.test.ts`: the settings (Resend's, `MAIL_SMTP_*` not read, production only), the stub
  kept without the key and a wrong setting held apart, TLS required (the options, and no sign-in to a server without STARTTLS),
  the message id from the row, the sender, the labels' header, the errors as codes, their
  retry and a server log without an address, and a send over the wire to a local SMTP server
  (the sign-in, the envelope, a refused key, a refused recipient).
- `apps/core/src/email/outbox.db.test.ts`: due rows only, oldest first, the retry and its
  pause, two runs taking each message once, a run that fails half-way not handing again what
  left, a spent lease failed, a sign-in code reaching the alias rendered, the log's rights,
  filters and redaction, the preview masked and refused to other readers, the institutional
  mark.
- `apps/core/src/email/templates-e2-e9.test.ts`: E2 to E9 in the builders' words (the
  adviser's own, the own-way line and the adviser invitation's lines kept), escaped, one-line
  subject, the default on a CMS failure; the checks on save; `texts` holding none of their words.
- `apps/core/src/api/scenario-sa.db.test.ts`: the delivery scheduled after a write and a code
  request, never after a read.
- `apps/core/src/domain/access/isolation.db.test.ts`: `outbox.read` for the administrator and
  the middle office only.
- `apps/core/src/domain/outbox/outside.db.test.ts`: what leaves for an outside address.

## Consequences

- E2 to E11 are edited as the sign-in's templates are (#371); what they share, in `texts`.
  The back office's log (BO-92) shows a subject by its key: the code's, not a builder's edit
  of a template, as for the sign-in.
- A held message is not sent when the transport arrives (decided above).
- Not covered: a send through the service itself, which only the deployment with its key does
  (issue #3's check), and the mailbox's rules; a push through
  Expo (`2026-12-01-push-delivery.md`), Vercel's call of the scheduler's routes.
