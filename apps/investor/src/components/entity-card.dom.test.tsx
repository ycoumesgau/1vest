// INV-71 « Entités » (D1 v249 `Entites`; D1 suite v52 `EntitesEtats` 11 a-e, 12 e): each card's
// badge, file, next review, subscriptions and users, and the one gesture its state allows.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { EntityFileState } from '@/lib/entities'
import type { GroupEntity, GroupLine } from '@/lib/group'

vi.mock('@1vest/portal/server', () => ({
  locale: async () => 'fr',
  callCore: vi.fn(),
  caller: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('@/app/(espace)/entites/actions', () => ({ openEntityUpdate: vi.fn() }))
const { texts } = await import('@/lib/text')
const { badgeOf } = await import('@/lib/entities')
const { EntityCard } = await import('./entity-card')

const x = texts('fr')
const TODAY = '2026-12-14'

const entity = (over: Partial<GroupEntity> = {}): GroupEntity => ({
  holderId: 'h-sc',
  name: 'SC Montclar Patrimoine',
  legalForm: 'Société civile',
  registration: { number: '900000025', siren: true },
  city: 'Lyon',
  file: {
    status: 'approved',
    approvedAt: '2025-06-12T10:00:00.000Z',
    nextReviewAt: '2026-06-12T10:00:00.000Z',
  },
  committed: 300_000_000,
  pending: [],
  value: 0,
  unitsHeld: false,
  people: 3,
  ...over,
})

const file = (over: Partial<EntityFileState> = {}): EntityFileState => ({
  holderId: 'h-sc',
  status: 'approved',
  sentAt: '2025-06-01T10:00:00.000Z',
  sentAsUpdate: false,
  returned: null,
  rejectedAt: null,
  sectionsLeft: null,
  mayAct: true,
  updateOpen: false,
  ...over,
})

const LINE = {
  holderId: 'h-sc',
  fund: { id: 'f-vdl', name: '1vest Direct Lending VIII', shortName: null },
  committed: 300_000_000,
} as GroupLine

const render = (e: GroupEntity, f: EntityFileState | null, lines: GroupLine[] = [LINE]) => {
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(
    <EntityCard entity={e} file={f} view={{ lines, today: TODAY }} x={x} />,
  )
  return host
}
const plain = (host: HTMLElement) => (host.textContent ?? '').replace(/ /g, ' ')
const buttons = (host: HTMLElement) =>
  [...host.querySelectorAll('button, a.iv-button')].map((b) => b.textContent?.trim())
const button = (host: HTMLElement, name: string) =>
  [...host.querySelectorAll('a.iv-button')].find((b) => b.textContent?.trim() === name)
const href = (host: HTMLElement, name: string) => button(host, name)?.getAttribute('href')
const cls = (host: HTMLElement, name: string) => button(host, name)?.className ?? ''

describe('INV-71 « Entités »: an entity’s card', () => {
  it('asks the update of a file past its review (v249 `Entites`)', () => {
    const host = render(entity(), file())
    expect(host.querySelector('.iv-badge')?.textContent).toBe('Revue à faire')
    expect(host.querySelector('.iv-badge')?.className).toContain('iv-badge--warning')
    expect(plain(host)).toContain('Société civile · SIREN (fictif) 900 000 025 · Lyon')
    expect(plain(host)).toContain('Validé par 1vest le 12/06/2025')
    expect(plain(host)).toContain('Avant le 12/06/2026, dépassée')
    expect(plain(host)).toContain('Une mise à jour est demandée avant toute nouvelle souscription')
    expect(plain(host)).toContain('1vest Direct Lending VIII, 3 000 000,00 €, confirmé')
    expect(plain(host)).toContain('3 personnes y ont accès')
    expect(host.querySelector('a[href="/equipe"]')?.textContent).toBe('Équipe et droits')
    const update = [...host.querySelectorAll('button')].find(
      (b) => b.textContent === 'Mettre à jour',
    )
    expect(update?.className).toContain('iv-button--primary')
  })

  it('offers a secondary « Mettre à jour » on a file up to date, with what is to sign', () => {
    const host = render(
      entity({
        holderId: 'h-sas',
        name: 'Corbélie Participations SAS',
        legalForm: 'SAS',
        file: {
          status: 'approved',
          approvedAt: '2026-12-14T10:00:00.000Z',
          nextReviewAt: '2029-12-14T10:00:00.000Z',
        },
        pending: [
          {
            subscriptionId: 's-g',
            fund: { id: 'f-g', name: '1vest Scale-up Fund IV' },
            amount: 500_000_000,
            currency: 'EUR',
            state: 'to_sign',
            missing: null,
          } as GroupEntity['pending'][number],
        ],
        people: 4,
      }),
      file({ holderId: 'h-sas' }),
      [],
    )
    expect(host.querySelector('.iv-badge')?.textContent).toBe('À jour')
    expect(plain(host)).toContain('Avant le 14/12/2029')
    expect(plain(host).includes('dépassée')).toBe(false)
    expect(plain(host)).toContain('1vest Scale-up Fund IV, 5 000 000,00 €, à signer')
    const update = [...host.querySelectorAll('button')].find(
      (b) => b.textContent === 'Mettre à jour',
    )
    expect(update?.className).toContain('iv-button--secondary')
  })

  it('says what a draft still owes, with no review date and no button (11 a)', () => {
    const host = render(
      entity({ file: { status: 'draft', approvedAt: null, nextReviewAt: null }, people: 2 }),
      file({ status: 'draft', sentAt: null, sectionsLeft: 2 }),
      [],
    )
    expect(host.querySelector('.iv-badge')?.textContent).toBe('À compléter')
    expect(host.querySelector('.iv-badge')?.className).toContain('iv-badge--plain')
    expect(plain(host)).toContain('Pas encore envoyé à 1vest. Encore 2 sections à remplir.')
    expect(plain(host)).toContain('Fixée à la validation du dossier')
    expect(plain(host)).toContain('Aucune souscription pour le moment')
    // 11 a: « Reprendre le dossier » alone, at the next section to fill (#1231).
    expect(buttons(host)).toEqual(['Reprendre le dossier'])
    expect(href(host, 'Reprendre le dossier')).toBe('/entites/h-sc/dossier?section=next')
    expect(cls(host, 'Reprendre le dossier')).toContain('iv-button--primary')
  })

  it('draws no « Reprendre le dossier » for a reader who may not fill the draft', () => {
    const host = render(
      entity({ file: { status: 'draft', approvedAt: null, nextReviewAt: null } }),
      file({ status: 'draft', sentAt: null, sectionsLeft: 2, mayAct: false }),
      [],
    )
    expect(buttons(host)).toEqual([])
  })

  it('leaves nothing to do while 1vest reviews a sent update (11 b, 12 e)', () => {
    const host = render(
      entity({ file: { status: 'in_review', approvedAt: null, nextReviewAt: null } }),
      file({ status: 'in_review', sentAt: '2026-12-14T09:00:00.000Z', sentAsUpdate: true }),
    )
    expect(host.querySelector('.iv-badge')?.textContent).toBe('En revue par 1vest')
    expect(plain(host)).toContain(
      'Mise à jour envoyée le 14/12/2026. 1vest la revoit : rien à faire pour le moment.',
    )
    expect(plain(host)).toContain('Fixée après cette revue')
    expect(host.querySelector('a[href="/profil/aide?sujet=investor_file"]')?.textContent).toBe(
      'Écrire à 1vest',
    )
    // 11 b: « Voir le dossier » and the link to write, nothing to fill.
    expect(buttons(host)).toEqual(['Voir le dossier'])
    expect(href(host, 'Voir le dossier')).toBe('/entites/h-sc/dossier')
    expect(cls(host, 'Voir le dossier')).toContain('iv-button--tertiary')
  })

  it('says a first sending is in review until the approval (11 b)', () => {
    const host = render(
      entity({ file: { status: 'in_review', approvedAt: null, nextReviewAt: null } }),
      file({ status: 'in_review', sentAt: '2026-12-10T09:00:00.000Z' }),
      [],
    )
    expect(plain(host)).toContain(
      'Envoyé le 10/12/2026. 1vest le revoit : rien à faire pour le moment.',
    )
    expect(plain(host)).toContain('Fixée à la validation du dossier')
  })

  it('shows 1vest’s request on a file to correct (11 c)', () => {
    const host = render(
      entity({ file: { status: 'info_requested', approvedAt: null, nextReviewAt: null } }),
      file({
        status: 'info_requested',
        sentAt: '2026-12-10T09:00:00.000Z',
        returned: {
          at: '2026-12-12T09:00:00.000Z',
          subject: 'Statuts',
          message: 'Les statuts déposés ne sont pas signés. Déposez la version signée.',
        },
      }),
      [],
    )
    expect(host.querySelector('.iv-badge')?.textContent).toBe('À corriger')
    expect(plain(host)).toContain('1vest demande une correction')
    expect(plain(host)).toContain('Les statuts déposés ne sont pas signés.')
    expect(plain(host)).toContain('Envoyé le 10/12/2026, retourné le 12/12/2026')
    // 11 c: « Voir le dossier » and « Corriger », at the section 1vest returned.
    expect(buttons(host)).toEqual(['Voir le dossier', 'Corriger'])
    expect(href(host, 'Corriger')).toBe('/entites/h-sc/dossier?section=next')
  })

  it('says a file not approved, with no review and no update (11 d)', () => {
    const host = render(
      entity({ file: { status: 'rejected', approvedAt: null, nextReviewAt: null } }),
      file({ status: 'rejected', rejectedAt: '2026-12-12T09:00:00.000Z' }),
      [],
    )
    expect(host.querySelector('.iv-badge')?.textContent).toBe('Non validé')
    expect(host.querySelector('.iv-badge')?.className).toContain('iv-badge--error')
    expect(plain(host)).toContain('1vest n’a pas validé ce dossier le 12/12/2026.')
    expect(plain(host).includes('Prochaine revue')).toBe(false)
    expect(plain(host)).toContain(
      'Aucune souscription pour le moment : aucune ne peut être signée pour cette entité',
    )
    expect(buttons(host).includes('Mettre à jour')).toBe(false)
    expect(buttons(host).includes('Voir le dossier')).toBe(true)
  })

  it('draws no « Mettre à jour » nor « Corriger » for a reader who may not fill the file', () => {
    const host = render(entity(), file({ mayAct: false }))
    expect(buttons(host)).toEqual(['Voir le dossier'])
    const asked = render(
      entity({ file: { status: 'info_requested', approvedAt: null, nextReviewAt: null } }),
      file({ status: 'info_requested', mayAct: false }),
      [],
    )
    expect(buttons(asked)).toEqual(['Voir le dossier'])
  })

  it('gives the badge from the status and the review date', () => {
    // Paris days: 22:00 UTC on the 13th is still the 13th, 23:00 UTC is the 14th.
    expect(badgeOf('approved', '2026-12-13T22:00:00.000Z', TODAY)).toBe('review_due')
    expect(badgeOf('approved', '2026-12-13T23:00:00.000Z', TODAY)).toBe('up_to_date')
    expect(badgeOf('approved', null, TODAY)).toBe('up_to_date')
    expect(badgeOf('update_due', '2029-01-01', TODAY)).toBe('review_due')
    expect(badgeOf('restricted', null, TODAY)).toBe('review_due')
    expect(badgeOf('submitted', null, TODAY)).toBe('in_review')
  })
})
