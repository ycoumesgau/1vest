# The quarter's run: choose, preview, issue

Status: accepted (2026-12-01). Issue #438 (lot 8, #148). Screens: D3 v145 `BO-84-retrocessions`,
`BO-84-retrocessions-vide`, `BO-84-apercu`. Builds `2026-12-01-remuneration.md` (statements, their
computation, the self-billed invoice). The technical shape of the routes is the session's
(owner, 30/11, #288).

## Context

BO-84 « Lancer un trimestre » computes a quarter's retrocessions for every partner firm, shows
what will hold each statement, then issues them and tells each firm. Statements, lines and their
computation already existed; nothing created a run.

## Decision

- **Routes**, under `/v1/backoffice` (`domain/remuneration/run.ts`), for the middle office only
  (`retrocession.run`; anyone else 404): `GET retro-runs/choices` (the quarters, newest first,
  each `open`, `issued` or `not_ended`, and the funds with a retrocession rule), `GET
  retro-runs/preview?start&end&fundIds` and `POST retro-runs` (`{start, end, fundIds}`, 201).
- **A period** is a calendar quarter that has ended on the Paris day (409 gate `not_ended`
  before), not issued (409 `wrong_status`, `issued`), and not before the last quarter issued
  nor past the next one (409 gate `not_next`): quarters run in order, as D3 names the next
  quarter after the last run, and a quarter skipped could never be issued afterwards. Of the
  quarters ended and not run, `choices` marks the oldest `open` and the later ones `not_next`.
  `fundIds` accepts a list or a comma-separated string (400 `required`, `unknown`). A run covers
  every fund with a rule (409 gate `all_funds`): a period is issued once, so a fund left out
  would never be. A quarter is launched for every fund at once (owner, 01/12, #438): step 1
  names the funds and offers no choice.
- **The preview is computed, never stored.** The run row is born issued: a preview leaves
  nothing to clean, and the unique index on an issued period refuses a second issue.
- **One computation.** The preview uses `retroLines` on the ledger `ledgerOf` that the firm's
  reads use, so it equals a statement the seed computed; lines with no amount are left out.
- **What holds a statement**, per firm and in this order: `attestation_missing` (no sent, read
  or replaced attestation of the period's year), `bank_details_unverified` (no account, or not
  checked), `agreement_not_in_force` (no terms in force on the period's last day).
  `firm_not_registered` stays in the type and is never raised: no data holds it yet.
- **Units with no firm**: a holder's units whose operation (an advised order, or a transfer in)
  no attribution carries; priced at the holder's firm's rate when it has one, in no statement
  and out of the totals. **A rate above a fund's maximum** is checked, though the remuneration
  ADR's triggers keep any row from holding one: the database refusal stays, and this kind is
  not shown on seeded cases (owner, 01/12, #438).
- **The issue**, one transaction under the register lock: the run (`issued`, its anomalies by
  code), one statement per firm (`{three letters of the name, « Cabinet » left out}-{year}-T{q}`,
  suffixed `-2` on a collision; VAT 0 under `franchise`, 20 % otherwise; invoice
  `AF-{year}-T{q}-{seq}`, the firm's earlier sequence kept, else the next one), its lines, a
  timeline row per statement and a staff-only one for the run, and notice **N20** to each firm
  head, in the app (opening PAR-52, foundations 12.1) and by **E11** (« Un relevé de
  rémunération est disponible »), with no amount (rule 9): a CMS template edited as E2 to E10
  are, its Payload migration adding the key. The held and paid statements' notices still go by
  E5, as before this lot.
- **The seed holds D3's cases** (`seed/retro-cases.ts`): Cabinet Tessier Conseil (terms ended
  on 30/06/2026), Cabinet Vauclair Finance (account changed on 02/10/2026, not checked), each
  head with an account and the 2026 attestation sent, and two holdings with no attribution. They
  are on QFC part A, not D3's VCE 3 part A: on a closed fund neither firm is offered in an
  introduction. The units came in on 06/07/2026, so the cases show in 2026 Q3 and Q4 alike.
- **S-G's split quarter** (foundations 14): the Mercadiers' units were Cabinet Lormel
  Conseil's until 15/08/2026, Hélianthe's from 16/08: 46 days each in 2026 Q3, as D3 draws it.
  Lormel's entitlement starts on 01/07/2026, so the quarters issued before stay as seeded; its
  agreements on VCE 3 A and VFO 3 A end on 15/08, so no introduction offers it VCE 3; its
  terms, account and attestation 2026 make its statement « Prêt ». Its head has an account.
- **The agreement hold** reads every version of the terms: one in force on the period's last
  day, by any version, ended since or renewed, lifts it. Nothing lifts it afterwards yet, since
  no service writes `distribution_terms`.

- **2026 Q3 is launched in the demo** (owner, 01/12, #438 option b): the seed holds Hélianthe's
  Q1 and Q2, paid; BO-84 opens on Q2 with Q3 to launch, and BO-94's reset brings back the state
  before the launch. The Q3 rows as a launch writes them stay computable
  (`launchedQuarterRows`), for the tests of the steps after the launch.

## Consequences

- A run cannot be undone; a period is issued once.
- Until Q3 is launched, the partner portal shows no Q3 statement, and step 4's states are
  reached by playing the steps.
