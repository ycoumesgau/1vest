# Actions said before the click: the reads and the payer refusal they need

Status: accepted (2026-12-07). The shape of routes, fields and refusals is the session's to decide
(the owner's rule of 30 November, restated in the project's instructions). The rule served is the
owner's of 7 December 2026: no clickable button ends in an error, an impossible action is said
before the click. The screens are drawn in D2 v197 `PAR-avant-clic`, D2 v170 and v186
(`PAR-31-minimum`, `PAR-31-plafond`) and D3 v205 (`BO-80-payeur*`, `BO-41-regard-etats`), on
issue #899. Issue #897, lots B, C and D. It completes `2026-11-26-domain-api.md`.

## Decision

- **`GET /v1/{audience}/holders/{id}/start-options`**, with the holder read's rights: each
  published class with the refusal `createDraft` would give this holder (`startCheck`, the same
  code), `fileRestricted` and `restrictedAt`. The adviser's step 1 greys what is refused to this
  holder and leaves out what is refused to any.
- **`GET /v1/{audience}/subscriptions/{id}/amount-limits`**, with the subscription read's
  rights: the least and the most on their basis, the floor, what the holder holds in the fund,
  whether the class takes no distribution fee. The same rules as `fill`'s refusals
  (`amountRefusal`, `distributionFeeRefusal`).
- **`paymentMethod.debitWaits`** on an order (lot D): why `payByDebit` would refuse the debit
  on the account, read with the mandate's own `accountOf`: `{ reason: 'no_bank_account' }`,
  `{ reason: 'account_in_review', since }` (since its `validate_bank_account` task opened), or
  `{ reason: 'account_with_update' }` (no task open: the account is reviewed with the file's
  update). Null when the debit is offered, or would not be for another reason.
- **`submittedAt`** on a file and on a line of the clients list: since when 1vest reviews it.
  **`rejectedAt`** on a refused file: the day 1vest refused it (« décision de 1vest du … »,
  D1 suite v11 `DossierEnRevue`, #938), from its last `file.rejected` line; null otherwise.
- **Another payer** (BO-80, PRD 30). It opens compliance's `accept_payer` only.
  `POST payments/{id}/refuse-payer` `{ reason }` (right `payment.accept_payer`) writes the
  staff-only line `payment.payer_refused`, closes that task and opens the middle office's
  `return_transfer`, which an order approved again reopens in its place. `reject` on another
  payer's transfer answers 409 `gate: payer_to_check` until then; after it, `match` and
  `refuse-payer` answer 409 `wrong_status: payer_refused`. The refusal is read from its line, not
  a column: no migration, and `mismatch_reason` keeps `payer`, which the risk factor reads.
  The back office's payments carry `payerDecision` (`decision`, `at`, `by`, `reason`); no other
  audience's do.
- **The second look** (BO-41): the task list carries `notFor`, the first decider, and
  assigning or taking the task for them answers 400 `userId: decided_first`.

## Checks

`subscriptions/start-options.db.test.ts`, `payments/debit.db.test.ts` (`debitWaits`), `subscriptions/amount-limits.db.test.ts`,
`files/since.db.test.ts`, `payments/gates.db.test.ts` (the gate, the staff-only line, the
audiences), `payments/sum.db.test.ts` (the order approved again), `files/files.db.test.ts` (the
second look, `rejectedAt`).
