// @vitest-environment happy-dom
// PAR-20-relation (D2 v123): the invitation form, then the states after it.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

const { RelationFollowUp, RelationInvite } = await import('./relation')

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
function show(node: ReactNode) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
  return host
}

const action = vi.fn(async () => null)
const base = {
  requestId: 'r1',
  name: 'Inès Kervella',
  female: true,
  email: 'ines.kervella@example.test',
  locale: 'fr' as const,
}
const follow = { ...base, act: action, invitationId: 'i1', holderId: 'h1', answeredAt: null }
const labels = (host: HTMLElement) =>
  [...host.querySelectorAll('button, a')].map((b) => b.textContent?.trim())

describe('PAR-20-relation, the invitation', () => {
  it('shows her address, the referent, the proposed message, and writes to her first', () => {
    const host = show(
      <RelationInvite
        {...base}
        action={action}
        referent={{ id: 'u1', label: 'Benoît Lormel (vous)' }}
        message="Bonjour Madame Kervella"
      />,
    )
    expect(host.textContent?.includes('Inviter Inès Kervella dans votre cabinet')).toBe(true)
    expect(host.textContent?.includes('Benoît Lormel (vous)')).toBe(true)
    expect(host.querySelector('textarea')?.value).toBe('Bonjour Madame Kervella')
    expect(host.querySelector('label')?.textContent).toBe('Message à la cliente')
    expect(host.querySelector('a')?.getAttribute('href')).toBe('mailto:ines.kervella@example.test')
    expect((host.querySelector('input[name=referent]') as HTMLInputElement).value).toBe('u1')
  })
})

describe('PAR-20-relation, a message core refuses (rule 9)', () => {
  it('asks to remove an amount, units or a fund name', async () => {
    const refuse = vi.fn(async () => ({ fields: { message: 'names_a_fund' } }))
    const host = show(
      <RelationInvite
        {...base}
        action={refuse}
        referent={{ id: 'u1', label: 'Benoît Lormel (vous)' }}
        message="Bonjour, VCE 3"
      />,
    )
    await act(async () => host.querySelector<HTMLButtonElement>('button[type=submit]')?.click())
    await act(async () => {})
    expect(
      host.textContent?.includes(
        'Retirez du message tout montant, nombre de parts ou nom de fonds.',
      ),
    ).toBe(true)
  })
})

describe('PAR-20-relation, after it', () => {
  it('awaits her answer: resend or revoke', () => {
    const host = show(<RelationFollowUp {...follow} state="invited" />)
    expect(host.textContent?.includes('Invitation envoyée')).toBe(true)
    expect(labels(host)).toEqual(['Renvoyer l’invitation', 'Annuler l’invitation'])
    // D2 v124: she chooses, on accepting, whether to show her own subscriptions; off by default.
    expect(host.textContent?.includes('ce choix est désactivé par défaut')).toBe(true)
  })

  it('opens her page once she accepted', () => {
    const host = show(
      <RelationFollowUp
        {...follow}
        state="accepted"
        answeredAt={{ date: '13/11/2026', time: '18:04' }}
      />,
    )
    expect(
      host.textContent?.includes('Elle a accepté votre invitation le 13/11/2026 à 18:04'),
    ).toBe(true)
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/clients/h1')
    expect(
      host.textContent?.includes('Ses souscriptions faites seule ne vous sont pas montrées'),
    ).toBe(true)
  })

  it('says she declined, with nothing to do', () => {
    const host = show(
      <RelationFollowUp
        {...follow}
        state="declined"
        answeredAt={{ date: '14/11/2026', time: '' }}
      />,
    )
    expect(host.textContent?.includes('Inès Kervella a décliné votre invitation')).toBe(true)
    expect(labels(host)).toEqual([])
  })

  it('offers to resend an expired invitation, or to write', () => {
    const host = show(<RelationFollowUp {...follow} state="expired" />)
    expect(labels(host)).toEqual(['Renvoyer l’invitation', 'Lui écrire'])
  })
})
