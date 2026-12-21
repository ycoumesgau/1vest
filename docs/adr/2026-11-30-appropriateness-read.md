# The appropriateness test as its screens read it

Status: accepted (2026-11-30) by the core session of lot 2 (issue #210): its API shapes, which
the owner leaves to it (30 November 2026, 12:46 UTC); its table `appropriateness_draft`, on the
coordinator's instruction of 14:51 UTC, which withdrew the card put to the owner as a schema
choice with no product stake. It amends `2026-11-26-domain-api.md` (a read on the
route `subscriptions/{id}/appropriateness` and its draft) and follows D1 v203 on E3, the second attempt and an
ELTIF refused.

## Context

The investor's direct order runs the test of INV-46 and INV-47 (D1 Test, TestSecondEssai,
TestResultat, TestEltifRefuse, TestReponses). The core took the answers (`POST`) and the
acknowledgement, but a screen could not learn which questions to ask this time, how many
attempts were left, or which knowledge questions an attempt missed. D1 v203 draws E3 in other
bands than the core held, asks it only of someone with unlisted investments, asks only the five
knowledge questions on a second attempt, and offers no other attempt after an ELTIF refused by
the house.

## Decision

- **`GET /v1/investor/subscriptions/{id}/appropriateness`**, the holder's own, as the test:
  anyone else is told the order does not exist (404), staff, an adviser or a reader of her
  holder; an advised order answers 409. `{ regime, profile, ask, attemptsLeft, blocked,
  houseRefusal, latest, draft }`:
  - `ask`: the questions to ask this time, in the screen's order. Not asked: what an earlier
    valid test that was not blocked holds (the common ones from any profile, K1 and K5 from
    this profile; so O1 is asked on each new order); when this order's latest attempt was
    blocked (TestSecondEssai, « Répondre une seconde fois » on the same order), every answer
    but K1 to K5, kept from it. A stored answer no longer one of its question's codes is asked
    again. A new order after a blocked attempt is a Test like any other, with O1, and its
    attempt counts against the cap.
  - `attemptsLeft` (never below 0, so a cap lowered by compliance never reads as a debt) and
    `blocked`, for the holder and the profile, whichever order the attempts were taken for
    (INV-47).
  - **An ELTIF refused by the house's score** (TestEltifRefuse: « 1vest ne propose pas sa
    souscription en ligne ») is closed to the holder for that fund while the refused test is
    valid, on every order of the fund, the refused draft deleted or not: the read gives
    `blocked` and `houseRefusal` (TestEltifRefuse rather than TestBloque), no attempt left,
    and an attempt answers 409 `house_refusal` before any other refusal. The fund is the one
    its suitability statement assesses (`document.fundId`), which every ELTIF result carries
    and a deleted draft keeps.
  - `latest`: this order's latest attempt, exactly `{ attempt, result, score, reasons, doneAt,
    validUntil, warningAcknowledgedAt, reportDocumentId, answers, missed }`, or null.
  - `reasons` are computed again from the answers for the result stored: an ELTIF's « blocked »
    keeps `house_refusal` after compliance lifts its score, and `final` says no other attempt is
    offered now. The fund's distribution and life are read as they are today (published data).
  - `missed` names the knowledge questions answered wrong, by code, reused ones included. The
    answer key never leaves `core`.
- **`missed`** in the answer of `POST` too.
- **A read outside any transaction**, so without the register's lock that every write takes
  (`register/lock.test.ts`): it reads from the pool as the other reads do, and the screen
  neither waits on nor holds up other holders' writes.
- **E3 as D1 v203 draws it**: `under_5k`, `5k_20k`, `20k_50k`, `over_50k` (per unlisted
  investment), asked and kept only when E2 is not « 0 »; an E3 sent with E2 « 0 » is dropped.
- **A draft of the answers** (D1 Test « Enregistré à … »; the investor PRD saves each choice
  at once, 1.3 [D]): `PUT /v1/investor/subscriptions/{id}/appropriateness/draft` `{ answers:
  { code: value | null } }`, hers alone, refused as an attempt is (an advised order, an order
  out of draft, the house's refusal, no attempt left: 409), each answer checked by the
  attempt's `validAnswer` (400 `invalid`), a key that is no question refused (400 `unknown`;
  an attempt ignores it), and `answers: required` when none is sent; merged into the order's draft (`null` takes an answer out),
  answered `{ answers, savedAt }`. The read gives `draft: { answers, savedAt }` or null. An
  attempt deletes the draft in its transaction. The draft lives in its own table,
  `appropriateness_draft` (one row per order, deleted with it), not among the attempts, which
  her firm reads when she shows it her direct orders; her history holds a staff line naming
  the questions saved, never the answers. PRD 1.3 [D] keeps an invalid typed value as a draft;
  every answer of the test is a choice among the question's codes, so a value outside them
  comes from no choice of hers and is refused rather than kept.

## Reasons

- One reading of the reuse rule (`standing` in `suitability/service.ts`) serves `takeTest` and
  the read, so a screen never asks what the test would refuse or ignore.
- `reasons` derived from the stored result rather than stored: no schema change, and a refused
  order never reads as « not suitable », which leads to a consent.
- The prototype wins over the code (AGENTS.md, section 2): E3's bands, the second attempt and
  the ELTIF refused follow D1.

## How it is held

- `apps/core/src/domain/subscriptions/direct.db.test.ts`: the read before and after a first
  attempt, its exact fields; hers alone (staff and a viewer of her holder, the order out of
  draft: 404), 409 for an advised order; E3 not asked after a « 0 »; O1 alone for the same
  profile, K1, K5 and O1 for the other; K1 to K5 alone on the order of a blocked attempt, every
  question on a new one; a stored code no longer valid asked again; blocked with no attempt
  left; `final` across two orders and when the cap changes; the house's refusal kept when its
  parameter is lifted, the fund closed on a new order after the draft is deleted, for that fund
  only, and open again once the test expires; another fund's low score is not a refusal; the
  draft saved, merged, emptied by `null`, checked, hers alone (a preparer refused:
  `statement.db.test.ts`), refused for an advised order, out of draft, with no attempt left
  and under the house's refusal, deleted by the attempt and with its order, its line staff's.
- `apps/core/src/domain/suitability/appropriateness.test.ts`: E3's bands and when it is asked,
  the questions missed per profile.
