# A client group's read: its entities, its figures by entity and fund, its spreadsheet

Status: accepted (2026-12-02), but « Appelé » and a call paid before its class's first NAV,
which are open (below). The route, the query, the fields and the codes are the session's, under
the owner's rule of 30 November 2026 (the shape of routes, fields and contracts is decided
without him). Screens INV-70 « Vue du groupe », INV-24 « Engagements », INV-10 institutional
« Portefeuille du groupe » (D1 v236 `Groupe`, `Engagements`, `AccueilInstit`); foundations 4.4.
Lot 6 (#573, step 2b).

## Context

An LP team reads the complete view of foundations 4.4 (« Three views »): by fund, by entity and
for the group, with a spreadsheet; a user whose right covers one subscription only sees none of
its figures (the same bullet's last sentence). The figures of 4.4 already exist by position (`reads/positions.ts`); the group
needs them by entity and fund, by entity and for the group, with the entities' facts, the
commitments not yet confirmed, and a spreadsheet of the same table.

## Decision

- **Route**: `GET /v1/investor/client-groups/{id}`, computed on read, nothing stored
  (`domain/institutional/group.ts`). Query: `holder` and `fund` (UUIDs) filter the figures, not
  the entities; `format=xlsx` answers the spreadsheet, `locale=en` in English. Answers: 404 for an
  id that is not a client group or that the session reaches no entity of, for the back office and
  for a firm; 400 for a filter that is not a UUID, a `holder` outside what the session reads, or
  a `format` other than `xlsx`.
- **Who reads what**: the entities are those `holderScope` gives the session in the group (a
  grant on the group: all; on an entity: that one). A grant on one subscription reaches none, so
  404 (4.4, « Three views », last sentence). The read adds no grant and reuses `holderScope`,
  `authorize` and `listPositions` as they are; the file's status and dates need one named right,
  `file.status` (below, #643). The back office reads another answer on the same route (below).
- **An entity**: name, legal form, company number (a SIREN's nine digits are printed « SIREN
  (fictif) »: every entity is invented, rule 9), city; its current file's status and dates, to a
  session `authorize` allows `file.status` (the core track's answer on #643: a right of the
  policy, held by the team administrator, who has no `file.read` but whose « Dossier » line D1
  draws, and by every role that holds `file.read`; never by a viewer), nothing of the file
  itself, an approval date only once approved; commitments confirmed; commitments
  not yet confirmed, in three states (D1 v257 `GroupeEngagementEtats`, #644): `to_complete` from
  approval while the commitment lacks anything the signing gate asks (`commitmentMissing`: its
  class, its amount, a fund document opened, a group of declarations; nobody can sign yet), with
  the number of documents and of groups it lacks and whether its class and its amount are still
  to set (D1 v258 `GroupeEngagementCas`: « part et montant à confirmer »; an amount not set is
  null, so that none is written or counted); `to_sign` once complete; `to_accept` once signed;
  each with the signatures needed, done, the reader's, whether the reader is still to sign, the
  other names left (the reader aside: « Votre signature et celle d'Aurélie Montclar sont
  attendues », v258), the last one's date and who gave it (« signé par vous le … », none for a
  form on paper). Before the order is signed a signature counts while its signatory's right is in force,
  as the gate counts it; once signed, the gate has passed and every signature stays counted;
  value;
  whether units are held; the people a right in
  force reaches it by (on the group, on it, on one of its orders; a disabled user counts none).
- **Figures** (4.4): each entity and fund is a line taken at the date of its class's last NAV,
  with the flows up to that date, as `listPositions` takes them; amounts are added level by level,
  ratios computed again from the sums, the net IRR on the dated flows of the level. Euros only, a
  line in another currency is left out: adding amounts of two currencies gives no figure, every
  fund of the demo is in euros, and the positions' totals are in euros too; a fund in another
  currency would need its own total, and none exists yet. Each line carries `simulated` when its NAV's source is
  `simulated` (rule 9), and the view when any line does. Each line also counts the calls its
  « Appelé » holds and the distributions its « Distribué » holds (`calls`, `distributions`), for
  INV-21 of one entity's line (D1 v257 `PositionInstit`: « 45 % de l'engagement, 3 appels
  payés », « 1 distribution reçue »), which shows the line as the group's read gives it.
- **« Appelé »** (open): the calls of a line up to the date of its last NAV; all of them while
  its class has no NAV. « Non appelé » is the commitment less it on each line, never below zero,
  and added up level by level as the amounts are.
- **A call paid before its class's first NAV** (open) issues no unit and opens no position
  (#596): it counts as called and as paid in, and as money out among the flows, with no value
  until a NAV.
- **A value not communicated** (D1 v257 `GroupeSansValeur`, #647) is no value, never 0: a line
  has one once each of its classes has a NAV, else `value` is null and `unvalued` names its fund.
  A level's value is the sum of its lines that have one, null when none has, and `unvalued` names
  the funds left out (« 1 412 000 €, sans 1vest Scale-up Fund IV »); its RVPI, TVPI and net IRR
  are null until every fund's is communicated; DPI does not depend on a value. `today`, the day of
  the read, dates the sums of a line with no value (« sommes au …, valeurs au … »). The
  spreadsheet leaves the cell empty and writes the same basis under the table.
- **The spreadsheet**: one sheet, its columns those of the table (entity, fund, committed,
  called, uncalled, distributed, value, DPI, RVPI, TVPI, net IRR in percent, the date of the
  figures), a line per entity and fund, the entity's total, the group's total, with the page's
  filters applied; under it, as D1 prints under the table, the basis of the figures and their dates,
  « à date », the past-performance line (brand guide R2) and the mark of simulated NAVs. Keys in
  `packages/i18n/src/investor-group.ts`.
- **The history** (D1 v286 « Valeur des parts et montants payés », #721 point 23, 8 December
  2026): `history: [{ date, value, paidNet }]`, minor units, for the lines the filters keep, at
  each quarter end from the last one before their first flow and at the latest NAV date of a
  line with a value (else the day of the read). `value`: units held that day × the last NAV on
  or before it, for the lines with a value; `paidNet`: subscriptions with their fee and calls
  paid in, less distributions and redemptions received, to that day (`institutional/history.ts`).
- **The menu's count** (#721 point 23): for an LP team (a grant on a client group), each call its
  calendar shows `to_pay` counts under `commitments`, kind `capital_call.to_pay`, `todo`, `block`
  once its due day (Paris) is past. Core has no vote model: no vote is counted.

- **The back office's group** (BO-32 « Fiche groupe », D3 v174 and v226, 15 December 2026):
  `GET /v1/backoffice/client-groups` lists the groups (BO-30) and
  `GET /v1/backoffice/client-groups/{id}` answers the record, not the figures above: the group's
  head (its 1vest contact, its team administrators, the counts), its entities with their file's
  status, and its Salesforce account (`domain/institutional/group-record.ts`), to every staff
  role, as BO-30's list. `GET …/{id}/history` answers the group's lines of the register
  (`group-history.ts`): the team's changes, the entities' and the orders' steps, Salesforce's
  lines; the decisions on powers to compliance only, as the file's own lines. `GET …/{id}/team`
  answers the team as INV-72 reads it, with what only 1vest reads: each person's powers as
  compliance decided them, the accesses revoked with their reason, every address masked outside
  the demo mailbox (#160). The investor's and a firm's sessions still get 404 on these answers.

## Open

« Appelé » at the last NAV is a product reading of 4.4 [P]: asked on #573 with a recommendation.
INV-25 shows `commitment.calledAmount`, raised when a call is paid: between a paid call and the
next NAV, the two screens print two called amounts. Until the owner answers, the rule above holds.
A call paid before the first NAV, the other point asked there, is now drawn: D1 v257
`GroupeSansValeur` gives the fund no value (« Non communiquée », never estimated) and makes the
level's RVPI, TVPI and net IRR wait for it, so the ratios no longer fall, and a value at cost
(option B) is ruled out.

## Reasons

- Taking every figure at the last NAV keeps called, paid in and the multiples on the same day, as
  4.4 says of the figures; the alternative (called as of today) puts a call into « Appelé » that
  the paid-in amount and the value do not yet hold.
- A paid call is paid in by 4.4's definition (« Subscriptions and capital calls paid »); giving
  it a value before a NAV would be a value invented.
- Reusing the access functions keeps one place that decides who reads a holder; the read decides
  no new right.

## How it is held

`apps/core/src/domain/institutional/group.db.test.ts` (full level): D1's figures for SC Montclar
Patrimoine at every level, a call and a distribution after the NAV, a paid call with no NAV, an
entry fee and a redemption, the filters, the spreadsheet read back in French and English, who
reads the group (404 for another team, a firm, the back office on this read, a subscription's reader), the
file by `file.status`, the three states of a commitment, an amount not yet set, the signatures
(a paper form's included, the reader's own and who signed last) and the people in force, a line
with no value (a class without a NAV, a call without a position) and the ratios that wait for it,
a commitment with nothing called (0, not none), the counts of calls and distributions, euros and
institutional orders only. `apps/core/src/api/
portal-foundation.db.test.ts`: the demo profile, and a format other than `xlsx` refused (400). `apps/core/src/api/routes.test.ts`
finds the route by itself for the anonymous list. The isolation matrix
(`access/isolation.db.test.ts`) holds `file.status` for every profile and the route's rows the
core track asked on #643: another team, a firm, the back office and a subscription's reader get
404; an entity's reader that entity only; the team administrator the status, not the file.
The back office's answers: `apps/core/src/domain/institutional/group-house.db.test.ts` (who
reads the record and the history, the powers kept to compliance, every address masked).
