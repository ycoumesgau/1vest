# A request's addressee, its calendar, and the lines of its end

Status: accepted (2026-11-30). The shapes are the session's to decide: the coordinator's
instructions of 30 November for the core of lot 3 (a form of fields is a technical contract
left to the tracks), and its asks of the same day for BO-21 « Demandes » (D3 v120): the
addressee named with its firm, the calendar of an open request, `request.answer` for the middle
office, and the line of a request's end in the order's history.

## Context

BO-21 « Demandes » shows who a request waits on, when it is reminded and escalated, and lets
the middle office answer for the person asked (« Répondre pour son compte », foundations 7.1).
The daily run (`domain/work/reminders.ts`) already reminds and escalates, from the work queue's
delays (BO-94); nothing served its dates, and the middle office held no `request.answer`. A
request that ended wrote its line under the request only, so the order's history did not say it.

## Decision

- **`GET requests/{id}` gains `addressee`**: `{ userId, name, firm }`, the firm being the
  addressee's live firm membership, the oldest if several; `null` when the request names a role
  only. Every audience that reads the request reads it. To the back office only, `role`
  (`preparer`, else `signatory`) when a file's request goes to one of the holder's people (D3
  v187 `BO-42-registres-etats` 5, « Paul Estève, préparateur »); absent otherwise.
- **It gains `reminders`, to the back office only**: `{ remindOn, adviserOn, officeOn,
  remindedAt, adviserRemindedAt, officeTaskAt }`, computed by the daily run's own rule from the
  due date (or the opening plus the reminder delay) and the escalation delay: the adviser's day
  for a request to a firm's client, the middle office's after it. `remindOn` is `null` when no
  person is asked, since the run reminds nobody then. The whole is `null` once the request is no
  longer open. The sent dates are the first N12 notice to each, and the middle office's task.
- **The middle office holds `request.answer`** (`access/policy.ts`). It is never a request's
  addressee: its answer is always on the addressee's behalf, `request.answered_on_behalf` with
  the addressee's role, whoever was asked; the holder is named on the message only when the
  holder was asked (7.4).
- **The end of a request on an order is also a line of the order**: `subscription.request_closed`
  with `{ requestId, how, status }`, `how` being `answered`, `answered_on_behalf` or
  `cancelled`, and `status` the one the order holds once the request ends, moved or kept, so
  that the back office can always write « l'ordre est passé à … »; a cancelled one adds its
  cause. The text of the line is the back office's (`bo.event.subscription_request_closed`).

## Consequences

- A screen of another audience that needs the calendar asks for it: it is not served there.

## How it is held

`domain/reads/details.db.test.ts`, `domain/documents/paper.db.test.ts` (the lines of an end)
and `domain/access/isolation.db.test.ts` (the right).
