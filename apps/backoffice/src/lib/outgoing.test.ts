import { describe, expect, it } from 'vitest'
import { formatsOf, short } from './formats'
import { type Outgoing, objectOf, payeeOf, sentLine } from './outgoing'

// BO-80 « À envoyer » (D3 v145 `BO-80-a-envoyer`): how each line of the payments to send reads.
const fr = { ...formatsOf('fr'), me: null }

const distribution = (over: Partial<Outgoing> = {}): Outgoing => ({
  id: 'p-1',
  reference: 'DIST-1',
  object: 'distribution',
  status: 'expected',
  amount: 155_000,
  currency: 'EUR',
  dueDate: '2026-12-04',
  sentAt: null,
  sentBy: null,
  holder: { id: 'h-1', name: 'Camille Vasseur' },
  event: { id: 'e-1', kind: 'distribution', dueDate: '2026-12-04', example: true },
  fund: { id: 'f-1', name: 'Cap Innovation Patrimoine n°10', shortName: 'CIP 10' },
  shareClass: { id: 'c-1', code: 'A' },
  subscription: null,
  firm: null,
  statement: null,
  ...over,
})

const statement = (over: Partial<Outgoing> = {}): Outgoing => ({
  ...distribution(),
  id: 'p-2',
  object: 'retro_statement',
  amount: 748_800,
  dueDate: '2026-11-13',
  holder: null,
  event: null,
  fund: null,
  shareClass: null,
  firm: { id: 'o-1', name: 'Brevandel Patrimoine' },
  statement: {
    id: 's-1',
    number: 'BRV-2026-T3',
    periodStart: '2026-07-01',
    periodEnd: '2026-09-30',
    approvedOn: '2026-11-05',
  },
  ...over,
})

describe('BO-80 « À envoyer », one line', () => {
  it('a distribution: the holder, her file’s account, the date and fund, opening the event', () => {
    expect(payeeOf(distribution(), fr)).toEqual({
      name: 'Camille Vasseur',
      account: 'Compte de son dossier',
    })
    expect(objectOf(distribution(), fr)).toEqual({
      label: 'Distribution du 04/12/2026',
      sub: 'Cap Innovation Patrimoine n°10, part A',
      href: '/operations/echeances/e-1',
    })
    // An entitlement of no class: the fund alone.
    expect(objectOf(distribution({ shareClass: null }), fr).sub).toBe(
      'Cap Innovation Patrimoine n°10',
    )
  })
  it('a surplus refunded: to the account its transfer came from, opening its order', () => {
    const refund = distribution({
      object: 'refund',
      status: 'sent',
      event: null,
      fund: { id: 'f-3', name: '1vest Capital Europe 3', shortName: null },
      shareClass: { id: 'c-3', code: 'A' },
      subscription: { id: 's-9', reference: 'SOUS-2026-00042' },
    })
    expect(payeeOf(refund, fr)).toEqual({
      name: 'Camille Vasseur',
      account: fr.say('bo.out.account.payer'),
    })
    // D3 v153: « Souscription SOUS-2026-00042 » is the link, then the order's fund and class.
    expect(objectOf(refund, fr)).toEqual({
      label: fr.say('bo.out.object.refund'),
      sub: '',
      href: null,
      order: {
        label: fr.say('bo.out.object.refund.order', { reference: 'SOUS-2026-00042' }),
        href: '/souscriptions/s-9',
        rest: '1vest Capital Europe 3, part A',
      },
    })
  })

  it('a statement: the firm’s billing account, its quarter, approved while still to send', () => {
    expect(payeeOf(statement(), fr)).toEqual({
      name: 'Brevandel Patrimoine',
      account: 'Compte de facturation du cabinet',
    })
    expect(objectOf(statement(), fr)).toEqual({
      label: 'Relevé de rétrocession BRV-2026-T3',
      sub: '3e trimestre 2026, approuvé le 05/11/2026',
      href: '/partenaires/retrocessions/s-1',
    })
    expect(objectOf(statement({ status: 'sent' }), fr).sub).toBe('3e trimestre 2026')
  })

  it('« Le 10/11/2026, par Sarah B. » once sent', () => {
    const sent = statement({
      status: 'sent',
      sentAt: '2026-11-10T09:00:00.000Z',
      sentBy: { id: 'u-1', name: 'Sarah Bensaïd' },
    })
    expect(sentLine(sent, fr, short)).toBe('Le 10/11/2026, par Sarah B.')
    expect(sentLine({ ...sent, sentBy: null }, fr, short)).toBe('Le 10/11/2026')
    expect(sentLine(distribution(), fr, short)).toBe('')
  })
})
