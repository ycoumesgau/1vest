# « Être mis en relation »: a direct client asks for an adviser

Status: accepted for its schema and routes on the owner's cards of 2026-11-30: « Oui, comme
dans #245 » (05:23 UTC: the client's request), « Oui, comme dans #253 » (07:14 UTC: the
journey), « Oui, comme proposé » (08:11 UTC: the switch that shows her direct orders to her
firm, D1 v189, D2 v124; 08:42 UTC: foundations open point 24, a to i). What the session read
on its own is marked [P]. It amends `2026-11-26-domain-api.md` (new routes) and
`2026-11-26-invitations.md` (a new kind of invitation).

## Context

Some funds are sold with an adviser only (`fund.adviser_only`, #248: VYO in the seed). A client
who came directly sees « Être mis en relation » on such a fund (D1 `FondsConseillerDirect`).
The house does not choose an adviser for her by software: sales proposes a partner firm whose
distribution agreement opens the fund's share class, and one of its advisers (D3 BO-25-relation
and its states, BO-94-file), or closes the request with a reason. The firm, told, invites her to
accept that it advises her (D2 PAR-20-relation); she accepts or declines in her space. Nothing
in the schema held the firms' agreements, the request, or the delays of the sales task.

## Decision

- **Distribution agreements.** `distribution_agreement` (firm, share class, `starts_on`,
  `ends_on` or none; unique on the three first [P]): a firm offers a class on the days its agreement
  is in force. The seed draws D3's: Cabinet Lormel Conseil and Brevandel Patrimoine (D3 v102's
  third firm, invented and screened) on VYO A1; Hélianthe Patrimoine on every retail class of
  QFC and VFO 3, and on VCE 3 A, VFC 3 A, Momentum Europe 2026 A and VYC A1 (D2 v137, PAR-40),
  not VYO, so that sales chooses between the two others. The agreement's day is the day in
  Paris, for BO-25 and for the adviser's order alike.
- **The request.** `adviser_introduction`: the holder, the fund and its first retail class by
  code (the one its page presents [P]), or neither, whole by a check, when asked from « Mon
  conseiller » (INV-102, D1 `MonConseillerDirect`; sales then reads any firm with an agreement
  in force) [P], who asked and when; the status `requested`, `proposed`, `invited`, `accepted`,
  `declined` or `closed`; the proposal (firm, adviser, by, at), whole or absent;
  the invitation that answers it; the closure (one of five reasons, an optional note, by, at).
  Checks hold each group whole and each status with what it needs [P]. One open request per
  holder and fund, and one with no fund (partial unique indexes [P]); a second press finds the
  first, from no fund any open one (200, `created: false`); from a fund, one open with no fund
  does not count [P]. `GET holders/{id}` gives
  `adviserSince` to whoever reads her holder: when she accepted her firm's invitation, or null
  (D1 `MonConseillerAncienneDirecte`, « depuis le ») [P].
  Refused with 409 `gate`: `direct_fund` on a fund sold directly, `has_adviser` for a client who
  has one.
- **The sales task.** « Proposer un conseiller » is a `task` of kind `adviser_request` for the
  `sales` role, with `adviser_introduction_id`. Its due time is BO-94's: the parameter
  `work.task_delays` holds, per kind of task, its team (agreed with the back office's thread
  [P]), its delay and its alert in business days (D3 v98's defaults; checked: a known staff role, 0 to 365 days, the alert not past the
  delay). A task falls due at the end of the Paris day `delay` business days on; it turns amber
  from the start of the day `alert` business days before (`alertAt` on the queue's read) [P].
  `adviser_request` stays with `sales`, the only team that can move it [P]. Only it reads its
  delay so far: the other kinds change nothing until their lot reads them (#263) [P]. Its
  changes are read back newest first (`GET parameters/{key}/history`, BO-94 « Derniers
  changements ») [P].
- **Sales proposes** (`propose { adviserFirmId, adviserUserId, message }`): a firm whose
  agreement is in force today, an active member of it (an adviser or the firm's head [P]), and a message she gets by e-mail
  (`introduction.proposed`); the adviser is told in the app and by E5 (`INTRO_PROPOSED`, in
  neutral words, « un nouveau client », since the client may be a man [P]), and the firm's
  dashboard lists it under « Ce qui attend de vous » (`introduction_proposed`, her name only).
  The task closes. Once she declined, the firm she declined is refused (400 `declined`).
- **Sales closes** (`close { reason, note?, tellClient? }`, `tellClient` false when absent [P]): the reason and the note are staff's
  only (the timeline line is staff-only); the e-mail, when asked (`introduction.closed`), holds
  the house's words with her first name, neither the reason nor the fund. A closed request
  never reopens; she may ask again.
- **Rule 9 on the free messages** [P]: sales's message leaves by e-mail and the adviser's is
  read in her space, so `core` refuses, never cuts, one that holds an amount (400
  `holds_an_amount`: a euro sign, « EUR », « euro(s) »; a grouped or long number, « 50 000 »,
  « 50'000 », « 50000 »; a number with a multiplier, « 50k », « 2 millions »), a holding (400
  `holds_a_holding`: « 120 parts », « 2 actions », units, shares) or a fund (400
  `names_a_fund`: its name or short name as whole words, whatever the case and accents, or the
  short name without its spaces, « VCE3 »). A French phone number, a postcode before its town,
  a day, a time or a year passes; so do four digits with no currency (« 5000 ») and a part of a
  fund's name (« VFO »), which no pattern holds without refusing ordinary sentences.
- **The firm** reads the requests proposed to it: her civility, names and e-mail address, the
  dates of the request and the proposal (D2 PAR-20-relation, after BO-25), its adviser, and the
  state of its invitation, and what sales wrote to her (`proposalMessage`, D2 v124 « Ce
  que 1vest lui a écrit », held by rule 9); no fund, no amount, no file and no id of her holder
  before she accepts (#253: « her name and e-mail address only »). Once she accepted, the read
  names her holder, for « Ouvrir sa fiche ». Its menu's « Clients » counts a request proposed
  to it (`introduction.proposed`, amber) until the invitation leaves. It invites her (`invite { referentAdviserId, message, locale? }`): an
  invitation of the new kind `client_by_introduction`, to her existing account, whose token is
  never sent: she is told (`2026-12-05-her-invitation.md`) and answers in her space, by the
  invitation's id (`POST invitations/accept { invitationId }`, `POST invitations/{id}/actions/
  decline`). An invitation never leaves the demo mailbox (`2026-11-29-demo-guards.md`) while
  her address may be outside it, hence no link by e-mail [P]. Resent and revoked as BO-23's;
  revoked, the request is `proposed` again.
- **She accepts**: the holder's row is locked, then the holder takes the firm and the referent
  (none if the referent left the firm since); her file opens to the firm as any client's. Her
  other open requests close [P] (reason `other`, by her, their tasks done, their invitations
  revoked), and a request of a client who has a firm is neither proposed nor invited (409
  `has_adviser`). **She declines**: the request is
  `declined`, the proposal kept so that sales sees it, and a new sales task opens. The firm is
  told either way (`INTRO_ANSWERED`, in the app) [P]. A firm she declined keeps reading her
  name and the declined state until sales proposes another or closes (D2 PAR-20-relation-etats
  draws it). An invitation that expires leaves the request `invited` until the firm resends it.
- **Her direct orders.** A subscription of the `direct` channel is placed in no firm by
  `authorize` unless the holder's switch `direct_orders_shown` is on; then the firm reads it
  and its documents (a KYC piece follows the file), and does nothing else on it (read actions
  only). The partner's order list leaves them out before the page is cut. Their units follow the
  switch too: off, a firm reads neither the ledger lines of those orders nor the units they
  bought, in her positions, its dashboard's assets, its client list, the classes it sees as
  held or a fund's reports for holders (`access/firm-units.ts`). In a class she also bought
  through the firm, the firm reads its share only (open point 24 b, accepted): a redemption takes
  her direct units first, and a distribution is the firm's in the share of the units it reads on
  its date; `reads/positions.ts` walks the ledger, `firm-units.ts` does the same in SQL. No notice
  about a direct order goes to a firm, switch or not (`adviserFirmOf`). No retrocession is
  attributed for one (socle 1.32, 4.5): no attribution, redemption or entitlement is modelled
  yet, so units keeping their origin there is owed to the lots that build them (#262). The switch is hers (`POST holders/{id}/actions/
  show-direct-orders { shown }`, her own holder only), off by default, a timeline line at each
  change, told to her firm's adviser in the app (`DIRECT_ORDERS_SHOWN`, `_HIDDEN`; D1 v219
  « votre cabinet en est informé »), read on her holder as `directOrdersShown`, and off again when she accepts a firm, so
  that a new firm reads nothing she did not show it; the reset is a line of her history, marked
  `firmChanged`.
- **What the firm reads of them while shown** [P] (D2 v133, PAR-21 « Souscriptions faites
  seule »; read additions, as `2026-11-29-portal-reads.md` sets them): on her holder
  `directOrdersShownAt`, her latest « shown » line, null while off; on each position `direct
  { unitsScaled, value }`, the units her direct orders bought and still hold (point 24 b; the
  walk and `firmDirectUnits` share their order and cap at the position) and their value, null
  when none; `totals.directValue`; in the dashboard's assets `direct`, `directClients` (clients
  holding shown units) and each fund's `direct`. Only units and value are split: the position's
  other figures mix both origins. Outside the firm, `direct` and `directValue` are null. Her
  order is never in « Ce qui attend de vous » nor its business in progress; a fund's new document
  is told to it by the units it reads. Her switch's lines are in its « Activité récente » and
  her record's history, from the instant she joined the firm (strictly after), the reset left out;
  each activity item carries `direct` (« Souscrite en direct »): her switch's and her order's.
- **The three reads.** Sales: `GET adviser-requests/{id}` (the client, her address masked when
  her account was born of the direct sign-up, the fund, the firms in force with their client
  counts, agreement dates and advisers with their gender for « Conseiller / Conseillère », her
  direct orders in progress, the proposal and closure with the e-mails sent, the follow-up). The
  firm: `GET adviser-requests` and `…/{id}`. The client: `GET adviser-requests`, and
  `adviserRequest` on `GET funds/{id}` (#245's); her list `GET adviser-requests` is this
  record's [P]. Staff also read every line of her requests, closed ones included, in her
  record's history (`GET holders/{id}/timeline`, BO-31): status, fund, class, and on each
  `introduction.proposed` its `adviserName`, `firmName`; client and firm read them elsewhere [P].
- **The seed's third firm** is D3 v102's Brevandel Patrimoine, not #253's name: the prototype
  wins, and that name was too close to a real firm.

## Consequences

- Migration 0014 (0023: no fund): two tables, two enums, a value of `invitation_kind`, `task.adviser_introduction_id`,
  `holder.direct_orders_shown`.
- A partner user has no person, so an adviser's gender is read from the seed's personas
  (`ADVISER_CIVILITY`) [P].
- Held by `introductions/introductions.db.test.ts`, `introductions/message.test.ts`,
  `work/delays.test.ts`, the seed's test and `email/compose.test.ts`.
