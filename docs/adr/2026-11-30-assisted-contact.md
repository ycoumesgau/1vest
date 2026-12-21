# « Demander à être contactée »: the contact request of the assisted path

Status: accepted. The owner accepted its shape on a card of 2026-11-30 at 12:43 UTC (« Oui, comme
proposé » on « Valider la forme de « Demander à être contactée » du parcours accompagné ? »). It
amends `2026-11-26-domain-api.md` (three routes). Later readings of the session, marked [P], are
API shapes the owner leaves to it (30 November, 12:46 UTC).

## Context

Investor PRD section 5 lists the cases the model holds and the demo does not run to the end: two
holders, a minor, a protected adult, a dismemberment, a company of a retail client, units held at
a bank (INV-51), a United States person (INV-41, INV-44) and an account outside the EU and the
EEA (INV-45). Each ends on « Cette situation est prévue » and « a contact request that creates a
task for the middle office » (the assisted path). D1 draws it as `BrancheAssistee`, opened from
INV-51 and from `ResidenceFiscaleEtatsUnis`: an optional message, and how to be contacted, by
e-mail or by phone. The core had no way to ask.

## Decision

- **`POST /v1/investor/holders/{id}/actions/request-contact`** `{ case, channel, message? }`, by
  the client on her own holder (404 otherwise, and for any other audience). `case` is one of
  `joint`, `minor`, `protected_adult`, `dismemberment`, `company`, `administered`, `us_person`,
  `outside_eea`, and [P] `not_suitable` (INV-47), `transfer` (INV-21), `trust`, `foreign_chain`,
  `us_entity`, `nominee`, `investment_fund` (section 10.4); `channel` `email` or `phone`; `message` at most 2 000 characters, trimmed, empty
  as none. 201 `{ taskId, requestedAt }`; 400 with the field named; 400 `channel: no_phone` when
  she asks for a call and neither her file (INV-42) nor her account (the sign-up's mobile) holds
  a phone; 409 `contact_requested` while a request's task is open on her current file, with
  `request { requestedAt, channel }` (that request).
- **Her open request on `GET holders/{id}`** (D1 v211 ContactEtats « Votre demande est en
  cours »): `contactRequest { requestedAt, channel }` while its task is open, else null; for
  the person herself only, absent for any other reader.
- **`POST /v1/backoffice/tasks/{id}/contacted`** `{ note? }` (« Cliente contactée »): a member of
  the middle office closes the task once it contacted her; the note is staff's, on the task's
  line. Another kind of task, or another team, is not found; a closed task answers 409. Any
  member of the team closes it, as BO-10 lets any member take a task (owner, 29 November): it
  is the act of the task's subject. The task is never closed by her file's approval or refusal
  (`keep` in `files/service.ts`).
- **No schema change.** The request is a task `assisted_contact` for the middle office on her
  current file, and a line `holder.contact_requested` of her history, `after { case, channel,
  told, taskId }` ([P] `told` and `taskId`), her message as its `reason`; `told` is who was told when she asked
  (`referent` with `referentId` and `firmId`, `firm` with `firmId`, or `none`). Staff read it
  all; she reads `after { case, channel }`, without the message, as every `reason` outside the
  shared ones (`reads/index.ts`); her firm,
  or another investor reading her holder, reads only `after { channel }` [P], not her case, a
  firm from the day she joined it, as her switch (`reads/switch.ts`). Every staff role reads the
  message, as every staff line. The timeline holds no address (`2026-11-29-demo-guards.md`) and
  is append-only [P]: an e-mail address or a phone number (French, or with + or 00, whatever its
  separators) in her message or in the middle office's note is written `[email]` or `[phone]`
  (`assisted/addresses.ts`); a date, an amount, a company number stay.
- [P] **`GET /v1/backoffice/tasks/{id}`** (BO-26 « Demande de contact », open or closed), for the
  middle office only, as `contacted`; another kind of task is not found: `{ id, kind, status,
  holderId, createdAt, doneAt, doneBy { id, name } | null, note, request { lineId, case,
  channel, message, requestedAt, phone } | null, told }`. `phone`, for a call, is the one
  she can be called on now by the rule `requestContact` applied (her current file's, else her
  account's), read as a staff read of her file (traced) and masked as her contact block is
  for staff (demo guards). A line written before `taskId` existed reads `request` and `told`
  null. `told` gives `referent { id, name, gender }`
  and `firm { id, name }` by name. Staff also read, in `holders/{id}/timeline`, the line
  `task.done` of each of her contact tasks (« Cliente contactée », the note), subject
  `{ type: 'task', id, kind }`; it is a staff line, read by no one else.
- **Her adviser is told** (« traitée avec votre conseiller ou avec notre équipe »): her referent,
  or her firm's advisers when she has none or he left the firm [P] (as `introductions`), by the notice `CONTACT_ASKED`, in the app only, which
  names neither the case nor her words (foundations 12). A direct client's request tells no one
  but the middle office.
- **One request open at a time**, so that a second tap does not open a second task; once the
  middle office closes the task, she may ask again.
- **Her message and her case are staff's**, not her firm's: the notice tells the adviser to look
  at her record; what she wrote, or why she asks, may concern the house alone (a United States
  status, a protection). Her adviser learns it from the middle office, if it concerns him.
- **By phone, for an account created by sign-up**: staff read her number masked (demo guards);
  in the demo nobody calls, and the task records that she was contacted.

## How it is held

- `apps/core/src/domain/assisted/assisted.db.test.ts`: who may ask, the fields and their bounds,
  the phone of her file or account, the task, the notice (referent, firm, no one; no e-mail, no
  params; a referent who left), the refusal while open and only by her own open request, who
  closes it, the line as each audience reads it, the addresses masked, a firm she joins later,
  her file approved then refused with the task kept open, her open request read by her alone
  and named in the 409; the middle office's read of the task, open and closed, who was told,
  the phone chosen and masked, the closed line on her history for staff alone;
  `addresses.test.ts`, the masking; `api/answer.test.ts`, the 409's body.

## Consequences

- The back office lists the task with the others of the middle office; its label
  (`bo.task.assisted_contact`) and the screen that shows the request are the back office's.
- The task has no due date yet: `work.task_delays` gives one to « Proposer un conseiller » only
  (#263).
