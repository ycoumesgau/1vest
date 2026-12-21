# Pull request size

How this project cuts work into pull requests. Detail of `AGENTS.md` section 6, "One task, one
session; one branch per pull request". The rules are the owner's (16 December 2026), drawn
from 298 merged pull requests measured over 8 to 16 December and from twenty sessions asked
how they would have changed their work (the study and the answers are kept by the owner, not
in this repository). No check enforces them yet; review holds them. The `pull-request-size`
sheet of the setup-for-coding plugin's playbook (<https://github.com/ycoumesgau/setup-for-coding>)
gives the reasons and the sources.

What a pull request costs here, whatever its size: a `Verify` run on the pull request and
another in the merge queue, about 145 runner-minutes each, and about 27 minutes per passage in
the queue. In the period measured, 44 pull requests (15%) only copied design frames, and 40
exceeded 5,000 lines.

## Rules

1. **The unit.** A pull request delivers a piece that stands on its own, end to end: a screen
   or a flow with its part of `core`, its texts and its tests. Never a design delivery, a
   review round or a red run. Independent small fixes of one request go together, cut by
   surface (`core`, one portal), not by issue. A task that needs several pull requests stays
   in the session that started it, which opens them one after another and keeps the thread of
   the work; a new session is for an independent task.
2. **The size** is counted in hand-written lines, added plus deleted, without tests, texts,
   generated files and lockfiles. Until `scripts/risk-tier.mjs` prints it (#1343):

   ```sh
   git diff --shortstat origin/main...HEAD -- . ':!**/*.test.*' ':!packages/i18n/**' \
     ':!**/migrations/meta/**' ':!apps/core/src/cms/migrations/*.json' ':!docs/design/**' \
     ':!packages/ui/design-system/**' ':!packages/ui/src/logos.ts' ':!pnpm-lock.yaml' \
     ':!apps/core/src/cms/payload-types.ts' ':!apps/core/src/app/(payload)/admin/importMap.js'
   ```

   - Below about 150 lines: no pull request of its own, unless rule 8 allows it. The work
     waits on its branch and joins the next lot.
   - From 200 to 1,500 lines: the target (between 150 and 200, a pull request of its own is
     allowed).
   - Above: cut at a seam that is checked on its own, preferably a group of screens or states
     with their part of `core`. Cut "`core` first, screens after" only when another session
     consumes the `core` part, or when it carries a migration or rights. A contract change
     read by several screens stays one pull request if its review holds in two rounds.
   - Never mix tier 2 (rights, a migration, `AGENTS.md` or another file that binds agents)
     with an unrelated feature.
3. **Open pull requests.** One per session. A second is allowed when
   `node scripts/overlap.mjs` shows no file in common. Never stack a branch on a pull request
   that has not merged: a squash merge of a stacked branch has duplicated a type and erased
   another session's fix. Wait for its merge, working locally.
4. **Design that arrives in pieces.** Keep building on the same branch as each piece arrives.
   Open the pull request when the `needs-design` request is built, or at the latest three
   hours after the first piece if what arrived stands on its own; the rest goes to the next
   lot. Open at once if another session waits on the `core` part. A piece that arrives while
   the pull request is in the queue goes to the next lot.
   - Copies made for a workstream that builds elsewhere and reads only `main`
     (`docs/external-workstreams.md`): grouped, at most one pull request every four hours,
     exempt from the size band.
5. **Before opening:** reviews done, the owner's questions settled, `node scripts/verify.mjs
   --full` run (it needs `TEST_DATABASE_URL`; if it could not run, say so with its date and owner).
   **After opening:** one grouped push per review round or
   per red run, after replaying locally the check that failed. A decision or a defect that
   arrives while the pull request is queued goes to the next lot, unless it blocks
   production.
6. **A replay in production** gives one pull request for all its findings. Exception: a
   blocker that stops the replay gets its own, one at a time, with the non-blocking defects
   seen so far and the test that reproduces it, seen red.
7. **The merge queue.** Dropped by a failure foreign to the pull request: queue it again once,
   without a push. Dropped by a conflict: merge `main` once and queue at once. A flaky test on
   `main`: one session owns the fix and says so on an issue before coding; the others queue
   again. Follow the merge at the lowest effort, and prepare the next lot on a new branch from
   `main`, without a pull request.
8. **Exceptions to the floor:** a fix that blocks production, a red `main` or queue, a
   dependency of another session, a separate issue to close, a test pass by the owner (one
   pull request per pass).
9. **Reviewers** receive the diff without the generated and copied files (migration
   snapshots and Payload's migration JSON, `docs/design/`, `packages/ui/design-system/`, the
   lockfile, `payload-types.ts`, `importMap.js`, `logos.ts`) and without `docs/plans/`; tests
   and texts stay in it.
10. **Domain migrations** (drizzle numbers them in sequence: two branches take the same
    number, and the second to merge is dropped). Before queueing a pull request that adds one,
    look for another open pull request with auto-merge on that adds one: `gh api
    'repos/ycoumesgau/1vest/pulls?state=open&per_page=100' --jq '.[] | select(.auto_merge)
    | .number'`, then `gh api repos/ycoumesgau/1vest/pulls/N/files` for each. If there is
    one, wait for its merge. Then renumber yours on top of `main` and queue at once. Until the
    script of #1344 exists, by hand: keep a copy of your SQL, take
    `apps/core/src/domain/db/migrations/meta/` from `origin/main`, delete your `.sql`, run
    `pnpm --filter @1vest/core db:generate --name <name>`, copy your saved SQL whole
    over the generated file, and run `migrations.db.test.ts` (its drift check proves the
    snapshot matches the schema). Payload's chain is
    named by time; only its `index.ts` is shared (#1345).
