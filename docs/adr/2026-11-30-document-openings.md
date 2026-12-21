# A document's day of arrival and its reader's last opening

Status: accepted (2026-11-30). The investor portal's ask (INV-81, D1's document panel « Ce
document »): « Ajouté à votre espace » and « Lecture : Ouvert par vous le … », « la dernière
ouverture par ce même utilisateur avant la visite en cours, d'après document_access ». The
fields are the session's to decide. It adds to `2026-11-29-portal-reads.md` (the document's
fields).

## Decision

- **`addedAt`**: every document as `shownDocument` serves it carries the day it was filed
  (`document.created_at`), a holder's piece or a fund's document alike, to every audience: it is
  no secret of anyone's.
- **`openedAt`**: the reads that list documents (`GET holders/{id}/documents`, a fund's
  documents in `GET funds/{id}`) carry the last time this same user opened each one, that is
  asked its link (`document_access`), before the session that reads began; null if never. The
  openings of the session itself are left out, so that opening a document does not change the
  line the visit shows. Another user's openings never count, an adviser's of the client's piece
  included. A caller with no stored session (a script) has no visit to leave out.
- Served to every audience that lists documents, since each reads its own openings only.

## How it is held

`domain/files/files.db.test.ts` (« logs every download … »): `addedAt`, `openedAt` null then set,
not moved by the adviser's opening, and a new session's own opening left out.
