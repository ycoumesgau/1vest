# A direct debit above the threshold

Status: accepted, 2026-11-29. The owner opened the exception (issue #82, his answer of
2026-11-28), chose who approves (compliance, another person: a decision card of 2026-11-28), and
accepted the rest as built (the table, the contract, the ends: a decision card of 2026-11-29).

## Context

Foundations 9 sets a threshold (50,000 euros, a parameter): above it, and for every
institutional subscription, the transfer is the only method (`2026-11-27-direct-debit.md`). The
owner, 2026-11-28: « ça peut être initié depuis le back office au-dessus de la limite. Il peut
y avoir des cas où on a l'accord du client et on pense que ça va passer, auquel cas on peut
demander le prélèvement. Ça met juste une alerte comme quoi on dépasse le seuil et on obtient
une validation. Voire même, à ce moment-là, effectivement, t'as une escalade avec une double
validation du supérieur. »

## Decision

**An exception of its own** (`debit_exception`, one row per request): the order, the total to
pay when asked (amount and entry fee, in minor units), the reason, who asked and when, the
decision (`approved` or `refused`), who decided, when and with which reason, and, once no
longer open, the day it ended and why (`total_raised`, `order_ended`, `order_funded`,
`debit_rejected`). One exception asked, or
approved and in force, per order (a partial unique index). The table refuses a decision by the
user who asked (`debit_exception_other_user`), a decision without its author and time, and an
end on a refused exception.

**Asked by the middle office** (`payment.ask_debit_exception`): on a retail order with a holder,
from its draft until it is funded, whose total is above the threshold of that day, while
nothing was received for it, with a reason (the client's agreement). The answer is the alert:
the threshold and the gap. A task asks compliance (`debit_exception`); it stays open while the
order moves to its next owners. The timeline lines of an exception are the back office's alone.

**Decided by compliance** (`payment.decide_debit_exception`), as another person: the user who
asked never decides, whatever roles they hold. The owner chose it on a decision card of 2026-11-28, over an
administrator, two approvals, or the asker alone once the alert is read: compliance already holds
the second approval of a payment (another payer, BO-80). A refusal takes a reason; an approval may. An approval checks again
that the order is open and that nothing was received.

**What an approval opens:** the limit of that order becomes the total approved
(`debitLimit`, `payments/debit.ts`), wherever the threshold decides (the filling, the
signature, « Régler par prélèvement », the read). It signs nothing: the client still signs the
mandate, with the form or later, since a mandate is never signed on someone's behalf. An
exception only asked opens nothing.

**When it ends:** the order's total rises above the total asked (asked or approved; the order
turns to the transfer as with the threshold, and compliance's task closes); the order ends
without units (rejected or cancelled, with its payments); an approved one ends when its debit
is sent back by the bank (`debit_rejected`: the approval rested on « on pense que ça va
passer », and another debit asks for a new one); one only asked ends once the order is funded
(`order_funded`); an approved one stays once funded, as the record of what the debit rested on. A lower total keeps it. After a refusal, the middle office may ask
again. A draft deleted takes its exceptions with it.

**The contract.** `POST subscriptions/{id}/debit-exception` `{ "reason" }` (201, the row with
`threshold` and `gap`); `POST subscriptions/{id}/debit-exception/decision`
`{ "decision": "approve" | "refuse", "reason" }`. The read of a subscription gains
`paymentMethod.exception` for the back office (`status` asked, approved or refused, `total`, `reason`,
`askedAt`, `decidedAt`, `decisionReason`: the latest one not ended, so a refusal is read
until the middle office asks again; `null` for the other audiences and once ended), and
`directDebitOffered` reads the limit. Refusals: `reason: required`, `total: within_threshold`,
`paymentMethod: transfer_only` (institutional), `paymentMethod: payment_received`,
`exception: already_open`, `exception: none_asked`, `exception: asked_by_you`.

**Not built:** the screens (BO-21's action and alert, compliance's task; proposed in the
back-office design pass, canvas version 50, not yet confirmed); no notice tells the client,
whose agreement the middle office already holds, and the middle office reads the decision on
the order; a later capital call does not read the exception (asked in issue #82).

**This decision amends** `2026-11-27-direct-debit.md` (above the threshold the transfer is the
only method, « Régler par prélèvement » at or below it, the fields of the read), the payment
rights of `2026-11-25-auth-and-access.md` and the routes of `2026-11-26-domain-api.md`, which
name it; in the requirements, foundations 9 (method, « Régler par prélèvement ») and the
method's line of INV-52 and PAR-31, written there on 2026-11-29 (PR #120). A write answers the
exception as the read shows it, with the alert's `threshold` and `gap`.

## Reasons

A table and not fields of the order: an exception has two authors and its own life (asked,
decided, ended), and a refused one stays as evidence beside the next. The limit raised for one
order, rather than the threshold bypassed, keeps every rule of the debit in force: the mandate,
the clearing delay, a total that rises is caught.

## How it is held

`apps/core/src/domain/payments/debit-exception.db.test.ts` (who asks and decides, the alert,
the four eyes in the service and in the table, each check of the table and its index, a refusal
read, the debit opened to the total asked and no more,
the ends, « Régler par prélèvement » after an approval) and the routes in
`apps/core/src/api/backoffice-rights.db.test.ts` (rights, the alert, institutional refused).
