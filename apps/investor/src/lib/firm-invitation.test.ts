import { describe, expect, it } from 'vitest'
import type { AdviserRequest, FirmInvitation } from './core'
import {
  ofFirmKey,
  openInvitation,
  paragraphs,
  partnerKey,
  shownInvitation,
} from './firm-invitation'

const invitation = (id: string, status: FirmInvitation['status'], sentAt: string) =>
  ({
    id,
    status,
    firm: { name: 'Cabinet Lormel Conseil', city: 'Lyon' },
    adviser: { name: 'Benoît Lormel', gender: 'male', email: null, phone: null },
    message: null,
    sentAt,
    expiresAt: '2026-12-31T00:00:00Z',
    answeredAt: null,
  }) satisfies FirmInvitation
const request = (id: string, last: FirmInvitation | null): AdviserRequest => ({
  id,
  status: 'invited',
  fund: null,
  requestedAt: '2026-11-12T08:00:00Z',
  to: 'ines.kervella@exemple.fr',
  lastInvitation: last,
})

describe('the invitation INV-03 shows', () => {
  it('is the open one first, else the newest that ended, else none', () => {
    const ended = request('r-1', invitation('i-1', 'declined', '2026-11-14T10:00:00Z'))
    const open = request('r-2', invitation('i-2', 'pending', '2026-11-12T10:00:00Z'))
    expect(shownInvitation([ended, open])?.invitation.id).toBe('i-2')
    expect(openInvitation([ended, open])?.invitation.id).toBe('i-2')
    const older = request('r-3', invitation('i-3', 'expired', '2026-11-01T10:00:00Z'))
    expect(shownInvitation([older, ended])?.invitation.id).toBe('i-1')
    // The home's banner waits for an open invitation only.
    expect(openInvitation([older, ended])).toBeNull()
    // Accepting one firm withdrew her other request's invitation, sent later: hers is shown.
    const taken = request('r-6', invitation('i-6', 'accepted', '2026-11-02T10:00:00Z'))
    const withdrawn = request('r-7', invitation('i-7', 'revoked', '2026-11-20T10:00:00Z'))
    expect(shownInvitation([withdrawn, taken])?.invitation.id).toBe('i-6')
    expect(shownInvitation([request('r-4', null)])).toBeNull()
    // A read from before the field: no invitation.
    expect(shownInvitation([{ ...request('r-5', null), lastInvitation: undefined }])).toBeNull()
  })

  it('says « du Cabinet … », « de Garonne … », and keeps the message’s paragraphs', () => {
    expect(ofFirmKey('Cabinet Lormel Conseil')).toBe('inv.firminv.of.du')
    expect(ofFirmKey('Garonne Patrimoine Conseil')).toBe('inv.firminv.of.de')
    expect(ofFirmKey('Hélianthe Patrimoine')).toBe('inv.firminv.of.d')
    expect(ofFirmKey('Étoile Patrimoine')).toBe('inv.firminv.of.d')
    expect(ofFirmKey('Odyssée Conseil')).toBe('inv.firminv.of.d')
    expect(ofFirmKey('1vest Yield Opportunities')).toBe('inv.firminv.of.de')
    expect(partnerKey('Cabinet Lormel Conseil')).toBe('inv.firminv.why.partner.le')
    expect(partnerKey('Hélianthe Patrimoine')).toBe('inv.firminv.why.partner')
    expect(paragraphs('Bonjour,\n\nJe vous invite.\n  \nBenoît')).toEqual([
      'Bonjour,',
      'Je vous invite.',
      'Benoît',
    ])
    expect(paragraphs(null)).toEqual([])
  })
})
