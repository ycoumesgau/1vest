// « Répondre à une demande » on her file as a page (happy-dom; D1 suite v11 `DossierDemande`,
// #934): reached by a request of the file, its thread; by a piece asked with no request, none;
// a request of another file is a 404, and « Corriger mon adresse » shows on an approved file only.

import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { InvestorFile, RequestDetail } from '@/lib/core'
import { CONTACT } from '@/lib/dossier-edits'
import { texts } from '@/lib/text'

vi.mock('react', async (load) => ({ ...(await load<object>()), cache: (f: unknown) => f }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found')
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}))
const read = vi.hoisted(() => ({
  file: null as null | Record<string, unknown>,
  request: null as null | Record<string, unknown>,
}))
vi.mock('@/lib/core', () => ({
  ID: /^[A-Za-z0-9_-]+$/,
  holderId: async () => 'h-1',
  api: {
    file: async () => read.file,
    request: async (id: string) => (read.request?.id === id ? read.request : null),
    me: async () => ({ user: { id: 'u-1' } }),
    documents: async () => [],
    holder: async () => ({ id: 'h-1', type: 'person', person: { civility: 'Mme' } }),
  },
}))
vi.mock('./actions', () => ({
  answerFileRequest: vi.fn(),
  answerWithDocument: vi.fn(),
  prepareFileUpload: vi.fn(),
  registerFileUpload: vi.fn(),
  sayEmailed: vi.fn(),
}))
vi.mock('@/components/file/capture-actions', () => ({
  captureLinkState: vi.fn(),
  openCaptureLink: vi.fn(),
}))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})

const { default: FileRequestPage } = await import('./page')
const actions = await import('./actions')

/** A prop given anywhere in the element tree the page returns. */
function prop(node: unknown, name: string): unknown {
  if (Array.isArray(node)) {
    for (const n of node) {
      const found = prop(n, name)
      if (found !== undefined) return found
    }
    return undefined
  }
  if (!node || typeof node !== 'object' || !('props' in node)) return undefined
  const props = (node as { props: Record<string, unknown> }).props
  if (props[name] !== undefined) return props[name]
  for (const v of Object.values(props)) {
    const found = prop(v, name)
    if (found !== undefined) return found
  }
  return undefined
}

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  read.file = null
  read.request = null
})

const x = texts('fr')
const REQUIREMENT: InvestorFile['requirements'][number] = {
  id: 'p-1',
  investorFileId: 'file-1',
  kind: 'proof_of_address',
  addresseeRole: 'investor',
  status: 'requested',
  rejectionReason: null,
  expiresOn: null,
  documentId: null,
  createdAt: '2026-12-02T09:00:00Z',
  updatedAt: '2026-12-02T09:00:00Z',
} as InvestorFile['requirements'][number]
const FILE = {
  id: 'file-1',
  status: 'info_requested',
  approvedAt: null,
  blocks: [],
  requirements: [REQUIREMENT],
  requests: [],
}
const REQUEST = {
  id: 'r-1',
  subscriptionId: null,
  requirementId: 'p-1',
  investorFileId: 'file-1',
  templateKey: null,
  subject: 'proof_of_address',
  addresseeUserId: 'u-1',
  addresseeRole: 'investor',
  dueOn: '2026-12-09',
  status: 'open',
  answeredAt: null,
  createdAt: '2026-12-02T10:12:00Z',
  messages: [
    {
      id: 'm-1',
      authorUserId: 'u-2',
      authorName: '1vest',
      onBehalfOfHolderId: null,
      body: 'Merci de nous adresser un justificatif récent.',
      documentIds: null,
      createdAt: '2026-12-02T10:12:00Z',
    },
  ],
} as unknown as RequestDetail

async function page(id: string): Promise<string> {
  const tree = (await FileRequestPage({ params: Promise.resolve({ id }) })) as ReactNode
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(tree))
  return host.textContent ?? ''
}
const thread = () => document.body.textContent?.includes(x.say('inv.ask.thread')) ?? false
const address = () =>
  [...document.querySelectorAll('a')].find((a) => a.textContent === x.say('inv.ask.address'))

describe('#934 the answer page of her file', () => {
  it('a request of the file: the piece, its thread, the answer, back to the file', async () => {
    read.file = FILE
    read.request = REQUEST
    const text = await page('r-1')
    expect(text.includes(x.say('inv.req.proof_of_address'))).toBe(true)
    expect(text.includes(x.say('inv.asks.page.for'))).toBe(true)
    expect(text.includes(x.say('inv.asks.page.next.f'))).toBe(true)
    expect(thread()).toBe(true)
    expect(text.includes('Merci de nous adresser un justificatif récent.')).toBe(true)
    // An item asked: the file's step « Coordonnées » (`core` takes it then), and back here.
    expect(address()?.getAttribute('href')).toBe(
      `/dossier/coordonnees?retour=${encodeURIComponent('/profil/dossier/demandes/r-1')}`,
    )
  })

  it('in review, no « Corriger mon adresse »: `core` takes no change then', async () => {
    read.file = { ...FILE, status: 'in_review' }
    await page('p-1')
    expect(address()).toBe(undefined)
  })

  it('a question with no piece: its subject, a drop zone, the thread and its reply', async () => {
    read.file = FILE
    read.request = { ...REQUEST, requirementId: null, subject: 'Précisez votre versement' }
    const text = await page('r-1')
    expect(text.includes('Précisez votre versement')).toBe(true)
    expect(document.querySelector('input[type=file]')).not.toBe(null)
    expect(document.querySelector('textarea')).not.toBe(null)
    // The file dropped joins her reply to this request, not a piece of the file.
    const register = prop(
      await FileRequestPage({ params: Promise.resolve({ id: 'r-1' }) }),
      'register',
    ) as (key: string, mime: string) => unknown
    register('k-1', 'application/pdf')
    expect(actions.answerWithDocument).toHaveBeenCalledWith(
      'r-1',
      expect.objectContaining({ investorFileId: 'file-1', requirementId: null }),
      'k-1',
      'application/pdf',
    )
    expect(actions.registerFileUpload).not.toHaveBeenCalled()
  })

  it('a request answered: no reply, no drop zone', async () => {
    read.file = FILE
    read.request = {
      ...REQUEST,
      requirementId: null,
      status: 'answered',
      answeredAt: '2026-12-03T09:00:00Z',
    }
    await page('r-1')
    expect(document.querySelector('textarea')).toBe(null)
    expect(document.querySelector('input[type=file]')).toBe(null)
  })

  it('a piece received: no drop zone, until 1vest decides', async () => {
    read.file = { ...FILE, requirements: [{ ...REQUIREMENT, status: 'received' }] }
    await page('p-1')
    expect(document.querySelector('input[type=file]')).toBe(null)
  })

  it('a request on a piece the screen does not name: never its code', async () => {
    read.file = {
      ...FILE,
      requirements: [{ ...REQUIREMENT, kind: 'tax_notice', status: 'rejected' }],
    }
    read.request = { ...REQUEST, subject: 'tax_notice' }
    const text = await page('r-1')
    expect(text.includes('tax_notice')).toBe(false)
    expect(text.includes(x.say('inv.asks.piece'))).toBe(true)
  })

  it('the origin of the funds: named as the home names it', async () => {
    read.file = { ...FILE, requirements: [{ ...REQUIREMENT, kind: 'source_of_funds_statement' }] }
    const text = await page('p-1')
    expect(text.includes(x.say('inv.req.source_of_funds_statement'))).toBe(true)
  })

  it('a piece asked with no request: the drop zone, no thread', async () => {
    read.file = FILE
    const text = await page('p-1')
    expect(text.includes(x.say('inv.req.proof_of_address'))).toBe(true)
    expect(thread()).toBe(false)
    expect(document.querySelector('input[type=file]')).not.toBe(null)
  })

  it('an approved file: « Corriger mon adresse » leads to the change of her details', async () => {
    read.file = { ...FILE, status: 'approved', approvedAt: '2026-03-12T10:00:00Z' }
    const text = await page('p-1')
    expect(address()?.getAttribute('href')).toBe(CONTACT)
    // No review to resume: the piece is checked, the file stays valid.
    expect(text.includes(x.say('inv.asks.page.next.valid.f'))).toBe(true)
    expect(text.includes(x.say('inv.asks.page.next.f'))).toBe(false)
  })

  it('a request to her adviser, or to another member, is not hers: a 404', async () => {
    read.file = FILE
    read.request = { ...REQUEST, addresseeRole: 'adviser' }
    await expect(page('r-1')).rejects.toThrow('not found')
    read.request = { ...REQUEST, addresseeUserId: 'u-2' }
    await expect(page('r-1')).rejects.toThrow('not found')
    read.request = null
    read.file = { ...FILE, requirements: [{ ...REQUIREMENT, addresseeRole: 'lp_preparer' }] }
    await expect(page('p-1')).rejects.toThrow('not found')
  })

  it('a request of another file, or of an order, is a 404', async () => {
    read.file = FILE
    read.request = { ...REQUEST, investorFileId: 'file-2' }
    await expect(page('r-1')).rejects.toThrow('not found')
    read.request = { ...REQUEST, investorFileId: null, subscriptionId: 's-1' }
    await expect(page('r-1')).rejects.toThrow('not found')
  })

  it('a piece of another file is a 404', async () => {
    read.file = { ...FILE, requirements: [{ ...REQUIREMENT, investorFileId: 'file-2' }] }
    await expect(page('p-1')).rejects.toThrow('not found')
  })
})

describe('#985 « Je l’ai envoyé par e-mail » (D1 suite v18 `DossierEnvoyeEmail`)', () => {
  const button = () =>
    [...document.querySelectorAll('button')].find(
      (b) => b.textContent === x.say('inv.ask.emailed.go'),
    )
  const drop = () => document.querySelector('.iv-drop')

  it('offered beside « Corriger mon adresse » on a piece her request asks', async () => {
    read.file = FILE
    read.request = REQUEST
    await page('r-1')
    expect(button() !== undefined).toBe(true)
    expect(
      button()
        ?.closest('.iv-hstack')
        ?.contains(address() ?? null),
    ).toBe(true)
  })

  it('not offered on a piece asked with no request, nor on a question with no piece', async () => {
    read.file = FILE
    await page('p-1')
    expect(button()).toBe(undefined)
    act(() => root?.unmount())
    document.body.innerHTML = ''
    read.file = { ...FILE, requirements: [] }
    read.request = { ...REQUEST, requirementId: null, subject: 'Votre dernier versement' }
    await page('r-1')
    expect(button()).toBe(undefined)
  })

  it('said: the box in place of the drop zone and the buttons, « Votre réponse », the thread stays', async () => {
    read.file = FILE
    read.request = { ...REQUEST, sentByEmailAt: '2026-12-08T09:30:00Z' } as unknown as RequestDetail
    const text = await page('r-1')
    expect(drop()).toBeNull()
    expect(button()).toBe(undefined)
    expect(address()).toBe(undefined)
    const box = document.querySelector('[role="status"] .iv-outcome')
    expect(box?.textContent).toContain(x.say('inv.ask.emailed.title', { date: '08/12/2026' }))
    expect(text.includes(x.say('inv.ask.emailed.thread'))).toBe(true)
    // « Pour quand » becomes « Votre réponse ».
    expect(text.includes(x.say('inv.ask.when'))).toBe(false)
    expect(text.includes(x.say('inv.ask.emailed.answer.small', { date: '08/12/2026' }))).toBe(true)
    // The thread: its badge and its line; she can still answer there.
    expect(document.querySelector('.iv-thread__head .iv-badge')?.textContent).toBe(
      x.say('inv.ask.emailed.state'),
    )
    expect(text.includes(x.say('inv.ask.emailed.meta', { date: '08/12/2026' }))).toBe(true)
    expect(document.querySelector('.iv-composer textarea') !== null).toBe(true)
  })

  it('« Pièce introuvable »: the drop zone and the buttons back, under the fixed sentence', async () => {
    read.file = FILE
    read.request = {
      ...REQUEST,
      emailNotFoundAt: '2026-12-09T08:00:00Z',
    } as unknown as RequestDetail
    await page('r-1')
    const banner = document.querySelector('.iv-banner--warning')
    expect(banner?.textContent).toBe(
      `${x.say('inv.ask.notfound.title')}${x.say('request.email_not_found')}`,
    )
    expect(drop() !== null).toBe(true)
    expect(button() !== undefined).toBe(true)
  })
})
