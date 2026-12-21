# Funds and NAVs changed by the back office

Status: accepted (2026-11-30). The routes, the columns and their shapes are the session's to
decide: the coordinator's ask of 30 November for BO-60 to BO-62 « Fonds et VL » (lot 3, P0;
« si le schéma est sur la liste fermée, propose-le et tranche toi-même la forme »). What a real
fund lets change is the owner's, on a card of 30 November 2026 (« Tout modifiable, remis par
BO-94 »). Screens BO-61 « Fiche fonds » and BO-62 « Valeurs liquidatives » (D3 v92 and after);
back-office PRD, BO-60 to BO-62. It amends `2026-11-30-fund-facts.md` (a value BO-61 enters, and
the video's `title`).

## Context

The core served the funds, their classes and their NAVs to every audience, but no write: the
seed alone set them. D3 draws, for a class, its divisibility, the channels it is open to, the
payment methods it offers and a delivery delay; for a fund, its liquidity profile, regime and
video; « Ajouter une part »; and a NAV entered with its source, locked once used.

## Decision

- **Rights.** `fund.manage` (BO-61) for the middle office and the administrator; `nav.manage`
  (BO-62) for the middle office alone, as the screen inventory gives it. Any other caller is
  answered 404. Every change is a staff-only timeline line with what it was
  (`share_class.updated`, `share_class.created`, `share_class.published`, `fund.updated`,
  `nav.added`, `nav.corrected`). A write answers with the read's fields, never more: a class as
  the fund read lists it (without its NAV and fees), the fund as `getFund` builds it (without
  the adviser's request the route adds), a NAV as BO-62's history.
- **A class** (`PATCH share-classes/{id}`): ISIN, minimum, entry fee cap, direct fee (never above
  the cap, 400 `above_cap`), who may subscribe it and the minimum's basis (`subscriberKinds`,
  `professionalOnly`, `holdingRoutes`, `retrocessionKind`, `eligibilitySource`, `minimumBasis`,
  `minimumUnits`, `eligibilityDocumentId`:
  `2026-12-02-share-class-eligibility.md`), `unitDecimals` and `redemptionRounding` (`down`,
  `nearest`, `up`: « Divisibilité des parts », VCE 3 `down` from its rules, foundations 6.6),
  `channels`, `paymentMethods`, `deliveryDays`. The transfer is always offered, as above the debit
  threshold it is the only method (400 `transfer_required`). An ISIN another class holds answers
  409 `isin_taken`; a published class keeps one (400 `required`). Units are stored at the
  class's scale, so its divisibility does not change while units are held (409 `units_held`) nor
  while an order on it is in progress (409 `orders_in_progress`), whose units would be issued at
  another scale than the one it was opened with. Keys an object inherits (`toString`) are no
  field (400 `unknown`).
- **A change applies to the orders opened after it** (BO-61). An order reads its class and its
  fund as they stood when opened (`funds/as-of.ts`: the first later change's `before` of each
  field): the minimum and the fee cap at `fill`; the lines of BO-21's check; the regime, the
  withdrawal period and the liquidity profile at the signature and the suitability; the debit
  at every path that chooses or offers a method, the order's read and the exception included
  (`debitLimit` is -1 when the class did not offer it then). An order is not started through a
  channel the class is closed to (400 `channel_closed`), nor filled with a method it does not
  offer (400 `not_offered`).
- **A class added** (`POST funds/{id}/share-classes`, 201) is a `draft`: no portal lists it, no
  order, introduction or institutional order takes it (400 `not_open`, `not_institutional`,
  `not_eligible`) until `POST share-classes/{id}/actions/publish`, which needs its ISIN. A code
  already used in the fund answers 409 `code_taken`. Its key information document comes first
  (#584): `kidDocumentId`, a KID filed for the fund and no class yet, which the class takes, the
  staff's until the class is published; one published already (a fund-wide KID) is refused (400
  `published`), and the back office adds no class without one. `POST funds/{id}/share-classes/kid-reading
  { documentId }` reads it (the paper form's engine, counted in the day's `readings`) and answers
  the fields a class takes, each with the page it was read on; it writes nothing but its line,
  on the document (a reading line on the fund would start BO-63's holdings import).
  Publishing needs the KID (409 gate `kid_missing`) and a second look: another person than who
  created the class (409 gate `same_person`, read from `share_class.created`); it makes the
  class's documents `catalogue`, a report `fund_holders`. The seed's classes are published
  already.
- **A fund's document** (#583): `POST documents/uploads` then `POST documents` with `fundId` in
  place of `holderId` (exactly one, else 422 `one_attachment`), under `fund.manage` on `house`:
  a KID, regulations, reports, a NAV's publication (`nav_statement`), all PDF, or the video's
  poster (`video_poster`, JPEG, PNG or WebP, its size in pixels on its `fund.document_filed`
  line). Counted in the day's `uploads`. Filed `staff_only`, unpublished: a draft class's
  document, a KID with no class yet, a NAV's publication and the poster (the staff's evidence,
  never a document of the fund's list); any other `catalogue`, a report `fund_holders`. No
  signature reads a `staff_only` document.
- **A fund** (`PATCH funds/{id}`): liquidity profile, ELTIF, lock-up, withdrawal period, tax
  option, the redemption terms (`redemptionFrequency`, `redemptionCapBp`, `redemptionsFrom`;
  #585's `redemptionCutOff` `{ day: 'last_business_day', time, timeZone }`, `redemptionNotice`
  `previous_period`, `redemptionExecution` `next_nav`, `redemptionPaymentMonths` 1 to 12; each
  term of a window needs a frequency, 400 `no_frequency`, held by `fund_redemption_terms`;
  backoffice-fund-sheet ADR), the
  dealing calendar (subscription period, valuation frequency, weekly rule, as the journeys read
  it), and the video: a Vimeo address only, with its « Titre » (`fund.video_title`, read as
  `video.title`). Removing or replacing the video drops its title; a title without a video is
  refused. Its poster (`videoPosterDocumentId`, #585) is a `video_poster` document of the fund,
  only with a video (400 `no_video`, `not_the_funds`), dropped with it; without one, the
  portal's own (fund-facts ADR). `GET funds/{id}/office` names it: file, size, who and when.
- **A published fund changes too** during a demonstration (the owner, 30 November 2026), every field
  above and its NAVs; BO-94's reset gives back the published values (AGENTS.md rule 9).
- **A NAV** (`POST navs`, 201; `PATCH navs/{id}`): a day that exists, not after today in Paris, a
  positive decimal, and its source: `sourceText` (the wrapper of the domain API keeps `source`
  for where a write came from) or a generic document of the same fund (`nav.source_document_id`);
  who entered it is kept (`nav.entered_by`). A second value for the day answers 409
  `nav_exists`. Its value and source may be corrected while no centralisation used it; once one
  did, nothing changes (409 `nav_used`, BO-62 « ne peut plus être modifiée »). The same value
  written otherwise is no correction. `GET share-classes/{id}/navs` lists them newest first, a
  page at a time, with who entered each and the run that used it, to staff only.
- **409 `wrong_status`** carries these conflicts in `current` (`isin_taken`, `code_taken`,
  `units_held`, `orders_in_progress`, `nav_exists`, `nav_used`), as `file_restricted` does. A
  centralisation takes its NAV `FOR SHARE`: a correction waits for the run, then finds it used.

## Consequences

- Owed: the declaration texts of BO-61, texts of the CMS collection lot 0 owes; the
  portals and the redemption run reading #585's terms and the poster, which needs a route that
  serves a fund's poster to every audience (#606); the undrawn states of step 1b (#605).
- The migrations set VCE 3's rounding (0020) and its redemption terms (0039) on a database
  already seeded; the seed sets them on a new one.

## How it is held

`domain/funds/funds.db.test.ts`, `api/funds-routes.db.test.ts`, `api/fund-documents.db.test.ts`,
`access/isolation.db.test.ts`,
`subscriptions/institutional.db.test.ts`, `introductions/introductions.db.test.ts` (drafts) and
`db/migrations.db.test.ts`.
