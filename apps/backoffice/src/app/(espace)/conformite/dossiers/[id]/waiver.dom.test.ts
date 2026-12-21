// @vitest-environment happy-dom
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// BO-41 « Pièces » beyond a piece to accept (#1000 D3 v210, #1192 D3 v227): `core` stood in for.
vi.mock('@1vest/portal/server', () => ({ callCore: vi.fn(), caller: vi.fn() }))
vi.mock('../../../actions', () => ({ requirementAction: vi.fn() }))

const { formatsOf } = await import('../../../../../lib/formats')
const { Pieces, toDecide } = await import('./parts')

type Props = Parameters<typeof Pieces>[0]
const w = { ...formatsOf('fr'), me: { user: { id: 'me' } } } as unknown as Props['w']
const ENTITY = 'Corbélie Participations SAS'
const ASKED = {
  at: '2026-11-05T13:12:00Z',
  byId: 'paul',
  by: 'Paul Estève',
  text: 'Pas de pacte.',
}

const show = (
  requirements: Record<string, unknown>[],
  selected: number,
  opts: { canWaive?: boolean; canDecide?: boolean; conflict?: boolean } = {},
) => {
  document.body.innerHTML = renderToStaticMarkup(
    createElement(Pieces, {
      file: { id: 'f1', requirements, blocks: [] } as unknown as Props['file'],
      selected: requirements[selected] as unknown as Props['selected'],
      here: '/conformite/dossiers/f1?onglet=pieces',
      canDecide: opts.canDecide ?? true,
      canWaive: opts.canWaive ?? true,
      conflict: opts.conflict ?? false,
      entity: ENTITY,
      namer: (id) => (id === 'me' ? 'Isabelle K. (vous)' : id ? 'Isabelle K.' : null),
      w,
    }),
  )
  return (document.body.textContent ?? '').replace(/ | /g, ' ')
}

const asked = {
  id: 'p1',
  kind: 'shareholders_agreement',
  status: 'waiver_requested',
  addresseeRole: 'lp_preparer',
  waiverRequestReason: 'Pas de pacte.',
  waiver: { asked: ASKED, refused: null },
}

describe('a waiver the team asked (D3 v210 `BO-42-dispense-etats`, #1000)', () => {
  it('counts as a piece to do, and is never one to accept', () => {
    expect(toDecide(asked as never)).toBe(true)
    const text = show([asked], 0)
    expect(text).toContain('Aucune pièce : dispense demandée')
    expect(text).toContain(`Paul Estève, préparateur de l’équipe de ${ENTITY}, le 05/11/2026`)
    expect(text).toContain('« Non applicable ». Pas de pacte.')
    expect(text).toContain('1 pièce sur 1 reste à contrôler.')
    expect(document.querySelector('button[value="accept"]')).toBeNull()
    const links = [...document.querySelectorAll('.iv-review__fields a')].map((a) =>
      a.getAttribute('href'),
    )
    expect(links).toEqual([
      '/conformite/dossiers/f1?onglet=pieces&piece=p1&dispense=donner',
      '/conformite/dossiers/f1?onglet=pieces&piece=p1&dispense=refuser',
    ])
  })

  it('is compliance’s alone: anyone else reads it, with no button', () => {
    const text = show([asked], 0, { canWaive: false, canDecide: false })
    expect(text).toContain('La décision revient à la conformité.')
    expect(document.querySelectorAll('.iv-review__fields a')).toHaveLength(0)
  })

  it('says it waived, by whom, and that nothing is left to do', () => {
    const waived = {
      ...asked,
      status: 'waived',
      waiverRequestReason: 'Pas de pacte.',
      waivedReason: 'Les statuts règlent seuls les relations.',
      decidedBy: 'me',
      decidedAt: '2026-11-05T15:40:00Z',
    }
    const text = show([waived], 0)
    expect(text).toContain('Pièce dispensée')
    expect(text).toContain('Dispensée par')
    expect(text).toContain('Isabelle K. (vous), le 05/11/2026')
    expect(text).toContain('Les statuts règlent seuls les relations.')
    expect(text).toContain(
      'Dispensée par vous le 05/11/2026. Rien d’autre à faire sur cette pièce.',
    )
  })

  it('says it asked again after a refusal, the message in its thread', () => {
    const again = {
      ...asked,
      status: 'requested',
      waiverRequestReason: null,
      waiver: {
        asked: ASKED,
        refused: { at: '2026-11-05T15:40:00Z', byId: 'me', by: 'Isabelle K.', text: 'Déposez-le.' },
      },
    }
    expect(toDecide(again as never)).toBe(false)
    const text = show([again], 0)
    expect(text).toContain('Pièce demandée de nouveau')
    // The list says « Demandée », as the panel announced it; no file in the toolbar.
    expect(document.querySelector('.iv-review__item small')?.textContent).toBe('Demandée')
    expect(document.querySelector('.iv-review__tools b')?.textContent).toBe('Aucun fichier')
    expect(text).toContain('Par Paul Estève, le 05/11/2026 à')
    expect(text).toContain('Déposez-le.')
    expect(text).toContain('La pièce attend l’équipe.')
  })

  it('leaves a piece compliance waived on its own as it was', () => {
    const text = show(
      [{ id: 'p2', kind: 'id_document', status: 'waived', waivedReason: 'x', waiver: null }],
      0,
    )
    expect(text).not.toContain('Pièce dispensée')
    expect(text).toContain('Champs du dossier')
  })
})

describe('a piece whose section the client reviews (D3 v227, #1192)', () => {
  const held = (status: string, id: string) => ({
    id,
    kind: 'source_of_funds_statement',
    status,
    held: 'section_to_review',
    heldReason: {
      kind: 'left',
      payer: 'SC Montclar Patrimoine',
      entity: ENTITY,
      at: '2026-11-12T08:41:00Z',
    },
  })
  const list = [
    { id: 'a', kind: 'id_document', status: 'received' },
    held('in_review', 'h1'),
    held('in_review', 'h2'),
  ]

  it('is out of the count, says why in place of the decision, and links the ownership', () => {
    const text = show(list, 1)
    const icon = document.querySelector('.iv-review__item[aria-current] .iv-i')
    expect(icon?.getAttribute('style')).toContain('--iv-icon-history')
    expect(icon?.className).toBe('iv-i')
    expect(text).toContain('Le client revoit la section')
    expect(text).toContain(
      'Motif : SC Montclar Patrimoine, l’entité qui paie, n’est plus dans la détention validée depuis le 12/11/2026.',
    )
    expect(document.querySelector('a[href="/conformite/entites/f1"]')).not.toBeNull()
    expect(document.querySelector('button[value="accept"]')).toBeNull()
    expect(text).toContain(
      '1 pièce sur 3 reste à contrôler. 2 pièces attendent le client ; elles reviennent à contrôler à son prochain envoi de la section.',
    )
  })

  it('says the decision refused for it, in place of the buttons', () => {
    const text = show(list, 1, { conflict: true })
    expect(text).toContain('La pièce n’est plus à décider.')
    expect(text).toContain('Rien n’a été enregistré')
  })

  it('reads back to check once sent again, with its day, and is to decide again', () => {
    const back = { id: 'r1', kind: 'source_of_funds_statement', status: 'in_review' }
    const text = show(
      [
        { ...back, returnedAt: '2026-11-13T09:05:00Z' },
        { ...back, id: 'r2' },
      ],
      0,
    )
    expect(text).toContain('À contrôler · renvoyée le 13/11/2026')
    expect(text.match(/renvoyée le/g)?.length).toBe(1)
    expect(document.querySelector('button[value="accept"]')).not.toBeNull()
  })
})
