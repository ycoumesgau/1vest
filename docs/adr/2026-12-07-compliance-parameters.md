# BO-94 « Conformité »: the bounds of the review and screening periods

Status: accepted (2026-12-07). Bounds of house parameters under the owner's delegation of 30
November 2026 (the sessions' to decide), and the owner's rule of 2 December 2026 that the demo
follows the real regulation. Issue #574 (lot 9); D3 v172 `BO-94-parametres`, v189 its edits, v190 the bounds.

## Context

BO-94's family « Conformité » lets an administrator change the years between two reviews of a
file, per vigilance level (`compliance.review_period_years`), and the days before an approved
file is screened again (`compliance.rescreen_days`). D3 v189 drew the fields and their errors,
with bounds of 1 to 10 years and 1 to 365 days, proposed by the design. Foundations 8.4 [D] gives the periods' basis:
one year for enhanced vigilance and five at most for the others (Regulation (EU) 2024/1624,
art. 26(2), applicable 10 July 2027; CSSF Regulation 12-02 art. 35), three for standard as a
house convention. A screen that let an administrator save a ten-year review would show a
practice the regulation forbids.

## Decision

- **Review periods**: enhanced exactly 1 year; standard and simplified 1 to 5 years; and in
  order, enhanced ≤ standard ≤ simplified (equal periods allowed). `core` refuses any other
  value (`parameterCheck`: `years_within_aml_regulation`, `enhanced_standard_simplified_in_order`);
  the page says the same before sending, each field its own error, the source named:
  « Saisissez 1 an : le règlement (UE) 2024/1624 veut une revue renforcée au moins chaque
  année. », « Saisissez un nombre d'années entre 1 et 5 : … au moins tous les cinq ans. ».
  `REVIEW_YEARS_MAX` holds the caps, once in `core` and once in the back office.
- **Rescreen**: 1 to 365 days, as drawn; the regulation sets no period for screening again.
- **The seed's values** are checked by the same function (`seed.db.test.ts`). The grid, the
  countries and the rescreen days are now seeded rows: a later change of a default in the code
  (the EU's list in `@1vest/places` above all) reaches a seeded database only at its next
  reset, or by BO-94.
- **Who changes them**: the page is the administrator's; `core` also lets compliance change the
  `compliance.*` keys (`parameter.manage`, investor PRD 10.2).
- **A panel saves only what it changed**, over what `core` holds at that moment (the durations,
  the countries, the sectors at risk), and nothing when nothing changed; the grid sends one factor
  over the grid as held.
- D3 v190 draws these bounds and texts (`BO-94-conformite-etats`, state 6), in place of v189's
  « 1 à 10 ans ».

## Reasons

The owner's rule of 2 December 2026: the demo reflects the regulation and the practice an
operator would recognise. The regulation's caps are the only source; three years for standard
stays the seed's default, a house convention under the cap.

## How it is held

`apps/core/src/domain/parameters/checks.test.ts` (each cap and the order, each seen red by
moving its bound), `apps/backoffice/src/lib/compliance-params.test.ts` (the page's errors and
their keys), `tests/structure/review-years.test.ts` (the back office's caps are `core`'s),
`conformite/actions.test.ts` (what each panel sends, and nothing unchanged), and
`apps/core/src/domain/seed/seed.db.test.ts` (the seed passes the check).
