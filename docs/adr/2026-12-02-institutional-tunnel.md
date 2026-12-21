# The institutional tunnel: its phases, its commitment and the signing condition

Status: accepted (2026-12-02). The product rules are the owner's: the light tunnel of five phases
(26 November 2026, investor PRD 10.1 « The shape of one subscription »), the signatures opening
once the file is approved **and** the commitment complete (26 November 2026, #66), the five
sentences of a locked phase (27 November 2026). The route, the fields and the codes are the
session's, under the owner's rule of 30 November 2026. Lot 6 (#573, step 1).

## Context

An institutional subscription moves through `invited`, `vehicle_selected`, `kyb_in_progress`,
`compliance_approved`, `signed` and `commitment_confirmed` (foundations 6.2). The tunnel shows
five phases on every screen (D1 `Vehicule`, `DossierEntite`, `SignaturesEntite`), each done,
current, open, locked with its reason, or waiting on 1vest, and under them one line on what the
reader is expected to do (« À vous : 1 pièce à remplacer, 1 pièce à fournir, 1 lien à valider »)
or who must act. Phase 3, the commitment (INV-67), may be filled while the entity file is in
review; phase 4 opens only once both are done. Before this decision `core` let a signatory sign
from `compliance_approved` with no condition on the commitment (#66).

## Decision

Amends the domain API (`2026-11-26-domain-api.md`) with one read and one write; that file's
list is not extended, every branch appends to it.

- **The commitment** is complete when the order has its class and amount, the fund's documents
  asked were opened, and INV-67's six groups of declarations are accepted at the current version
  of their text: `risks`, `documents`, `capital_calls`, `tax`, `source_of_funds`,
  `investor_category` (the PRD's « risks and term; documents; capital calls; tax; source of
  funds; investor category », the list D1 `SignaturesEntite` prints).
  `INSTITUTIONAL_DECLARATIONS_VERSION` is their version; a new text asks for them again; the texts
  come with INV-67's design (#582). `commitmentMissing` (`domain/institutional/commitment.ts`)
  lists what is missing, in that order (`share_class`, `amount`, `opened:regulation`,
  `opened:kid`, `declaration:<group>`).
- **The fund's documents (INV-67 `commitment.documents_opened`)**: `POST /v1/investor/
  subscriptions/{id}/fund-documents` `{ category: 'regulation' | 'kid', version }` records one
  opening (its version, time and person) in the order's answers (`fundDocumentsOpened`), each
  document on its own; opening again records the newer one. The rules are always asked; the KID
  unless the entity is a professional client (MiFID, `holder.mifid_category`). A person of the
  team who prepares or signs, never on behalf, never the staff; from `vehicle_selected` to
  `compliance_approved` (409 `wrong_status` before the vehicle). The retail `openKid` is not used.
- **Who accepts the declarations**: whoever prepares or signs the order, never on behalf. One
  acceptance of each group at the current version, by whoever prepares the commitment « au nom
  de l'entité », completes it (phase 3); the signatories confirm the declarations by signing and
  accept nothing themselves (D1 v248; #721 point 22, 8 December 2026, at the coordinator's
  request; D1 v269 `SignaturesEntite`'s « acceptées par vous » for a co-signatory yields to v248).
  Acceptances are kept per person: one's never replaces another's. « Documents » needs the
  documents asked opened (400 `{ documents: 'not_opened' }`). A retail group is unknown on an
  institutional order, and the reverse; each channel keeps its own version.
- **The signing condition (#66)**: while the commitment is incomplete, `requestSignatureCode`
  sends no code, `sign_institutional` signs nothing and `record_offline_signature` records no
  paper signature; they answer 409 `{ error: 'gate', gate: 'commitment' }`. The commitment
  complete, a signatory who has not accepted the declarations themself gets 409 `gate:
  'declarations'` no longer exists (#721 point 22). The status and its label « À signer » do not
  change.
- **The tunnel's read**: `GET /v1/{audience}/subscriptions/{id}/tunnel`, investor and back office,
  404 to anyone who does not read the subscription and for a retail order. It answers the fund,
  the entity once chosen, the five phases in order (`vehicle`, `entity_file`, `commitment`,
  `signatures`, `acceptance`) with their state (`done`, `current`, `open`, `locked`, `waiting`)
  and, when locked, the reason (`vehicle`, `file_approval`, `commitment`, `signatures`, the five
  sentences of 10.1), the phase « Reprendre » opens, the commitment's missing items, the line
  `expected` (`you` with the reader's counts; `colleague` with names; `onevest` with the team,
  `sales`, `compliance` or `middle_office`, and since when; `none`), and, to the investor only,
  « Votre contact 1vest » (the group's owner, as `getHolder` reads it, #471). Once signed, the
  commitment phase is done whatever a newer text asks: what was signed stands.
- **The commitment's reads** (#721 point 20, 8 December 2026): `shareClass { id, code, name,
  professionalOnly }` (`name` null: core holds no published label); `commitment.can { fill,
  sign, frozen }` (`subscription.fill` and `subscription.sign` in the investor audience; `frozen`
  once a signature row exists or the order is signed); `commitment.category` (`retail` or
  `professional`, the one behind `kidRequiredOf`); `commitment.sourceOfFunds { origins,
  enteredBy }` from the entity file's `wealth_and_source_of_funds` block, to whoever may fill or
  sign or is allowed `file.read` on the entity's file, the key left out otherwise. Once a
  signature is given, `acceptDeclarations` answers 409 `gate: 'signatures'`, as the amount does.
- **INV-68's summary** (#721 point 21): `GET /v1/{audience}/subscriptions/{id}/signatories`, to
  whoever reads the order (404 otherwise): the rule as `signaturesOf` counts it, each signatory
  (`signed`, `to_sign`, `not_open`, `not_needed`; method; office code; civility), a paper
  signature apart (`paper`, it names no one), the
  commitment's summary, the signed form and phase 5's dates. The entity file's summary goes only
  to a session allowed `file.read` (never a viewer, as `2026-12-02-group-reads.md`).
  `fileSummary.people.origin` (#721 point 25.3): `document`, with who dropped the documents the
  links to persons were read from; `register` when the officers alone came from the register;
  else `person` with no name, since INV-64's people are not written through core yet.
- **An entity's source of funds** (#721 point 25.1): INV-66's six origins as codes,
  `ENTITY_FUND_ORIGINS` (`files/fields.ts`), checked when an entity's
  `wealth_and_source_of_funds` block is saved (distinct codes, a precision of 500 characters
  at most); the tunnel reads known codes only.
- **A restricted entity file** (#721 point 25.2): the signature it refuses (`file_restricted`)
  is not offered: `commitment.can.sign` false, and phase 4's `expected` names nobody
  (`party: 'none'`) until the update lifts the restriction.
- **An amount 1vest pre-filled, confirmed** (#721 point 25.6): the team sending the same amount
  again writes `subscription.amount_confirmed` (`after: { amount }`) while no line of the team
  is on the amount yet and the order's initiator is not of the investor audience (BO-23,
  Salesforce, the seed; the rule the Salesforce connector reads);
  otherwise the same amount is a no-op. Same rights, class checks and freeze as a change; sales
  is not told, nothing changed. INV-68's « confirmé par » reads the last `amount_set` or
  `amount_confirmed`.
- **Who administers the team** (#721 point 8): `administrators`, `{ name, civility, you }[]`, to a
  member of the order's group only (a grant in force on the group or one of its entities): the
  group's `team_admin` grants in force, by grant date oldest first, one entry per person, `you`
  for the reader; names only. The key is left out for an outside adviser (one subscription) and
  the back office; an empty list means the team has none.
- **The line**: in phase 2, the requirements of the entity's file and of the order addressed to
  the reader, or to no one when the reader may prepare (`toProvide`: requested or expired;
  `toReplace`: refused), and the graph's links still proposed in the entity's chain
  (`linksToValidate`, for a preparer); the commitment's items the team holds once the file is
  approved, or when the file holds nothing for the reader. The class and the amount are
  1vest's (Salesforce or BO-23): never asked of the team; the line names `onevest` `sales`
  while only they are missing. In phase 4, the documents they have not read to their end
  (`toRead`) and their signature. Nothing for the
  reader: the colleagues who hold an item of the file, by name (its addressees, the team's
  preparers for an item no one holds); else compliance while it reviews the file; else the
  team's preparers, or in phase 4 the signatories still to sign. Names come from the grants in
  force (`clientUsers`).

## Reasons

- The phases are computed from the status and the commitment only, so the bar, INV-10's card and
  BO-22 cannot disagree; the portal prints, it does not derive.
- INV-67 opens two documents, each « opened and timestamped », by whoever prepares; INV-51's
  `kidOpenedAt` holds one, for the retail client. A key of the order's answers holds both
  without a column.
- A version of their own for INV-67's texts keeps a change of INV-53's wording from asking an LP
  again, and the reverse.
- The preparer's acceptance, for the entity, is what lets the commitment be complete before the
  signatures open (#66), when a preparer does not sign; a second acceptance per signatory had no
  screen where a co-signatory could give it (#721 point 22).
- An entity's origins are codes, so each portal words them and the tunnel never prints a value
  it does not know; an unknown one answers `unknown_choice`, as a person's choices do.
- A restricted file refuses the signature at the act already: offering it, or naming signatories
  to wait for, would promise what the act refuses (#721 point 25.2).
- A link to a person keeps no author in core; the document it was read from does, so its
  dropper is who « entered » it (#721 point 25.3).

## How it is held

- `domain/subscriptions/institutional.db.test.ts`: a signatory at `compliance_approved` with the
  commitment incomplete gets no code (409 `commitment`); with a code in hand and one declaration
  at an older version, the act refuses (409 `commitment`); the second signatory, who accepted
  nothing, is held only by the documents to read, and signs; « documents » before the rules are opened is refused.
- `domain/subscriptions/service.db.test.ts`: a retail order refuses INV-67's groups and keeps the
  retail version.
- `domain/institutional/tunnel.test.ts`: the phases for each status, signatures locked by the
  commitment once the file is approved, the commitment done once signed.
- `domain/institutional/tunnel.db.test.ts`: the read through a whole subscription, the reader's
  line at each phase (the items of the file, its addressees by name, the links to validate,
  compliance, the signatory left after one signature, the amount awaited from 1vest), the
  contact to the investor only, the administrators to a member of the group only, 404 for a
  retail order, an outsider and another audience; the fund documents refused before the
  vehicle, to the staff, for an unknown document; a paper signature refused while the
  commitment is incomplete.
- `domain/institutional/entity-reads.db.test.ts`: an entity's origins (unknown, not a list, kept
  once, 500 characters, read back); the people's origin, `document`, `person`, `register`.
- `domain/institutional/tunnel.db.test.ts` also: a restricted entity file in phase 4.
- The pull request names the mutation that turned each of these red.
