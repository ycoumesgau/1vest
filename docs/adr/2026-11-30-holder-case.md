# A direct order its holder may not make online

Status: accepted (2026-11-30) by the core session of lot 2 (#210), API shapes the owner leaves
to it (30 November 2026, 12:46 UTC), asked by the investor portal's session (#211). It amends
`2026-11-26-domain-api.md` (one refusal, one field of the order's read). No schema change.

## Context

Investor PRD 10, section 5: a United States person (`tax.us_person`), « the status is stored,
the order is not offered »; foundations, section 15, leaves US persons out. D1 v214 (INV-45): an
account outside the EU and the EEA cannot go on online either. The file raises both as warnings
(`files/fields.ts`, `us_person` and `outside_eea`), and nothing refused the order's writes: a
portal that skipped its own rail could take an amount, the declarations and a signature.

## Decision

- **The cases** (`subscriptions/holder-case.ts`): `us_person` (a US nationality, a US tax
  residence, or « Oui » to US person), `outside_eea` (the file's IBAN outside the EU and the
  EEA), read from the current blocks of the holder's current file by `checkBlock` itself, so
  the file and the order never disagree. A block she saved and compliance has not validated
  yet counts, as it does for the file's warnings.
- **Her online writes are held** on a retail order, direct or advised (D1 6.107 and 6.108:
  « avec votre conseiller ou avec notre équipe »): another amount, the declarations, « Valider »
  (`complete`), the signature's code and the signature itself (Face ID asks no code), with
  `409 { error: 'holder_case', case }`, the first case in the order above. Her order is still
  started and kept (6.108: « Votre choix du fonds reste enregistré : rien n'est perdu »), and
  what is not its terms (the same amount sent with the form, the method, the KID opened) is
  still written. `complete` and `sign` leave her order's actions.
- **The adviser and the middle office still write it**: the order « est traitée avec notre
  équipe » (6.107; 7.4, rule 1). A mandate's code after the signature is not held: the order
  was signed before the case.
- **`GET subscriptions/{id}`** carries `blockedBy: ('us_person' | 'outside_eea')[]` for an
  investor session that reads the holder's file (`file.read`, her own; never a viewer), empty
  on an order that ended; the field is left out for any other session, staff included, who
  read the file through its own screens.

## Reasons

- Rights live on the server (rule 6): the portal's rail after INV-48 is not enough.
- One reading of the file (`checkBlock`) for the warning and the refusal.
- A US status or a foreign account is a fact of the file: it goes only where the file goes.

## How it is held

- `apps/core/src/domain/subscriptions/holder-case.db.test.ts`: each of her writes refused once
  her file says she is a US person, on a direct and an advised order, a new order still kept,
  the same amount and the method still written, the middle office still writing; `complete`
  not offered; each case from its block (nationality, tax residence, « Oui », the IBAN), in
  order, a superseded block no more; an ended order; a viewer and staff read no `blockedBy`.
- `apps/core/src/api/answer.test.ts`: the 409's body.
