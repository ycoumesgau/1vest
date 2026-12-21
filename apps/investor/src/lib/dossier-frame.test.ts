import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { EntityFile, EntityFileSection } from './entity-file'

// The group as the session reads it: what `core` serves, stood in for.
const read = vi.hoisted(() => ({ gid: 'g-montclar' as string | null, group: null as unknown }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found')
  },
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('@/lib/group', () => ({
  groupId: async () => read.gid,
  readGroup: async () => read.group,
}))
// `core`'s reads of the file and its identity, for a member of the entity alone.
const own = vi.hoisted(() => ({
  file: null as unknown,
  identity: null as unknown,
  // INV-71's update as `core` reads it: its cards, a change open on one of them.
  update: { cards: [] } as unknown,
}))
vi.mock('@/lib/tunnel', () => ({ readEntityFile: async () => own.file }))
vi.mock('@/lib/entity-identity-read', () => ({ readEntityIdentity: async () => own.identity }))
vi.mock('@/lib/entities', () => ({ readEntityUpdate: async () => own.update }))

const {
  badgeOf,
  changeLine,
  ENTITIES,
  entityFrame,
  entryOf,
  fillsIn,
  nextSection,
  preparingIn,
  returnOf,
  spaceOf,
  updateOf,
} = await import('./dossier-frame')

// Texts as keys, their values appended: what a page says, without the dictionaries.
const x = {
  l: 'fr',
  say: (key: string, values?: Record<string, string | number>) =>
    values ? `${key}${JSON.stringify(values)}` : key,
  day: (at: string | Date) => String(at).slice(0, 10),
} as unknown as Parameters<typeof entityFrame>[1]

const section = (
  key: EntityFileSection['key'],
  statuses: string[],
  state: EntityFileSection['state'] = 'open',
) =>
  ({
    key,
    state,
    items: statuses.map((status, i) => ({ id: `${key}-${i}`, status })),
  }) as unknown as EntityFileSection
const file = (...sections: EntityFileSection[]) => ({ sections }) as Pick<EntityFile, 'sections'>

describe('`?section=next`: the section to correct, else the first with something left', () => {
  it('takes a piece to replace before one to provide, in core’s order', () => {
    expect(
      nextSection(
        file(
          section('people', ['requested']),
          section('identity', ['accepted']),
          section('tax', ['refused']),
        ),
      ),
    ).toBe('tax')
    expect(
      nextSection(file(section('people', ['in_review']), section('identity', ['requested']))),
    ).toBe('identity')
  })

  it('then a section still open; never another section than the one to correct', () => {
    expect(
      nextSection(
        file(
          section('people', ['accepted'], 'complete'),
          section('funds_and_account', ['accepted']),
        ),
      ),
    ).toBe('funds_and_account')
    // « Détention et contrôle » to correct has its page outside an order too (#1224).
    expect(
      nextSection(
        file(
          section('ownership', ['refused']),
          section('people', ['accepted'], 'complete'),
          section('funds_and_account', ['requested']),
        ),
      ),
    ).toBe('ownership')
    expect(nextSection(file(section('identity', ['accepted'], 'in_review')))).toBeNull()
  })
})

describe('Where INV-71’s link leads (#1176)', () => {
  const dossier = '/entites/h-1/dossier'

  it('opens the section asked, carrying `retour=mise-a-jour` alone', () => {
    expect(entryOf(dossier, { section: 'identity' }, null)).toBe(`${dossier}/identite`)
    expect(entryOf(dossier, { section: 'people', retour: 'mise-a-jour' }, null)).toBe(
      `${dossier}/personnes?retour=mise-a-jour`,
    )
    expect(entryOf(dossier, { section: 'tax', retour: 'https://ailleurs.example' }, null)).toBe(
      `${dossier}/fiscalite`,
    )
    expect(
      entryOf(dossier, { section: 'next' }, file(section('funds_and_account', ['requested']))),
    ).toBe(`${dossier}/origine`)
  })

  it('stays on INV-61 for an unknown section, or nothing left', () => {
    expect(entryOf(dossier, { section: 'ownership' }, null)).toBe(`${dossier}/detention`)
    expect(entryOf(dossier, { section: 'constructor' }, null)).toBeNull()
    expect(entryOf(dossier, { section: ['identity'] }, null)).toBeNull()
    expect(entryOf(dossier, { section: 'next' }, null)).toBeNull()
    expect(returnOf(['mise-a-jour'])).toBe('dossier')
  })
})

/** Montclar's group as its session reads it: one entity, validated. */
function montclar() {
  read.gid = 'g-montclar'
  read.group = {
    contact: { name: 'Grégoire Aubertin-Lesueur', email: 'g@exemple.fr', phone: null },
    entities: [
      {
        holderId: 'h-aubrelle',
        name: 'Montclar Aubrelle SAS',
        legalForm: 'SAS',
        registration: { siren: true, number: '900000033' },
        city: 'Lyon',
        file: {
          status: 'approved',
          approvedAt: '2026-12-14T10:00:00Z',
          nextReviewAt: '2029-12-14T00:00:00Z',
        },
      },
    ],
  }
}

describe('An entity’s frame outside any order', () => {
  beforeEach(montclar)

  it('names the entity from its group, keys its file by the holder, and has no phase', async () => {
    const frame = await entityFrame('h-aubrelle', x)
    expect(frame).toMatchObject({
      key: 'entity_h-aubrelle',
      dossier: '/entites/h-aubrelle/dossier',
      back: { href: '/entites/h-aubrelle/dossier', to: 'dossier' },
      phases: null,
      who: null,
      order: null,
      name: 'Montclar Aubrelle SAS',
      approvedAt: '2026-12-14T10:00:00Z',
      nextReviewAt: '2029-12-14T00:00:00Z',
      // INV-71's card line: the form, the SIREN spaced by three, the city (v61 1).
      line: 'SAS · inv.group.entity.siren{"number":"900 000 033"} · Lyon',
    })
    expect((await entityFrame('h-aubrelle', x, 'update')).back).toEqual({
      href: updateOf('h-aubrelle'),
      to: 'update',
    })
  })

  it('answers 404 for an entity its group does not hold, or without a group', async () => {
    own.file = null
    await expect(entityFrame('h-other', x)).rejects.toThrow('not found')
    read.gid = null
    await expect(entityFrame('h-aubrelle', x)).rejects.toThrow('not found')
  })

  it('frames the entity for a member of it alone, as `core` serves its file (#1176)', async () => {
    // A signatory invited with the tax form: a grant on the holder, no group.
    read.gid = null
    own.file = { holderId: 'h-aubrelle', status: 'draft' }
    own.identity = { registry: { legalName: 'Montclar Aubrelle SAS', legalForm: 'SAS' } }
    expect(await entityFrame('h-aubrelle', x)).toMatchObject({
      key: 'entity_h-aubrelle',
      dossier: '/entites/h-aubrelle/dossier',
      name: 'Montclar Aubrelle SAS',
      line: 'SAS',
      contact: null,
      order: null,
    })
    own.file = null
  })
})

describe('The space’s frame of a page outside an order (D1 (suite) v61)', () => {
  beforeEach(montclar)

  it('heads INV-61 with « Entités », the file’s title, INV-71’s badge and the card’s line', async () => {
    const frame = await entityFrame('h-aubrelle', x)
    const space = spaceOf(frame, x, 'info_requested')
    expect(space).toEqual({
      head: {
        title: 'inv.ef.title{"name":"Montclar Aubrelle SAS"}',
        phone: 'inv.ex.phone',
        back: { href: ENTITIES, label: 'inv.ex.back.entities' },
        badge: { tone: 'warning', label: 'inv.ex.badge.info_requested' },
        line: frame.line,
        lead: true,
      },
      sent: '/entites/h-aubrelle/dossier?envoye=',
      update: null,
      later: null,
    })
  })

  it('heads a section with its title, back to the file, and lands its send on INV-61', async () => {
    const space = spaceOf(await entityFrame('h-aubrelle', x), x, 'draft', {
      title: 'Identité',
      card: 'identity',
    })
    expect(space?.head).toMatchObject({
      title: 'Identité',
      back: {
        href: '/entites/h-aubrelle/dossier',
        label: 'inv.ef.title{"name":"Montclar Aubrelle SAS"}',
      },
      badge: null,
      line: 'Montclar Aubrelle SAS',
      lead: false,
    })
    expect(space?.later).toBe('inv.ei.foot.back')
    expect(space?.update).toBeNull()
  })

  it('from the update, leads back to it alone and sends nothing (v61 4)', async () => {
    own.update = { cards: [{ key: 'identity', edit: null }] }
    const space = spaceOf(await entityFrame('h-aubrelle', x, 'update'), x, 'update_due', {
      title: 'Identité',
      card: 'identity',
    })
    expect(space?.head.back).toEqual({
      href: updateOf('h-aubrelle'),
      label: 'inv.ex.back.update',
    })
    expect(space?.head.line).toBe('inv.ex.meta.update{"name":"Montclar Aubrelle SAS"}')
    expect(space?.sent).toBeNull()
    expect(space?.update).toEqual({
      href: updateOf('h-aubrelle'),
      label: 'inv.ex.foot.back.update',
      save: null,
    })
  })

  it('from the update, saves the card once its change is open, locked while nothing changed (v61 4 a-b)', async () => {
    own.update = {
      cards: [{ key: 'funds_and_account', edit: { startedAt: 'x', byYou: true, changes: [] } }],
    }
    const frame = await entityFrame('h-aubrelle', x, 'update')
    expect(fillsIn(frame, true, 'funds_and_account')).toBe(true)
    expect(fillsIn(frame, true, 'identity')).toBe(false)
    expect(fillsIn(frame, false, 'funds_and_account')).toBe(false)
    const none = spaceOf(frame, x, 'update_due', { title: 'Compte', card: 'funds_and_account' })
    expect(none?.update?.save).toEqual({
      holderId: 'h-aubrelle',
      card: 'funds_and_account',
      label: 'inv.ex.upd.save',
      say: 'inv.ex.upd.none',
      count: null,
      owing: 'inv.ex.upd.owing',
      blocked: true,
      failed: 'inv.ex.upd.save.failed',
      retry: 'inv.ex.upd.retry',
    })
    own.update = {
      cards: [
        {
          key: 'funds_and_account',
          edit: {
            startedAt: 'x',
            byYou: true,
            changes: [{ kind: 'field', block: 'bank_details', field: 'iban', readOnNew: true }],
          },
        },
      ],
    }
    const one = spaceOf(await entityFrame('h-aubrelle', x, 'update'), x, 'update_due', {
      title: 'Compte',
      card: 'funds_and_account',
    })
    expect(one?.update?.save?.blocked).toBe(false)
    expect(one?.update?.save?.say).toBe(
      'inv.ex.upd.changes.one{"n":1,"list":"inv.ex.upd.read.bank_details{\\"name\\":\\"inv.ex.upd.field.bank_details.iban\\"}"}',
    )
    // The count alone, before what the section still owes (v67 6 b).
    expect(one?.update?.save?.count).toBe('inv.ex.upd.count.one{"n":1}')
  })

  it('from an update no longer open, leads back to its page', async () => {
    own.update = null
    await expect(entityFrame('h-aubrelle', x, 'update')).rejects.toThrow(
      `redirect ${updateOf('h-aubrelle')}`,
    )
  })

  it('names each change once, in the page’s order, three at most then « et n autres » (v67 1)', () => {
    expect(
      changeLine(
        [
          { kind: 'person', how: 'added', name: 'A. B.' },
          { kind: 'powers', name: 'C. D.' },
          { kind: 'rule' },
        ],
        'people',
        x,
      ),
    ).toBe(
      'inv.ex.upd.changes.many{"n":3,"list":"inv.ex.upd.person.added{\\"name\\":\\"A. B.\\"}, inv.ex.upd.powers{\\"name\\":\\"C. D.\\"}, inv.ex.upd.rule"}',
    )
    const links = (['added', 'removed', 'changed', 'piece', 'changed'] as const).map((how, i) => ({
      kind: 'link' as const,
      how,
      name: `P${i}`,
    }))
    expect(changeLine(links, 'ownership', x)).toBe(
      'inv.ex.upd.changes.many{"n":5,"list":"inv.ex.upd.more.many{\\"list\\":\\"inv.ex.upd.link.added{\\\\\\"name\\\\\\":\\\\\\"P0\\\\\\"}, inv.ex.upd.link.removed{\\\\\\"name\\\\\\":\\\\\\"P1\\\\\\"}, inv.ex.upd.link.changed{\\\\\\"name\\\\\\":\\\\\\"P2\\\\\\"}\\",\\"n\\":2}"}',
    )
    expect(
      changeLine(
        [{ kind: 'field', block: 'identity', field: 'answers.unknown', readOnNew: false }],
        'identity',
        x,
      ),
    ).toBe('inv.ex.upd.changes.one{"n":1,"list":"inv.ex.upd.block.identity"}')
    // A fund's type changed in « Nature de l'entité » (#1298) is named as such.
    expect(
      changeLine(
        [{ kind: 'field', block: 'identity', field: 'fundType', readOnNew: false }],
        'identity',
        x,
      ),
    ).toBe('inv.ex.upd.changes.one{"n":1,"list":"inv.ex.upd.field.identity.fundType"}')
  })

  it('is none inside an order', async () => {
    const frame = { ...(await entityFrame('h-aubrelle', x)), order: { id: 'o' } }
    expect(spaceOf(frame as Parameters<typeof spaceOf>[0], x, 'draft')).toBeNull()
  })

  it('gives each status INV-71’s word and colour, and none to an unknown one', () => {
    expect(badgeOf('draft', x)).toEqual({ tone: 'plain', label: 'inv.ex.badge.draft' })
    expect(badgeOf('submitted', x)?.tone).toBe('info')
    expect(badgeOf('in_review', x)?.label).toBe('inv.ex.badge.review')
    expect(badgeOf('rejected', x)?.tone).toBe('error')
    expect(badgeOf('approved', x)).toEqual({ tone: 'success', label: 'inv.ex.badge.approved' })
    expect(badgeOf('update_due', x)).toBeNull()
    expect(badgeOf(null, x)).toBeNull()
  })
})

describe('A section page on an overdue file (#1224)', () => {
  it('opens from INV-71’s update alone; inside an order or from INV-61 it is the file’s to say', () => {
    const update = { back: { href: '/u', to: 'update' as const } }
    const dossier = { back: { href: '/d', to: 'dossier' as const } }
    expect(preparingIn(update, 'restricted')).toBe(true)
    expect(preparingIn(dossier, 'restricted')).toBe(false)
    expect(preparingIn(dossier, 'update_due')).toBe(true)
    expect(preparingIn(update, 'approved')).toBe(false)
  })
})
