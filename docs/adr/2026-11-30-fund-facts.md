# The funds' published facts in the fund reads

- Status: accepted (the owner, 30/11/2026, decision card on issue 238: « Oui, valeurs non publiées vides »).
  The card carried #238's contract; the differences built since are listed under « Since the card ».
- Issue: #238, asked by #211 for INV-30 and INV-31 (D1 v183)

## Decision

The fund reads (`GET /v1/{audience}/funds`, `GET /v1/{audience}/funds/{id}`) carry what INV-30
and INV-31 draw, in code, each value as a fund's published documents give it:

- on `app.fund`: `asset_class`, `texts` (`card`, `lead`, `strategy`, each `{ fr, en }`),
  `lock_up_years`, `valuation_frequency`, `redemption_frequency`, `redemption_cap_bp`,
  `redemptions_from`, `adviser_only`, `catalogue_rank`, `example_fields`, `video_url`;
  `risk_indicator` and
  `horizon_years` (the recommended holding period) filled;
- `app.share_class_fee`, one row per published fee of a class, with the document that publishes
  it; the published entry fee is also the class's `entry_fee_cap_bp`;
- `app.fund_sector`, the breakdown by sector a report prints; `fund_holding.position`, the
  line's rank in its report's table; `document.period_end` read for the reports the seed reads.

The fund reads add `holdings` and `sectors` (one fund), `dealing` (the next date orders are taken
into account, where a rule is set), `reservedClassCodes`, and `fees` on each class. Every change is
additive: `strategy` and `lockUp`, superseded, stay null until no portal reads them.

## Rules

- A value no published document gives is null, or has no row, and the screen does not show it
  (AGENTS.md rule 9). The exception is BO-61 and BO-62 (the owner, 30 November 2026): the back
  office changes any fact of a fund, a published one included, until BO-94's reset gives back the
  published values (`2026-11-30-fund-parameters.md`). `example_fields` names a demonstration value on a simulated fund only; the
  schema refuses it on a published fund, and the seed refuses an example fee on a published fund. The
  simulated institutional funds mark the asset class D1 gives them.
- `adviser_only` is a setting of this platform, as D1 draws it for VYO, not a fact of the fund.
  The write path enforces it: no draft from an investor session, and no direct order from the
  middle office, `400 { fields: { shareClassId: 'adviser_only' } }`; the adviser opens one when
  the distribution agreement of the client's firm covers the class (screen-reads ADR).
- The companies and sectors of a fund's latest report are part of the fund page (INV-31), which
  any session reads; the report itself stays with those who may open it (its `documentId` is
  null for any other session).
- A fund is an ELTIF when a document it publishes says so (each source in `fund-facts.json`):
  VYC by its page; 1vest Founders Club 3, an FCPR whose rules' cover and key information
  document say it; Qorval Founders Club and Founders Club 2, closed, by their rules or their key
  information document (issue #619). A fund's own documents win over a catalogue page. The seed
  presents no fund under a regime it does not have.
- `eltif_since` is the day an ELTIF's rules say it was approved as one; null when no document
  gives it (Founders Club 2, VYC). The read gives it only while `is_eltif` holds. A French fund approved as an
  ELTIF is written with both, the legal form then the label, « FCPR · ELTIF », dated under
  « Forme » when the day is known, and the type filters find it under both (D1 v254
  `FondsFormeEtats`, D2 v169 `PAR-40-formes`, issue #622); an ELTIF with no French form stays
  « ELTIF ».
- `video_url` is the Vimeo video BO-61 sets during a demonstration (`https://vimeo.com/{id}`, the schema refuses any
  other address). The read adds `video`
  (`provider`, `id`, `url`, `title`, `embedUrl`; `title` is BO-61's « Titre », null when none,
  `2026-11-30-fund-parameters.md`), null for a fund with none. The portal embeds
  Vimeo's player and keeps the design's poster before playback (the owner, 30/11/2026); the mark
  « Exemple de démonstration » laid in the video (foundations, section 14) stays as the owner
  decided until the owner says otherwise. `embedUrl` carries `dnt=1`, which asks the player not to
  track. Vimeo serves the video from outside the EU and receives the viewer's address and
  playback requests; nothing else of a user's is sent to it.
- The seed never rewrites a row that exists: a database seeded before this change gets the facts
  only through a reset (BO-94, or the seed script with `--reset`). Three migrations are the
  exception: 0017 (the rates), 0019 (a fund in liquidation) and 0041 (VFC 3, QFC and VFC 2 as
  ELTIFs, their access, two weeks and day of approval) write the seed's values, keyed by the seed's
  ids, and a test holds each to the seed (0041's compares the three funds' whole rows). 0019 writes
  only a fund still in liquidation, which is what keeps its CHECK from failing the build on a row
  whose status changed; 0041 writes each row once (`eltif_since` unset, or VFC 2 not yet an ELTIF),
  so a later back-office edit (BO-61) is not undone by a replay. None writes a timeline line: an
  order opened before it is judged as of the fund's new state, until BO-94's reset.

## Since the card

- The fees are a table, `share_class_fee`, each row citing its document; `feeDocumentId` on the
  class became `documentId` on each fee. A jsonb column on `share_class` would have needed a
  foreign key to `document`, circular in the seed's order.
- The refusal is `400`, the domain API's code for a field refused (`2026-11-26-domain-api.md`);
  the card said `422`.
- The asset class `growth` (Scale-up IV, Climate Transition) joins the five of the card.
- Added: `catalogue_rank` and `catalogueRank` (D1's order), `fund_holding.position` (the report's
  order, equal weights included), `video_url` and `video`, `reservedClassCodes`, the holdings'
  `amount` and `isCodeName`, `periodEnd` on a document, and `assetClass` in the positions read.
- Added (#622): `eltif_since` (migration 0041) and `eltifSince`, the day of approval as an ELTIF.

## A fund in liquidation (D2 v139, lot 3)

- `app.fund.liquidation`, a nullable jsonb column (migration 0019): where a fund in liquidation
  stands, as page 1 of its latest half-year report prints it: `asOf`, `since`,
  `regulatorApprovedOn`, `companiesLeft`, `estimatedValue`, `paidPerUnit`, `paidGross`, `payments`,
  `netAssets` (amounts in cents), `returnSinceOriginBp`, and `source` (the report's file). The
  schema refuses it on a fund whose status is neither `liquidation` nor `liquidated`. `since` and
  `regulatorApprovedOn` are null where the report prints no liquidation date. Qorval Patrimoine
  n°5's report dates its pre-liquidation (« dissolution », 20/07/2024, after the AMF's approval of
  17/07/2024) while the published fund file says « En liquidation »: the file chooses the page (D2's
  rule for the build), the report gives the values, and neither date is shown, since neither is a
  liquidation's (D2 v143).
- The fund reads add `liquidation`, the same values without `source`, null for any other fund.
  Additive.
- `seed/data/liquidation.json` holds the ten funds in liquidation whose report prints them in this
  form; Qorval Flexible Opportunities 1's report does not, and it has none. Migration 0019 gives
  the deployed database the same values, on rows still without them.
- The half-year report stays a document of the fund's holders and their advisers (foundations
  10): an adviser with no client in the fund reads the values, not the report.

## Sources

`apps/core/src/domain/seed/data/fund-facts.json` names its source per fund: its fund page, its
regulation and its management report. `seed/data/liquidation.json` names its source: page 1 of
each fund's half-year report.
