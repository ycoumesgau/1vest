# Live screening: OpenSanctions behind four ceilings, a failure that never stops an act

Status: accepted (2026-12-06), by the live screening and register workstream (lot 6, #146;
foundations 8.2). The provider was chosen on 24 November 2026 (KYC/LCB-FT built in, OpenSanctions);
on 6 December 2026 the owner set the key on `core` (production), accepted the API's licence for a
demonstration, kept S-B's namesake marked, and asked for room to try it within the credits left.

## Context

The screening connector (`files/screening.ts`, BO-44 `2026-12-06-screening-monitor.md`) answered
with fixed answers only. OpenSanctions' hosted API (`POST /match/default`, key in an `ApiKey`
header) charges one credit per query. The account holds a fixed stock: 1 874 credits on
6 December 2026, valid until 24 December 2026 (#806). Before this lot, a provider that failed
refused a submission or a signature: with a stock that runs out, every act would stop with it.

## Decision

- **Which provider.** The routes that screen pass `screeningProvider(db, userId)`: live when
  `OPENSANCTIONS_API_KEY` is set and `VERCEL_ENV` is `production`, the demonstration's otherwise
  (a preview, a local server, a test, even in a shell holding the key; the test setup removes it
  too). Submit, confirm, the subscription's actions, « Relancer », the daily run, BO-44's state.
  The domain's default stays the demonstration's: the seed, the reset and the checkpoints spend
  nothing. The demonstration's provider is named `simulated`, so its runs and failures are never
  read as the live one's.
- **The query.** Algorithm `logic-v2`, pinned; threshold 0.7, the API's default; five candidates.
  A candidate the matcher calls a match is a possible match for compliance, never a decision. A
  query over 8 seconds is cut (`OPENSANCTIONS_TIMEOUT_MS`, a `timeout`). A refused answer throws
  without its body.
- **Four ceilings**, counted in `screening_call`, one row per query, written before it is sent,
  in its own transaction under an advisory lock (`pg_advisory_xact_lock`), so that concurrent
  screenings never pass a ceiling and a rollback keeps the count:
  - `screening.live_queries_per_day`, 100 from midnight in Paris, all accounts together;
  - `screening.live_queries_total`, 1 700 in all, under the 1 874 left;
  - `demo.live_screenings_per_day`, 20 per account per day (created accounts' inboxes counted
    together, as `CAPS`), so that one account cannot spend the day's 100 (a visitor who switches
    personas still can: the day's and the total ceilings bound the spend); the scheduler's night
    run has none, an administrator's « Lancer » (`schedule/run`) counts to them;
  - `screening.live_queries_per_night`, 30 from midnight in Paris, the queries no account
    caused (the scheduler's), so a cron call delivered twice shares it; « Lancer » counts to its
    account's (the owner, 7 December 2026: each night, if it spends few credits). A proposal: the
    number is the owner's. The seeded demonstration asks 25 the first night (19 files), then none
    for 30 days, and 25 again after each reset, which brings back the seed's old runs; 30 leaves 70
    of the day to visitors, and 30 queries cut at 8 seconds stay under the run's 300. At worst,
    30 a night to 24 December is 510 of the 1 874 credits. Read by the pass before each file, not
    under the lock: two passes at once can pass it by a file, the day's ceiling still holding. A
    file that would pass it is not asked and the pass goes on to the next, then closes as
    `quota` with no failure kept: a file due stays due, one owed stays owed (its orders wait),
    and both are asked the next night (`2026-12-06-screening-monitor.md`).
  Each is a cap set in the CMS only, never through the back office, whose administrator is a demo
  persona anyone opens (`2026-11-29-demo-guards.md`, « Every cap is set in the CMS only »). A query that failed is counted, as the provider may charge it ([V]). The reset leaves
  `screening_call` out by name. Credits spent outside `core` (the MCP connector) are not counted.
  A query past one of the first three is not sent: it fails as `quota`.
- **A failure never stops an act.** In a submission, a signature or an order's start, a provider
  that does not answer (or a ceiling reached) is kept as a `screening_failure` row and a staff-only
  `file.screening_failed` line; the act goes on with nothing screened. The screening is then owed
  (`screeningOwed`: a failure after the file's last run). While it is owed, approving the file is
  refused (`invalid { screening: 'not_screened' }`), an order's file gate stays closed, and
  `start_kyb` leaves the order at `kyb_in_progress`. A screening is owed too once a person becomes
  one of an entity's people after the file's last screening (D3 v187 « Une personne a été ajoutée
  au dossier »: a link validated, or a new version of the declaration, after it, and never
  screened on the file); a change of name is not told, as no row keeps when it changed. « Relancer » or the night's pass, which now
  takes every open file owed, first, runs it; when it finds nothing on an approved file (its update
  due or not, as the order's gate reads it), the orders that
  waited move on, as when a match is cleared. This replaces BO-44's « a failure there refuses them ».
- **S-B's namesake** (`SB_NAMESAKE`) is added to the live answers for its invented persona only,
  with `details.example`; BO-43 and BO-44 mark it with D0's `DemoTag`. A live provider's other
  matches are said as real on BO-43 (D3 v188); every entry of the demonstration's provider is
  invented and marked alike. A live match is said as real: the codes of the lists that hold them
  (`details.lists`), each named by a text of `screening.list.*` with its code below, a code
  without a name kept as such; their last change; a link to the entry at OpenSanctions.
- **A ceiling reached is a limit, not a failure** (D3 v187 `BO-44-direct-etats`). The live
  provider reads where its ceilings stand (`limits()`): BO-44's provider says « Limite du jour
  atteinte » and when the day's was reached, never « En échec »; « Relancer » is held behind the
  demo limits' banner once the caller's share or the day's is spent. Once the total is spent, the
  failure stays until #806 decides. BO-41's head says the screening owed (`screeningOwed`: when,
  why), it counts as an action before the decision, and it locks the decision first.

## Consequences

- The real lists answer for every person screened from a route, a created account's own name
  included: that name leaves the EU stores for OpenSanctions' API, whose region and query
  retention are not verified ([V]).
- An act asks the provider outside the register's lock (#807). A submission, a holder's
  confirmation and an order's act (`askedOutside`) run to their screening, roll back with the
  subjects met, ask them outside, and run again with the answers: an act refused before its
  screening asks nothing, and the act runs twice when it screens. People still changing after
  three more runs: the last run asks its newcomers within itself, under the lock, so the act
  goes. « Relancer » and the pass ask before their transaction.
- A live run keeps when the lists it answered against were built (`lists_as_of`, #808): the
  `default` collection's `index_version` in `GET /catalog`, asked without the key (on
  7 December 2026: 200, `last_change` null), read once per act that got an answer, or per file
  in the pass. BO-44 says it in the result of states 4 and 15 and under the provider's last
  exchange; the simulated provider has none.
- `screening_call` is a counter written outside the timeline (rule 7): it records no domain fact.
- The total spent waits on #806. BO-42's « À refaire » header, drawn in v187, is not built: no
  BO-42 page exists yet (the owner's card on its scope, this workstream's lot 2). Raising a
  ceiling is a code change.
