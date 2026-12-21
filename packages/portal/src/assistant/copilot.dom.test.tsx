// @vitest-environment happy-dom
// BO-46: the copilot beside a file keeps one conversation per file. Another file under the same
// panel never shows nor keeps the last file's conversation (#469).

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CopilotPanel, type DraftActions } from './copilot'
import { AssistantProvider } from './provider'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/navigation', () => ({
  usePathname: () => '/conformite/dossiers/a',
  useRouter: () => ({ push: vi.fn() }),
}))

const FILE_A = 'aaaaaaaa-1d2a-4c3b-9e8f-7a6b5c4d3e2f'
const FILE_B = 'bbbbbbbb-1d2a-4c3b-9e8f-7a6b5c4d3e2f'
const CONV_A = '0b6f2c4e-1d2a-4c3b-9e8f-7a6b5c4d3e2f'
const DRAFT = 'dddddddd-1d2a-4c3b-9e8f-7a6b5c4d3e2f'
const SUMMARY = 'Demander au client un document qui atteste le changement de nom de la rue.'
/** `core` holds every draft asked as still offered. */
const offered = async (ids: string[]) =>
  Object.fromEntries(ids.map((id) => [id, 'proposed' as const]))
const drafts: DraftActions = {
  dismiss: async () => 'done',
  states: offered,
}
/** An answer of the copilot's that drafted a request, then a later one. */
const drafted = [
  {
    id: 'm1',
    role: 'assistant',
    parts: [
      { type: 'text', text: 'Le nom est proche de celui d’une entrée de la liste.' },
      {
        type: 'tool-draft_request',
        toolCallId: 'c1',
        state: 'output-available',
        input: {},
        output: { draft: { id: DRAFT, target: 'file', targetId: FILE_A, summary: SUMMARY } },
      },
    ],
    createdAt: '2026-12-01T10:00:00Z',
  },
  {
    id: 'm2',
    role: 'assistant',
    parts: [{ type: 'text', text: 'Une seconde réponse.' }],
    createdAt: '2026-12-01T10:01:00Z',
  },
]

beforeEach(() => {
  window.sessionStorage.clear()
  window.sessionStorage.setItem(
    `iv-copilot:${FILE_A}`,
    JSON.stringify({ conversationId: CONV_A, companion: { form: 'panel', closed: false } }),
  )
  vi.stubGlobal('fetch', async (url: string) =>
    url === `/copilote/conversations/${CONV_A}`
      ? Response.json({
          messages: [
            {
              id: 'm1',
              role: 'assistant',
              parts: [{ type: 'text', text: 'Le dossier A est validé.' }],
              createdAt: '2026-12-01T10:00:00Z',
            },
          ],
        })
      : Response.json([]),
  )
})

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

const settle = async () => {
  for (let i = 0; i < 8; i++) await act(async () => new Promise((r) => setTimeout(r, 0)))
}

describe('the copilot beside a file (BO-46)', () => {
  it('opens each file on its own conversation, never the last file’s', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    const tree = (fileId: string) => (
      <AssistantProvider audience="backoffice" locale="fr" name="Isabelle Kerjean">
        <CopilotPanel fileId={fileId} onClose={() => undefined} drafts={drafts} />
      </AssistantProvider>
    )
    await act(async () => root?.render(tree(FILE_A)))
    await settle()
    expect(host.textContent?.includes('Le dossier A est validé.')).toBe(true)

    await act(async () => root?.render(tree(FILE_B)))
    await settle()
    expect(host.textContent?.includes('Le dossier A est validé.')).toBe(false)
    const keptB = window.sessionStorage.getItem(`iv-copilot:${FILE_B}`)
    expect(keptB?.includes(CONV_A) ?? false).toBe(false)
    const keptA = window.sessionStorage.getItem(`iv-copilot:${FILE_A}`)
    expect(keptA?.includes(CONV_A)).toBe(true)
  })
})

describe('the copilot’s draft in its thread (D3 v149, v150)', () => {
  const mount = async (
    actions: typeof drafts | Record<string, unknown>,
    office?: string,
    messages: unknown[] = drafted,
  ) => {
    vi.stubGlobal('fetch', async (url: string) =>
      url === `/copilote/conversations/${CONV_A}` ? Response.json({ messages }) : Response.json([]),
    )
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () =>
      root?.render(
        <AssistantProvider audience="backoffice" locale="fr" name="Isabelle Kerjean">
          <CopilotPanel
            fileId={FILE_A}
            onClose={() => undefined}
            drafts={actions as typeof drafts}
            office={office as 'compliance' | 'middle_office' | undefined}
          />
        </AssistantProvider>,
      ),
    )
    await settle()
    return host
  }
  const text = (host: HTMLElement) => host.textContent ?? ''
  const button = (host: HTMLElement, name: string) =>
    [...host.querySelectorAll('button')].find((b) => b.textContent === name)

  it('sits right after the answer that wrote it, with its two ways out', async () => {
    const host = await mount(drafts)
    const log = host.querySelector('.iv-chat__log')
    const card = log?.querySelector('.iv-proposal')
    expect(card?.textContent?.includes(SUMMARY)).toBe(true)
    // In the thread, between the answer that wrote it and the next one.
    expect(card?.previousElementSibling?.textContent?.includes('entrée de la liste')).toBe(true)
    expect(card?.nextElementSibling?.textContent?.includes('Une seconde réponse.')).toBe(true)
    expect(card?.querySelector('a')?.getAttribute('href')).toBe(
      `/conformite/dossiers/${FILE_A}/demande?brouillon=${DRAFT}`,
    )
    expect(Boolean(button(host, 'Écarter'))).toBe(true)
  })

  it('an answer that wrote two drafts offers both, each with its two ways out', async () => {
    const second = 'eeeeeeee-1d2a-4c3b-9e8f-7a6b5c4d3e2f'
    const [first, later] = drafted as [{ parts: unknown[] }, unknown]
    const two = [
      {
        ...first,
        parts: [
          ...first.parts,
          {
            type: 'tool-draft_request',
            toolCallId: 'c2',
            state: 'output-available',
            input: {},
            output: { draft: { id: second, target: 'file', targetId: FILE_A, summary: 'Autre.' } },
          },
        ],
      },
      later,
    ]
    const host = await mount(drafts, undefined, two)
    const cards = [...host.querySelectorAll('.iv-chat__log .iv-proposal')]
    expect(cards.length).toBe(2)
    expect(cards[1]?.querySelector('a')?.getAttribute('href')?.endsWith(second)).toBe(true)
    expect(cards[1]?.nextElementSibling?.textContent?.includes('Une seconde réponse.')).toBe(true)
  })

  it('leaves a line in its place once dismissed, which stays in the conversation (4)', async () => {
    const dismiss = vi.fn(async () => 'done' as const)
    const host = await mount({ ...drafts, dismiss })
    await act(async () => button(host, 'Écarter')?.click())
    await settle()
    expect(dismiss).toHaveBeenCalledWith(DRAFT)
    expect(host.querySelector('.iv-proposal')).toBe(null)
    const line = host.querySelector('.iv-chat__log .bo-propdone')
    expect(line?.textContent).toBe(`Brouillon de demande écarté par vous. «\u00a0${SUMMARY}\u00a0»`)
    // The focus of the « Écarter » it replaced moves to it.
    expect(document.activeElement === line).toBe(true)
  })

  it('a second click while the first runs neither calls again nor turns into a refusal', async () => {
    let release: (v: 'done') => void = () => undefined
    const dismiss = vi.fn(
      () =>
        new Promise<'done' | 'decided' | 'failed'>((done) => {
          release = done
        }),
    )
    const host = await mount({ ...drafts, dismiss })
    await act(async () => button(host, 'Écarter')?.click())
    await act(async () => button(host, 'Écarter')?.click())
    expect(dismiss).toHaveBeenCalledTimes(1)
    await act(async () => release('done'))
    await settle()
    expect(Boolean(host.querySelector('.iv-chat__log .bo-propdone'))).toBe(true)
    expect(host.querySelector('[role="alert"]')).toBe(null)
  })

  it('a draft decided elsewhere meanwhile shows as core holds it, not as a refusal (6)', async () => {
    // Offered at the opening; taken up in BO-24 by the time « Écarter » reaches `core`.
    let asked = 0
    const host = await mount({
      ...drafts,
      dismiss: async () => 'decided' as const,
      states: async (ids: string[]) =>
        asked++ === 0 ? offered(ids) : { [DRAFT]: 'accepted' as const },
    })
    expect(Boolean(button(host, 'Écarter'))).toBe(true)
    await act(async () => button(host, 'Écarter')?.click())
    await settle()
    expect(host.querySelector('.iv-proposal')).toBe(null)
    expect(host.querySelector('[role="alert"]')).toBe(null)
  })

  it('keeps the card and both buttons when core refuses, and says so (6)', async () => {
    const host = await mount({ ...drafts, dismiss: async () => 'failed' as const })
    await act(async () => button(host, 'Écarter')?.click())
    await settle()
    const card = host.querySelector('.iv-proposal')
    const error = card?.querySelector('.iv-field__error[role="alert"]')
    expect(error?.textContent).toBe('Le brouillon n’a pas pu être écarté. Réessayez.')
    // Between the summary and the source line, as drawn.
    expect(error?.nextElementSibling?.className).toBe('iv-proposal__src')
    expect(Boolean(button(host, 'Écarter'))).toBe(true)
    expect(Boolean(card?.querySelector('a'))).toBe(true)
  })

  it('offers no draft core did not report: not yet read, not found, or the read failed', async () => {
    const missing = await mount({ ...drafts, states: async () => ({}) })
    expect(missing.querySelector('.iv-proposal')).toBe(null)
    expect(missing.querySelector('.bo-propdone')).toBe(null)
    expect(text(missing).includes('Une seconde réponse.')).toBe(true)
    act(() => root?.unmount())
    document.body.innerHTML = ''
    const failed = await mount({
      ...drafts,
      states: async () => {
        throw new Error('down')
      },
    })
    expect(failed.querySelector('.iv-proposal')).toBe(null)
  })

  it('after a reload: a dismissed draft is its line, one taken up is gone', async () => {
    const dismissed = await mount({ ...drafts, states: async () => ({ [DRAFT]: 'rejected' }) })
    expect(dismissed.querySelector('.iv-proposal')).toBe(null)
    expect(Boolean(dismissed.querySelector('.bo-propdone'))).toBe(true)
    act(() => root?.unmount())
    document.body.innerHTML = ''
    const taken = await mount({ ...drafts, states: async () => ({ [DRAFT]: 'accepted' }) })
    expect(taken.querySelector('.iv-proposal')).toBe(null)
    expect(taken.querySelector('.bo-propdone')).toBe(null)
    expect(text(taken).includes('Une seconde réponse.')).toBe(true)
  })

  it('compliance: its role line and three suggestions', async () => {
    const host = await mount(drafts)
    expect(host.querySelector('.iv-chat__role')?.textContent).toBe('Copilote conformité')
    expect(host.querySelector('.iv-chat')?.getAttribute('aria-label')).toBe(
      'Claire, copilote conformité',
    )
    expect(Boolean(button(host, 'Rédige une demande'))).toBe(true)
  })

  it('the middle office: its role line, two suggestions, no « Rédige une demande » (v150, 2)', async () => {
    const host = await mount(drafts, 'middle_office')
    expect(host.querySelector('.iv-chat__role')?.textContent).toBe('Copilote middle office')
    expect(host.querySelector('.iv-chat')?.getAttribute('aria-label')).toBe(
      'Claire, copilote middle office',
    )
    expect(Boolean(button(host, 'Résume ce dossier'))).toBe(true)
    expect(Boolean(button(host, 'Liste les incohérences'))).toBe(true)
    expect(button(host, 'Rédige une demande')).toBe(undefined)
  })
})
