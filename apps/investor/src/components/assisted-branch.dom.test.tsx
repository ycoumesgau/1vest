// INV-51 « Ce n'est pas votre situation ? » in a DOM (happy-dom), as D1 v212 draws it
// (`BrancheAssisteeDirect`; `BrancheAssistee` with her adviser): her own path first, another
// situation opens « Cette situation est prévue » and the request for that case.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BRANCH_CASES, type BranchCase } from '../lib/branch'
import { AssistedBranch } from './assisted-branch'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

const LABELS: Record<BranchCase, string> = {
  alone: 'J’investis en mon nom, seul',
  joint: 'Souscription à deux',
  minor: 'Pour un enfant mineur',
  protected_adult: 'Pour un majeur protégé',
  dismemberment: 'Démembrement',
  company: 'Au nom d’une société ou d’une holding',
  administered: 'Nominatif administré',
}
const CONTACT = {
  lead: 'Cette situation est prévue. Elle est traitée avec notre équipe.',
  message: 'Votre message (facultatif)',
  placeholder: 'Précisez votre situation',
  how: 'Comment souhaitez-vous être contactée ?',
  email: 'Par e-mail',
  phone: 'Par téléphone',
  ask: 'Demander à être contactée',
  caption: 'Votre demande est transmise à nos équipes.',
  kept: 'Votre dossier reste enregistré : rien n’est perdu.',
  sent: 'Votre demande est envoyée',
  open: 'Votre demande est en cours',
  when: 'Envoyée le {{date}} à {{time}}.',
  reaches: 'Un conseiller vous contacte',
  willReach: 'Vous serez contactée',
  by: { email: 'par e-mail', phone: 'par téléphone' },
  to: { email: ', à {{to}}.', phone: ', au {{to}}.' },
  again: 'Une nouvelle demande sera possible une fois celle-ci traitée.',
  failed: 'Échec.',
  noPhone: 'Pas de téléphone.',
}

function mount(initial: BranchCase = 'alone', adviser?: React.ReactNode) {
  const ask = vi.fn(async () => ({ ok: true as const, at: '2026-11-25T10:20:00.000Z' }))
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() =>
    root?.render(
      <AssistedBranch
        cases={BRANCH_CASES.map((c) => ({ value: c, label: LABELS[c], description: `${c}.desc` }))}
        initial={initial}
        email="i•••••@exemple.fr"
        phone="+33 6 •• •• •• 42"
        open={null}
        ask={ask}
        texts={{
          question: 'Quelle est votre situation ?',
          own: {
            title: 'C’est le parcours que vous suivez',
            body: 'Vous investissez en votre nom, seule.',
          },
          contact: CONTACT,
        }}
        back={{ href: '/souscrire/s1/fonds', label: 'Revenir à ma souscription' }}
        adviser={adviser}
        locale="fr"
      />,
    ),
  )
  return ask
}

const radio = (label: string) =>
  [...document.querySelectorAll<HTMLInputElement>('input[name="inv-branch-case"]')].find((r) =>
    r.closest('label')?.textContent?.startsWith(label),
  ) as HTMLInputElement
const box = () => document.querySelector('section.iv-box')
const button = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === text)

describe('AssistedBranch (D1 v212 BrancheAssisteeDirect)', () => {
  it('lists the seven situations in D1’s order, her own path chosen, its box (v213)', () => {
    mount()
    const labels = [
      ...document.querySelectorAll<HTMLInputElement>('input[name="inv-branch-case"]'),
    ].map((r) => r.closest('label')?.querySelector('.iv-check__label, span')?.textContent ?? '')
    expect(labels.length).toBe(7)
    expect(labels[0]?.startsWith(LABELS.alone)).toBe(true)
    expect(labels[6]?.startsWith(LABELS.administered)).toBe(true)
    expect(radio(LABELS.alone).checked).toBe(true)
    expect(box()?.getAttribute('aria-label')).toBe('C’est le parcours que vous suivez')
    expect(box()?.querySelector('a')?.getAttribute('href')).toBe('/souscrire/s1/fonds')
    expect(document.querySelector('textarea')).toBeNull()
    expect(document.querySelector('legend')?.textContent).toBe('Quelle est votre situation ?')
  })

  it('another situation opens its box: the case as an Outcome, and the request for that case', async () => {
    const ask = mount()
    act(() => radio(LABELS.joint).click())
    expect(box()?.getAttribute('aria-label')).toBe(LABELS.joint)
    expect(box()?.querySelector('.iv-outcome__title')?.textContent).toBe(LABELS.joint)
    expect(box()?.querySelector('.iv-outcome')?.textContent?.includes(CONTACT.lead)).toBe(true)
    expect(box()?.querySelector('a')?.getAttribute('href')).toBe('/souscrire/s1/fonds')
    expect(document.querySelector('textarea')?.getAttribute('placeholder')).toBe(
      'Précisez votre situation',
    )
    act(() => radio(LABELS.company).click())
    expect(box()?.querySelector('.iv-outcome__title')?.textContent).toBe(LABELS.company)
    await act(async () => button(CONTACT.ask)?.click())
    expect(ask).toHaveBeenCalledWith('company', { channel: 'email', message: '' })
    // Sent: the receipt in place of the case's Outcome, the way back kept.
    expect(box()?.querySelector('.iv-outcome__title')?.textContent).toBe(CONTACT.sent)
    expect(box()?.querySelector('a')?.getAttribute('href')).toBe('/souscrire/s1/fonds')
  })

  it('back to her own path gives back its box; the case asked for opens with it', () => {
    mount('minor')
    expect(box()?.getAttribute('aria-label')).toBe(LABELS.minor)
    act(() => radio(LABELS.alone).click())
    expect(box()?.getAttribute('aria-label')).toBe('C’est le parcours que vous suivez')
    expect(document.querySelector('textarea')).toBeNull()
  })

  it('her adviser’s card sits between the case and the message (BrancheAssistee)', () => {
    mount('joint', <p className="adviser-card">Julien Abadie</p>)
    const order = [...(box()?.children ?? [])].map((e) => e.className)
    const card = order.indexOf('adviser-card')
    expect(card > order.findIndex((c) => c.includes('iv-outcome'))).toBe(true)
    expect(card < order.findIndex((c) => c.includes('iv-textarea') || c.includes('iv-field'))).toBe(
      true,
    )
  })
})
