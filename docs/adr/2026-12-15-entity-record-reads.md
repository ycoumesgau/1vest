# What each staff role reads on an LP entity's record (BO-33)

Status: **accepted** (15 December 2026). The reads follow the frames of pass D3 that the owner
froze (v92 « Fiche entité », v226 `BO-33-entite-etats`), which draw the record for the roles that
read the file; the shape of the read is the session's technical contract. It refines, for this
record only, `2026-11-25-auth-and-access.md` ("the rest of the staff reads the file's status")
and `2026-12-06-company-register.md` (the file's `registers`, compliance's alone).

## Context

BO-33 shows a legal entity holder to the staff, read only: its file, identity, ownership,
people and signing powers. Compliance decides all of it in BO-42 (`files/{id}/ownership`,
`files/{id}/registers`, compliance's alone). The record must say where the entity stands to
the middle office, which prepares and follows LP subscriptions, without handing it
compliance's working material (sources, deciders, reasons, matches, register gaps).

## Decision

- **`GET /v1/backoffice/holders/{id}/entity-record`** (`institutional/entity-record.ts`), by
  `holder.read`; 404 for a person holder, another audience or a role-less session.
- **Compliance** (`readsSensitive`) reads the record whole: the screening's matches to review,
  counted, and the first one, the link to BO-42.
- **A role with `file.read` (the middle office)** reads, as D3 draws it: the file's status,
  since when and by whom (the second look's approver when there is one); the next review; the
  screening's last date and whether matches await review, not how many; the identity the
  register answered at the sending, never its gaps or points; the ownership once compliance
  validated it, drawn links and retained owners only, without sources, deciders, refusals or
  reports (`drawnOf`); a graph not validated shows only its counts; the people and the powers
  compliance accepted, and under a signature by delegation the delegate whose power compliance
  accepted (D3 v239 3); the regulated status and the investor category as compliance decided
  them (BO-42 block 5), as D3 v92 draws them in the head, without who decided. The read is
  traced as a staff read of the file (`authorize`).
- **Sales and administrators** (no `file.read`) read the file's status alone, the declared
  identity, and nothing of the screening, the registers, the ownership, the powers (nor
  « représentant légal », which tells one), the signature rule or its delegate, or block 5's
  decisions (D3 v239 7). With no file yet, the role alone decides (`file.read` among its staff
  rights). The holder's read (`getHolder`, BO-31) and an institutional order's check lines 15
  and 16 follow the same rule for the signature rule and the investor category (#1287).

## Consequences

- No new right: the record composes `file.read` and `readsSensitive` as they stand.
- A new field of the record is placed by this list; review holds it.
- A node of the drawing opens the holder it is; where an organisation or a person is several
  holders, the first created.
- This record does not narrow the team's read (`client-groups/{id}/team`), which gives every
  staff role the accepted powers; that read keeps its own rule.

## Check

`apps/core/src/domain/institutional/entity-record.db.test.ts`: the four roles, the role-less
session, the middle office's sanitised ownership and uncounted matches, the reduced record of
sales and administrators, and `drawnOf` on a synthetic graph.
`apps/core/src/domain/reads/holder-file-facts.db.test.ts` and the sales view in
`apps/core/src/domain/subscriptions/institutional.db.test.ts`: #1287's reads.
