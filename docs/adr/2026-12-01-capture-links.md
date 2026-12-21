# Capture links: a photo from the phone to a piece of the file (MOB-06)

Status: accepted (2026-12-01, the core track, on issue #443 of the mobile workstream, #375). The
owner accepted MOB-06 as the investor PRD writes it (1.13, rule 3); the routes are the core
track's technical form. It amends the named anonymous list of `2026-11-25-auth-and-access.md`.

## Context

Next to a drop zone on a computer, « Prendre la photo avec mon téléphone » shows a QR code. The
phone opens a page, sends the photo (one per page or face, MPhoto in D1), and the computer
shows « Téléphone connecté », then the pieces. The PRD: the link opens no session, is single-use,
valid ten minutes, bound to one piece of one file, and shows nothing of the file but the kind of
document asked.

## Decision

- **The link** (`app.capture_link`, migration 0032): 32 random bytes, kept as a SHA-256 digest,
  bound to the investor who made it, her holder, one investor file and, when given, one of its
  requirements, with the category the drop zone files. Valid ten minutes by default, the
  parameter `documents.capture_link_minutes` (BO-94's reset restores it). « Single-use » is one
  sitting: up to six photos, then « Terminer » closes it.
- **Routes.** With the investor's session: `POST /v1/investor/files/{id}/capture-links`
  `{ category, requirementId? }` → 201 `{ id, token, path, expiresAt }` (`file.fill` on the
  file; another's is 404, a requirement of another file 400); `GET
  /v1/investor/capture-links/{id}` → `{ state: waiting | opened | received | finished |
  expired, documentIds, documentId (the latest), expiresAt }`, her own links only, polled by the
  drop zone. Anonymous, through the investor portal's server only (`PORTAL_KEY`, else 404):
  `GET /v1/capture/{token}` → `{ category, step (the requirement's kind, or null), photos,
  expiresAt }`; `POST /v1/capture/{token}/uploads` `{ mimeType, sizeBytes, replaces? }` → a
  signed URL (JPEG or PNG), refused past six photos but for a photo taken again. The first of
  the two marks the link « opened » (a staff-only row `document.capture_link_opened`); `POST /v1/capture/{token}/document`
  `{ replaces? }` → 201 `{ documentId, photos }` files it, or replaces one of this link's photos
  (« Reprendre » in MPhoto; the old one is marked deleted, a row
  `document.capture_photo_replaced`); `POST /v1/capture/{token}/done` → `{ photos }`, and the
  link serves no more. A token finished, expired or unknown is 404, the same answer.
- **Filed as hers.** The upload goes through `prepareUpload` and `registerUpload` with her rights
  read again when the photo arrives (session `capture`): the same checks of type, size and
  content, the same day's cap of uploads (#160), the same timeline rows; a right lost or an
  account disabled meanwhile files nothing. The pending upload is claimed before the filing, so
  two sends file one photo; a photo refused leaves the link for another while it lasts. A photo
  for a requirement is read as any piece dropped on it (`readPieceOnUpload`, after the answer),
  and its e-mails leave after the answer.

## Consequences

- The portal builds the QR code's URL from `path` on its own host; with the app installed, the
  universal link opens the native scanner (MOB-03, #442).
- Making a link writes a staff-only row `document.capture_link_created`; each photo writes the
  rows of any upload.
- Several photos on one item: each is filed, the item's piece is the last, and its reading reads
  that one (a front then a back leaves the back as the piece), until #473 merges the faces
  into one piece at « Terminer ».
- The token travels in the URL path, as any one-time link of the platform; it is worth ten
  minutes and one sitting.

## How it is held

`apps/core/src/domain/documents/capture.db.test.ts` (several photos, a replaced one, another
link's photo refused, « Terminer »; two sends at once file one; the states and the validity;
another's file or link, a requirement of another file; a disabled maker files nothing; a photo
only, a refused photo), `apps/core/src/domain/access/isolation.db.test.ts` (who makes a link,
for every session of the matrix; a token reaches its file only; spent or expired, refused) and
`apps/core/src/api/routes.test.ts` (the four anonymous routes named,
each refused without the portal's key before any database).
