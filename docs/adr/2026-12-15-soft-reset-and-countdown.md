# Two resets, each announced ten seconds ahead

Status: accepted (2026-12-15). The product decisions are the owner's, on 15 December 2026: a
soft reset of the demonstration's data beside the full one, which keeps its code; what a real
account is; the house's shared data restored even where a real account used it; a message to
the people connected about ten seconds before, how many are active, a cancel within those
seconds, never a block; the soft reset offered in BO-94 and on the « Déjà joué » card of J7, J8
and J9, not on the demonstration's home; the three checkpoints on the soft reset, with no code.
The screens are D3 v233 to v237 (BO-94, BO-01) and D0 v159 to v161 (`DemoReset`). The shape below is technical, decided
under the owner's delegation of 30 November 2026. Amends `2026-12-07-guided-journeys.md` and
`2026-11-29-portal-sign-in.md` (the presenter's code covers the full reset only),
`2026-11-26-domain-api.md` (the reset's and the checkpoints' routes) and `2026-11-29-register.md`
(the kept entries); `2026-11-29-demo-guards.md` keeps its rule (a reset touches `app` only), and
this one says what the soft reset keeps of it.

## Context

Until now a single reset, behind the presenter's code, erased everything, the accounts real
people created by sign-up included. Replaying J7, J8 or J9, which run once between two resets
(`2026-12-08-group-journeys.md`), therefore erased the accounts of people testing on their own.
A reset also ended the sessions of everyone with no warning.

## Decision

- **A real account** is one born of the direct sign-up (`auth.account_created` with `by:
  sign_up`) at an address outside the demo mailbox (`keep.ts`, `realAccounts`). A sign-up at an
  alias of the mailbox, an account a journey or an adviser made, is the demonstration's.
- **The soft reset** (`demo`, « Remise à zéro de la démo ») keeps the real accounts and what is
  theirs, then writes the seed as the full reset does, then writes the kept rows again
  (`keep.ts`). The accounts are read in the reset's transaction, under the chain's lock, so that
  one signed up a moment before is kept. What is theirs is found from the schema's single-column
  foreign keys, not a list: down from the account, its person and the holders only real accounts
  reach (the sign-up's own), the subjects of the timeline and notifications, then up to what a kept row
  references, but for the house's shared state (`SHARED`: funds, NAVs, events, remuneration
  runs…), which the seed restores. A kept row whose reference the seed no longer writes is
  dropped, with what needs it. A real account stays signed in; a demonstration profile's
  session ends. The register is closed and archived, and a new chain opens with « registre
  ouvert », as for every reset; the kept accounts' timeline entries are then written again after
  the seed's, in their old order, with new numbers, their content and time unchanged, so that
  the new chain covers every entry of the timeline (foundations 8.5) and their originals stay as
  they were hashed in the archive. Such an entry may carry a time before « registre ouvert ».
- **The full reset** (`full`) is the former one, behind the presenter's code, checked when it is
  announced. **The checkpoints** rest on the soft reset and ask no code.
- **Announced, then run.** `POST demo/resets` announces a gesture (`app.demo_reset`, migration
  0089): one at a time (an advisory lock taken after the chain's; `409 pending` otherwise, but an
  administrator's gesture takes the place of a card's that no runner claimed), `runAt` ten seconds
  later, and a 256-bit token given once, stored as a digest under `AUTH_SECRET`. The announcer,
  and only them, cancels it or runs it with that token (`POST demo/resets/{id}`, `cancel` or
  `run`), by its session in BO-94, by its visitor mark from a card. Before `runAt` a run is
  refused (`too_early`); a minute after, an announcement nobody ran has lapsed. A runner claims
  the row first (`started_at`, set once): a claimed reset is no longer cancelled, and a second
  runner waits for its end instead of running it again. The announcement, its cancellation and a
  failure are timeline rows, staff only (D3 v233: « L'historique garde la demande et son
  annulation »). The reset empties `demo_reset` itself.
- **Where it runs.** On the server (D3 v233: « Quitter la page ne l'arrête pas »): the
  announcement's route waits after its answer (`after`, `runWhenDue`) until `runAt` plus two
  seconds, then runs it unless it was cancelled or claimed. The announcer's page counts down and
  asks for the run at 0 too, so that it moves on when the reset ends (BO-94 to the sign-in, a
  card to the journey's first step). A portal keeps a card's token in an HttpOnly cookie of its
  own path (`/parcours`, two minutes), never in the page; BO-94 in its own (`bo_demo_reset`).
- **The notice.** `GET demo/resets/notice` (from a portal, no session) answers the reset
  announced, running, or cancelled or failed within eight seconds (« Remise à zéro annulée »),
  or `done` for 150 seconds from its start, read from the reset's own timeline line, which
  carries the `runAt` it was announced for (the run outlasts no `maxDuration`, 120 s); the same
  for everyone. While a reset runs its read waits (the reset empties `demo_reset`): a page shows
  « Remise à zéro en cours… » from 0 (D0 v160, D3 v235) and ends only on the `done` of the reset
  it saw announced or running, so a cancel or a failure it missed, or a failed read (`503`, never
  « no notice »), ends nothing. BO-94 follows only the reset its tab announced, here or before a
  reload; its end sends the page to BO-01, whose banner names that reset (D3 v237); a failure
  shows its banner. One read at a time, while seen. Every page of the three
  portals asks it every three seconds while it is seen, through its `/parcours/remise`, cached a
  second at the edge. The page that announced the reset leaves the message out
  (`sessionStorage`). A real account reads « vos données sont gardées » for the soft reset,
  « effacées » for the full one (`me.kept`).
- **The people active** (`GET demo/resets?gesture=`): the sessions not ended and seen in the
  last five minutes, the asker's left out (a card's portal sends its session), or the browsers in
  a journey run seen in that time,
  whichever is larger; for the full reset, how many of those sessions are on a real account.
  Numbers only, never a name or an address. The files erased (« dossiers de démonstration »)
  are the holders the seed does not write, but the real accounts'.
- **Who may ask.** BO-94: an administrator, every gesture. A card: any visitor, the soft reset
  only (`403` for the full one and the checkpoints), and only once J7, J8 or J9 is played since
  the last reset (`409 not_played`), as the card itself shows. Six cards' announcements in ten
  minutes, every browser together, then `429` (a visitor mark is the browser's own word): an
  announce and cancel in a loop would otherwise write the history and flash every page.
- **Real accounts on the pages.** D3 v233 says a sign-up account « ne reçoit rien », D0 v159
  draws it a toast « vos données sont gardées »: the pages follow D0, whose component it is.

## Reasons

- Keeping by foreign keys holds the rule for tables added later; a list of tables to keep
  would be forgotten by the next migration.
- The owner wanted the reset « quasi instantané » with a warning; ten seconds is his number. The
  deployment has no scheduler at the second, but a function may work after its answer: the
  announcement's own function holds the countdown, within its `maxDuration`.
- A claim by a conditional update, not a lock held through the reset: the reset itself takes the
  chain's lock for tens of seconds, and a cancel must answer at once.
- The token in an HttpOnly cookie keeps a cancel or a run to the browser that announced it, so
  another page cannot cancel or run someone else's reset.
- Polling every three seconds, cached a second, costs one call to `core` per second at most,
  whatever the number of pages; a push channel would be a new provider.

## Limits

- The soft reset from a card has no cap beyond the played journey and the six announcements:
  once J7, J8 or J9 is played again, any visitor may reset the demonstration's data, as any visitor
  could already open the administrator's profile. The real accounts are never touched by it.
- A holder that a demonstration user ever held a grant on, ended or not, is not a real
  account's own: a real account invited to a demo client's holder keeps its account, not the
  client.
- Foreign keys of several columns (the households') are not followed: a real account holds none
  today.
- If the function that holds the countdown is stopped (a deployment at that second), the reset
  runs only if the announcer's page asks; otherwise it lapses, which is the safe side.
- A browser that clears its storage after announcing sees its own message; nothing else.
- A page hidden for the whole run and its 150 seconds of `done` reads nothing: its next action
  lands on the sign-in, which then says nothing of the reset, unless its tab announced it.
- A page that saw a reset end tells the sign-in for ten minutes, in its tab only: another tab, or
  later, signs in with no banner.

## How it is held

`domain/demo/keep.db.test.ts` (what the soft reset keeps and restores, the register, a real
account's flag, its sessions counted for the full reset, a bare sign-up kept whole, a checkpoint
keeping a real account and its e-mails, the files counted, a demo holder a real account was
granted), `domain/demo/countdown.db.test.ts` (the right, the played card and its journeys, the
cards' cap, one at a time, an administrator's precedence, cancel and run by the
announcer only, not before its time, the lapse, the claim, the server's run, the history, the
notice, its failure by the run's clock, a checkpoint's end and a line without its time, the
people active, the code of the full reset, the last reset « de la
démo »), `api/reset-notice-route.test.ts` (the notice's key),
`domain/demo/checkpoints.db.test.ts` (checkpoints with no code, on the soft reset),
`domain/demo/demo.db.test.ts` (the full reset), `api/routes.test.ts` (the anonymous list),
`packages/portal/src/guide/reset-routes.test.ts` (the token's cookie, the forms from another
site, the notice's cache and its failure), `packages/portal/src/guide/reset.dom.test.tsx` (an
open page's toasts and its sign-in), `packages/ui/src/reset.dom.test.tsx` (the kit's running and
done states), BO-94's `resets.dom.test.tsx` (its own failure, its end and its failure by the
notice, after a reload too, never another's reset or over a confirmation), BO-01's
`lib/reset-signin.test.ts` (the banner by reset, no other text),
`domain/db/migrations.db.test.ts` (migration 0089).
