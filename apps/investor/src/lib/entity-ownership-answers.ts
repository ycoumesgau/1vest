import type { MessageKey } from '@1vest/i18n'
import {
  type EntityOwnership,
  type EntityStatus,
  type LinkInexact,
  linkWords,
  markOf,
  type OwnLink,
  type OwnNode,
  percent,
  type RemovedByOnevest,
  sourceWords,
  type Tone,
  type Who,
  type Words,
  word,
} from './entity-ownership'
import { ofPersonKey } from './entity-tax'

/**
 * What the entity's team reads of 1vest's answers in « Détention et contrôle » (D1 (suite) v62
 * `DetentionReponsesOnevest`, #1234), made here without React so that a test reads it: a
 * proposal it discarded and 1vest validated anyway (19 a), a status it declared on an entity
 * and 1vest's word on it (20 to 20 e), the answer to a link it reported (21 a to 21 d).
 */
type Org = Extract<OwnNode, { kind: 'organisation' }>

/** « Le lien de Hugues / d’Inès est corrigé » (21 a, 21 b); without a name, « Le lien ». */
const answered = (w: Words, what: 'corrected' | 'removed', name: string) =>
  name
    ? w.say(`inv.ed.ans.banner.answer.${what}`, { of: w.say(ofPersonKey(name), { name }) })
    : w.say(`inv.ed.ans.banner.answer.${what}.anon`)

const whoWords = (who: Who, w: Words) => (who?.you ? w.say('inv.ed.who.you') : (who?.name ?? ''))
const lower = (text: string) => text.replace(/^./, (c) => c.toLowerCase())

/** « pleine propriété », « nue-propriété »: a nature in words, inside a sentence. */
function natureWords(o: EntityOwnership, type: OwnLink['type'], to: string, w: Words) {
  const split = o.links.some(
    (l) => l.to === to && (l.type === 'usufruct' || l.type === 'bare_ownership'),
  )
  const word = type === 'owns_capital' && split ? 'full' : type
  return lower(w.say(`inv.ed.edge.${word}` as MessageKey, { percent: '' }).trim())
}

/** « pourcentage », « personne ou entité »: what the team reported inexact, in words. */
export const inexactWords = (inexact: LinkInexact[], w: Words) =>
  inexact.map((i) => w.say(`inv.ed.ans.inexact.${i}`)).join(', ')

/** Whether the one the answer names is an entity (« Entité retenue ») or a person. */
const isEntity = (o: EntityOwnership, id: string | null) =>
  o.nodes.find((n) => n.id === id)?.kind === 'organisation'

/**
 * The dated marks of a link 1vest answered on, in the place of `markOf`'s (v62 19 a, 21 a to
 * 21 d); null when no answer changes it. An open report wins: its piece asked, else v50's mark.
 */
export function answerMarks(o: EntityOwnership, l: OwnLink, w: Words): string[] | null {
  const a = l.answer
  if (l.reported) {
    return a?.kind === 'piece_requested'
      ? [w.say('inv.ed.ans.piece.mark', { date: w.day(a.at) })]
      : null
  }
  if (a?.kind === 'corrected')
    // One mark per field retained, in the dialog's order (21 a'); « et accepté » on a declared
    // link 1vest decided from the team's report (D3 v238).
    return a.fields.map((f) =>
      w.say(a.accepted ? 'inv.ed.ans.corrected.mark.accepted' : 'inv.ed.ans.corrected.mark', {
        date: w.day(a.at),
        field: correctedField(o, l, f, w, 'mark'),
      }),
    )
  if (a?.kind === 'kept') {
    // « Lu sur … ; déclaré par vous le …, validé par 1vest le … ; gardé par 1vest le … » (21 c).
    const s = sourceWords(l.source, w)
    const mark = markOf(l, w)
    const as = a.accepted ? '.accepted' : ''
    return [
      s && !mark.startsWith(w.say('inv.ed.ans.kept.read', { source: s }))
        ? w.say(`inv.ed.ans.kept.mark.read${as}` as MessageKey, {
            source: s,
            mark: lower(mark),
            date: w.day(a.at),
          })
        : w.say(`inv.ed.ans.kept.mark${as}` as MessageKey, { mark, date: w.day(a.at) }),
    ]
  }
  const v = l.validatedAnyway
  if (v) {
    const s = sourceWords(l.source, w)
    const values = {
      source: s ?? '',
      who: whoWords(v.discardedBy, w),
      date: v.discardedAt ? w.day(v.discardedAt) : '',
      validated: w.day(v.at),
    }
    return [w.say(s ? 'inv.ed.ans.anyway.mark' : 'inv.ed.ans.anyway.mark.bare', values)]
  }
  return null
}

/** « pourcentage retenu, 55 % » (a mark), « Pourcentage retenu : 55 % » (the note). */
function correctedField(
  o: EntityOwnership,
  l: OwnLink,
  f: 'from' | 'type' | 'percent',
  w: Words,
  as: 'mark' | 'note',
) {
  const a = l.answer?.kind === 'corrected' ? l.answer : null
  const key = as === 'mark' ? 'inv.ed.ans.corrected.mark' : 'inv.ed.ans.corrected'
  if (f === 'from') {
    const from = a?.after.from ?? l.from
    const name = a?.after.fromName ?? o.nodes.find((n) => n.id === from)?.name ?? ''
    return w.say(`${key}.from${isEntity(o, from) ? '.entity' : ''}` as MessageKey, { value: name })
  }
  if (f === 'type')
    return w.say(`${key}.type` as MessageKey, {
      value: natureWords(o, a?.after.type ?? l.type, l.to, w),
    })
  const bp = a?.after.percentBp ?? l.percentBp
  return w.say(`${key}.percent` as MessageKey, { value: bp === null ? '' : percent(bp, w.l) })
}

/** The answer's note under the line (21 a, 21 c, 21 d), its title, its body, the team's own. */
export type AnswerNote = {
  /** The note's icon (v62 21): a piece asked, a link corrected or accepted. */
  icon: 'flag' | 'check-circle' | 'info'
  title: string
  body: string
  /** In grey: the team's report, for memory (21 c). */
  report?: string
  /** The piece 1vest asks (21 d): the kit's need block, with « Fournir ». */
  need?: { text: string; requestId: string; requirementKind: string | null; given: boolean }
}

export function answerNote(o: EntityOwnership, l: OwnLink, w: Words): AnswerNote | null {
  const a = l.answer
  if (!a) return null
  const closed = w.say('inv.ed.ans.closed', { date: w.day(a.reportedAt) })
  if (a.kind === 'piece_requested') {
    if (!l.reported) return null
    return {
      icon: 'flag',
      title: '',
      body: w.say('inv.ed.ans.piece.note', {
        date: w.day(a.at),
        reported: w.day(a.reportedAt),
        fields: inexactWords(a.inexact, w),
      }),
      need: {
        text: w.say('inv.ed.ans.piece.need', {
          subject: a.subject,
          what: w.say(`inv.ed.ans.verify.${a.inexact[0] ?? 'missing'}` as MessageKey),
        }),
        requestId: a.requestId,
        requirementKind: a.requirementKind,
        given: a.given,
      },
    }
  }
  if (l.reported) return null
  if (a.kind === 'corrected') {
    const fields = a.fields.map((f) => correctedField(o, l, f, w, 'note')).join('. ')
    const said = a.documentTitle
      ? w.say(
          a.fields.length === 1 ? 'inv.ed.ans.corrected.one.doc' : 'inv.ed.ans.corrected.many.doc',
          {
            fields,
            doc: a.documentTitle,
          },
        )
      : w.say('inv.ed.ans.corrected.bare', { fields })
    return {
      icon: 'check-circle',
      title: w.say(
        a.accepted ? 'inv.ed.ans.corrected.title.accepted' : 'inv.ed.ans.corrected.title',
        { date: w.day(a.at) },
      ),
      body: `${said} ${closed}`,
    }
  }
  const report = a.text
    ? [
        w.say('inv.ed.ans.kept.report', {
          date: w.day(a.reportedAt),
          fields: inexactWords(a.inexact, w),
          text: a.text,
        }),
        a.documentTitle ? w.say('inv.ed.ans.kept.piece', { doc: a.documentTitle }) : '',
      ]
        .filter(Boolean)
        .join(' ')
    : undefined
  return {
    icon: a.accepted ? 'check-circle' : 'info',
    title: w.say(a.accepted ? 'inv.ed.ans.kept.title.accepted' : 'inv.ed.ans.kept.title', {
      date: w.day(a.at),
    }),
    body: a.answer ? `${w.say('inv.ed.ans.quote', { text: a.answer })} ${closed}` : closed,
    ...(report ? { report } : {}),
  }
}

/** A proposal discarded, validated anyway (19 a): 1vest's reason, then the team's in grey. */
export function anywayWords(l: OwnLink, w: Words) {
  const v = l.validatedAnyway
  if (!v) return null
  return {
    reason: v.reason,
    discard: v.discardReason
      ? w.say(v.discardedBy?.you ? 'inv.ed.ans.anyway.yours' : 'inv.ed.ans.anyway.theirs', {
          who: whoWords(v.discardedBy, w),
          date: v.discardedAt ? w.day(v.discardedAt) : '',
          reason: v.discardReason,
        })
      : null,
  }
}

/** A line of the list under 600 px (v62 22 a, 22 f, 22 h): its badge if it changes, its mark. */
export function rowAnswer(
  l: OwnLink,
  w: Words,
): { badge?: { tone: Tone; text: string }; note: string; provide?: boolean } | null {
  const a = l.answer
  if (l.reported) {
    if (a?.kind !== 'piece_requested') return null
    return {
      badge: { tone: 'warning', text: w.say('inv.ed.badge.reported') },
      note: w.say('inv.ed.ans.piece.row', { date: w.day(a.at), subject: a.subject }),
      provide: !a.given,
    }
  }
  if (a?.kind === 'corrected') return null
  if (a?.kind === 'kept')
    return {
      note: w.say(a.accepted ? 'inv.ed.ans.kept.mark.bare.accepted' : 'inv.ed.ans.kept.mark.bare', {
        date: w.day(a.at),
      }),
    }
  const v = l.validatedAnyway
  if (v)
    return {
      badge: { tone: 'success', text: w.say('inv.ed.badge.validated') },
      note: w.say('inv.ed.ans.anyway.row', {
        who: whoWords(v.discardedBy, w),
        date: w.day(v.at),
      }),
    }
  return null
}

/** The status lines of an entity's box (20 to 20 e): its words, badge, mark, source, reason. */
export type StatusLine = {
  status: EntityStatus
  text: string
  badge: { tone: Tone; text: string }
  mark: string | null
  source: string | null
  reason: string | null
  notRetained: boolean
}

/** Who declared the entity's statuses, and when: with the entity, by its own link added. */
const declaredOf = (o: EntityOwnership, id: string) => {
  const own = o.links.find((l) => l.from === id && l.origin === 'added')
  const at = own?.addedAt ?? own?.declared?.at ?? null
  return at ? { who: own?.declared?.by ?? null, at } : null
}

export function statusLines(o: EntityOwnership, n: Org, w: Words): StatusLine[] {
  const declared = declaredOf(o, n.id)
  return (n.statuses ?? []).map((row) => {
    const d = row.decision
    const text = w.say('inv.ed.ans.status.line', {
      status: w.say(`inv.ed.ans.status.${row.status}`),
    })
    const values = declared
      ? { who: whoWords(declared.who, w), date: w.day(declared.at), decided: d ? w.day(d.at) : '' }
      : null
    if (d?.kind === 'not_retained')
      return {
        status: row.status,
        text,
        badge: { tone: 'error', text: w.say('inv.ed.ans.status.badge.not_retained') },
        mark: values ? w.say('inv.ed.ans.status.mark.not_retained', values) : null,
        source: null,
        reason: d.reason,
        notRetained: true,
      }
    const stops = `${text} ${w.say('inv.ed.ans.status.stops')}`
    if (d?.kind === 'confirmed') {
      const s = d.source
      return {
        status: row.status,
        text: stops,
        badge: { tone: 'success', text: w.say('inv.ed.badge.validated') },
        mark: values ? w.say('inv.ed.ans.status.mark.confirmed', values) : null,
        source: !s
          ? null
          : s.kind === 'public'
            ? w.say('inv.ed.ans.status.source.public', {
                name: s.name,
                date: w.day(s.consultedOn),
              })
            : s.title
              ? w.say('inv.ed.ans.status.source.document', { title: s.title })
              : null,
        reason: null,
        notRetained: false,
      }
    }
    return {
      status: row.status,
      text: stops,
      badge: { tone: 'neutral', text: w.say('inv.ed.badge.declared') },
      mark: values ? w.say('inv.ed.ans.status.mark.declared', values) : null,
      source: null,
      reason: null,
      notRetained: false,
    }
  })
}

/** The first status 1vest did not retain on the entity, if any. */
export const notRetainedOf = (n: OwnNode | undefined) =>
  n?.kind === 'organisation'
    ? (n.statuses?.find((r) => r.decision?.kind === 'not_retained') ?? null)
    : null

/** « Détenue par Odile Varnessac et Martin Varnessac (ajout du …) » once the branch is whole (20 e). */
export function heldWords(o: EntityOwnership, n: Org, w: Words): string | null {
  if (!notRetainedOf(n) || o.incomplete.some((i) => i.organisationId === n.id)) return null
  const above = o.links.filter(
    (l) => l.to === n.id && l.state !== 'proposed' && l.state !== 'to_correct',
  )
  if (above.length === 0) return null
  const names = [...new Set(above.map((l) => o.nodes.find((x) => x.id === l.from)?.name ?? ''))]
  const at = above
    .map((l) => l.addedAt ?? l.declared?.at ?? '')
    .filter(Boolean)
    .sort()
    .at(-1)
  if (!at) return null
  const said =
    names.length > 1
      ? `${names.slice(0, -1).join(', ')}${w.say('inv.ed.ans.refused.and')}${names.at(-1)}`
      : (names[0] ?? '')
  return w.say('inv.ed.ans.refused.held', { names: said, date: w.day(at) })
}

/** The branches the team owes because a status was not retained (20 c), in the graph's order. */
export function refusedOf(o: EntityOwnership, sort: (a: string, b: string) => number) {
  return (o.refusedBranches ?? [])
    .filter((id) => o.incomplete.some((i) => i.organisationId === id))
    .sort(sort)
}

/** « 1 branche incomplète » (20 c): the head's error banner. */
export function refusedBanner(o: EntityOwnership, ids: string[], w: Words) {
  if (ids.length === 0) return null
  const first = ids[0] as string
  const node = o.nodes.find((n) => n.id === first)
  const row = notRetainedOf(node)
  return {
    first,
    title: w.say(
      ids.length === 1
        ? 'inv.ed.ans.banner.refused.title.one'
        : 'inv.ed.ans.banner.refused.title.other',
      { n: ids.length },
    ),
    body:
      ids.length === 1
        ? w.say('inv.ed.ans.banner.refused.body.one', {
            status: row ? w.say(`inv.ed.ans.status.adj.${row.status}`) : '',
            name: node?.name ?? '',
          })
        : w.say('inv.ed.ans.banner.refused.body.other', { n: ids.length }),
  }
}

/**
 * The one-time banners (19 a, 21 a, 21 b): each answer this member has not seen, keyed by link
 * and date; `core` keeps each member's « seen » mark (`…/ownership/seen`), so a banner seen on
 * one device is not shown again on another.
 */
export type Seeable = { key: string; node: string | null; title: string; body: string }

export function seeables(o: EntityOwnership, w: Words): Seeable[] {
  const name = (id: string | null) => o.nodes.find((n) => n.id === id)?.name ?? ''
  const inGraph = (id: string | null) => o.links.some((l) => l.from === id)
  const seen = new Set(o.seen ?? [])
  const out: Seeable[] = []
  for (const l of o.links) {
    if (l.validatedAnyway)
      out.push({
        key: `anyway:${l.id}:${l.validatedAnyway.at}`,
        node: l.from,
        title: w.say('inv.ed.ans.banner.anyway.title'),
        body: w.say('inv.ed.ans.banner.anyway.body', {
          link: w.say('inv.ed.link.named', {
            name: name(l.from),
            link: lower(linkWords(o, l, w)),
          }),
        }),
      })
    if (l.answer?.kind === 'corrected' && !l.reported)
      out.push({
        key: `answer:${l.id}:${l.answer.at}`,
        node: l.from,
        title: w.say('inv.ed.ans.banner.answer.title'),
        body: answered(w, 'corrected', name(l.from)),
      })
  }
  for (const r of o.removedByOnevest ?? [])
    out.push({
      key: `removed:${r.linkId}:${r.at ?? ''}`,
      node: inGraph(r.from) ? r.from : null,
      title: w.say('inv.ed.ans.banner.answer.title'),
      body: answered(w, 'removed', r.fromName ?? ''),
    })
  return out.filter((x) => !seen.has(x.key))
}

/**
 * Whether 1vest's reason for a removal is read on the node (until the next send, while the node
 * stays in the graph), or in « Liens retirés » (21 b).
 */
export const reasonOnNode = (o: EntityOwnership, r: RemovedByOnevest, sentAt: string | null) =>
  o.nodes.some((n) => n.id === r.from) && (!sentAt || !r.at || r.at > sentAt)

/** 1vest's answers on a node's links it removed, read on the node until the next send (21 b). */
export const removedOn = (o: EntityOwnership, nodeId: string, sentAt: string | null) =>
  (o.removedByOnevest ?? []).filter((r) => r.from === nodeId && (!sentAt || !r.at || r.at > sentAt))

/** « Aurélie Montclar, nue-propriété de 60 % de SC Montclar Patrimoine »: a removed link (21 b). */
export function removedNamed(o: EntityOwnership, r: RemovedByOnevest, w: Words) {
  const link = lower(
    linkWords(o, { ...r, to: r.to ?? '', function: null, office: null }, w, r.toName ?? ''),
  )
  return w.say('inv.ed.link.named', { name: r.fromName ?? '', link })
}

/** « Son lien de nue-propriété est retiré par 1vest » on the node that keeps another (21 b). */
export const removedNodeWords = (o: EntityOwnership, r: RemovedByOnevest, w: Words) =>
  w.say(`inv.ed.ans.removed.node.${word(o, { type: r.type, to: r.to ?? '' })}` as MessageKey)

/** The removed link's line in « Liens retirés » (21 b): what it was, 1vest's date, the report's. */
export function removedLine(o: EntityOwnership, r: RemovedByOnevest, w: Words) {
  // « Lu sur …, déclaré par vous le … »: where it was read and who declared it, as drawn.
  const source = sourceWords(r.source ?? null, w)
  const who = r.declaredBy
    ? r.declaredBy.you
      ? w.say('inv.ed.who.you')
      : (r.declaredBy.name ?? '')
    : ''
  const declared = r.declaredAt && who ? { who, date: w.day(r.declaredAt) } : null
  const origin =
    source && declared
      ? w.say('inv.ed.ans.removed.origin', { source, ...declared })
      : source
        ? w.say('inv.ed.ans.removed.origin.read', { source })
        : declared
          ? w.say('inv.ed.ans.removed.origin.declared', declared)
          : ''
  const text = r.to
    ? w.say('inv.ed.sentence', {
        text: linkWords(o, { ...r, to: r.to, function: null, office: null }, w, r.toName ?? ''),
      })
    : ''
  return {
    name: r.fromName ?? '',
    text,
    line: origin
      ? w.say('inv.ed.ans.removed.line.after', {
          origin,
          date: r.at ? w.day(r.at) : '',
          reported: w.day(r.reportedAt),
        })
      : w.say('inv.ed.ans.removed.line', {
          date: r.at ? w.day(r.at) : '',
          reported: w.day(r.reportedAt),
        }),
  }
}
