// @vitest-environment happy-dom
// PAR-22 « Nouveau client » (D2 v118): the client's mobile is the kit's PhoneField (D0 v114, #620)
// and the form posts the number as `core` takes it, « + », the country's code, the digits.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NewClientState } from '../app/(parcours)/clients/actions'

const { NewClientForm } = await import('./new-client')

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

function mount(
  action: (state: NewClientState, form: FormData) => Promise<NewClientState>,
  back: { part: string | null; label: string | null } | null = null,
) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() =>
    root?.render(
      <NewClientForm
        action={action}
        referents={[{ id: 'u1', name: 'Julien Fabre' }]}
        me={{ id: 'u1', name: 'Julien Fabre' }}
        firm={{ id: 'f1', name: 'Cabinet Hélianthe' }}
        back={back}
        locale="fr"
      />,
    ),
  )
}
const tel = () => document.querySelector('input[type="tel"]') as HTMLInputElement
const type = (value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(tel(), value)
    tel().dispatchEvent(new Event('input', { bubbles: true }))
  })
async function submit() {
  await act(async () => {
    ;(document.querySelector('button[type="submit"]') as HTMLButtonElement).click()
  })
  await act(async () => undefined)
}

describe('PAR-22, the client’s mobile', () => {
  it('is a PhoneField on France, and posts the number for core under its name', async () => {
    const action = vi.fn(async () => null)
    mount(action)
    expect(document.querySelector('.iv-phonefield')).not.toBeNull()
    expect(document.querySelector('.iv-phonefield__code')?.textContent).toBe('+33')
    // The adviser types someone else's number: no autofill of her own.
    expect(tel().getAttribute('autocomplete')).toBe('off')
    type('06 00 00 00 42')
    await submit()
    const form = (action.mock.calls[0] as unknown as [NewClientState, FormData])[1]
    expect(form.get('mobilePhone')).toBe('+33600000042')
  })

  it('takes a number written with another country’s code, and posts that country’s', async () => {
    const action = vi.fn(async () => null)
    mount(action)
    type('+32 475 12 34 56')
    await submit()
    const form = (action.mock.calls[0] as unknown as [NewClientState, FormData])[1]
    expect(form.get('mobilePhone')).toBe('+32475123456')
    expect(tel().value).toBe('475 12 34 56')
  })

  it('shows what `core` refused under the field', async () => {
    mount(async () => ({ fields: { mobilePhone: 'international_format' } }))
    await submit()
    expect(document.body.textContent).toContain('Saisissez un numéro de mobile valide')
  })
})

describe('PAR-22 opened from a new subscription (D2 v211 PAR-31-revue 5)', () => {
  const words = () => (document.body.textContent ?? '').replace(/\s/g, ' ')

  it('says the way back, offers to go back without a client, and names the button so', async () => {
    let sent: FormData | null = null
    mount(
      async (_, form) => {
        sent = form
        return null
      },
      { part: 'p1', label: '1vest Capital Europe 3, part A' },
    )
    expect(words()).toContain(
      'Une fois le client créé, vous revenez à la nouvelle souscription à 1vest Capital Europe 3, part A.',
    )
    const link = [...document.querySelectorAll('a')].find((a) =>
      a.textContent?.includes('Revenir sans créer de client'),
    )
    expect(link?.getAttribute('href')).toBe('/souscriptions/nouvelle?part=p1')
    expect(words()).toContain('Créer le client et revenir à la souscription')
    type('06 12 34 56 78')
    await submit()
    expect((sent as FormData | null)?.get('back')).toBe('1')
    expect((sent as FormData | null)?.get('part')).toBe('p1')
  })

  it('says nothing of a subscription when opened otherwise', () => {
    mount(async () => null)
    expect(words().includes('revenez à la nouvelle souscription')).toBe(false)
    expect(document.querySelector('input[name="back"]') === null).toBe(true)
  })
})
