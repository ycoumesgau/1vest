# The 1vest contact of an LP team

Status: accepted (2026-12-01) by the core track, the technical shape of a contract the owner
leaves to the session (#288), asked by the fund-life workstream (#471, for #439). It amends
`2026-11-26-domain-api.md` (one field of the holder's read). No schema change.

## Context

D1 v236 `CalendrierInstit` and `EcheanceAppel`, v239 `EcheanceAppelRetard`, `EcheanceAppelPaye`
and `AideContactInstit` show an LP team « Votre contact 1vest »: a named person of investor
relations (Grégoire Aubertin-Lesueur, the seed's sales user), with an address and a phone. Nothing
in `core` named that person: the investor portal showed the generic investor relations card.
A client group already has an owner, `organisation.owner_user_id`, the sales user who edits it
(foundations 16, point 7), whom Salesforce acts as and whom an order of the group notifies at `signed`.

## Decision

- **The contact is the client group's owner.** `GET /v1/investor/holders/{id}` gains
  `onevestContact: { name, role, email, phone } | null`: for a holder of a client group, the owner's
  display name, the address and phone shown to clients (`contact_email`, `contact_phone`, as
  PAR-80's adviser card; the sign-in address when no contact address is set; no phone when none).
  Null for a holder of no group, or when the owner is missing, not a staff user, or disabled.
- **The investor audience only.** Staff and advisers read no such field; the back office reads
  the owner where it already does.
- **Its role is `investor_relations`.** The owner of a group is sales by definition, whom the
  frames call « Relations investisseurs »: a code, which the portal labels from its own key.
- **The seed** makes the sales user the owner of both LP groups, with the frames' address and
  phone, visibly fictitious (`exemple.fr`, `01 00 00 00 17`). Users are now inserted before the
  organisations, so that a group may name its owner. As an owner, the sales user is now also told
  when an order of these groups is signed, and is the user Salesforce acts as for them.

## Reasons

A second table of contacts would hold the same person twice; the owner already answers « who at
1vest looks after this group ». The contact's address and phone follow PAR-80's rule for what
a client is shown: the contact address when one is set, as the seed does for the sales user.

## How it is held

`apps/core/src/domain/reads/reads.db.test.ts` (« the 1vest contact of an LP team »: the owner,
none for a retail client, none for staff, none once the owner is disabled) and
`apps/core/src/domain/seed/seed.db.test.ts` (the seed loads, again and after a reset).
