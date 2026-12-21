# Addresses looked up by the core

Status: accepted (2026-11-30) by the core session of lot 2 (issue #210, point 3), API shapes
the owner leaves to it (30 November 2026, 12:46 UTC), asked by the investor portal's session
(#211). It amends `2026-11-26-domain-api.md` (one route, `addresses`). No schema change. Of
the same request, an account typed halfway is ruled in `2026-11-27-direct-debit.md` (« A change
of bank account »). Her file's pieces stay PDF, JPEG or PNG, 20 MB, as D1 draws them since
v205 (6.99), which wins over PRD 1.4; a HEIC photo is taken in the browser, converted to JPEG
(`2026-12-14-heic-photos.md`).

## Context

#210 gives the core the address lookup of the investor PRD (1.10: « the national address base
for France, called from `core` »); the investor portal called the provider from its own server.
PAR-24 enters the same address for an adviser's client.

## Decision

- **`POST /v1/{investor|partner}/addresses`** with `{ q }`, for a signed-in investor or adviser
  (INV-42, PAR-24): a body, not a query string, so that what she types never sits in a URL nor
  in the platform's request logs (security ADR, point 8). Staff are told it does not exist: no
  D3 screen draws an address lookup.
- `q` of 3 to 200 characters, trimmed, else 400 `q: too_short` or `too_long`, before any
  provider is asked.
- 200 `{ status, addresses: [{ label, line, postcode, city, cityCode }] }`, five addresses at
  most, of the types the portal kept (a number, a street, a place). `status` says whether a
  provider was asked: `found` (its answer, maybe empty), `unavailable` (it failed, answered
  after 3 seconds, or redirected), `manual` (BO-94 asks no one). The fields stay free in all
  three (PRD 1.10: manual entry always remains).
- **One provider per country, from BO-94 « Address providers »** (PRD section 7), parameter
  `file.address_providers`, `{ FR: 'ban' | 'manual' }`, seeded `{ FR: 'ban' }`: the national
  address base (`data.geopf.fr`, IGN, free, no key, in France). Its check refuses any other
  shape (`value: provider_by_country`); a stored value it would refuse reads as the default.
  Another country's provider is still to be tested (PRD section 7, item 7): none is asked.
- **What leaves**: the typed text alone, to a fixed origin (security ADR, point 7), with no
  redirect followed. The provider's own error never reaches the caller.

## Reasons

- The provider sits behind the core, so a portal never reaches it and BO-94 governs it.
- `status` lets a portal say the lookup is off without guessing it from an empty list.
- No daily cap: the provider is free and keyless, and its failure leaves manual entry, unlike
  the paid functions of `CAPS`. A burst from one account could only slow the lookup for all.

## How it is held

- `apps/core/src/api/addresses-route.db.test.ts`: the route as served, `q` from the body, its
  200, 400 and 404.
- `apps/core/src/domain/files/addresses.db.test.ts`: the query and five kept, for an investor
  and an adviser; a short or long query and staff refused before any call, 3 and 200 characters
  asked; a 503 with addresses, a provider that never answers (aborted at 3 seconds), no
  redirect; the seeded value, five wrong values refused, `manual` asking no one.
