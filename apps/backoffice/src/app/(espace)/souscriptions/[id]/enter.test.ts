import { beforeEach, describe, expect, it, vi } from 'vitest'

// The page's halves of « Une pièce reçue, sans champ » (D3 v136 `-piece`, `-piece-classee`),
// with `core` and the dialog stood in for: what the dialog is given, and what the toast says.
const core = vi.hoisted(() => ({
  bo: { holderDocuments: vi.fn(), fileChoices: vi.fn(), payments: vi.fn() },
}))
vi.mock('../../../../lib/core', () => core)
vi.mock('../../../../lib/subjects', () => ({ adviserOf: async () => ({ name: null }) }))
vi.mock('../../_parts/enter', () => ({
  EnterDialog: (props: unknown) => props,
  EnterDone: (props: unknown) => props,
}))

const { formatsOf } = await import('../../../../lib/formats')
const { EnterOpenDialog, EnterSaved } = await import('./enter')

const w = { ...formatsOf('fr'), me: null } as unknown as Parameters<typeof EnterSaved>[0]['w']
const her = { person: { civility: 'Mme', lastName: 'Aubrac', firstNames: 'Mathilde' } }
const him = { person: { civility: 'M.', lastName: 'Lormel', firstNames: 'Benoît' } }
const props = <T>(element: unknown) => (element as { props: T }).props

beforeEach(() => {
  core.bo.holderDocuments.mockReset()
  core.bo.fileChoices.mockResolvedValue(null)
  core.bo.payments.mockResolvedValue(null)
})

describe('the toast of a piece classed (D3 v136 `-piece-classee`)', () => {
  const saved = (query: Record<string, string>, holder: typeof her | null = her) =>
    EnterSaved({
      s: { status: 'under_review', holderId: 'h1' },
      holder: holder as never,
      file: null,
      name: holder === him ? 'Benoît Lormel' : 'Mathilde Aubrac',
      here: '/souscriptions/s1',
      query,
      w,
    })

  it('names the piece by the title core keeps, read back by its id', async () => {
    core.bo.holderDocuments.mockResolvedValue([
      { id: 'd0', title: 'Autre pièce', publishedAt: '2026-11-30T10:00:00Z' },
      { id: 'd1', title: 'Lettre du 10/11/2026', publishedAt: '2026-12-01T09:00:00Z' },
    ])
    const done = props<{ title: string; text: string }>(
      await saved({ fait: 'enter.piece', piece: 'd1', title: 'Inventé' }),
    )
    expect(core.bo.holderDocuments).toHaveBeenCalledWith('h1')
    expect([done.title, done.text]).toEqual([
      'Pièce classée',
      '« Lettre du 10/11/2026 » rejoint les documents de Mathilde Aubrac, qui en est avertie.',
    ])
  })

  it('says the piece by his gender, without a title it cannot read back', async () => {
    core.bo.holderDocuments.mockResolvedValue([
      { id: 'd0', title: 'Autre pièce', publishedAt: '2026-11-30T10:00:00Z' },
    ])
    const unknown = props<{ text: string }>(await saved({ fait: 'enter.piece', piece: 'd9' }, him))
    const none = props<{ text: string }>(await saved({ fait: 'enter.piece' }, him))
    const titled = props<{ text: string }>(await saved({ fait: 'enter.piece', piece: 'd0' }, him))
    expect([unknown.text, none.text, titled.text]).toEqual([
      'La pièce rejoint les documents de Benoît Lormel, qui en est averti.',
      'La pièce rejoint les documents de Benoît Lormel, qui en est averti.',
      '« Autre pièce » rejoint les documents de Benoît Lormel, qui en est averti.',
    ])
  })
})

it('says nothing of a piece still held: a link alone does not class it', async () => {
  core.bo.holderDocuments.mockResolvedValue([{ id: 'd2', title: 'Retenue', publishedAt: null }])
  const toast = await EnterSaved({
    s: { status: 'under_review', holderId: 'h1' },
    holder: her as never,
    file: null,
    name: 'Mathilde Aubrac',
    here: '/souscriptions/s1',
    query: { fait: 'enter.piece', piece: 'd2' },
    w,
  })
  expect(toast).toBe(null)
})

describe('the dialog’s piece entry (D3 v136 `-piece`)', () => {
  const opened = async (holder: typeof her) =>
    props<{ entries: Record<string, unknown>[] }>(
      await EnterOpenDialog({
        s: { id: 's1', status: 'payment_pending', holderId: 'h1', actions: [] } as never,
        holder: holder as never,
        file: { staffEnters: ['contact'], blocks: [] } as never,
        name: holder === her ? 'Mathilde Aubrac' : 'Benoît Lormel',
        here: '/souscriptions/s1',
        query: { saisir: 'piece' },
        w,
      }),
    )

  it('gives the piece its notes, title and button by her gender, and no other entry', async () => {
    const { entries } = await opened(her)
    const piece = entries.find((e) => e.key === 'piece')
    const other = entries.find((e) => e.key !== 'piece')
    expect(piece).toMatchObject({
      form: 'none',
      // Filed, never read (D3 v136: « Déposé par vous »).
      read: false,
      label: 'Une pièce reçue, sans champ',
      hint: expect.stringContaining('Mathilde Aubrac la voit dans son espace et en est avertie.'),
      note: 'L’ordre est déjà envoyé : la souscription garde son statut. La cliente voit la pièce et son titre, jamais le motif.',
      piece: {
        names: ['Mathilde Aubrac', 'Aubrac', 'Mathilde'],
        label: 'Titre dans ses documents',
        submit: 'Classer la pièce',
      },
    })
    expect([!!other, 'piece' in (other ?? {})]).toEqual([true, false])
  })

  it('says him in his', async () => {
    const piece = (await opened(him)).entries.find((e) => e.key === 'piece')
    expect(piece).toMatchObject({
      hint: expect.stringContaining('Benoît Lormel la voit dans son espace et en est averti.'),
      note: expect.stringContaining('Le client voit la pièce'),
      piece: { names: ['Benoît Lormel', 'Lormel', 'Benoît'] },
    })
  })
})
