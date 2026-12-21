# The calendar feed: « Ajouter à mon agenda » (INV-27, PAR-27)

Status: accepted (2026-12-02). The product decisions are the owner's, on issue #101:
- 29 November 2026: the table `calendar_feed` and a read route without a session, under `/v1`.
- 29 November 2026: what leaves the EU (item 3, « Oui, comme proposé »).
- 29 November 2026: the firm's agenda PAR-27 has a feed too, with its clients' names.
- 1 December 2026: the QR code's link, and the answer of an ended feed (« Oui, comme proposé »).

The routes, fields and the token's form are the session's, under the owner's rule of 30 November 2026. Lot 7 (#439, step 1c).

This ADR amends:
- the named anonymous list of `2026-11-25-auth-and-access.md`;
- rule 8 of `2026-11-25-security-day-one.md`;
- the stores of `2026-11-25-stack-and-hosting.md`.

## Context

The INV-27 window offers several ways to subscribe a calendar to a private address:
- Apple's Calendar, through `webcal://`;
- Google Agenda and Outlook on the web;
- a link to copy;
- on a computer, a QR code for the phone.

These are drawn in D1 v236 `CalendrierAgenda`, `-Lien`, `-Nouveau`, `-Regenerer`, `-Telephone`, `-Fait` and `-Instit`, and in D2 v157 `PAR-27-etats` 7.

The calendar then reads that address every few hours. An entry carries:
- its date;
- its kind;
- the « Exemple de démonstration » mark;
- a link to the person's space (D1 `CalendrierAgenda`, D2 `PAR-27-etats` 7: « un lien vers votre espace »), the prototype over the PRD's « a link to the event ».

It never carries an amount. An investor's entry never carries a fund's name either. A firm's feed has one entry per day and kind, with its fund, the number of clients, and their names in the description. Every description ends with a line saying that the entry comes from a demonstration (investor PRD, INV-27). A firm's entry reads « annulée » only when every line of its day and kind is cancelled. A subscription's direct debit (D1 (suite) v48, D2 v207) is an entry on its planned day; a firm's names no fund nor client; one sent back leaves. The calendars' names (« 1vest : vos échéances », « 1vest : les échéances de vos clients ») and a firm's « mise à jour de dossier, N clients » are drawn by no frame: they are the session's proposals, in the frames' wording.

## Decision

### The token

A person has at most one live feed: `app.calendar_feed`, one live row per user, held by a partial unique index.

The token is `nonce.HMAC-SHA256(key, "feed:" nonce)`, both parts in base64url:
- the key is derived from `AUTH_SECRET` (HKDF, label `calendar:feed`);
- the nonce is random, 16 bytes, per row.

The token is computed again at each opening of the window, for « Copier le lien ». It is never stored: the row keeps its SHA-256 digest. The HMAC lets `core` tell a token it made from one it never made, even once its row is gone.

Rotating `AUTH_SECRET` ends every feed, as it ends every session. A token whose digest the database still holds gets its one empty answer, then 404, like any ended feed; one it does not hold, and whose HMAC the new key does not make, 404. The next opening of the window ends the old row and shows a new address.

### Routes with the person's session

Each route below sits under `/v1/{investor|partner}/calendar/feed`. The back office has none of them (404).

- `POST /v1/{investor|partner}/calendar/feed`
  - Answers `{ token, createdAt, readAt }`.
  - The first opening of the window makes the feed.
  - `readAt` is the last time a calendar read it.
- `POST …/calendar/feed/renew`, « Régénérer le lien » (answers 201)
  - Ends the live feed and makes another.
- `POST …/calendar/feed/links`, the QR code (answers 201 `{ id, token, expiresAt }`)
  - Its own token: 32 random bytes, kept as a digest.
  - Valid ten minutes and for one use.
  - It replaces the person's earlier links.
- `GET …/calendar/feed/links/{id}`
  - Answers `waiting`, `used`, `expired` or `replaced`.
  - The window polls it, then reads « abonnement envoyé à votre agenda ».
  - A link belonging to someone else is 404.

Making a feed writes the staff-only timeline row `calendar_feed.created`, and renewing one writes `calendar_feed.renewed`: the person's acts. A QR link made or spent, a read counted, a feed ended at a read are technical rows with no actor, like the sign-in's counters: they write no timeline row. A read is counted against the limits first outside any transaction, so that a burst refused there never holds the chain's lock every writer waits on (`2026-11-29-register.md`); a read let through is counted again under that lock.

### Anonymous routes, through a portal's server only

Both routes need `PORTAL_KEY`; without it they answer 404. The token comes in the `x-feed-token` header, never in the path, so `core`'s request logs never hold it. `GET` also names the asking portal (`x-feed-audience`): another audience's feed is a 404, counted as a read, that spends neither the file nor the one empty answer.

- `GET /v1/calendar-feed`
  - Answers the file (`text/calendar`, RFC 5545), read with the person's rights of now.
  - A token `core` never made, or a feed ended and already answered: 404, the same answer.
  - The file holds every line of the person's scope (but a debit sent back), whatever the list's filters, read by pages of 100 up to 50 pages: a guard on one read's time that the demo's data does not reach.
  - A firm's feed holds the clients its user is the referent of, a firm head's as an adviser's: D2 `PAR-27-etats` 7 reads « pour les clients dont vous êtes le référent », and the prototype wins over the PRD's « a firm head receives the firm's events » ([P]). A firm head who is the referent of no client gets an empty feed.
  - Limits:
    - 60 reads of one token in an hour;
    - 20 reads in an hour, from one address, of tokens `core` never made;
    - past either, 429.

    A calendar reads every few hours, so 60 leaves room for several devices and a refresh by hand; 20 stops a guess of tokens long before it could matter.
  - The reads are counted in `app.calendar_feed_read`, and those older than a day are dropped at each read of a feed: the token's digest, a keyed digest of the caller's address (`digest(secret, 'ip', …)`, as the sign-in's caps), whether the token was ours, the time.
- `POST /v1/calendar-feed/link`
  - Spends a live QR link and answers `{ token, audience }`: the feed's token, which the portal turns into a redirection to `webcal://`.
  - A link that is used, replaced, expired or unknown, or whose person is disabled: 404, and nothing is spent.

The portal serves the address the calendar subscribes to and the page of the QR code. `core` builds each entry's link from the portals' configured addresses (`INVESTOR_URL`, `PARTNER_URL`), never from the request's host.

### The tables

The accepted decision named `calendar_feed`; its columns and the three tables beside it are the technical form of that decision (« schemas with no product stake », the owner's rule of 30 November 2026):
- `calendar_feed.nonce`, from which the token is computed again: the frames show « Copier le lien » at each opening of the window, which a token kept only as a digest cannot do. A leak of the database alone gives no feed: the key lives in `AUTH_SECRET`.
- `calendar_feed_link`: the QR code's link, accepted on 1 December 2026.
- `calendar_feed_ended`: the digests of ended feeds, for their one empty answer, accepted the same day.
- `calendar_feed_read`: the reads, for the limits the foundations ask (section 12).

### An ended feed

A feed ends in three ways, as the owner listed them on 1 December 2026: « Régénérer le lien », its person disabled, and the demo's reset. Its next read gets an empty calendar once, so the subscribed calendar empties. After that, it answers 404.

- **Renewed:** its digest goes to `app.calendar_feed_ended`.
- **Its person disabled:** its first read while the account is disabled ends it there, already answered; enabled again, the person gets a new address at the next opening. Disabled and enabled again with no read between, it keeps its address.
- **The reset:** the reset empties every table, feeds included. A token whose HMAC is ours but whose row is gone gets its one empty answer, recorded then in `calendar_feed_ended`. A later reset may give one more, which changes nothing.

`calendar_feed_ended` has no key to a person.

The reset also empties the reads counted for the limits. The limits are a guard against load: a token cannot be guessed, its HMAC holding 256 bits.

### What leaves the EU (item 3)

- The calendar provider (Google, Apple or Microsoft) keeps:
  - the address, with its secret;
  - the entries, possibly outside the EU.

  It keeps its last copy until the person removes the subscription.
- The portal's host keeps the address in its request logs **for one day**: the team « 1vest Démo » is on Vercel Pro, not Pro with Observability Plus (the owner's answer of 2026-12-02 to the options asked on #439; Vercel's API does not show the plan). Vercel's runtime logs record each request's path, and keep it:
  - 1 hour on Hobby;
  - 1 day on Pro, this team's plan;
  - 3 days on Enterprise;
  - 30 days with Observability Plus, an add-on.

  A change of the team's plan or add-ons is reflected here; no check sees it.

  The page does not say where the logs are stored. Source: <https://vercel.com/docs/logs/runtime>, page updated 2026-08-28, read 2026-12-02.
- `core`'s logs never hold the token: it travels in a header between the portal and `core`, and no route of `core` writes it. The host's request logs of `core` do hold the paths of the invitation link and of the capture links, whose tokens sit in their addresses; rule 8 of the security ADR now says so.
- The matching sentence of `AGENTS.md`, section 3, is asked of the core track (#530).

## Reasons

- **Computed, not stored.** A token computed from a secret can be shown at each opening, as the frames need (« Copier le lien » at every visit). A leak of the database alone gives no feed.
- **No session, no other right.** The feed and the QR link each give one answer, read with the person's rights of now. A right withdrawn, or an account disabled, stops it at the next read.
- **Through the portal.** As MOB-06's capture page (`2026-12-01-capture-links.md`): `core` stays closed to the internet but the portals' servers, and the portal's host is the one the calendar knows.

## How it is held

- `apps/core/src/domain/events/feed.db.test.ts`:
  - one feed, shown again;
  - its digest only in the database;
  - its file read with the person's rights;
  - none for the back office;
  - renewed: the old address answers empty once, then 404;
  - a firm's feed, and its referent's scope for a firm head and an adviser;
  - the reset: empty once, then 404; a token we never made, 404;
  - a rotated secret: the old address 404, a new one shown;
  - the QR link: ten minutes, once, replaced, another person's refused;
  - a disabled account: empty once, then 404, and its QR link not spent;
  - the limits;
  - the reads older than a day dropped;
  - each portal reads its own audience's feeds only.
- `apps/core/src/domain/events/feed-ics.test.ts`:
  - an investor's entries: no amount, no fund, the demonstration line, « annulé » agreeing with the kind;
  - a firm's: one per day and kind, its clients;
  - an entry's identity across reads;
  - a debit's entries, and one sent back dropped;
  - the escapes and folds of RFC 5545.
- `calendar-debit.db.test.ts` beside it: a debit's line, its states, a firm's scope.
- `apps/core/src/api/routes.test.ts`: the two anonymous routes named, and each refused without the portal's key, or `GET` without an audience, before any database.

## Consequences

- PAR-27's feed follows the same rules for the adviser audience. Its entries list the clients its user is the referent of.
