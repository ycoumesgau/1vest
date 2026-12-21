# The adviser's « Envoyer pour confirmation » and the pieces they received

Status, decision by decision:

- **Accepted by the owner** (30 November 2026, 04:24 UTC, « Oui, les deux »: the sending of the
  declarations filled for the client, and a piece with its source and the day it arrived, with
  a migration that adds two sources): `send_for_confirmation` and the adviser's sources on
  `POST documents`. Their shapes below are the session's reading of the partner portal's asks
  (#183).
- **Accepted, within that approval**, as the coordinator's two complements from the review of
  #183: `group_accepted` (the fix: an adviser's filling erased the client's acceptance unseen)
  and `sourceOfFundsEvidence` (the portal wrote the threshold by hand). Put to the owner if he
  reads them otherwise.

## Context

D2 PAR-33 (states 9 and 10) lets the adviser fill answers of a group of declarations for the
client, the origin of the funds above all, and send them to be confirmed; D1 INV-53 shows the
client what was filled for them. PAR-33 also files a piece the adviser received: at a meeting,
by e-mail, by post, or left at the firm by the client, with the day it arrived. Until now
`core` took a source other than the app from the back office only (7.4, rule 1).

## Decision

- **`POST subscriptions/{id}/actions/send_for_confirmation`**, no body: the partner audience,
  the right `subscription.fill` (held per firm, as every partner right), an advised order at
  `awaiting_investor`; the status does not change. It sends the groups the client has to
  confirm: a group with an answer set whose newest change was a partner's filling on the
  holder's behalf, after the client last accepted the group. None: 409
  `{ error: 'gate', gate: 'nothing_to_confirm' }`. Until the client accepts, a group stays to
  confirm and may be sent again, a reminder. It writes `subscription.sent_for_confirmation
  { groups }`, a line the client and the adviser read, and tells the client's users by N1
  (foundations 12.1: prepared for the client, E5 and its push): the bell and an e-mail with no
  amount, fund or document name, which open `/subscriptions/{id}/declarations`, the INV-53
  step (#240).
- **A group the client accepted is theirs**: `PATCH subscriptions/{id}` from a partner session
  that changes one of its answers is refused, 409 `{ error: 'gate', gate: 'group_accepted' }`,
  under the order's lock; the same answer passes. The client and the staff change it as before,
  and the acceptance drops (INV-53).
- **The origin of the funds asked**: the partner's and the investor's reads of a retail order
  (the investor's from #240, D1 DeclarationsConseillerEtats; the staff read the items) carry
  `sourceOfFundsEvidence { asked, threshold }`: `asked` as the evidence will be asked at the
  signature (INV-53 rule 2), when the amount reaches `compliance.funds_origin_threshold` or the
  holder's file is at enhanced vigilance; once the order holds the item, as the item (waived:
  not asked). Institutional: `null`. An investor reader who does not read the holder's file gets
  no field. A list reads the threshold once.
- **`POST documents { source, receivedAt }` for the adviser**: `source` among `meeting`,
  `email`, `post`, `dropped_off` (« Remise en rendez-vous », « Reçue par e-mail », « Reçue par
  courrier », « Déposée par le client »), on an order the session may upload to (`subscriptionId`
  required, never with `investorFileId`); `receivedAt`, a Paris day `YYYY-MM-DD`, required with
  the source, a real day, never after today in Paris. On any other route the adviser writes
  from the app (`route`'s `partnerSources`). The staff's sources (`email`, `post`, `phone`) and
  their `receivedAt` stay as they were, kept as given; `meeting` and `dropped_off` are the
  adviser's.
- **Stored**: two values added to `write_source` (migration `0011_write_source_adviser`,
  additive), so the document and its line keep the source; the day is kept on the line
  `document.added` (`after.receivedAt`), and the document's read serves it as `receivedAt`,
  `null` for a piece sent in the app. No column.

## Reasons

- Who filled is read from the timeline, not stored: a filling for the holder is already
  written on their behalf (7.4, rule 6), and the acceptance of a group already drops when its
  answer changes (INV-53).
- A gate's 409, as `checks` and `change_asked`: the order's status is right, a condition of it
  is not. A second sending is not refused: the request refuses only "if nothing is to confirm".
- `asked` tells the adviser and the client no more than the file and the items they read: the
  item enhanced vigilance opens tells the level (auth ADR, owner #20). A viewer or an outside
  adviser on one order does not read the file, so is not told. After the signature no item is
  added, so a level raised then is not told (foundations 8.2). No reason field: the portal's one state
  is "asked or not", with the threshold to write the sentence.
- The day on the timeline: the line is append-only and already the record of the filing; a
  column would be a schema change the approval does not name. The adviser's day is checked
  because the request asks it; the staff's contract is not this lot's.

## Consequences

- The partner portal (#136, #212) sends both, and keys the line's label per group; the investor
  portal (#137) reads the groups from the line. The back office has no label for a piece's
  source yet (`bo.source.*`): the adviser's two new ones join the staff's.
- PAR-24's holder file (a piece on the file from the adviser) is out of scope: #212 owes it.

## How it is held

`subscriptions/confirmation.db.test.ts` (nothing to confirm, the client's own answer, the middle
office's filling, what the adviser filled, the line, N1 and its e-mail's params, a reminder,
an accepted group the adviser cannot change, who may and when, the evidence by amount and by
vigilance, the adviser's only, on a list), `documents/received.test.ts` (the Paris day),
`documents/received.db.test.ts` (each source and its day on the read and its line, in the app
no day, the day required, in the future, unreadable, the order required, the holder's file
refused, the phone and a meeting refused to others, the staff's day as given),
`api/answers.db.test.ts` (the route takes the adviser's source, another route does not),
`subscriptions/machine.test.ts` (the action), `db/migrations.db.test.ts` (replay and drift).
