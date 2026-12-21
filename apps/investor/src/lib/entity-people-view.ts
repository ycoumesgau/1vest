import type { MessageKey } from '@1vest/i18n'
import { COUNTRIES, NATIONALITIES } from '@1vest/places'
import type { BadgeTone, IconName, PersonRoleItem, RequirementState } from '@1vest/ui'
import { STATE } from './entity-file'
import {
  type EntityPeople,
  type EntityPersonCard,
  type HoldingLink,
  nameOf,
  type PersonAddress,
  type PersonPublicFunction,
  type PersonReport,
  type PersonReportField,
  type PersonSource,
  PIECE_TONE,
} from './entity-people'
import type { Texts } from './text'

/**
 * The cards of INV-64 as the page prints them (D1 v269 `Personnes`): each line its value and where
 * it came from, the roles, the state the card's badge says. The page's server builds them; what a
 * piece being read changes is the client's (`people-step.tsx`).
 */

export type CardRow = {
  key: 'identity' | 'residence' | 'piece' | 'pep' | 'holding'
  label: string
  value: string
  /** « À compléter », in grey. */
  muted?: boolean
  badge?: { tone: BadgeTone; label: string }
  mark?: { icon: IconName; text: string }
  /** A report's mark under the line it names (#1095, D1 (suite) v33 states 0 and 2). */
  marks?: { icon: IconName; text: string }[]
}

/** A line at the bottom of the card about a report (D1 (suite) v33): its bold words, the rest. */
export type ReportLine = { id: string; icon: IconName; strong: string; text: string }

export type CardView = {
  id: string
  name: string
  /** « Président · Représentant légal, signataire, bénéficiaire effectif ». */
  meta: string
  /** The role tags, when there is more than one role (the meta names a single one). */
  roles: PersonRoleItem[]
  rows: CardRow[]
  /** The piece is still to give (« 1 pièce à fournir »). */
  pieceMissing: boolean
  /** What else the card waits for (« 2 réponses à donner »): its residence, its public function. */
  answers: number
  /**
   * A beneficial owner the team added before any link ((suite) v34 2 a): « 1 lien à déclarer »,
   * owed in « Détention et contrôle », not by the card.
   */
  linkOwed: boolean
  files: { id: string; name: string }[]
  can: { provide: boolean; withdraw: boolean; edit: boolean; remove: boolean; report: boolean }
  /**
   * Under the card's foot ((suite) v31 point 13 a): « Fiche ajoutée par vous le … » on a card the
   * reader added; why a card from the register or the graph is not removed here; else nothing.
   */
  footLine:
    | {
        kind: 'added'
        text: string
        /** 1vest validated their powers (v43 2): why it is not removed, « Aide et contact ». */
        powers?: { before: string; help: string; after: string }
      }
    | { kind: 'fixed' }
    | null
  /** The signature rule names the person: removing them leaves it to review (13 b). */
  inRule: boolean
  /** « Il manque la pièce d'identité de … », « Pièce d'identité de … ». */
  need: string
  pieceLabel: string
  /** What the card's form starts from ((suite) v31 points 10 and 12). */
  form: CardForm
  /**
   * The item refused by 1vest ((suite) v32 `PersonnesPieceRefusee`): the card's piece is part of
   * the refusal and not replaced yet, so it offers « Remplacer », its sentence and its zone's title.
   */
  refused: { need: string; title: string; reason: boolean } | null
  /** A new piece given on this card since the refusal (3 a): « Nouvelle pièce reçue pour … ». */
  replaced: boolean
  /** The piece sent again for review after a refusal: « En cours de revue » (v32 3 b). */
  inReview: boolean
  /** The reports' lines, under the answers and above « Modifier » (#1095, v33). */
  reportLines: ReportLine[]
  /**
   * 1vest asked a piece after a report (v33 2 a): the need block's sentence; the card owes it
   * (« 1 pièce à fournir »).
   */
  requested: string | null
}

/** The card's form, « Modifier » or « Compléter la fiche », as it opens. */
export type CardForm = {
  roles: { representative: boolean; signatory: boolean; owner: boolean; contact: boolean }
  /** The team added the person: its roles are its own to change ((suite) v31 point 9). */
  added: boolean
  /** The name the team typed, its own to change while no piece proves it; else null. */
  names: { civility: string | null; lastName: string; firstNames: string } | null
  /** « Monsieur », « MONTCLAR Hugues », and where they came from (« Lu sur la table … »). */
  civility: string
  name: string
  nameMark: string | null
  /** The birth read on a piece or the register: read only, its lines as the form prints them. */
  locked: {
    birthDate: string
    birthPlace: string
    nationality: string
    piece: string
    mark: string | null
  } | null
  birth: {
    birthDate: string | null
    birthPlace: string | null
    birthCountry: string | null
    nationalities: string[]
  }
  address: PersonAddress | null
  /** The residence the register or a piece gave is read only; the team's is its own. */
  addressLocked: boolean
  addressMark: string | null
  /** « Fonction dans l'entité »: shown to a legal representative or a signatory. */
  functionShown: boolean
  /** The register's office (« Présidence »), read only; else the team's own text. */
  office: string | null
  entityFunction: string | null
  publicFunction: PersonPublicFunction | null
  pepMark: string | null
  /** « 68 % : 20 % du capital en direct… », read only (« Calculé à partir du graphe »). */
  holding: { value: string; mark: string } | null
  /** The card owes a part: « Enregistrer la fiche », else « Enregistrer les changements ». */
  incomplete: boolean
}

/** A state's Badge, as INV-61's thread window draws it. */
const REQ_TONE: Record<RequirementState, BadgeTone> = {
  accepted: 'success',
  refused: 'error',
  todo: 'warning',
  received: 'info',
  checking: 'info',
  expired: 'warning',
  waived: 'neutral',
  waiver_requested: 'plain',
}

const SOURCE_ICON: Record<PersonSource, IconName> = {
  document: 'document',
  cap_table: 'document',
  register: 'document',
  team: 'edit',
}

/** « Lyon (69) », « 3 montée … , 69001 Lyon, France ». */
const countryName = (iso2: string, x: Texts) =>
  x.l === 'en'
    ? (new Intl.DisplayNames(['en-GB'], { type: 'region' }).of(iso2) ?? iso2)
    : (COUNTRIES.find((c) => c.iso2 === iso2)?.name ?? iso2)

/** « française », « French »: the nationality's adjective as a sentence carries it. */
const nationalityOf = (iso2: string, x: Texts) => {
  const n = NATIONALITIES.find((e) => e.iso2 === iso2)
  if (!n) return iso2
  return x.l === 'en' ? n.en : n.fr.toLowerCase()
}

/** « Monsieur », « Madame »: the register writes « M. », a piece « M. » or « Mme ». */
export const civilityOf = (c: string | null, x: Texts) =>
  c === 'M' || c === 'M.'
    ? x.say('inv.ep.civility.M')
    : c === 'Mme'
      ? x.say('inv.ep.civility.Mme')
      : ''

const capital = (s: string) => (s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}` : s)

/** The member who added the card, when it was not the reader (v43 1): the marks name them. */
const byOther = (card: EntityPersonCard) =>
  card.added && !card.added.byMe && card.added.by ? card.added.by : null

/** « Saisi par vous », or « Saisi par Paul Estève » on a card another member added (v43 1). */
const sourceSay = (card: EntityPersonCard, source: string, x: Texts) => {
  const name = source === 'team' ? byOther(card) : null
  return name
    ? x.say('inv.ep.source.team.by', { name })
    : x.say(`inv.ep.source.${source}` as MessageKey)
}

const pepMark = (card: EntityPersonCard, x: Texts) => {
  const name = byOther(card)
  return name ? x.say('inv.ep.pep.mark.by', { name }) : x.say('inv.ep.pep.mark')
}

/** « 20 % du capital en direct », « usufruit de 60 % de SC Montclar Patrimoine ». */
function linkOf(link: HoldingLink, x: Texts) {
  const known = [
    'owns_capital',
    'usufruct',
    'bare_ownership',
    'owns_voting_rights',
    'controls',
  ].includes(link.type)
  const type = known ? link.type : 'owns_capital'
  const p = link.percentBp === null ? x.say('inv.ep.link.some') : x.rate(link.percentBp)
  return link.into
    ? x.say(`inv.ep.link.${type}` as MessageKey, { p, to: link.into })
    : x.say(`inv.ep.link.${type}.direct` as MessageKey, { p })
}

/** Parts held only as usufruct or bare ownership (D1 v269: « Parts démembrées »). */
const split = (links: HoldingLink[]) =>
  links.length > 0 && links.every((l) => l.type === 'usufruct' || l.type === 'bare_ownership')

/**
 * `afterRefusal`: the item was refused and not decided again since ((suite) v32 1 a to 3 b): a piece
 * of the refusal says when it was deposited, a new one what it replaces.
 */
function rowsOf(card: EntityPersonCard, x: Texts, afterRefusal: boolean): CardRow[] {
  const rows: CardRow[] = []
  const civility = civilityOf(card.civility, x)
  const id = card.identity
  const born =
    id.birthDate && id.birthPlace
      ? x.say('inv.ep.born', { date: x.day(id.birthDate), place: id.birthPlace })
      : ''
  const nationality = id.nationalities[0]
    ? x.say('inv.ep.nationality', { nationality: nationalityOf(id.nationalities[0], x) })
    : ''
  const birthMissing = !id.birthDate || !id.birthPlace || id.nationalities.length === 0
  // The team typed the birth over what the cap table gave of the name: its own mark.
  const own = id.birthSource ?? id.source
  const source = own ? sourceSay(card, own, x) : null
  rows.push({
    key: 'identity',
    label: x.say('inv.ep.row.identity'),
    value: `${civility ? `${civility} ` : ''}${card.firstNames} ${card.lastName.toUpperCase()}${born}${nationality}`,
    ...(source || birthMissing
      ? {
          mark: {
            icon: own ? SOURCE_ICON[own] : 'document',
            text: birthMissing
              ? source
                ? `${source} · ${x.say('inv.ep.birth.missing')}`
                : x.say('inv.ep.birth.missing.alone')
              : (source as string),
          },
        }
      : {}),
  })
  const a = card.residence.address
  rows.push(
    a
      ? {
          key: 'residence',
          label: x.say('inv.ep.row.residence'),
          value: [a.line1, a.line2, `${a.postalCode} ${a.city}`, countryName(a.country, x)]
            .filter(Boolean)
            .join(', '),
          ...(card.residence.source
            ? {
                mark: {
                  icon: SOURCE_ICON[card.residence.source],
                  text: sourceSay(card, card.residence.source, x),
                },
              }
            : {}),
        }
      : {
          key: 'residence',
          label: x.say('inv.ep.row.residence'),
          value: x.say('inv.ep.to_complete'),
          muted: true,
        },
  )
  const doc = card.idDocument
  const status = card.piece.status
  rows.push(
    doc
      ? {
          key: 'piece',
          label: x.say('inv.ep.row.piece'),
          value: doc.expiresOn
            ? x.say('inv.ep.piece.doc', {
                type: x.say(`inv.file.identity.type.${doc.type}` as MessageKey),
                number: doc.number,
                date: x.day(doc.expiresOn),
              })
            : x.say('inv.ep.piece.doc.undated', {
                type: x.say(`inv.file.identity.type.${doc.type}` as MessageKey),
                number: doc.number,
              }),
          ...(status !== 'requested'
            ? {
                badge: {
                  tone: PIECE_TONE[status],
                  // « Refusée »: the piece, not the item (v32 1 a).
                  // « En cours de revue » once the section is sent ((suite) v32 3 b, v29 7 b).
                  label:
                    status === 'refused'
                      ? x.say('inv.ep.piece.refused')
                      : status === 'in_review' && afterRefusal
                        ? x.say('inv.ei.review.badge')
                        : x.say(`ui.req.${STATE[status]}` as MessageKey),
                },
              }
            : {}),
          ...pieceMark(card, x, afterRefusal),
        }
      : {
          key: 'piece',
          label: x.say('inv.ep.row.piece'),
          value: x.say('inv.ep.piece.none'),
          badge: { tone: 'warning', label: x.say('inv.ep.piece.provide') },
        },
  )
  const pf = card.publicFunction
  rows.push(
    pf
      ? {
          key: 'pep',
          label: x.say('inv.ep.row.pep'),
          value: pf.isPep
            ? x.say('inv.ep.pep.self')
            : pf.closeToPep
              ? x.say('inv.ep.pep.close')
              : x.say('inv.ep.pep.no'),
          ...(pf.source === 'team'
            ? { mark: { icon: 'edit', text: pepMark(card, x) } }
            : pf.source
              ? {
                  mark: {
                    icon: SOURCE_ICON[pf.source],
                    text: sourceSay(card, pf.source, x),
                  },
                }
              : {}),
        }
      : {
          key: 'pep',
          label: x.say('inv.ep.row.pep'),
          value: x.say('inv.ep.to_complete'),
          muted: true,
        },
  )
  const holding = holdingOf(card, x)
  if (holding)
    rows.push({
      key: 'holding',
      label: x.say('inv.ep.row.holding'),
      value: holding.value,
      mark: { icon: 'graph', text: holding.mark },
    })
  // Before any link, the row stays, greyed (v34 2 a). « Le déclarer dans Détention et contrôle »
  // waits for INV-63's page: no link to a screen not built (#897).
  else if (card.linkOwed)
    rows.push({
      key: 'holding',
      label: x.say('inv.ep.row.holding'),
      value: x.say('inv.ep.holding.none'),
      muted: true,
    })
  return rows
}

/**
 * The piece line's mark: where the piece came from (« Lu sur un document »); after a refusal, a new
 * piece adds what it replaces, one of the refusal says when it was deposited (v32 3 a, 3 b).
 */
function pieceMark(card: EntityPersonCard, x: Texts, afterRefusal: boolean): Pick<CardRow, 'mark'> {
  const source = card.idDocument?.source
  const { replaces, depositedAt } = card.piece
  if (replaces) {
    const what = x.say('inv.ep.piece.replaces', { date: x.day(replaces) })
    return {
      mark: {
        icon: source ? SOURCE_ICON[source] : 'document',
        text: source ? `${sourceSay(card, source, x)} · ${what}` : capital(what),
      },
    }
  }
  if (afterRefusal && depositedAt)
    return {
      mark: {
        icon: 'document',
        text: x.say('inv.ep.piece.deposited', { date: x.day(depositedAt) }),
      },
    }
  return source ? { mark: { icon: SOURCE_ICON[source], text: sourceSay(card, source, x) } } : {}
}

/** « 68 % : 20 % du capital en direct, usufruit de 60 % de SC Montclar Patrimoine ». */
function holdingOf(card: EntityPersonCard, x: Texts) {
  const owner = card.owner
  if (!owner || owner.links.length === 0) return null
  const links = owner.links.map((l) => linkOf(l, x)).join(', ')
  const value =
    owner.shareBp === null
      ? capital(links)
      : x.say('inv.ep.holding', { share: x.rate(owner.shareBp), links })
  return {
    value: split(owner.links) ? `${value}. ${x.say('inv.ep.holding.split')}` : value,
    // A holding or control 1vest validated on a card the team added (v45 2).
    mark:
      card.kept?.reason === 'holding_validated' || card.kept?.reason === 'control_validated'
        ? x.say('inv.ep.kept.validated', { date: x.day(card.kept.at) })
        : x.say(owner.proposed ? 'inv.ep.holding.proposed' : 'inv.ep.holding.graph'),
  }
}

/** The office the register gives, in D1's words with no gendered form (« Présidence »). */
const officeOf = (card: EntityPersonCard, x: Texts) =>
  card.office && ['president', 'chief_executive', 'manager'].includes(card.office)
    ? x.say(`inv.ep.office.${card.office}` as MessageKey)
    : null

function formOf(card: EntityPersonCard, x: Texts): CardForm {
  const id = card.identity
  const doc = card.idDocument
  const civility = civilityOf(card.civility, x)
  const sourceText = (s: PersonSource | null) => (s ? sourceSay(card, s, x) : null)
  const place = [id.birthPlace, id.birthCountry ? countryName(id.birthCountry, x) : null]
    .filter(Boolean)
    .join(', ')
  const residence = card.residence
  return {
    roles: {
      representative: card.representative,
      signatory: Boolean(card.signatory),
      owner: Boolean(card.owner || card.declaredOwner),
      contact: card.contact,
    },
    added: Boolean(card.added),
    // A person the team added: the name it typed stays its own, until a piece proves it.
    names:
      card.added && !id.readOnly
        ? { civility: card.civility, lastName: card.lastName, firstNames: card.firstNames }
        : null,
    civility,
    name: `${card.lastName.toUpperCase()} ${card.firstNames}`.trim(),
    nameMark: id.source && id.source !== 'team' ? sourceText(id.source) : null,
    locked: id.readOnly
      ? {
          birthDate: id.birthDate ? x.day(id.birthDate) : '',
          birthPlace: place,
          nationality: id.nationalities[0] ? capital(nationalityOf(id.nationalities[0], x)) : '',
          piece: doc
            ? doc.expiresOn
              ? x.say('inv.ep.piece.doc', {
                  type: x.say(`inv.file.identity.type.${doc.type}` as MessageKey),
                  number: doc.number,
                  date: x.day(doc.expiresOn),
                })
              : x.say('inv.ep.piece.doc.undated', {
                  type: x.say(`inv.file.identity.type.${doc.type}` as MessageKey),
                  number: doc.number,
                })
            : '',
          mark: sourceText(doc?.source ?? id.source),
        }
      : null,
    birth: {
      birthDate: id.birthDate,
      birthPlace: id.birthPlace,
      birthCountry: id.birthCountry,
      nationalities: id.nationalities,
    },
    address: residence.address,
    addressLocked: residence.source !== null && residence.source !== 'team',
    addressMark: residence.address ? sourceText(residence.source) : null,
    // On a card the team added, « Fonction » stays whatever the roles (point 9).
    functionShown: card.representative || Boolean(card.signatory) || Boolean(card.added),
    office: officeOf(card, x),
    entityFunction: card.entityFunction,
    publicFunction: card.publicFunction
      ? {
          isPep: card.publicFunction.isPep,
          closeToPep: card.publicFunction.closeToPep,
          own: card.publicFunction.own ?? null,
          relatives: card.publicFunction.relatives ?? [],
        }
      : null,
    pepMark:
      card.publicFunction?.source === 'team'
        ? pepMark(card, x)
        : sourceText(card.publicFunction?.source ?? null),
    holding: holdingOf(card, x),
    incomplete: card.missing.length > 0,
  }
}

/**
 * « Présidence · Représentant légal, signataire, bénéficiaire effectif »: the function, the
 * register's or the team's, then the roles, in words with no gendered form ((suite) v31).
 */
function metaOf(card: EntityPersonCard, x: Texts) {
  const roles = [
    card.representative && x.say('inv.ep.role.legal_rep'),
    card.signatory && x.say('inv.ep.role.signatory'),
    (card.owner || card.declaredOwner) && x.say('inv.ep.role.ubo'),
    card.contact && x.say('inv.ep.role.contact'),
  ].filter((r): r is string => Boolean(r))
  // A function 1vest corrected on the card wins over the register's office (v33 1).
  const corrected = reportsOf(card).some(
    (r) => r.state === 'corrected' && r.correction?.field === 'entity_function',
  )
  const office =
    (corrected ? null : officeOf(card, x)) ??
    (card.entityFunction ? capital(card.entityFunction) : null)
  // « · pouvoirs validés », « · dans la règle de signature » … on a card `core` keeps (v45).
  const kept = card.kept ? x.say(`inv.ep.kept.mark.${card.kept.reason}` as MessageKey) : null
  return [office, capital(roles.join(', ')), kept].filter(Boolean).join('\u00a0· ')
}

function rolesOf(card: EntityPersonCard, x: Texts): PersonRoleItem[] {
  const roles: PersonRoleItem[] = []
  if (card.representative) roles.push({ kind: 'legal_rep' })
  if (card.signatory)
    roles.push(
      card.signatory.pending
        ? { kind: 'signatory', pending: x.say('inv.ep.role.pending') }
        : { kind: 'signatory' },
    )
  if (card.owner || card.declaredOwner) roles.push({ kind: 'ubo' })
  if (card.contact) roles.push({ kind: 'contact' })
  return roles.length > 1 ? roles : []
}

/** Why `core` keeps the card, dated (v43 2, v45 1 and 2). */
function keptReason(kept: NonNullable<EntityPersonCard['kept']>, x: Texts) {
  const date = x.day(kept.at)
  if (kept.reason === 'signature_rule')
    return x.say(
      kept.inReview ? 'inv.ep.kept.signature_rule.review' : 'inv.ep.kept.signature_rule',
      {
        date,
      },
    )
  if (kept.reason === 'holding_validated' && kept.capitalBp != null)
    return x.say('inv.ep.kept.holding_validated.capital', { share: x.rate(kept.capitalBp), date })
  return x.say(`inv.ep.kept.${kept.reason}` as MessageKey, { date })
}

/** Who added the card, by name to the other members (v43 1); then why it stays (v43 2, v45). */
function addedLine(
  card: EntityPersonCard,
  added: NonNullable<EntityPersonCard['added']>,
  x: Texts,
): CardView['footLine'] {
  const date = x.day(added.at)
  // A member `core` cannot name (an account since closed): no line rather than a wrong one.
  if (!added.byMe && !added.by) return null
  const text =
    added.byMe || !added.by
      ? x.say('inv.ep.added.line', { date })
      : x.say('inv.ep.added.by', { name: added.by, date })
  if (!card.kept) return { kind: 'added', text }
  return {
    kind: 'added',
    text,
    powers: {
      before: `${keptReason(card.kept, x)}${x.say('inv.ep.kept.tail')}`,
      help: x.say('inv.ep.kept.help'),
      after: x.say('inv.ep.kept.after'),
    },
  }
}

/**
 * Who explains a refusal whose message the team does not read ((suite) v34 7): the group's 1vest
 * contact (« Besoin d'aide »), or the outside adviser the message went to.
 */
export type Explainer = {
  kind: 'contact' | 'adviser'
  name: string | null
  /** The adviser's « Écrire à mon conseiller » for this entity (#1258, v34 7 a; #1307 1 b). */
  write?: string | null
}

export function cardViews(people: EntityPeople, x: Texts, explainer?: Explainer): CardView[] {
  const refusal = people.refusal ?? null
  const anyReplaced = people.persons.some((c) => Boolean(c.piece.replaces))
  const afterRefusal = Boolean(refusal) || anyReplaced
  return people.persons.map((card) => {
    const name = nameOf(card)
    const refused = Boolean(refusal) && card.piece.status === 'refused'
    return {
      id: card.id,
      name,
      meta: metaOf(card, x),
      roles: rolesOf(card, x),
      rows: withReports(rowsOf(card, x, afterRefusal), card, x),
      pieceMissing: card.missing.includes('id_document'),
      answers: card.missing.filter((m) => m !== 'id_document').length,
      linkOwed: Boolean(card.linkOwed),
      files: [...card.piece.files].reverse().map((f) => ({ id: f.id, name: f.name })),
      can: { ...card.can, remove: Boolean(card.can.remove), report: Boolean(card.can.report) },
      inRule: Boolean(people.rule.people?.includes(card.id)),
      footLine: card.added ? addedLine(card, card.added, x) : { kind: 'fixed' },
      need: x.say('inv.ep.need', { name }),
      pieceLabel: x.say('inv.ep.piece.label', { name }),
      form: formOf(card, x),
      // The long sentence until a new piece is given, then the short one (v32 1 a, 3 a).
      refused:
        refused && refusal
          ? {
              need: anyReplaced
                ? x.say('inv.ep.refused.need.short', { date: x.day(refusal.at) })
                : refusal.message || !explainer
                  ? x.say('inv.ep.refused.need', { date: x.day(refusal.at), name })
                  : x.say(`inv.ep.refused.need.${explainer.kind}`, {
                      date: x.day(refusal.at),
                      name,
                    }),
              title: x.say('inv.ep.refused.drop', { name }),
              reason: Boolean(refusal.message),
            }
          : null,
      replaced: Boolean(card.piece.replaces) && Boolean(refusal),
      // Only the item sent again after a refusal is drawn so (3 b); a first review keeps v269's.
      inReview: card.piece.status === 'in_review' && afterRefusal,
      reportLines: reportLinesOf(card, x),
      requested: requestedOf(card, name, x),
    }
  })
}

/** The row a field of a report sits under: none for the function, the meta names it. */
const ROW_OF_FIELD: Record<PersonReportField, CardRow['key'] | null> = {
  last_name: 'identity',
  first_names: 'identity',
  birth_date: 'identity',
  birth_place: 'identity',
  birth_country: 'identity',
  nationality: 'identity',
  id_number: 'piece',
  id_expires_on: 'piece',
  entity_function: null,
}
const ROW_OF_INFO: Record<PersonReport['info'], CardRow['key'] | null> = {
  identity: 'identity',
  document: 'piece',
  function: null,
  other: null,
}

const reportsOf = (card: EntityPersonCard) => card.reports ?? []

/** A value as the card writes it: a day, a country, a nationality, else as typed. */
function shownValue(field: PersonReportField, value: string, x: Texts) {
  if (field === 'birth_date' || field === 'id_expires_on') return x.day(value)
  if (field === 'birth_country') return countryName(value, x)
  if (field === 'nationality') return nationalityOf(value, x)
  return value
}

/**
 * « identité : date de naissance », « pièce d'identité : numéro », « fonction » (v47 5), and once
 * 1vest kept the value, the function it kept (« fonction : Présidence », v33 3).
 */
function aboutOf(card: EntityPersonCard, r: PersonReport, x: Texts) {
  const field = r.field ?? r.correction?.field ?? null
  if ((r.info === 'identity' || r.info === 'document') && field)
    return x.say(`inv.ep.report.about.${r.info}.field`, {
      field: x.say(`inv.ep.report.field.${field}` as MessageKey),
    })
  // The function as the card shows it: the register's office first (« Présidence »).
  const shown = officeOf(card, x) ?? card.entityFunction
  if (r.info === 'function' && r.state === 'kept' && shown)
    return x.say('inv.ep.report.about.function.value', { value: shown })
  return x.say(`inv.ep.report.about.${r.info}` as MessageKey)
}

/**
 * The marks of the reports on the lines they name (v33): « Erreur signalée le … » and « Pièce
 * demandée par 1vest le … » beside the source; « Corrigé par 1vest le … » in its place.
 */
function withReports(rows: CardRow[], card: EntityPersonCard, x: Texts): CardRow[] {
  const reports = reportsOf(card)
  if (reports.length === 0) return rows
  return rows.map((row) => {
    let next = row
    for (const r of reports) {
      if (r.state === 'corrected' && r.correction && r.answeredAt) {
        if (ROW_OF_FIELD[r.correction.field] !== row.key) continue
        next = {
          ...next,
          mark: {
            icon: 'check-circle',
            text: x.say('inv.ep.report.mark.corrected', {
              date: x.day(r.answeredAt),
              retained: x.say(`inv.ep.report.retained.${r.correction.field}` as MessageKey),
              value: shownValue(r.correction.field, r.correction.value, x),
            }),
          },
        }
        continue
      }
      if (ROW_OF_INFO[r.info] !== row.key) continue
      const mark =
        r.state === 'reported'
          ? x.say('inv.ep.report.mark.reported', { date: x.day(r.at) })
          : r.state === 'piece_requested' && r.answeredAt
            ? x.say('inv.ep.report.mark.requested', { date: x.day(r.answeredAt) })
            : null
      if (mark) next = { ...next, marks: [...(next.marks ?? []), { icon: 'flag', text: mark }] }
    }
    return next
  })
}

/** The lines at the bottom of the card, one per report still read there (v33 states 0 to 3). */
function reportLinesOf(card: EntityPersonCard, x: Texts): ReportLine[] {
  return reportsOf(card).flatMap((r): ReportLine[] => {
    if (!r.shown) return []
    const about = aboutOf(card, r, x)
    const reported = x.day(r.at)
    const answered = r.answeredAt ? x.day(r.answeredAt) : null
    if (r.state === 'reported' || !answered) {
      return [
        {
          id: r.id,
          icon: 'flag',
          strong: x.say('inv.ep.report.line.reported.strong', { date: reported }),
          text: r.by
            ? x.say('inv.ep.report.line.reported', { about, by: r.by, text: r.text })
            : x.say('inv.ep.report.line.reported.anon', { about, text: r.text }),
        },
      ]
    }
    if (r.state === 'corrected' && r.correction) {
      const c = r.correction
      const retained = capital(x.say(`inv.ep.report.retained.${c.field}` as MessageKey))
      const value = shownValue(c.field, c.value, x)
      const piece = pieceOf(card, c.document, x)
      return [
        {
          id: r.id,
          icon: 'check-circle',
          strong: x.say('inv.ep.report.line.corrected.strong', { date: answered }),
          text: piece
            ? x.say('inv.ep.report.line.corrected', { retained, value, piece, reported })
            : x.say('inv.ep.report.line.corrected.bare', { retained, value, reported }),
        },
      ]
    }
    if (r.state === 'piece_requested') {
      return [
        {
          id: r.id,
          icon: 'flag',
          strong: x.say('inv.ep.report.line.requested.strong', { date: answered }),
          text: x.say('inv.ep.report.line.requested', { reported, about }),
        },
      ]
    }
    return [
      {
        id: r.id,
        icon: 'info',
        strong: x.say(`inv.ep.report.line.${r.leftEmpty ? 'empty' : 'kept'}.strong`, {
          date: answered,
        }),
        text: x.say('inv.ep.report.line.kept', { about, answer: r.answer ?? '' }),
      },
    ]
  })
}

/**
 * The piece compliance chose for a correction: the card's own identity document as the card
 * writes it (« la carte nationale d'identité n° DEMO00101 ») when it is that piece, else the
 * document's title.
 */
function pieceOf(
  card: EntityPersonCard,
  chosen: NonNullable<PersonReport['correction']>['document'],
  x: Texts,
) {
  const doc = card.idDocument
  if (doc && chosen.onCard && ['identity_card', 'passport', 'residence_permit'].includes(doc.type))
    return x.say(`inv.ep.report.piece.${doc.type}` as MessageKey, { number: doc.number })
  return chosen.title ? x.say('inv.ep.report.piece.named', { title: chosen.title }) : null
}

/**
 * What compliance asked after a report (v33 2 a), the sentence of the card's need block: an
 * identity piece, to check the data reported; a piece naming the function; else the piece it
 * named. Null once a piece was given on the request: the card then shows it (11 b to 11 d).
 */
function requestedOf(card: EntityPersonCard, name: string, x: Texts) {
  const r = reportsOf(card).find((p) => p.state === 'piece_requested')
  if (!r?.request || r.request.given) return null
  if (r.request.kind === 'people_identity_documents')
    return r.field
      ? x.say('inv.ep.report.need.identity.field', {
          name,
          what: x.say(`inv.ep.report.verify.${r.field}` as MessageKey),
        })
      : x.say('inv.ep.report.need.identity', { name })
  if (r.info === 'function') return x.say('inv.ep.report.need.function', { name })
  return x.say('inv.ep.report.need.named', { name, subject: r.request.subject })
}

/**
 * The refusal as the page says it (v32): the banner atop the cards, error until a new piece is
 * given, then information; the heading's words; the bar's. `null` once decided again or sent.
 */
export function refusalOf(
  people: EntityPeople,
  cards: CardView[],
  x: Texts,
  explainer?: Explainer,
) {
  const refusal = people.refusal
  if (!refusal) return null
  const replaced = cards.filter((c) => c.replaced).map((c) => c.name)
  const date = x.day(refusal.at)
  const names = new Intl.ListFormat(x.l === 'en' ? 'en-GB' : 'fr-FR', {
    style: 'long',
    type: 'conjunction',
  }).format(replaced)
  const plural = replaced.length === 1 ? 'one' : 'other'
  const received =
    replaced.length > 0 ? x.say(`inv.ep.refused.received.${plural}`, { names }) : null
  return {
    banner: received
      ? {
          anchor: true,
          tone: 'info' as const,
          title: received,
          body: refusal.message
            ? x.say('inv.ep.refused.banner.after', { date, reason: refusal.message })
            : x.say('inv.ep.refused.banner.after.bare', { date }),
        }
      : {
          anchor: true,
          tone: 'error' as const,
          title: x.say('inv.ep.refused.banner.title'),
          body: refusal.message
            ? x.say('inv.ep.refused.banner.body', { date, reason: refusal.message })
            : !explainer
              ? x.say('inv.ep.refused.banner.body.bare', { date })
              : explainer.name
                ? x.say(`inv.ep.refused.banner.body.${explainer.kind}`, {
                    date,
                    name: explainer.name,
                  })
                : x.say('inv.ep.refused.banner.body.contact.anon', { date }),
          // « Écrire à 1vest » (INV-105, « Mon dossier »); « Écrire à mon conseiller » when a
          // firm follows the entity (#1258, #1307 1 b), else none (#897).
          write: refusal.message
            ? null
            : explainer?.kind === 'contact'
              ? { label: x.say('inv.ep.refused.write'), href: '/profil/aide?sujet=investor_file' }
              : explainer?.kind === 'adviser' && explainer.write
                ? { label: x.say('inv.adv.msg.entry'), href: explainer.write }
                : null,
        },
    heading: received
      ? x.say(`inv.ep.refused.heading.new.${plural}`, { n: replaced.length })
      : x.say('inv.ep.refused.heading'),
    received,
    /**
     * The reason is the team's to read: an outside adviser's refusal keeps its message in his
     * request (`core`'s `decideRequirement`), and « Lire la raison » would lead to none.
     */
    reason: Boolean(refusal.message),
    /** A refused card holds a new file not written yet: its reading runs (v32 2 b). */
    reading: cards.some((c) => c.refused && c.files.length > 0),
  }
}

/** « Deux signataires conjointement : Hugues Montclar et Aurélie Montclar ». */
export function ruleOf(people: EntityPeople, x: Texts) {
  const { rule } = people
  const names = new Intl.ListFormat(x.l === 'en' ? 'en-GB' : 'fr-FR', {
    style: 'long',
    type: 'conjunction',
  }).format(rule.signatories.map((n) => n.replace(' ', '\u00a0')))
  // « jusqu'à 10 000 000 € par engagement » ((suite) v31 14 d): whole euros without cents.
  const amount = (cents: number) => (cents % 100 === 0 ? x.euros(cents) : x.money(cents))
  const who =
    rule.signatories.length === 0
      ? null
      : rule.kind === 'delegation'
        ? rule.limit === null
          ? x.say('inv.ep.rule.delegation.open', { names })
          : x.say('inv.ep.rule.delegation', { limit: amount(rule.limit), names })
        : x.say(`inv.ep.rule.${rule.kind}`, { names })
  // « Statuts, article 14 » (v269): a rule of one or two signatories rests on the articles'
  // clause; a delegation is its own document, « Délégation de pouvoirs » ((suite) v31 14 d).
  const delegation = rule.kind === 'delegation' && !rule.reference && rule.document !== null
  const proof = rule.reference
    ? rule.kind === 'delegation'
      ? rule.reference
      : x.say('inv.ep.rule.clause', { reference: rule.reference })
    : delegation
      ? x.say('inv.ep.rule.delegation.proof')
      : (rule.document?.title ?? null)
  const review = rule.review ?? []
  return {
    who:
      // « Aurélie Montclar et un second signataire, à choisir » (13 c): two jointly, one left.
      review.length > 0 && rule.kind === 'two_of_n' && rule.signatories.length === 1
        ? x.say('inv.ep.rule.two_of_n', { names: x.say('inv.ep.rule.second', { names }) })
        : who,
    /** « Règle de signature à revoir » (13 c): who the rule named, taken off the file. */
    review:
      review.length > 0
        ? x.say(`inv.ep.rule.review.body.${review.length === 1 ? 'one' : 'other'}`, {
            names: new Intl.ListFormat(x.l === 'en' ? 'en-GB' : 'fr-FR', {
              style: 'long',
              type: 'conjunction',
            }).format(review.map((n) => n.replace(' ', '\u00a0'))),
          })
        : null,
    /** « Saisi par vous » (14 d): the team saved the rule. */
    typed: who && rule.source === 'team' ? x.say('inv.ep.rule.typed') : null,
    proof: proof
      ? {
          text: proof,
          badge: rule.status
            ? {
                tone: REQ_TONE[STATE[rule.status]],
                label: x.say(`ui.req.${STATE[rule.status]}` as MessageKey),
              }
            : null,
          mark: rule.document
            ? x.say(delegation ? 'inv.ep.rule.deposited.delegation' : 'inv.ep.rule.deposited', {
                title: rule.document.title,
                date: x.day(rule.document.at),
              })
            : null,
        }
      : null,
  }
}

export type RuleKind = EntityPeople['rule']['kind']

/** What « Modifier » opens with ((suite) v31 14 a to 14 c), from the rule as it stands. */
export type RuleEdit = {
  itemId: string
  kind: RuleKind
  /** The boxes ticked: the people the rule names, else every signatory. */
  people: string[]
  /** « 10 000 000 € », as typed back in the field (its unit in the value, as 14 b). */
  limit: string
  proof: 'clause' | 'delegation'
  /** « Les statuts »: the rule's articles if it rests on them, else the newest. */
  articleDoc: string | null
  article: string
  /** The delegation the rule rests on, already a piece of the item. */
  delegation: { id: string; name: string } | null
  /** « Qui ? »: the people with the signatory role, their function in small. */
  signatories: { id: string; name: string; fn: string | null }[]
  articles: { value: string; label: string }[]
  commitment: number | null
  /** « Aller aux statuts » with none on the file (v34 4): where they are dropped, if asked. */
  articlesHref?: string | null
}

/**
 * « Modifier » on the rule's box: to whoever fills the file while the powers are not under
 * review or decided, and the item they are deposited on known. Null: no gesture.
 */
export function ruleEditOf(people: EntityPeople, x: Texts): RuleEdit | null {
  const { rule } = people
  if (!rule.canEdit || !rule.itemId) return null
  const signatories = people.persons
    .filter((p) => p.signatory)
    .map((p) => ({
      id: p.id,
      name: nameOf(p),
      fn: p.office ? x.say(`inv.ep.office.${p.office}` as MessageKey) : (p.entityFunction ?? null),
    }))
  // No one with the signatory role: no box to tick, no « Modifier » (an undrawn state).
  if (signatories.length === 0) return null
  const ids = signatories.map((s) => s.id)
  const articles = rule.articles.map((a) => ({ value: a.id, label: a.title }))
  const onArticles = rule.document !== null && articles.some((a) => a.value === rule.document?.id)
  const delegation =
    rule.kind === 'delegation' && rule.document && !onArticles
      ? { id: rule.document.id, name: rule.document.title }
      : null
  return {
    itemId: rule.itemId,
    kind: rule.kind,
    people: rule.people ? rule.people.filter((p) => ids.includes(p)) : ids,
    // « 6 000 000 € » as the frame types it, its cents kept when it has some.
    limit:
      rule.limit === null ? '' : rule.limit % 100 === 0 ? x.euros(rule.limit) : x.money(rule.limit),
    // A clause where the articles are deposited and the rule is not a delegation's own piece.
    proof: articles.length > 0 && !delegation ? 'clause' : 'delegation',
    articleDoc: onArticles ? (rule.document?.id ?? null) : (articles[0]?.value ?? null),
    article: rule.reference?.replace(/^article\s+/i, '') ?? '',
    delegation,
    signatories,
    articles,
    commitment: rule.commitment,
  }
}
