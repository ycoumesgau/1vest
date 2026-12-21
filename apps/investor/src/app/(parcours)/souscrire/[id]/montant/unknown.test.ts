import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// INV-52 for a class whose minimum is in units and which has no unit value yet (#617, #656; D1
// v259 `MontantMinimumParts`): the field disabled and empty, the banner in place of its help
// with whom to write to, « Continuer » locked by it; the gauge, the method and the fees hidden.
const order = vi.hoisted(() => ({ load: vi.fn() }))
vi.mock('@/lib/order', () => ({ loadOrder: order.load }))
vi.mock('@/lib/core', () => ({ api: { file: async () => null } }))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
vi.mock('../actions', () => ({
  acceptConcentration: () => undefined,
  askChange: () => undefined,
  saveAmount: () => undefined,
  saveAnswers: () => undefined,
}))
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
  usePathname: () => '/souscrire/s1/montant',
  useSearchParams: () => new URLSearchParams(),
}))

const { default: Montant } = await import('./page')

const sub = (channel: 'direct' | 'advised') => ({
  id: 's1',
  reference: 'SOUS-2026-00042',
  status: channel === 'direct' ? 'awaiting_investor' : 'draft',
  channel,
  fundId: 'f1',
  shareClassId: 'c1',
  amount: null,
  currency: 'EUR',
  entryFeeBp: null,
  answers: {},
  actions: [],
  updatedAt: '2026-12-02T10:00:00.000Z',
  kidOpenedAt: null,
  declarationsAccepted: [],
  paymentMethod: { method: 'transfer', directDebitOffered: true, threshold: 10_000_000 },
  dealing: null,
  adviser: null,
})
const fund = {
  id: 'f1',
  name: '1vest Capital Europe 3',
  legalForm: 'FCPR',
  shareClasses: [],
}
const cls = (nav: { value: string; date: string } | null) => ({
  id: 'c1',
  code: 'A',
  currency: 'EUR',
  minimumAmount: null,
  minimumUnits: 10,
  entryFeeCapBp: 400,
  entryFeeDirectBp: 400,
  ongoingCostsBp: 250,
  unitDecimals: 3,
  nav,
})
const owner = {
  id: 'h1',
  type: 'person',
  person: { civility: 'M.' },
  referent: { name: 'Julien Abadie', email: 'julien.abadie@example.test' },
  adviserFirm: { id: 'f1', name: 'Hélianthe Patrimoine' },
}
const render = async () =>
  renderToStaticMarkup(await Montant({ params: Promise.resolve({ id: 's1' }) })).replace(
    /[  ]/g,
    ' ',
  )

const amountDisabled = (html: string) =>
  (html.match(/<input[^>]*>/g) ?? []).some(
    (i) => i.includes('name="amount"') && /\sdisabled=/.test(i),
  )

beforeEach(() => order.load.mockReset())

describe('INV-52, a minimum in units with no unit value (D1 v259)', () => {
  it('disables the field, says why with « Écrire à 1vest », and locks « Continuer » on it', async () => {
    order.load.mockResolvedValue({
      sub: sub('direct'),
      fund,
      shareClass: cls(null),
      prepared: null,
      owner,
      flow: 'direct',
    })
    const html = await render()
    expect(amountDisabled(html)).toBe(true)
    // The field is tied to the banner, not only « Continuer ».
    expect(
      (html.match(/<input[^>]*>/g) ?? []).some(
        (i) => i.includes('name="amount"') && i.includes('aria-describedby="inv-amount-unknown"'),
      ),
    ).toBe(true)
    expect(html.includes('iv-banner--warning')).toBe(true)
    expect(html.includes('Cette part ne peut pas encore être souscrite')).toBe(true)
    expect(
      html.includes(
        'Son minimum est fixé en parts, 10 parts, et le fonds n’a pas encore publié de valeur de la part',
      ),
    ).toBe(true)
    // With no adviser, « Aide et contact » (INV-105).
    expect(/href="\/profil\/aide">Écrire à 1vest<\/a>/.test(html)).toBe(true)
    expect(html.includes('href="/souscrire">Voir les autres fonds</a>')).toBe(true)
    // « Continuer » locked, naming the banner; no method, no fees.
    expect(
      /<button[^>]*aria-disabled="true"[^>]*aria-describedby="inv-amount-unknown"/.test(html),
    ).toBe(true)
    expect(html.includes('Mode de règlement')).toBe(false)
    expect(html.includes('id="cap-frais"')).toBe(false)
  })

  it('names her adviser on an advised order', async () => {
    order.load.mockResolvedValue({
      sub: sub('advised'),
      fund,
      shareClass: cls(null),
      prepared: null,
      owner,
      flow: 'retour',
    })
    const html = await render()
    // « Écrire à mon conseiller » (D1 suite v66, #1258), no longer a `mailto:`.
    expect(
      html.includes(
        'href="/profil/conseiller/ecrire?sujet=subscription&amp;souscription=s1">Écrire à Julien Abadie</a>',
      ),
    ).toBe(true)
    expect(html.includes('mailto:')).toBe(false)
  })

  it('is the field as usual once the class has a value', async () => {
    order.load.mockResolvedValue({
      sub: sub('direct'),
      fund,
      shareClass: cls({ value: '150.000000', date: '2026-11-13' }),
      prepared: null,
      owner,
      flow: 'direct',
    })
    const html = await render()
    expect(html.includes('Cette part ne peut pas encore être souscrite')).toBe(false)
    expect(amountDisabled(html)).toBe(false)
  })
})
