# The audit log's search (BO-91)

Status: accepted (2026-12-03). The owner's rule of 30 November (#288,
`docs/external-workstreams.md`) leaves the technical shape of a contract (routes, fields, names,
with no product stake) to the session;
what the screen shows is drawn in D3 `BO-91-journal` and `BO-91-etats` (v168). It amends
`2026-11-26-domain-api.md` (lists by cursor) for this list only, as
`2026-12-02-redemption-states.md` does for its own.

## Context

BO-91 searches the timeline by user, subject, kind and period (back-office PRD, BO-91), for the
administrator and compliance. The register's export (`2026-11-29-register.md`) already gives
them the whole chain as a workbook; the screen shows a line's who, on whose behalf, subject,
action, what changed and why.

## Decision

- **`GET /v1/backoffice/audit`**, right `audit.read`. Filters: `user` (an account's id, the
  lines it wrote; the screen offers the staff accounts), `subject` (part of a name or a
  reference, any case, `%` and `_` as typed: the line's holder or the one it was written for,
  its subject, or who wrote it, an account by its name or a connector by its words, as D3 v168
  says « Investisseurs, conseillers et connecteurs se cherchent par « Sujet » »), `kind`
  (`decision`, `change`, `on_behalf`, `access`, `payment`, `parameter`), `since` and `until`
  (ISO instants, `until` excluded). Anything malformed is a 400, `kind=other` too.
- **By page, not by cursor**: `page` (from 1, at most 1,000,000) and `perPage` (25, at most
  100); the answer has `items`, `total`, `page`, `perPage`, `users`, every staff account for
  the filter with `disabled` (D3 v168 « , désactivé »). Newest first.
- **A line serves coded fields only**: `status`, `paymentMethod`, `escalation`, `vigilance`,
  `role`, a block's `kind`, each a code (`^[a-z][a-z0-9_]{0,63}$`), and `why`, a payment's
  coded mismatch or a piece's refusal code (but `other`, whose reason is typed). Never the raw
  before and after. The typed `reason` is served, but not on `holder.contact_requested`,
  `task.done` or `task.assigned` (BO-26 keeps them to the middle office).
- **What tells the vigilance level stays compliance's** (`2026-11-25-auth-and-access.md`): for a
  reader without `file.sensitive.read`, the lines `screening.*`, `COMPLIANCE_ONLY_LINES` and any
  line naming a `COMPLIANCE_ONLY_BLOCKS` block are left out, as the subject's history does.
- **The register's own entries** (`register.*`) are left out until the owner answers open point
  23 (#161).
- **The export stays the whole register** (`2026-11-29-register.md`), asked by `POST` since it
  writes its own entry, open whatever the table shows: D3 v170 (#678) draws its note without a
  count, its failure without « réduisez la période », and the note under the table saying that
  the file holds the lines the table keeps to compliance, to compliance as to the
  administration.
- **A line's kind**, first match wins: `other` for an action with no words
  (`bo.audit.action.*`; D3 v168 state 7, in no family of the filter), on behalf (written for a
  holder), payment, parameter, access, decision, change.

## Reasons

- A numbered page is what the frame draws (« 1 2 3 »); a cursor cannot jump to page 3.
- The before and after hold amounts, addresses and answers the screens of their subjects mask
  or keep to some roles; a code says what changed without them.
- An on-behalf line is the frame's « Saisie pour le compte de » whatever else it does.

## How it is held

- `apps/core/src/domain/audit/search.db.test.ts`: the S-A step found with who and on whose
  behalf, the filters, the bounds, the 400s, the register's entries, compliance's lines and the
  private notes per reader, an access named and found by its person, an author and a
  connector found by « Sujet », an action with no words, a refusal's code, a piece's id
  checked, the rights, a disabled account.
- `apps/core/src/domain/audit/search.test.ts`: the coded fields and reasons.
- `tests/structure/audit-actions.test.ts`: every code `core` writes has its words.
