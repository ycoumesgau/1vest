# The direct debit

Status: accepted, 2026-11-28; amended by `debit-above-threshold` (accepted 2026-11-29),
`account-not-kept`, `read-then-sign`, #210 [P]. The owner's points (`AGENTS.md`, section 6)
are in issue #82. On 2026-11-28 he accepted the clearing delay (point 2), replaced the method
after the signature (point 1: the investor changes it both ways; a debit asks for a mandate signed apart), then accepted the
mandate, the dates, the schema and the contract as proposed. Where the requirements
(foundations 1.10, 9 and 7.4, rule 3) write a finer rule, the code follows them: the
paper mandate, the middle office's reason, and a change of account that counts once the
holder made or confirmed it.

## Context

Foundations 9 (the owner, 2026-11-27): a retail investor pays by direct debit by default while
the total to pay, amount and entry fee, is at or below a threshold (50,000 euros, a parameter);
the transfer stays the investor's choice, and is the only method above the threshold and for
every institutional subscription. A collected debit counts as received after a clearing delay
(five business days, a parameter). A debit sent back by the payer's bank turns the order to the
transfer and tells the investor, the adviser and the middle office (N18). Foundations 6.4: a
rejected payment records which of the two it is, a transfer sent back by the middle office or a
debit sent back by the bank.

The owner, 2026-11-28: « pour un prélèvement, t'es obligé de signer un mandat de
prélèvement ».

## Decision

**The method of an order** is `answers.paymentMethod` (`direct_debit` or `transfer`; read by
`chosenMethod`, its default by `methodOf`, `payments/debit.ts`). Until the form is signed
it is an answer of the journey. With no choice it is the debit where the debit is allowed: a
retail order whose total is at or below its limit: the threshold, or the total of an approved
exception. A debit asked where it is not allowed is
refused; a debit chosen before a change of amount passed the threshold becomes a transfer with
that change. The signature writes the method on the order and refuses a debit the threshold no
longer allows. The two parameters are rows of the existing table
(`payments.direct_debit_threshold`, in minor units, and `payments.debit_clearing_days`),
positive whole numbers, the administrator's to change (BO-94).

**The mandate** is a row of its own (`mandate`): its reference (`DEMO-MANDAT-<order>`, then
`-2`, `-3` for the next ones of the same order), its order and holder, the creditor identifier,
the account it names (the IBAN and the account holder of the file's bank details the day it is
signed), its signature, the day signed, and once it is no longer in force the day it ended and
why. Its signature is a row of `signature` with the subject `mandate`: it covers the mandate's
reference, creditor, holder and account, never the order. An order paying by debit has one
mandate in force. It is signed:

- in the same act as the form, as a second signature, when the order pays by debit. On paper,
  only with a paper mandate uploaded with the form (`mandateDocumentId`), recorded for the
  holder at the form's date, its line `subscription.mandate_signed_offline`, the holder told
  (N16); with none the order pays by transfer. Its scan is enough, with no second look (the
  owner, 2026-11-28);
- later, by « Régler par prélèvement »: who may sign the order signs a mandate and only the
  mandate, by e-mail code or Face ID, and the form is not signed again. Never on the holder's
  behalf: not the middle office, not an adviser. A retail order, from the signature of its form
  until it is funded, whose total is at or below its limit that day, for which nothing was
  received, and whose holder's file names an account.

A form signed again does not sign the mandate again while one is in force, and a threshold
lowered since does not take that mandate away. With no account in the file there is nothing to
mandate: the signature of a debit order, and « Régler par prélèvement », are refused.

**After the signature of the form the method is no longer an answer**: a filling that names
another method is refused, and the method changes by two actions only, so that a debit never
comes without its mandate. « Régler par virement »: who may sign the order, or the middle
office on the holder's behalf with a reason (« Passer au virement »), which tells the holder
and the adviser as after a debit sent back (N18), while nothing is collected; nothing is
signed. « Régler
par prélèvement »: above. Each writes `subscription.payment_method_changed` with its cause;
the order stays signed, since the method is no part of what the form's signature covers
(`orderFingerprint`). The payment expected is rewritten by the new method, under the same
reference.

**A mandate ends** (`ended_as`) when the order leaves the debit: the holder's choice
(`holder_choice`), an amount raised past the threshold while the debit is planned (`threshold`;
once it is collected that filling is refused, `amount: debit_collected`), a debit the bank sent back (`debit_rejected`); when the account of the file changes
(`account_changed`); when the order ends without units (`order_ended`). Coming back to the
debit signs a new one. Each end writes `subscription.mandate_ended`.

**A change of bank account.** When the holder saves another IBAN (compared without spaces or
case; a whole one: its country's ISO 13616 length and mod 97, or the demo's zeros [P]) in
their current file, or confirms one entered for them (the block confirmed, or « nothing has
changed »), each mandate in force of the holder on the former account ends,
unless its debit is already collected; an account someone else entered suspends nothing
before. The order still pays by debit and waits for a mandate: its debit expected has no
mandate and no day, nothing can be collected, the read says a mandate is to sign. The investor
signs one once the account is reviewed (its block no longer `pending_validation`; until then
`account_in_review`, also for a form signed again, and the debit is not offered), or chooses
the transfer. Dropped: `account-not-kept`; its file refused: `file-refused-orders`.

**The clearing delay in a demonstration** (accepted). « Simuler un prélèvement » has three
cases on the existing simulation: `debit_collected` (the debit is `received`, with the day it
clears; the order waits and nothing more is expected), `debit_cleared` (matched now, its line
says `cleared: 'simulated'`), `debit_rejected`. Outside the simulation the daily run matches a
debit of an approved order whose day has come (`cleared: 'delay_passed'`); nothing collects a
debit at its planned day by itself. A debit collected is refunded with an order that ends. A
debit collects exactly what is expected: no wrong amount, no other payer, the middle office
cannot send it back, and no transfer is simulated while a debit is expected.

**The dates.** A debit is planned two business days after the approval of the order, or after
its mandate when the mandate is signed later; an order approved again plans its debit anew. It
clears the parameter's number of business days after the day it is collected. `plannedOn` and
`clearsOn` are calendar days in Paris (`YYYY-MM-DD`), Monday to Friday; public holidays are not
counted.

**The schema**, migration `0004_direct_debit`: the table `mandate` (one in force per order and
a unique reference, by two indexes; an end always with one of the five causes, by a check), and
three columns on `payment`: `planned_on`, `clears_on`, and `rejected_as` (`sent_back` or
`debit_rejected`), which a check allows on a rejected payment only. A payment keeps a copy of
its mandate's reference, day and creditor.

**The contract**, under `/v1/{audience}`. This amends the domain API decision
(`2026-11-26-domain-api.md`): `funds` has a seventh amount, and the two days above are calendar
days, not instants in UTC.

- `POST subscriptions/{id}/payment-method`: `{ "method": "transfer" }`, or `{ "method":
  "direct_debit", "signedWith": "email_code" | "face_id", "code" | Face ID's proof }`, which signs a mandate
  (also the one an order waits for after a change of account). It answers with the subscription
  as its reader reads it. Refusals, as `paymentMethod`: `not_direct_debit`, `debit_collected`,
  `already_direct_debit`, `transfer_only`, `payment_received`, `no_bank_account`,
  `account_in_review`; the back office's transfer asks for its `reason` (`required`).
- `actions/record_offline_signature` takes `mandateDocumentId`, a personal document of the
  holder, a scan of its own; refusals: `unknown`, `not_direct_debit`, `form_scan`,
  `already_used`.
- The read of a subscription gains `paymentMethod { method, directDebitOffered, threshold,
  mandate, mandateToSign }`: `mandate` is the one in force (reference, day signed, creditor,
  account holder, the last four characters of the IBAN); `directDebitOffered` says « Régler par
  prélèvement » is open, or before the signature that the debit may be chosen. In `funds`,
  `clearing`: the debits collected and inside their delay, counted apart from the money to
  check and taken off the remainder. Its payment gains `mandate`, `plannedOn` and `clearsOn`;
  the lines of an order's payments carry `rejectedAs`.
- `POST subscriptions/{id}/payment/simulate` takes the three debit scenarios. Refusals:
  `amount: transfer_only`, and as `scenario`: `debit_expected`, `no_debit_expected`,
  `no_debit_collected`, `mandate_required`, `not_due`, `delay_passed`.
- Filling an order refuses an unknown method (`paymentMethod: unknown`), a debit where the
  transfer is the only method (`transfer_only`, at the signature too) and, once the form is
  signed, another method than the order's (`by_its_action`), or an amount past the threshold
  once a debit is collected (`amount: debit_collected`). `payments/{id}/reject` refuses a
  debit (`payment: direct_debit`).
- The answer of the schedule run counts the debits it matched (`debitsCleared`).

**A debit sent back** is `rejected` with `rejected_as = debit_rejected`, at its date (`not_due`
before) or inside its delay (`delay_passed` after); never with no mandate. The order's method becomes the transfer and its mandate ends; the payment expected
next is a transfer to the order's dedicated IBAN, under the next reference. N18 goes to the
investor and the adviser (in the application, by e-mail E5 and by push), and the middle office
receives the task `debit_rejected`, closed if the investor comes back to the debit.

**The creditor identifier** is `FR00ZZZDEMO00`: a French shape, check digits no real one has
(rule 9).

## Reasons

- A table and not fields of the payment: a mandate outlives one payment (it will serve the
  capital calls of the same order), names one account, and is replaced by a new one.
- Five business days cannot be waited for in a demonstration, and a debit matched at once
  never shows the state INV-57 is drawn for.
- `clearing` is its own amount: nobody checks it.

## Not built

- The change of the account of an approved file (INV-45, rule 5: a code, then a review).
  Today the account is saved while the file is open; the rule above holds wherever it is.
- A debit sent back once matched (the payer's eight-week right).
- The collection of a debit at its planned day by a bank connector or a scheduled run.
- The debit of a capital call on the same mandate (with fund events).
- Public holidays among business days; that a Face ID device is the signatory's (mobile
  track).

## How it is held

`apps/core/src/domain/payments/debit.db.test.ts` (the services, the mandate and its table's
checks, the change of account, the read, the parameters, the daily run), with the unit tests
beside it, `api/backoffice-rights.db.test.ts` (the routes) and the migration replay.
