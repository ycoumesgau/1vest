// @vitest-environment happy-dom
// PAR-24 step 6 (D2 v120, PAR-24 · États, state 2): « Envoyer au client » carries step 1's
// statement and note (PR #256), and the summary names the meeting.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock('../app/(parcours)/clients/[id]/remplir/actions', () => ({ saveFileDraft: vi.fn() }))

const { SendStep } = await import('./client-file-steps')
const { writeStatement } = await import('../lib/met-statement')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  sessionStorage.clear()
})

function show(action: (s: unknown, f: FormData) => Promise<unknown>) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <SendStep
        action={action as never}
        steps={[]}
        railTitle="Dossier"
        name="Étienne Rouvière"
        female={false}
        hidden={{ holderId: 'h1', fileId: 'f1', step: 'send' }}
        documents={{}}
        summary={[
          { label: 'Identité', value: 'Étienne Rouvière' },
          { label: 'Pièce d’identité', value: 'Carte' },
          { label: 'Résidence fiscale', value: 'France' },
        ]}
        points={[]}
        adviser="Julien Abadie"
        adviserId="u-julien"
        locale="fr"
      />,
    ),
  )
  return host
}

describe('PAR-24, « Envoyer au client »', () => {
  it('sends the statement’s day, the note and the language, and names the meeting', async () => {
    writeStatement('f1', 'u-julien', { stated: true, on: '25/11/2026', note: ' Prudent ' })
    const action = vi.fn(async (_state: unknown, _form: FormData) => null)
    const host = show(action)
    const terms = [...host.querySelectorAll('dt')].map((d) => d.textContent)
    expect(terms).toEqual(['Identité', 'Pièce d’identité', 'Rencontre', 'Résidence fiscale'])
    expect(
      host.textContent?.includes(
        'Original vu en rendez-vous le 25/11/2026, déclaré par Julien Abadie',
      ),
    ).toBe(true)
    const send = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Envoyer'),
    )
    await act(async () => send?.click())
    const data = action.mock.calls.at(-1)?.[1] as FormData | undefined
    expect(data?.get('metInPersonOn')).toBe('2026-11-25')
    expect(data?.get('note')).toBe('Prudent')
    expect(data?.get('locale')).toBe('fr')
  })

  it('sends no statement when none was made, and holds a day that cannot be', async () => {
    const action = vi.fn(async (_state: unknown, _form: FormData) => null)
    let host = show(action)
    const click = async () => {
      const send = [...host.querySelectorAll('button')].find((b) =>
        b.textContent?.includes('Envoyer'),
      )
      await act(async () => send?.click())
    }
    await click()
    expect((action.mock.calls.at(-1)?.[1] as FormData | undefined)?.has('metInPersonOn')).toBe(
      false,
    )
    act(() => root?.unmount())
    writeStatement('f1', 'u-julien', { stated: true, on: '31/11/2026', note: '' })
    host = show(action)
    expect(host.textContent?.includes('La date du rendez-vous n’est pas valide')).toBe(true)
    const before = action.mock.calls.length
    await click()
    expect(action.mock.calls.length).toBe(before)
  })

  it('says the note was refused when core turns it down', async () => {
    writeStatement('f1', 'u-julien', { stated: true, on: '25/11/2026', note: 'x' })
    const action = vi.fn(async () => ({ error: 'invalid', fields: { note: 'too_long' } }))
    const host = show(action)
    const before = host.textContent ?? ''
    const send = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Envoyer'),
    )
    await act(async () => send?.click())
    const after = host.textContent ?? ''
    const banner = 'La note pour 1vest n’a pas été acceptée'
    expect(before.includes(banner)).toBe(false)
    expect(after.includes(banner)).toBe(true)
  })
})
