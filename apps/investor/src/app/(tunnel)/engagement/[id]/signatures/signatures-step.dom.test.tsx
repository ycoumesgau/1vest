// INV-68's gestures in a DOM (happy-dom, D1 v269 `SignaturesEntite`): every document read, the
// code asked and typed, the commitment signed, then the same page is read again (its signed
// state); a signature refused is said, never hidden.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Done } from './actions'
import { SignaturesStep, type Signing } from './signatures-step'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
vi.mock('./actions', () => ({}))
vi.mock('@/lib/download', () => ({ downloadUrl: vi.fn() }))
vi.mock('@/components/pdf-pages', () => ({
  fileOf: (id: string) => `/documents/${id}/fichier`,
  usePdf: () => ({ pdf: null, state: 'loading', retry: vi.fn(), fail: vi.fn() }),
  PdfPage: () => null,
}))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  push.mockReset()
  document.body.innerHTML = ''
})

const texts = new Proxy({} as Record<string, string>, { get: (_, key: string) => key })
const read = (key: string) => ({
  key,
  version: 'v1',
  documentId: key === 'subscription_form' ? null : `d-${key}`,
  title: key,
  pages: 9,
  page: 9,
  read: { date: '16/12/2026', time: '09:58' },
  meta: 'PDF · 9 pages',
})
const signing = (sign: (code: string) => Promise<Done>): Signing => ({
  docs: [read('kid'), read('regulation'), read('subscription_form')],
  mask: '',
  read: vi.fn(async () => ({ ok: true }) as Done),
  request: vi.fn(async () => ({ ok: true, to: 'a•••••@exemple.fr' }) as Done & { to?: string }),
  sign,
  formHref: '/engagement/s/signatures/bulletin',
  next: '/engagement/s/signatures',
  texts: {
    title: 'Récapitulatif et signatures',
    signTitle: 'Signatures du bulletin',
    warning: 'Risque',
    caption: { faceid: 'c', android: 'c' },
    hint: 'Nous l’envoyons à l’adresse de votre compte.',
    sent: 'Code envoyé à {{to}}.',
    of: '{{n}} sur {{total}}',
    unavailable: 'Indisponible',
    failed: 'La signature n’a pas pu être enregistrée.',
    code: { invalid: 'Code faux', expired: 'Expiré', attempts: 'Trois essais', short: 'Six' },
  },
})
const mount = (sign: (code: string) => Promise<Done>) => {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <SignaturesStep
        phases={[] as never}
        at={3}
        who={null}
        lead="1vest a approuvé le dossier."
        summary={null}
        signers={[
          {
            name: 'Hugues Montclar',
            meta: 'Président.',
            status: { tone: 'success', label: 'Signé' },
          },
        ]}
        rule="Signature conjointe : deux signataires requis. 1 signature sur 2."
        signing={signing(sign)}
        still={{}}
        texts={texts as never}
        locale="fr"
      />,
    ),
  )
  return host
}
const button = (host: HTMLElement, label: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(label))
const typeCode = async (host: HTMLElement) => {
  const input = host.querySelector<HTMLInputElement>('.iv-sign__code input') as HTMLInputElement
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  await act(async () => {
    set?.call(input, '123456')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('INV-68, the reader signs', () => {
  it('signs with the code, then reads the same page again', async () => {
    const sign = vi.fn(async () => ({ ok: true }) as Done)
    const host = mount(sign)
    expect(host.querySelector('.iv-sign__rule')?.textContent).toContain('1 signature sur 2')
    await act(async () => button(host, 'Recevoir le code')?.click())
    expect(host.textContent).toContain('Code envoyé à a•••••@exemple.fr.')
    await typeCode(host)
    await act(async () => button(host, 'Signer')?.click())
    expect(sign).toHaveBeenCalledWith('123456')
    expect(push).toHaveBeenCalledWith('/engagement/s/signatures')
  })

  it('says a code refused, and stays', async () => {
    const host = mount(async () => ({ ok: false, status: 400, fields: { code: 'expired' } }))
    await act(async () => button(host, 'Recevoir le code')?.click())
    await typeCode(host)
    await act(async () => button(host, 'Signer')?.click())
    expect(host.textContent).toContain('Expiré')
    expect(push).not.toHaveBeenCalled()
  })
})
