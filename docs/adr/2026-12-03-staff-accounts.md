# The staff accounts: their read and their roles (BO-90)

Status: accepted (2026-12-03). The shape of fields and routes is the session's to decide: the
owner's rule of 30 November, restated in the project's instructions, leaves it to the session
when it carries no product stake; what the screen shows is drawn in D3 `BO-90-utilisateurs` and
`BO-90-modifier` (v167). The core track granted the write and the second approval's column to
the back-office track on #675 (3 December 2026,
https://github.com/ycoumesgau/1vest/issues/675#issuecomment-7365408458): one pull
request, tier 2 with a second pass, `authorize`, the lock, `record()`, a role never updated in
place, as written below. It amends `2026-11-26-domain-api.md` (lists) and
`2026-12-01-remuneration.md` (BO-84's approval and statement read).

## Decision

- **`GET /v1/backoffice/staff-accounts`**, right `staff.manage` (the administrator).
- **Read whole, not by cursor.** The demonstration's accounts are fixed, six in the seed.
- **What it serves.** Each account has `id`, `name`, `roles`, `secondApproval`, `since` and
  `lastSignInAt`, plus `you` for the caller's own account.
  - `roles` are the roles held now, administration first.
  - `secondApproval` is BO-84's second approval above the threshold, held on the account's
    middle office role.
  - `since` is when the newest of those roles was given.
- **Who is listed.** Only back-office users who sign in now and hold a role.
- **`PUT /v1/backoffice/staff-accounts/{id}/roles`**, right `staff.manage`, body
  `{ roles, secondApproval, reason }`; it answers the account as the read lists it.
  - 400: `roles` `required` or `invalid`; `secondApproval` `invalid` or `middle_office_only`;
    `reason` `required` or `too_long` (1 000 characters).
  - 404: an account that is not a staff account signing in now.
  - 409 `gate` `last_admin`: the account is the only administrator. 409 `gate` `own_admin`: one
    never takes back one's own administration, even with another administrator (v167). Both
    are decided under `FOR UPDATE` on the administrators' rows of `staff_role`.
  - Nothing changed: 200, nothing written.
  - A role taken back keeps its row (`revoked_at`). A role given again takes back the same row,
    with the time it is given again (`created_at`, the read's `since`); a new one is inserted.
    A role is never changed in place. Middle office taken back takes its second approval with
    it: given again, the role comes back without it unless it is ticked again.
  - One timeline line, `access.staff_roles_changed`, staff only, with `before` and `after`
    (`roles` sorted, `secondApproval`) and the `reason`. BO-91 reads it as an access line.
  - Rights are loaded on each request (rule 6): the change holds from the account's next
    request, without signing out.
- **The second approval is a right.** `staff_role.second_approval`, false by default and true
  on a `middle_office` row only (a check constraint, migration 0047). BO-84's second approval
  asks it of the second approver, besides being another person than the first (`gate`
  `second_approval`). The seed gives it to Théo M., as the frame draws him, so that BO-84 above
  the threshold works after a reset.
  - BO-84's statement read serves `secondRight`: `yours`, whether the caller holds it, and
    `holders`, the names of the other accounts holding it now, neither the caller nor the first
    approver. The page locks « Approuver » before any click and names them (D3 v169 state 7).

## How it is held

`apps/core/src/domain/staff/accounts.db.test.ts`, `apps/core/src/domain/staff/roles.db.test.ts`,
and BO-84's `apps/core/src/domain/remuneration/backoffice.db.test.ts` (the second approval).
