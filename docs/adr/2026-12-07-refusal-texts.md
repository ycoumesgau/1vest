# BO-94 « Conformité »: the texts of a refusal, the validity of the pieces, the shareable reasons

Status: accepted (2026-12-07). House parameters and their contract, the sessions' to decide
(owner's delegation of 30 November 2026); the owner's rule of 2 December 2026 that the demo
follows real practice. Issue #574 (lot 9); D3 v172 `BO-94-parametres`, v189 `BO-94-motif`,
`-validite`, `-partageable`, v190 `BO-94-conformite-etats` states 2 to 4, v191
`BO-41-refus-motifs-etats` and its corrections.

## Context

Until now the text a client reads when a piece is refused, the age past which a proof of
address is too old, and the reasons a refused file may share were written in the code. BO-94
draws them as compliance's settings, each text in French and in English, since the client's
space exists in both.

## Decision

- **`compliance.refusal_texts`**: for each reason but « Autre », its text in French and in
  English, each required, trimmed, 300 characters at most. « Autre » has none: its text is
  typed at each refusal. The defaults are the canvas's texts, English beside them.
- **The reader's language**: `GET /v1/backoffice/refusal-texts?requirement=…|?file=…` serves
  the texts in the language of whoever reads the refusal: a piece's to who provided it
  (`providerOf`), a file's to the holder's first preparer or signatory. The back office's only,
  and only a role that reads the holder's file (`file.read`: middle office, compliance); another
  audience or role is answered 404, as a missing item is. « Refuser la pièce » fills its message from it, and the
  file's refusal offers its shareable reasons from it, the chosen one's text under the field.
  A file is refused only with a reason the list holds, in French or in English: `core` answers
  `sharedReason: required` without one and `not_listed` for any other text, since the client
  always reads why (back-office PRD, principle 6). With none listed, the refusal waits for one:
  a warning says so and the dialog is held; D3 v191 state 2 draws a refusal without a reason,
  which the PRD does not allow, and the owner is asked to choose (until then, the PRD holds).
  Not read, the refusal waits too, « Réessayer » (D3 v191 state 3). `core` stores the text as
  sent: a refusal already sent keeps its text when the setting changes. The settings link
  shows to the administrator only, who alone opens BO-94 (as #816).
- **Validity**: `file.proof_max_months` stays the bills' months (the portals read it);
  `file.piece_validity` holds the months of a home insurance certificate and of a company
  register extract (1 to 24), and the reason the reading proposes past each row's rule (never
  « Autre »). The tax notice and the identity card keep their own rule; the card's extension of
  decree 2013-1188 is `file.id_card_extension`. Home insurance defaults to three months, as INV-42
  rule 2 and D3 v191 say (v172's « 1 an » was an error). The register extract, undated until
  now, is read with its date (the reading's prompt asks it) and checked at three months as drawn.
  `file-choices` serves home insurance's months beside the bills', and the back office's entry
  and the adviser's help hold each kind to its own. A tax notice is the latest received: the one
  of the previous year's income, or of the year before until 30 September (D3 v191); the reading
  reads the year of the income printed on it and, without it or with a year not before the
  submission's, proposes nothing. A notice keyed by hand (BO-21's entry, the adviser's PAR-24)
  is taken at any date, as before: the entry has no income-year field, and adding one is a
  screen D3 has not drawn.
- **Bounds.** No text sets them: the months are house values (1 to 24, the bills' existing
  bound); 300 and 60 characters are the canvas's counters; 30 reasons keeps the refusal's list
  one that can be read through. At 30, a note takes the place of « Ajouter un motif » (D3 v191).
- **`compliance.shareable_reasons`**: a list of 30 at most, each a label of 60 characters,
  once in the list (case, accents and spaces aside: `labels_once`), and its two texts. The
  canvas's reading starts empty; the seed holds the three D3 v191 draws for a file. They are offered only when a file is refused (BO-41, BO-42), as the
  panel's note says; a subscription's refusal (BO-21) keeps its own list. BO-41 and BO-42 refuse
  a file through the same dossier page. Refusing one piece from BO-41's own panel keeps its
  reason-only form for now; wiring it to these reasons and texts follows in #574.
- **A panel saves only what it changed**, over what `core` holds at that moment, so that a
  colleague's change to another entry since is kept; two saves of the same entry, the last
  wins. A shareable reason is found by the label the panel showed. The validity panel writes
  up to three keys, one after another: one refused after another was written leaves that one
  written, and the panel says the refusal (a write that fails on the way, too). A panel that checks its fields before sending
  marks its form `data-refused`, and the panel stays ready rather than busy.

## How it is held

`apps/core/src/domain/files/refusal-texts.test.ts` (each check), `refusal-texts.db.test.ts`
(the reader's language, the default where a stored value is refused, the audience),
`piece-reading.test.ts` and `fields.test.ts` (each row's months and reason, a host's proof),
`confirmation.db.test.ts` (`file-choices`' months), `files.db.test.ts` (a refusal waits for a listed
shared reason, `not_listed` otherwise), `enter-proof.test.ts` and
`enter-actions.test.ts` (the back office's entry by kind),
`seed.db.test.ts` (the seed passes the checks), `apps/backoffice/src/lib/refusal-params.test.ts`
(the panels' errors, the edits), `conformite/refusal-actions.test.ts` (what each panel sends),
`_parts/overlay-busy.dom.test.ts` (a refused form leaves the panel ready).
