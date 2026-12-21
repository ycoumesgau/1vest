// @vitest-environment happy-dom
// PAR-51 « Documents du cabinet » (D2 v172): the agreement, then the statements and invoices
// issued, by quarter, and what waits in « Rémunération ».
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FirmDocumentsView } from '../../../lib/core'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
const { FirmDocumentsSection } = await import('./firm')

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

const statement = (
  q: number,
  over: Partial<FirmDocumentsView['statements'][number]>,
): FirmDocumentsView['statements'][number] => ({
  id: `s${q}`,
  number: `HEL-2026-T${q}`,
  period: { start: '2026-01-01', end: '2026-03-31', year: 2026, q },
  issuedOn: '2026-04-15',
  amountBeforeTax: 217_410,
  status: 'paid',
  paidOn: '2026-05-20',
  invoice: { issuer: 'onevest', documentId: null },
  ...over,
})
const HELIANTHE: FirmDocumentsView = {
  firm: { id: 'f', name: 'Hélianthe Patrimoine' },
  agreements: [
    {
      id: 'a1',
      version: 1,
      signedOn: '2026-01-15',
      startsOn: '2026-01-15',
      endsOn: '2029-01-14',
      status: 'in_force',
      signedBy: 'Nadia Ferrand',
      replacedBy: null,
    },
  ],
  statements: [
    statement(3, {
      issuedOn: '2026-10-15',
      amountBeforeTax: 271_928,
      status: 'issued',
      paidOn: null,
      invoice: null,
    }),
    statement(2, { issuedOn: '2026-07-15', amountBeforeTax: 262_302, paidOn: '2026-08-20' }),
    statement(1, { invoice: { issuer: 'firm', documentId: 'doc-1' } }),
  ],
  nextIssuedOn: '2027-01-15',
}
const text = (e: Element | null | undefined) => e?.textContent?.replace(/\s+/g, ' ').trim()

describe('PAR-51, the firm’s documents', () => {
  it('names the agreement, its signatories and its term, then the quarters (state 1)', () => {
    const host = show(<FirmDocumentsSection view={HELIANTHE} gender="f" locale="fr" />)
    expect(text(host.querySelector('.iv-box__head .iv-badge'))).toBe(
      'Réservé à la dirigeante du cabinet',
    )
    const row = host.querySelector('.iv-docrow')
    expect(text(row?.querySelector('.iv-docrow__meta .par-docs__wide'))).toBe(
      'Signée le 15/01/2026 par Nadia Ferrand et 1vest · valable jusqu’au 14/01/2029',
    )
    expect(text(row?.querySelector('.iv-badge'))).toBe('En vigueur')
    // « Télécharger » opens the agreement's PDF (D2 v174) through the portal's route.
    const download = row?.querySelector(
      'button[aria-label="Télécharger la convention de distribution"]',
    )
    expect(download !== null && download !== undefined).toBe(true)
    expect(host.textContent?.includes('Aucune version antérieure.')).toBe(true)
    const lines = [...host.querySelectorAll('table tbody tr')].map((tr) =>
      [...tr.querySelectorAll('td')].map((td) => text(td)),
    )
    expect(lines).toEqual([
      [
        '3e trimestre 2026',
        '15/10/2026',
        '2 719,28 €',
        'Relevé, 3e trimestre 2026',
        'À valider dans Rémunération, 3e trimestre 2026',
        'En attente',
      ],
      [
        '2e trimestre 2026',
        '15/07/2026',
        '2 623,02 €',
        'Relevé, 2e trimestre 2026',
        'Facture, 2e trimestre 2026',
        'Payé le 20/08/2026',
      ],
      [
        '1er trimestre 2026',
        '15/04/2026',
        '2 174,10 €',
        'Relevé, 1er trimestre 2026',
        'Facture, 1er trimestre 2026',
        'Payé le 20/05/2026',
      ],
    ])
    const hrefs = [...host.querySelectorAll('table tbody tr')].map((tr) =>
      [...tr.querySelectorAll('a')].map((a) => a.getAttribute('href')),
    )
    // The invoice waits in PAR-53; 1vest's self-billed one; the one the firm deposited.
    expect(hrefs).toEqual([
      ['/cabinet/remuneration/s3/pdf', '/cabinet/remuneration/s3'],
      ['/cabinet/remuneration/s2/pdf', '/cabinet/remuneration/s2/pdf?facture'],
      ['/cabinet/remuneration/s1/pdf', '/telecharger/doc-1'],
    ])
    // The phone's list by quarter (state 6) says the same.
    const first = host.querySelector('.par-docs__quarters li')
    expect([...(first?.querySelectorAll('p, a, .iv-badge') ?? [])].map((e) => text(e))).toEqual([
      '3e trimestre 2026',
      'Émis le 15/10/2026 · 2 719,28 € HT',
      'Relevé, 3e trimestre 2026',
      'Facture à valider, 3e trimestre 2026',
      'En attente',
    ])
    expect(text(host.querySelector('.iv-note'))).toBe(
      'Les documents tels qu’émis. Pour vérifier un relevé ou valider sa facture, ouvrez Rémunération.',
    )
  })

  it('lists an earlier version after the one in force, with its period (state 2)', () => {
    const view: FirmDocumentsView = {
      ...HELIANTHE,
      agreements: [
        {
          id: 'a2',
          version: 2,
          signedOn: '2027-03-02',
          startsOn: '2027-03-02',
          endsOn: null,
          status: 'in_force',
          signedBy: null,
          replacedBy: null,
        },
        {
          ...(HELIANTHE.agreements[0] as FirmDocumentsView['agreements'][number]),
          endsOn: '2027-03-01',
          status: 'ended',
          signedBy: null,
          replacedBy: { version: 2, startsOn: '2027-03-02' },
        },
      ],
    }
    const host = show(<FirmDocumentsSection view={view} gender="m" locale="fr" />)
    expect(
      [...host.querySelectorAll('.iv-docrow')].map((r) => [
        text(r.querySelector('.iv-docrow__title')),
        text(r.querySelector('.iv-docrow__meta .par-docs__wide')),
        r.querySelector('.iv-badge') !== null,
        r.querySelector('button:not([data-doc-open])')?.getAttribute('aria-label'),
      ]),
    ).toEqual([
      [
        'Avenant n° 1 à la convention de distribution',
        'Signé le 02/03/2027 · en vigueur',
        true,
        'Télécharger l’avenant n° 1',
      ],
      [
        'Convention de distribution',
        'Signée le 15/01/2026 · en vigueur jusqu’au 01/03/2027, remplacée par l’avenant n° 1',
        false,
        // D2 v188 `PAR-51-a-venir`: an earlier version named by its day.
        'Télécharger la convention du 15/01/2026',
      ],
    ])
    expect(host.textContent?.includes('Aucune version antérieure.')).toBe(false)
    expect(text(host.querySelector('.iv-box__head .iv-badge'))).toBe(
      'Réservé au dirigeant du cabinet',
    )
  })

  it('says when the first statement is issued, before any (state 3)', () => {
    const host = show(
      <FirmDocumentsSection view={{ ...HELIANTHE, statements: [] }} gender="f" locale="fr" />,
    )
    expect(host.querySelector('table')).toBeNull()
    expect(text(host.querySelector('.par-docs__firm-none'))).toBe(
      'Aucun relevé émis. Le premier suit la fin du trimestre : il est émis le 15/01/2027.',
    )
  })
  it('lists a version to come first, « À venir », and the one in force says its end (7 a)', () => {
    const view: FirmDocumentsView = {
      ...HELIANTHE,
      agreements: [
        {
          id: 'a2',
          version: 2,
          signedOn: '2026-11-20',
          startsOn: '2027-01-01',
          endsOn: '2029-01-14',
          status: 'upcoming',
          signedBy: 'Nadia Ferrand',
          replacedBy: null,
        },
        {
          ...(HELIANTHE.agreements[0] as FirmDocumentsView['agreements'][number]),
          endsOn: '2026-12-31',
          replacedBy: { version: 2, startsOn: '2027-01-01' },
        },
      ],
    }
    const host = show(<FirmDocumentsSection view={view} gender="f" locale="fr" />)
    expect(
      [...host.querySelectorAll('.iv-docrow')].map((r) => [
        text(r.querySelector('.iv-docrow__meta .par-docs__wide')),
        text(r.querySelector('.iv-docrow__meta .par-docs__narrow')),
        text(r.querySelector('.iv-badge')),
        r.querySelector('button:not([data-doc-open])')?.getAttribute('aria-label'),
      ]),
    ).toEqual([
      [
        'Signé le 20/11/2026 par Nadia Ferrand et 1vest · en vigueur à partir du 01/01/2027, valable jusqu’au 14/01/2029',
        'À venir · signé le 20/11/2026, en vigueur à partir du 01/01/2027',
        'À venir',
        'Télécharger l’avenant n° 1',
      ],
      [
        'Signée le 15/01/2026 par Nadia Ferrand et 1vest · en vigueur jusqu’au 31/12/2026, remplacée par l’avenant n° 1 le 01/01/2027',
        'En vigueur · signée le 15/01/2026, jusqu’au 31/12/2026',
        'En vigueur',
        'Télécharger la convention du 15/01/2026',
      ],
    ])
    expect(text(host.querySelector('.par-docs__firm-after.par-docs__wide'))).toBe(
      'Jusqu’au 31/12/2026, les parts ouvertes au cabinet et leurs taux restent ceux de la convention du 15/01/2026. L’avenant n° 1 s’applique aux souscriptions envoyées à partir du 01/01/2027.',
    )
    expect(text(host.querySelector('.par-docs__firm-after.par-docs__narrow'))).toBe(
      'Jusqu’au 31/12/2026, la convention du 15/01/2026 s’applique.',
    )
    // Once in force, the version replaced keeps its period, without the day of the next (7 c).
    const later = show(
      <FirmDocumentsSection
        view={{
          ...view,
          agreements: [
            {
              ...(view.agreements[0] as FirmDocumentsView['agreements'][number]),
              status: 'in_force',
            },
            { ...(view.agreements[1] as FirmDocumentsView['agreements'][number]), status: 'ended' },
          ],
        }}
        gender="f"
        locale="fr"
      />,
    )
    expect(text(later.querySelectorAll('.iv-docrow__meta .par-docs__wide')[0])).toBe(
      'Signé le 20/11/2026 par Nadia Ferrand et 1vest · en vigueur depuis le 01/01/2027, valable jusqu’au 14/01/2029',
    )
    expect(text(later.querySelectorAll('.iv-docrow__meta .par-docs__wide')[1])).toBe(
      'Signée le 15/01/2026 par Nadia Ferrand et 1vest · en vigueur jusqu’au 31/12/2026, remplacée par l’avenant n° 1',
    )
    // On a phone too, the version replaced says so, never « échue ».
    expect(text(later.querySelectorAll('.iv-docrow__meta .par-docs__narrow')[1])).toBe(
      'Signée le 15/01/2026, jusqu’au 31/12/2026, remplacée par l’avenant n° 1',
    )
    expect(later.textContent?.includes('s’applique aux souscriptions')).toBe(false)
  })

  it('says that no class is open before a first agreement’s first day, and its first statement (7 d)', () => {
    const view: FirmDocumentsView = {
      ...HELIANTHE,
      agreements: [
        {
          id: 'a1',
          version: 1,
          signedOn: '2026-11-24',
          startsOn: '2027-01-01',
          endsOn: null,
          status: 'upcoming',
          signedBy: null,
          replacedBy: null,
        },
      ],
      statements: [],
      nextIssuedOn: '2027-04-15',
    }
    const host = show(<FirmDocumentsSection view={view} gender="m" locale="fr" />)
    expect(text(host.querySelector('.iv-docrow__meta .par-docs__wide'))).toBe(
      'Signée le 24/11/2026 · en vigueur à partir du 01/01/2027',
    )
    expect(text(host.querySelector('.iv-docrow .iv-badge'))).toBe('À venir')
    expect(text(host.querySelector('.iv-note'))).toBe(
      'Aucune part n’est ouverte au cabinet avant le 01/01/2027 : les fonds s’afficheront ouverts à la souscription ce jour-là.',
    )
    expect(host.textContent?.includes('Aucune version antérieure.')).toBe(false)
    expect(text(host.querySelector('.par-docs__firm-none'))).toBe(
      'Aucun relevé émis. Le premier suit le premier trimestre de la convention : il est émis le 15/04/2027.',
    )
  })
})
