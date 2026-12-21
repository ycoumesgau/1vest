# The firm's remuneration: statements, their computation, the self-billed invoice

Status: accepted (2026-12-01). The rights, the reads of the schema and the hold reasons: the
coordinator's decision of 1 December, 05:18 UTC (« seul le dirigeant lit la rémunération, un
ancien cabinet garde ses relevés, « En attente » reste une raison à côté de l'étape, le taux
reste sur la convention par part »). Screens: D2 v145 « PAR-52 », « PAR-53 », and v147
« PAR-52-etats-suite », « PAR-53-etats-suite », « PAR-53-releve », « PAR-53-facture », « PAR-60 »
(« Facturation »). Foundations 4.5. Builds the adviser firm ADR (`2026-12-01-adviser-firm.md`).
The households and the yearly attestation: the owner's answers of 1 December (« Foyers et revues,
comme proposé »; « Code par e-mail, comme la signature »), D2 v147 « PAR-62 » and v148
« PAR-62-suite », « PAR-62-attestation », « PAR-62-liste ». The session decided the number's
form, the beginning on opening, the deletion of an abandoned correction, a household's review as
the best of its clients', and `quality_attestation`'s shape (one row per version, its step, its
services, its reason), which foundations 4.5 names without detailing. The household's file
read and its reviews recorded by any adviser of the firm (D2 v148 `PAR-21-foyer`, `PAR-62-etats`
state 3; v150), the report of a review read by any of them, and an adviser's review that leaves
the head's attestation untouched: the session's, in the pull request that built PAR-21-foyer.
The back office (BO-84): the coordinator's go-ahead of 1 December, 11:34 UTC (« La forme du
contrat d'API se valide sans Yoann »), D3 v143, v144 and v145.

## Context

1vest pays each adviser firm a share of the management fees on the units its clients hold,
quarter by quarter, under a distribution agreement and within each class's rules. The firm head
reads what is paid and earned (PAR-52), each statement line by line (PAR-53), validates the
self-billed invoice 1vest draws up in the firm's name, and keeps the firm's billing details
(PAR-60). Nothing in the schema held an agreement's rate, a class's rules, the units a firm is
entitled to, or a statement.

## Decision

- **Schema** (migration `0026_remuneration`). `share_class_retro_rule`: per class, the base
  (`nav_share`, `subscriptions_net`, `min_subscriptions_nav`, `nav_pro_rata_subscriptions`), the
  fee, the unit (`pct_of_fee` or `pct_of_nav`), the maximum, the pure registered rate, the
  clause's last day and, for `min_subscriptions_nav`, the lock-up's last day (null: still
  locked). `distribution_agreement`: a firm's yearly rate on a class and its days in force.
  `distribution_attribution`: the units of one subscription (or one transfer) and their cost, and
  the days a firm holds them; history only (a trigger refuses a delete, a truncate and any update
  but the closing of an open one, once). `retro_run`, `retro_statement`, `retro_line`. Two
  triggers keep an agreement's rate within its class's rules, whichever of the two changes
  (`app.retro_rule_cap_bp`). `organisation` gains the billing account, the day it changed, when
  1vest checked it and by whom, and the VAT regime.
- **Computation** (`remuneration/compute.ts`, pure): one line per holder, class and firm; amount
  = base × yearly rate × days ÷ 365, each line rounded to the cent after summing its stretches.
  A firm's units are those its attributions carry; a redemption takes the holder's direct units
  first, then the attributed ones pro rata of their cost. The days are cut at every value date,
  attribution edge, rate edge, lock-up end and the clause's last day. The rate is the agreement's,
  never above the rules' cap. The seed computes 2026's statements with it, to the cent D2 prints.
- **Statuses**: `issued` (« Émis »), `invoice_received` (« Facture reçue »), `approved`, `paid`.
  « En attente » is not a status: `hold_reasons` lists why a statement waits (annual attestation,
  account to check, agreement not in force, firm not registered), beside its step.
- **Routes**, under `/v1/partner/firm` (`remuneration/service.ts`), the firm head only: an adviser
  of the firm gets 403 (D2 « PAR-52 · États », state 5), another firm, an investor or staff 404.
  A firm keeps its statements' lines for a client who has since left it. `GET remuneration` (PAR-52: the figures, what waits, the
  statements, the assets earning this quarter, the next statement), `GET statements/{id}`
  (PAR-53: groups by full fund name then class, lines by last then first name, accents ignored),
  `GET statements/{id}/sheet` (CSV, `?locale`, a cell a spreadsheet would run kept as text),
  `GET statements/{id}/pdf?kind=statement|invoice&locale=` (D2's two PDFs; a firm that deposited
  its own invoice has no 1vest invoice to show: 404), `POST statements/{id}/actions/
  validate-invoice` (409 `wrong_status` past « Émis »; 409 `gate` `firm_invoice` when the firm
  issues its own invoices, `billing_missing` without a VAT regime). `PATCH firm` takes
  `vatRegime` (`standard`, `franchise`); an issued statement whose self-billed invoice is not yet
  validated takes the new regime's VAT (`retro_statement.repriced`, staff only).
- **The firm's own files** (`remuneration/billing.ts`; D2 v147 PAR-53 · États 2 and 3, PAR-60 ·
  États 3). `document` gains the class `firm` and `adviser_firm_id`: a firm's invoice or RIB, read
  by its head only (an adviser of the firm 403, anyone else 404; no other path finds it), but a
  review's report (`client_review_report`), which any adviser of the firm drops and reads (below). Each is
  dropped under `firms/{firmId}/`, filed and read by the engine (the invoice's number and amount
  with tax; the RIB's IBAN and holder), proposed, then checked by the head. « Déposer ma facture »
  (`POST statements/{id}/actions/deposit-invoice`) takes an amount equal to the statement's with
  tax, or 400 `amount: mismatch`; the statement reads « Facture reçue », issued by the firm.
  « Changer de compte » (`PUT billing/account`) is confirmed by a six-digit code by e-mail
  (`signature_code` purpose `billing_account`, subject the firm, sealed for its own act), as the
  investor's change of account (INV-101); D2 draws an SMS, which the project cannot send, and the
  owner's card on the channel stays open. The account then reads « À vérifier » and every
  statement not yet approved waits (`bank_details_unverified`); an approved one holds no reason by
  the schema's rule, so the payment (BO-84) checks `billing_iban_verified_on` itself. What the
  engine read is kept on a staff-only line (`firm.document_read`), and the deposit and the change
  say whether the head kept it. The retrocession staff read a firm's file through BO-84 (below).
  One invoice serves one statement (a unique index).
- **The back office** (BO-84, `remuneration/backoffice.ts`), under `/v1/backoffice`, for
  `retrocession.run` only (house scope; anyone else 404): `GET retro-statements` (the last quarter,
  the runs before), `GET retro-statements/{id}` (why it waits, the approvals, the deposited
  invoice read with its blocking controls, the account whole), its `sheet` and `pdf`;
  `actions/approve` (above `remuneration.second_approval_threshold`, 5 000,00 € before tax,
  another person: `same_approver`; an invoice whose amount read differs or whose number was
  received before is refused, never approved: `invoice_checks`); `actions/refuse-invoice` (back
  to « Émis » with 1vest's invoice); `actions/pay` (a checked account: `bank_details_unverified`);
  `firms/{id}/billing/actions/verify` and `refuse`, naming the IBAN read (409 `changed`).
- **Names against the foundations** (4.5). The foundations' contract is `distribution_terms`; its
  per-class `agreement_rate` is `distribution_agreement.retrocession_bp`; the statement's payment
  is `payment.retro_statement_id`; the entry fee's payee `subscription.entry_fee_payee_id`, under
  `distribution_agreement.entry_fee_cap_bp`; BO-84's second approval
  `retro_statement.second_approved_by`.
- **Households and reviews** (#93, owner's answer of 01/12): `household`, `household_member` and
  `client_review`, read by the firm only: its head, and any adviser of it, who reads a household's
  file (PAR-21-foyer, `GET /v1/partner/households/{id}`), PAR-20's household on a line, and
  records its reviews from it (`PUT …/reviews`, D2 v148 PAR-62 · États 3, v150); another firm
  404. A review's report is dropped under the firm's key by any adviser of it
  (`POST …/uploads`), and read by any of them (`client_review_report`); the firm's other
  documents stay its head's. Every client of a firm is in a household, of one by
  default: born as the adviser creates the client (E2) or as an introduction is accepted, or at
  its first review for an older row. A holder with no firm has none (a CHECK, as the composite FK
  is not checked on a NULL firm). A household follows its client's referent (PAR-60 « Choisir son
  conseiller »), and loses it with the departing member. Review client by client (PRD PAR-62): a
  person subscribing in their own name carries their own review, a company the best of its
  representatives' (members with a validated relationship to it, foundations 4.5), or of its
  household's with none; a household is reviewed once each of its subscribers' lines is, and its
  outcome is then the best of them.
- **The yearly attestation** (PAR-62, D2 v148): `quality_attestation`, one row per version, read
  and written by the firm head only (an adviser 403). Opening PAR-62 begins the year's draft (no
  start screen, D2 « À commencer »), never a year to come; a year with no household reads as not
  found. Step 1, and the signature, stay closed while a household has no review. A direct order
  the firm may not read (#253) names no one in the pending sentence. The version sent names no
  member who subscribes nothing. A client who left for another firm during the year (D2 v149
  state 14) stays on the former firm's list, under his name alone, until the last day of his
  attribution to it: a closed line (no choice, no action, no referent, no link to a file now
  his new firm's), never blocking, counted in « Foyers concernés » only (« dont 1 parti en
  cours d'année ») unless reviewed before leaving; the list PDF prints his review or his
  departure. An adviser opening PAR-62 reads who prepares and signs it (D2 v149 state 13); `core`
  answers 403. The
  signature is a six-digit code by e-mail (purpose `attestation`, owner's answer of 01/12, as the
  change of account), and it lifts `attestation_missing` from the year's statements. Once sent, a
  version never changes (a trigger); « Corriger » opens version n+1 as a draft with a reason (300
  characters at most), the sent one stays in force until the new one is sent, then reads
  `replaced`. « Abandonner » deletes a correction's draft, never a first version. The number is
  `ATT-{year}-{first three letters of the firm}`, marked « (fictive) ». The PDF (`?version=`,
  `?part=list`) is computed from the stored content, the list one line per subscriber, grouped by
  household in the order of names.
- **The quarter's run** (« Lancer un trimestre »): `2026-12-01-retrocession-run.md`.
- **Not yet built**: E11 when held or paid; the refused invoice on PAR-53 (D2 v153); « Payer » by lot 7's route (#421); the back office's reading of the attestation, the sampling request, and the moves
  within the firm (« Rattacher à un foyer », « Sortir du foyer », the main contact, D2 v150 states
  3 to 11) are another lot's.

## Consequences

- The isolation matrix reads, exports and validates statements by firm; a mutation that drops a
  firm's filter in the reads is caught by the computation, which matches rates per firm.
- A rate above the rules cannot be stored, by either table.
- An attribution's history is the evidence of a past statement: it is never rewritten.
