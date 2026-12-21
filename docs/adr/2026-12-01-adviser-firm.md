# The firm as its head keeps it: mentions, advisers invited and removed

Status: accepted (2026-12-01). The fifth invitation kind and the deferral of « Facturation » and
« Attestations annuelles » to lot 8 (#148): the coordinator's decision of 1 December, 00:42 UTC
(« le quatrième type d'invitation `adviser_by_firm_head`, avec les mêmes règles que les autres
invitations. C'est la forme technique de ce que D2 dessine »; issue #22 closes on it). A demo
profile that cannot be removed: the coordinator's answer of 1 December, after D2 drew it
(v145, « PAR-60 · Équipe, états », state 1). Screens: D2 v144 « PAR-60 », « PAR-60 · États »,
v145 « PAR-60 · Équipe, états » and « PAR-60-conseiller ». Builds the invitations ADR
(`2026-11-26-invitations.md`) and the account settings ADR's demo profile
(`2026-11-30-account-settings.md`).

## Context

PAR-60 « Cabinet » shows the firm to each of its members and lets its head (`firm_admin`) keep
it: the regulatory mentions and contact details, the team, an adviser invited (E4 of the partner
portal) and a member removed once each of their households has a new referent. The schema had no
invitation for a firm, no column for the mentions, and no way for a firm to lose a member.

## Decision

- **Routes**, under `/v1/partner/firm` (`domain/firm/service.ts`). `GET firm` (`?firm=` for a
  caller in several firms, 400 `firm` without it) answers any member; another caller gets 404.
  It holds the identity, the agreement in force (or the last one), the mentions, the contact
  details, the team with each member's households (person holders they refer: a company belongs
  to its owner's household, #93), and, for the head only, the open invitations and the firm's
  holders with no referent, each with when it lost it (the last `holder.referent_changed` to
  none). `PATCH firm`, `POST firm/invitations`, `GET firm/members/{id}/
  households`, `GET firm/unassigned`, `POST firm/members/{id}/actions/remove` and `POST
  firm/referents` need `firm.manage` on the firm. Every write is one transaction with its
  timeline row (`firm.updated`, `invitation.sent`, `holder.referent_changed`,
  `firm.member_removed`, `auth.account_closed`), staff only.
- **The mentions** are five columns of `organisation`: `regulatory_number`,
  `professional_association`, `contact_address`, `phone`, `website` (migration
  `0025_adviser_firm`). An empty value clears a field; 200 characters at most; a phone and an
  address of a site are checked by pattern; no change answers 400 `nothing_to_change`. `GET
  me` carries them, so that the partner footer prints « {firm}, {status}, immatriculé à l'ORIAS
  sous le n° {number}[, membre de {association}]. » when both the status and the number are
  given, and nothing otherwise.
- **A fifth invitation kind**, `adviser_by_firm_head` (the decision says « quatrième »: it counted
  the three of the invitations ADR, before the introduction's), with the invitations ADR's rules (14
  days, spent once, revocable, resent with a new token, the demo mailbox only, refused for an
  outside address). Its row carries the firm and the role to give (`adviser_firm_id`,
  `firm_role`, both or neither). Its e-mail is E4 of the partner portal, linked to
  `PARTNER_URL/auth/invitation`: the link keeps the token in a cookie of an hour and opens the
  sign-in, never a session. The code asked with that token creates the partner account at the
  address invited (only that address, only this kind, never an investor account); the first
  session then accepts the invitation, which adds the membership (or brings a revoked one
  back) and answers 409 `already_member` for an active one. An invitation whose inviter no
  longer heads the firm is closed. Inviting oneself, a member or an outside address is refused
  by field; so is an address whose account is closed or that is an adviser of another firm, by
  one answer (`unavailable`) that names no firm (partner PRD, principle 5): the portal shows one
  firm per adviser. A second open invitation to the same address in the same firm is refused
  (`already_invited`): « Renvoyer » sends the first again.
- **Removing a member** reassigns every person holder they refer, in the same transaction:
  400 `{referents: 'every_household'}` when one is missing; each new referent must be another
  active member. Open subscriptions follow their client (adviser, holder of the step, initiator); any other open
  one the member advised, held or started for a client of the firm that has a referent goes to
  that referent, each with its timeline line (`subscription.adviser_changed`, before and after).
  A member of another firm too keeps that firm, its orders and their account. An open order for a client of the firm with no
  referent goes to the head who removes the member (another active head when she removes
  herself), each with its line; once « Choisir son
  conseiller » gives the client a referent, what a head of the firm holds on its open orders
  follows that adviser (coordinator, 1 December, #347); another member's part, or a step held by
  staff, stays. An order with no client cannot be an adviser's: only the back office opens one,
  on a client group (`createInstitutional`).
  The last head is refused (409 `last_firm_head`), and so is a demo profile (409
  `demo_profile`): the profiles stay so that each visitor can play the demonstration again.
  An account left with no firm is disabled and its sessions end.
- **« Choisir son conseiller »** sets a referent on the firm's holders that have none, by the
  same checks.
  The seed holds one such client, Solène Marquèze, with the timeline line that dates « Sans
  référent depuis » (18/11/2026, the system's: the adviser who left is not seeded): the seed's only timeline row, chained
  after the register's opening line on a reset (coordinator, 1 December).
- **Deferred**: « Facturation » and « Attestations annuelles » (D2 v144) come with lot 8 (#148),
  with the remuneration they rest on; the tabs « Rémunération » and « Personnalisation » open
  « Bientôt » until their tickets.

## Reasons

- An invitation kind of its own keeps the firm and the role on the row the token opens: the
  person accepting gets exactly what the head chose, and an invitation is never read as
  another audience's.
- Reassigning before removing leaves no client without an adviser, which the design asks
  (« Retirer du cabinet » stays off until each household has a referent).
- Refusing a demo profile's removal follows the account settings ADR's guard: a profile shared
  by every visitor is not one visitor's to close.

## How it is held

- `apps/core/src/domain/firm/firm.db.test.ts`: the reads by role, the mentions and their
  refusals, the invitation's e-mail and refusals, the account born at the code (never an
  investor, never without the token, never at another address), the acceptance taken once,
  resend and revoke, the removal's refusals (demo profile, last head, an adviser), the full
  removal (households and orders moved, the account disabled, its sessions ended), the open
  orders of another referred client swept, each moved order's trail, a member of two firms
  leaving one (the other firm's order, account and sessions untouched), the households read
  refused to an adviser, the CHECK on an invitation's firm and role, a second head's invitation closed after her removal,
  a closed account and another firm's adviser refused alike, a second open invitation refused, and
  « Choisir son conseiller » with the head-only list and its dates from the timeline (the
  seed's client of 18/11 among them); a referent-less client's open order given to the head who
  removes, then following the adviser chosen, staff's and another member's parts kept (#347).
- `apps/partner/src/app/(parcours)/souscriptions/[id]/attestation/page.dom.test.tsx`: the firm's
  legal line and status on PAR-32's attestation (#346).
- `apps/core/src/email/compose.test.ts`: E4 of the partner portal, its names and role, its link
  to the partner portal only, masked in the preview.
- `packages/portal/src/routes.test.ts`: the link's cookie, the code asked with the token, the
  first session joining the firm. `packages/portal/src/server.test.tsx`: the footer's line.
- `apps/partner/src/components/firm.dom.test.tsx`: « Retirer » off with its reason, the removal
  held until each household has a referent, the confirmation of a removal with nothing to move,
  the last head's dialog, an invitation cancelled after its confirmation, the adviser's view,
  a member whose only client is a company, the dated foot and « Sans référent depuis ».
- `apps/core/src/domain/seed/seed.db.test.ts`, `apps/core/src/domain/demo/demo.db.test.ts`: the
  seed's client with no referent, and its timeline line chained after a reset's opening one.
