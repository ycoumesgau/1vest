// @vitest-environment happy-dom
// PAR-21 « Messages » (D2 v214 `PAR-messages-client` state 1, #1258): the client's messages, the
// one opened, read when opened and set back by « Marquer comme non lu », « Répondre à … ».
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const list = vi.hoisted(() => vi.fn(async (_id: string): Promise<unknown> => null))
const contact = vi.hoisted(() => vi.fn(async (_id: string): Promise<unknown> => null))
const readMessage = vi.hoisted(() => vi.fn(async (_h: string, _m: string) => true))
const keepUnread = vi.hoisted(() => vi.fn(async (_h: string, _m: string) => undefined))
const refresh = vi.hoisted(() => vi.fn())
const replace = vi.hoisted(() => vi.fn())
vi.mock('./actions', () => ({ readMessage, keepUnread }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace, refresh }),
  notFound: () => {
    throw new Error('not found')
  },
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock('../../../../../lib/client', () => ({
  clientRecord: async () => ({
    holder: {
      id: 'h-camille',
      type: 'person',
      person: { civility: 'Mme', firstNames: 'Camille', lastName: 'Vasseur' },
      organisation: null,
    },
    file: null,
    subscriptions: [],
  }),
}))
vi.mock('../../../../../lib/core', () => ({
  partner: { clientMessages: list, holderContact: contact },
}))
vi.mock('../../../../../lib/session', () => ({ session: async () => ({ locale: 'fr' }) }))

const { default: Page } = await import('./page')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const NEW = {
  id: '11111111-1111-4111-8111-111111111111',
  reference: 'DEM-2026-00021',
  createdAt: '2026-12-15T15:05:00.000Z',
  subject: 'subscription',
  message: 'Bonjour Monsieur Abadie,\nje ne retrouve pas le bulletin signé.',
  attachment: { name: 'capture-espace.png', mimeType: 'image/png', sizeBytes: 245_760 },
  author: { name: 'Camille Vasseur', email: 'c@exemple-demo.fr', phone: null, member: false },
  subscription: {
    id: 's-1',
    fund: '1vest Capital Europe 3',
    fundShort: 'VCE 3',
    shareClass: 'A',
    createdAt: '2026-11-24T10:00:00.000Z',
    open: true,
  },
  unread: true,
  recipient: true,
}
const OLD = {
  ...NEW,
  id: '22222222-2222-4222-8222-222222222222',
  reference: 'DEM-2026-00011',
  createdAt: '2026-12-02T10:20:00.000Z',
  subject: 'investor_file',
  message: 'Mon dossier',
  attachment: null,
  subscription: null,
  unread: false,
}
const CONTACT = {
  person: {
    name: 'Camille Vasseur',
    email: 'c.vasseur@exemple-demo.fr',
    phone: '+33 6 00 00 00 31',
  },
}

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

async function render(query: Record<string, string> = {}, items: unknown[] = [NEW, OLD]) {
  vi.useFakeTimers({ now: new Date('2026-12-15T16:00:00.000Z'), toFake: ['Date'] })
  list.mockResolvedValue({ items, unread: items.filter((i) => (i as typeof NEW).unread).length })
  contact.mockResolvedValue(CONTACT)
  const node = await Page({
    params: Promise.resolve({ id: 'h-camille' }),
    searchParams: Promise.resolve(query),
  })
  vi.useRealTimers()
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  await act(async () => root?.render(node))
}
const text = () => (document.body.textContent ?? '').replace(/\s+/g, ' ')
const lines = () => [...document.querySelectorAll('.par-msgs__list .iv-listitem')]

describe('PAR-21 « Messages » (D2 v214 state 1)', () => {
  it('lists her messages newest first, the unread one said and dotted', async () => {
    await render({ message: OLD.id })
    expect(lines().map((l) => l.getAttribute('href'))).toEqual([
      `/clients/h-camille/messages?message=${NEW.id}`,
      `/clients/h-camille/messages?message=${OLD.id}`,
    ])
    expect(lines()[0]?.querySelector('.iv-sr')?.textContent).toBe('Non lu. ')
    expect(lines()[0]?.querySelector('.iv-notif__dot')).not.toBe(null)
    expect(lines()[1]?.querySelector('.iv-notif__dot')).toBe(null)
    expect(lines()[1]?.getAttribute('aria-current')).toBe('true')
    expect(lines()[1]?.textContent).toContain('Son dossier investisseur')
    expect(lines()[1]?.textContent).toContain('Le 02/12/2026 à 11:20')
    // The list names the fund short, with the order's date.
    expect(lines()[0]?.textContent).toContain('VCE 3, part A · souscription du 24/11/2026')
    // Read before (« Lu »), as v214 state 7 shows a message already read.
    expect(document.querySelector('.iv-thread .iv-badge')?.textContent).toBe('Lu')
  })

  it('opens one word for word, its order, its reference, its attachment by the firm’s link', async () => {
    await render({ message: NEW.id })
    const thread = document.querySelector('.iv-thread')
    expect(thread?.querySelector('.iv-thread__title')?.textContent).toBe('Une souscription')
    expect(text()).toContain(
      '1vest Capital Europe 3, part A · souscription du 24/11/2026 · Ouvrir la souscription',
    )
    expect(thread?.querySelector('a[href="/souscriptions/s-1"]')).not.toBe(null)
    expect(text()).toContain('Référence DEM-2026-00021 (fictif)')
    expect(thread?.querySelector('.par-msgs__text')?.textContent).toBe(NEW.message)
    const piece = thread?.querySelector('.iv-attach')
    expect(piece?.getAttribute('href')).toBe(`/clients/h-camille/messages/piece/${NEW.id}`)
    expect(piece?.textContent).toBe('capture-espace.png · 240 Ko')
    // It opens in the viewer over the page (D2 v213 PAR-visionneuse), not in a tab.
    expect(piece?.getAttribute('aria-haspopup')).toBe('dialog')
    expect(text()).toContain('Ce message ne reçoit pas de réponse dans l’espace')
    // 9 b: back to the list, for a phone.
    expect(document.querySelector('a.par-msgs__back')?.getAttribute('href')).toBe(
      '/clients/h-camille/messages',
    )
  })

  it('marks the message opened read, says « Lu à l’instant », and offers to set it back', async () => {
    await render({ message: NEW.id })
    expect(readMessage).toHaveBeenCalledWith('h-camille', NEW.id)
    expect(replace).toHaveBeenCalledWith(`/clients/h-camille/messages?message=${NEW.id}&lu=1`)
    expect(text()).toContain('Marquer comme non lu')
    // Read again once core has marked it.
    await render({ message: NEW.id, lu: '1' }, [{ ...NEW, unread: false }, OLD])
    expect(document.querySelector('.iv-thread .iv-badge')?.textContent).toBe('Lu à l’instant')
  })

  it('says nothing was read when core refuses the mark', async () => {
    readMessage.mockResolvedValueOnce(false)
    await render({ message: NEW.id })
    expect(readMessage).toHaveBeenCalledTimes(1)
    expect(replace).not.toHaveBeenCalled()
    expect(document.querySelector('.iv-thread .iv-badge')?.textContent).toBe('Nouveau')
  })

  it('marks a second unread message opened in the same page', async () => {
    const OTHER = { ...NEW, id: '33333333-3333-4333-8333-333333333333' }
    readMessage.mockResolvedValueOnce(false)
    await render({ message: NEW.id }, [OTHER, NEW])
    const next = await Page({
      params: Promise.resolve({ id: 'h-camille' }),
      searchParams: Promise.resolve({ message: OTHER.id }),
    })
    await act(async () => root?.render(next))
    expect(readMessage).toHaveBeenLastCalledWith('h-camille', OTHER.id)
  })

  it('leaves one set back unread, and a read one is not read again', async () => {
    await render({ message: NEW.id, garde: '1' })
    expect(readMessage).not.toHaveBeenCalled()
    expect(text().includes('Marquer comme non lu')).toBe(false)
    expect(document.querySelector('.iv-thread .iv-badge')?.textContent).toBe('Nouveau')
    await render({ message: OLD.id })
    expect(readMessage).not.toHaveBeenCalled()
    expect(text()).toContain('Marquer comme non lu')
  })

  it('gives a head, who is no recipient, the message without a mark of his', async () => {
    await render({ message: NEW.id }, [{ ...NEW, unread: false, recipient: false }])
    expect(readMessage).not.toHaveBeenCalled()
    expect(text().includes('Marquer comme non lu')).toBe(false)
  })

  it('answers by the record’s « Contact »: call, an e-mail of its date, copy', async () => {
    await render({ message: NEW.id })
    const reply = document.getElementById('repondre')?.closest('section')
    expect(reply?.querySelector('h2')?.textContent).toBe('Répondre à Camille Vasseur')
    const hrefs = [...(reply?.querySelectorAll('a') ?? [])].map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual([
      'tel:+33600000031',
      `mailto:c.vasseur@exemple-demo.fr?subject=${encodeURIComponent('Votre message du 15/12/2026')}`,
    ])
    expect(reply?.querySelector('button')?.getAttribute('aria-label')).toBe(
      'Copier l’e-mail de Camille Vasseur',
    )
  })

  it('is not found without a message', async () => {
    list.mockResolvedValue({ items: [], unread: 0 })
    await expect(
      Page({ params: Promise.resolve({ id: 'h-camille' }), searchParams: Promise.resolve({}) }),
    ).rejects.toThrow('not found')
  })
})

describe('her own messages only (D2 v217 state 5, #1307)', () => {
  it('says her company’s are filed with it, and opens its panel', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-15T16:00:00.000Z'), toFake: ['Date'] })
    list.mockResolvedValue({
      items: [OLD],
      unread: 0,
      entities: [
        {
          holderId: 'h-rouviere-sas',
          name: 'Rouvière Participations SAS',
          page: '/clients/h-camille',
          count: 2,
        },
      ],
    })
    contact.mockResolvedValue(CONTACT)
    const node = await Page({
      params: Promise.resolve({ id: 'h-camille' }),
      searchParams: Promise.resolve({}),
    })
    vi.useRealTimers()
    document.body.innerHTML = '<div></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
    await act(async () => root?.render(node))
    const note = document.querySelector('.iv-note')
    expect(note?.textContent).toBe(
      'Les messages écrits au nom de Rouvière Participations SAS sont rangés avec la société. Messages de la société (2)',
    )
    expect(note?.querySelector('a')?.getAttribute('href')).toBe(
      '/clients/h-camille?societe=h-rouviere-sas',
    )
    expect(lines()[0]?.textContent).toContain('Écrit en son nom')
  })

  it('says nothing of a company when she writes for none', async () => {
    await render({ message: OLD.id })
    expect(document.querySelector('.iv-note')).toBe(null)
    expect(text().includes('Écrit en son nom')).toBe(false)
  })
})
