// @vitest-environment happy-dom
// PAR-52 and PAR-53 (D2 v145, states of v147): the firm's remuneration and one statement, from
// what `core`'s services read on the seed on 27/11/2026 (`remuneration.fixture.json`); an
// adviser who opens the link reads who follows it; the invoice validated in one click, or why
// not.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import fixture from './remuneration.fixture.json'

const remuneration = vi.hoisted(() => vi.fn())
const statement = vi.hoisted(() => vi.fn())
const validate = vi.hoisted(() => vi.fn())
const crumb = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/cabinet/remuneration',
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error('not found')
  },
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
const NF = 'u-nadia'
const firm = {
  team: [
    { userId: NF, name: 'Nadia Ferrand', role: 'firm_admin', me: true },
    { userId: 'u-julien', name: 'Julien Abadie', role: 'adviser', me: false },
  ],
}
vi.mock('../../../../lib/core', () => ({
  partner: {
    remuneration,
    statement,
    validateInvoice: validate,
    firm: async () => firm,
  },
}))
vi.mock('../../../../lib/session', () => ({ session: async () => ({ locale: 'fr' }) }))
vi.mock('@1vest/portal/server', () => ({
  core: { profiles: async () => ({ body: { items: [{ userId: NF, civility: 'Mme' }] } }) },
}))
vi.mock('@1vest/portal/client', () => ({
  PageTitle: () => null,
  PageCrumb: (props: unknown) => {
    crumb(props)
    return null
  },
}))

const { default: Remuneration } = await import('./page')
const { default: StatementPage } = await import('./[id]/page')
const { validateInvoice } = await import('./actions')
const { ValidateInvoice } = await import('../../../../components/validate-invoice')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.clearAllMocks()
})
function show(node: ReactNode) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
  return host
}
/** The element's text, its text nodes joined by a space, as a reader hears its parts. */
function text(el: Element | null | undefined) {
  if (!el) return undefined
  const parts: string[] = []
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  while (walk.nextNode()) parts.push(walk.currentNode.textContent ?? '')
  return parts
    .join(' ')
    .replace(/\s+/g, ' ')
    .replace(/ ([,.])/g, '$1')
    .trim()
}
const all = (host: HTMLElement, selector: string) =>
  [...host.querySelectorAll(selector)].map((el) => text(el))

describe('PAR-52 « Rémunération »', () => {
  it('shows the firm head what 1vest pays the firm', async () => {
    remuneration.mockResolvedValue({ status: 200, body: fixture.remuneration })
    const host = show(await Remuneration())
    expect(text(host.querySelector('.par-head'))).toBe(
      'Hélianthe Patrimoine · vous êtes dirigeante du cabinet.',
    )
    expect(text(host.querySelector('.iv-banner'))).toBe(
      "Le relevé du 3e trimestre 2026 est en attente de votre attestation annuelle 2026. Sa facture, émise le 15/10/2026, est aussi à valider. Préparer l'attestation",
    )
    // D2 v147 `PAR-52-etats-suite`, « d (suite) »: the banner opens PAR-62.
    expect(host.querySelector('.iv-banner__actions a')?.getAttribute('href')).toBe(
      '/attestation/2026',
    )
    // The estimate is rounded to the euro; the other figures to the cent.
    expect(all(host, '.par-pay__figures > *')).toEqual([
      'Acquis ce trimestre 1 860 € Du 01/10 au 27/11/2026, estimation',
      'Rétrocessions payées en 2026 4 797,12 € Hors taxes, relevés des 1er et 2e trimestres',
      "Frais d'entrée perçus en 2026 3 920,95 € Sur 5 souscriptions aux parts émises",
    ])
    const waiting = host.querySelector('[aria-labelledby="par-pay-waiting"]')
    expect(all(waiting as HTMLElement, '.iv-listitem__title')).toEqual([
      'Attestation annuelle à envoyer',
      'Facture à valider',
    ])
    // The attestation opens PAR-62; the invoice, its statement.
    expect([...(waiting?.querySelectorAll('a') ?? [])].map((a) => a.getAttribute('href'))).toEqual([
      '/attestation/2026',
      `/cabinet/remuneration/${fixture.q3.id}`,
    ])
    const rows = [...host.querySelectorAll('[aria-labelledby="par-pay-statements"] tbody tr')]
    expect(rows.map((r) => text(r))).toEqual([
      '3e trimestre 2026 15/10/2026 2 719,28 € En attente Attestation annuelle à envoyer',
      '2e trimestre 2026 15/07/2026 2 623,02 € Payé Le 20/08/2026',
      '1er trimestre 2026 Depuis le 15/01/2026, date de la convention 15/04/2026 2 174,10 € Payé Le 20/05/2026',
    ])
    expect(rows[0]?.querySelector('a.iv-rowlink')?.getAttribute('href')).toBe(
      `/cabinet/remuneration/${fixture.q3.id}`,
    )
  })

  it("words each class's base and the two rates beside the published one", async () => {
    remuneration.mockResolvedValue({ status: 200, body: fixture.remuneration })
    const host = show(await Remuneration())
    const rows = [...host.querySelectorAll('[aria-labelledby="par-pay-assets"] tbody tr')].map(
      (r) => [...r.querySelectorAll('td, th')].map((c) => text(c)),
    )
    expect(rows).toEqual([
      [
        'VCE 3, part A',
        'Valeur des parts, au 13/11/2026',
        '775 276,06 €',
        '45 % des frais de gestion de 1,80 % par an',
        '50 % au plus',
        '938,78 €',
      ],
      [
        'VFO 3, part A',
        'Souscriptions, pendant la période de blocage',
        '348 600,00 €',
        '36 % des frais de gestion de 2,50 % par an',
        "36 % au nominatif pur, jusqu'au 31/12/2030",
        '498,54 €',
      ],
      [
        'QFC, part A',
        'Souscriptions, nettes des rachats',
        '332 300,00 €',
        '32 % des frais de gestion de 2,50 % par an',
        "36 % au plus au nominatif pur, jusqu'au 31/12/2027",
        '422,42 €',
      ],
    ])
    const total = host.querySelector('[aria-labelledby="par-pay-assets"] tfoot th')
    expect(total?.getAttribute('colspan')).toBe('5')
    expect(text(host.querySelector('[aria-labelledby="par-pay-assets"] tfoot tr'))).toBe(
      'Total, du 01/10 au 27/11/2026 1 859,74 €',
    )
  })

  it('tells an adviser who opens the link that the firm head follows it (state 5)', async () => {
    remuneration.mockResolvedValue({ status: 403, body: { error: 'forbidden' } })
    const host = show(await Remuneration())
    expect(text(host.querySelector('.iv-empty'))).toBe(
      'Réservé au dirigeant du cabinet. La rémunération du cabinet est suivie par Nadia Ferrand. La rémunération perçue sur chaque client reste dans sa fiche.',
    )
    expect(host.querySelector('.par-pay__figures')).toBe(null)
  })

  it('says a statement held for its bank details or a suspended agreement (states 2, 3)', async () => {
    remuneration.mockResolvedValue({
      status: 200,
      body: {
        ...fixture.remuneration,
        agreement: { startsOn: '2026-01-15', status: 'suspended' },
        bankToConfirm: { changedOn: '2026-12-02' },
        statements: [],
        waiting: { attestation: null, invoices: [] },
      },
    })
    const host = show(await Remuneration())
    // D2 v147 (d): in the reasons' order, each with its action.
    expect(all(host, '.iv-banner')).toEqual([
      'Coordonnées bancaires à confirmer. Le compte à créditer a changé le 02/12/2026 ; 1vest le vérifie avant tout paiement. Voir la facturation',
      "Convention de distribution suspendue. Aucun relevé n'est payé tant qu'elle n'est pas de nouveau en vigueur. Contactez votre interlocuteur 1vest. Écrire à 1vest",
    ])
    expect(
      [...host.querySelectorAll('.iv-banner__actions a')].map((a) => a.getAttribute('href')),
    ).toEqual(['/cabinet', '/aide'])
  })

  it('says an account not yet checked when the day it changed is unknown (v147 e)', async () => {
    remuneration.mockResolvedValue({
      status: 200,
      body: { ...fixture.remuneration, bankToConfirm: { changedOn: null } },
    })
    const host = show(await Remuneration())
    expect(all(host, '.iv-banner')[1]).toBe(
      "Coordonnées bancaires à confirmer. Le compte à créditer n'est pas encore vérifié par 1vest ; aucun paiement ne part avant. Voir la facturation",
    )
  })

  it('names every reason a statement waits, one line each, and the ORIAS banner (v147 d)', async () => {
    const [q3, ...rest] = fixture.remuneration.statements
    remuneration.mockResolvedValue({
      status: 200,
      body: {
        ...fixture.remuneration,
        statements: [
          { ...q3, holdReasons: ['firm_not_registered', 'attestation_missing'] },
          ...rest,
        ],
      },
    })
    const host = show(await Remuneration())
    expect(all(host, '.iv-banner')).toEqual([
      "Le relevé du 3e trimestre 2026 est en attente de votre attestation annuelle 2026. Sa facture, émise le 15/10/2026, est aussi à valider. Préparer l'attestation",
      "Paiements suspendus : le cabinet n'est plus immatriculé à l'ORIAS. 1vest ne paie aucun relevé tant que l'immatriculation du cabinet n'est pas rétablie. Les rétrocessions continuent d'être calculées et les relevés d'être émis. Écrire à 1vest",
    ])
    const row = host.querySelector('[aria-labelledby="par-pay-statements"] tbody tr')
    expect(all(row as HTMLElement, '.par-pay__reason')).toEqual([
      'Attestation annuelle à envoyer',
      'Immatriculation du cabinet à rétablir',
    ])
  })

  it('says when the first statement comes, and that nothing earns yet (v147 a, b, c)', async () => {
    remuneration.mockResolvedValue({
      status: 200,
      body: {
        ...fixture.remuneration,
        current: { ...fixture.remuneration.current, amount: 0 },
        paidThisYear: { year: 2026, amount: 0, quarters: [] },
        entryFees: { year: 2026, amount: 0, count: 0 },
        waiting: { attestation: null, invoices: [] },
        statements: [],
        assets: [],
      },
    })
    const host = show(await Remuneration())
    expect(all(host, '.par-pay__figures > *')).toEqual([
      'Acquis ce trimestre 0 € Aucun encours rétrocédé depuis le 01/10',
      'Rétrocessions payées en 2026 0,00 € Aucun relevé payé cette année',
      "Frais d'entrée perçus en 2026 0,00 € Aucune souscription aux parts émises",
    ])
    const waiting = host.querySelector('[aria-labelledby="par-pay-waiting"]')
    expect(text(waiting)).toBe(
      "Ce qui attend le cabinet Rien n'attend le cabinet. Le prochain relevé, celui du 4e trimestre 2026, sera émis le 15/01/2027.",
    )
    expect(waiting?.querySelector('.iv-badge')).toBe(null)
    expect(text(host.querySelector('[aria-labelledby="par-pay-statements"] .iv-empty'))).toBe(
      "Aucun relevé pour l'instant. Le premier relevé, celui du 4e trimestre 2026, sera émis le 15/01/2027. Un e-mail vous prévient qu'il est disponible ; il ne contient jamais de montant.",
    )
    expect(text(host.querySelector('[aria-labelledby="par-pay-assets"] .iv-empty'))).toBe(
      "Aucun encours ne donne droit à une rétrocession ce trimestre. Une souscription y entre à l'émission de ses parts. Les souscriptions qu'un client fait seul, même montrées au cabinet, n'y entrent jamais.",
    )
  })
})

const page = async (body: unknown, validation?: string, status = 200) => {
  statement.mockResolvedValue({ status, body })
  return show(
    await StatementPage({
      params: Promise.resolve({ id: fixture.q3.id }),
      searchParams: Promise.resolve(validation ? { validation } : {}),
    }),
  )
}

describe('PAR-53 « Relevé de rétrocessions »', () => {
  it('lists the lines by fund and class, then by client, with their totals', async () => {
    const host = await page(fixture.q3)
    expect(crumb).toHaveBeenCalledWith({
      items: [
        { label: 'Cabinet', href: '/cabinet' },
        { label: 'Rémunération', href: '/cabinet/remuneration' },
      ],
      current: '3e trimestre 2026',
    })
    expect(text(host.querySelector('.iv-stmt__title'))).toBe(
      'Relevé de rétrocessions, 3e trimestre 2026 En attente',
    )
    expect(text(host.querySelector('.iv-stmt__meta'))).toBe(
      'Du 01/07/2026 au 30/09/2026 · émis le 15/10/2026 · n° HEL-2026-T3 (fictif)',
    )
    expect(
      [...host.querySelectorAll('.iv-stmt__downloads a')].map((a) => a.getAttribute('href')),
    ).toEqual([
      `/cabinet/remuneration/${fixture.q3.id}/pdf`,
      `/cabinet/remuneration/${fixture.q3.id}/tableur`,
    ])
    expect(text(host.querySelector('.iv-stmt .iv-banner'))).toBe(
      "Paiement en attente : attestation annuelle à envoyer 1vest paie ce relevé une fois reçue l'attestation annuelle 2026 de votre cabinet. Vous pouvez valider la facture dès maintenant. Préparer l'attestation",
    )
    expect(all(host, '.iv-stmt tr.is-group th')[0]).toBe(
      "1vest Capital Europe 3, part A Valeur des parts au 30/09/2026 · taux annuel 0,81 % de l'assiette, sous-total",
    )
    const lines = all(host, '.iv-stmt tbody tr:not(.is-group)')
    expect(lines).toHaveLength(19)
    expect(
      lines.includes(
        'Olivier Santerre Via Santerre Participations SAS 152 720,90 € 0,81 % 92 311,80 €',
      ),
    ).toBe(true)
    expect(
      lines.includes(
        'Antoine Mercadier En nom propre · au cabinet depuis le 16/08/2026 31 652,00 € 0,81 % 46 32,31 €',
      ),
    ).toBe(true)
    expect(all(host, '.iv-stmt__totals > div')).toEqual([
      'Total hors taxes, 19 lignes 2 719,28 €',
      'TVA à 20 % 543,86 €',
      'Total toutes taxes comprises 3 263,14 €',
    ])
    // D2 v145: « Déposer ma facture », « Voir la facture », « Valider la facture ».
    expect(all(host, '.iv-stmt__actions button, .iv-stmt__actions a')).toEqual([
      'Déposer ma facture',
      'Voir la facture',
      'Valider la facture',
    ])
    // The invoice opens in the viewer (D2 v213 PAR-visionneuse), which names its file.
    expect(
      host.querySelector('.iv-stmt__actions [data-doc-open]')?.getAttribute('data-doc-open'),
    ).toBe(`/cabinet/remuneration/${fixture.q3.id}/pdf?facture`)
  })

  it('shows the invoice, the account to credit and how the amounts are computed', async () => {
    const host = await page(fixture.q3)
    const side = host.querySelector('aside')
    expect(text(side?.querySelector('.iv-docrow'))).toBe(
      'PDF Facture AF-2026-T3-0042 3 263,14 € · au nom d’Hélianthe Patrimoine',
    )
    expect(side?.querySelector('.iv-docrow [data-doc-open]')?.getAttribute('data-doc-open')).toBe(
      `/cabinet/remuneration/${fixture.q3.id}/pdf?facture`,
    )
    expect(all(side as HTMLElement, '.iv-kv dd')).toEqual([
      'FR00 •••• •••• 0042',
      'Le 20/01/2026',
      'Assujetti, 20 %',
    ])
    // VFO 3 took its subscriptions, lower than the value: only VCE 3 names its NAV.
    expect(text(side?.querySelector('[aria-labelledby="par-stmt-calc"] p'))).toBe(
      "Montant = assiette × taux annuel × jours ÷ 365. VCE 3 : nombre de parts × dernière valeur liquidative publiée du trimestre, 158,26 € le 25/09/2026. Taux d'exemple, sous le maximum du règlement de chaque fonds. Antoine Mercadier et Corentin Mercadier sont au cabinet depuis le 16/08/2026, après un changement de cabinet traité par 1vest à leur demande : 46 jours.",
    )
  })

  it('says who validated the invoice and what comes next (state 1)', async () => {
    const host = await page({
      ...fixture.q3,
      status: 'invoice_received',
      invoice: {
        ...fixture.q3.invoice,
        receivedAt: '2026-11-27T09:14:00.000Z',
        receivedBy: 'Nadia Ferrand',
      },
    })
    const box = host.querySelector('[aria-labelledby="par-stmt-invoice"]')
    expect(text(box)).toBe(
      "Facture Facture reçue PDF Facture AF-2026-T3-0042 Validée par Nadia Ferrand le 27/11/2026 à 10:14 Prochaine étape : l'approbation par 1vest, puis le paiement dans le mois qui suit. Le relevé reste en attente tant que l'attestation annuelle 2026 n'est pas reçue.",
    )
    expect(host.querySelector('.iv-stmt__actions')).toBe(null)
    expect(host.querySelector('.iv-stmt__steps [aria-current="step"]')?.textContent).toContain(
      'Facture reçue',
    )
  })

  it('says a paid statement paid, with its date and the account (state 4)', async () => {
    const host = await page(fixture.q2)
    expect(text(host.querySelector('.iv-stmt__title'))).toBe(
      'Relevé de rétrocessions, 2e trimestre 2026 Payé',
    )
    expect(host.querySelector('.iv-stmt .iv-banner')).toBe(null)
    expect(text(host.querySelector('.iv-stmt__actions'))).toBe(
      'Payé le 20/08/2026 sur le compte se terminant par 0042.',
    )
  })
})

describe('PAR-53, its other states (D2 v147)', () => {
  it('tells an adviser who opens the link that the firm head follows it (state 5)', async () => {
    const host = await page({ error: 'forbidden' }, undefined, 403)
    expect(text(host.querySelector('.iv-empty'))).toContain('Réservé au dirigeant du cabinet.')
    expect(host.querySelector('.iv-stmt')).toBe(null)
  })

  it('shows one banner per reason, each with its action (f)', async () => {
    const host = await page({
      ...fixture.q3,
      holdReasons: ['agreement_not_in_force', 'bank_details_unverified'],
    })
    expect(all(host, '.iv-stmt .iv-banner')).toEqual([
      'Paiement en attente : coordonnées bancaires à confirmer 1vest vérifie le compte à créditer avant de payer ce relevé. Vous pouvez valider la facture dès maintenant. Voir la facturation',
      "Paiement en attente : convention de distribution suspendue 1vest ne paie aucun relevé tant que la convention n'est pas de nouveau en vigueur. Vous pouvez valider la facture dès maintenant. Écrire à 1vest",
    ])
  })

  it('says an invoice validated elsewhere, or one that can no longer be (g1, g2)', async () => {
    const received = { ...fixture.q3, status: 'invoice_received' }
    expect(text((await page(received, 'deja')).querySelector('.iv-banner'))).toBe(
      "Cette facture est déjà validée. Elle l'a été depuis une autre session. La page affiche maintenant son état.",
    )
    act(() => root?.unmount())
    const deposited = await page(
      { ...fixture.q3, invoice: { ...fixture.q3.invoice, issuer: 'firm', documentId: 'doc-1' } },
      'deposee',
    )
    expect(text(deposited.querySelector('[role="alert"]'))).toBe(
      "Cette facture ne peut plus être validée. Une facture du cabinet a été déposée pour ce relevé ; c'est elle que 1vest examine.",
    )
    expect(all(deposited, '.iv-stmt__actions a, .iv-stmt__actions button')).toEqual([
      'Voir la facture déposée',
    ])
    expect(
      deposited.querySelector('.iv-stmt__actions [data-doc-open]')?.getAttribute('data-doc-open'),
    ).toBe('/telecharger/doc-1')
  })

  it('says an account to check, or billing details to fill in (h1, h2)', async () => {
    const unchecked = await page({
      ...fixture.q3,
      payment: { ...fixture.q3.payment, verifiedOn: null },
    })
    const box = unchecked.querySelector('[aria-labelledby="par-stmt-payment"]')
    expect(text(box?.querySelector('.iv-badge'))).toBe('À vérifier')
    expect(text(box?.querySelector('.par-stmt__next'))).toBe(
      '1vest vérifie ce compte avant le premier paiement. Le relevé reste en attente jusque-là.',
    )
    act(() => root?.unmount())
    const missing = await page({
      ...fixture.q3,
      payment: { ibanEnd: null, country: null, verifiedOn: null, vatRegime: null },
    })
    expect(all(missing, '[aria-labelledby="par-stmt-payment"] .iv-kv dd')).toEqual([
      'Non renseigné',
      'Non renseigné',
      'Non renseigné',
    ])
    expect(
      missing.querySelector('[aria-labelledby="par-stmt-payment"] a')?.getAttribute('href'),
    ).toBe('/cabinet')
    expect(text(missing.querySelector('[aria-labelledby="par-stmt-invoice"] p'))).toBe(
      'La facture sera établie au nom du cabinet dès que son régime de TVA est renseigné. Vous pouvez aussi déposer la vôtre.',
    )
    // h2: « Valider la facture » does not appear, « Déposer ma facture » stays.
    expect(all(missing, '.iv-stmt__actions button, .iv-stmt__actions a')).toEqual([
      'Déposer ma facture',
    ])
  })
})

describe('« Facture refusée » and « Compte refusé » (D2 v152, v153)', () => {
  const reason =
    'Le numéro HP-2026-118 a déjà été utilisé pour votre facture du 2e trimestre. Merci de déposer la facture avec un nouveau numéro.'
  const refusal = {
    at: '2026-12-01T12:40:00Z',
    reason,
    number: 'HP-2026-118',
    documentId: 'doc-118',
    depositedAt: '2026-11-27T09:00:00Z',
    depositedBy: 'Nadia Ferrand',
  }
  const refused = { ...fixture.q3, holdReasons: [], refusal }

  it('says the invoice refused, its reason, and the statement back to « Émis » (v153, 1)', async () => {
    const host = await page(refused)
    expect(text(host.querySelector('.iv-stmt__title .iv-badge--error'))).toBe('Facture refusée')
    expect(all(host, '.iv-stmt .iv-banner')).toEqual([
      `1vest a refusé votre facture HP-2026-118 le 01/12/2026. Motif : « ${reason} » Le relevé revient à « Émis » : il attend une facture, rien n’est perdu.`,
    ])
    expect(text(host.querySelector('.iv-stmt__actions p'))).toBe(
      'Déposez une facture corrigée, ou validez celle que 1vest a établie au nom de votre cabinet. Une question sur le motif : votre interlocuteur 1vest.',
    )
    const buttons = [...host.querySelectorAll('.iv-stmt__actions button')]
    expect(buttons.map((b) => [text(b), b.className.includes('iv-button--primary')])).toEqual([
      ['Valider la facture de 1vest', false],
      ['Déposer une autre facture', true],
    ])
  })

  it('keeps the refused invoice in sight above 1vest’s, to validate (v153, 2)', async () => {
    const host = await page(refused)
    const box = host.querySelector('[aria-labelledby="par-stmt-invoice"]') as HTMLElement
    expect(all(box, '.iv-docrow__title')).toEqual([
      'Facture HP-2026-118, la vôtre',
      'Facture AF-2026-T3-0042',
    ])
    expect(all(box, '.iv-docrow__meta')).toEqual([
      'Déposée par Nadia Ferrand le 27/11/2026 · refusée par 1vest le 01/12/2026',
      '3 263,14 € · établie par 1vest au nom d’Hélianthe Patrimoine, à valider',
    ])
    expect(text(box.querySelector('.iv-docrow .iv-badge--error'))).toBe('Refusée')
    expect(box.querySelector('[data-doc-open="/telecharger/doc-118"]')).not.toBe(null)
    expect(text(box.querySelector('.par-stmt__next'))).toBe(
      'La facture refusée reste visible, avec son motif sur le relevé. Elle ne compte plus : une nouvelle facture ou la validation de celle de 1vest fait passer le relevé à « Facture reçue ».',
    )
  })

  it('opens « Déposer une autre facture » on the refusal and its reason (v153, 3)', async () => {
    const host = await page(refused)
    const deposit = [...host.querySelectorAll('.iv-stmt__actions button')].find(
      (b) => text(b) === 'Déposer une autre facture',
    ) as HTMLButtonElement
    await act(async () => deposit.click())
    const dialog = document.querySelector('[role="dialog"]')
    expect(text(dialog?.querySelector('h2'))).toBe('Déposer une autre facture')
    expect(text(dialog?.querySelector('.iv-note'))).toBe(
      `Facture HP-2026-118 refusée le 01/12/2026 : « ${reason} »`,
    )
  })

  it('shows nothing of a refusal once the statement moved on', async () => {
    const host = await page({ ...refused, status: 'invoice_received' })
    expect(host.querySelector('.iv-badge--error')).toBe(null)
    expect(text(host.querySelector('.iv-stmt'))).not.toContain('refusé')
  })

  it('lists the statement « Facture refusée », another invoice awaited (v153, 4)', async () => {
    remuneration.mockResolvedValue({
      status: 200,
      body: {
        ...fixture.remuneration,
        statements: [{ ...fixture.remuneration.statements[0], refusedAt: '2026-12-01T12:40:00Z' }],
      },
    })
    const host = show(await Remuneration())
    const cell = host.querySelector('[aria-labelledby="par-pay-statements"] tbody tr td:last-child')
    expect(text(cell)).toBe('Facture refusée Le 01/12/2026 : une autre facture est attendue')
    expect(cell?.querySelector('.iv-badge--error')).not.toBe(null)
  })

  it('says the account to credit refused, and where to give another (v152, 6)', async () => {
    const host = await page({
      ...fixture.q3,
      holdReasons: ['bank_details_unverified'],
      payment: { ...fixture.q3.payment, verifiedOn: null, refusedAt: '2026-12-01T10:20:00Z' },
    })
    const box = host.querySelector('[aria-labelledby="par-stmt-payment"]') as HTMLElement
    expect(text(box.querySelector('.iv-badge--error'))).toBe('Refusé')
    expect(text(box.querySelector('.par-stmt__next'))).toBe(
      '1vest a refusé ce compte le 01/12/2026. Le relevé reste en attente jusqu’à la vérification d’un autre compte. Déposer un autre RIB',
    )
    expect(box.querySelector('.par-stmt__next a')?.getAttribute('href')).toBe('/cabinet')
    expect(text(host.querySelector('.iv-stmt .iv-banner'))).toContain(
      'Le compte à créditer a été refusé par 1vest ; aucun paiement ne part avant qu’un autre compte soit vérifié.',
    )
  })
})

describe('« Valider la facture »', () => {
  it('passes the statement to core, and sends a refusal to the page that says why', async () => {
    validate.mockResolvedValueOnce({ status: 200, body: {} })
    const form = new FormData()
    form.set('statement', fixture.q3.id)
    expect(await validateInvoice(null, form)).toBe(null)
    expect(validate).toHaveBeenCalledWith(fixture.q3.id)
    const page = `/cabinet/remuneration/${fixture.q3.id}`
    for (const [body, to] of [
      [{ error: 'wrong_status', current: 'invoice_received' }, 'deja'],
      [{ error: 'gate', gate: 'firm_invoice' }, 'deposee'],
      [{ error: 'gate', gate: 'billing_missing' }, 'sans-tva'],
      [{ error: 'wrong_status', current: 'paid' }, 'close'],
    ] as const) {
      validate.mockResolvedValueOnce({ status: 409, body })
      await expect(validateInvoice(null, form)).rejects.toThrow(`redirect ${page}?validation=${to}`)
    }
    validate.mockResolvedValueOnce({ status: 500, body: {} })
    expect(await validateInvoice(null, form)).toEqual({ failed: true, status: 500 })
    validate.mockRejectedValueOnce(new Error('network'))
    expect(await validateInvoice(null, form)).toEqual({ failed: true })
    form.set('statement', 'not-an-id')
    expect(await validateInvoice(null, form)).toEqual({ failed: true })
    expect(validate).toHaveBeenCalledTimes(7)
  })

  it('shows a failure above the button, which stays (g3)', async () => {
    const host = show(
      <ValidateInvoice
        statementId={fixture.q3.id}
        action={async () => ({ failed: true })}
        locale="fr"
      />,
    )
    expect(host.querySelector('[role="alert"]')).toBe(null)
    await act(async () => {
      host.querySelector<HTMLButtonElement>('button[type="submit"]')?.click()
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(text(host.querySelector('[role="alert"]'))).toBe(
      "La validation n'a pas abouti. Rien n'a changé. Réessayez dans un instant.",
    )
    expect(host.querySelector('button[type="submit"]')).not.toBe(null)
  })
})
