# « Modifier » on a card of an entity's update

Status: accepted (2026-12-15). #1224 asked for « Enregistrer » on a section opened from an
entity's update (INV-71, D1 (suite) v61 states 4 a to 4 f); the shapes below are the session's
(the project's rule: the technical form of a contract is decided without the owner).

## Context

An entity's update (INV-71) lists six cards. « C'est toujours exact » confirms one as it is;
« Modifier » sends the team to the card's section, where it changes what changed. D1 (suite) v61
then draws a section in update mode: a bar that names the changes (4 a), « Enregistrer » that
refuses while nothing changed (4 b), a card « Modification en cours » that holds the send (4 e),
« Annuler la modification » that puts the section back as it was (4 f), and a card « Modifié »
once saved (4 d). The entity's sections write as they are filled, block by block; nothing kept
what they held when « Modifier » was pressed, so neither the change line nor the cancel could be
built.

## Decision

- **A table `app.entity_update_edit`** (migration 0095): one row per card and « Modifier »
  pressed, its `snapshot` (what the card's section held then, as JSON), who started it and when,
  and how it closed (`saved`, `cancelled`). One open row per file and card.
- **`POST holders/{id}/entity-file/update/sections/{card}/start | save | cancel`**, for the team
  that can prepare the entity's file, on its current file with an update open (409 `wrong_status`
  otherwise). `start` answers as it is when a change is open; it closes a change an earlier update
  left open. `save` is refused with 409 gate `nothing_changed` (4 b) and `answers_missing` while
  the section owes an item. `cancel` restores the snapshot.
- **The diff** is computed on read (`edit.changes`), comparing rows by their content with sorted
  keys: a person, a name, a link, the signature rule (on « Personnes »), a piece, a field.
- **A card 1vest accepted reopens at `start`**: its accepted items return to `received`, so the
  section opens to the team. `save` gives a decision back to an item whose piece did not change,
  unless a person, a link or the rule changed (the review is then owed again); `cancel` and a
  confirmation of an unchanged card give every decision back.
- **A cancel puts back only what the team wrote** since `start`: its own links still undecided,
  the names of persons it added, the persons it added, the pieces it filed (marked deleted). It
  leaves what 1vest or another entity wrote: links validated or refused since, a piece the staff
  withdrew or filed (BO-70), another holder's organisations.
- **`TEAM_OPEN`** (`draft`, `info_requested`, `update_due`, `restricted`) replaces
  `OPEN_TO_HOLDER` in the entity's writes; `restricted` opens a section only from the update.
- **The send closes every change left open**, restoring it, before it consumes the confirmation.

## Reasons

A snapshot per card is the smallest thing that gives the designed change line and cancel; a
version per block (the person's update, `2026-12-08-update-cancel.md`) does not cover the
entity's links, persons and items, which are rows of their own. Reopening at `start` lets the
team change a section 1vest accepted without a second gesture; the alternative (keep the
acceptance until « Enregistrer ») was put to the owner on 15 December 2026.

## Consequences

Unlike the person's update (« a document is never deleted by a cancel »), a piece the team filed
in a change it cancels is marked deleted: 4 f draws the section back as it was. A change opened by
someone else of the team is the team's: anyone of it saves or cancels it.

## How it is held

`entity-update-edit.db.test.ts`, `entity-update-reopen.db.test.ts` and `entity-update.db.test.ts`
(full level), each guard seen red under a mutation named in the pull request.
