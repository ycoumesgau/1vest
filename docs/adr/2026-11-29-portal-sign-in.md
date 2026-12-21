# The portals' sign-in and the demo profiles

Status: accepted for the demo profiles that open without a code (the owner's card of
2026-11-29, issue #135) and for the door's guards of issue #160 (accepted whole, 2026-11-29).
Accepted as built (the owner's card on #135, 2026-11-29, « Oui, comme construit »): BO-01 as
INV-01's twin, the link page, the routes added to `core` below, and the rules of the portals'
forms (`Origin`, a profile posted from another portal's picker, `iv_signin`, the replaced
session ended, the notification marked read through the portal). The same list of profiles in
the three portals, one section per space, their own first: the owner's request of 2026-11-30
(PR #266). Amended by `2026-12-07-guided-journeys.md` (the owner's points C and D,
2026-12-07): the visitor mark, the limits per visitor, the reset behind the presenter's code;
and by `2026-12-15-soft-reset-and-countdown.md`: the code covers the full reset only.

## Context

`2026-11-25-auth-and-access.md` sets sign-in by a code issued by `core`, server sessions by
audience and host-only cookies set by each portal. D1 draws INV-01 with a picker of demo
profiles. The owner, 2026-11-29: someone exploring the prototype clicks a profile and explores
it without the mailbox; the mailbox is for creating an account and testing from zero. The
e-mail's link must not be consumed by a GET, which a mail scanner may fetch (lot 0 STATE).

## Decision

- **A demo profile opens without a code**: choosing a seed persona opens a session of that
  persona's own audience. A profile of another audience is refused, as is a disabled user.
  Creating an account and receiving its code stays the e-mail path (#160 follows).
- **The door exists only for the portals, only where it is on**: `core` answers it only to a
  portal's server with `PORTAL_KEY`, and only with `DEMO_PROFILES=on`; otherwise 404, before
  any database. It has a limit of its own: 60 openings per visitor's IP and hour (#160); with a
  visitor mark, 60 per visitor and 600 per IP (guided journeys).
- **What the door gives**: anyone who reaches a portal opens any persona, the staff's
  administrator included (the parameters, the soft reset and the checkpoints; the full reset
  only with the presenter's code, `2026-12-15-soft-reset-and-countdown.md`), and its actions may write to the demo mailbox. That is the demonstration the owner chose; the caps on what a picker session reaches
  are #160's.
- **Every sign-in step is a form posted to the portal's own server**, which calls `core` and
  answers 303. A form from another site is refused by its `Origin` (a request without one is
  not a browser's form, so no visitor's cookie rides on it); a demo profile may come from
  another portal's picker, or from the guide of a journey (`/parcours/reprendre`, guided
  journeys ADR), posted from a page of the three portals or of the demonstration's home, the
  same profile with the same limit. Picking a profile ends the session it replaces in `core`. The
  address between the two steps lives in an `HttpOnly` cookie of ten minutes (`iv_signin`),
  never in an address; the session's cookie (`iv_session`) lasts until `core`'s end. The
  portals' proxy gives each browser the visitor mark `iv_visitor` and forwards it to `core`
  with `PORTAL_KEY` (guided journeys).
- **The e-mail's link opens a page whose form posts the token on the visitor's click**: the GET
  consumes nothing, a scanner that runs the page does not either, and a link sent by someone
  else does not sign a visitor in unasked. The page's Referer is its origin only (`strict-origin`: `no-referrer` would post
  `Origin: null`, refused like any opaque origin) and it takes the token out of
  the address bar. The token still reaches the portal's request log in the GET's query: the
  link's form comes from `core` (auth ADR).
- **A notification opened from the bell** goes through the portal (`/notifications/{id}`),
  which marks it read, then leads to its screen of the portal (#132).

## How it is built

- `apps/core/src/domain/auth/demo.ts`: a closed list of seed personas by key (`client-1`,
  `adviser`, `staff-middle-office`…), each opening the seed's own user only, by its seed id:
  never an account of the sign-up or of an invitation at the same address (foundations,
  section 12). The count of the limit runs under a lock of the IP, and the register's lock is
  taken after it, so a refused burst never holds the other writers.
  `GET /v1/auth/{audience}/profiles` lists every profile, the same list in the three portals,
  the portal's own audience first, then the others in the order of the audiences (the owner's
  request of 2026-11-30: from the back office too, a demo moves to any space); the portal shows
  one section per space. `POST` `{profile}` answers 201 like
  a code, 400 `unknown_profile`, 429 past the limit. The session is opened by the code's own
  function (`openSession`); its timeline row names the method (`code`, `link`, `demo_profile`)
  and, for the door, the IP's keyed digest that the limit counts.
- Routes added to the domain API for the portals: `GET /v1/{audience}/counts` (each menu
  section's open work by level, `block`, `todo`, `info`, `unread`, with its kinds, and the
  bell's unread notifications; #132), and the firms' names in `GET /v1/{audience}/me`.
- `packages/portal/src/routes.ts`: `/auth/code`, `/auth/session`, `/auth/profil`,
  `/auth/deconnexion`, `/auth/notifications`, `/auth/langue`, `/notifications/{id}`.

## Reasons

A code for a demo profile would make every visitor share one mailbox (the owner's objection).
A key and a flag keep the door off any deployment that is not the demonstration's. Posting to
the portal keeps the address and the session's token out of browsers' histories and Referers,
and the pages work before any script.

## How it is held

- `apps/core/src/api/portal-foundation.db.test.ts`: the profiles by portal, a session of the
  profile's audience only, a disabled user left out, the door's limit, and the counts: another
  firm's escalations and another user's notifications never counted (full level).
- `apps/core/src/api/routes.test.ts`: the door in the named anonymous list, 404 without the key,
  with a wrong one or with the flag off.
- `packages/portal/src/routes.test.ts` and `server.test.tsx`: `Origin`, the cookies, what a
  refusal shows, the link by POST with its origin only as Referer, sign-out, a path of the portal only,
  the notification marked read, and the picker's sections: each profile posted to its own
  portal, one section per space in `core`'s order.
- `packages/portal/src/guide/run-routes.test.ts`: the guide's routes that open a profile take a
  form posted, never a GET, from the four pages that post it only, with this application's
  profile.
