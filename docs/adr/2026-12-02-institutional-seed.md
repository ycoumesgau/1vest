# The seed's institutional fund: Direct Lending VIII as Groupe Montclar holds it

Status: accepted (2026-12-02). Simulated NAVs on VDL VIII are the owner's answer of 2 December
2026 (« Oui, VL simulées marquées », on the card « Donner des valeurs de part simulées à Direct
Lending VIII, fonds institutionnel simulé ? »). The rest is the session's. Lot 6 (#573, step 2a).

## Context

D1 v236 `Groupe` and `Engagements` (INV-70, INV-24) draw SC Montclar Patrimoine, of Groupe
Montclar, as an LP of Direct Lending VIII, with its figures « au 30/09/2026 »: committed
3 000 000 €, called 1 350 000 €, distributed 27 000 €, residual value 1 412 000 €, DPI 0,02x, RVPI
1,05x, TVPI 1,07x, IRR 8,3 %. Foundations 4.4 [D] computes the residual value as units held × the
last NAV, at the date of that NAV, with the flows up to it. VDL VIII publishes no NAV the demo
can read, and `data/funds.json` marks it `simulated` (foundations 14: « Institutional funds are
simulated »). Calls wrote no units: no commitment had a residual value.

## Decision

- **NAVs.** Class I has seven quarterly NAVs of the seed's, source `simulated`, from 99 to
  105,999998; the last is the quarter end at least 60 days before the day the seed runs (D1: the
  NAV of 30/09/2026 on 16/12/2026). Each screen that shows them marks them (the owner's answer),
  from #573's step 2b. They are kept by their rank, not their day, as the seed keeps its rows.
- **The past, dated from the last NAV** (L), as D1 dates it from 30/09/2026: tranches of 20, 15
  and 10 % paid at L-447, L-226 and L-77; a distribution received at L-15, 2,026912 € per unit
  (27 000,00 € to the SC), each payment sent by the middle office with its timeline line; the
  annual assembly held at L-104. **The future**, from the day the seed runs as every coming
  event, from D1's day (16/12/2026): tranche 4 (10 %, D1 `EcheanceAppel` and D3 v162 BO-82,
  #598), announced at -64, confirmed by its notice at -21, due at +2, not paid; an assembly
  (+36); a distribution announced without its amount (+44).
- **Units.** A seeded paid call's operation carries the units its amount buys at the class's NAV
  in force on its day (the latest on or before it), rounded down as an order's (`unitsFor`,
  foundations 6.1); the seed writes the positions from them. A class with no NAV issues none.
  A call paid live from BO-80 issues its units by the same rule, and BO-62 keeps a NAV a call
  used (#596, `2026-12-01-fund-events.md`, « Paying »).
- **The SC** commits 3 000 000 €, as D1 draws it, below class I's simulated minimum
  (5 000 000 €, the seed's data): a commitment is 1vest's, entered by sales.

So the SC holds 13 320,755 units, worth 1 412 000,00 € at the last NAV, and its figures are D1's
to the euro on any day the seed runs.

## Reasons

- Dating the past from the last NAV keeps 4.4's figures fixed: flows after the NAV would not
  count, and a NAV after the flows would move them.
- One rounding for every unit issued (an order's, down) keeps the ledger and the positions equal.
- A distribution on a debt fund is its income, as D1 draws it; the seed's check allows it on
  VDL VIII by name, not on every institutional fund.

## Consequences

- A seeded database keeps the rows it holds: the new history reaches the deployed demo through
  BO-94's reset only.
- The operation keeps the NAV's value, not its row: BO-62 refuses a correction of a NAV when a
  paid call of the class, on or after its day, holds its value; two NAVs of one value keep both.
  The core track's answer on #596 asked for a `navId` too; `operation` has none, and a column is a
  migration not granted to #573 (#572 holds 0040). Decided on #596 (2 December 2026): the value,
  as it never lets a NAV a call used be corrected; an id, if wanted later, is one nullable column.

## How it is held

- `domain/institutional/montclar.db.test.ts`: the SC's units, figures and operations at the last
  NAV; the grants of Hugues Montclar and Nadège Fournel; the SC's SIREN fails its check digit;
  the SC read by its team, no other LP's.
- `domain/seed/seed.db.test.ts`: each seeded call's units at the NAV in force, rounded down; a
  distribution only on a fund in liquidation or on VDL VIII.
- `domain/events/calendar.db.test.ts`: a call paid live issues its units at the NAV in force, not
  one dated after; a holder's first position is born of it; the figures at the last NAV do not
  move; BO-62 then refuses that NAV and the one seeded tranche 3 bought at, not a NAV no call
  bought at (two quarters before the last).
- `domain/reads/screens.db.test.ts`: a `simulated` NAV only on an institutional class of a
  simulated fund, never on a retail one (VYC, VYO), as the core track asked on #601.
