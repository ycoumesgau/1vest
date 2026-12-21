# Who may subscribe a share class: the fund's rules, not the portals' audiences

Status: accepted (2026-12-02). The product owner chose the LP offer on #615 (« Toute part dont
l'entité est éligible »); the core track set the conditions of the change on #617 (the
migration, a code per refusal, the minimum's basis). The rest is this lot's, each point said in
its pull request.

## Context

A class carried `eligibility`, a subset of `retail`, `insurers` and `institutional`: the
catalogue's listing, read as the platform's audiences. A fund's rules say something
else. VCE 3's (art. 6.3, edition of 1 January 2026) open A to « tout investisseur », C to
insurers who are professional clients for unit-linked contracts, D to financial institutions
taking no recurring retrocession and to natural or legal persons, E to insurers with a lower
retrocession, L to insurers or a bank's clients through a securities account at that bank. A
fund's legal form adds its own floor: an FPS (RG AMF 423-27) takes a subscriber who is not a
professional client from 100 000 €, or from 30 000 € with conditions; a RAIF (law of 23 July
2016, art. 2), a well-informed investor's written declaration and 100 000 €. The LP tunnel
offered only classes tagged `institutional`, a channel of its own that no fund document names. VCE 3's
KIDs of 1 February 2026 (section 5), later, are wider on E and L: the seed follows them (#617). The rules' edition of 20 October 2026, in the seed, is not read yet (#619).

## Decision

- **A class** says which kinds of subscriber its rules open it to (`subscriber_kinds`, a
  non-empty subset of `natural_person`, `legal_person`, `insurer`, `financial_institution`,
  `management_team`), whether it is reserved to MiFID professional clients
  (`professional_only`), the holding routes it is tied to (`holding_routes`: `pure_registered`,
  `securities_account`, `unit_linked`, `lux_unit_linked`, `pea_pme`; empty is none), the
  retrocession its rules set (`retrocession_kind`: `standard`, `reduced`, `none`, or null), and
  where it was read (`eligibility_source`: the article, and the edition read where that edition
  is not among the fund's documents, as VCE 3's rules of 1 January 2026; the document itself
  is `eligibility_document_id`, below), whether it is never subscribed (`in_kind_only`), and a
  minimum in units for a class its
  rules subscribe in units (`minimum_units`, whole units; none is seeded, as no rule read gives
  one as the class's minimum). `eligibility` is dropped.
- **A fund** says who may subscribe it at all, from its legal form (`investor_access`: `retail`
  for an approved FCPR, FCPI or FIP; `eltif_retail` for an ELTIF; `professional_fps` for an FPS,
  the French SLPs among them; `well_informed_raif` for a RAIF; null where the documents read do
  not settle it).
- **The platform takes an order on a class** when it is not `in_kind_only`, one of its kinds subscribes here (a natural
  person, a legal person, an insurer: never a bank nor the management team) and its units may be
  held in pure registered form (`holding_routes` empty or naming `pure_registered`).
  `domain/funds/eligibility.ts` holds these predicates; nothing else decides them.
  BO-61's « Jamais proposée » (`BO-61-eligibilite-etats`) is a display rule, not one of these
  predicates: subscribers only the management team or financial institutions (D3 v163), or
  routes checked without the pure registered form (D3 v165, state 7, #656).
- **What a journey offers.** An LP team: any published class one of its group's entities may
  take (`anEntityTakes`: its kind, a class reserved to professional clients), in its catalogue,
  at its start and in line 2 before it chose its entity; else 400 `not_eligible` (#615, « Toute
  part dont l'entité est éligible »). An adviser's or a direct order: a class open to a natural
  person (`forRetailOrders`), the investors these journeys serve, their companies with them
  where the class takes legal persons; a class open to entities only (an FPS's or a RAIF's
  commitment) is an LP team's, started by BO-23, so a retail draft on it, and line 2 of such an
  order, is `not_eligible`. The retail catalogues show those classes but the ones reserved to
  professional clients (`forRetailJourneys`): a catalogue is the audience's, as no retail session
  is one holder; the order checks the holder.
- **An order is also held to its holder's legal conditions** (#617): at the draft, at
  `select_vehicle` and in line 2 of BO-21's check, each refusal with its own code (400,
  `fields`): a class the platform takes no order on, `not_on_the_platform`; a holder of a kind
  the class is not open to (a person is a natural person; an entity a legal person, and an
  insurer or a financial institution as its organisation is regulated), `holder_kind`; a class
  reserved to professional clients, for a holder who is not one, `professional_only`. At
  `select_vehicle` the amount is checked too, as `fill` does once the entity is known.
- **A class's minimum has a basis** (`minimum_basis`, #616, D3 v163): `initial`, the first
  subscription in the class (a holder of the class is no longer held to it); `cumulated`, the
  total subscribed in the fund with this order; null, each order (the minimum as it was before
  this decision). VCE 3's five classes are `initial` (art. 6.3, « montant minimum de
  souscription initiale »); VFO 3's A, C, E `cumulated`. **The fund's floor** (`accessFloor`, 10 000 000 cents for a client
  who is not professional on an FPS or a RAIF) applies to a first subscription in the fund. Both
  are checked at the draft, at `fill` and in line 1 (`amountRefusal`, on `subscriptions/held.ts`:
  the positions still holding units, and the ledger's subscriptions in the fund for the total, as
  a redemption lowers a position's cost; a redemption or a distribution is not subscribed): under the floor, `below_access_floor`; under the
  minimum on its basis, `below_minimum` (line 1: `below`). Line 1 met under the minimum says which
  basis let it through. A minimum in units is read at the class's last NAV published by the
  day of the check in Paris, as the core track set it on #617: the least amount that buys the
  units as `unitsFor` rounds them (units × NAV, rounded up to the cent; `minimumOf`,
  `minimumFor`), then checked on its basis as an amount (`cumulated`: the euros subscribed in
  the fund against units × this class's NAV); a class with no NAV yet takes no order, its
  nominal standing for no NAV (400 `minimum_unknown`; line 1 blocks, code `minimum_unknown`).
  Line 1 is recomputed at each read: a NAV published after the signature can move it. A
  fund whose access is null (the documents read do not settle it) has no floor. The FPS's other
  routes (30 000 € with conditions, a discretionary mandate) and the RAIF's written declaration
  are not built: proposed on #615, not decided.
- **The seed** keeps `funds.json` as the catalogue's listing (`kindsOfListing`: `retail` gives the
  natural and legal persons, `insurers` the insurer, `institutional` the legal person); a fund's
  rules, where read, win over it class by class (`seed/eligibility.ts`, `CLASS_RULES`: VCE 3's
  five classes, E and L from their KIDs; VFC 3's and VFO 3's, #619, #654). Migrations 0040,
  0044 and 0050 backfill a live database.
- **Other terms of the rules** (#654): `maximum_amount`, held on the minimum's basis for every
  holder (VFO 3 A: 249 999 € on the total subscribed, its orders signed not issued with it),
  `above_maximum` (line 1 too);
  `conditions_waived_for` (a subset of `aif`), holder kinds held to neither the minimum nor the
  distribution condition (VFC 3 E's « tout fonds d'investissement alternatif », an entity whose
  organisation is regulated as `aif`, still a legal person to the class's kinds; line 1
  `waived`); `no_distribution_fee`, no entry fee on an advised order (`no_distribution_fee`,
  line 8 too). A class whose `retrocession_kind` is `none` pays no firm, agreement or not.
  The class's read carries them; no route writes them yet.
- **What the back office writes** (`POST funds/{id}/share-classes`, `PATCH share-classes/{id}`):
  `subscriberKinds` (required on a new class), `professionalOnly`, `minimumBasis`,
  `minimumUnits`, `retrocessionKind`, `holdingRoutes` and `eligibilitySource` (the article, at
  most 200 characters), each refused out of its set; the class's read carries them, the fund's
  read its `investorAccess`. The fund's access is read only: D3 v163 shows it, from the legal
  form. BO-61 « Qui peut souscrire » (#616, D3 v163) writes them field by field;
  « Institutionnel » of « Canaux ouverts » is gone.
- **Where the conditions are read** (#616, D3 v163): `eligibilityDocumentId`, the fund's rules or
  one of its KIDs, not deleted (another document, 400 `not_the_funds`), written by the back
  office; and `eligibility_notes`, the document's words under each field (a field's name, as
  `minimum` or `noDistributionFee`: a quotation and its article), which no route writes (400 `unknown`): they come from the seed
  (VCE 3's A, C and D, art. 6.2 to 6.4 of the rules of 1 January 2026), set on a live database,
  with no timeline line, by migrations 0043, 0044 and 0050. A note by hand awaits a design. Both are read by the back office alone; the portals' read of a
  class leaves them out.
- **The KID reading** proposes `subscriberKinds` and `professionalOnly`, each with its page;
  « Ajouter une part » checks them, and says of the fields a KID never holds (the minimum's
  basis, the routes, the retrocession, the source) that they come from the rules. A minimum in
  units says « Tel que publié. » only.
- **Migration 0040 drops `eligibility` in the release that backfills it**, as the core track
  asked on #617 (condition 1), the one exception `2026-11-25-data-and-migrations.md` records. VCE 3's classes are rewritten without a
  timeline line, so an order opened before on C, D, E or L is held to the new rules; the seed
  opens none.

## Reasons

What a fund's documents say is what the platform must check, not the audiences its portals
were built for: an LP team's company may subscribe VCE 3's A as any legal person may, and a
retail client may not take C. Kinds of subscriber, a professional-only flag and holding routes
are the axes the rules read use; a fund-level access from the legal form carries the regulatory
floor without copying it on every class. The predicates live in one file so that a read, an
order and a check cannot disagree.

## How it is held

`domain/seed/seed.db.test.ts` (VCE 3's classes as art. 6.3 and the KIDs set them, each fund's access, the
LP-only classes on the simulated funds alone), `domain/subscriptions/checks.db.test.ts` (lines 1
and 2), `domain/subscriptions/eligibility.db.test.ts` (the holder against the class, the floor,
the minimum's basis, an entities-only class refused to a retail draft),
`domain/funds/funds.db.test.ts` (an LP order and catalogue need a published class one of the
group's entities may take; the fields the back office writes),
`domain/subscriptions/institutional.db.test.ts` (the entity and the amount at `select_vehicle`), `access/isolation.db.test.ts` (what
each session sees), `domain/reads/screens.db.test.ts`, `api/fund-documents.db.test.ts` (the KID
reading), `domain/funds/eligibility.test.ts` (the predicates, the amount on its basis),
`db/migration-0040.db.test.ts` (a database that held classes before it),
`db/migration-eligibility-notes.db.test.ts` (0043 on VCE 3's classes, once),
`db/migration-vfc3-vfo3-classes.db.test.ts` (0044, no other fund), `db/migration-ceiling-waivers.db.test.ts`
(0050), `remuneration/compute.test.ts` (no retrocession on `none`),
`db/migrations.db.test.ts` (replayed, no drift), and in the back office
`fonds/[id]/actions.test.ts`, `page.test.ts`, `add-class.dom.test.ts`, `lib/funds.test.ts` and `lib/checks.test.ts` (line 1's and
line 2's sentences).
