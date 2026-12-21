# The partner firms as the back office reads them (BO-50, BO-51)

Status: accepted (2026-12-06). The shape of fields and routes is the session's to decide: the
owner's rule of 30 November, restated in the project's instructions, leaves it to the session
when it carries no product stake. What the screens show is drawn in D3 `BO-50-partenaires` and
`BO-51-convention` (v145). It amends `2026-11-26-domain-api.md`: this list is read whole,
not by cursor.

## Decision

- **Who reads.** Sales, the middle office and the administrator.
  - The screen inventory gives BO-50 and BO-51 to sales and the middle office. D3 draws
    « Partenaires » in the administrator's menu (`BO-90-administration`, v145), and the menu
    serves it to the three roles (`packages/portal/src/nav.ts`).
    The prototype wins over the inventory.
  - Every other caller reads 404, as if the firm did not exist. This covers compliance, a
    partner, an investor, and an organisation that is not an adviser firm.
  - The right is a role list in the read, as `introductions/reads.ts` and `assisted/reads.ts` do. It
    adds no action to the policy table.
- **The count of statements on hold** (`statementHolds`, step 3b2) is BO-50's for
  `retrocession.run` only, else `held: null`; the record's also for sales, as a plain count.
  `accountToCheck` (the account alone waits) and `runsRemuneration` (a task) are the record's.
- **`GET /v1/backoffice/firms`** reads whole, not by cursor: the demonstration has six firms.
  - Each line has `id`, `name`, `city`, `regulatoryNumber` and `clients`: the persons the
    firm holds for; an entity is a holder, not a client (D3 v176: « 16 clients en 14 foyers,
    et les 2 sociétés du foyer Santerre : 18 titulaires »).
  - `assets` is `{ amount, currency, navTo }` or null. It counts the units the firm reads (its
    holders' units, without a client's direct units, shown to the firm or not: « hors de
    l'encours du cabinet », D3 v176)
    at the latest published NAV of each class, in euros. A class with no NAV, or not in euros,
    is left out of the sum. When no class has a NAV it is null, and the screen says
    « Aucune valeur publiée », never 0 €.
  - `inProgress` counts the firm's orders that are neither a draft nor closed.
  - `agreement` and `held` complete the line.
- **The agreement's state** comes from the terms (`distribution_terms`): the version of the
  day (`versionOnDay`: in force or suspended on that day, else the next to take effect, else
  the latest one that is not a draft). For a firm with rates and no terms, it comes from its
  `distribution_agreement` rows. A draft is never shown as the agreement.
- **`GET /v1/backoffice/firms/{id}`** returns the line plus the following:
  - `head`, `advisers` (active members) and `households` (current).
  - `terms`, of the same version as the state.
  - `versions`, each with its state: `in_force`, `suspended`, `upcoming`, `replaced`, `ended`
    or `draft`.
  - `rates`, read on the version's day. The open classes come first, then the closed ones still
    paid.
- **The record's tabs** (D3 v176, step 3f), same readers and 404s:
  - `GET …/firms/{id}` adds `profile` (legal form, SIREN, registered status). Step 3g adds:
    - `email`, « E-mail du cabinet »: a column, `organisation.contact_email` (migration
      `0048`). Only the back office reads it; only the seed and migration `0048` write it, as
      D2 draws no field for the firm head. A schema with no product stake (#288).
    - `contact`, « Contact 1vest »: the firm's `owner_user_id`. That column already names
      the sales owner of a client group, and on a firm it grants no right. It is served only
      while the account is an active back-office one, with one role still held, the first in
      the roles' order (sales first), never their whole list: « Grégoire A., commercial ».
    - The seed gives Hélianthe its address, and makes the demo's only sales user the owner of
      its five firms. The migration writes the same on a database seeded before it.
  - `GET …/firms/{id}/advisers`: the active members. A member is not revoked and its account
    is not disabled. Each one has a role, whether it is the head, and its clients and households
    (persons it is the referent of). It also has their assets, the orders in progress it
    started, its last sign-in and when its account was created (`app_user.created_at`). An e-mail outside the demo mailbox is masked, as on BO-90.
  - `GET …/firms/{id}/clients`: `{ readsFiles, clients }`, each holder with its household,
    referent, assets, the direct units it shows the firm (`direct`) and the orders in progress.
    The file's status is served only to a caller holding `file.read`, and `readsFiles` says so.
  - `GET …/firms/{id}/issued`: the firm's issued orders, with the units and NAV of their
    operation, the latest first. « Souscriptions » reads the other segments from BO-20's list.
  - These three lists are read whole, as `GET /firms`: a firm of the demonstration holds tens
    of rows, and the screen sums and filters the whole list.
  - Orders in progress count only the holders the firm holds for today, as BO-50 does, and
    never a direct order. The partner portal's « Encours » still counts the direct units a
    client shows: the back office follows D3 v176, the partner portal D2.
- **The check of a rate.** A retrocession, in basis points of the NAV, is compared with the cap
  the retrocession run uses (`ruleCapBp`: the pure registered maximum if set, in the rule's
  unit, a share of the fee floored to the basis point). The screen and BO-84's anomaly
  « taux au-dessus du maximum » therefore never disagree. A class with no retrocession compares
  its entry fee with the published cap.
- **`GET /v1/backoffice/firms/{id}/agreements/{termsId}/pdf`** returns the signed agreement of
  one version, the same document as the partner's « Convention de distribution ».
  - `factsOfTerms` is split from `agreementFacts`, which keeps the firm head's gate.
  - Both ids must be UUIDs, else 400.
  - Another firm's version, or a draft, answers 404.

- **« Rémunération »** (D3 v145, steps 3b and 3b2) is read with `retrocession.read`, held by
  the middle office and sales (D3 v180, state 8: sales reads with no button); every write stays
  `retrocession.run`'s. Every other caller reads 404, compliance and the administrator included.
  - **Every hold is derived live** (`holds.ts`, #770; the owner, 6 December 2026), each with
    the day it began, in D3 v195's order (firm, agreement, account, attestation). Approve
    refuses `on_hold`, pay `payment_on_hold`, from them; the run's `hold_reasons` stay as it
    wrote them until an approval empties them. A suspension reads the timeline's
    `distribution_terms.suspended` (on the organisation, `after.reason`), P1's to write.
  - `GET …/firms/{id}/remuneration`: `firm` (with its VAT regime), `statements` (BO-84's
    statement without its lines, newest first, the account as `iban: null`, its `holds`, the
    day its attestation `released` it), `held` (count, oldest day), `acts`
    (`retrocession.run`), `paid` (the year's paid sum), `year` (the later of the latest year
    sent and the latest statement's), `attestation` (its version in force,
    counts, joined list, the version it `replaced`),
    `previous` (the year before's), and `billing` as BO-84 serves it, `iban` whole only to
    who checks it, while to check.
  - The joined list is the content the firm signed, each household with the holder its first
    client's file opens, its names, and its review's report while it exists (`reportId`).
  - `POST …/firms/{id}/attestations/{year}/actions/read` « Marquer comme lue » takes the
    `version` seen: a version since corrected answers 409 `corrected`, one already read 409
    `read`. It writes `status: 'read'`, who and when (PAR-60's « Lue par 1vest le … »), and the timeline line `quality_attestation.read`,
    staff only. It lifts no hold: a held statement resumes at the attestation's receipt
    (the owner, 6 December 2026; back-office PRD 0.9).
  - `GET …/firms/{id}/attestations/{year}/pdf` (`?locale=en`): the year's version sent or
    read, the same document the firm downloads from PAR-62; `?version=1`, a version replaced.
  - « Vérifier le compte » and « Refuser le compte »: BO-84's writes, unchanged.

## A new version of the agreement (step 3c)

- A version signed to follow another is stored `in_force` from its first day; the one it
  follows ends the day before, and so do its `distribution_agreement` rows. Which version runs
  on a day is read from the dates (`versionOnDay`, `termsOf`), never from the status alone.
  Migration `0053` keeps one open-ended version in force per firm and adds
  `distribution_terms.signed_document_id`: the signed PDF, filed as the firm's own document
  (class `firm`, category `distribution_agreement`), served in place of the rendered PDF to the
  firm head and, on the staff side, to `retrocession.run` only (as the firm's invoice); the
  other staff read the rendered PDF. Its foreign key is `(signed_document_id, adviser_firm_id)`,
  so a version never points at another firm's file.
- A version's first day comes after the version followed's (`not_after_version`) and within
  the agreement's term (`after_agreement_end`: a later day would be a renewal, not drawn). A
  first day before the signature, even inside a quarter already issued, is accepted (D3 v187,
  `-etats` 8, « deux refus »): an issued statement keeps its rates, as each line stores its
  `rate_bp` and `fee_bp`, and an issued run is never run again. An amendment keeps the term: the
  new version and its rates end on the version followed's last day.
- A first agreement (D3 v187 `BO-51-premiere-convention`) records the terms read or chosen
  (model, quarterly frequency, an optional minimum, invoicing), on the classes its annex names
  among those offered: the open catalogue classes, less those reserved to professional clients
  (what PAR-40 offers a firm). It has no last day until one is signed. A firm with rates and no
  version (`rates_only`) has no button.
- The agreement's first day (`termsOf().firstDay`, its first signed version's) cuts a
  statement's period and PAR-52's « depuis le », never an amendment's. PAR-51 lists every signed
  version, a version to come « À venir » (D2 v188 `PAR-51-a-venir`), never a draft; a first
  agreement's first statement follows its first quarter. PAR-60 reads the « Version suivante »
  and the day in Paris, as PAR-51 does.
- `GET …/firms/{id}/agreements`: the next version as the drawer opens (its number, the version
  it follows, that version's classes and rates as their rule counts them). `POST
  …/agreements/uploads` and `…/agreements/reading` drop and read the signed agreement (a PDF,
  a reading counted in the day's cap); `POST …/agreements` saves it. All the middle office's
  (`retrocession.run`); a rate above its maximum is a field error (`rates.{class}.{field}`).
- A rate is typed as its rule counts it (« 48 » % of the fee) and stored in basis points of the
  NAV, the real unit: a share of the fee is converted to the nearest one (48 % of 1,80 % =
  86 bp), and a share is shown as a whole percent, an explanation for the client (the owner,
  7 December 2026).

## Not decided here

- « Suspendre le cabinet » (P1, its panel not drawn).
- PAR-60 for a first agreement to come (#820), and « Vérifier à nouveau » on a verified account (#770); « Suspendre » an adviser (P1);
  « Doublon possible »: the duplicate check is #215, item 5, a schema and a contract that
  the owner decides there; BO-51 « Clients » shows the flag once `core` serves it.
- A rule whose clause is « égale à » (`is_maximum` false, VFO 3 in the seed): today it is
  checked as a maximum (#748).
