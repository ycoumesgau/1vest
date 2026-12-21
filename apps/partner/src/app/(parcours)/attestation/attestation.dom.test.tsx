// @vitest-environment happy-dom
// PAR-62 « Attestation annuelle » (D2 v147, v148) and PAR-60 « Attestations annuelles », from what
// `core` reads on the seed on 01/12/2026 (`attestation.fixture.json`): the firm, the households
// and the step gate; the attestation begun as it opens; a correction's banner and its step 3; the
// block's versions, « Corriger » and its reason.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AttestationList, AttestationView } from '../../../lib/core'
import fixture from './attestation.fixture.json'

const attestation = vi.hoisted(() => vi.fn())
const save = vi.hoisted(() => vi.fn())
const code = vi.hoisted(() => vi.fn())
const correct = vi.hoisted(() => vi.fn())
const abandon = vi.hoisted(() => vi.fn())
const push = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/attestation/2026',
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
vi.mock('../../../lib/core', () => ({
  partner: {
    attestation,
    saveAttestation: save,
    attestationCode: code,
    correctAttestation: correct,
    abandonCorrection: abandon,
    remuneration: async () => ({ status: 200, body: { statements: [] } }),
    spotRequests: async () => [],
    firm: async () => ({
      team: [
        { userId: NF, name: 'Nadia Ferrand', role: 'firm_admin' },
        { userId: 'u-julien', name: 'Julien Abadie', role: 'adviser' },
      ],
    }),
  },
}))
vi.mock('../../../lib/session', () => ({
  session: async () => ({ me: { user: { id: NF } }, locale: 'fr' }),
}))
vi.mock('@1vest/portal/server', () => ({
  core: { profiles: async () => ({ body: { items: [{ userId: NF, civility: 'Mme' }] } }) },
}))

const { default: AttestationPage } = await import('./[year]/page')
const { FirmAttestations } = await import('../../../components/firm-attestations')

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
const all = (host: ParentNode, selector: string) =>
  [...host.querySelectorAll(selector)].map((el) => text(el))
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => text(b) === label) as HTMLButtonElement

const view = fixture.view as unknown as AttestationView
const page = (etape?: string) =>
  AttestationPage({
    params: Promise.resolve({ year: '2026' }),
    searchParams: Promise.resolve(etape ? { etape } : {}),
  })
const sentV1 = {
  id: 'v1',
  version: 1,
  status: 'sent' as const,
  signedOn: '2026-11-28',
  signedBy: 'Nadia Ferrand',
  readOn: null,
  correctionReason: null,
  households: 12,
  subscribers: 15,
}

describe('PAR-62 « Attestation annuelle »', () => {
  it('names the firm, lists its households and keeps « Continuer » closed', async () => {
    attestation.mockResolvedValue({ status: 200, body: view })
    const host = show(await page())
    expect(text(host.querySelector('.par-banner--firm'))).toBe(
      'Cabinet concerné Hélianthe Patrimoine Cabinet Année 2026, positions du 01/01 au 31/12 Signataire Nadia Ferrand, dirigeante du cabinet Destinataire 1vest, middle office',
    )
    expect(host.querySelectorAll('.par-attest__table tbody tr')).toHaveLength(12)
    expect(all(host, '.iv-step__meta')[0]).toBe('12 foyers, 2 sans revue')
    const next = button('Continuer')
    expect(next.disabled || next.getAttribute('aria-disabled') === 'true').toBe(true)
    // Already begun: nothing is saved as it opens.
    expect(save).not.toHaveBeenCalled()
  })

  it('marks the households without a review shown alone, some left, for the guide (J9, step 3)', async () => {
    // Shown with the others, or none left: no mark, so the guide never offers to choose every
    // household, an offered or declined review with them.
    const only = () => document.querySelector('[data-only]') !== null
    attestation.mockResolvedValue({ status: 200, body: view })
    show(await page())
    expect(only()).toBe(false)
    act(() => document.querySelector<HTMLButtonElement>('.par-attest__only')?.click())
    expect(only()).toBe(true)
    act(() => root?.unmount())
    const reviewed = {
      ...view,
      households: view.households.map((h) =>
        h.review
          ? h
          : {
              ...h,
              review: {
                outcome: 'done',
                reviewedOn: '2026-10-02',
                channel: 'mail',
                report: false,
                clients: [],
              },
            },
      ),
    } as unknown as AttestationView
    attestation.mockResolvedValue({ status: 200, body: reviewed })
    show(await page())
    const none = [...document.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find(
      (b) => text(b) === 'Sans revue',
    )
    act(() => none?.click())
    expect(none?.getAttribute('aria-checked')).toBe('true')
    expect(only()).toBe(false)
  })

  it('closes the line of a client who left during the year (D2 v149 state 14)', async () => {
    const gone = {
      id: 'left:h-gaspard',
      name: 'Gaspard Lemaréchal',
      grouped: false,
      holderId: 'h-gaspard',
      clients: [],
      subscribers: { own: 1, companies: [] },
      referent: null,
      review: null,
      left: '2026-09-15',
    }
    attestation.mockResolvedValue({
      status: 200,
      body: {
        ...view,
        households: [...view.households, gone],
        counts: { ...view.counts, households: 13, left: 1 },
      },
    })
    const host = show(await page())
    const row = [...host.querySelectorAll('.par-attest__table tbody tr')].find((r) =>
      (text(r) ?? '').startsWith('Gaspard Lemaréchal'),
    )
    expect(text(row ?? null)).toBe(
      'Gaspard Lemaréchal En nom propre — A quitté le cabinet le 15/09/2026 Aucune revue enregistrée avant son départ',
    )
    expect(row?.querySelector<HTMLInputElement>('input')?.disabled).toBe(true)
    expect(row?.querySelector('button')).toBe(null)
    expect(text(host.querySelector('.par-attest__sum'))).toContain("dont 1 parti en cours d'année")
  })

  it('begins the attestation as it opens (D2 v148 `PAR-62-suite`, state 3)', async () => {
    const none = { ...view, draft: null }
    attestation
      .mockResolvedValueOnce({ status: 200, body: none })
      .mockResolvedValueOnce({ status: 200, body: view })
    save.mockResolvedValue({ status: 200, body: { step: 1, savedAt: view.draft?.savedAt } })
    show(await page())
    expect(save).toHaveBeenCalledWith(2026, { step: 1 })
    expect(attestation).toHaveBeenCalledTimes(2)
  })

  it('says to an adviser that it is the head’s', async () => {
    attestation.mockResolvedValue({ status: 403, body: {} })
    const host = show(await page())
    // D2 v149 `PAR-62-suite` state 13: who signs it, and two ways out.
    expect(text(host)).toBe(
      "L'attestation annuelle est préparée et signée par la dirigeante du cabinet, Nadia Ferrand. Vous pouvez enregistrer la revue annuelle de vos clients pendant l'année, depuis leur fiche : elle compte dans l'attestation. Retour au cabinet Voir mes clients",
    )
  })

  it('heads a correction with its banner, and signs version 2 at step 3', async () => {
    const reason = 'Revue de Maëlle Quintrel enregistrée au mauvais foyer'
    const correction: AttestationView = {
      ...view,
      households: view.households.map((h) => ({
        ...h,
        review: h.review ?? {
          outcome: 'done',
          reviewedOn: '2026-11-26',
          channel: 'video',
          report: false,
          clients: [],
        },
      })),
      counts: { ...view.counts, done: 10, none: 0 },
      draft: {
        ...(view.draft as NonNullable<AttestationView['draft']>),
        step: 3,
        version: 2,
        correctionReason: reason,
        replaces: { version: 1, signedOn: '2026-11-28' },
      },
      versions: [sentV1],
    }
    attestation.mockResolvedValue({ status: 200, body: correction })
    code.mockResolvedValue({ status: 201, body: { to: 'n•••••@example.test' } })
    const host = show(await page('3'))
    await act(async () => {})
    expect(text(host.querySelector('.iv-banner'))).toBe(
      `Version 2 en préparation. Elle corrige la version 1, envoyée le 28/11/2026. Raison : « ${reason} ». Modifier la raison`,
    )
    expect(text(host.querySelector('.iv-journey__railtitle'))).toBe(
      'Attestation annuelle 2026, version 2',
    )
    const recap = host.querySelector('[aria-labelledby="par62-recap"]')
    expect(all(recap as Element, 'dt').slice(0, 2)).toEqual(['Remplace', 'Raison'])
    expect(text(recap?.querySelector('.par-attest__sworn'))).toContain(
      'Cette version remplace celle du 28/11/2026.',
    )
    expect(button('Signer et envoyer la version 2')).toBeTruthy()
    // The guide's way through step 3 (J9, `ATTEST_SIGN` in core's `steps.ts`): the code first,
    // « Signer et envoyer » locked until it is typed, then that button.
    expect(host.querySelector('.iv-otp input')).not.toBe(null)
    expect(
      button('Signer et envoyer la version 2').matches('.par-attest__actions .iv-button--primary'),
    ).toBe(true)
    expect(
      host.querySelector('.par-attest__actions .iv-button--primary:not([aria-disabled="true"])'),
    ).toBe(null)
    // The rail of a correction (`PAR-62-suite` state 7): step 2 carried, step 3 without its line.
    expect(all(host, '.iv-step__meta')).toEqual(['12 foyers, tous revus', 'Repris de la version 1'])
  })

  it('keeps the review ticked and enabled at step 2 (`PAR-62-etats` state 6)', async () => {
    const two: AttestationView = {
      ...view,
      households: view.households.map((h) => ({
        ...h,
        review: h.review ?? {
          outcome: 'done',
          reviewedOn: '2026-11-26',
          channel: 'video',
          report: false,
          clients: [],
        },
      })),
      counts: { ...view.counts, done: 10, none: 0 },
      draft: { ...(view.draft as NonNullable<AttestationView['draft']>), step: 2 },
    }
    attestation.mockResolvedValue({ status: 200, body: two })
    const host = show(await page('2'))
    const review = host.querySelector<HTMLInputElement>('.par-attest__ticks input')
    expect(review?.disabled).toBe(false)
    act(() => review?.click())
    expect(review?.checked).toBe(true)
  })
})

describe('PAR-60 « Attestations annuelles »', () => {
  const list = fixture.list as unknown as AttestationList
  it('continues the year begun', () => {
    const host = show(<FirmAttestations list={list} agreementSince="2026-01-15" locale="fr" />)
    expect(all(host, '.iv-listitem')).toEqual([
      'Attestation 2026 Commencée le 28/11/2026 · 12 foyers concernés, 2 sans revue enregistrée Continuer',
    ])
    expect(host.querySelector('.iv-listitem')?.getAttribute('href')).toBe('/attestation/2026')
    expect(text(host.querySelector('.iv-badge'))).toBe('2026 à envoyer')
  })

  it('begins a year not begun (state 1)', () => {
    const begin: AttestationList = {
      toSend: 2026,
      years: [{ year: 2026, draft: null, toStart: { households: 12, reviewed: 0 }, versions: [] }],
    }
    const host = show(<FirmAttestations list={begin} agreementSince="2026-01-15" locale="fr" />)
    expect(all(host, '.iv-listitem')).toEqual([
      'Attestation 2026 À commencer · 12 foyers concernés à ce jour, aucune revue enregistrée Commencer',
    ])
    expect(host.querySelector('.iv-listitem a')?.getAttribute('href')).toBe('/attestation/2026')
  })

  it('corrects the version sent, with a reason first (states 2, 4 and 5)', async () => {
    const sent: AttestationList = {
      toSend: null,
      years: [{ year: 2026, draft: null, toStart: null, versions: [sentV1] }],
    }
    const host = show(<FirmAttestations list={sent} agreementSince="2026-01-15" locale="fr" />)
    expect(all(host, '.iv-listitem')).toEqual([
      'Attestation 2026, version 1 Signée par Nadia Ferrand le 28/11/2026 · 12 foyers, 15 souscripteurs Envoyée Voir Corriger',
    ])
    act(() => button('Corriger').click())
    expect(text(document.querySelector('[role="dialog"] h2'))).toBe("Corriger l'attestation 2026")
    // What a correction does, as D2 v148 `PAR-62-suite` state 4 says it.
    expect(text(document.querySelector('[role="dialog"] p'))).toContain(
      "La version 1 reste en vigueur jusqu'à l'envoi de la version 2",
    )
    await act(async () => button('Préparer la version 2').click())
    expect(text(document.querySelector('[role="dialog"]'))).toContain(
      'Indiquez la raison de la correction.',
    )
    expect(correct).not.toHaveBeenCalled()
    const area = document.querySelector('[role="dialog"] textarea') as HTMLTextAreaElement
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
    act(() => {
      set?.call(area, 'Revue au mauvais foyer')
      area.dispatchEvent(new Event('input', { bubbles: true }))
    })
    correct.mockResolvedValue({ status: 200, body: { version: 2 } })
    await act(async () => button('Préparer la version 2').click())
    expect(correct).toHaveBeenCalledWith(2026, 'Revue au mauvais foyer')
    expect(push).toHaveBeenCalledWith('/attestation/2026')
  })

  it('keeps version 1 in force while version 2 is prepared (state 6)', async () => {
    const correcting: AttestationList = {
      toSend: null,
      years: [
        {
          year: 2026,
          draft: {
            startedOn: '2026-12-01',
            households: 12,
            none: 0,
            version: 2,
            correctionReason: 'Revue au mauvais foyer',
          },
          toStart: null,
          versions: [sentV1],
        },
      ],
    }
    const host = show(
      <FirmAttestations list={correcting} agreementSince="2026-01-15" locale="fr" />,
    )
    expect(all(host, '.iv-listitem')).toEqual([
      'Attestation 2026, version 2 Correction commencée le 01/12/2026 · Revue au mauvais foyer Abandonner Continuer',
      "Attestation 2026, version 1 Signée par Nadia Ferrand le 28/11/2026 · en vigueur jusqu'à l'envoi de la version 2 Envoyée Voir",
    ])
    // « Abandonner », confirmed; a failure keeps the dialog open and says so.
    abandon.mockResolvedValue({ status: 500, body: {} })
    act(() => button('Abandonner').click())
    const confirm = [...document.querySelectorAll('[role="alertdialog"] button')].at(-1)
    await act(async () => (confirm as HTMLButtonElement).click())
    expect(abandon).toHaveBeenCalledWith(2026)
    expect(document.querySelector('[role="alertdialog"]')).not.toBe(null)
    expect(text(document.querySelector('[role="alertdialog"] .iv-banner'))).toBe(
      "La correction n'a pas pu être abandonnée. Réessayez dans un instant.",
    )
  })
})
