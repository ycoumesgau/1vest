import type { MessageKey } from '@1vest/i18n'
import { type BadgeTone, type IconName, ofName, type RequirementState } from '@1vest/ui'
import type { Texts } from './text'

/**
 * INV-61's read (`GET /v1/investor/subscriptions/{id}/entity-file`, #721 point 28.1), as `core`
 * serves it in JSON: the file, its totals, its five sections and their items, the team.
 */
export const SECTIONS = ['ownership', 'people', 'identity', 'tax', 'funds_and_account'] as const
export type Section = (typeof SECTIONS)[number]

export type ItemStatus =
  | 'requested'
  | 'received'
  | 'in_review'
  | 'accepted'
  | 'refused'
  | 'waived'
  | 'waiver_requested'

export type TeamRole = 'team_admin' | 'signatory' | 'preparer' | 'outside_adviser'
export type TeamMember = {
  userId: string
  name: string
  role: TeamRole
  officer: string | null
  civility?: string | null
  until: string | null
  /** Holds the entity's preparer or signatory grant: « Attribuer » may offer them. */
  fills?: boolean
  /** Holds the entity's signatory grant (« Président, signataire »); absent from an older core. */
  signs?: boolean
  you: boolean
}

export type EntityFileItem = {
  id: string
  kind: string
  on: 'file' | 'order'
  section: Section
  status: ItemStatus
  addressee: TeamMember | null
  dueOn: string | null
  dueWhen: 'graph_validated' | null
  providedAt: string | null
  acceptedAt: string | null
  source: 'register' | 'upload' | null
  rejection: { code: string | null; message: string | null } | null
  messages: number
  waiverAsked?: {
    reason: string
    at: string
    /** Who asked it; absent from an older core. */
    by?: { name: string; you: boolean } | null
  } | null
  waiverRefused?: { message: string; at: string } | null
  linksProposed: number
  partial: { received: number; expected: number; missing: string[] } | null
  /**
   * Asked after a report on a person's card ((suite) v33 2 b): its line names the person and why;
   * its piece is given on the card. Absent from an older core.
   */
  askedFor?: {
    personId: string
    name: string | null
    info: 'identity' | 'document' | 'function' | 'other'
    field: string | null
    reportedAt: string
    askedAt: string
  } | null
  /**
   * Asked after a report on a link of the graph (D1 (suite) v62 21 d'): its line says whose link;
   * its piece is dropped on the link, in « Détention et contrôle ». Absent from an older core.
   */
  askedForLink?: {
    linkId: string
    name: string | null
    reportedAt: string
    askedAt: string
  } | null
  can: { provide: boolean; replace: boolean; assign: boolean; waive: boolean; write: boolean }
}

export type Totals = {
  total: number
  provided: number
  toProvide: number
  toProvideMine: number
  refused: number
  inReview: number
  waiverRequested: number
}

export type SendRefusal =
  | 'items_missing'
  | 'waiver_pending'
  | 'already_in_review'
  | 'nothing_to_send'
  | 'not_allowed'
  /** INV-62's answers still owed (#573: the identity section). */
  | 'answers_missing'

export type EntityFileSection = {
  key: Section
  totals: Totals
  items: EntityFileItem[]
  canSend: boolean
  sendRefusal: SendRefusal | null
  /** The owners added in « Personnes » whose link « Détention et contrôle » owes (v34 2 b). */
  linksOwed?: string[]
  state: 'open' | 'in_review' | 'complete'
  sentAt?: string | null
  acceptedAt?: string | null
}

/** A file the team may still change (`core`'s `OPEN_TO_HOLDER`): a section's page opens on it. */
export const openToTeam = (file: Pick<EntityFile, 'canFill' | 'status'>) =>
  file.canFill && ['draft', 'info_requested', 'update_due'].includes(file.status ?? '')

export type EntityFile = {
  subscriptionId: string
  holderId: string
  fileId: string | null
  status: string | null
  kind: string | null
  savedAt: string | null
  /** When the file went whole to 1vest, while there ((suite) v29 point 3); absent from an older core. */
  submittedAt?: string | null
  /** When 1vest refused the file, while it stands refused; absent from an older core. */
  rejectedAt?: string | null
  totals: Totals
  sections: EntityFileSection[]
  team: TeamMember[]
  canFill: boolean
  /** A file approved before this order: the fund of the earlier order it served (v20 state 7). */
  servedFor?: { fund: string } | null
}

export type ItemMessage = {
  id: string
  requestId: string | null
  waiver?: boolean
  author: { name: string; you: boolean; onevest: boolean }
  body: string
  documents: number
  at: string
}

/** The kinds the screen names (`core`'s `DEFAULT_RULES`); any other is « asked by 1vest ». */
const KINDS = [
  'ownership_chart',
  'beneficial_owners_declaration',
  'share_register',
  'dismemberment_deed',
  'voting_rights_clause',
  'people_identity_documents',
  'signatory_powers',
  'manager_signatory_list',
  'registration_extract',
  'articles_of_association',
  'annual_accounts',
  'proof_of_listing',
  'proof_of_authorisation',
  'fund_rules',
  'offering_document',
  'fund_and_manager_authorisation',
  'manager_aml_letter',
  'translations',
  'tax_self_certification',
  'source_of_funds_statement',
  'bank_statement_header',
  'beneficial_owners_wealth_origin_evidence',
  'funds_origin_evidence',
]

/** The kinds whose second line D1 writes (v269, (suite) v20 point 10): the others have none. */
const WHY = [
  'ownership_chart',
  'beneficial_owners_declaration',
  'share_register',
  'dismemberment_deed',
  'voting_rights_clause',
  'people_identity_documents',
  'signatory_powers',
  'registration_extract',
  'articles_of_association',
  'annual_accounts',
  'tax_self_certification',
  'source_of_funds_statement',
  'bank_statement_header',
]

/** « Déposé », « Déposée », « Déposés »: the agreement of the piece's name (D1 v269). */
const AGREEMENT: Record<string, 'f' | 'mp' | 'fp'> = {
  articles_of_association: 'mp',
  annual_accounts: 'mp',
  beneficial_owners_declaration: 'f',
  tax_self_certification: 'f',
  source_of_funds_statement: 'f',
  people_identity_documents: 'f',
  voting_rights_clause: 'f',
  translations: 'fp',
}

const ICON: Record<string, IconName> = {
  ownership_chart: 'graph',
  beneficial_owners_declaration: 'signature',
  people_identity_documents: 'id-card',
  signatory_powers: 'key',
  registration_extract: 'entity',
  tax_self_certification: 'flag',
  bank_statement_header: 'bank',
}

export const SECTION_ICON: Record<Section, IconName> = {
  ownership: 'graph',
  people: 'group',
  identity: 'entity',
  tax: 'flag',
  funds_and_account: 'bank',
}

export const STATE: Record<ItemStatus, RequirementState> = {
  requested: 'todo',
  received: 'received',
  in_review: 'checking',
  accepted: 'accepted',
  refused: 'refused',
  waived: 'waived',
  waiver_requested: 'waiver_requested',
}

const plural = (n: number) => (n === 1 ? 'one' : 'other')
const many = (n: number, x: Texts) =>
  x.l === 'fr' ? (n > 1 ? 'many' : 'one') : n === 1 ? 'one' : 'many'

const OFFICES = ['president', 'chief_executive', 'manager']

/** « président », « directrice générale »: the office the identity block gives, by civility. */
export function officeOf(m: Pick<TeamMember, 'officer' | 'civility'>, x: Texts) {
  if (!m.officer || !OFFICES.includes(m.officer)) return null
  return x.say(`inv.vehicle.role.${m.officer}.${m.civility === 'Mme' ? 'f' : 'm'}` as MessageKey)
}

const capital = (s: string, x: Texts) => s.charAt(0).toLocaleUpperCase(x.l) + s.slice(1)

/** The line an item's addressee reads: « Vous », « Hugues Montclar, président », the adviser. */
export function addresseeOf(m: TeamMember | null, x: Texts) {
  if (!m) return null
  if (m.you) return { name: m.name, label: x.say('inv.ef.item.you') }
  const role = m.role === 'outside_adviser' ? x.say('inv.ef.item.adviser') : officeOf(m, x)
  return { name: m.name, label: role ? x.say('inv.ef.item.named', { name: m.name, role }) : m.name }
}

export type ItemView = {
  id: string
  title: string
  icon: IconName
  state: RequirementState
  stateLabel?: string
  assignee: { name: string; label: string } | null
  /** The meta line's words, before « N messages ». */
  meta: string
  /** « 2 messages », a button that opens the item's thread; null with no message. */
  messages: string | null
  detail: string[]
  /** A refused piece, or a waiver refused: its bold first sentence and the rest. */
  reason: { title: string; text: string; read: boolean } | null
  /** The « … » menu: only on a piece still to provide, to whoever may act on it (v20 point 1). */
  /** `label` names its button, with what it holds; `name` names the menu (v20 point 1). */
  menu: { assign: boolean; waive: boolean; label: string; name: string } | null
  mine: boolean
  section: Section
  sectionName: string
  dueOn: string | null
  canWrite: boolean
}

/** The bold first sentence of a message, and the rest (D1 v269 `iv-req__reason`). */
export function splitReason(message: string) {
  const cut = message.search(/[.!?](\s|$)/)
  return cut > 0
    ? { title: message.slice(0, cut + 1), text: message.slice(cut + 1).trim() }
    : { title: message, text: '' }
}

/** One item as its line draws it (D1 v269, (suite) v20 states 2, 3, 9, 10). */
export function itemView(
  item: EntityFileItem,
  file: Pick<EntityFile, 'canFill'> & Partial<Pick<EntityFile, 'team'>>,
  x: Texts,
): ItemView {
  const kind = KINDS.includes(item.kind) ? item.kind : 'other'
  const asked = item.askedFor ?? null
  // « Pièce d'identité plus récente de Hugues Montclar » (v33 2 b), in the person's name.
  const title =
    asked?.name && item.kind === 'people_identity_documents'
      ? x.say('inv.ep.report.ask.title', { name: asked.name })
      : x.say(`inv.ef.kind.${kind}` as MessageKey)
  const checked = asked?.field ?? (asked?.info === 'function' ? 'entity_function' : null)
  const forLink = item.askedForLink ?? null
  const why = forLink
    ? x.say('inv.ed.ans.ask.why', {
        of: forLink.name ? ofName(forLink.name, x.l) : '',
        date: x.day(forLink.reportedAt),
      })
    : asked
      ? checked
        ? x.say('inv.ep.report.ask.why.field', {
            what: x.say(`inv.ep.report.verify.${checked}` as MessageKey),
            date: x.day(asked.reportedAt),
          })
        : x.say('inv.ep.report.ask.why', { date: x.day(asked.reportedAt) })
      : WHY.includes(item.kind)
        ? x.say(`inv.ef.why.${item.kind}` as MessageKey)
        : null
  const owed = item.status === 'requested' || item.status === 'refused'
  const words: string[] = []
  if (item.status === 'waiver_requested' && item.waiverAsked) {
    words.push(x.say('inv.ef.item.asked', { date: x.day(item.waiverAsked.at) }))
  } else if (item.status === 'waived') {
    words.push(
      item.acceptedAt
        ? x.say('inv.ef.item.waived', { date: x.day(item.acceptedAt) })
        : x.say('inv.ef.item.waived.undated'),
    )
  } else if (owed && (asked || forLink)) {
    words.push(
      x.say('inv.ep.report.ask.at', {
        date: x.day((asked?.askedAt ?? forLink?.askedAt) as string),
      }),
    )
  } else if (owed) {
    if (item.dueWhen === 'graph_validated') words.push(x.say('inv.ef.item.graph'))
    else if (item.dueOn) words.push(x.say('inv.ef.item.due', { date: x.day(item.dueOn) }))
  } else if (item.providedAt) {
    words.push(
      item.source === 'register'
        ? x.say('inv.ef.item.register', { date: x.day(item.providedAt) })
        : x.say(`inv.ef.item.deposited.${AGREEMENT[item.kind] ?? 'm'}` as MessageKey, {
            date: x.day(item.providedAt),
          }),
    )
    if (item.status === 'received' && item.linksProposed > 0)
      words.push(
        x.say(`inv.ef.item.links.${plural(item.linksProposed)}`, { n: item.linksProposed }),
      )
  }
  const detail =
    item.status === 'waiver_requested' && item.waiverAsked
      ? [
          // « Votre motif » to whoever asked it, « Motif » to anyone else (v20 state 2).
          x.say(item.waiverAsked.by?.you ? 'inv.ef.item.motif' : 'inv.ef.item.motif.other', {
            reason: item.waiverAsked.reason,
          }),
          x.say('inv.ef.item.decides'),
        ]
      : [
          ...(why ? [why] : []),
          // The people's pieces refused with no reason the team reads ((suite) v34 7, INV-61
          // line): the contact explains it, nothing automatic; the only note drawn.
          ...(item.status === 'refused' &&
          !item.rejection?.message &&
          item.kind === 'people_identity_documents'
            ? [x.say('inv.ef.item.refused.contact')]
            : []),
        ]
  const refused =
    item.status === 'refused' && item.rejection?.message
      ? { ...splitReason(item.rejection.message), read: false }
      : item.status === 'requested' && item.waiverRefused
        ? {
            title: x.say('inv.ef.item.waiver_refused'),
            text: item.waiverRefused.message,
            read: true,
          }
        : null
  // Who only consults the file has no menu (v20 state 8, the outside adviser among them today,
  // though core lets him act: #721 28.8 has no drawn state for him).
  const assign = file.canFill && item.status === 'requested' && item.can.assign
  const waive = file.canFill && item.status === 'requested' && item.can.waive
  const menuKey = assign && waive ? 'both' : assign ? 'assign_only' : 'waive_only'
  return {
    id: item.id,
    title,
    icon: ICON[item.kind] ?? 'document',
    state: STATE[item.status],
    ...(item.status === 'waived' ? { stateLabel: x.say('inv.ef.item.na') } : {}),
    // A register's piece names nobody (« Repris du registre public le … », v269); a waiver
    // granted neither ((suite) v20 state 2).
    // A waiver asked names who asked it, « Vous » to them (v20 state 2: « qui l'a demandée »).
    assignee:
      item.source === 'register' || item.status === 'waived'
        ? null
        : item.status === 'waiver_requested' && item.waiverAsked?.by
          ? {
              name: item.waiverAsked.by.name,
              label: item.waiverAsked.by.you ? x.say('inv.ef.item.you') : item.waiverAsked.by.name,
            }
          : addresseeOf(item.addressee, x),
    meta: words.join(' · '),
    messages:
      item.messages > 0
        ? x.say(`inv.ef.item.messages.${plural(item.messages)}`, { n: item.messages })
        : null,
    detail,
    reason: refused,
    menu:
      assign || waive
        ? {
            assign,
            waive,
            label: x.say(`inv.ef.menu.${menuKey}`, { title }),
            name: x.say('inv.ef.menu.label', { title }),
          }
        : null,
    mine: Boolean(item.addressee?.you),
    section: item.section,
    sectionName: x.say(`inv.ef.section.${item.section}`),
    dueOn: owed ? item.dueOn : null,
    canWrite: item.can.write,
  }
}

export type SectionView = {
  key: Section
  title: string
  icon: IconName
  meta: string
  state: 'done' | 'none' | { tone: BadgeTone; label: string }
  due: boolean
  /** What the section lacks before it can go (v20 point 5), at the foot; null else. */
  foot: string | null
  items: ItemView[]
}

/** A section's line, its state and the sentence of its foot (D1 v269, (suite) v20 point 5). */
export function sectionView(section: EntityFileSection, file: EntityFile, x: Texts): SectionView {
  const t = section.totals
  const items = section.items.map((i) => itemView(i, file, x))
  const base = {
    key: section.key,
    title: x.say(`inv.ef.section.${section.key}`),
    icon: SECTION_ICON[section.key],
    items,
  }
  if (t.total === 0)
    return { ...base, meta: x.say('inv.ef.meta.none'), state: 'none', due: false, foot: null }
  if (section.state === 'complete')
    return {
      ...base,
      meta: section.acceptedAt
        ? x.say(`inv.ef.meta.complete.${plural(t.total)}`, {
            n: t.total,
            date: x.day(section.acceptedAt),
          })
        : x.say(`inv.ef.meta.complete.undated.${plural(t.total)}`, { n: t.total }),
      state: 'done',
      due: false,
      foot: null,
    }
  if (section.state === 'in_review') {
    const sent = section.sentAt
      ? x.say(`inv.ef.meta.sent.${plural(t.total)}`, { n: t.total, date: x.day(section.sentAt) })
      : x.say(`inv.ef.meta.sent.undated.${plural(t.total)}`, { n: t.total })
    return {
      ...base,
      meta:
        section.sendRefusal === 'already_in_review'
          ? sent + x.say('inv.ef.meta.nothing_new')
          : sent,
      state: { tone: 'info', label: x.say('inv.ef.state.review') },
      due: false,
      foot: null,
    }
  }
  const received = section.items.filter((i) => i.status === 'received').length
  const meta =
    x.say(`inv.ef.meta.open.${plural(t.provided)}`, { provided: t.provided, total: t.total }) +
    (t.waiverRequested > 0
      ? x.say(`inv.ef.meta.waivers.${plural(t.waiverRequested)}`, { n: t.waiverRequested })
      : '')
  const state: SectionView['state'] =
    t.refused > 0
      ? {
          tone: 'warning',
          label: x.say(`inv.ef.state.refused.${plural(t.refused)}`, { n: t.refused }),
        }
      : t.toProvide > 0
        ? {
            tone: 'warning',
            label: x.say(`inv.ef.state.provide.${plural(t.toProvide)}`, { n: t.toProvide }),
          }
        : section.sendRefusal === 'waiver_pending'
          ? { tone: 'plain', label: x.say('inv.ef.state.waiting') }
          : {
              tone: 'info',
              label: x.say(`inv.ef.state.received.${plural(received)}`, { n: received }),
            }
  const missing = t.toProvide + t.refused
  // A link owed is said whatever else the section lacks (v34 2 b): its badge counts the pieces.
  const links = section.linksOwed?.length
    ? x.say(`inv.ef.foot.links.${plural(section.linksOwed.length)}`, {
        n: section.linksOwed.length,
        names: new Intl.ListFormat(x.l === 'en' ? 'en-GB' : 'fr-FR', {
          type: 'conjunction',
        }).format(section.linksOwed),
      })
    : null
  const foot =
    section.sendRefusal === 'waiver_pending'
      ? x.say('inv.ef.foot.waiver')
      : links
        ? links
        : section.sendRefusal === 'items_missing' && missing > 0
          ? x.say(`inv.ef.foot.missing.${plural(missing)}`, { n: missing })
          : section.sendRefusal === 'answers_missing'
            ? x.say('inv.ef.foot.answers')
            : null
  return { ...base, meta, state, due: true, foot }
}

/** The order of the list: what waits for the reader, then what is with 1vest, then complete. */
const RANK = (s: SectionView) =>
  s.due ? 0 : typeof s.state === 'object' ? 1 : s.state === 'done' ? 2 : 3
export const ordered = (sections: SectionView[]) =>
  sections
    .map((s, i) => ({ s, i }))
    .sort((a, b) => RANK(a.s) - RANK(b.s) || a.i - b.i)
    .map(({ s }) => s)

/** FileHead's lines of what remains, none at zero (D1 (suite) v20 point 11). */
export function remainsOf(file: EntityFile, x: Texts) {
  const t = file.totals
  const received = file.sections
    .flatMap((s) => s.items)
    .filter((i) => i.status === 'received').length
  const lines: { icon: IconName; count: number; text: string }[] = []
  if (t.toProvide > 0)
    lines.push({
      icon: 'upload',
      count: t.toProvide,
      text:
        x.say(`inv.ef.remains.provide.${plural(t.toProvide)}`) +
        (file.canFill && t.toProvideMine > 0
          ? x.say('inv.ef.remains.mine', { n: t.toProvideMine })
          : ''),
    })
  if (t.refused > 0)
    lines.push({
      icon: 'cancel',
      count: t.refused,
      text: x.say(`inv.ef.remains.refused.${plural(t.refused)}`),
    })
  if (received > 0)
    lines.push({
      icon: 'send',
      count: received,
      text: x.say(`inv.ef.remains.received.${plural(received)}`),
    })
  if (t.inReview > 0)
    lines.push({
      icon: 'hourglass',
      count: t.inReview,
      text: x.say(`inv.ef.remains.review.${plural(t.inReview)}`),
    })
  return lines
}

/** Whether every piece is provided and accepted (« sont fournies et acceptées », v20 state 7). */
export const allAccepted = (file: EntityFile) =>
  file.totals.total > 0 &&
  file.sections.every((s) => s.items.every((i) => i.status === 'accepted' || i.status === 'waived'))

/** FileHead's words after the count, where every piece is accepted. */
export const restOf = (file: EntityFile, x: Texts) =>
  allAccepted(file) ? x.say(`inv.ef.rest.accepted.${many(file.totals.provided, x)}`) : undefined

/** « À moi » empty: what is left to the others, or nothing at all (v20 point 6). */
export function mineEmptyOf(file: EntityFile, x: Texts) {
  const others = file.totals.toProvide + file.totals.refused
  return others > 0
    ? x.say(`inv.ef.mine.others.${plural(others)}`, { n: others })
    : x.say('inv.ef.mine.nothing')
}

/** The team who may be given a piece (v20 point 1): who prepares and the signatories, you first. */
export function assignableOf(file: EntityFile, x: Texts) {
  // Who holds the entity's preparer or signatory grant, as `core` accepts them (an administrator
  // alone does not); never the outside adviser, whom D1 leaves out of « Attribuer » without a
  // sentence, though `core` would accept him (#721 point 28.8).
  return file.team
    .filter(
      (m) =>
        m.role !== 'outside_adviser' &&
        (m.fills ?? (m.role === 'preparer' || m.role === 'signatory')),
    )
    .sort((a, b) => Number(b.you) - Number(a.you))
    .map((m) => {
      const office = officeOf(m, x)
      return {
        userId: m.userId,
        name: m.name,
        label: m.you ? x.say('inv.ef.assign.you', { name: m.name }) : m.name,
        role:
          m.role === 'preparer'
            ? x.say('inv.ef.assign.preparer')
            : m.role === 'signatory'
              ? office
                ? x.say('inv.ef.assign.signatory.officer', { officer: capital(office, x) })
                : x.say('inv.ef.assign.signatory')
              : m.signs
                ? office
                  ? x.say('inv.ef.assign.signatory.officer', { officer: capital(office, x) })
                  : x.say('inv.ef.assign.signatory')
                : office
                  ? capital(office, x)
                  : capital(x.say('inv.ef.side.role.team_admin'), x),
      }
    })
}

/** « Trois personnes sur ce dossier » and who they are (v269's aside). */
export function teamOf(file: EntityFile, x: Texts) {
  const sentences = file.team.map((m) => {
    const who = `${m.name}, ${x.say(`inv.ef.side.role.${m.role}`)}`
    return m.role === 'outside_adviser' && m.until
      ? x.say('inv.ef.side.until', { who, date: x.day(m.until) })
      : who
  })
  return {
    title: x.say(`inv.ef.side.team.${plural(file.team.length)}`, { n: file.team.length }),
    body: sentences.map((s) => `${s}.`).join(' '),
  }
}

/** The reader's line (v20 point 8): who prepares the file, when the reader may not fill it. */
export function readerLineOf(file: EntityFile, x: Texts) {
  const preparer = file.team.find((m) => m.role === 'preparer' && !m.you)
  return preparer ? x.say('inv.ef.reader', { name: preparer.name }) : x.say('inv.ef.reader.unnamed')
}
