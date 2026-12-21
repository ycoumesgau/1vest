# A piece received: its pages, and its line on the order's and the file's history (BO-21, BO-31)

Status: accepted (1 December 2026) by the core session of lot 3 (#143), asked by the back
office's session for D3 BO-21 « Une pièce reçue, sans champ » and BO-31 « Correspondance »
(#385), which accepted the cases left without a count the same day; API shapes the owner leaves
to the core session (standing rule of 30 November). It adds to `2026-11-26-domain-api.md` (a
field of every document read) and to `2026-11-30-backoffice-other-actions.md` (a line of a held
piece's publication, a bound on its title). No migration: `document.page_count` exists.

## Context

BO-21 shows a piece received with how many pages it has (« 1 page. Déposé par vous »), and the
history of the order and of the file a line « Document ajouté : Lettre du 10/11/2026 », detailed
« Courrier reçu le 12/11/2026. Motif : … », by the agent, source Back-office, seen by 1vest
only; BO-31 shows the same line under « Correspondance ». Core filled `page_count` only on the
pieces it makes (a statement, a signed form) and the seeded fund documents, never on a filed
piece, and no read served it; a held piece's only line, `document.added`, is on the document
itself, with no title: neither timeline reads it.

## Decision

- **Pages.** `POST documents` fills `document.page_count`, for every audience (one filing path,
  one rule), once every refusal that needs no transaction is passed: 1 for an image, a PDF's
  count, null when its page tree's root is not read, or counts 0 or more than 2,000 pages. Every
  document read serves `pageCount` (the counts core already kept included); the filing's answer
  is that read, a superset of the `{ id, pageCount }` asked (the « Answers » rule).
- **The count is read, not parsed** (`documents/pages.ts`): one pass of bounded tokens over the
  bytes, dictionaries followed by a stack 64 deep, streams skipped but object streams, inflated
  within 8 MB in all, the first that fails spending what is left, 200 at most. The root is a
  `/Type /Pages` with no `/Parent` and a direct `/Count`; the last one met wins, as an
  incremental update appends the new root. Not read, so null: a page tree in an encrypted
  object stream. An embedded PDF stored plain after its host's root lends its own count.
- **The line.** When a piece of `correspondence` received by e-mail or post is published to
  the holder (by `POST documents/{id}/publish`, by the entry's save that names it, or filed by
  the back office with a reason), core writes `document.received`, staff's only, from the
  piece's channel (`email` or `post`, its line's `source`), on the order the piece names and on
  the holder's current file: `after` `{ documentId, title, category, source, receivedAt }` and
  the reason (the publication's, else the entry's). The day is the one the publication gives,
  else the filing's, else the entry's. A filing with a reason has its day checked as the
  publication's (`invalid`, `future`). A piece named again by another entry writes none. The
  portal writes the words.
- **The title** a publication gives is 200 characters at most, else 400 `title: too_long`.

## Reasons

- The timelines read lines by subject (`linesOf`): a line on the order and on the file is what
  both histories serve, with no read changed and no join to the document.
- Staff's only, as the D3 frames say (« vu par 1vest seulement »); her own line stays
  `document.added`, with no reason, as before.
- A full parser walks a shared or cyclic page tree without end and inflates what a file says;
  a scan that searched back for each token was quadratic. On the request path, either is a
  denial of service; one bounded pass costs about as much as the hash taken of the same bytes.

## How it is held

`documents/pages.test.ts`: a PDF with and without object streams, an image, an outline's
`/Count` ignored, none for 0 pages or a damaged file, the last root after an update, a count in
a held dictionary or by reference ignored, dictionaries too deep skipped, a locked file read,
the budget spent by a failed stream, the stream cap, and hostile files (a shared tree, an
inflate bomb, a tree past the budget, 20 MB of repeated tokens plain or deflated).
`api/document-pages.db.test.ts`: the back office's answer and row, a piece the client files.
`documents/received-line.db.test.ts`: the line on both subjects, once, with its fields, reason
and source, unseen by the client and her adviser, from a publication, a filing with a reason (on
the file alone, its day checked) and an entry's save (its reason, its day when the filing gave
none), none for another category or her own piece; the title's bound.
