# A redemption's states after #589

Status: accepted (2026-12-02). The shape of fields and routes is the session's to decide: the
owner's rule of 30 November (12:46 UTC), restated in the project's instructions, leaves it to
the session when it carries no product stake; what they show is drawn in D1 v250 and v251, D2
v166 (`PAR-21-rachat-suite`) and D3 v161 (`BO-83-etats`), the design's answers to #589. It
extends `2026-12-02-redemption-run.md` and amends `2026-11-26-domain-api.md` (lists).

## Context

The redemption run (`2026-12-02-redemption-run.md`) left states the design had not drawn: a
firm's draft beside an open request, the units already asked, a request ended or paid, a
fund's list longer than a screen. The design drew them; some need fields `core` did not give.

## Decision

- **A firm's draft holds its units** as an open request does (D2 v166 8 bis): no second
  request, draft or not, asks units another one holds. `GET …/redemption-terms` lists the
  firm's own requests holding units of the origin (`inRequests`: id, reference, status, units;
  another firm's still hold them, unnamed), and `&request=` names the firm's draft being taken
  up, whose units are its own to ask again; another firm's draft is never taken up. Only the
  firm withdraws its draft: no path moves a holder between firms today (an introduction is
  refused with `has_adviser`); one that does must withdraw the former firm's drafts.
- **A request reaches her and the fund with its reference.** A draft has none until it is sent;
  one the firm withdrew (`cancelled` with no reference) is in no list of hers, of her firm's or
  of the fund's, and no read answers it. Its lines are the exception (D2 v180, #739): the
  firm's history of the holder (`GET …/holders/{id}/timeline`, PAR-21 « Activité ») gives the
  firm the lines of the requests it prepared for her, a draft's creation and withdrawal
  included, its saves and the code sent excluded, each with `subject: { type:
  'redemption_request', id, reference, status, fund, shareClass, kind, unitsScaled }` and the
  actor's side (`actorSide`). A line's `before` and `after` keep only its status, and an
  execution's the notice's units, amount and NAV date: how she confirmed and the run's ratio
  are not the firm's. Another firm's request, or her own, gives the firm no line.
- **A request read says** whether its run's cap may serve it in part (`capped`), whether the NAV
  it was executed at was entered for the demonstration (`execution.example`), when BO-80 sent
  its payment (`execution.paidAt`), and, to her own session while it waits for her, the masked
  address her code goes to (`codeTo`, « c•••••@exemple.fr », the one the code's answer names),
  and who confirmed and who cancelled it (`confirmedByName`, `cancelledByName`: « Confirmée par
  Camille Vasseur », D2 v182 `PAR-21-rachat-fin`), the actor of its confirmation line and the
  user who cancelled it, a signatory in both cases.
- **A request waiting for her counts in her menu** (D1 v276 `NavigationRachatEtats`, #774):
  `GET …/counts` adds one amber item, kind `redemption.awaiting_confirmation`, under
  `portfolio` for each request « À confirmer » whose holder the session may confirm for
  (`redemption.request`: a signatory of the holder or of its group, never a viewer or a team
  administrator), in the institutional mode too; the portals name it after « Portefeuille »
  and on Portefeuille's « Opérations » tab.
- **BO-83's list answers by page**, not by cursor: D3 v161 17 draws the kit's numbered pages
  (« Demandes 1 à 50 sur 132 »). `GET …/funds/{id}/redemptions?page=` (from 1; past the last,
  the last) answers 50 lines, oldest first, and `page: { current, pages, total, size }`; each
  line has its run's dates (`centralisedAt`, `executedAt`), the day its payment is due
  (`paymentBy`), the day it was paid (`paidAt`), and the NAV it was executed at, entered for
  the demonstration or not (`navDate`, `navExample`: « Valeur liquidative du … d'exemple »).
- **A run's line names its class's rounding** (`rounding`), which step 3's note says
  (« arrondi au millième inférieur », VCE 3's article 10.1.2).

## Reasons

- The units of a draft are the firm's word to the client; letting a second request ask them
  would make the draft's figures false the day it is sent.
- A numbered page is what the frame draws; a cursor cannot say « sur 132 » nor jump to page 3.
- The address is the session's (`user.email`), not the holder record's, which an e-mail change
  does not follow.

## How it is held

- `apps/core/src/domain/redemptions/reads.db.test.ts`: pages, order, the clamp, the due day.
- `apps/core/src/domain/redemptions/redemptions.db.test.ts`: `entered`, `executedByName`,
  `paidAt`, `codeTo` to her and not to her firm, `confirmedByName` and `cancelledByName` to it.
- `apps/core/src/api/redemption-routes.db.test.ts`: the draft taken up, another firm's
  request, withdrawn drafts in no list, `?page=`.
- `apps/core/src/domain/redemptions/firm-activity.db.test.ts`: the firm's lines, its drafts'
  included and their saves excluded, what each line's `after` keeps, another firm's request
  and another holder's left out.
- `apps/core/src/domain/redemptions/menu-count.db.test.ts`: the count of a request waiting for
  her, not for a viewer or a team administrator, for a signatory of the group.
