# BO-44 « Criblage »: runs, the scheduled pass, a provider that does not answer

Status: accepted (2026-12-06). Fields, routes and tables under the owner's delegation of 30
November 2026 (the sessions' to decide). Issue #574 (lot 9); D3 v172 `BO-44-criblage`, `-etats`,
`-relancer`.

## Context

BO-44 lists every screening, one line per subject, with its trigger (« Dépôt du dossier »,
« Nouvelle souscription », « Criblage programmé », « Relancé, par … »), shows the scheduled
pass and the provider's state, and lets compliance screen a holder now. Before it, a run kept
neither who asked it, nor its order, nor its pass, and a provider failure threw.

## Decision

- **Kept on each run** (migration 0049, added only): `requested_by`, `subscription_id` (set null
  if the order goes), `pass_id`, `since_days`. A pass is a `screening_pass` row (due, screened,
  hits, `interrupted`), written even when nothing was due (state 10). A provider failure is a
  `screening_failure` row (`timeout`, `unavailable`, or the live provider's `quota`).
- **No lock is held while the provider is asked.** « Relancer » and the scheduled pass ask it
  outside any transaction, then write each file in its own; the pass runs after the rest of
  `schedule/run`. A failure screens nothing, is kept with a staff-only `file.screening_failed`
  line in its own transaction, and « Relancer » answers 503 `provider_unavailable` with its
  `reason`. The pass stops at the first failure; the files left wait for the next one (state
  11). A failure at a run's instant counts as after it (« En échec »). A file's submission and a
  subscription ask outside their transaction too (`askedOutside`, #807); a failure there does
  not refuse them (`2026-12-06-live-screening.md`).
- **An entity is screened with its people**: validated legal representatives, authorised
  signatories and beneficial owners (ended links aside), and the owners its block declares and
  the graph ties to it, each its own run and line. The drawer's card reads the same function.
- **Reads**, compliance's only (a role holding `screening.decide`; the frame's « Réservé à la
  conformité » over the screen inventory's « Compliance, admin »): `GET screening`, `GET
  screening-runs` (filters, `pass`, `holder`, `perPage` up to 100, 8 by default), `GET
  screening-subjects`, `POST screening-runs {holderId}`. A line's second line is said only when
  data proves it: « signée » when the order was signed by then, « Confirmé par le client » when
  the holder's own confirmation submitted the file at that instant.
- **One task per file** screened with a match, as `core` opened it before this lot: the result
  says so. A match already raised and still to review is said as such, not « Aucune ».
- **The drawer lives in the address**: `?relancer=1`, `&titulaire=`, then `&criblage=` (the
  run's time, its lines read back from the runs) or `&echec=` (« Réessayer »).
- **The pass runs each night** where Vercel's cron calls the files' run: production, 02:15 UTC
  (`2026-12-06-scheduler.md`; the owner, 7 December 2026, so long as it spends few credits).
  The rule then says « Chaque nuit à 03:15 » (the cron's hour in Paris, 04:15 in summer; the
  frames draw 02:00, before the scheduler's hour was decided), with « Prochain passage », and a
  pass interrupted, that its files « passeront la nuit prochaine » (D3 v184 states 9, 11), once
  a production build has provisioned the scheduler's key and while it is not revoked. Elsewhere
  no cron calls it: « Au passage lancé par l'administration », with no hour and no next pass
  (`runsNightly`). The night's queries stay under `screening.live_queries_per_night`
  (`2026-12-06-live-screening.md`): a file that would pass it is not asked, the pass goes on to
  the next, then closes as `quota` with no failure kept; a file due stays due, one owed stays
  owed. Compliance, who cannot open BO-94, reads « Réglé par l'administration, dans les
  paramètres » where the administrator has the link (state 9).
- **The simulated provider is named so**: « Fournisseur simulé », « Simulé », never OpenSanctions
  (rule 9; `BO-44-etats` state 8); its notes say it stands in for OpenSanctions here.

## Not yet

- « Modifier dans les paramètres » leads to BO-94's « Conformité » family, the administrator's:
  compliance, who reads BO-44 without the administrator's role, does not see the link.
- The kit's Combobox has no groups, placeholder, own empty message or list foot, and its
  SidePanel is always modal: asked of the design (D0), each holder says its kind in its line.
