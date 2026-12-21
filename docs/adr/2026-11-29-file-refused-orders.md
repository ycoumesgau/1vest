# A file refused after an order was signed

Status: accepted by the owner, 2026-11-29 (issue #153, point 5), on the card « Si le dossier du
client est refusé après sa signature, que devient l'ordre ? »: « On garde la règle des PRD :
l'ordre passe à « refusé » et aucun virement n'est demandé. L'équipe paiements corrige le code,
qui demande aujourd'hui un virement. » The rule is the investor PRD's edge case: « The file is
rejected after the order was signed | The order moves to `rejected`. » How the code reads it is
proposed below. The owner then accepted the proposals of #153 (comments of 08:47 and 08:56
UTC), 2026-11-29, on the card « Valider mes propositions sur l'ordre dont le dossier est refusé ? »:
« Oui, comme proposé », whose consequence read « Le refus du dossier par la conformité refuse
aussi les ordres signés non financés, et l'argent reçu est remboursé. Un ordre déjà financé est
laissé au middle office. »

## Context

Compliance rejects a file in review (`rejectFile`); a rejected file has no transition out. The
gate of the file (`investor_file`) holds an order from `approved` (retail) or
`compliance_approved` (institutional), so an order signed before the refusal could never be
funded, yet it stayed open, and one waiting for a new account was asked a transfer.

## Decision

**Accepted.** When compliance rejects the holder's current file, the holder's orders already
signed (`signedAt` recorded, an order taken back after its signature included) and not funded
move to `rejected` in the same transaction, approved ones included, each with the shareable
reason, and nothing is asked for them. No units: what they received is refunded (a debit
collected inside its delay included), the payment expected cancelled, and the mandate and a
debit above the threshold end (`order_ended`). A funded order is left to the middle office, who
refuses it from `funded`, then refunds it.

**Accepted: how.** In the same transaction as the refusal, the file locked first, then each
order (`rejectSignedOrders`, `files/service.ts`). Each order whose status is open to a change of
method (`METHOD_OPEN`: `awaiting_investor`, `awaiting_adviser`, `awaiting_signature`,
`under_review`, `info_requested`, `approved`) moves by `move` to `rejected`, a terminal exit
(foundations 6.1), with the file's reasons and its line `subscription.rejected` carrying the
cause `file_rejected`, whatever its method. This path adds exits the back office's « Refuser »
does not offer (`approved` and the `awaiting_*` statuses). Then `refundPayments`, as at any
refusal. The holder is told by the refusal's notice (N13); no transfer and no N18. A former file
refused moves nothing.

**Proposed: readings beyond the owner's words.** An order whose signature a correction set aside
(its form to be signed again, `signedAt` cleared, its transfer still expected) counts as signed:
its signature is read from its timeline (`subscription.signed`, `subscription.signed_offline`).
Every terminal status is left. An order never signed stays in its journey and cannot pass the
gate of its file; an order holding money was always signed, since money is asked only from
`approved`.

**Asked: an institutional order.** Whether an entity's file refused refuses its institutional
orders the same way, a `commitment_confirmed` one left to the middle office as a funded order
is, is put to the owner (#153). Until he answers, an institutional order is left as it is,
`signed` or confirmed.

**Accepted: a funded order.** The machine's `reject` opens from `funded`. The service refuses it
there, and the read does not offer it (`actions`), unless the holder's current file is refused
(`fileRefused`, `subscriptions/service.ts`, which asks for a current file refused); a former
file refused opens nothing. It is the middle
office's (`subscription.check`), with an internal and a shareable reason, then `refundPayments`.
Its line carries no cause, as the back office's own refusal. Centralisation holds a funded order
of a refused file at its gate meanwhile, and nothing tells the middle office it waits. Its screen
is owed by the back-office design pass (#170).

## Reasons

A refused file cannot fund an order: asking a payment would make the client pay money to be
returned. Ending the order at the refusal keeps it from waiting behind a gate that never opens.

## How it is held

`payments/debit.db.test.ts`, « a file refused after the signature, or a change of the bank
account dropped »: the orders under review, approved, with a debit collected, by transfer, and
taken back after their signature are refused with the
cause, the shared reason and nothing owed, the debit refunded and its mandate ended, N13 and no
new N18 on any subject; an order unsigned, cancelled or funded is left; a statement rejected or
waived and a former file refused refuse nothing; « leaves a funded order to the middle office…
»: no refusal from `funded`, and none offered, while the current file stands or for a former
file refused; compliance cannot; the middle office can once the file is refused, with both
reasons, the money refunded, the mandate ended, N13. `subscriptions/machine.test.ts` pins
`reject` from `funded`. `subscriptions/institutional.db.test.ts`: a signed and a confirmed
institutional order are left.

Not shown: an order signed after its file was refused waits behind the gate with no rule ending
it, as before this decision; a funded order paid by transfer is refused through the same
`refundPayments`, not exercised on its own.
