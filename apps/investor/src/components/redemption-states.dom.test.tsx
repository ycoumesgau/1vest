// INV-26's states D1 v250 and v251 draw (#589): the code's refusals and the note before it
// (`RachatCodeEtats`, `RachatConfirmerAvantCode`), a request by amount (`RachatRecueDirecte`),
// and the request once ended (`RachatTermineeEtats`).
import { keys, t } from '@1vest/i18n'
import type { RedemptionDetail } from '@1vest/portal/redemptions/server'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { scaledText } from '@/lib/redemption'
import { texts } from '@/lib/text'
import { ConfirmPrepared } from './redemption'
import { redemptionEnded } from './redemption-ended'
import { RedemptionKnow } from './redemption-know'
import { requestRows } from './redemption-rows'
import { RedemptionSide } from './redemption-side'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
const askCode = vi.hoisted(() => vi.fn())
const confirm = vi.hoisted(() => vi.fn())
vi.mock('@/lib/redemption-actions', () => ({
  askRedemptionCode: askCode,
  confirmRedemption: confirm,
  askRedemption: vi.fn(),
  cancelRedemption: vi.fn(),
}))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  askCode.mockReset()
  confirm.mockReset()
})

const x = texts('fr')
const TEXTS = Object.fromEntries(
  keys.filter((k) => k.startsWith('inv.rach.')).map((k) => [k, t(k, 'fr')]),
)
const text = () => (document.body.textContent ?? '').replace(/\s/g, ' ')
const mount = (node: ReactNode) => {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === label)
const click = (label: string) => act(async () => button(label)?.click())
const typeCode = (code: string) =>
  act(() => {
    const first = document.querySelector('.iv-otp input') as HTMLInputElement
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(first, code)
    first.dispatchEvent(new Event('input', { bubbles: true }))
  })

const prepared = () =>
  mount(
    <ConfirmPrepared
      requestId="r-1"
      holderId="h-1"
      texts={TEXTS}
      locale="fr"
      deadline="Pour la centralisation du jeudi 31/12/2026, confirmez avant le lundi 30/11/2026 au soir."
      writeHref="/profil/conseiller"
      adviser="Julien Abadie"
      mask="c•••••@exemple.fr"
    />,
  )

describe('INV-26, the code (D1 v250 `RachatCodeEtats`, `RachatConfirmerAvantCode`)', () => {
  it('says where the code goes before it is sent, never sending one on opening', () => {
    prepared()
    expect(askCode.mock.calls.length).toBe(0)
    expect(
      text().includes(
        'Le code part à c•••••@exemple.fr quand vous le demandez. Il est valable 10 minutes.',
      ),
    ).toBe(true)
  })

  it('after three wrong codes, a banner asks for a new one and the confirmation is locked', async () => {
    askCode.mockResolvedValue({ ok: true, value: { to: 'c•••@exemple.fr' } })
    confirm.mockResolvedValue({ ok: false, status: 400, fields: { code: 'invalid' } })
    prepared()
    await click('Recevoir le code par e-mail')
    expect(text().includes('Le code part à')).toBe(false)
    for (const n of [2, 1]) {
      await typeCode('123456')
      await click('Confirmer ma demande')
      const left = n === 1 ? 'Il vous reste 1 essai.' : `Il vous reste ${n} essais.`
      expect(text().includes(`Code incorrect. ${left}`)).toBe(true)
    }
    await typeCode('123456')
    await click('Confirmer ma demande')
    const banner = document.querySelector('.iv-banner')
    expect(banner?.className.includes('iv-banner--warning')).toBe(true)
    expect(banner?.textContent?.replace(/\s/g, ' ')).toBe(
      'Trois codes incorrectsVotre demande n’est pas partie. Demandez un nouveau code pour la confirmer.Recevoir un nouveau code',
    )
    const locked = button('Confirmer ma demande')
    expect(locked?.disabled === true || locked?.getAttribute('aria-disabled') === 'true').toBe(true)
    await click('Recevoir un nouveau code')
    expect(askCode.mock.calls.length).toBe(2)
    expect(document.querySelector('.iv-banner')).toBe(null)
  })

  it('says a code is no longer valid, and keeps the request when too many codes were asked', async () => {
    askCode.mockResolvedValueOnce({ ok: true, value: { to: 'c•••@exemple.fr' } })
    confirm.mockResolvedValue({ ok: false, status: 400, fields: { code: 'expired' } })
    prepared()
    await click('Recevoir le code par e-mail')
    await typeCode('123456')
    await click('Confirmer ma demande')
    expect(document.querySelector('.iv-banner')?.textContent?.replace(/\s/g, ' ')).toBe(
      'Ce code n’est plus valableUn code est valable 10 minutes. Votre demande n’est pas partie.Recevoir un nouveau code',
    )
    askCode.mockResolvedValueOnce({ ok: false, status: 429 })
    await click('Recevoir un nouveau code')
    expect(
      text().includes(
        'Trop de codes demandésPour protéger votre compte, un nouveau code pourra vous être envoyé dans une heure. Votre demande reste saisie.',
      ),
    ).toBe(true)
    // The banner alone: no code to type, nothing to confirm (D1 v250 `RachatCodeEtats`).
    expect(button('Confirmer ma demande')).toBe(undefined)
    expect(text().includes('Ce code n’est plus valable')).toBe(false)
  })
})

const detail = (over: Partial<RedemptionDetail>): RedemptionDetail =>
  ({
    id: 'r-1',
    reference: 'RACH-2026-00007',
    status: 'requested',
    kind: 'units',
    allUnits: false,
    unitsScaled: 50_000,
    amount: null,
    currency: 'EUR',
    requestedAt: '2026-11-26T10:02:00.000Z',
    confirmedAt: '2026-11-27T17:42:00.000Z',
    cancelledAt: null,
    executedAt: null,
    servedScaled: null,
    paidAmount: null,
    holder: { id: 'h-1', name: 'Camille Vasseur' },
    preparedBy: null,
    fund: { id: 'f', name: '1vest Capital Europe 3', shortName: 'VCE 3' },
    shareClass: { id: 'c', code: 'A', isin: null, unitDecimals: 3 },
    position: { heldScaled: 331_000, value: 5_246_681 },
    nav: { date: '2026-11-13', value: '158.510000' },
    estimate: null,
    dates: { lastDay: '2026-11-30', centralisation: '2026-12-31', cutOffAt: '' },
    execution: null,
    outcome: null,
    capped: false,
    cancellable: false,
    editable: false,
    codeTo: null,
    updatedAt: '2026-11-27T17:42:00.000Z',
    account: { iban: 'FR760000DEMO000000000000017', ibanEnd: '017' },
    ...over,
  }) as RedemptionDetail
const units = (scaled: number) => scaledText(scaled, 3, x)
const rows = (r: RedemptionDetail, rounding: 'down' | 'up' | 'nearest' = 'down') => {
  mount(
    <dl>
      {requestRows(r, x, units, rounding).map((row) => (
        <div key={row.key}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>,
  )
  return [...document.querySelectorAll('dl > div')].map((d) =>
    (d.textContent ?? '').replace(/\s/g, ' '),
  )
}

describe('INV-26, a request by amount (D1 v251 `RachatRecueDirecte`)', () => {
  it('carries the amount asked; its units are an estimate, with no « Montant estimé »', () => {
    const said = rows(
      detail({
        kind: 'amount',
        amount: 800_000,
        unitsScaled: null,
        estimate: { unitsScaled: 50_470, amount: 800_000 },
      }),
    )
    expect(said).toEqual([
      'Fonds et part1vest Capital Europe 3, part A',
      'Montant demandé8 000,00 €Le montant versé peut être un peu inférieur, au millième de part près.',
      'Parts estiméesEnviron 50,47 parts sur 331EstimationÀ 158,51 €, la dernière valeur de la part (13/11/2026). Le nombre exact est fixé à l’exécution, à la valeur de la part qui suit la centralisation, arrondi au millième de part inférieur.',
    ])
  })

  it('names the fund’s rounding when it is not down', () => {
    const said = rows(
      detail({
        kind: 'amount',
        amount: 800_000,
        unitsScaled: null,
        estimate: { unitsScaled: 50_471, amount: 800_016 },
      }),
      'up',
    )
    expect(said[1]?.endsWith('un peu supérieur, au millième de part près.')).toBe(true)
    expect(said[2]?.endsWith('arrondi au millième de part supérieur.')).toBe(true)
  })

  it('keeps « Parts à racheter » and « Montant estimé » for units asked', () => {
    const said = rows(detail({ estimate: { unitsScaled: 50_000, amount: 792_550 } }))
    expect(said.map((s) => s.split(/\d/)[0])).toEqual([
      'Fonds et part',
      'Parts à racheter',
      'Montant estimé',
    ])
  })
})

const ended = (
  over: Partial<RedemptionDetail>,
  capBp: number | null = 500,
  today = '2027-01-10',
) => {
  // Noon in Paris on that day, or the instant given.
  const now = new Date(today.includes('T') ? today : `${today}T11:00:00Z`)
  const { banner, title, main } = redemptionEnded({
    r: detail(over),
    x,
    units,
    capBp,
    againHref: '/portefeuille/p-1/rachat',
    now,
  })
  mount(
    <>
      {banner}
      <h1>{title}</h1>
      {main}
    </>,
  )
  return {
    banner: (document.querySelector('.iv-banner')?.textContent ?? '').replace(/\s/g, ' '),
    title: document.querySelector('h1')?.textContent,
    steps: [...document.querySelectorAll('.iv-tl')].map((s) =>
      (s.textContent ?? '').replace(/\s/g, ' '),
    ),
    rows: [...document.querySelectorAll('.iv-kv dt')].map((dt) =>
      `${dt.textContent}=${dt.nextElementSibling?.textContent ?? ''}`.replace(/\s/g, ' '),
    ),
    again: document.querySelector('a.iv-button')?.getAttribute('href') ?? null,
    againLabel: document.querySelector('a.iv-button')?.textContent ?? null,
  }
}
const EXECUTION = {
  executedAt: '2027-01-08T09:00:00.000Z',
  execution: {
    navDate: '2026-12-31',
    navValue: '160.120000',
    paymentBy: '2027-01-31',
    paidAt: null as string | null,
    example: true,
  },
}

describe('INV-26, the request once ended (D1 v250 and v255 `RachatTermineeEtats`, v260)', () => {
  it('executed: its units, the unit value marked as an example, the amount to pay, then paid', () => {
    const page = ended({
      status: 'executed',
      servedScaled: 50_000,
      paidAmount: 800_600,
      position: { heldScaled: 281_000, value: null },
      ...EXECUTION,
    })
    expect(page.title).toBe('Votre rachat est exécuté.')
    expect(page.steps.map((s) => s.replace(/^Terminé : /, ''))).toEqual([
      'Demande reçueDemandée par vous le 27/11/2026 à 18:42, avec un code reçu par e-mail.',
      'CentraliséeLe 31/12/2026 à 17 h.',
      'ExécutéLe 08/01/2027, à la valeur de la part du 31/12/2026.',
      // D1 v255: not paid yet, a fourth step, current.
      'En cours : Paiement en coursAu plus tard le 31/01/2027, sur votre compte.',
    ])
    expect(page.rows).toEqual([
      'Parts rachetées=50 parts sur 331',
      'Valeur de la part=160,12 € au 31/12/2026 Exemple de démonstration',
      'Montant à verser=8 006,00 €Sur FR76 0000 DEMO 0000 0000 0000 017, au plus tard le 31/01/2027',
      'Parts restantes=281',
    ])
    expect(page.again).toBe(null)
    expect(page.banner).toBe('')
    // Once BO-80 sent its payment, the day it was sent (D1 v250: « Sur FR76 … le 20/01/2027 »).
    act(() => root?.unmount())
    const sent = ended({
      status: 'executed',
      servedScaled: 50_000,
      paidAmount: 800_600,
      position: { heldScaled: 281_000, value: null },
      ...EXECUTION,
      execution: { ...EXECUTION.execution, paidAt: '2027-01-20T09:00:00.000Z' },
      preparedBy: { userId: 'u', name: 'Julien Abadie', firmId: 'f', firmName: 'Hélianthe' },
      requestedAt: '2026-11-26T10:00:00.000Z',
    })
    // Prepared by her adviser: once ended, only her confirmation (D1 v250).
    expect(sent.steps[0]?.replace(/^Terminé : /, '')).toBe(
      'Demande reçueConfirmée par vous le 27/11/2026 à 18:42, avec un code reçu par e-mail.',
    )
    expect(sent.rows[2]).toBe(
      'Montant versé=8 006,00 €Sur FR76 0000 DEMO 0000 0000 0000 017 le 20/01/2027',
    )
    // D1 v255: paid, the title says so and the fourth step is done.
    expect(sent.title).toBe('Votre rachat est exécuté et versé.')
    expect(sent.steps.at(-1)).toBe('Terminé : VerséLe 20/01/2027, sur votre compte.')
  })

  it('executed in part under the cap: served of asked, the cap, and « Refaire une demande »', () => {
    const page = ended({
      status: 'partly_executed',
      servedScaled: 30_000,
      paidAmount: 480_360,
      position: { heldScaled: 301_000, value: null },
      outcome: { reason: 'cap', capRatioBp: 6_000, capReason: null },
      ...EXECUTION,
    })
    expect(page.title).toBe('Votre rachat est exécuté en partie.')
    // D1 v260: the same path as a full execution, « Paiement en cours » until paid.
    expect(page.steps.slice(-2)).toEqual([
      'Terminé : Exécuté en partieLe 08/01/2027, à la valeur de la part du 31/12/2026.',
      'En cours : Paiement en coursAu plus tard le 31/01/2027, sur votre compte.',
    ])
    expect(page.rows).toEqual([
      'Parts demandées=50',
      'Parts rachetées=30 sur 50Ce trimestre, les rachats ont été limités à 5 % de l’actif du fonds : chaque demande a été servie en proportion.',
      'Montant à verser=4 803,60 € Exemple de démonstrationSur FR76 0000 DEMO 0000 0000 0000 017, au plus tard le 31/01/2027',
      'Parts restantes=301',
    ])
    expect(
      text().includes(
        'Les 20 parts non servies ne sont pas reportées. Vous pouvez refaire une demande pour la prochaine centralisation.',
      ),
    ).toBe(true)
    expect([page.againLabel, page.again]).toEqual([
      'Refaire une demande',
      '/portefeuille/p-1/rachat',
    ])
  })

  it('executed in part and paid: the title, « Versé », « Montant versé » (D1 v260)', () => {
    const page = ended({
      status: 'partly_executed',
      servedScaled: 30_000,
      paidAmount: 480_360,
      position: { heldScaled: 301_000, value: null },
      outcome: { reason: 'cap', capRatioBp: 6_000, capReason: null },
      ...EXECUTION,
      execution: { ...EXECUTION.execution, paidAt: '2027-01-20T09:00:00.000Z' },
    })
    expect(page.title).toBe('Votre rachat est exécuté en partie et versé.')
    expect(page.steps.at(-1)).toBe('Terminé : VerséLe 20/01/2027, sur votre compte.')
    expect(page.rows[2]).toBe(
      'Montant versé=4 803,60 € Exemple de démonstrationSur FR76 0000 DEMO 0000 0000 0000 017 le 20/01/2027',
    )
  })

  it('the day after its deadline with nothing sent: « Paiement en retard » and its banner (D1 v260)', () => {
    const executed = {
      status: 'executed' as const,
      servedScaled: 50_000,
      paidAmount: 800_600,
      position: { heldScaled: 281_000, value: null },
      ...EXECUTION,
    }
    // On its last day, still « Paiement en cours ».
    const onTime = ended(executed, 500, '2027-01-31')
    expect([onTime.banner, onTime.steps.at(-1)]).toEqual([
      '',
      'En cours : Paiement en coursAu plus tard le 31/01/2027, sur votre compte.',
    ])
    act(() => root?.unmount())
    // 23:30 UTC on 31/01 is already 01/02 in Paris: late.
    expect(ended(executed, 500, '2027-01-31T23:30:00Z').steps.at(-1)?.includes('en retard')).toBe(
      true,
    )
    act(() => root?.unmount())
    const page = ended(executed, 500, '2027-02-03')
    expect(page.title).toBe('Votre rachat est exécuté.')
    expect(page.banner).toBe(
      'Le versement est en retardIl devait arriver sur votre compte au plus tard le 31/01/2027. S’il n’y est toujours pas, écrivez-nous : votre contact chez 1vest vérifie le paiement.',
    )
    // « écrivez-nous » opens « Aide et contact » (INV-105), not the profile.
    expect(
      [...document.querySelectorAll('a.iv-link')]
        .filter((l) => l.textContent === 'écrivez-nous')
        .map((l) => l.getAttribute('href')),
    ).toEqual(['/profil/aide'])
    expect(page.steps.at(-1)).toBe(
      'En cours : Paiement en retardPrévu au plus tard le 31/01/2027, pas encore versé.',
    )
    expect(page.rows[2]).toBe(
      'Montant à verser=8 006,00 €Sur FR76 0000 DEMO 0000 0000 0000 017, prévu au plus tard le 31/01/2027',
    )
    act(() => root?.unmount())
    // Sent late: no banner any more, « Versé ».
    const sent = ended(
      { ...executed, execution: { ...EXECUTION.execution, paidAt: '2027-02-04T09:00:00.000Z' } },
      500,
      '2027-02-05',
    )
    expect([sent.banner, sent.steps.at(-1)]).toEqual([
      '',
      'Terminé : VerséLe 04/02/2027, sur votre compte.',
    ])
    act(() => root?.unmount())
    // Executed in part, the same path (D1 v260).
    const partly = ended(
      {
        ...executed,
        status: 'partly_executed',
        servedScaled: 30_000,
        paidAmount: 480_360,
        outcome: { reason: 'cap', capRatioBp: 6_000, capReason: null },
      },
      500,
      '2027-02-03',
    )
    expect([partly.title, partly.banner.startsWith('Le versement est en retard')]).toEqual([
      'Votre rachat est exécuté en partie.',
      true,
    ])
    expect(partly.steps.at(-1)).toBe(
      'En cours : Paiement en retardPrévu au plus tard le 31/01/2027, pas encore versé.',
    )
  })

  it('not executed: the step refused, the reason, nothing redeemed, and where to write', () => {
    const page = ended({
      status: 'not_executed',
      servedScaled: 0,
      executedAt: '2027-01-08T09:00:00.000Z',
      outcome: { reason: 'units_held', capRatioBp: null, capReason: null },
    })
    expect(page.title).toBe('Votre demande n’a pas été exécutée.')
    expect(document.querySelectorAll('.iv-tl--refused').length).toBe(1)
    expect(page.steps.at(-1)?.endsWith('Non exécutéeLe 31/12/2026.')).toBe(true)
    expect(page.rows).toEqual([
      'Parts demandées=50 sur 331',
      'Motif donné par 1vest=Aucune des parts demandées n’était disponible à la date de la centralisation.',
      'Parts restantes=331, rien n’a été racheté',
    ])
    expect(
      text().includes('Vous pouvez refaire une demande une fois le motif levé, ou écrivez-nous.'),
    ).toBe(true)
    expect(
      [...document.querySelectorAll('a.iv-link')]
        .filter((l) => l.textContent === 'écrivez-nous')
        .map((l) => l.getAttribute('href')),
    ).toEqual(['/profil/aide'])
    expect(page.again).toBe(null)
  })

  it('cancelled by her: when, nothing redeemed, and « Faire une nouvelle demande »', () => {
    const page = ended({ status: 'cancelled', cancelledAt: '2026-11-28T08:15:00.000Z' })
    expect(page.title).toBe('Vous avez annulé votre demande.')
    expect(
      page.steps
        .at(-1)
        ?.endsWith('Annulée par vousLe 28/11/2026 à 09:15, avant la centralisation.'),
    ).toBe(true)
    expect(page.rows).toEqual([
      'Parts demandées=50 sur 331',
      'Parts restantes=331, rien n’a été racheté',
    ])
    expect(page.againLabel).toBe('Faire une nouvelle demande')
  })

  it('« Documents de cette demande » holds its notice once executed, whole or in part (D1 v283)', () => {
    const docs = () => ({
      heading: document.querySelector('#h-rach-docs')?.textContent ?? null,
      opens: document.querySelector('a[href="/documents/d-1"]') !== null,
    })
    const notice = { id: 'd-1', issuedAt: '2027-01-08T09:00:00.000Z' }
    const whole = {
      // Prepared by her adviser, confirmed by her (D1 v283's data).
      preparedBy: { userId: 'u', name: 'Julien Abadie', firmId: 'f', firmName: 'Hélianthe' },
      requestedAt: '2026-11-26T10:00:00.000Z',
      status: 'executed' as const,
      servedScaled: 50_000,
      paidAmount: 800_600,
      position: { heldScaled: 281_000, value: null },
      ...EXECUTION,
    }
    ended({ ...whole, notice })
    expect(docs().heading).toBe('Documents de cette demande')
    expect(text().includes('Avis d’opéré, rachat du 31/12/2026')).toBe(true)
    expect(text().includes('Établi le 08/01/2027')).toBe(true)
    expect(docs().opens).toBe(true)
    act(() => root?.unmount())
    ended({
      ...whole,
      status: 'partly_executed',
      servedScaled: 30_000,
      paidAmount: 480_360,
      position: { heldScaled: 301_000, value: null },
      outcome: { reason: 'cap', capRatioBp: 6000, capReason: null },
      notice,
    })
    expect(docs().heading).toBe('Documents de cette demande')
    act(() => root?.unmount())
    // Not filed (no notice yet), not executed, cancelled: no section.
    ended(whole)
    expect(docs().heading).toBe(null)
    act(() => root?.unmount())
    ended({ status: 'cancelled', cancelledAt: '2026-11-28T08:15:00.000Z', notice })
    expect(docs().heading).toBe(null)
  })
})

describe('INV-26, the right column (D1 v255 `RachatTermineeEtats`, point 2)', () => {
  const side = (status: string, example: boolean) => {
    mount(
      <RedemptionSide
        x={x}
        heldScaled={281_000}
        unitDecimals={3}
        nav={{ date: '2026-12-31', value: '160.120000', example }}
        value={4_499_372}
        currency="EUR"
        dates={{ lastDay: '2026-11-30', centralisation: '2026-12-31', cutOffAt: '' }}
        account={{ iban: null, ibanEnd: '017' }}
        status={status}
      />,
    )
    return {
      headings: [...document.querySelectorAll('h2')].map((h) => h.textContent),
      text: text(),
    }
  }
  it('once ended, the units at the last published value, marked, and no dates of the redemption', () => {
    for (const status of ['executed', 'partly_executed', 'not_executed', 'cancelled']) {
      const done = side(status, true)
      expect(done.headings).toEqual(['Votre position'])
      // Three rows, the example mark beside the last value, nothing else (D1 v255).
      expect(done.text).toBe(
        'Votre positionParts détenues281Dernière valeur de la part160,12 €au 31/12/2026 Exemple de démonstrationValeur de votre position44 993,72 €',
      )
      act(() => root?.unmount())
    }
    // A published value carries no mark.
    expect(side('executed', false).text.includes('Exemple de démonstration')).toBe(false)
  })
  it('before it ends, its dates beside the position, and no mark on the last value', () => {
    for (const status of ['awaiting_confirmation', 'requested', 'centralised']) {
      const open = side(status, true)
      expect(open.headings).toEqual(['Votre position', 'Les dates de votre rachat'])
      expect(open.text.includes('Exemple de démonstration')).toBe(false)
      act(() => root?.unmount())
    }
  })
})

describe('INV-26 « À savoir avant de confirmer »', () => {
  it('after a death or a disability, « écrivez-nous » opens « Aide et contact » (INV-105)', () => {
    mount(<RedemptionKnow x={x} recent={false} capBp={null} />)
    expect(
      [...document.querySelectorAll('a.iv-link')]
        .filter((l) => l.textContent === 'écrivez-nous')
        .map((l) => l.getAttribute('href')),
    ).toEqual(['/profil/aide'])
    act(() => root?.unmount())
  })
})
