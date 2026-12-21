import { describe, expect, it } from 'vitest'
import type { TimelineLine } from './core'
import { formatsOf } from './formats'
import {
  conformCount,
  feesWords,
  PAPER_FILED,
  PAPER_HELD,
  PAPER_VOIDED,
  type PaperReading,
  paperBody,
  paperRefusal,
  paperStory,
  parisDay,
  payWords,
  SIGNATURE_CLOSED,
  totalOf,
  turnOf,
  typedDay,
  voidedSaid,
} from './paper'

const line = (over: Partial<TimelineLine> & Pick<TimelineLine, 'action' | 'occurredAt'>) =>
  ({
    id: `${over.action}-${over.occurredAt}`,
    actorUserId: 'u-julien',
    actorName: 'Julien Abadie',
    actorSide: 'partner',
    onBehalfOfHolderId: null,
    source: 'in_app',
    before: null,
    after: null,
    reason: null,
    ...over,
  }) as TimelineLine

// Thibault Lescure's order, D3 v107: attested on 28/11, filed on 30/11 at 11:20.
const attest = line({ action: 'subscription.attest', occurredAt: '2026-11-28T09:20:00.000Z' })
const filed = line({
  action: PAPER_FILED,
  occurredAt: '2026-11-30T10:20:00.000Z',
  source: 'ai_proposal_accepted',
  after: { formDocumentId: 'd-form', mandateDocumentId: 'd-mandate', receivedAt: '2026-11-30' },
})
const order = { status: 'awaiting_signature', statusChangedAt: '2026-11-28T09:20:00.000Z' }
const waitingRead = {
  formDocumentId: 'd-form',
  mandateDocumentId: 'd-mandate',
  receivedAt: '2026-11-30',
  filedAt: '2026-11-30T10:20:00.000Z',
}

describe('the paper form on BO-21 (#243, D3 v107)', () => {
  it('waits while core serves paperSignature, with who filed it and whether the day was read', () => {
    const story = paperStory({ ...order, paperSignature: waitingRead }, [attest, filed])
    expect(story.waiting?.by.name).toBe('Julien Abadie')
    expect(story.waiting?.dayRead).toBe(true)
    expect(story.waiting?.mandateDocumentId).toBe('d-mandate')
    // The reading `core` serves with the filing wins over the line's.
    const reading = { formPageCount: 4 } as PaperReading
    expect(
      paperStory({ ...order, paperSignature: { ...waitingRead, reading } }, [attest, filed]).waiting
        ?.reading,
    ).toBe(reading)
    expect(story.attested?.at).toBe('2026-11-28T09:20:00.000Z')
    expect(story.voided).toBe(null)
  })

  it('does not wait on a filing line alone: core decides (the order changed, a scan deleted)', () => {
    const story = paperStory({ ...order, paperSignature: null }, [attest, filed])
    expect(story.waiting).toBe(null)
    expect(story.voided).toBe(null)
  })

  it('says what voided it: the correction written with the voiding, and its reason', () => {
    const fill = line({
      action: 'subscription.filled',
      occurredAt: '2026-11-30T13:05:00.000Z',
      actorUserId: 'u-sarah',
      actorName: 'Sarah Benali',
      actorSide: 'staff',
      // The order's own reading changes with it: not a correction the middle office made.
      before: { entryFeeBp: 300, amount: 3_500_000, reading: { form: 1 } },
      after: { entryFeeBp: 250, amount: 3_500_000, reading: { form: 2 } },
      reason: 'E-mail de Julien Abadie du 30/11/2026',
    })
    const voided = line({
      action: PAPER_VOIDED,
      occurredAt: '2026-11-30T13:05:00.000Z',
      actorUserId: 'u-sarah',
      actorName: 'Sarah Benali',
      after: { formDocumentId: 'd-form', cause: 'order_changed' },
    })
    const story = paperStory({ ...order, paperSignature: null }, [attest, filed, fill, voided])
    expect(story.voided?.by.name).toBe('Sarah Benali')
    expect(story.voided?.filing?.by.name).toBe('Julien Abadie')
    expect(story.voided?.changes).toEqual([{ field: 'entryFeeBp', before: 300, after: 250 }])
    expect(story.voided?.reason).toBe('E-mail de Julien Abadie du 30/11/2026')
  })

  it('forgets a voided filing of an earlier round, and one the adviser filed again', () => {
    const voided = line({ action: PAPER_VOIDED, occurredAt: '2026-11-30T13:05:00.000Z' })
    const later = { status: 'awaiting_signature', statusChangedAt: '2026-11-30T14:00:00.000Z' }
    expect(paperStory({ ...later, paperSignature: null }, [filed, voided]).voided).toBe(null)
    const again = line({ ...filed, occurredAt: '2026-11-30T15:00:00.000Z' })
    const story = paperStory({ ...order, paperSignature: { ...waitingRead } }, [
      filed,
      voided,
      again,
    ])
    expect(story.voided).toBe(null)
    expect(story.waiting?.at).toBe('2026-11-30T15:00:00.000Z')
  })

  it('counts the conform points of a reading', () => {
    expect(
      conformCount({
        subscriber: 'conform',
        fundAndClass: 'conform',
        amountAndFees: 'conform',
        signature: 'conform',
      }),
    ).toBe(4)
    expect(conformCount({ holder: 'conform', account: 'differs', signature: 'conform' })).toBe(2)
    expect(conformCount(null)).toBe(0)
  })
})

describe('the voided banner and the day of signature (BO-21-papier-annule, -enregistrer)', () => {
  const v = (
    changes: { field: string; before: unknown; after: unknown }[],
    reason: string | null = 'E-mail de Julien Abadie',
  ) => ({
    by: { id: 'u-sarah', name: 'Sarah Benali' },
    at: '2026-11-30T13:05:00.000Z',
    filing: null,
    changes,
    reason,
  })
  it('says the entry fee lowered, to the person who corrected it', () => {
    const said = voidedSaid(v([{ field: 'entryFeeBp', before: 300, after: 250 }]), 'u-sarah')
    expect(said.key).toBe('bo.paper.voided.text.fee.down.me')
    expect(said.fee).toEqual({ before: 300, after: 250 })
  })
  it('says a fee raised by a colleague, and any other correction as such', () => {
    expect(voidedSaid(v([{ field: 'entryFeeBp', before: 200, after: 300 }]), 'u-me').key).toBe(
      'bo.paper.voided.text.fee.up',
    )
    const two = [
      { field: 'entryFeeBp', before: 300, after: 250 },
      { field: 'amount', before: 1, after: 2 },
    ]
    expect(voidedSaid(v(two), 'u-sarah').key).toBe('bo.paper.voided.text.me')
    expect(voidedSaid(v([]), null).key).toBe('bo.paper.voided.text')
  })
  it('says the amount brought down by a colleague, and a correction without a reason (v109)', () => {
    const amount = voidedSaid(
      v([{ field: 'amount', before: 3_500_000, after: 3_000_000 }], 'Appel'),
      'u-me',
    )
    expect(amount.key).toBe('bo.paper.voided.text.amount.down')
    expect(amount.amount).toEqual({ before: 3_500_000, after: 3_000_000 })
    expect(amount.fee).toBe(null)
    expect(voidedSaid(v([{ field: 'amount', before: 1, after: 2 }]), 'u-me').key).toBe(
      'bo.paper.voided.text.amount.up',
    )
    expect(voidedSaid(v([{ field: 'holderId', before: 'a', after: 'b' }], null), 'u-me').key).toBe(
      'bo.paper.voided.text.noreason',
    )
    expect(voidedSaid(v([], null), 'u-sarah').key).toBe('bo.paper.voided.text.noreason.me')
  })
  it('reads a typed day as a Paris day, and refuses what is not one', () => {
    expect(parisDay('30/11/2026')).toBe('2026-11-30')
    expect(parisDay(' 1/2/2026 ')).toBe('2026-02-01')
    expect(parisDay('31/11/2026')).toBe(null)
    expect(parisDay('2026-11-30')).toBe(null)
    expect(typedDay('2026-11-30')).toBe('30/11/2026')
    expect(typedDay(null)).toBe('')
  })
})

describe('what « Enregistrer la signature » posts (BO-21-papier-enregistrer)', () => {
  const posted = { form: 'd-form', signedOn: '', reason: 'Bulletin vérifié.' }
  it('takes the scans and the day from the filing core serves, never from the form', () => {
    expect(paperBody(waitingRead, { ...posted, signedOn: '30/11/2026' })).toEqual({
      body: {
        documentId: 'd-form',
        mandateDocumentId: 'd-mandate',
        receivedAt: '2026-11-30',
        signedOn: '2026-11-30',
        reason: 'Bulletin vérifié.',
      },
    })
    const alone = paperBody({ ...waitingRead, mandateDocumentId: null }, posted)
    expect(
      'body' in alone && !('mandateDocumentId' in alone.body) && !('signedOn' in alone.body),
    ).toBe(true)
  })
  it('records nothing for a filing gone, another filing, or a day that is not one', () => {
    expect(paperBody(null, posted)).toEqual({ error: 'paper.gone' })
    expect(paperBody(waitingRead, { ...posted, form: 'd-other' })).toEqual({ error: 'paper.gone' })
    expect(paperBody(waitingRead, { ...posted, signedOn: '31/11/2026' })).toEqual({
      error: 'invalid.signedOn.invalid',
    })
  })
})

describe('the correction that voided the filing', () => {
  it('is the one written with the voiding, not a later one', () => {
    const fee = line({
      action: 'subscription.filled',
      occurredAt: '2026-11-30T13:05:00.000Z',
      before: { entryFeeBp: 300 },
      after: { entryFeeBp: 250 },
      reason: 'Frais',
    })
    const voided = line({ action: PAPER_VOIDED, occurredAt: '2026-11-30T13:05:00.000Z' })
    const later = line({
      action: 'subscription.filled',
      occurredAt: '2026-11-30T15:00:00.000Z',
      before: { amount: 3_500_000 },
      after: { amount: 4_000_000 },
      reason: 'Montant',
    })
    const story = paperStory({ ...order, paperSignature: null }, [
      attest,
      filed,
      fee,
      voided,
      later,
    ])
    expect(story.voided?.changes).toEqual([{ field: 'entryFeeBp', before: 300, after: 250 }])
    expect(story.voided?.reason).toBe('Frais')
  })
})

describe('a form filed without a mandate (D3 v109 BO-21-papier-sans-mandat)', () => {
  const noMandate = line({
    action: PAPER_FILED,
    occurredAt: '2026-11-30T10:20:00.000Z',
    after: { formDocumentId: 'd-form', receivedAt: '2026-11-30', paymentMethod: 'transfer' },
  })
  const alone = { ...waitingRead, mandateDocumentId: null }
  it('turns a direct debit to a transfer when recorded: the order still pays by debit', () => {
    const story = paperStory(
      { ...order, paperSignature: alone, answers: { paymentMethod: 'direct_debit' } },
      [attest, noMandate],
    )
    expect(story.waiting?.toTransfer).toBe(true)
  })
  it('or as core turned it at the filing, with its own line (#280)', () => {
    const turned = line({
      action: 'subscription.payment_method_changed',
      occurredAt: '2026-11-30T10:20:00.000Z',
      after: { paymentMethod: 'transfer', cause: 'paper_without_mandate' },
    })
    const story = paperStory(
      { ...order, paperSignature: alone, answers: { paymentMethod: 'transfer' } },
      [attest, turned, noMandate],
    )
    expect(story.waiting?.toTransfer).toBe(true)
    // Done at the filing: the screen says it in the past, recording changes nothing of it.
    expect(story.waiting?.turnedAt).toBe('2026-11-30T10:20:00.000Z')
  })
  it('due at recording has no turn line yet', () => {
    const story = paperStory(
      { ...order, paperSignature: alone, answers: { paymentMethod: 'direct_debit' } },
      [attest, noMandate],
    )
    expect(story.waiting?.turnedAt).toBe(null)
  })
  it('is no turn for a debit on a mandate already in force: the filing says direct debit', () => {
    const inForce = { ...noMandate, after: { ...noMandate.after, paymentMethod: 'direct_debit' } }
    const story = paperStory(
      { ...order, paperSignature: alone, answers: { paymentMethod: 'direct_debit' } },
      [attest, inForce],
    )
    expect(story.waiting?.toTransfer).toBe(false)
  })
  it('takes only its own turn: not another cause, not the turn of a filing voided before', () => {
    const threshold = line({
      action: 'subscription.payment_method_changed',
      occurredAt: '2026-11-30T10:20:00.000Z',
      after: { paymentMethod: 'transfer', cause: 'threshold' },
    })
    const byThreshold = paperStory(
      { ...order, paperSignature: alone, answers: { paymentMethod: 'transfer' } },
      [attest, threshold, noMandate],
    )
    expect(byThreshold.waiting?.toTransfer).toBe(false)
    // Round 1 turned at its filing, then voided; round 2 files again on an order already by transfer.
    const firstTurn = line({
      action: 'subscription.payment_method_changed',
      occurredAt: '2026-11-29T10:00:00.000Z',
      after: { paymentMethod: 'transfer', cause: 'paper_without_mandate' },
    })
    const firstFiling = { ...noMandate, id: 'first', occurredAt: '2026-11-29T10:00:00.000Z' }
    const again = paperStory(
      { ...order, paperSignature: alone, answers: { paymentMethod: 'transfer' } },
      [attest, firstTurn, firstFiling, noMandate],
    )
    expect(again.waiting?.toTransfer).toBe(false)
  })
  it('is no turn for an order paid by transfer from the start, nor with a mandate', () => {
    const story = paperStory(
      { ...order, paperSignature: alone, answers: { paymentMethod: 'transfer' } },
      [attest, noMandate],
    )
    expect(story.waiting?.toTransfer).toBe(false)
    const withMandate = paperStory(
      { ...order, paperSignature: waitingRead, answers: { paymentMethod: 'direct_debit' } },
      [attest, filed],
    )
    expect(withMandate.waiting?.toTransfer).toBe(false)
  })
})

describe('the signature recorded from the filing (D3 v109 BO-21-papier-enregistree)', () => {
  const signed = line({
    action: 'subscription.signed_offline',
    occurredAt: '2026-11-30T14:12:00.000Z',
    actorUserId: 'u-sarah',
    actorName: 'Sarah Benali',
    after: { status: 'under_review', signedOn: { day: '2026-11-30', as: 'read' } },
    reason: 'Bulletin et mandat vérifiés.',
  })
  const recorded = { status: 'under_review', statusChangedAt: '2026-11-30T14:12:00.000Z' }
  it('names who recorded it, the day and how it was given, the reason and the filing before it', () => {
    const story = paperStory(recorded, [attest, filed, signed])
    expect(story.recorded?.by.name).toBe('Sarah Benali')
    expect(story.recorded?.signedOn).toEqual({ day: '2026-11-30', as: 'read' })
    expect(story.recorded?.reason).toBe('Bulletin et mandat vérifiés.')
    expect(story.recorded?.filing?.mandateDocumentId).toBe('d-mandate')
    expect(story.waiting).toBe(null)
  })
  it('is not the latest signature once the holder signed online again, or back to « À signer »', () => {
    const online = line({ action: 'subscription.signed', occurredAt: '2026-12-01T09:00:00.000Z' })
    expect(paperStory(recorded, [attest, filed, signed, online]).recorded).toBe(null)
    expect(
      paperStory({ ...order, statusChangedAt: '2026-12-01T09:00:00.000Z' }, [attest, filed, signed])
        .recorded,
    ).toBe(null)
  })
  it('names no filing a correction voided before it, nor one filed after it', () => {
    const voidedAfter = line({ action: PAPER_VOIDED, occurredAt: '2026-11-30T12:00:00.000Z' })
    expect(paperStory(recorded, [attest, filed, voidedAfter, signed]).recorded?.filing).toBe(null)
    const later = { ...filed, id: 'later', occurredAt: '2026-12-02T10:00:00.000Z' }
    expect(paperStory(recorded, [attest, signed, later]).recorded?.filing).toBe(null)
  })
  it('says no day core does not name', () => {
    const odd = { ...signed, after: { signedOn: { day: '2026-11-30', as: 'guessed' } } }
    expect(paperStory(recorded, [attest, filed, odd]).recorded?.signedOn).toBe(null)
  })
})

describe('the head of BO-21 on paper (D3 v107, v109)', () => {
  const w = formatsOf('fr')
  const s = {
    amount: 3_500_000,
    currency: 'EUR',
    entryFeeBp: 300,
    answers: { paymentMethod: 'direct_debit' },
  }
  it('says the fee and the total, as core asks it, rounded to the cent', () => {
    expect(totalOf(s, w)).toBe(w.money(3_605_000, 'EUR'))
    expect(totalOf({ ...s, amount: 333 }, w)).toBe(w.money(343, 'EUR'))
    expect(feesWords(s, w)).toBe(
      w.say('bo.sub.amount.fees', {
        fee: '3\u00a0%',
        amount: w.money(105_000, 'EUR'),
        total: w.money(3_605_000, 'EUR'),
      }),
    )
    expect(feesWords({ ...s, entryFeeBp: 0 }, w)).toBe(null)
  })
  const filing = {
    by: { id: null, name: null },
    at: '2026-11-30T10:20:00.000Z',
    receivedAt: '2026-11-30',
    dayRead: true,
    formDocumentId: 'd-form',
    mandateDocumentId: null,
    reading: null,
    toTransfer: true,
    turnedAt: null,
  }
  const story = { attested: null, waiting: filing, voided: null, recorded: null }
  it('says how the order pays on paper only, and the turn to a transfer due or done', () => {
    expect(payWords(s, undefined, w)).toBe(null)
    expect(payWords(s, { ...story, waiting: null }, w)).toBe(null)
    expect(payWords(s, story, w)?.text).toBe(w.say('bo.sub.pay.nomandate'))
    const done = { ...story, waiting: { ...filing, turnedAt: '2026-11-30T10:20:00.000Z' } }
    expect(payWords({ ...s, answers: { paymentMethod: 'transfer' } }, done, w)?.sub).toBe(
      w.say('bo.sub.pay.turned.sub'),
    )
    const mandate = {
      ...story,
      waiting: { ...filing, mandateDocumentId: 'd-m', toTransfer: false },
    }
    expect(payWords(s, mandate, w)?.text).toBe(w.say('bo.sub.pay.paper'))
  })
  it("tells a turn at the filing from a turn at the recording (D3 v110), by core's own line", () => {
    expect(turnOf(null)).toBe(null)
    expect(turnOf({ ...filing, toTransfer: false })).toBe(null)
    expect(turnOf(filing)).toBe('due')
    expect(turnOf({ ...filing, turnedAt: filing.at })).toBe('filing')
    const later = { ...filing, turnedAt: '2026-11-30T14:05:00.000Z' }
    expect(turnOf(later)).toBe('recording')
    const recorded = {
      ...story,
      waiting: null,
      recorded: {
        by: { id: 'u', name: 'Inès' },
        at: later.turnedAt,
        reason: null,
        signedOn: null,
        filing: later,
      },
    }
    const said = payWords({ ...s, answers: { paymentMethod: 'transfer' } }, recorded, w)
    expect(said?.text).toBe('Virement, sans mandat signé')
    expect(said?.sub).toBe(
      w.say('bo.sub.pay.recorded.sub', {
        date: w.date(later.turnedAt),
        time: w.time(later.turnedAt),
      }),
    )
  })
})

describe('the paper form held by the file refused (D3 v211, #1009)', () => {
  const held = line({
    action: PAPER_HELD,
    occurredAt: '2026-12-17T10:00:00.000Z',
    actorName: 'Inès Garnier',
    actorSide: 'staff',
    after: { formDocumentId: 'd-form', mandateDocumentId: 'd-mandate', cause: 'file_rejected' },
  })
  it('is held once core stops serving the filing and the last paper line is the holding', () => {
    const story = paperStory({ ...order, paperSignature: null }, [attest, filed, held])
    expect(story.held?.by.name).toBe('Inès Garnier')
    expect(story.held?.at).toBe('2026-12-17T10:00:00.000Z')
    expect(story.held?.filing?.formDocumentId).toBe('d-form')
    expect(story.waiting).toBe(null)
    expect(story.voided).toBe(null)
  })
  it('is not held once the order left « À signer », nor while core still serves a filing', () => {
    expect(
      paperStory({ ...order, status: 'rejected', paperSignature: null }, [attest, filed, held])
        .held,
    ).toBe(null)
    expect(paperStory({ ...order, paperSignature: waitingRead }, [attest, filed, held]).held).toBe(
      null,
    )
  })
  it('is not held by a holding the adviser filed over again', () => {
    const again = line({
      action: PAPER_FILED,
      occurredAt: '2026-12-18T09:00:00.000Z',
      after: { formDocumentId: 'd-form2', mandateDocumentId: null, receivedAt: '2026-12-18' },
    })
    expect(paperStory({ ...order, paperSignature: null }, [attest, filed, held, again]).held).toBe(
      null,
    )
  })
})

describe('a recording refused once the file is refused (D3 v211, #1009)', () => {
  it('says the file refused for a filing gone, and nothing else', () => {
    expect(paperRefusal('paper.gone', 'refused')).toBe('conflict.wrong_status.file_rejected')
    expect(paperRefusal('paper.gone', 'approved')).toBe('paper.gone')
    expect(paperRefusal('paper.day', 'refused')).toBe('paper.day')
  })
})

describe('the online signature closed by the file refused (D3 v217, #1061)', () => {
  const closed = line({
    action: SIGNATURE_CLOSED,
    occurredAt: '2026-12-01T10:00:00.000Z',
    actorName: 'Isabelle Kervran',
    actorSide: 'staff',
    after: { cause: 'file_rejected' },
  })
  it('is closed while the order waits, no form filed, the closing line last', () => {
    const story = paperStory({ ...order, paperSignature: null }, [closed])
    expect(story.closed).toEqual({
      by: { id: 'u-julien', name: 'Isabelle Kervran' },
      at: '2026-12-01T10:00:00.000Z',
    })
    expect(story.held).toBe(null)
  })
  it('is not closed once the order left « À signer », nor after a form filed since', () => {
    expect(
      paperStory({ ...order, status: 'rejected', paperSignature: null }, [closed]).closed,
    ).toBe(null)
    const later = line({ ...filed, occurredAt: '2026-12-02T10:00:00.000Z' })
    expect(paperStory({ ...order, paperSignature: null }, [closed, later]).closed).toBe(null)
  })
})
