# How accounts are born

Status: accepted (2026-11-26). Amended by `2026-11-30-adviser-introduction.md` and `2026-12-01-adviser-firm.md` (an adviser invited by their firm's head, a fifth kind). The owner chose the three options put to him: an invited person
first opens their space by a link, then a code to their address; the link works 14 days and the
code 10 minutes (against brand guide 6.1's 15 minutes); the first recipient runs the LP's team
when an outside adviser takes the file (D1 v252, #598, #611: as its administrator only when the
team has none; the administrator it has stays the only one). It builds the auth ADR's "accounts are born by invitation or
by the direct sign-up" (`2026-11-25-auth-and-access.md`).

## Context

Foundations 12 names three invitations: E2 (an adviser invites a client), E3 (sales sends an LP
contact the start link of an institutional subscription) and E4 (a team administrator invites a
colleague or an outside preparer). Foundations 6.2: the start link lets the recipient begin
without an account and stops working once the file is taken; INV-03: whoever takes the file
becomes preparer, and team administrator when the group has none (D1 v252, #598), and a
recipient who hands over keeps a viewer grant.
PAR-22: an adviser creates a client, and may invite them to fill alone. BO-23: the link can be
sent again or revoked. BO-34: the middle office and the administrators invite an LP's users.
The auth ADR keeps the direct sign-up of the investor portal as the one open door.

## Decision

- **A link never opens a session.** An investor invitation's link leads to INV-03's landing (a
  firm's, to the partner sign-in, `2026-12-01-adviser-firm.md`); the person
  then asks for a code to the invited address, and the code opens the session. The token
  (random, 32 bytes) is kept as a keyed digest, travels sealed in the outbox, and is masked in
  the back office's preview, as a sign-in link is.
- **An account is born** (`apps/core/src/domain/auth/signIn.ts`) in two cases only: the
  address an open invitation names, asked with its token, at the code request, with no grant;
  and the direct sign-up of the investor portal, with INV 9.1's fields (first and last name, a
  mobile phone in international format, the consent, kept with its time on the timeline), when
  its code or link is used (`2026-11-29-demo-guards.md`), with its holder, a signatory grant and
  a draft file when no other person has the address (`2026-11-30-file-confirmation.md`); such
  an account, taking E2 at the address, becomes the client's person. Anything else creates nothing, and the
  answer is the same.
- **Open** means not taken, not revoked, not expired, its subscription (if any) neither
  cancelled nor rejected, a start link's subscription still `invited` (foundations 6.2), and
  for E4 its inviter still managing the team and its signatory's powers still standing;
  otherwise `closed`. One function (`apps/core/src/domain/invitations/state.ts`) answers for the
  landing, the account creation and `accept`, so they never disagree. An account born from an
  invitation speaks its language.
- **The grants come when the invitation is taken** (`accept`,
  `apps/core/src/domain/invitations/service.ts`), by the signed-in user whose address it names,
  once: E2 a signatory grant on the client's holder; E3 preparer, and team administrator when the
  group has none (D1 v252, #598), on the group, or viewer and a new start link to the person named (« Je passe la main »), with the
  name and position INV-03 asks; E4 the grant it names, while its inviter still manages the team.
- **Scopes and roles (BO-34 rules 1 and 2).** The group takes viewer, preparer, team
  administrator; one entity also signatory; one subscription viewer or preparer only. An outside
  adviser gets one subscription, until an end date (INV-72), whether invited by E4 or handed the
  start link; an outside adviser takes the file and never passes it on, and the first recipient
  keeps the team, its administrator when it has none (D1 v252, #598). One subscription is the outside adviser's scope only. The signatory role goes
  only to a person named, whose signing relationship to the entity compliance validated,
  invited at that person's own address and held by no other account; checked once the sender's
  right on the team is (another LP's powers are not probed), and again when taken. One narrow
  exception (#1245): a company an adviser's firm follows outside any group, whose file was never
  approved and was sent to the holder (`sentToHolderAt`), may have E2 sent to the legal representative the
  register named at its addition (`files/early-signatory.ts`), before compliance decided his
  powers; until they are validated his grant reads the company as its file only (`early` in
  `loadRights`: the file, its items and pieces; the company, its orders, holdings, documents and
  votes answer 404, the core on #1245, 15 December 2026), and a refused power, a dropped
  representative or a refused file revokes it.
- **A change by 1vest (BO-34 rule 3)** carries a reason and, as an invitation always adds a
  right, the LP's written request: a document of this client. The LP's team administrators get
  N15.
- **Who sends**: E2 the adviser who creates the client with « inviter le client » (PAR-22's
  entry mode; civility and, with the invitation, the message required; a duplicate in the firm
  by e-mail, or by name and date of birth, answered; a person known through another firm or
  directly (a person with no holder: the direct sign-up's, a contact, a signatory) refused as « cannot be created here » without naming it, principle 5; every
  creation waits on one lock, so both hold under a race). The entry mode « upload » is the
  screen's: PAR-23 reads the document and the adviser accepts the fields before this call,
  which takes them like typed ones (the reading waits for the inference ADR).
  E3 the `invite` action of the subscription, which requires BO-23's contact (name, e-mail,
  position): `invited` means the link was sent;
  E4 (an LP's team) whoever has `team.manage` on the group or the entity (the LP's team administrator, the
  middle office, the administrators), never to their own address; only they send it again or
  revoke it (sales sends E3, not the LP's team). Sending again ends the old link and issues a
  new one in the same language and from the same inviter, so an E4 still closes when its inviter
  no longer manages the team; revoking ends it; a taken link is neither.
  E2 is sent again by the firm's advisers.
- **Rule 9 at the source.** An invitation and a client's e-mail must be the demo mailbox or
  one of its aliases (`DEMO_MAILBOX`): an outside address is refused (`outside_demo_mailbox`),
  since the invited person would sit where every visitor goes. Only the direct sign-up takes a
  real address, and delivery lets out its e-mails alone (`2026-11-29-demo-guards.md`). The
  fourth kind, `client_by_introduction` (`2026-11-30-adviser-introduction.md`), goes to an
  existing account's own address and sends no e-mail: she answers in her space.
- **Validity**: 14 days (`INVITATION_VALID_DAYS`), a constant until the parameters screen.
- **The e-mails** say the invitation was just sent, and when (brand guide 6.1 rules 1 and 2), and
  end with « ignorez cet e-mail » (rule 5). Rule 3, the code as an alternative to the link, does
  not hold for a first visit: without the token the address has no account to send a code to;
  the code follows the link; the owner chose it with the validity. Their texts are i18n keys, as the notices' (E5 to E9) are, edited in
  the CMS's collection `texts` (`2026-12-01-interface-texts.md`) until their templates join
  the sign-in's (#371).
- **The landing** serves the three e-mailed investor kinds: each one's INV-03 page needs who invites and to what.
- **An invitation's sender** reads it without its token's digest or its payload.
- **An account and its person.** An account born of the direct sign-up has the person it
  created; taking a signatory invitation at its address, it is linked instead to the person whose
  powers compliance accepted, and the holder its sign-up gave it follows while that holder's file
  is a draft and it holds no order. A person any other holder or a relationship rests on is never
  replaced: the take is refused. A disabled address is given neither an account again nor a person.
- **Routes**: `POST /v1/partner/clients`, `POST /v1/{audience}/invitations`,
  `POST /v1/investor/invitations/accept`, `POST /v1/{audience}/invitations/{id}/actions/resend|revoke`,
  the anonymous `GET /v1/invitations/{token}` (kind, state, the address masked, who invites,
  the message),
  and `invitation` or `signUp` in the body of `POST /v1/auth/investor/code`; with `invitation`
  the `email` may be left out, the code then going to the invited address, which the landing
  never shows, and `POST /v1/auth/investor/session` takes `{ invitation, code }`.
  An adviser invited by their firm's head asks the code with the same `invitation` on
  `POST /v1/auth/partner/code` with the address typed, and accepts on
  `POST /v1/partner/invitations/accept` (`2026-12-01-adviser-firm.md`).

## Reasons

- A link that opened a session would be opened by any mail scanner that fetches it, and would
  be a credential in a mailbox for 14 days; a code to the invited address proves the address
  for ten minutes, the same rule as the sign-in.
- The account before the grants: an invitation's code needs a user to address, and a user
  with no grant reads nothing (the isolation matrix). The direct sign-up's account comes with
  its own holder only, once its code is used; until then its code goes to no user.
- The invited address only takes the invitation: the token alone proves nothing, and asking a
  code with it sends that code to the invited address only.

## How it is held

- `apps/core/src/domain/invitations/invitations.db.test.ts`: the client created and invited,
  a duplicate answered, the refusals (outside the mailbox, a phone not international, no
  civility, another audience); the landing masked, with its message; the account for the
  invited address only, not for a revoked, expired or closed link; the grants of each kind,
  taken once, a taken link not sent again; the hand-over to a colleague and to an outside
  adviser; E4's scopes, the signatory's powers, a change by 1vest, an inviter who left;
  resend in the same language and revoke; the sign-up's fields, born at the code's use,
  inside the mailbox or at a plain outside address, on the investor portal only.
- `apps/core/src/email/compose.test.ts`: the invitation's e-mail, its first line and footer,
  its link to the investor portal only (a firm's, to the partner portal), masked in the preview.
- `apps/core/src/api/routes.test.ts`: the landing in the anonymous list.

## Consequences

- An adviser's firm colleagues (PAR-60) are invited by the kind `adviser_by_firm_head`, to the
  partner portal (`2026-12-01-adviser-firm.md`, #22).
- An outside adviser's reminder before the end date (BO-34 rule 4) belongs to the scheduler.
- The powers are read from the relationship compliance validated; the document they rest on is
  BO-42's to show.
- The portals' INV-03 screen calls the landing, then the code request with the token, then
  `accept`.
