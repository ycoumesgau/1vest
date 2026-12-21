# INV-105 « Écrire à 1vest »: the contact request, its attachment, and the Salesforce case

Status: accepted (2026-12-06). The product is the owner's (D1 v239 `AideContact`,
`AideContactEtats`, `AideContactInstit`, `MAideContact`; #396): the platform keeps the request,
gives its reference at once, and the case follows. The technical shape is `core`'s, granted on
#721 point 11 (comment of 6 December 2026, 22:23 UTC), with three points decided by #573 before
the code (22:42 UTC). Lot 6 (#573).

## Context

An investor, or a member of an LP team, writes to 1vest from « Profil » with a subject, a
message and an optional file. 1vest's relationship team works in Salesforce: each request
must become a case (« Requête ») there, without the platform calling Salesforce itself. The
connector (`ext/salesforce`, #376) already pulls the platform's changes and writes links back.

## Decision

- **`app.contact_request`** (migration `0051_contact_request`): a reference `DEM-YYYY-NNNNN`
  unique, numbered per Paris year as the maximum plus one inside `atomically`, whose advisory
  lock orders every write; the author (`user_id`, and `person_id` when the account has one: `app.user.person_id` is nullable, so this column is too); for
  an LP, `holder_id` for an entity with its group in `client_group_id`, or `client_group_id`
  alone for the group; neither for a retail request; one of nine subject keys (an enum); the
  message (1 to 2,000 characters, a check); the attachment's key, name, type, size and SHA-256,
  all or none (a check), the key unique (one request per object, behind the service's check); `salesforce_case_id` unique; `created_at`. The row and its timeline
  line `contact_request.created` (staff only) are one transaction. No e-mail.
- **The attachment is the request's own, not an `app.document`.** A personal document needs a
  holder, which a group's request or a member with no holder lacks, and it would show in
  « Documents » and send N10, which the form does not promise. `POST
  /v1/investor/contact-requests/uploads` `{ mimeType, sizeBytes }` signs an upload under
  `contact-requests/{userId}/{uuid}`, with the upload rules (PDF, JPEG, PNG; 20 MB;
  `CAPS.uploads`). `POST /v1/investor/contact-requests` takes `attachment: { key, name,
  mimeType }`; `core` refuses a key outside the author's prefix or already used, reads the
  bytes and checks type and magic bytes as `registerUpload` does.
- **Subjects.** Retail: `investor_file`, `subscription`, `portfolio_documents`, `space_access`,
  `other`. With `onBehalfOf`: `capital_call_or_distribution`, `meeting_or_vote`, `team_rights`,
  `entity_file`, `other` (« Autre chose » is one key in both frames). A key of the other list is
  a 400.
- **Reach.** `onBehalfOf` is a group the reader holds a group-scope grant on whose role reads
  holders, or a legal entity the reader reaches by `holder.read`; anything else is the same 400
  `{ onBehalfOf: 'unknown' }`, so the field is no oracle. `holder.read` targets holders only
  (`ACTION_TARGETS`): a group's reach is read from the grants. `GET
  /v1/investor/contact-requests/{id}` (the granted fields, plus `onBehalfOf` and `mine`, which
  the sent state names) answers the author, any reader of the entity, or of the
  group; else 404.
- **Cap.** `CAPS.contact_requests` (snake case, as the other keys), 20 a day per account (`demo.contact_requests_per_day`),
  429 `daily_cap`.
- **The connector.** `GET /v1/machine/salesforce/contact-requests` lists the unlinked requests,
  oldest first, at most 50, with no cursor: the item #376 proposed (`id`, `reference`,
  `subject`, `message`, `documentName`, `createdAt`) plus `subjectLabel` (the subject's French
  text, for `Case.Subject`), `personId`, `clientGroupId` and `holderOrganisationId`, what the
  Apex side matches a contact and an account on. A request the connector can never link stays
  at the head of the list: past 50 of them, newer ones are not listed until the connector skips
  and reports them; its `machine` row
  `salesforce.contact_requests_read`. `PUT /v1/machine/salesforce/links` accepts `type:
  'contact_request'` with a case id (`500…`), idempotent, `taken` for an id held elsewhere.
  `MACHINE_ROUTES.salesforce` gains `contact_requests.read`.
- **Rule 9.** The list never carries, and the link never writes, a request whose author is an
  account created by sign-up (the timeline's `auth.account_created` by `SIGN_UP_ORIGIN`, as the
  guards ADR filters, not the address). Such a request stays in the platform with no case.
  `GET /v1/investor/contact-requests/channel` answers `{ forwarded }` from the same origin, so
  the page tells such an account its request is kept and reaches no one (D1 v281, #803 point 9).

## Consequences

- The Apex side (the case from the list, the link back) is the Salesforce workstream's (#376).
- The file never leaves the platform; the case names it only.
- The states first undrawn (field errors, a chosen file, the cap, an LP's sent state, a reader
  of one entity, a file refused after « Envoyer », an account born of the sign-up) were drawn by
  D1 v280 and v281 (#803).

## How it is held

`domain/contact/contact.db.test.ts` (subjects, reach, attachment, cap, reference, reads),
`api/contact-requests.db.test.ts` (the routes, the machine list, rule 9, the link, the channel),
on the investor portal `profil/aide/actions.test.ts`, `contact-form.dom.test.tsx` and
`texts.test.ts` and `page.dom.test.tsx` (an account born of the sign-up), `lib/core.test.ts`
(the channel's path), and in the kit `filedrop.dom.test.tsx`.
