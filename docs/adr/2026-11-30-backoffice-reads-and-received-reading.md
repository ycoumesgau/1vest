# What the back office reads for BO-26, and the message it filed, read (BO-21)

Status: accepted (2026-11-30) by the core session of lot 2 (#210), API shapes the owner leaves
to it (2026-11-30, 12:46 UTC), asked by the back office's session for D3's BO-10, BO-26
and BO-21-saisir-envoye. It amends `2026-11-26-domain-api.md` (fields of three reads, one
route) and `2026-11-30-paper-form-from-the-adviser.md` (a third reading of the same engine).
No migration.

## Context

BO-26 « Demande de contact » (#299) needed four reads it could not make without a staff trace
or a second call: the case and channel of a contact request in the queue (BO-10 called
`GET tasks/{id}`, which writes `staff.read`), a request counted in « Investisseurs et
entités » though D3 counts it in the queue alone, a line per answer of the test's draft in
her history, her referent's gender and « depuis le ».
D3 BO-21-saisir-envoye also draws « Lu dans l'e-mail : Nouvelle adresse … Envoyé le … »: the
message the middle office files first, read to pre-fill the entry.

## Decision

- **`GET tasks`** carries, on a task of kind `assisted_contact`, `contact: { case, channel }`
  (each null when the request's line does not give it, `contact` null when no line is found),
  read from the request's own line; no other kind carries the field, and the list reads
  neither her file nor her phone (no `staff.read`). This amends `2026-11-30-assisted-contact.md`,
  where the case was read through `GET tasks/{id}` alone.
- **`GET counts`**: an open contact request counts in the queue only, not in the
  « Investisseurs et entités » section.
- **`GET holders/{id}/timeline`** leaves out `suitability.draft_saved` (one line per answer of
  the test's draft); the order's own timeline keeps them.
- **`GET holders/{id}`**, for a back-office session only: `referent` adds `gender` (`female` |
  `male`, from the adviser's civility; null for an adviser the seed does not name) and `since`
  (the day she joined the firm, `introduction.accepted`, else her first access: her account
  opened with the firm that named the referent). The other audiences read the referent as
  before: BO-26 asks it, and her firm has no use for her first access. It also gives
  `adviserRequest` (`{ id, status, requestedAt, proposedAt, statusAt, adviserName, firmName }`
  or null; `statusAt`: its status's day), her latest request « Être mis en relation », for
  BO-31's « Conseiller » (#350, D3 v137).
- **`POST subscriptions/{id}/received-reading` `{ documentId, address? }`**, for the back office alone
  (404 to another audience): on an order it reads, sent and not ended (409 `wrong_status` on a
  draft or a terminal status: « Saisir pour le compte de » is on an order already sent), with
  `file.fill` on the holder's current file (403 otherwise). The document is one of the holder's,
  of category `correspondence`, not deleted, and filed by staff as it came (`source` `email` or
  `post`, uploaded by a back-office user): never what the client or her adviser filed (400
  `documentId: required` otherwise). `correspondence` is a new category: the back office files
  the e-mail or the letter under it (labels `bo.docs.category.correspondence` and
  `partner.document.category.correspondence`). The engine of the paper form (Mistral, EU)
  reads it; 503 `reading_unavailable` without a key; the reading spends the same `readings`
  daily cap, before the engine is called (429 `daily_cap` past it). It answers
  `{ documentId, receivedAt, sentOn, address: { line1, line2, postalCode, city, country } |
  null, read }`: `receivedAt` the day staff gave when filing it, which pre-fills « Reçu le »
  (null when none was given); `sentOn` the day read, « Envoyé le »; an address only when a
  street or a town is read (a country alone is none), its lines trimmed, its country one the
  file knows (ISO alpha-2); `read` how many fields it gives. Nothing is written to her file:
  the middle office checks, then saves the block with `{ source, receivedAt, reason }`
  (`2026-11-30-backoffice-other-actions.md`). A staff-only line
  `subscription.received_proposed` names the document, the day read and whether an address
  was read, never the address, not even hashed: an address can be tried back, and the
  timeline keeps forever.
- **The same reading, widened for D3 v128** (« Saisir pour le compte de », the back office's
  ask of 30 November, shape agreed by the coordinator): it also answers `phone`, block
  `contact`'s mobile, and `situation`, block `wealth_and_source_of_funds`'s keys
  (`professionalStatus`, `profession`, `sector`, `company`, the four bands `incomeBand`, `netWealthBand`,
  `financialAssetsBand`, `debtServiceBand`, `sourceOfFunds`, `sourceOfFundsDetail`), or null
  when the piece says none of them. Each value is one the block accepts now: the statuses and
  origins of `fields.ts`, the sectors and bands as BO-94 holds them (`fileSettings`, read with
  the reading and given to the engine as the codes it may answer); anything else is null, the
  text trimmed and cut to the block's length. The codes are said to the engine, not imposed as
  an enum: the provider does not hold the model to them, and one word out of a list must not
  lose the day and the address. A phone is international as the block keeps it; a French mobile
  written nationally (« 06 12 34 56 78 », « +33 (0)6 … ») is the same with `+33`, and only when
  the address read is in France or gives no country; a landline, French or national, and an
  overseas mobile written nationally (« 0692 … », whose code is not `+33`) are none (block
  `contact` keeps the mobile). `read` counts them, the origins as one. The line adds `phoneRead`, `situationRead` and `proofRead`,
  never a value: a band is a fact of her wealth, and the timeline keeps forever.
- **The proof of address a letter carries** (D3 v130 BO-21-saisir-justificatif, asked by the
  back office): `proof { type, date, nameMatches, addressMatches, name, line1, postalCode, city }`, or null when
  neither a kind among `PROOF_TYPES` nor a date not to come is read. `nameMatches` says whether
  the proof bears her first first name and her last name as words (accents, case and
  punctuation aside), `addressMatches` whether its postal code and street line are those of the
  address the middle office entered (`address { line1, postalCode }`, optional: a second
  reading, spending one of the day's), else of the new address read in the same piece (INV-42,
  rule 3); each is null when a side is not read. Its name and address are given as read, trimmed and cut (D3 v138).
  The check is said, never hidden: the middle office decides.
- **The tax residence a piece gives** (#340, D3 v132 BO-21-saisir-fiscal, -fiscal-pays): it also
  answers `residences: [{ country, tin }]`, block `tax_residence`'s countries, each with its
  number as written (trimmed, cut to 40; a French one only of 13 digits, INV-44 rule 3, as the
  block refuses any other) or null; a country the file knows (ISO alpha-2), once,
  at most five as the block holds them; null when none is read. `read` counts a country and a
  number each. The line adds `residencesRead`, never a country nor a number.
- **An identity piece and a RIB received** (D3 v133 BO-21-saisir-identite, -banque, asked by
  the back office on 1 December): `identity` (the fields of `files/identity-reading.ts`,
  its front and back, the sex as a civility) and `rib` (`iban`, `bic`, `accountHolder`), each as
  the file's own reading proposes it (`proposedIdentity`, `proposedRib`: a known type, real days
  and countries, a valid IBAN and BIC), null when nothing is kept. `read` counts their values;
  the line adds `identityRead` and `ribRead`, never a name, a number nor an IBAN. Staff read
  them in clear, even for a created account whose contact they see masked (#160): they filed the
  piece and open it, so nothing new is shown.
- **What helps check** (asked on 1 December), never on the line: `sentAt`, the hour written with `sentOn` as an instant with its offset (the one
  written, -12:00 to +14:00, else Paris' in force at that hour; null without a day kept or an
  hour, for one to come, or an offset not understood, « EST »);
  `quotes { situation, origin }`, the sentence as read, trimmed, null past 300 characters,
  each beside a value read for it (of the situation but the origins; an origin or its detail); `taxNotice { noticeYear, incomeYear }`
  or null, the notice's year up to this one, the income's up to last year and before the
  notice's; `contents { pageCount, parts }`, 1 to 500 pages, parts among `RECEIVED_PARTS`; and
  `identity.sides` (`front`, `back`, `both`), with an identity kept. `read` counts none.
- **A gap in the engine's answer** inside `residences`, `identity` or `rib` (a key left out, a
  number as digits), or a value of the wrong type among what helps check, is none, never the
  whole reading: it is charged before the engine reads.

## Reasons

- A read that a list makes must not leave a trace the list does not (foundations 4.3).
- What staff count and what her history shows are `core`'s to say, once for every portal.
- The reading proposes, a person decides (piece first): a reading writes nothing but its line,
  and reads only what staff received.

## How it is held

`apps/core/src/domain/assisted/queue.db.test.ts`: the case and channel in the queue, no other
kind with the field, no staff read, counted in the queue and not in the section; the draft's
lines out of her history and in the order's; the referent's gender both ways, `since` from
her first access then from the day she joined, neither read by her or her firm; her latest
request, its day and names at each status, staff's only (`introductions/introductions.db.test.ts`).
`apps/core/src/api/received-reading.db.test.ts`: 503 without an engine; 404 to the adviser;
`documentId` required; the day and the address in the file's shapes; the staff line with the
document, the day and no address; a future or impossible day, an unknown country and a
country alone proposed as nothing; the cap refused before the engine reads; another category,
another holder's, a deleted one, one the client or her adviser filed, an ended order and
compliance (403) refused; the mobile and the situation in BO-94's lists, a band out of them,
a non-phone and an empty situation as nothing, the line with no value;
the proof in her name and at the new address, or neither (its own cited), the address entered checked before
the one read, an unknown kind and a day to come proposed as nothing, the address unchecked when
none is read; the countries of tax residence known, once, at most five, their numbers trimmed,
none read as nothing, the line with no value; the piece and the RIB as the file's readings
propose them, what the file would not keep as none, the line with no name, number nor IBAN; the entry
of what was read saved as an accepted reading, its channel kept, a piece unread refused; the
hour, a sentence, the years and the pages answered, none counted nor on the line.
`subscriptions/received-checks.test.ts`: the hour's offsets, the days the clocks change, an
offset out of bounds or not understood, an hour to come or none; the years' bounds; the parts
of the list; a quote without its value, as written, none past 300; the sides of the list.
`mistral.test.ts`: one of the wrong type is none, the day kept.
`apps/core/src/reading/mistral.test.ts`: the engine's day, address, mobile and situation, the
countries and numbers as written, the piece (its sex as a civility) and the RIB, a key left out
or a number as digits kept as none, the codes asked being the lists given, a code out of them
read and kept for the filter, and its failure saying nothing of the provider's answer.
`subscriptions/received-phone.test.ts`: the mobile in its forms, a landline and a number of
another country as none; a French tax number not of 13 digits as none, a number and a company
cut to their fields.
