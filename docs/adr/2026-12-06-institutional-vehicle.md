# The LP's way in: the start link's answer and INV-60, the entity that subscribes

Status: accepted (2026-12-06). The journey is the owner's (investor PRD 10, D1 v236 `Vehicule`,
v252 `Invitation` and `InvitationEtats`); the route, the fields, the limits and the cookie are
the session's, under the owner's rule of 30 November 2026. The additions to the invitation
service are granted add-only on #721 (points 1 to 6). Lot 6 (#573, step 3a).

## Context

1vest's sales invite an LP's contact to one institutional subscription (`lp_by_sales`, E3).
On the start link the contact takes the file or hands it to a colleague, then signs in by a code
(INV-03). Phase 1 of the tunnel, INV-60, lists the group's entities, shows what the public
register holds of each, proposes a kind of entity, and lets the reader choose the one that
subscribes; the kind sets the entity file's requirements (10.2).

## Decision

Amends the domain API (`2026-11-26-domain-api.md`) with one read and one write, and the
invitation service (`2026-11-26-invitations.md`) with four fields. Neither file's list is
extended: every branch appends to it.

- **`GET /v1/investor/subscriptions/{id}/vehicle`** answers `{ subscriptionId, chosen, chosenAt,
  chosenBy, chosenByYou, choosing, adding, entities }` (`adding`: `2026-12-08-another-company.md`), 404 to any other audience, for a retail order, or to a session that does not read
  the subscription. `entities` are the group's holders the reader reaches by `holder.read` (a
  grant on one order reaches none), each with its name, legal form, registration, registration
  date, seat and officers as the latest identity block from the register holds them; its file's
  status only under `file.status` (every role reads it, `viewer` included since #721 point 10 b,
  as D1 v271 `VehiculeLecture` draws it for a reader); the kind its current file declares under
  `file.read`, or under `file.status` alone once the file is `approved`, `submitted` or
  `in_review` (`VehiculeEtats`: « pour toute personne qui lit l'étape »), never a draft's;
  `open` when there is no file, or when the reader fills it (`file.fill`) and it is open to its
  preparer (`OPEN_TO_HOLDER`), never for a `rejected` one. A `rejected` file carries
  `rejectedAt`, its latest `file.rejected` line, never the reason (D1 v276 « Dossier refusé »). `choosing` is true while the order is `invited`, the reader holds
  `subscription.fill` on it, and reaches at least one entity: a step they cannot complete is not
  theirs. `chosenAt` and `chosenBy` are the time of the order's `subscription.vehicle_selected`
  timeline line and its actor's display name, to any reader of the order (« Choix enregistré à
  09:52 », « Lionel Faverolle a choisi … juste avant vous », D1 v271 `VehiculeEtats`); null before
  the choice; `chosenByYou` when that actor is the reader. A file submitted or in review carries
  `sentAt`, its latest `file.submitted`, `file.update_submitted` or `file.info_received` line
  (« Dossier envoyé le … »), null when a later `file.review_reopened` (staff only) reopened it,
  and null otherwise. An entity
  carries `withheld` when it has a current file whose status the reader may not see (`file` is
  null then, and does not mean « no file »).
- **The kind proposed** from the register: `regulated` when the organisation has a regulated
  status, `holding` when its activity code is NAF rev. 2 64.20Z « Activités des sociétés
  holding », else `operating`, with what it was read from (`from`). A proposal, never a
  decision: the reader confirms or changes it.
- **`POST /v1/investor/subscriptions/{id}/vehicle`** takes `{ holderId, entityKind }`, both
  required (or a company or foreign entity to add: `2026-12-08-another-company.md`) (400 by field: `invalid` for a holder id that is not one; `not_in_the_group` for a
  holder the reader does not reach, or one that is a person, not an entity). An order the reader
  no longer reads is 404 before any entity is checked. The act itself refuses, inside its
  transaction and by any door (this route or `POST …/actions/select_vehicle`), once the entity is
  of the order's group and the reader reaches it by `holder.read` (else 400 `not_in_the_group`,
  whatever its file), an entity whose
  current file is `restricted` (409 `wrong_status`, `file_restricted`, as for a signature: D1
  v271 « Restreinte ») or `rejected` (409 `wrong_status`, `file_rejected`: D1 v276), after the
  reader's right to fill the order (a viewer gets 403 and learns nothing of the file). It runs the subscription's
  `select_vehicle` act with the class 1vest indicated, then, in its own
  transaction, writes the kind to the entity's current file as a new version of its identity
  block (`source: holder`, `pending_validation`, timeline `file.block_saved`), only when that
  file is open to its preparer, declares another kind, and the reader holds `file.fill` on it.
  An approved file, or one in review, keeps its own (D1 v236: « Une entité dont le dossier est
  validé et à jour est confirmée, pas ressaisie »). The kind is written outside the act's
  transaction (`subscriptions/service.ts` holds only the file guard of `select_vehicle`); a
  failure between the two transactions leaves the vehicle chosen and the register's kind
  proposed again on the next read, and the kind is declared again in the entity file (phase 2).
- **INV-03's landing** names, for an open `lp_by_sales` link only, the invited person's position
  and the subscription's group and fund, by name. A link expired, used or revoked names neither.
- **Who administers the team** (D1 v271 `InvitationAdministrateur`, #721 point 6): INV-03's
  landing carries `administrators`, for an open `lp_by_sales` link only (null for every other
  kind and for a link spent, expired or revoked): the group's `team_admin` grants in force, by grant
  date (`createdAt`) oldest first, one entry per person, `{ name, civility, you }`, `you` for the account of the token's
  invited address. Names only: no address, no account id, no other role. It describes #611's rule
  (the taker becomes administrator only of a team that has none) and changes nothing in it. The
  texts give no one a word agreed on them, « qui gère l'équipe » (D1 v275, #756): `civility` is
  carried, and no longer read by the portal.
- **`accept`'s answer** for `lp_by_sales` is limited to 120 characters for the name, the position
  and the person invited, and 1,000 for the message (`ANSWER_LIMITS`, 400 `too_long` by field);
  nothing is cut. `accept` answers `subscriptionId` for `lp_by_sales`, null for every other kind.
- **The portal** keeps the answer in its own cookie, `iv_invitation_answer`, beside the token's
  and with its life (one hour, `httpOnly`, `Secure`, `SameSite=Lax`): the answer only, never the
  token. A link opened without an answer drops an earlier one; an answer too long to carry
  (3,000 characters encoded) goes back to its field before any code. After the code, a 400 goes
  back to the form with the field named, both cookies kept; any other failure drops both; a
  success drops both and opens the page after the answer, which says « Le dossier est à vous »
  only when the tunnel's `expected` names the reader. Its address carries the choice, the
  subscription and, after a handover, the colleague's name (`a`): the name the person just typed,
  shown back to them, which `accept` does not return; nothing else of the answer.

## Consequences

The tunnel's later phases (3c to 3e) read the kind from the identity block, as the requirements
already do. A new kind needs its key in `ENTITY_KINDS` and its words in both languages.
Checks: `apps/core/src/domain/institutional/vehicle.db.test.ts`,
`apps/core/src/domain/invitations/invitations.db.test.ts`, `packages/portal/src/routes.test.ts`.
