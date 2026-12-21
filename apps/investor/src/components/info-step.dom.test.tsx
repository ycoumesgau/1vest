// INV-50's card while 1vest reviews the file (D1 suite v12 `DossierRevueAppels`, #963): no
// « Tout est exact », no « Modifier une information », the hourglass sentence and its one link,
// and « Continuer » free with nothing confirmed here.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

const { InfoStep } = await import('./info-step')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const TEXTS = {
  back: 'Retour',
  next: 'Continuer',
  later: 'Reprendre plus tard',
  mobile: 'Continuer sur mobile',
  failed: 'Votre confirmation n’a pas été enregistrée.',
} as never

function mount(
  held: { text: string; write: React.ReactNode } | null,
  editHref: string | null = '/profil',
) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <InfoStep
        steps={[]}
        texts={TEXTS}
        title="Vos informations sont-elles à jour ?"
        by={null}
        card={{
          title: 'Vos informations',
          status: { tone: 'warning', label: 'À confirmer' },
          items: [{ label: 'Identité', value: 'Madame Camille VASSEUR' }],
        }}
        confirmed={false}
        confirm={vi.fn()}
        held={held}
        next="/souscrire/s-1/fonds"
        editHref={editHref}
        editLabel="Modifier une information"
        after={null}
        locale="fr"
      />,
    ),
  )
  return host
}

const buttons = (host: HTMLElement) =>
  [...host.querySelectorAll('button, a')].map((b) => b.textContent?.trim() ?? '')

describe('InfoStep while the file is in review (#963)', () => {
  it('offers neither « Tout est exact » nor « Modifier une information »; one link, and it goes on', () => {
    const host = mount({
      text: 'Votre dossier est en revue chez 1vest depuis le 01/12/2026.',
      write: <a href="/profil/aide?sujet=investor_file">Écrire à 1vest</a>,
    })
    const names = buttons(host)
    expect(names.includes('Tout est exact')).toBe(false)
    expect(names.includes('Modifier une information')).toBe(false)
    expect(host.querySelector('.iv-confirm__done')?.textContent).toBe(
      'Votre dossier est en revue chez 1vest depuis le 01/12/2026.',
    )
    expect(host.querySelector('.iv-confirm__done .iv-i')?.getAttribute('style')).toContain(
      'hourglass',
    )
    expect(
      host.querySelector('.iv-box__foot a[href="/profil/aide?sujet=investor_file"]') !== null,
    ).toBe(true)
    // « Continuer » is not held: nothing to confirm while 1vest reviews it.
    const next = [...host.querySelectorAll('a, button')].find(
      (b) => b.textContent?.trim() === 'Continuer',
    )
    expect(next !== undefined).toBe(true)
    expect(next?.hasAttribute('disabled') || next?.getAttribute('aria-disabled') === 'true').toBe(
      false,
    )
  })

  it('not held: « Tout est exact » and « Modifier une information », « Continuer » waits', () => {
    const host = mount(null)
    const names = buttons(host)
    expect(names.includes('Tout est exact')).toBe(true)
    expect(names.includes('Modifier une information')).toBe(true)
    const next = [...host.querySelectorAll('a, button')].find(
      (b) => b.textContent?.trim() === 'Continuer',
    )
    expect(next?.hasAttribute('disabled') || next?.getAttribute('aria-disabled') === 'true').toBe(
      true,
    )
  })

  it('a file that no longer changes: no « Modifier une information » (#981)', () => {
    const host = mount(null, null)
    expect(buttons(host).includes('Modifier une information')).toBe(false)
    expect(buttons(host).includes('Tout est exact')).toBe(true)
  })
})
