# The company register: the State's open API for a real company, the demo's data for its own

Status: accepted (2026-12-06), by the live screening and register workstream (lot 6, #146;
foundations 8.2; #29 point 1). INV-60 3b (#573) will call this search. BO-42's comparison (below) amends
`2026-11-26-domain-api.md`: a file action, a field of another, a part of the file's read.

## Context

Foundations 8.2 decides real company data from the public register (SIRENE and RNE), a
simulated register of beneficial owners, and the declared facts compared with the register. The
owner's answer to open point 20 (e) (29 November 2026) bounds it: the demo's companies are
fictitious and answered by the demo; a real number shows what the register says, read only, and
no company is created from it (rule 9). Every company the seed holds carries a « SIREN (fictif) »
chosen to fail the SIREN's Luhn check (`seed/people.ts`), so no real company holds it.

The register of beneficial owners is restricted since 31 July 2024 to obliged entities the INPI
authorises; it stays simulated. The RNE's own API (INPI) needs an account and credentials.

## Decision

- **Source.** The State's open API « Recherche d'entreprises » (DINUM,
  `https://recherche-entreprises.api.gouv.fr/search`): SIRENE and the RNE's officers, no key, no
  cost, 7 requests a second. It is the public register API foundations 8.2 names, served by the
  State, not a vendor. It publishes no share capital: a real company's `shareCapital` is null,
  never guessed. A real company never reaches a file's comparison (point 20 (e)), so the capital
  BO-42 compares is always the demo's own.
- **Which answers.** `domain/registry/companies.ts`: nine digits that fail the Luhn check are the
  demo's, answered from the demo's organisation and the latest identity block its file holds
  from the register (`source = 'registry'`, superseded or not: a preparer's version replaces it in
  the file, not in the register); the register is never asked for them. Nine digits that pass
  are asked of the register: `origin: 'register'`, read only. A search by name lists the demo's
  legal entities whose name holds the words (taken literally), then the register's ten first
  results. A search that holds a fictitious number, alone or within words or a SIRET, is never
  sent to the register; a register answer at a number that fails the check is dropped. A
  search longer than 100 characters, or shorter than 3, asks nothing.
- **Name search.** Point 20 (e) shows a real number's register entry read only; a name reads the
  same register the same way, nothing written, no company created, so rule 9's concern (a real
  firm becoming a client) holds alike.
- **Shape.** `RegistryCompany`: number, name, form, registration day, NAF code, seat as an
  `Address`, officers, share capital, active. A real company's form is INSEE's level III code
  alone, named on screen by the i18n keys `registry.form.<code>` in French and English (rule 1),
  the code itself when no key names it; a company of the demo keeps the form its data holds.
  Officers: name, role in INV-60's codes `president`, `chief_executive`, `manager`, or `other`
  (which INV-60 has no key for: the consumer prints `title`, the register's own words; a deputy,
  « directeur général délégué », is `other`), person or company, the demo's person for a company
  of the demo. Auditors, listed by the register among its « dirigeants », are left out.
- **Failure.** A register that does not answer in 10 seconds, or answers with an error, is
  `register_unavailable`, never « not found »; a search still lists the demo's companies and says
  the register failed.
- **Rights.** Both functions take the reader's reach: `all` (compliance), or the organisations the
  reader's rights reach. A company of the demo outside it is neither listed nor found (open point
  20 (d): nothing of a record kept elsewhere is shown). Each route still checks its caller.
- **Caps.** Nothing is paid, but each search is an outbound call (`demo/caps.ts`). The search
  writes no row today; the route that serves it adds the row its `CAPS` entry counts, in the lot
  that adds the route, with the length bound above meanwhile.

- **The comparison at a file's sending** (BO-42 « 3. Registres », D3 v187; `files/registers.ts`).
  When an entity's file is sent, in the sending's transaction, what it declares (its current
  identity and beneficial-owner blocks, the organisation's fields where a block is silent) is
  compared with the registers on six elements: name, form, seat, officers, share capital, owners.
  The company register is the demo's answer above, read at the consultation (a company of the
  demo with no block from the register answers from its organisation); a real number is never
  asked for a file, so a number the demo does not hold is « Société non trouvée au registre ».
  The register of beneficial owners is simulated: `register_beneficial_owner`, seeded for
  Corbélie Participations (the scenario's gap); a company it holds no row of names nobody. Names
  are compared without case, accents, punctuation, or the form they end with; a form by its usual
  abbreviation; a seat by town and country; officers by person and role; owners by person, as
  BO-42 draws them (names, no shares). A value on one side alone is a gap; nothing on either side
  is the same: BO-42 draws two results, « Identique » and « Écart », and « chaque écart est un
  point à clore ».
- **Points.** Each gap opens a point (`register_gap`); a company not found opens one alone
  (« Un seul point pour les six lignes »). Compliance closes it with an outcome (the entity
  corrected its declaration, the gap is explained, or, for the owners of a company the register
  holds alone, a divergence reported to the registry under art. L. 561-47-1 CMF, simulated: the
  frame `BO-42-registres-etats` offers it there only) and a reason. A request for information can
  be tied to a point, which stays open (the frame: « elle ne clôt jamais le point »); a second
  request from the point replaces the link: on BO-24, « Voir la demande » reads the point's
  request, « Demander un élément » composes the next. Approval waits on every point of the latest
  consultation (« Avant la décision »); a rejection does not, as it needs no fact settled. The
  consultation is kept as it was read (`register_check`: the day, the number, found or not, the
  six rows) and never recomputed, so the table says what the registers said that day; a closed
  point is never reopened, a new sending opens new ones (the frame: « Il ne se rouvre pas : un
  fait nouveau ouvre un nouveau point »). All of it, and its two timeline lines, is compliance's
  alone, as screening is.
- **The contract.** `POST files/{id}/actions/close_register_gap` `{ gapId, outcome, reason }`
  (right `file.decide`; `invalid` on `outcome`, `reason`, `gapId`, `gap: closed`,
  `outcome: beneficial_owners_only`; `wrong_status` out of review; 404 for a point of an older
  consultation). `request_info` takes `registerGapId`, an open point of the latest consultation
  (`invalid` `registerGapId: unknown`). `approve` answers `invalid` `register: gaps_open`. The
  file's read holds `registers` (consultation, rows, points, open count) for compliance, null
  for anyone else (BO-33's record shows a `file.read` role the registered identity alone:
  `2026-12-15-entity-record-reads.md`); before the sending, the declaration alone with `preparedBy`, the names of
  the file's preparers (state 2, « Le dossier est en préparation par Paul Estève »).

## Consequences

- The real register appears where a number or a name is searched; a company of the demo, the only
  kind a file can hold, is compared with the demo's own register answer (BO-42 « Registres »,
  below). INV-60's own reader (`institutional/vehicle.ts`) still takes the organisation's name
  and the current file's blocks: it belongs to INV-60 3b (#573), which moves it to `lookupCompany`
  when it adds the register search (the status line above), so this workstream leaves it as it
  is.
- A real company's officers are real people, shown read only, never written to the database.

## How it is held

- `apps/core/src/domain/registry/companies.db.test.ts` and `recherche-entreprises.test.ts`: the search, its
  fictitious numbers, the failure.
- `apps/core/src/domain/files/registers.test.ts`: the comparison of each element.
- `apps/core/src/domain/files/registers.db.test.ts`: the consultation at the sending, compliance's
  read alone, the approval held, a request tied to a point, closing and its refusals, a company
  not found, a company of the demo without a register block, the database's checks.
