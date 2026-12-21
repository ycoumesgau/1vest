# An access to a client group that ended: what its person may still read

Status: accepted (2026-12-03). The route, the fields and the rules are the session's, under the
owner's rule of 30 November 2026 (the shape of routes, fields and contracts is decided without
him), within the conditions the core track set on #647. Screens D1 v257 `GroupeSansEntite` and
v260 `GroupeSansEntiteRetrait` (INV-10 and INV-70, « plus aucune entité »). Lot 6 (#573,
point 4).

## Context

The investor portal finds its client group in `GET me`'s grants in force. Once every grant of a
person has ended, `me` holds none. The portal then cannot tell a person whose access ended from
one who never had a group. It also cannot name the group, the day the access ended, who set or
withdrew it, or whom to ask. D1 draws that state as a space with no navigation, after sign-in and
on every page of the space. A person who reads nothing of the group any more may still read
these few facts about their own access.

## Decision

- **Route**: `GET /v1/investor/client-groups/ended` (`domain/institutional/ended.ts`), signed in
  only, computed on read, nothing stored. It answers 404 in each of these cases:
  - another audience;
  - a session that holds a grant in force on anything (a group, an entity or an order), or a
    grant still to come. Both are read at this read's own instant: any grant not withdrawn and not
    ended. A grant that starts between the session's rights and this read is not taken for
    ended;
  - no ended grant that reaches a client group.
- **Which grant**: the session's own grants that are withdrawn (`revoked_at`) or whose
  `ends_at` has passed. A grant withdrawn before it started never gave an access, and is left
  out. Each one's end is its withdrawal when that came before its planned end, else its planned
  end. The most recent end answers, then the first by id when two ends are equal. It must reach a
  client group, in one of three ways:
  - directly (`client_group_id`);
  - through one of its entities (`holder_id`);
  - through one of their orders (`subscription_id`). An order reaches its entity's group, or,
    while it has no entity, its own `client_group_id`, as `authorize` places it.
- **Fields**:
  - `group: { id, name }`;
  - `endedAt`: the day the access ended, either the Paris day of its withdrawal or the last
    day of its planned end;
  - `revoked`;
  - `endsAt`: the last day of the planned end, or null. A planned end is stored as the start of
    the day after its last day (UTC, `invitations/service.ts`, `endOfDay`), so its last day is
    the UTC day just before it;
  - `setBy`: `granted_by`'s name;
  - `revokedBy`;
  - `admins`.

  `revoked` is true only for a withdrawal before the planned end, or with none. v260 draws « a
  retiré votre accès … Il devait durer jusqu'au … ». A grant withdrawn after its date had already
  ended, so it reads as an end at its date: its `endedAt` is that date, not its withdrawal's. The
  core track's text on #647 put `revoked_at` first, and it was told of this.

  `revoked` is a field of its own, beyond the core track's first list. The other fields leave
  one case open: a withdrawal on the planned end's last day gives the same `endedAt` and `endsAt`
  as an end at its date. The screen also reads the state from one field, not from comparing
  dates.

  Names only, never an address. Nothing of an entity, an order or a document. A person whose only
  grant was on one order never read the group (`client-groups/{id}` answers 404 to that grant).
  Once that grant has ended, they read its name and its administrators' names. #647 agreed this:
  the screen names the group, and whom to ask for an access again.
- **Who withdrew it**: the actor of the grant's last timeline row (`subject_type =
  'access_grant'`, `subject_id` the grant), or no one when that row has none (a withdrawal by the
  system). No column is added. Whatever withdraws a
  grant (INV-72's « Équipe et droits ») writes that row through the one write path (rule 7). Until
  then no grant is withdrawn in the demo, and `revokedBy` is null. The row is the last one of any
  action: a withdrawn grant is not changed again, so its last row is its withdrawal. If a later
  write path changes a withdrawn grant (to restore it, for example), it filters on the
  withdrawal's action.
- **Its administrators**: the group's team administrators. Like the invitations service's
  `teamAdminsOf`, a `team_admin` grant on the group or on one of its entities counts. Unlike it,
  the grant must also be in force: not withdrawn, started and not ended. A disabled user counts
  for none, as in the group's read. Distinct names, sorted in French.
- **The screen** tells a withdrawal by the group's administrator (named once, v260) from one by
  someone else by comparing the revoker's name with the administrators' names. Two people of the
  same name would get the shorter sentence; the demo's people have distinct names.
- **The portal**: `SpaceLayout`'s `bare` (granted on #647) replaces the menu and the page with
  the screen: the head, the screen and the footer. The investor's layout asks for the read only
  when `me` holds no grant. On any failure it shows the space as for anyone. In this state the
  head's notifications panel lists nothing: the group's past notifications are not shown to
  someone who no longer reads the group.

## Reasons

- **A read of its own**, not more fields on `me`: `me` stays what is in force. This read answers
  only when nothing is, and only about the person's own grants.
- **The timeline for the revoker, not a column**: a column would change the data schema, which
  is on the closed list. The one write path already writes a row with its actor for every
  change.
- **The last day, not the stored instant**: v257 says « a pris fin le 31/03/2027 » for an access
  invited « jusqu'au 31/03/2027 ». The stored instant is 01/04 at midnight.
- **Administrators in force only**: the screen names whom to ask now. A withdrawn, ended or
  disabled administrator cannot give the access back.
- **No notification**: the panel would list the group's past notifications, which the person no
  longer reads.

## How it is held

- `apps/core/src/domain/access/isolation.db.test.ts`, « an access that ended »: the fields, the
  three paths, an end that reaches no group, the order of ends and its tie, a withdrawal with no
  planned end and one after the date, the revoker from the last row, the administrators in force,
  and the 404s.
- `apps/core/src/api/routes.test.ts` finds the route by itself and holds it as signed-in only.
- `apps/investor/src/components/group-ended.dom.test.tsx`: the sentences, the title, the
  actions.
- `apps/investor/src/app/layout-scope.dom.test.tsx`: the screen replaces the pages, and the app
  is still told the session is signed in.
- `packages/portal/src/bare.test.tsx`: the space with no navigation, and no unread count.
- The revoker's timeline row is held by nothing until INV-72 writes it: INV-72's tests must
  read it back through this read.

## Consequences

- INV-72's withdrawal must write the grant's timeline row with its actor, or `revokedBy` stays
  null and the screen says « Votre accès a été retiré le … ».
- Five sentences D1 does not draw are asked of D1 in #688, with the head in this state and its
  phone width: an unknown setter, an unknown revoker, a revoker who is not the administrator, no
  administrator, several administrators. The owner is asked on #573 what « Écrire à 1vest »
  does until INV-105.

## Addendum, 15 December 2026: the access that ends soon (D1 suite v52 `EquipeEtats` 9 b)

- **Route**: `GET /v1/investor/client-groups/ending` (`domain/institutional/ending.ts`), for a
  session in force; 404 for any other audience and when nothing ends soon.
- **Which grant**: the session's subscription-scope grants in force (started, not withdrawn, not
  ended) with an end, the earliest first; one is skipped when another grant in force of the same
  person keeps its order open after that end (on the same order, its entity or its group, with a
  later end or none), since « vous ne verrez plus » would then be false.
- **When**: from 30 days before its last day (read as here, the day before the stored end),
  counted from today in Paris; through its last day.
- **Fields**: that last day, the order's fund and entity (none for an order with no entity yet),
  and the group's team administrators in force, by name, as above. A person in force reads no
  more of the group than this ended read gives one whose access ended.
- **Held by** `ending.db.test.ts`: the 30-day bound, a withdrawn grant, a grant not started, the
  order that ends first, an extension, a covering group access, another audience. No e-mail (D1).
