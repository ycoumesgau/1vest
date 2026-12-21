// @vitest-environment happy-dom
// PAR-80-aide as a page (happy-dom; D2 `PAR-80-aide`, `PAR-80-aide-etats`, #1241): the firm's
// 1vest contact named, else the partner relations team (state 8); the subjects of the frame;
// « Souscription concernée » listing the subscriptions followed, searched by client and reference
// (state 11), « Client concerné » for « Un client », nothing for the other subjects; a trial
// account's lead; the lexicon's box only with a lexicon.

import { LexiconProvider } from '@1vest/portal/lexicon'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('react', async (load) => ({ ...(await load<object>()), cache: (f: unknown) => f }))
const read = vi.hoisted(() => ({
  channel: null as null | { forwarded: boolean; contact: unknown },
  admin: false,
}))
const HUGO = '11111111-1111-4111-8111-111111111111'
const ORDER = '22222222-2222-4222-8222-222222222222'
const OTHERS = '33333333-3333-4333-8333-333333333333'
vi.mock('../../../lib/session', () => ({
  session: async () => ({ me: {}, locale: 'fr', firmAdmin: read.admin }),
}))
vi.mock('../../../lib/core', () => ({
  partner: {
    contactChannel: async () => read.channel,
    subscriptions: async () => [
      {
        id: ORDER,
        reference: 'SOUS-2026-00042',
        holderId: HUGO,
        holderName: 'Camille Vasseur',
        fundId: 'f1',
        shareClassId: 'c1',
      },
      {
        id: 'x',
        reference: 'SOUS-2026-00099',
        holderId: OTHERS,
        holderName: 'Client d’un autre conseiller',
        fundId: 'f1',
        shareClassId: 'c1',
      },
    ],
    funds: async () => [
      {
        id: 'f1',
        name: '1vest Capital Europe 3',
        shortName: 'VCE 3',
        shareClasses: [{ id: 'c1', code: 'A' }],
      },
    ],
    fund: async () => null,
    holders: async () => ({ items: [{ id: HUGO, name: 'Camille Vasseur' }] }),
    glossary: async () => [],
  },
}))
const sendRequest = vi.hoisted(() => vi.fn())
vi.mock('./actions', () => ({ prepareAttachment: vi.fn(), sendRequest }))

const { default: HelpPage } = await import('./page')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  read.channel = null
  read.admin = false
  sendRequest.mockReset()
})

const GREGOIRE = {
  name: 'Grégoire Aubertin-Lesueur',
  role: 'partner_relations',
  email: 'g.aubertin-lesueur@exemple.fr',
  phone: '01 00 00 00 17',
}
const TERMS = ['retrocession', 'adequation', 'dpi'].map((slug) => ({
  slug,
  term: slug === 'retrocession' ? 'Rétrocession' : slug === 'adequation' ? 'Adéquation' : 'DPI',
  aliases: [],
  short: 'Une définition.',
  long: null,
  related: [],
}))

async function page(lexicon: boolean): Promise<HTMLElement> {
  const tree = (await HelpPage()) as ReactNode
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <LexiconProvider entries={lexicon ? TERMS : []} intro="Les mots" locale="fr">
        {tree}
      </LexiconProvider>,
    ),
  )
  return host
}

const choose = (host: HTMLElement, label: string) => {
  const card = [...host.querySelectorAll('label.iv-radiocard')].find((l) =>
    l.textContent?.includes(label),
  )
  act(() => card?.querySelector('input')?.click())
}

describe('PAR-80-aide', () => {
  it('names the firm’s 1vest contact in the lead and on the card', async () => {
    read.channel = { forwarded: true, contact: GREGOIRE }
    const host = await page(true)
    const text = host.textContent ?? ''
    expect(text).toContain(
      'Votre message arrive chez votre contact 1vest, Grégoire Aubertin-Lesueur, qui vous rappelle ou vous écrit',
    )
    expect(text).toContain('Relations partenaires, 1vest')
    expect(host.querySelector('a[href="tel:+33100000017"]')).not.toBe(null)
  })

  it('gives the partner relations team when no one is named (state 8)', async () => {
    read.channel = { forwarded: true, contact: null }
    const host = await page(true)
    expect(host.textContent).toContain('l’équipe Relations partenaires de 1vest')
    expect(host.querySelector('a[href="mailto:relations.partenaires@exemple.fr"]')).not.toBe(null)
  })

  it('says a trial account’s message reaches no one', async () => {
    read.channel = { forwarded: false, contact: GREGOIRE }
    expect((await page(true)).textContent).toContain('il n’est transmis à personne')
  })

  it('lists the frame’s subjects, and the field each brings', async () => {
    read.channel = { forwarded: true, contact: GREGOIRE }
    const host = await page(true)
    const subjects = [...host.querySelectorAll('.iv-radiocard__title')].map((s) => s.textContent)
    expect(subjects).toEqual([
      'Une souscription',
      'Un client',
      'Un fonds',
      'Convention et rémunération',
      'L’espace partenaires',
      'Autre chose',
    ])
    expect(host.textContent).not.toContain('Souscription concernée')
    choose(host, 'Une souscription')
    expect(host.textContent).toContain('Souscription concernée')
    expect(host.textContent).toContain('Les souscriptions que vous suivez, en cours ou terminées.')
    const field = host.querySelector<HTMLInputElement>('input[role="combobox"]')
    expect(field?.placeholder).toBe('Nom du client ou référence')
    choose(host, 'Un client')
    expect(host.textContent).toContain('Client concerné')
    expect(host.textContent).not.toContain('Souscription concernée')
    choose(host, 'Un fonds')
    expect(host.querySelector('input[role="combobox"]')).toBe(null)
  })

  it('offers an adviser her clients’ subscriptions only, and the head the firm’s', async () => {
    read.channel = { forwarded: true, contact: GREGOIRE }
    const typed = async (admin: boolean) => {
      read.admin = admin
      const host = await page(true)
      choose(host, 'Une souscription')
      const field = host.querySelector<HTMLInputElement>('input[role="combobox"]')
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      act(() => {
        set?.call(field, 'SOUS')
        field?.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const shown = [...host.querySelectorAll('[role="option"]')].map((o) => o.textContent)
      act(() => root?.unmount())
      root = undefined
      document.body.innerHTML = ''
      return shown
    }
    expect(await typed(false)).toEqual(['Camille Vasseur · VCE 3, part A · SOUS-2026-00042'])
    expect(await typed(true)).toHaveLength(2)
  })

  it('shows the lexicon’s box with its often looked up terms, only with a lexicon', async () => {
    read.channel = { forwarded: true, contact: GREGOIRE }
    const host = await page(true)
    const box = host.querySelector('#lexique')
    expect(box?.textContent).toContain('Souvent consultés')
    expect(
      [...(box?.querySelectorAll('.par-help__wide .iv-listitem__title') ?? [])].map(
        (t) => t.textContent,
      ),
    ).toEqual(['Rétrocession', 'Adéquation'])
    expect(box?.textContent).toContain('Voir tout le lexique, 3 termes')
    act(() => root?.unmount())
    root = undefined
    expect((await page(false)).querySelector('#lexique')).toBe(null)
  })
})

const setValue = async (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto.prototype, 'value')?.set?.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const press = async (host: HTMLElement, label: string) => {
  const button = [...host.querySelectorAll('button')].find((b) => b.textContent === label)
  await act(async () => button?.click())
}

describe('PAR-80-aide, sent (states 1 and 11)', () => {
  const pick = async (host: HTMLElement) => {
    choose(host, 'Une souscription')
    const field = host.querySelector('input[role="combobox"]') as HTMLInputElement
    await setValue(field, 'Vass')
    const option = host.querySelector<HTMLElement>('[role="option"]')
    await act(async () => {
      option?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      option?.click()
    })
    await setValue(host.querySelector('textarea') as HTMLTextAreaElement, 'Bonjour')
  }

  it('sends the subscription named, then says the number and what it was about', async () => {
    read.channel = { forwarded: true, contact: GREGOIRE }
    sendRequest.mockResolvedValue({
      ok: true,
      sent: {
        reference: 'DEM-2026-00043',
        createdAt: '2026-12-01T08:14:00.000Z',
        subject: 'subscription',
        message: 'Bonjour',
        attachment: null,
      },
    })
    const host = await page(true)
    await pick(host)
    await press(host, 'Envoyer')
    expect(sendRequest).toHaveBeenCalledWith(
      expect.objectContaining({ subject: 'subscription', message: 'Bonjour', about: ORDER }),
    )
    const text = (host.textContent ?? '').replace(/[\u00a0\u202f]/g, ' ')
    expect(text).toContain(
      'Demande n° DEM-2026-00043, envoyée le 01/12/2026 à 09:14. Grégoire Aubertin-Lesueur vous rappelle ou vous écrit.',
    )
    expect(text).toContain('Une souscription · Camille Vasseur · VCE 3, part A · SOUS-2026-00042')
    expect(text).not.toContain('Pièce jointe')
    expect(text).toContain('Écrire un autre message')
  })

  it('empties a subscription core no longer finds, and says why', async () => {
    read.channel = { forwarded: true, contact: GREGOIRE }
    sendRequest.mockResolvedValue({
      ok: false,
      error: 'fields',
      fields: { subscriptionId: 'unknown' },
    })
    const host = await page(true)
    await pick(host)
    await press(host, 'Envoyer')
    expect(host.textContent).toContain('Cette souscription n’est plus dans votre liste.')
    expect((host.querySelector('input[role="combobox"]') as HTMLInputElement).value).toBe('')
    expect((host.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Bonjour')
  })
})
