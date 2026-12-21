import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { outcome } from './answers'
import { formatsOf } from './formats'
import {
  advisersLine,
  aroundLink,
  canPropose,
  closeReasonLabel,
  declinedFirm,
  emailedAt,
  followUp,
  fromKeys,
  maskedAddress,
  ofName,
  proposalMessage,
} from './relations'

const fr = formatsOf('fr').say
const en = formatsOf('en').say

const ines = {
  holder: {
    id: 'h-1',
    name: 'Inès Kervella',
    firstName: 'Inès',
    email: null,
    gender: 'female' as const,
  },
}
const lormel = { name: 'Cabinet Lormel Conseil', city: 'Lyon' }
const benoit = { name: 'Benoît Lormel' }

describe('« Être mis en relation » in the back office (D3 v98, BO-25-relation)', () => {
  it('proposes an adviser on a new request, and again once the client declined', () => {
    expect(canPropose('requested')).toBe(true)
    expect(canPropose('declined')).toBe(true)
    for (const status of ['proposed', 'invited', 'accepted', 'closed'] as const)
      expect(canPropose(status)).toBe(false)
  })

  it('writes the template with her first name, the adviser, the firm and its town', () => {
    const text = proposalMessage(ines, lormel, benoit, fr)
    expect(text.startsWith('Bonjour Inès,\n\n')).toBe(true)
    expect(text.includes('être mise en relation')).toBe(true)
    expect(
      text.includes('Nous vous proposons Benoît Lormel, du Cabinet Lormel Conseil, à Lyon.'),
    ).toBe(true)
  })

  it('speaks of a man when core says so', () => {
    const text = proposalMessage({ holder: { ...ines.holder, gender: 'male' } }, lormel, benoit, fr)
    expect(text.includes('être mis en relation')).toBe(true)
  })

  it('says who will write: the adviser by gender, else the firm', () => {
    const he = proposalMessage(ines, lormel, { ...benoit, gender: 'male' }, fr)
    expect(he.includes('Il vous écrira dans les prochains jours.')).toBe(true)
    const she = proposalMessage(ines, lormel, { name: 'Solène Castaing', gender: 'female' }, fr)
    expect(she.includes('Elle vous écrira dans les prochains jours.')).toBe(true)
    expect(
      proposalMessage(ines, lormel, benoit, fr).includes('Le cabinet vous écrira dans les'),
    ).toBe(true)
  })

  it('knows an address core masked', () => {
    expect(maskedAddress('•••@gmail.com')).toBe(true)
    expect(maskedAddress('•••')).toBe(true)
    expect(maskedAddress('ines.kervella@exemple.fr')).toBe(false)
  })

  it('names no amount and no fund in the message (rule 9)', () => {
    const text = proposalMessage(ines, lormel, benoit, fr)
    expect(/\d/.test(text)).toBe(false)
    expect(/VYO|1vest/.test(text)).toBe(false)
  })

  it('writes nothing until a firm and an adviser are chosen', () => {
    expect(proposalMessage(ines, undefined, benoit, fr)).toBe('')
    expect(proposalMessage(ines, lormel, undefined, fr)).toBe('')
  })

  it('elides and contracts before a name in French, and says it alone in English', () => {
    expect(ofName('Cabinet Lormel Conseil', fr)).toBe('du Cabinet Lormel Conseil')
    expect(ofName('Avenir Europe', fr)).toBe('d’Avenir Europe')
    expect(ofName('Inès Kervella', fr)).toBe('d’Inès Kervella')
    expect(ofName('Garonne Patrimoine Conseil', fr)).toBe('de Garonne Patrimoine Conseil')
    expect(ofName('Cabinet Lormel Conseil', en)).toBe('Cabinet Lormel Conseil')
  })

  it('follows the request oldest first, then the step awaited', () => {
    const timeline = [
      { kind: 'proposed' as const, at: '2026-11-12T08:46:00Z', by: null },
      { kind: 'requested' as const, at: '2026-11-12T07:52:00Z', by: null },
      { kind: 'taken' as const, at: '2026-11-12T08:40:00Z', by: { id: 'u', name: 'Grégoire A' } },
    ]
    const proposed = followUp({ status: 'proposed', timeline })
    expect(proposed.done.map((l) => l.kind)).toEqual(['requested', 'taken', 'proposed'])
    expect(proposed.next).toBe('invited')
    expect(followUp({ status: 'invited', timeline }).next).toBe('accepted')
    expect(followUp({ status: 'closed', timeline }).next).toBe(null)
  })

  it('keeps the firm she declined, with when it was proposed and when she declined', () => {
    const proposal = {
      firmId: 'f-1',
      firmName: 'Cabinet Lormel Conseil',
      firmCity: 'Lyon',
      adviserId: 'a-1',
      adviserName: 'Benoît Lormel',
      by: null,
      at: '2026-11-12T08:46:00Z',
      email: null,
    }
    const timeline = [
      { kind: 'proposed' as const, at: '2026-11-12T08:46:00Z', by: null },
      { kind: 'declined' as const, at: '2026-11-18T10:00:00Z', by: null },
    ]
    expect(declinedFirm({ status: 'declined', proposal, timeline })).toMatchObject({
      firmId: 'f-1',
      proposedAt: '2026-11-12T08:46:00Z',
      declinedAt: '2026-11-18T10:00:00Z',
    })
    expect(declinedFirm({ status: 'proposed', proposal, timeline })).toBe(null)
  })

  it('names the firm’s adviser on its card, a woman as « Conseillère » (D3 v100)', () => {
    expect(advisersLine([{ id: 'a', name: 'Benoît Lormel', gender: 'male' }], fr)).toBe(
      'Conseiller\u00a0: Benoît Lormel',
    )
    expect(advisersLine([{ id: 'b', name: 'Solène Castaing', gender: 'female' }], fr)).toBe(
      'Conseillère\u00a0: Solène Castaing',
    )
    expect(advisersLine([{ id: 'c', name: 'Paul Verdier', gender: null }], fr)).toBe(
      'Conseiller\u00a0: Paul Verdier',
    )
    expect(
      advisersLine(
        [
          { id: 'a', name: 'Benoît Lormel' },
          { id: 'c', name: 'Paul Verdier' },
        ],
        fr,
      ),
    ).toBe('Conseillers\u00a0: Benoît Lormel, Paul Verdier')
    expect(advisersLine([], fr)).toBe('')
  })
})

describe('what core answers a proposal (#253, its agreed shapes)', () => {
  // Each refusal core names for `propose` has its own text, in both languages: the page would
  // otherwise show the generic one, or nothing under the message.
  type Answer = Parameters<typeof outcome>[1]
  const refusals: { status: number; body: Answer }[] = [
    { status: 400, body: { error: 'invalid', fields: { message: 'holds_an_amount' } } },
    { status: 400, body: { error: 'invalid', fields: { message: 'holds_a_holding' } } },
    { status: 400, body: { error: 'invalid', fields: { message: 'names_a_fund' } } },
    { status: 400, body: { error: 'invalid', fields: { adviserFirmId: 'declined' } } },
    { status: 409, body: { error: 'gate', gate: 'has_adviser' } },
  ]
  it.each(refusals)('$body has a text', ({ status, body }) => {
    const code = outcome(status, body)
    expect(code === null).toBe(false)
    expect(fr(`bo.error.${code}`).length > 0).toBe(true)
    expect(en(`bo.error.${code}`).length > 0).toBe(true)
  })
})

describe('the closure e-mail, before the outbox delivers it (#253)', () => {
  const closure = {
    reason: 'unreachable' as const,
    note: null,
    by: null,
    at: '2026-11-30T09:00:00.000Z',
    toldClient: true,
    email: { subject: 's', message: 'm', sentAt: null },
  }
  it('says the closure time while sentAt is null, then the sending time', () => {
    expect(emailedAt(closure)).toBe('2026-11-30T09:00:00.000Z')
    const sent = { ...closure, email: { ...closure.email, sentAt: '2026-11-30T09:01:00.000Z' } }
    expect(emailedAt(sent)).toBe('2026-11-30T09:01:00.000Z')
  })
})

describe('« Clore sans suite » on a request with no fund (D3 v129)', () => {
  const fund = { id: 'f-1', name: 'VYO', shortName: 'VYO' }
  it('says « Aucun cabinet partenaire disponible » when the request names no fund', () => {
    expect(closeReasonLabel('no_partner_offers_fund', { ...ines, fund: null }, fr)).toBe(
      'Aucun cabinet partenaire disponible',
    )
    expect(closeReasonLabel('no_partner_offers_fund', { ...ines, fund: null }, en)).toBe(
      'No partner firm available',
    )
    expect(closeReasonLabel('no_partner_offers_fund', { ...ines, fund }, fr)).toBe(
      'Aucun cabinet partenaire ne propose ce fonds',
    )
  })
  it('keeps the other reasons, gendered by the client', () => {
    expect(closeReasonLabel('unreachable', { ...ines, fund: null }, fr)).toBe('Cliente injoignable')
    expect(
      closeReasonLabel('unreachable', { holder: { ...ines.holder, gender: 'male' }, fund }, fr),
    ).toBe('Client injoignable')
    expect(closeReasonLabel('duplicate', { ...ines, fund: null }, fr)).toBe('Demande en double')
  })
})

describe('where she asked from (D3 v129)', () => {
  const fund = { id: 'f-1', name: 'VYO', shortName: 'VYO' }
  it('says her space, with no fund, and the fund’s page otherwise, in both languages', () => {
    const any = fromKeys({ ...ines, fund: null })
    expect(any.everyFirm).toBe(true)
    expect(fr(any.requested, { time: '08:52' })).toBe('À 08:52')
    expect(fr(any.tellHelp)).toBe(
      'Un e-mail sans motif ni nom de fonds. Elle peut refaire une demande depuis son espace.',
    )
    expect(en(any.tellHelp)).toBe(
      'An e-mail with no reason and no fund name. She may ask again from her space.',
    )
    expect(fr(any.noFirmNote).includes('«\u00a0Aucun cabinet partenaire disponible\u00a0»')).toBe(
      true,
    )
    const his = fromKeys({ holder: { ...ines.holder, gender: 'male' }, fund: null })
    expect(fr(his.tellHelp).includes('Il peut refaire une demande depuis son espace')).toBe(true)
    expect(fr(his.noFirmNote).endsWith('Le client peut être prévenu.')).toBe(true)
    expect(en(his.tellHelp)).toBe(
      'An e-mail with no reason and no fund name. He may ask again from his space.',
    )
    expect(en(any.noFirmNote).includes('“No partner firm available”')).toBe(true)
    expect(en(his.noFirmNote).includes('“No partner firm available”')).toBe(true)
    // The facts and « La demande »: her space and her record with no fund only (D3 v129).
    expect(any.fromAdviser).toBe(true)
    expect(any.historyRow).toBe(true)
    const page = fromKeys({ ...ines, fund })
    expect(page.fromAdviser).toBe(false)
    expect(page.historyRow).toBe(false)
    expect(page.everyFirm).toBe(false)
    expect(fr(page.requested, { time: '08:52' })).toBe('À 08:52, depuis la page du fonds')
    expect(fr(page.tellHelp).endsWith('depuis la page du fonds.')).toBe(true)
    expect(fr(page.noFirmNote).includes('ne propose ce fonds')).toBe(true)
  })
})

describe('a sentence with a link inside', () => {
  it('splits around the link, in both languages', () => {
    const [before, after] = aroundLink(fr('bo.rel.firm.any.note'))
    expect(before.length > 0).toBe(true)
    expect(`${before}${fr('bo.rel.firm.any.link')}${after}`.includes('{{')).toBe(false)
    expect(after.startsWith('.') || after.startsWith(' ')).toBe(true)
    const [enBefore, enAfter] = aroundLink(en('bo.rel.firm.any.note'))
    expect(`${enBefore}${en('bo.rel.firm.any.link')}${enAfter}`.includes('Partners')).toBe(true)
    expect(aroundLink('a {{link}} b')).toEqual(['a ', ' b'])
    expect(aroundLink('no link')).toEqual(['no link', ''])
  })
})

describe('every firm in force in two columns (D3 v129 `BO-25-relation-sans-fonds`)', () => {
  // The rule as the stylesheet holds it: two columns, one under 600 px (the 390 capture).
  const css = readFileSync(join(__dirname, '../app/bo.css'), 'utf8').replace(/\s+/g, ' ')
  it('lays the cards in two columns, one on a phone', () => {
    expect(css.includes('.bo-cards2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }')).toBe(
      true,
    )
    expect(
      css.includes(
        '@media (max-width: 599.98px) { .bo-cards2 { grid-template-columns: minmax(0, 1fr); } }',
      ),
    ).toBe(true)
  })
})
