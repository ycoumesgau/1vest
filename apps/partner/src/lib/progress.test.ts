// D2 PAR-33 state 10: once the origin of the funds was filled for the client and sent, the order's
// « Avancement » says so, then the client's journey as the step under way.
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { TimelineLine } from './core'
import { isCompany } from './format'
import { progress } from './progress'

const base = {
  actorUserId: 'u1',
  actorName: 'Julien Abadie',
  onBehalfOfHolderId: null,
  source: 'in_app',
  before: null,
  after: null,
  reason: null,
}
const created: TimelineLine = {
  ...base,
  id: 'c',
  action: 'subscription.created',
  occurredAt: '2026-11-20T13:10:00.000Z',
}
const filled: TimelineLine = {
  ...base,
  id: 'f',
  action: 'subscription.filled',
  onBehalfOfHolderId: 'h1',
  before: { answers: {} },
  after: { answers: { sourceOfFunds: ['property_sale'] } },
  occurredAt: '2026-11-26T10:26:00.000Z',
}

const sent: TimelineLine = {
  ...filled,
  id: 's',
  action: 'subscription.sent_for_confirmation',
  // The send's own attribution is not relied on: who filled comes from the filling.
  actorName: null,
  onBehalfOfHolderId: null,
  before: null,
  after: null,
  occurredAt: '2026-11-26T10:28:00.000Z',
}

describe('progress after « Remplir pour le client »', () => {
  it('shows the filling done once sent, then the client’s journey under way', () => {
    const steps = progress('awaiting_investor', [created, filled, sent], undefined, false, 'fr')
    expect(steps.slice(0, 3).map((s) => [s.label, s.state])).toEqual([
      ['Souscription préparée et envoyée', 'done'],
      ['Origine des fonds remplie pour le client', 'done'],
      ['Parcours du client à finir', 'current'],
    ])
  })

  it('adds nothing while the filling is saved but not sent (state 9)', () => {
    const steps = progress('awaiting_investor', [created, filled], undefined, false, 'fr')
    expect(steps.map((s) => s.label).includes('Origine des fonds remplie pour le client')).toBe(
      false,
    )
  })

  it('says who filled, for the client, dated by the send', () => {
    const steps = progress('awaiting_investor', [created, filled, sent], undefined, false, 'fr')
    expect(steps[1]?.meta).toBe('Julien Abadie, pour le client · 26/11/2026, 11:28')
  })

  it('adds nothing without a filling for the client', () => {
    const steps = progress('awaiting_investor', [created], undefined, false, 'fr')
    expect(steps.map((s) => s.label).includes('Parcours du client à finir')).toBe(false)
  })

  it('adds nothing once the order left the client', () => {
    const steps = progress('awaiting_adviser', [created, filled, sent], undefined, false, 'fr')
    expect(steps.map((s) => s.label).includes('Origine des fonds remplie pour le client')).toBe(
      false,
    )
  })
})

// D2 PAR-33 state 8 (#244): « Souscription préparée et envoyée », who prepared it, dated by the
// send; then « Dossier confirmé par la cliente », by her, before the change she asked.
describe('« Avancement » as D2 PAR-33 state 8 draws it', () => {
  const prepared: TimelineLine = { ...created, onBehalfOfHolderId: 'h1' }
  const handed: TimelineLine = {
    ...base,
    id: 'h',
    action: 'subscription.send_to_client',
    actorName: null,
    occurredAt: '2026-11-22T14:30:00.000Z',
  }
  const confirmed: TimelineLine = {
    ...base,
    id: 'k',
    action: 'subscription.complete',
    actorName: 'Léonie Barthès',
    occurredAt: '2026-11-24T17:05:00.000Z',
  }
  const change = { at: '2026-11-24T17:12:00.000Z', by: 'Léonie Barthès' }

  it('lists the steps done, the change under way, then what comes', () => {
    const steps = progress(
      'awaiting_adviser',
      [prepared, handed, confirmed],
      undefined,
      true,
      'fr',
      change,
    )
    expect(steps.slice(0, 5).map((s) => [s.label, s.state, s.meta ?? null])).toEqual([
      [
        'Souscription préparée et envoyée',
        'done',
        'Julien Abadie, pour la cliente · 22/11/2026, 15:30',
      ],
      ['Dossier confirmé par la cliente', 'done', 'Léonie Barthès · 24/11/2026, 18:05'],
      ['Modification demandée par la cliente', 'current', 'Léonie Barthès · 24/11/2026, 18:12'],
      ['Adéquation attestée', 'todo', null],
      ['Bulletin signé', 'todo', null],
    ])
  })

  it('keeps the confirmation to come while the order waits on the client', () => {
    const steps = progress('awaiting_investor', [prepared, handed], undefined, false, 'fr')
    expect(steps.slice(0, 2).map((s) => [s.label, s.state])).toEqual([
      ['Souscription préparée et envoyée', 'done'],
      ['Dossier confirmé par le client', 'current'],
    ])
  })

  it('takes the confirmation back when the order was sent back to the client', () => {
    const steps = progress(
      'awaiting_investor',
      [prepared, handed, confirmed],
      undefined,
      true,
      'fr',
    )
    expect(steps[1]?.state).toBe('current')
    expect(steps[1]?.meta).toBe(undefined)
  })

  it('dates the confirmation by the newest, once confirmed again after a send back', () => {
    const again = { ...confirmed, id: 'k2', occurredAt: '2026-11-25T08:00:00.000Z' }
    const steps = progress(
      'awaiting_adviser',
      [prepared, handed, confirmed, again],
      undefined,
      true,
      'fr',
    )
    expect(steps[1]?.meta).toBe('Léonie Barthès · 25/11/2026, 09:00')
  })

  it('sends nothing of a draft yet: its first step is the one under way', () => {
    const steps = progress('draft', [prepared], undefined, false, 'fr')
    expect(steps.slice(0, 2).map((s) => [s.label, s.state, s.meta ?? null])).toEqual([
      ['Souscription préparée et envoyée', 'current', null],
      ['Dossier confirmé par le client', 'todo', null],
    ])
  })

  it('takes the attestation back too when the order went back to the client after a change', () => {
    const attest = {
      ...base,
      id: 'a',
      action: 'subscription.attest',
      occurredAt: '2026-11-24T10:00:00.000Z',
    }
    const steps = progress(
      'awaiting_investor',
      [prepared, handed, confirmed, attest],
      undefined,
      true,
      'fr',
    )
    expect(steps.slice(1, 3).map((s) => [s.label, s.state, s.meta ?? null])).toEqual([
      ['Dossier confirmé par la cliente', 'current', null],
      ['Adéquation attestée', 'todo', null],
    ])
  })

  it('drops a confirmation the order was sent back after, even once cancelled', () => {
    const back = {
      ...base,
      id: 'b',
      action: 'subscription.send_back',
      occurredAt: '2026-11-25T10:00:00.000Z',
    }
    const steps = progress('cancelled', [prepared, handed, confirmed, back], undefined, true, 'fr')
    expect(steps.map((s) => s.label).includes('Dossier confirmé par la cliente')).toBe(false)
  })

  it('draws a company’s order as D2 state 7: « Bulletin signé pour la société », no confirmation', () => {
    const sign = {
      ...base,
      id: 'g',
      action: 'subscription.signed',
      actorName: 'Étienne Rouvière',
      occurredAt: '2026-11-28T15:05:00.000Z',
    }
    const steps = progress(
      'under_review',
      [prepared, handed, confirmed, sign],
      undefined,
      false,
      'fr',
      null,
      true,
    )
    const labels = steps.map((s) => s.label)
    expect(labels.includes('Bulletin signé pour la société')).toBe(true)
    expect(labels.some((l) => l.startsWith('Dossier confirmé'))).toBe(false)
    expect(steps.find((s) => s.label === 'Bulletin signé pour la société')?.meta).toBe(
      'Étienne Rouvière · 28/11/2026, 16:05',
    )
  })

  it('dates the first step of state 10 by the send to the client', () => {
    const to = { ...handed, occurredAt: '2026-11-20T13:10:00.000Z' }
    const steps = progress(
      'awaiting_investor',
      [prepared, to, filled, sent],
      undefined,
      false,
      'fr',
    )
    expect(steps[0]?.meta).toBe('Julien Abadie, pour le client · 20/11/2026, 14:10')
  })

  it('dates the first step by the send, not by a later attestation (the S-A path)', () => {
    const attest = {
      ...base,
      id: 'a',
      action: 'subscription.attest',
      occurredAt: '2026-11-25T10:00:00.000Z',
    }
    const steps = progress(
      'awaiting_signature',
      [prepared, handed, confirmed, attest],
      undefined,
      true,
      'fr',
    )
    expect(steps[0]?.meta).toBe('Julien Abadie, pour la cliente · 22/11/2026, 15:30')
  })

  it('drops an attestation the order was sent back after, even once cancelled', () => {
    const at = (id: string, action: string, day: number) => ({
      ...base,
      id,
      action,
      occurredAt: `2026-11-${day}T10:00:00.000Z`,
    })
    const steps = progress(
      'cancelled',
      [
        prepared,
        handed,
        confirmed,
        at('a', 'subscription.attest', 25),
        at('x', 'subscription.ask_change', 26),
        at('b', 'subscription.send_back', 27),
        at('c', 'subscription.cancelled', 28),
      ],
      undefined,
      true,
      'fr',
    )
    expect(steps.map((s) => s.label).includes('Adéquation attestée')).toBe(false)
  })

  it('counts a form signed on paper as signed', () => {
    const paper = {
      ...base,
      id: 'p',
      action: 'subscription.signed_offline',
      actorName: 'Claire Staff',
      onBehalfOfHolderId: 'h1',
      occurredAt: '2026-11-28T15:05:00.000Z',
    }
    const steps = progress(
      'under_review',
      [prepared, handed, confirmed, paper],
      undefined,
      true,
      'fr',
    )
    expect(steps.find((s) => s.label === 'Bulletin signé')?.state).toBe('done')
  })

  it('never takes a completion on the client’s behalf for their confirmation', () => {
    const forHer = { ...confirmed, actorName: 'Julien Abadie', onBehalfOfHolderId: 'h1' }
    const steps = progress('awaiting_adviser', [prepared, handed, forHer], undefined, true, 'fr')
    expect(steps.map((s) => s.label).includes('Dossier confirmé par la cliente')).toBe(false)
  })

  it('dates an order attested from the draft by its attestation, when it left the draft', () => {
    const attest = {
      ...base,
      id: 'a',
      action: 'subscription.attest',
      occurredAt: '2026-11-21T10:00:00.000Z',
    }
    const steps = progress('awaiting_signature', [prepared, attest], undefined, false, 'fr')
    expect(steps[0]?.meta).toBe('Julien Abadie, pour le client · 21/11/2026, 11:00')
  })

  it('says nothing of a confirmation for an order attested from the draft', () => {
    const steps = progress('awaiting_signature', [prepared, handed], undefined, false, 'fr')
    expect(steps.map((s) => s.label).includes('Dossier confirmé par le client')).toBe(false)
  })
})

describe('a company’s order (D2 PAR-33 state 7)', () => {
  it('is read from the holder’s type', () => {
    expect([isCompany({ type: 'legal_entity' }), isCompany({ type: 'person' })]).toEqual([
      true,
      false,
    ])
  })
})

describe('the tax regime the client has left (D2 v211 PAR-31-revue 7)', () => {
  const said = (node: unknown) =>
    renderToStaticMarkup(node as ReactElement)
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  const current = (steps: ReturnType<typeof progress>) => steps.find((s) => s.state === 'current')

  it('lists « Son régime fiscal » under the client’s step, flagged when to discuss', () => {
    const steps = progress(
      'awaiting_investor',
      [created, filled, sent],
      undefined,
      true,
      'fr',
      null,
      false,
      null,
      { discuss: true },
    )
    const step = current(steps)
    expect(step?.label).toBe('Parcours de la cliente à finir')
    expect(step?.meta).toBe('Il lui reste :')
    expect(said(step?.extra)).toContain('Son régime fiscal À discuter avec vous')
    const plain = progress(
      'awaiting_investor',
      [created, filled, sent],
      undefined,
      true,
      'fr',
      null,
      false,
      null,
      { discuss: false },
    )
    expect(said(current(plain)?.extra)).toContain('Son régime fiscal')
    expect(said(current(plain)?.extra).includes('À discuter')).toBe(false)
  })

  it('moves it to the history once she chose, and says nothing of it without a regime', () => {
    const chose: TimelineLine = {
      ...base,
      id: 't',
      action: 'subscription.filled',
      actorName: 'Camille Vasseur',
      after: { answers: { taxRegime: 'yes' } },
      occurredAt: '2026-12-16T08:30:00.000Z',
    }
    const steps = progress(
      'awaiting_investor',
      [created, filled, sent, chose],
      undefined,
      true,
      'fr',
      null,
      false,
      null,
      { discuss: true },
    )
    const done = steps.find((s) => s.label === 'Régime fiscal choisi par la cliente')
    expect(done?.state).toBe('done')
    expect(done?.meta).toBe('Camille Vasseur · 16/12/2026, 09:30')
    expect(current(steps)?.extra).toBe(undefined)
    const none = progress('awaiting_investor', [created, filled, sent], undefined, true, 'fr')
    expect(current(none)?.extra).toBe(undefined)
    expect(current(none)?.meta?.toString().includes('Il lui reste')).toBe(false)
  })

  it('says it under the confirmation to come of an order sent to the client', () => {
    const steps = progress(
      'awaiting_investor',
      [created],
      undefined,
      false,
      'fr',
      null,
      false,
      null,
      {
        discuss: false,
      },
    )
    expect(current(steps)?.meta).toBe('Il lui reste :')
    expect(said(current(steps)?.extra)).toContain('Son régime fiscal')
  })
})
