// @vitest-environment happy-dom
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { Subscription } from '../../../../lib/core'
import { formatsOf } from '../../../../lib/formats'
import { NO_PAPER, type PaperStory } from '../../../../lib/paper'
import type { Words } from '../../../../lib/say'

vi.mock('../../actions', () => ({ recordPaperSignature: () => undefined }))

const { PaperBanner, PaperTab, RecordPaperHeld, stepsOf } = await import('./paper')

/** BO-21 once the holder's file is refused with a paper form filed (D3 v211, #1009). */
const w = { ...formatsOf('fr'), me: null } as unknown as Words
const names = { adviser: 'Julien Abadie', holder: 'Thibault Lescure' }
const filing = {
  by: { id: 'u-julien', name: 'Julien Abadie' },
  at: '2026-12-16T10:20:00.000Z',
  receivedAt: '2026-12-16',
  dayRead: true,
  formDocumentId: 'd-form',
  mandateDocumentId: null,
  reading: null,
  toTransfer: false,
  turnedAt: null,
}
const held: PaperStory = {
  ...NO_PAPER,
  attested: { by: { id: 'u-julien', name: 'Julien Abadie' }, at: '2026-12-15T09:00:00.000Z' },
  held: { by: { id: 'u-ines', name: 'Inès Garnier' }, at: '2026-12-17T10:00:00.000Z', filing },
}
const s = {
  reference: 'SUB-2026-0042',
  actions: ['reject'],
  declarationsAccepted: [],
} as unknown as Subscription
const text = (html: string) => new DOMParser().parseFromString(html, 'text/html').body.textContent

describe('BO-21 with a paper form held by the file refused (D3 v211)', () => {
  it('says why before any click, and offers the refusal only when the session may refuse', () => {
    const banner = (reject: string | null) =>
      renderToStaticMarkup(h(PaperBanner, { story: held, names, record: '/r', reject, w }))
    const open = banner('/souscriptions/x?refuser=1')
    expect(text(open)).toContain('Bulletin papier reçu, signature impossible : dossier refusé')
    expect(open).toContain('href="/souscriptions/x?refuser=1"')
    // « Enregistrer la signature » is never offered on a held filing.
    expect(open.includes('href="/r"')).toBe(false)
    expect(banner(null).includes('Refuser la souscription')).toBe(false)
  })

  it('shows the scans kept, never recorded, with nothing to record', () => {
    const tab = renderToStaticMarkup(h(PaperTab, { s, story: held, names, docs: [], w }))
    expect(text(tab)).toContain('Bulletin papier non enregistré')
    expect(text(tab)).toContain('Bulletin signé sur papier, non enregistré')
    expect(text(tab)).toContain('Si vous refusez la souscription')
  })

  it('keeps the mandate with the form, with its page count (D3 v211)', () => {
    const withMandate: PaperStory = {
      ...held,
      held: {
        ...(held.held as NonNullable<PaperStory['held']>),
        filing: {
          ...filing,
          mandateDocumentId: 'd-mandate',
          reading: { mandatePageCount: 1 } as unknown as typeof filing.reading,
        },
      },
    }
    const tab = renderToStaticMarkup(h(PaperTab, { s, story: withMandate, names, docs: [], w }))
    expect(text(tab)).toContain('Mandat signé sur papier, non enregistré')
    expect(text(tab)).toContain(', 1 page. Gardé avec le bulletin')
  })

  it('stops the recording at the refusal, then the order waits on its decision', () => {
    const steps = stepsOf(held, { ...names, total: '' }, w)
    expect(steps.slice(-2).map((x) => [x.label, x.state])).toEqual([
      ['Signature papier non enregistrée : dossier refusé', 'refused'],
      ['Décider de l’ordre', 'current'],
    ])
  })

  it('tells the person whose recording core refused that nothing typed was kept', () => {
    const html = renderToStaticMarkup(
      h(RecordPaperHeld, {
        s,
        h: held.held as NonNullable<PaperStory['held']>,
        names,
        docs: [],
        w,
      }),
    )
    expect(html).toContain('role="alert"')
    expect(text(html)).toContain('La signature n’est pas enregistrée : dossier refusé')
    expect(text(html)).toContain('Souscription SUB-2026-0042, Thibault Lescure.')
  })
})

describe('BO-21 with the online signature closed by the file refused (D3 v217, #1061)', () => {
  const closed: PaperStory = {
    ...NO_PAPER,
    closed: { by: { id: 'u-ines', name: 'Inès Garnier' }, at: '2026-12-01T10:00:00.000Z' },
  }
  const online = {
    ...s,
    statusChangedAt: '2026-11-28T08:12:00.000Z',
    declarationsAccepted: [{ key: 'risk', acceptedAt: '2026-11-27T10:00:00.000Z', version: 1 }],
  } as unknown as Subscription
  it('says the signature closed and offers the refusal, never a recording', () => {
    const html = renderToStaticMarkup(
      h(PaperBanner, { story: closed, names, record: null, reject: '/x?refuser=1', w }),
    )
    expect(text(html)).toContain('Signature en ligne fermée : dossier refusé')
    expect(html).toContain('href="/x?refuser=1"')
  })
  it('shows the signature box « Non signée », the decision side box, and the steps', () => {
    const tab = renderToStaticMarkup(h(PaperTab, { s: online, story: closed, names, docs: [], w }))
    expect(text(tab)).toContain('Non signée')
    expect(text(tab)).toContain('Fermée depuis le 01/12/2026')
    expect(text(tab)).toContain('Le motif partageable ne dit rien du dossier refusé.')
    expect(
      stepsOf(closed, { ...names, total: '' }, w, {
        sentAt: '2026-11-28T08:12:00.000Z',
        declaredAt: '2026-11-27T10:00:00.000Z',
      }).map((x) => [x.label, x.state]),
    ).toEqual([
      ['Déclarations acceptées', 'done'],
      ['Ordre envoyé à la signature', 'done'],
      ['Signature en ligne fermée : dossier refusé', 'refused'],
      ['Décider de l’ordre', 'current'],
    ])
  })
})
