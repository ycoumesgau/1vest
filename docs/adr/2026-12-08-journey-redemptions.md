# A guided journey's redemptions: centralised at once, executed at a NAV typed for the demo

Status: accepted (2026-12-08, issue #824, journey J5 of `docs/prd/50-demo-guidance.md`). The
product decision is the owner's, 8 December 2026: a guided journey's redemption requests are
centralised at once and executed at a NAV entered for the demonstration, marked « Exemple de
démonstration »; the screens are D3 v206 `BO-83-parcours-etats`. The shape below is technical,
decided under the owner's delegation of 30 November 2026. Amends `2026-12-02-redemption-run.md`
(the dates, the NAV of an executed request, the execute route) and `2026-12-07-guided-journeys.md`
(one run per fund, day and visitor).

## Context

J5 « Demander un rachat » has the client ask a redemption of VCE 3, the middle office
centralise it and execute it, and the client see it in her history. The fund's calendar
centralises a request received in December at the end of January, then executes it at the NAV
that follows: a journey of eight minutes cannot wait for it, and the fund's published NAV of that
day does not exist yet (rule 9: no invented fund data).

## Decision

- **Which requests.** A day of the calendar whose requests this visitor sees are all the client's
  of a J5 run (`journey_run.journey = 'J5'`, `holder_id`) can be centralised before its date.
  One other request on that day, and the fund's calendar holds (`not_yet`). No other journey and
  no ordinary request is ever centralised early.
- **A run of its own.** `redemption_run.journey` marks it. It is born centralised, with no cap,
  and is outside the unique run of a fund, day and visitor (`redemption_run_fund_date_key`
  is partial, `WHERE NOT journey`): a visitor who plays J5 again, on the same day of the
  calendar, gets a new run. BO-83's page of that day shows the requests waiting, else the last
  J5 run.
- **The NAV.** It is executed the day it was centralised at « Valeur liquidative de
  démonstration », typed at the execution (`POST redemption-runs/{id}/execute` with
  `{ demoNav }`, `"158.51"`, above zero and under a million euros; refused on any other run,
  `not_allowed`; required on a J5 run). BO-83 proposes the class's last published NAV on or
  before that day: one entered in BO-62 is not (`entered_by IS NULL`). The value is kept on the
  run (`demo_nav`) and on the ledger line, never in `nav`. The route now takes a JSON body,
  `{}` for an ordinary run.
- **Marked.** BO-83 (the run, its row), BO-80 (due a month after that day), the execution
  notice, BO-83's request list and INV-23 show it as « Exemple de démonstration ».
- **The cap.** A J5 run's amounts are out of the quarter's sum of a fund's cap.

## Consequences

- `redemption_request_executed` no longer requires `nav_id` on an executed request: a J5
  run's has none. That an ordinary execution writes one is held by
  `redemptions/redemptions.db.test.ts`, not by the database; `executedNav` reads the line's
  value only on a `journey` run.
- `redemption_run_steps` adds: `demo_nav` above zero and only on a `journey` run; a `journey` run
  is centralised and has its `demo_nav` exactly once executed.

## How it is held

`domain/demo/redemption.db.test.ts` (at once, the value proposed, refused or kept, the run
played twice, a mixed day refused, INV-23 and BO-80), `domain/redemptions/redemptions.db.test.ts`
(one refused row per new clause, seen red by removing it from the migration),
`app/(espace)/operations/rachats/centraliser/page.test.ts` in `backoffice` (states 2 to 4).
