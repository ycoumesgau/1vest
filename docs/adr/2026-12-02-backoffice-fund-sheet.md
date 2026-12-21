# The back office's fund sheet: its read beside the fund, and the terms it writes (BO-61, BO-62)

Status: accepted (2 December 2026) by the session of « Terminer le P0 du back-office » (#572,
step 1), for the API shape, which the owner leaves to the sessions (rule of 30 November). It adds
to `2026-11-26-domain-api.md` (one route) and to `2026-11-30-fund-parameters.md` (three fields
of `PATCH funds/{id}`). Step 1b's columns are migration 0039 (#585, the fund-parameters ADR).

## Context

BO-61 « Fiche fonds » (D3 v152 `BO-61-fonds`, v145 `BO-61-part` and `BO-61-rachats-video`) and
BO-62 « Valeurs liquidatives » (D3 v145 `BO-62-vl`) read the fund as `GET funds/{id}` gives it,
and need beside it what that read does not carry: the tax option, the count of declaration
texts, each class's retrocession rule and what the session may change. The redemption terms
`core` stores (`redemption_frequency`, `redemption_cap_bp`, `redemptions_from`, issue 238) had
no write.

## Decision

- **`GET /v1/backoffice/funds/{id}/office`**, `apps/core/src/domain/reads/fund-office.ts`:
  `{ fundId, taxOption, declarationCount, retroRules[], poster, may: { fund, nav } }`.
  - `poster` (#585): the video's poster as BO-61 names it, `{ documentId, title, width, height,
    filedAt, filedBy }`, or null; its size is read from its `fund.document_filed` line.
  - `retroRules`: the rules of the fund's classes only, by class code, each with its base,
    unit, maximum, reduced rate, end and its source as published.
  - `may.fund` is `fund.manage` on the house (middle office, administrator); `may.nav` is
    `nav.manage` (middle office).
  - Staff with a role in force only: an investor, an adviser, a back-office session without a
    staff role, and an unknown fund get 404 alike.
- **`taxOption`** is written `proposed` or `not_proposed` (BO-61 « Option fiscale ») in the
  free-text column `fund.tax_option`; nothing reads it yet.
- **`PATCH /v1/backoffice/funds/{id}`** also takes `redemptionFrequency` (one of
  `fund_frequency`, or null), `redemptionCapBp` (1 to 10 000, or null) and `redemptionsFrom`
  (a day, or null). A cap without a frequency, as stored after the write, is refused
  `invalid.redemptionCapBp.no_frequency` (the check `fund_redemption_cap`). Rights and
  timeline as for the fund's other terms (`fund.manage`, `fund.updated`).
- **Screens by role** follow the screen inventory: BO-61 and its redemptions page to
  `fund.manage`, BO-62 to `nav.manage`; anyone else gets the portal's 404.
- **A save sends only what the user changed**: BO-61's form posts the values as it read them
  (`was`), and the page compares with those, never with a read made at submit time, so that a
  colleague's change since is not undone. The class is written before the fund's terms; a
  refusal of the terms leaves the class's change written and says the refusal.

## Consequences

- « Jour et heure », « Préavis », « Exécution » and « Délai de paiement », the poster, a fund
  document uploaded by the back office and the second look before publishing came with step 1b
  (#583, #584, #585). « Institutionnel » of « Canaux ouverts » is gone: who may subscribe a class is its fund's rules
  (`2026-12-02-share-class-eligibility.md`). Owed: the portals and the redemption run
  reading the new terms and the poster (#606), the states D3 does not draw (#605).
- BO-94's reset gives back the published values (`AGENTS.md` rule 9): a value added and a
  class changed are gone after it, which `fund-office.db.test.ts` holds.
