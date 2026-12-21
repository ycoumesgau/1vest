# The fields of a person's investor file, and the places they name

Status: proposed by the core session of lot 2 (issue #210, 2026-11-30). It builds the field
tables of the investor PRD (INV-41 to INV-45) and of the partner PRD (PAR-24); lot 0 left the
blocks « checked as an object of at most 16 KB until the journey's screens fix them ». The
session's readings, which the owner may change: the keys and the refusal codes; an update held
by its blocking points only; the default codes of the bands and the sectors, from D1 v180 and
D2 v120 (later versions under the freeze's rule: a question still open is coded as drawn). PAR-24's statement « J'ai rencontré le client »
and « Note pour 1vest » are decided in `2026-11-30-file-confirmation.md`.

## Context

S-B creates a client and fills the file, by the holder or on their behalf. Until now a block
was any JSON object: nothing said which keys a screen writes, which answers are the holder's
alone, or what keeps a file from being submitted. The place of birth needs the official list of
communes (issue #124), which `core` must check and the portals must offer.

## Decision

- **One field map per kind** of a person's block, in `apps/core/src/domain/files/fields.ts`:
  `identity`, `contact`, `wealth_and_source_of_funds`, `tax_residence`, `pep_status`,
  `bank_details`. The camelCase keys go on from those the seed and lot 1 read
  (`idDocument`, `residences`, `accountHolder`, `financialAssetsBand`). The origin of wealth of
  INV-43 keeps the key `sourceOfFunds` (and `sourceOfFundsDetail`), with the codes of INV-53's
  origin of funds, which the declarations already read as their first answer. An entity's
  blocks keep the loose object until the entity steps (S-C, lot 6).
- **A save checks the shape, a read gives the points.** `PUT …/files/{id}/blocks/{kind}` takes
  the whole block; an unknown key, a wrong type, a choice outside its list, a country or a
  commune that does not exist answer 400 with the field's path. A value typed that is only wrong
  (a date that is not one, an IBAN whose check digits fail, a French tax number that is not 13
  digits) is kept, so that nothing typed is lost (PRD 1.3), and shown as a point. A string is
  trimmed, and an empty one clears its key.
- **`GET …/files/{id}`** gives each block `missing` (the required fields absent, by path),
  `points` (`{ field, code, level }`, `blocking` or `warning`, PRD 1.7) and `enteredByName`, and
  the file `absentBlocks`. A new file (`draft`) is not submitted while a block is absent, a field
  missing or a point blocking: 400 with one field per block. Blocking: an expired document and a
  proof of address older than the parameter's months for a new file (a warning for an update), a
  minor, a date in the future, a self-certification refused or still asked again, a company's
  account, a value that is not valid. Warnings: a United States person and an account outside the EEA (investor PRD 5:
  stored, the order not offered or another measure asked), a commune typed by hand, an account
  in another name, a BIC of another country than its IBAN's (`bic_country` [P], overseas France
  as France), residences the holder is unsure of.
- **Defaults computed by `core`**: the birth name is the last name when none is given (INV-41);
  a document the holder deposits in the app has `source` `client_upload` and is received that
  day; on the holder's behalf both are typed (PAR-24, « Yes, per document »).
- **France without a commune**: a place of birth typed by hand, when no commune of the list
  matches, is taken, with the warning `commune_by_hand` (PRD 1.14).
- **The account in another name** than the holder's (last or birth name) is a warning point,
  `holder_name` (INV-45, rule 4); refusing a third party's account (rule 2) is compliance's, on
  that point. A company's account (a legal form, « société » or « holding » among the holder's
  words not of her own names) blocks, `company_account`, not `holder_name` (rule 2; PRD 1.8).
- **A requirement's `reason`** [P] in a file's read (INV-43 rule 2): compliance's, for an item it
  asked itself; null for a rule's, which a portal explains by its kind (the vigilance level is
  never shown, PRD 1.8).
- **Holder only** (PRD 1.6): `tax_residence.usPerson`, `tax_residence.selfCertification`,
  `pep_status.isPep` and `pep_status.closeToPep` are refused on the holder's behalf
  (`holder_only`) when they differ from the holder's own; a block saved on behalf keeps the
  holder's answers of the version before.
- **Computed by `core`**, and left out of what a body sends: the effective expiry of the
  identity document (decree 2013-1188, article 10: five years more for a French card issued to
  an adult from 2 January 2004 to 31 December 2013), which is also the block's `validUntil`; the
  commune's name and department; the contact's e-mail, the account's. A write answers the block
  as the read shows it (the contact masked for staff, demo guards ADR).
- **Each document of a block** is named by its id (the identity document, the proof, the host's
  pieces, the evidence of wealth, the tax notice, the bank statement) with `source` (`meeting`,
  `email`, `post`, `client_upload`) and `receivedOn` (PAR-24 `document.source`,
  `document.received_on`), required once the document is named. A save takes only the
  holder's own documents, not deleted (`unknown_document`).
- **A person hosted** (INV-42, rule 4) gives `contact.hosted` and `contact.host` (the host's
  attestation, identity document and proof, and its date, held to the proof's age); then the
  holder's own `proof` is not asked.
- **The parameters of BO-94** (`files/parameters.ts`), checked like every parameter and read at
  each save, read and submission: `file.bands` (the bands of INV-43; a code still tells its
  bounds, which the concentration alert reads), `compliance.sectors` (the sectors and those at
  risk), `file.proof_max_months` (1 to 24) and `file.id_card_extension` (decree 2013-1188). The
  defaults are those D1 v180 and D2 v120 draw (six bands per kind; the 21 sections of the NAF and
  five sectors at risk; three months; the extension on); a stored value its check refuses is
  never read.
- **The file is born with the client**: `POST …/clients` (PAR-22) creates a draft
  `investor_file` in the same transaction and answers its `fileId`.
- **The demo's IBANs are visibly fictitious** (rule 9): a country, « 00 » and zeros pass the
  check, though their check digits are not the standard's.
- **The PEP block** is the holder's and the adviser's: the adviser enters its details on the
  holder's behalf (INV-44), the answers `isPep` and `closeToPep` stay the holder's. Among staff,
  compliance alone reads it (BO-31 « vue du middle office »: the block is hidden); no staff user
  enters it (owner, 30 November 2026, option a), and on a paper file the middle office asks the
  holder for it. `core` holds both (`COMPLIANCE_ONLY_BLOCKS`, `NOT_ENTERED_BY_STAFF` in
  `access/authorize.ts`): a save from the back office is refused (403); for the middle office,
  the file's read leaves the block out, saying only that it is absent; the file's timeline
  leaves out the lines that name it; check line 12 neither counts nor names it, though it still
  holds « Valider »; a paper submission names it whole, `pep_status: 'incomplete'`. A complete
  « oui » and a « non » read the same to it. What remains: that details are owed, or that one
  entry awaits her. Both « Oui » at once [P]: `details` (her function, country, dates) is owed
  for `isPep`, `relative` (name, link, the relative's function, country, dates) for `closeToPep`.
- **Two sides** [P] (INV-41): `idDocument.backDocumentId`, owed for an identity card or a
  residence permit, with one origin for both sides.
- **The self-certification** (INV-44) is given or blocking (`not_certified`). Residences changed
  on the holder's behalf drop the certification they gave and set `certificationDue`, computed
  by `core`: a blocking point (`certification_due`) on a new file and on an update alike, until
  the holder certifies again.
- **Screening**: an entity a provider already raised on the same person or organisation, waiting
  or decided, is not raised again at the next order or review. The demo's provider finds a
  namesake of S-B's persona, spelled otherwise and born elsewhere (BO-43).
- **Lists capped**: three nationalities and five tax residences, the screens' rows.
- **Places** are a package, `@1vest/places`, read by `core` and the portals: the
  countries of Insee's geographic code and the territories it lists with an ISO code of their
  own (Hong Kong…), Kosovo as « XK » (ISO code, Insee code, French name); a territory
  Insee groups with others under one row (Jersey, the Bermudas) is not listed; and the communes
  (`/communes`): today's, the municipal districts, the overseas collectivities', and the former
  communes under their last name, one per code, with the department they were in (Seine,
  Seine-et-Oise, Corse, for the communes that ended with them). `loadCommunes()` loads them
  apart, for the step that asks. `scripts/generate.mjs` rebuilds them by hand from
  Insee's millésime; CI reads them.
- **Nationalities and professions**, for the lists of INV-41 and INV-43, in the same package
  (`scripts/lists.mjs`, by hand): each country's nationality as Annex A5 of the EU's
  Interinstitutional Style Guide writes it, feminine in French (« Française », the masculine to
  search by) and in English, or the country's name; the record keeps the ISO code. The professions are Insee's labels of the PCS 2020 (masculine
  and feminine) and, in English, ISCO-08's example occupations; the occupation stays free text, which the list only suggests.

## Reasons

- One map read by the save and the read keeps the screens from computing what is missing: the
  three portals and BO-41 show the same points.
- Keeping a value only wrong, instead of refusing it, follows PRD 1.3 [D] (« nothing typed is
  ever lost »); refusing a key or a type keeps a block from holding what no screen reads.
- Insee's code is the official list (#124); one file read by `core` and the portals keeps a
  commune the screen offers from being refused by the save.

## How it is held

- `apps/core/src/domain/files/fields.test.ts`: the shape, one case per branch of the required
  fields and the points, the computed fields, the decree, the IBAN, the parameters, a whole file.
- `apps/core/src/domain/files/files.db.test.ts`: the submission refused, the read's `missing`,
  `points`, `enteredByName` and `absentBlocks`, the holder-only answers on behalf, the documents
  named only the holder's own, the document's end as `validUntil`, the parameters of BO-94, the
  PEP block refused to staff and read alike by the middle office for a « oui » and a « non ».
- `apps/core/src/domain/subscriptions/checks.db.test.ts`: line 12 without the PEP block.
- `apps/core/src/domain/files/requirements.db.test.ts`: a requirement's `reason`, by audience.
- `apps/core/src/domain/reads/sensitive.db.test.ts`: a written contact answered masked.
- `apps/core/src/domain/files/screening-owners.db.test.ts`: an entity raised once per subject.
- `packages/places/src/places.test.ts`: the data files (communes, countries, nationalities,
  professions) and the gallery's communes.

## Consequences

- The screens write the keys of the map and read `missing` and `points` instead of computing
  them; the investor, partner and back-office tickets of lot 2 build on them.
- A commune renamed keeps only its current name: a person born under the old name types it by
  hand (PRD 1.14, « entered by hand and the middle office sees it »).
- Not decided here: the consistency points across blocks (PRD 1.8), the holder's confirmation of
  the file by a code (INV-48), « Envoyer au client », « J'ai rencontré le client » and « Note
  pour 1vest » (PAR-24), which are asked of the owner first.
