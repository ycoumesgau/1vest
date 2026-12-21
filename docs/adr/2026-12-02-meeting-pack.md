# The meeting pack (PAR-71): its tables, routes and answers

Status: accepted (2 December 2026) by the session of the external workstream « Claire copilot »
(#437, step 3), for the technical shape the owner leaves to the sessions (standing rule of 30
November), as the core track agreed it on #558 and changed it on #568 (D2 v164 to v167). Who a
household's pack is shared with is the owner's decision of 2 December 2026 (below). It adds to
`2026-11-26-domain-api.md` (nine routes) and to `2026-11-29-demo-guards.md` (one cap).

## Context

PAR-71 « Dossier de rendez-vous »: the assistant assembles a pack for a client or a household
from figures read with the adviser's rights, the adviser edits it, ticks « J'ai relu », exports
it as a PDF and may share it in the client's space. D2 v153 draws the page and the PDF's cover,
v163 « Régénérer avec les données du jour », v164 the states after an assembly and the
contract's changes (#568). The model writes text from the figures it is given; it never decides
and never advises.

## Decision

- **Two tables** (migration 0038). `app.meeting_pack`: for a client or a household of the
  adviser's firm, exclusive and checked, a household of that firm by a composite key; a purpose
  of four values, « Autre » with 1 to 120 characters of its own; the language it is assembled in
  (the client's account's, else French; never asked by the request, kept by a regeneration;
  agreed on #558); its sections as JSON
  (kind, class, kept, text, whether the adviser wrote it, the figures and their digest); the
  note; the assembly's instants and who assembled it last, checked together; when « Le
  rendez-vous » changed after an assembly; « J'ai relu » with who ticked it, checked together.
  `app.meeting_pack_fund`: the presented classes in order, three at most.
- **Routes** under `/v1/partner`: `POST /meeting-packs`; `GET`, `PATCH /meeting-packs/{id}`;
  `POST …/assemble`, `…/validate`, `…/share`; `GET …/pdf`; `GET /clients/{id}/meeting-packs`,
  `GET /households/{id}/meeting-packs`. Another firm's adviser, the client and the staff get 404
  on each.
- **What `GET /meeting-packs/{id}` gives the page** (PAR-71's page, 6 December 2026): each
  section's `figures`, the blocks its PDF prints; `cover`, the PDF's cover lines; and `head`,
  page 2's title and « Préparé par ». All three come from the PDF's own functions and facts (the
  adviser who read the pack, else who created it; the day it was read, else assembled; the
  pack's firm and its status), in the pack's language. The preview therefore draws what the PDF
  prints. A section whose figures cannot be drawn reads with none, so the page still opens.
- **Answers.**
  - **400 for every invalid field**, `PATCH` of who it is for included, not the 422 that #558 and
    v164 wrote: the house answers 400 (`2026-12-01-salesforce-machine.md`).
  - **409 `gate`**: `assembling` (one runs), `needs_regeneration` (« Le rendez-vous » changed
    since the assembly: `validate`, the PDF and `share`), `not_validated` (`share` and the PDF
    before « J'ai relu », or a change since it was rendered), and `changed` (« J'ai relu » on a
    version that is no longer the one read: `validate` takes the `version` its `GET` gave).
  - **409 `wrong_status`**: `not_assembled` (an edit of sections before a first assembly) and
    `no_client` (nobody to file it for).
  - **429 `daily_cap` `meeting_packs`** and **503 `assistant_unavailable`**, the latter before
    anything is written.
- **The cap**: `CAPS.meeting_packs`, 10 a day per account, counted on `meeting_pack.assembled`
  (v164 item 6), a regeneration included. It is checked when an assembly is asked, under the
  register's lock, with the account's assemblies still running counted as spent
  (`capReached`'s `pending`, agreed on #558).
- **The assembly runs after the answer** (from the assistant, in the turn: below). The row changes only when it ends well and no later
  assembly was asked meanwhile. An assembly asked more than **5 minutes** ago with no outcome
  reads as failed, so that « Régénérer » is offered again. A pack whose first assembly never
  succeeded is not listed.
- **From the assistant** (PAR-70, D2 `PAR-70-etats` state 5): « Prépare mon rendez-vous avec … »
  calls `prepare_meeting_pack`, an adviser's chat tool, which creates the same pack under the
  same rights and cap (`createPack`, its line marked `from: 'assistant'` with the conversation),
  purpose « Point annuel » unless the adviser names one, the funds the adviser named only (a
  fund with several classes open to the firm is asked, never chosen), and assembles it **in the
  turn** with the turn's model, within 75 seconds and what the turn has left (25 kept for the
  answer), past which the answer says it is still being assembled. The same request again in
  the same conversation within `STALE_MS` finds the same pack.
  « Ouvrir le dossier » opens it (`open_screen`'s `meeting_pack`).
- **« Date du rendez-vous »** (#761, D2 v182 `PAR-71-date-partage`): `meeting_pack.meeting_on`,
  null until written or until « J'ai relu » is ticked, which gives it that day in Paris
  (migration 0057 gives a pack already read the day it was read). `PATCH` takes `meetingOn`
  (null: the day of the last tick, or kept while a review follows it); a day after today in
  Paris is 400 `future`, before 2020 `invalid`. Changed alone, it neither unticks « J'ai relu »,
  asks « Régénérer » nor waits for an assembly. It prints on the cover's kicker; page 2 says the
  assembly's day, the day of the figures. The annual review recorded from the pack
  (`meetingPackId` on the household's review, one household) carries
  `client_review.meeting_pack_id` and `follows_meeting`, and its date follows the pack's until
  its date is changed in PAR-21 or PAR-62, which keeps the link so the page says « a sa propre
  date ». It is recorded at the pack's date only (400 `not_the_meeting`). While it follows, a
  date in another year is refused (409 `review_other_year`, #826): PAR-62 keeps one review per
  client and year. A shared document never changes.
- **Texts.** A text sent back as it is keeps whose it is: an assistant's text saved unchanged
  stays marked « IA … ». A different text is the adviser's; an empty one clears the section, and
  the next assembly proposes it again.
- **A household's pack is shared only with the members the adviser chooses** (the owner's
  decision of 2 December 2026, #568 and #437; D2 v167). Nothing is shared by default.
  `GET` gives `share.members`: each current member who is the firm's client, with their
  `name`, `firstNames`, `lastName` and `civility` (for the dialog's sentences), `holderId` when
  they hold in their own name (choosable), and `companies`, the household's companies they are
  a client through, whose figures the pack shows too (a member through companies only is listed,
  never choosable); and `share.companies`, every company among the holders the pack reads,
  whoever represents it, since each recipient sees their figures. `share` takes `holderIds`, chosen
  among them: 400 `recipients_required` without one, `not_a_member` for anyone else, never a
  company's documents (#568, item 10). Each recipient sees the whole pack, the others' figures
  included; D2 v167's dialog says so before the adviser confirms (the screens' pull request). Each `meeting_pack.shared` line
  names who it was shared with at once, in the adviser's name. A client's pack goes to its
  client, with no choice (`client_pack` if one is sent). A pack whose holders changed since
  the assembly (who they are, their person, firm, household, shown direct orders, as
  `meeting_pack.assembled` records them; an older line counts as changed) waits for
  « Régénérer », as a changed « Le rendez-vous » does: `holdersChanged`, then
  `needs_regeneration`. Foundations 4.6 states this exception, and
  PAR-71's rule 5 (#609); the isolation matrix holds its two cases (#610).
- **The firm's colour** tints one element of the PDF, the 6 px rule above « Votre conseiller » on
  the cover (D2 v165, item 12): `organisation.branding.colors.accent`, a `#rrggbb` that PAR-61
  stores already made readable (the kit's `firmAccent`); 1vest's ink when none is stored.

## Reasons

- A table rather than `ai_proposal`: the pack is the adviser's document, edited, read again and
  shared; its figures and their digest tell the adviser when a kept text is older than the
  figures (v163).
- The cap counts what succeeds, as v164 states. Counting the running ones as spent is what
  stops packs asked together from passing it.
- `version` on « J'ai relu »: the adviser ticks what they read. An assembly or an edit that
  lands between the read and the tick is not validated unseen.
- From the assistant, the pack is assembled in the turn because the design has Claire say
  « J'ai assemblé » with the pack's dated sources, which only an ended assembly gives. Creating
  it is the adviser's request, as « Préparer un rendez-vous » on the page: an unvalidated draft
  that changes no status and no field of a client, and leaves nothing before « J'ai relu »
  (foundations 11.1, rule 3).
- The household rule is the owner's: a household groups people for the adviser's follow-up and
  does not make its members see each other's wealth, so sharing is a conscious choice of the
  adviser, member by member, « pour éviter les accidents ».

## How it is held

- `apps/core/src/domain/meeting-packs/meeting-packs.db.test.ts`: rights, validation, the
  assembly, the cap (on successes, asked together), « Régénérer », the texts' owner, the
  version, the households' sharing (Santerre: a member through a company only, another household's or firm's client refused;
  Mercadier: one or both spouses chosen; a member who is not a client; holders changed since the assembly).
- `apps/core/src/api/meeting-pack-routes.db.test.ts`: the routes, 503 with nothing written,
  400 on who it is for, 409 `needs_regeneration` and `changed`.
- `apps/core/src/domain/meeting-packs/pdf.test.ts`: the PDF's order, marks and risk lines.
- `apps/core/src/domain/meeting-packs/meeting-date.db.test.ts`: the meeting's date (its
  default, a change, the future refused, the review following it or not, another year, a shared
  copy unchanged, the cover, migration 0057's backfill); `pack-screen.dom.test.tsx`: its field.
- `apps/core/src/domain/assistant/meeting-pack-tool.db.test.ts`: the pack from the chat (rights,
  classes, cap, the same request again, the turn's budget, the line's origin);
  `packages/portal/src/assistant/present.test.ts` and `assistant.dom.test.tsx`: its button and
  chips.
- `apps/core/src/domain/access/isolation.db.test.ts`: a household's pack read by the member
  chosen, whole, and by no other member (#610).
- `apps/core/src/domain/db/migrations.db.test.ts`: the migration's replay and drift.
