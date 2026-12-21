# At the signature: a change asked, the holder's own answers

Status: accepted (2026-11-29) for the writes, which the owner approved on 29 November 2026
(« Oui, toutes », the writes the portals asked of core: « Demander une modification » and the
client's own answers at the signature). Their forms, the action and the keys below, are the
session's reading of the investor portal's proposal (#137), proposed for the owner to change.
The payment method at the signature is no new write: it follows INV-52, rule 5, and PAR-31,
rule 5, in the key `PATCH` already takes before the signature. The amount and the entry fee
refused to the client of an advised order (#192) build INV-52 as written: no new write.
`attest` held while the change asked is unanswered (#203) was approved by the owner on
30 November 2026 (« Oui, les deux »); its refusal's shape is the session's, proposed.

## Context

INV-52: on an order the adviser prepared, the client reads the amount and the entry fee and
cannot change them; « Demander une modification » sends the order back to the adviser with a
message. INV-52 and INV-53 also ask answers that the client alone gives: a favourable tax
regime or not, the source of the funds with details, and whether they were solicited; the tax
option is the holder's alone (`order.tax_option`, « Holder only »). Before the signature the
client may also change the payment method the adviser prepared (INV-52, rule 5; PAR-31, rule
5). In S-A the order reaches the client at `awaiting_signature`, once the adviser has attested.

Until this lot, no investor action left `awaiting_signature` but the signature, and
`PATCH subscriptions/{id}` refused every field there, the holder's answers and the method
included; « Régler par virement » and « Régler par prélèvement » open only after the signature
(foundations 9), so the client had no way to change the method there.

## Decision

- **`actions/ask_change { reason }`** (the session's name and body; the portal described the
  behaviour only): from `awaiting_signature` to `awaiting_adviser`, on an advised order, by the
  signatory only (the investor audience, the right `subscription.sign`, never on behalf). The
  message is the reason, required, 1,000 characters at most (as a task's reason), on the line
  `subscription.ask_change`, whose reason the holder and the adviser read, as `send_back`'s; it
  is a line of the adviser's « Activité récente » (PAR-10). The adviser becomes the owner and is
  told, as at any change of owner. The codes asked to sign the order, every signatory's, end and
  are spent. The adviser changes the order, then attests again (`attest`) or sends it back to
  the client (`send_back`).
- **`attest` is refused with 409 `{ error: 'gate', gate: 'change_asked' }`** while the change
  is unanswered (D2 v116, PAR-32 state 5; #203): on `awaiting_adviser`, the newest of the
  order's lines that asks a change, moves its status or changes its amount or entry fee is
  `subscription.ask_change`, after the partner portal's rule (`changeAsked`). A filling that
  writes the same terms answers nothing (no fee is 0 %); a change changed back does. Unlike the
  portal, every line of the order counts, staff only too, in `seq` order, and a fee set where
  there was none is a change. `actions` still lists `attest`, as it lists `check`.
- **At the signature**, `PATCH subscriptions/{id} { answers }` is taken from the signatory
  (investor audience, `subscription.sign`, never on behalf) when it holds only `taxRegime`,
  `sourceOfFunds`, `sourceOfFundsDetail`, `solicited` and `paymentMethod`; the method under
  `fill`'s rules (the threshold, an approved debit above it). Anything else there, the amount,
  the entry fee and the holding form included, is refused as before (409 `wrong_status`). On
  both channels: a direct order waits at the signature on the same holder. `PATCH` rather than
  `POST declarations { groups, answers }`, the portal's other proposal: the portal already saves
  them by `PATCH` before the signature.
- **The tax option is the holder's own choice**, at every status: `taxRegime` from the adviser,
  or from a member of the holder who may not sign, is 400 `{ taxRegime: 'holder_only' }`
  (INV-52, « Holder only »; PAR-31, rule 2). The middle office records it from a paper form the
  holder filled (foundations 7.4, rules 1 and 3), on the holder's behalf. The source of funds and
  the solicitation may still be entered for the holder before the signature (BO-21, « Saisir
  pour le compte de »), since the holder accepts their group of declarations themself.
- **Their values are checked at every status, from everyone**, 400 with the field `invalid`:
  `taxRegime` `'yes' | 'no'`; `sourceOfFunds` a list without repeats of `professional_income`,
  `savings`, `inheritance_or_gift`, `business_sale`, `property_sale`, `financial_gains`,
  `other`, the codes the declarations offer (INV-53, group 5, as the investor portal draws
  them); `sourceOfFundsDetail` a text of 2,000 characters at most; `solicited` a boolean.
- **A changed answer makes its group of declarations to accept again**: `taxRegime` the group
  `tax`, the source of funds `source_of_funds`, `solicited` `advice`, since an acceptance holds
  the text as it was shown (INV-53) and these answers change it. The same value again changes
  nothing.

- **The amount and the entry fee of an advised order are not the client's** (#192): from the
  investor audience, a changed `entryFeeBp`, or a changed `amount` on an order the adviser or
  the middle office opened, is 400 `set_by_the_adviser`, before the order's own rules; so is
  an entry fee given when the client opens an advised order. A cleared value is a change; the
  same value passes, a fee not set reading as 0 %, as the screens show it.

## Reasons

- A step back named as an action, with its reason, as every action outside the normal path
  (foundations 7.4, rule 2); `send_back` is the adviser's step back, this one is the client's.
- `subscription.sign`, not `subscription.fill`: whoever may decline to sign, or answer as they
  sign, is whoever may sign.
- The codes spent: an order changed and attested again is another order to sign, and an order
  sent back unchanged still needs a code asked after it.
- At the signature the order's fields stay the adviser's (INV-52), and before it too (#192): a
  change is the adviser's or the middle office's (foundations 7.4, rule 1), asked by « Demander
  une modification ». An advised client who opens the order alone enters its amount, as in the
  direct journey (INV-52, section 4: « may also do everything alone »), never its fee (« Read
  only for the investor »).

## Consequences

- The investor portal (#137) shows « Demander une modification » on INV-52 for an advised order
  waiting on the signature, and saves the client's answers and method there as before it. A
  source of funds the portal takes from the file must be one of the seven codes, and a group
  core drops after a changed answer is shown again to accept.
- Core serves the client's message to the partner portal, on the order's timeline and in the
  client's history, and its activity names the line; showing the message is owed by the
  partner portal (#191).
- The form does not print these answers: a change of them does not make the form unread.
- Not built: who wins between the client's `solicited` and the adviser's
  `suitability.solicitation` (PAR-32, rule 6); a group of declarations accepted under the
  100,000-euro threshold of the source of funds, kept when the adviser raises the amount above
  it; « Demander une modification » at `awaiting_investor`, which the portal did not ask.
- An answer written at the signature on an order whose total is now above a lowered threshold
  turns its debit to the transfer, as any filling does, traced on the holder's line.

## How it is held

`subscriptions/at-signature.db.test.ts` (the change asked, its message read through the
timeline, the history and the activity, the adviser told, every signatory's codes spent, who
may; the attestation held until it is answered; the
holder's answers and the method, who may, where, their checks, the groups to accept again; the
amount and the fee of an advised order, whoever opened it), `subscriptions/direct.db.test.ts`
(a direct order's amount, the investor's) and
`subscriptions/machine.test.ts` (the transition, its reason, its audience).
