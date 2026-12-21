// How a mandate was signed, on INV-57's card (D1 `ReglementMandatSigne`, v239 #455), and the
// account as the mandate's sheet masks it (`MReglementMandatFaceId`).
import { describe, expect, it } from 'vitest'
import { mandateSignedWith } from './biometric'
import type { Payment, Subscription } from './core'
import { shortIban } from './mask'
import { payCardOf } from './payment'
import { texts } from './text'

const REF = 'MANDAT-DEMO-2026-00041'
const line = (occurredAt: string, after: Record<string, unknown> | null) => ({
  action: 'subscription.mandate_signed',
  occurredAt,
  after: after && { mandate: REF, ...after },
})

describe('mandateSignedWith', () => {
  it('reads the latest mandate line: Face ID with its phone, or a code', () => {
    expect(
      mandateSignedWith(
        [
          line('2026-11-27T13:00:00Z', { method: 'face_id', platform: 'android' }),
          line('2026-11-27T13:32:00Z', { method: 'email_code' }),
        ],
        REF,
      ),
    ).toBe('code')
    expect(
      mandateSignedWith(
        [
          line('2026-11-27T13:32:00Z', { method: 'face_id', platform: 'ios' }),
          line('2026-11-27T13:00:00Z', { method: 'email_code' }),
        ],
        REF,
      ),
    ).toBe('faceid')
    expect(
      mandateSignedWith(
        [line('2026-11-27T13:32:00Z', { method: 'face_id', platform: 'android' })],
        REF,
      ),
    ).toBe('android')
  })

  it('says nothing without a mandate line, or one with no method', () => {
    expect(mandateSignedWith([], REF)).toBe(null)
    expect(mandateSignedWith([line('2026-11-27T13:32:00Z', null)], REF)).toBe(null)
    expect(
      mandateSignedWith(
        [
          {
            action: 'subscription.signed',
            occurredAt: '2026-11-27T13:32:00Z',
            after: { mandate: REF, method: 'face_id' },
          },
        ],
        REF,
      ),
    ).toBe(null)
  })

  it('reads only the lines about the mandate in force', () => {
    // A mandate signed with Face ID, replaced since (by paper, another action): nothing said.
    expect(
      mandateSignedWith(
        [line('2026-11-27T13:32:00Z', { mandate: 'MANDAT-DEMO-2026-00040', method: 'face_id' })],
        REF,
      ),
    ).toBe(null)
  })
})

describe('shortIban', () => {
  it('keeps the country, the check digits and the last three', () => {
    expect(shortIban('FR76 0000 DEMO 0000 0000 0000 017')).toBe('FR76 •••• 017')
    expect(shortIban('FR760000DEMO00000000000017')).toBe('FR76 •••• 017')
  })
})

describe('the mandate row of the payment card', () => {
  const sub = {
    currency: 'EUR',
    amount: 2_000_000,
    entryFeeBp: 200,
    dealing: null,
    funds: null,
    paymentMethod: {
      method: 'direct_debit',
      directDebitOffered: true,
      threshold: 10_000_000,
      mandate: {
        reference: 'MANDAT-DEMO-2026-00041',
        signedAt: '2026-11-27T13:32:00Z',
        creditorId: 'FR00ZZZDEMO00',
        accountHolder: 'Camille Vasseur',
        ibanLast4: '0017',
      },
      mandateToSign: false,
    },
  } as unknown as Subscription
  const debit = {
    id: 'p',
    status: 'expected',
    method: 'direct_debit',
    reference: 'SOUS-2026-00041',
    expectedAmount: 2_040_000,
    receivedAmount: null,
    currency: 'EUR',
    dedicatedIban: null,
    mandate: {
      reference: 'MANDAT-DEMO-2026-00041',
      signedAt: '2026-11-27T13:32:00Z',
      creditorId: 'x',
    },
    plannedOn: '2026-12-01',
    clearsOn: null,
    receivedAt: null,
    matchedAt: null,
  } as Payment
  const noteOf = (timeline: Parameters<typeof mandateSignedWith>[0]) =>
    payCardOf(sub, [debit], null, 'Camille Vasseur', texts('fr'), false, timeline)?.rows?.find(
      (r) => r.label === 'Mandat de prélèvement',
    )?.note

  it('says it was signed with Face ID, or with a code', () => {
    expect(noteOf([line('2026-11-27T13:32:00Z', { method: 'face_id', platform: 'ios' })])).toBe(
      'Signé par vous le 27/11/2026 à 14:32, avec Face ID',
    )
    expect(noteOf([line('2026-11-27T13:32:00Z', { method: 'email_code' })])).toBe(
      'Signé par vous le 27/11/2026 à 14:32, avec un code reçu par e-mail',
    )
  })

  it('says nothing of it when no line says how', () => {
    expect(noteOf([])).toBe(undefined)
  })
})
