# « Un conseiller vous invite »: how she is told, what she reads, and asking for another

Status: accepted (2026-12-05). The routes, the fields and the rules are the session's, under the
owner's rule of 30 November 2026 (the shape of routes, fields and contracts is decided without
him); the screens are D1 v236 `InvitationCabinet`, `MInvitationCabinet`, `InvitationCabinetEtats`
and `InvitationCabinetArrivee` (INV-03, #253, #577). What the session read on its own is marked
[P]. It amends `2026-11-30-adviser-introduction.md`, whose journey it completes on her side.

## Context

A firm that sales proposed invites the client by an invitation of the kind
`client_by_introduction`, whose token is never sent (`2026-11-30-adviser-introduction.md`). She
answers in her space. The notice pointed to `/conseiller`, a route the portal did not serve; she
got the generic E5; her read held the open invitation only, so INV-03's ended states (accepted,
declined, expired, withdrawn) had nothing to show; and « Demander un autre conseiller », which
`InvitationCabinetEtats` draws on an expired or withdrawn invitation, had no route.

## Decision

- **How she is told.** The notice `INTRO_INVITED` (in the app and by push) leads to
  `/conseiller`. With it, the e-mail `introduction.invited`, in place of E5: her civility and
  last name, the adviser's and the firm's names (« Benoît Lormel, du Cabinet Lormel Conseil, vous
  invite… »), a button to `/conseiller`; never the adviser's message, an amount or a fund
  (foundations 12), and no invitation link (her address may be outside the demo mailbox). It is
  not written when her switch « Demandes de nos équipes » is off by e-mail (INV-103), as the
  notice it stands for would read it [P].
- **What she reads.** `GET adviser-requests` gives each request, beside `invitation` (the open
  one, unchanged), `lastInvitation`: the latest invitation a firm sent on it, open or ended, as
  INV-03 shows it. `status`: `pending`, `accepted`, `declined` (a revocation her decline made,
  read from the line `invitation.declined`), `expired` or `revoked`. The firm that sent it is the
  request's while the request points to it, else the firm proposed last before it was sent, from
  the request's history (an adviser may belong to two firms) [P]. Then the adviser's name,
  gender, the contact shown to clients (PAR-80) else the sign-in address, and phone; the message,
  the dates, `answeredAt`.
- **She asks for another adviser.** `POST adviser-requests/{id}/actions/another`, no body, her
  own request, investor audience only (else 404). When the current proposal's invitation
  expired unanswered (the request `invited` on it) or was withdrawn by the firm proposed now (the
  request `proposed` again, the invitation sent after that proposal, not her decline), the
  request is closed (reason `other`, by her; a line `introduction.closed`, staff only,
  `after.anotherAdviser`: `expired` or `revoked`) and a new request on the same fund opens, as
  « Être mis en relation » does, with its sales task. She did not decline the firm, so no firm is
  told and any firm may be proposed again [P]. The answer is `{ id, to }`: the open request and
  her address. Held, answered as it is and changing nothing: already `requested` or `declined`,
  an invitation she declined, an invitation older than the last proposal, none sent [P]. Closed
  by sales: a new request. An open invitation: 409 `wrong_status`; accepted: 409; a firm already
  hers: 409 `has_adviser`.
- **The firm's resend and revoke** answer 409 `wrong_status` once the request is not `invited`
  (`current`: the request's status), so a declined invitation is not sent again.

## Consequences

- INV-03 shows the invitation while it is open, then how it ended; the home's banner shows while
  one is open. Checked by `introductions.db.test.ts` and the investor's tests.
- Asking for another adviser leaves the old request closed in her record's history (BO-31) and
  the new one in sales' queue (BO-94-file).
