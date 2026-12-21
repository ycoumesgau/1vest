/**
 * BO-23 « Inviter un investisseur institutionnel » for the accessibility test (lot 6): what the
 * stand-in of `core` answers for `GET lp-invitations`, the groups with their contacts, the open
 * institutional funds and a row of each state, so the audit sees the page full. Its shape is the
 * domain API's (`apps/backoffice/src/lib/lp-invitations.ts`, `LpInvitations`). Invented names.
 */
const GROUP = 'c1a0e7b2-5d3f-4a6e-9b8c-0d1e2f3a4b51'
const FUND = { id: 'f2b1c3d4-6e5f-4a7b-8c9d-0e1f2a3b4c61', name: '1vest Scale-up Fund IV' }
const DEBT = { id: 'f2b1c3d4-6e5f-4a7b-8c9d-0e1f2a3b4c62', name: '1vest Direct Lending VIII' }
const row = (n, state, invitation, extra = {}) => ({
  subscriptionId: `5b0c1d2e-3f4a-4b5c-8d6e-7f8a9b0c1d${10 + n}`,
  reference: `SOUS-AUDIT${n}`,
  group: { id: GROUP, name: 'Caisse des Estuaires' },
  fund: FUND,
  amount: 200000000,
  state,
  status: state === 'to_invite' ? 'initiated' : 'invited',
  fromSalesforce: state === 'to_invite',
  createdAt: '2026-11-09T09:00:00.000Z',
  invitation,
  ...extra,
})
const link = (n, more = {}) => ({
  id: `6c1d2e3f-4a5b-4c6d-8e7f-8a9b0c1d2e${10 + n}`,
  contact: 'Maud Séverin',
  hasAccess: false,
  sentAt: '2026-11-10T09:00:00.000Z',
  resentAt: null,
  acceptedAt: null,
  expiresAt: '2026-11-24T09:00:00.000Z',
  revokedAt: null,
  revokedBy: null,
  ...more,
})

export const LP_INVITATION_READS = {
  'lp-invitations': {
    asOf: '2026-11-12T09:00:00.000Z',
    groups: [
      {
        id: GROUP,
        name: 'Caisse des Estuaires',
        contacts: [
          { name: 'Maud Séverin', email: 'demo.mailbox+m.severin@example.test', position: 'Directrice des investissements', accessSince: null },
          { name: 'Bastien Corlay', email: 'demo.mailbox+b.corlay@example.test', position: 'Responsable de la conformité', accessSince: '2026-03-04T09:00:00.000Z' },
        ],
      },
      { id: 'c1a0e7b2-5d3f-4a6e-9b8c-0d1e2f3a4b52', name: 'Fondation Valmère', contacts: [] },
    ],
    funds: [FUND, DEBT],
    rows: [
      row(1, 'to_invite', null),
      row(2, 'sent', link(2, { resentAt: '2026-11-12T08:00:00.000Z' })),
      row(3, 'sent', link(3, { contact: 'Bastien Corlay', hasAccess: true }), { fund: DEBT }),
      row(4, 'accepted', link(4, { acceptedAt: '2026-11-04T09:00:00.000Z' })),
      row(5, 'expired', link(5, { sentAt: '2026-10-15T09:00:00.000Z', expiresAt: '2026-10-29T09:00:00.000Z' })),
      row(6, 'revoked', link(6, { revokedAt: '2026-11-06T09:00:00.000Z', revokedBy: 'Grégoire Aubertin-Lesueur' })),
    ],
  },
}
