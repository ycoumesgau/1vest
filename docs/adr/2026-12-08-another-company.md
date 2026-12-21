# INV-60 « Une autre société »: an entity found in the register, or typed, added by copy

Status: accepted (2026-12-08). The journey is the owner's (D1 v270 `VehiculeRecherche`, D1
(suite) v16 `VehiculeReelles` and `MVehiculeReelles`); the owner decided on 8 December 2026
that the real register is searched and shown, and only the demonstration's fictitious
companies may be chosen. The route, the cap and the copy are granted on #721 (point 27); the
shapes below are the session's, under the owner's rule of 30 November 2026. Lot 6 (#573, step 3b).

## Context

At INV-60, an LP whose subscribing entity is not yet one of the group's looks it up by name or
SIREN, or types a foreign one. A real company may never become a client (rule 9), and a company
of the demonstration must stay free for every other group that picks it.

## Decision

Amends `2026-12-06-institutional-vehicle.md` (one read, one field, two bodies of its write) and
uses `2026-12-06-company-register.md`'s search unchanged.

- **The catalogue** is three constants (`domain/seed/companies.ts`), numbers failing the SIREN
  check, each with form, registration day, NAF code and an invented seat; no organisation row.
  A row attached to no group would be outside every LP's reach (`Reach`), so `searchCompanies`
  could not list it, and `files/registers.ts` finds an organisation by number with `limit(1)`,
  which a row beside each copy would make ambiguous.
- **`GET /v1/investor/subscriptions/{id}/vehicle/companies?q=`** answers `{ companies,
  registerUnavailable }`; each company `{ origin: 'demo'|'register', registration, name,
  legalForm, legalFormCode, city, seat, registeredOn, proposed, selectable, reason, holderId }`.
  Order: the group's own (`in_group`, with its holder, which the step selects), then the
  catalogue's matches (every word of the query, accents and case ignored, or the number), then
  the register's active companies (`real_company`, never selectable). An empty query lists the
  catalogue, each the group holds already as `in_group`, without asking the register. 400
  `too_short` under 3 characters for a name, `too_long` over 100. `other_client` is never
  served: the catalogue belongs to no group.
- **Who** may search and add: the investor audience, an institutional order still `invited`,
  `subscription.fill` on it, and a grant on the order's client group whose role holds
  `holder.read`, which reaches the entity added. An outside adviser (a grant on the order) or a
  reader of some entities only gets 403; one who does not read the order, 404. The read
  `GET …/vehicle` carries `adding` for that right; `choosing` keeps its meaning (an entity
  reached).
- **The cap**: `CAPS.company_searches`, 30 a day per account, per visitor on a shared demo
  profile (the owner, 8 December 2026; `CEILINGS`, 600 a day over all visitors, CMS
  `demo.company_searches_ceiling_per_day`) (CMS `demo.company_searches_per_day`),
  counted by a staff-only timeline row `vehicle.company_searched` (`{ bySiren }`, never the
  query) written before a search that asks the register; 429 `daily_cap` when spent.
- **`POST …/vehicle`** also takes `{ company: { registration }, entityKind? }` or `{ foreign: {
  country, registration, name, legalForm }, entityKind }`; both at once 400 `body: one_entity`.
  A real SIREN 409 `taken` `{ company: 'real_company' }`; an unknown fictitious number 400
  `company.registration: not_found`; a foreign entity in France 400 `foreign.country:
  french_register`; a foreign registration that is a fictitious SIREN, whatever the country,
  400 `foreign.registration: french_register` (a company of the demo's French register, which
  `files/registers.ts` reads by digits alone), said under the field before « Continuer »; any
  other number is taken as typed (the owner, 8 December 2026: « Tout accepter tel que saisi »); an entity already in the group 409 `taken` `{ company: 'in_group',
  holderId }`.
- **The copy**, one transaction: the organisation under the group (its seat as the catalogue
  gives it), a `legal_entity` holder of channel `institutional`, `mifidCategory: retail` until
  compliance retains a category (BO-42), a draft investor file, the identity block (`registry`
  for a catalogue company, `holder` and `pending_validation` with the kind for a foreign one),
  `holder.created`, then the order's `select_vehicle` act (its Salesforce line included) and the
  kind declared for a catalogue company. The catalogue names no officers: the entity file asks
  for them (INV-61).

## Consequences

- INV-60's reader of a chosen entity (`institutional/vehicle.ts`) still reads the organisation
  and its file's blocks, not `lookupCompany`: the brief of step 3b leaves the tunnel's
  entity-file read untouched, so the move `2026-12-06-company-register.md` foresaw stays open.
- States no frame draws (the cap reached, the register down, a company already in the group, a
  failed search) are asked of D1 on #723 (point 21) and built with provisional texts until drawn.

## How it is held

`institutional/vehicle-companies.db.test.ts` (order, rights, cap, copy, refusals, rollback),
`seed/companies.test.ts` (rule 9), the portal's `company-search.dom.test.tsx` and
`lib/vehicle-search.test.ts`, `tests/structure/audit-actions.test.ts` (the row's label).
