import { keys, type MessageKey } from '@1vest/i18n'
import type { BadgeTone, Phases } from '@1vest/ui'
import { notFound, redirect } from 'next/navigation'
import {
  type EditChange,
  readEntityUpdate,
  type UpdateCard,
  type UpdateCardKey,
} from '@/lib/entities'
import type { EntityFile, EntityFileSection } from '@/lib/entity-file'
import { readEntityIdentity } from '@/lib/entity-identity-read'
import { dossierPath, entityKey, type FileKey, holderOf } from '@/lib/file-key'
import { groupId, readGroup } from '@/lib/group'
import type { Texts } from '@/lib/text'
import { indexOf, phasePath, phasesOf, readEntityFile, readTunnel, whoActsOf } from '@/lib/tunnel'

/** The sections that have a page, by the slug of their address (`?section=` in INV-71's links). */
export const SECTION_SLUGS = {
  identity: 'identite',
  ownership: 'detention',
  people: 'personnes',
  tax: 'fiscalite',
  funds_and_account: 'origine',
} as const
export type PagedSection = keyof typeof SECTION_SLUGS

/** « Entités » (INV-71). */
export const ENTITIES = '/entites'
/** An entity's update (INV-71). */
export const updateOf = (holderId: string) => `/entites/${holderId}/mise-a-jour`

/** Where a section page goes back to: INV-61, or INV-71's update of the entity (`retour`). */
export type Return = 'dossier' | 'update'

/** `?retour=` as INV-71 passes it: « mise-a-jour » alone means anything; any other is the file. */
export const returnOf = (value: unknown): Return => (value === 'mise-a-jour' ? 'update' : 'dossier')

/** The statuses in which a section's page opens to the team: its file open to it. */
export const PREPARING: readonly string[] = ['draft', 'info_requested', 'update_due']

/**
 * Whether a section's page opens to the team: its file open to it, or, from INV-71's update
 * alone, that update overdue (`restricted`, `core`'s `TEAM_OPEN`, #1224). Inside an order or from
 * INV-61, a restricted file's section is read from the file's page, as before.
 */
export const preparingIn = (frame: Pick<DossierFrame, 'back'>, status: string | null) =>
  PREPARING.includes(status ?? '') || (status === 'restricted' && frame.back.to === 'update')

/** The card's change opened from INV-71's update ((suite) v61 4), or null. */
export const editIn = (frame: Pick<DossierFrame, 'update'>, card: UpdateCardKey) =>
  frame.update?.cards.find((c) => c.key === card)?.edit ?? null

/**
 * Whether the section page lets its reader fill: a member who may; from INV-71's update, once
 * « Modifier » opened the card's change (D1 (suite) v61 4 a), else the section is read.
 */
export const fillsIn = (
  frame: Pick<DossierFrame, 'back' | 'update'>,
  canFill: boolean,
  card: UpdateCardKey,
): boolean => canFill && (frame.back.to !== 'update' || !!editIn(frame, card))

/** A section's read from INV-71's update with no change open: every right off, as read only. */
export const heldIn = <T extends { can: Record<string, boolean> }>(
  frame: Pick<DossierFrame, 'back' | 'update'>,
  read: T,
  card: UpdateCardKey,
): T =>
  frame.back.to === 'update' && !editIn(frame, card)
    ? { ...read, can: Object.fromEntries(Object.keys(read.can).map((k) => [k, false])) as T['can'] }
    : read

/**
 * What frames a dossier page: the file's key, INV-61's address and where a section goes back to;
 * inside an order, its tunnel's phases and « À vous » line; outside one (INV-71 « Entités »,
 * #1176), none, the entity named from its group's read.
 */
export type DossierFrame = {
  key: FileKey
  /** INV-61's address; a section's page is below it. */
  dossier: string
  /** Where a section page's back link and bar lead: INV-61, or the entity's update. */
  back: { href: string; to: Return }
  phases: Phases | null
  at: number
  who: ReturnType<typeof whoActsOf>
  contact: { name: string; position?: string | null; email: string; phone: string | null } | null
  /** The entity's name, when known. */
  name: string | null
  /** When 1vest validated the entity's file, when known. */
  approvedAt: string | null
  /** Outside an order: « SAS · SIREN (fictif) 900 000 033 · Lyon », as INV-71's card says it. */
  line: string | null
  /** Outside an order: the validated file's next review, when known. */
  nextReviewAt: string | null
  /** From INV-71's update: its cards as `core` reads them (their changes open); else null. */
  update: { cards: UpdateCard[] } | null
  /** The order's frame, for INV-61's foot (« Continuer »): null outside an order. */
  order: {
    id: string
    status: string
    tunnel: NonNullable<Awaited<ReturnType<typeof readTunnel>>>
  } | null
}

/**
 * An order's frame: its tunnel, whose phase 2 must be open (else its current screen). The page
 * 404s when `core` refuses the order.
 */
export async function orderFrame(id: string, x: Texts): Promise<DossierFrame> {
  const tunnel = await readTunnel(id)
  if (!tunnel) notFound()
  const dossier = phasePath(id, 'entity_file')
  const phase = tunnel.phases.find((p) => p.key === 'entity_file')
  if (!phase || phase.state === 'locked' || !dossier)
    redirect((tunnel.current && phasePath(id, tunnel.current)) || '/')
  return {
    key: id,
    dossier,
    back: { href: dossier, to: 'dossier' },
    phases: phasesOf(tunnel, x),
    at: indexOf('entity_file'),
    who: whoActsOf(tunnel, x),
    contact: tunnel.contact ?? null,
    // INV-61 reads the order's vehicle for the chosen entity's name and validation.
    name: tunnel.entity?.name ?? null,
    approvedAt: null,
    line: null,
    nextReviewAt: null,
    update: null,
    order: { id, status: tunnel.status, tunnel },
  }
}

/**
 * An entity's frame outside any order (INV-71 « Entités »): the entity as the session's group
 * reads it; for a member of this entity alone (a signatory invited with the tax form, a viewer:
 * a grant on the holder, no group), as `core` serves its file and its identity. `core` decides
 * the reach: what it refuses answers 404, as an unknown entity.
 */
export async function entityFrame(
  holderId: string,
  x: Texts,
  back: Return = 'dossier',
): Promise<DossierFrame> {
  const gid = await groupId()
  const group = gid ? await readGroup(gid) : null
  const entity = group?.entities.find((e) => e.holderId === holderId)
  const key = entityKey(holderId)
  const dossier = dossierPath(key)
  const backOf = (to: Return): DossierFrame['back'] =>
    to === 'update' ? { href: updateOf(holderId), to: 'update' } : { href: dossier, to: 'dossier' }
  // From the update: its cards, their changes open; none open, the update's page says why.
  const opened = back === 'update' ? await readEntityUpdate(holderId) : null
  if (back === 'update' && !opened) redirect(updateOf(holderId))
  const update = opened ? { cards: opened.cards } : null
  if (!group || !entity) {
    const [file, identity] = await Promise.all([readEntityFile(key), readEntityIdentity(key)])
    if (!file) notFound()
    const registry = identity?.registry
    return {
      key,
      dossier,
      back: backOf(back),
      phases: null,
      at: 0,
      who: null,
      contact: null,
      name: registry?.legalName ?? null,
      approvedAt: null,
      line: [registry?.legalForm].filter(Boolean).join(' · ') || null,
      nextReviewAt: null,
      update,
      order: null,
    }
  }
  return {
    key,
    dossier,
    back: backOf(back),
    phases: null,
    at: 0,
    who: null,
    contact: group.contact,
    name: entity.name,
    approvedAt: entity.file?.approvedAt ?? null,
    line:
      [
        entity.legalForm,
        entity.registration
          ? entity.registration.siren
            ? x.say('inv.group.entity.siren', { number: spaced(entity.registration.number) })
            : entity.registration.number
          : null,
        entity.city,
      ]
        .filter(Boolean)
        .join(' · ') || null,
    nextReviewAt: entity.file?.nextReviewAt ?? null,
    update,
    order: null,
  }
}

const spaced = (number: string) => number.replace(/\s/g, '').replace(/(\d{3})(?=\d)/g, '$1 ')

/**
 * A dossier page in the space's shell, outside any order (D1 (suite) v61, #1214): its head (the
 * back link, the title, the line under it), where a send lands (INV-61 and its toast), and, from
 * INV-71's update, « Revenir à la mise à jour » alone.
 */
export type SpaceView = {
  head: {
    title: string
    /** The phone's bar. */
    phone: string
    back: { href: string; label: string }
    badge: { tone: BadgeTone; label: string } | null
    line: string | null
    /** INV-61: the whole title heads the content on the phone (`MDossierEntiteHorsSouscription`). */
    lead: boolean
  }
  /** INV-61 after a send, with its toast (v61 3 c); none from the update. */
  sent: string | null
  /**
   * From INV-71's update: the foot's way back, in place of the send, and « Enregistrer » once the
   * card's change is open (v61 4 a-c): locked with its reason while nothing changed.
   */
  update: {
    href: string
    label: string
    save: {
      holderId: string
      card: UpdateCardKey
      label: string
      /** « 1 changement : IBAN, lu sur le nouveau RIB », or « Aucun changement pour le moment »; whole at 390 px too (v67 6 a). */
      say: string
      /** « 1 changement », before what the section still owes (v67 6 b); null with no change. */
      count: string | null
      /** « {{count}}, {{owed}} »: the change, then what the section owes (v67 6 b). */
      owing: string
      blocked: boolean
      failed: string
      retry: string
    } | null
  } | null
  /**
   * The foot's way back, in place of « Reprendre plus tard »: « Revenir au dossier » on a section
   * page, « Revenir aux entités » on INV-61 once nothing is to resume (v61 2); null keeps it.
   */
  later: string | null
}

/** « Enregistrer » from the update, once the card's change is open (v61 4 a-c). */
function saveOf(
  frame: DossierFrame,
  card: UpdateCardKey,
  x: Texts,
): NonNullable<SpaceView['update']>['save'] {
  const edit = editIn(frame, card)
  const holderId = holderOf(frame.key)
  if (!edit || !holderId) return null
  return {
    holderId,
    card,
    label: x.say('inv.ex.upd.save'),
    say: edit.changes.length === 0 ? x.say('inv.ex.upd.none') : changeLine(edit.changes, card, x),
    count: edit.changes.length === 0 ? null : changeCount(edit.changes, card, x),
    blocked: edit.changes.length === 0,
    owing: x.say('inv.ex.upd.owing'),
    failed: x.say('inv.ex.upd.save.failed'),
    retry: x.say('inv.ex.upd.retry'),
  }
}

const KNOWN: ReadonlySet<string> = new Set(keys)

/** One change as the bar names it: a field, read on the new piece or typed; a piece; a person. */
function changeWord(c: EditChange, x: Texts): string {
  switch (c.kind) {
    case 'field': {
      const key = `inv.ex.upd.field.${c.block}.${c.field.replace(/^answers\./, '')}`
      const name = KNOWN.has(key)
        ? x.say(key as MessageKey)
        : x.say(`inv.ex.upd.block.${c.block}` as MessageKey)
      return c.readOnNew ? x.say(`inv.ex.upd.read.${c.block}` as MessageKey, { name }) : name
    }
    case 'block_piece':
      return x.say(`inv.ex.upd.piece.${c.block}` as MessageKey)
    case 'item':
      return x.say('inv.ex.upd.item')
    case 'person':
      return x.say(`inv.ex.upd.person.${c.how}`, { name: c.name })
    case 'powers':
      return x.say('inv.ex.upd.powers', { name: c.name })
    case 'link':
      return x.say(`inv.ex.upd.link.${c.how}`, { name: c.name })
    case 'rule':
      return x.say('inv.ex.upd.rule')
  }
}

/** What changed, each once, in the page's order. */
const wordsOf = (changes: readonly EditChange[], x: Texts) => [
  ...new Set(changes.map((c) => changeWord(c, x))),
]

/** At most three in the line, then « et n autres » (D1 (suite) v67 1). */
const SHOWN = 3

/**
 * « 2 changements : siège, activité » (v61 4 a, (suite) v67 1): the count, exact, then what
 * changed in the page's order, at most three, then « et n autres ».
 */
export function changeLine(changes: readonly EditChange[], _card: UpdateCardKey, x: Texts): string {
  const words = wordsOf(changes, x)
  const n = words.length
  const head = words.slice(0, SHOWN).join(', ')
  const list =
    n > SHOWN
      ? x.say(n - SHOWN === 1 ? 'inv.ex.upd.more.one' : 'inv.ex.upd.more.many', {
          list: head,
          n: n - SHOWN,
        })
      : head
  return x.say(n === 1 ? 'inv.ex.upd.changes.one' : 'inv.ex.upd.changes.many', {
    n,
    list,
  })
}

/** « 1 changement », the count alone (v67 6 b: « 1 changement, encore 1 pièce : … »). */
export function changeCount(changes: readonly EditChange[], _card: UpdateCardKey, x: Texts) {
  const n = wordsOf(changes, x).length
  return x.say(n === 1 ? 'inv.ex.upd.count.one' : 'inv.ex.upd.count.many', { n })
}

/** INV-71's card badge for a file's status (v61 1): same word, same colour. */
export function badgeOf(status: string | null, x: Texts): SpaceView['head']['badge'] {
  const tone: Record<string, [BadgeTone, string]> = {
    draft: ['plain', 'draft'],
    info_requested: ['warning', 'info_requested'],
    submitted: ['info', 'review'],
    in_review: ['info', 'review'],
    rejected: ['error', 'rejected'],
    approved: ['success', 'approved'],
  }
  const own = status ? tone[status] : undefined
  return own ? { tone: own[0], label: x.say(`inv.ex.badge.${own[1]}` as MessageKey) } : null
}

/**
 * The space's frame of a page outside an order, or null inside one. `section`: a section page,
 * titled so (INV-62 to INV-66), its back link to INV-61 or to the update; none: INV-61.
 */
export function spaceOf(
  frame: DossierFrame,
  x: Texts,
  status: string | null,
  section?: { title: string; card: UpdateCardKey },
): SpaceView | null {
  if (frame.order) return null
  const name = frame.name ?? ''
  const update = frame.back.to === 'update'
  const fileTitle = x.say('inv.ef.title', { name })
  return {
    head: section
      ? {
          title: section.title,
          phone: section.title,
          back: {
            href: frame.back.href,
            label: update ? x.say('inv.ex.back.update') : fileTitle,
          },
          badge: null,
          line: update ? x.say('inv.ex.meta.update', { name }) : name,
          lead: false,
        }
      : {
          title: fileTitle,
          phone: x.say('inv.ex.phone'),
          back: { href: ENTITIES, label: x.say('inv.ex.back.entities') },
          badge: badgeOf(status, x),
          line: frame.line,
          lead: true,
        },
    sent: update ? null : `${frame.dossier}?envoye=`,
    update: update
      ? {
          href: frame.back.href,
          label: x.say('inv.ex.foot.back.update'),
          save: section ? saveOf(frame, section.card, x) : null,
        }
      : null,
    later: section ? x.say('inv.ei.foot.back') : null,
  }
}

/**
 * `?section=next` (INV-71's « Reprendre le dossier » and « Corriger »): the first section holding a
 * piece to replace (what 1vest asked to correct), else one still to provide, else one still
 * open, in `core`'s order. Null when none, or when that section has no page (« Détention et
 * contrôle » while INV-63 has none): INV-61 opens, never another section than the one asked.
 */
export function nextSection(file: Pick<EntityFile, 'sections'>): PagedSection | null {
  const owing = (status: string) =>
    file.sections.find((s) => s.items.some((i) => i.status === status))
  const section =
    owing('refused') ?? owing('requested') ?? file.sections.find((s) => s.state === 'open')
  return section && Object.hasOwn(SECTION_SLUGS, section.key) ? (section.key as PagedSection) : null
}

/**
 * Where `/entites/{holderId}/dossier?section=…&retour=…` leads: a section's page, carrying
 * `retour`, or null for INV-61 itself (no `section`, `ownership` while INV-63 has no investor
 * page, an unknown value, or `next` with nothing left).
 */
export function entryOf(
  dossier: string,
  query: { section?: unknown; retour?: unknown },
  file: Pick<EntityFile, 'sections'> | null,
): string | null {
  const asked = query.section
  const section =
    asked === 'next'
      ? file && nextSection(file)
      : typeof asked === 'string' && Object.hasOwn(SECTION_SLUGS, asked)
        ? (asked as PagedSection)
        : null
  if (!section) return null
  const back = returnOf(query.retour) === 'update' ? '?retour=mise-a-jour' : ''
  return `${dossier}/${SECTION_SLUGS[section]}${back}`
}
