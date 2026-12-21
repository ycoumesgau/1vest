# A change of account refused or dropped

Status: the principle accepted by the owner, 2026-11-29; how it is read in the code proposed.
He follows the recommendation put to him on issue #82 (comment of 2026-11-28, section 4) and
on a decision card of the same day: « Paiements : si le nouveau compte d'un client est refusé,
l'ordre passe-t-il au virement (recommandé) ou attend-il un nouveau mandat ? […] Je suis vos
recommandations sur ces points. » The card read: « Au refus du compte, ou une fois le délai de
relance passé, l'ordre passe au virement ; client et conseiller sont prévenus. Le prélèvement
reste possible avec un nouveau mandat. » This decision amends `2026-11-27-direct-debit.md`.

## Context

`2026-11-27-direct-debit.md`: once the holder made or confirmed a change of the file's account,
each mandate in force on another account ends (`account_changed`), unless its debit is
collected; the order still pays by debit and waits for a mandate on the new account, which the
investor signs once the account is reviewed (its block no longer `pending_validation`, which
the approval of the file gives). Until now an account never reviewed left the order waiting
with nothing to sign and no one told.

## Decision

**Accepted: what turns.** Each order of the holder still open to a change of method and paying
by debit, waiting for a mandate on the new account, turns to the transfer, as after a debit sent
back: its line `subscription.payment_method_changed` gives the cause `account_dropped`, the
payment expected becomes the transfer to the order's dedicated IBAN, and the holder and the
adviser are told (N18, no amount). Coming back to the debit is « Régler par prélèvement »,
which signs a new mandate once an account is reviewed (INV-57).

**Refused: no branch of its own today.** No action refuses an account alone: an account is
refused with its file, and a file refused refuses the signed orders instead
(`2026-11-29-file-refused-orders.md`, the owner's later answer). The turn « au refus du compte »
has no trigger until the middle office reviews an account on its own (INV-45, rule 5; #153,
point 4).

**Proposed: which orders turn.** An order in `METHOD_OPEN`, paying by debit, with no mandate in
force, whose last mandate (the last entered: a paper one may carry an earlier date) ended with
the change of account. Left as they are: a debit collected kept its mandate (`accountChanged`);
an order not signed yet has had no mandate, and its signature already waits for a reviewed
account (`account_in_review`); an order cancelled or funded. An approved debit above the
threshold stays, since no switch to the transfer ends it (`2026-11-28-debit-above-threshold.md`).
Nothing turns once the account is reviewed.

**Proposed: dropped** (`turnDroppedAccounts`, the scheduled run, before the debits cleared):
the current file's account waits for its review, the holder has something to do, and their wait
has ended. They have something to do while the file is in their hands (`draft`,
`info_requested`, `update_due`), or while a statement of the account (`bank_statement_header`)
rejected is asked again of them (N3), the file in review. Their wait ends at the latest of: the
reminder delay of the work queue (`work_queue.reminder_days`, its `remind`, 7 days by default,
BO-94) after their confirmation of the change (a change entered for them counts once
confirmed); the same delay after each such statement rejected; and the same delay after the
due date of each open request on the file (`dueOn` at 00:00 UTC, or the delay after it was
opened, as the reminders read it). A request is reminded at its due date (N12), so with a run
each day the holder has a full delay after that reminder before the order turns: « une fois le
délai de relance passé ». A run started late after both dates sends both at once. Another item rejected, or any other wait for the back office, is never a change
dropped. The run's answer is unchanged; the run is started by an administrator until it is
scheduled (`STATE.md`).

**Locks.** The turn reads the holder's current file under a share lock before it locks the
orders, as `saveBlock` and `rejectFile` take the file first. Every write first takes the
register's advisory lock (`atomically`), so writers do not run side by side.

## Reasons

An order never stays waiting for a mandate no one can sign, and an account the holder said is
no longer the one to debit is never debited. The delay is the one the work queue already gives
a holder before a reminder, and a drop never comes with the reminder itself.

## How it is held

`apps/core/src/domain/payments/debit.db.test.ts`, « a file refused after the signature, or a
change of the bank account dropped »: dropped after the delay counted from the holder's
confirmation, a statement rejected, or a request's due date plus the delay (the day of the
bound to the millisecond, and N12 on the due date with nothing turned), not while the file waits
for the back office, nor once the account is reviewed, nor on a debit collected on a later
mandate, once only; the transfer to the dedicated IBAN and N18 to the holder and the adviser;
an approved debit above the threshold survives the turn.
