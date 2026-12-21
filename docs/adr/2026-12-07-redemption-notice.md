# A redemption's execution notice

Status: accepted (2026-12-07). The design answered #841 in D1 v283 (`Documents`,
`RachatPaiementEtats`), D1 (suite) v5 (`DocAvisOpere`, `DocAvisOpereEN`, replacing v3's) and
D2 v182 and v190
(`PAR-21-rachat-fin` 10 a to 10 c); the shape of fields is the session's to decide (the owner's
rule of 30 November). It extends `2026-12-02-redemption-run.md` and
`2026-12-02-redemption-states.md`.

## Context

PRD 5.1 (« Redemption confirmation », BO-83, P1) gives the client a notice once her redemption
is executed. The run executed requests and told her by N19, with no document; PAR-21 left out
« Voir l'avis d'opéré » until one existed.

## Decision

- **One notice per executed request, filed by the run's execution**, in the same transaction:
  executed in whole or in part, never for a request not executed or cancelled, never again at
  payment (the payment's day lives on INV-26; the notice says it is not updated).
- **A holder's document** (`class` personal, `category` `contract_note`, source generated),
  with its fund and class, and a new column `document.redemption_request_id` (unique, restrict
  on delete, personal documents only): the request it confirms. A PDF from
  `documents/pdf.ts`, in the holder's language (her first account's), stored under
  `holders/{holderId}/{id}` as a statement is. No notification of its own: N19 already tells.
- **Who reads it**: the holder's side, as any of her documents; the back office; a firm only
  when it prepared the request and she is still its client (`redemption_request.adviser_firm_id`
  is her current firm), as a firm reads the request itself (`2026-12-02-redemption-run.md`;
  stated on #841 and drawn by D2 v190), read only; and not while the notice's balance counts
  units her direct orders bought and she hides from the firm (#253): the notice records it at
  its issue (`document.holds_hidden_units`), and the firm reads it once she shows them. A request she asked herself stays hers, even
  when a firm follows her; BO-31 « Vu par » says so (`firmReads` on the holder's documents, to
  the back office alone).
- **The request's read names it** (`notice: { id, issuedAt }`) to whoever reads the request,
  whom the document's rule lets read it too; it is not asked of `authorize`, which would trace a
  staff member's read of a document that was only named.
- **The holder's document list gives its fund and its centralisation**, so that INV-80 names
  it in the reader's language (« Avis d'opéré, rachat du … »); its stored title is in the
  holder's.
- **Execution needs the document store**: not configured, the route answers 503 and nothing
  is executed, rather than a request executed without its notice. A write that fails rolls the
  execution back, and the notices already written are removed from the store, so no PDF stays
  without its row.
- **A bank's document, not the house's** (the owner, #841, 7 December; D1 (suite) v5): a
  notice is issued by the depositary that made the movement, here a fictitious bank, Ternaclair
  Banque (Ternaclair Titres), in its own slate colour, with no 1vest logo, blue or green.
  1vest appears once, as the fund's management company, read from the fund's `manages`
  relationship. Its footer says the bank is fictitious and the document has no value; no
  redemption fee exists in the core, so the amount settled is « sans frais de rachat ».
- **Shared blocks in `pdf.ts`**, other documents may use them: a document's `issuer` (its
  monogram, name, service line and colour in place of the logo; its title and headings in
  that colour); a right-hand `aside` (an addressee); a pairs block's `labelWidth`; and the
  dashed tag « Exemple de démonstration » after a pair's value or a table cell's text.

## Reasons

The notice is the record of what was executed: it is made from the same rows, in the same
transaction, so it cannot disagree with the ledger. A firm reads what it prepared, as D2 v190
draws, and nothing a client did alone.

## How it is held

`domain/redemptions/notice.test.ts` (the frames' lines, the bank's header and footer, in part,
by amount, in English, the IBAN's mask), `documents/pdf.test.ts` (an issuer's header, taller and
never with the logo; the tags drawn), `domain/redemptions/redemptions.db.test.ts`
(filed once per executed request; the fund's management company; filed as holding hidden units when her balance counts direct units hidden from the firm, then neither read by it nor named to it until she shows them; read by her, the back office and the preparing firm while
she is its client, by no other firm; the unique index and the check, each by a refused row; a
failed write leaves nothing in the store; listed with its centralisation and `firmReads`; no
trace when named; not named once deleted; the request never deleted from under its notice), `api/redemption-routes.db.test.ts` (503 without the store). A firm's
delete is refused by its rights (`FIRM_RIGHTS` holds no `document.delete`); `readOnly` repeats
it.
