import { type Locale, type MessageKey, t } from '@1vest/i18n'
import type {
  CompanyFile,
  CompanyOwnership,
  CompanyPeople,
  CompanyRegister,
  FirmCompany,
} from './company-core'
import type { CompanyStepKey } from './company-file'
import { percentOf } from './company-graph'
import { day, say } from './format'

/**
 * What the adviser enters in a client's company file (D2 v215 `PAR-22-societe-saisie` and
 * `-cas`, #1290), computed from `core`'s reads: the graph's lines and its gaps with the register,
 * what is left to give and by whom, an American person among the company's people.
 */

/** The statuses on which a piece is still to give (`registerUpload`'s open items). */
const OPEN = ['requested', 'expired', 'rejected']

/** More than 25 %: strictly above, in basis points (`core`'s `THRESHOLD_BP`). */
const THRESHOLD_BP = 2500

/** The links that carry a share (« 90 % du capital »). */
const SHARE_TYPES = ['owns_capital', 'owns_voting_rights', 'usufruct', 'bare_ownership']

/** « Étienne Rouvière seul, avec 100 % du capital », or each with their share. */
function registerWho(owners: NonNullable<CompanyRegister['owners']>, locale: Locale) {
  const [one] = owners
  if (owners.length === 1 && one) {
    return one.percentBp === null
      ? say('partner.company.edit.register.who.alone', locale, { name: one.name })
      : say('partner.company.edit.register.who.alone.share', locale, {
          name: one.name,
          share: percentOf(one.percentBp, locale),
        })
  }
  return owners
    .map((o) => (o.percentBp === null ? o.name : `${o.name} (${percentOf(o.percentBp, locale)})`))
    .join(', ')
}

/**
 * Step 2 compared with the register (D2 v215 states 2 and 3): the same people at the same share,
 * a gap (the banner names what the register says, each line in gap says it with its date), no
 * inscription, or a register that does not answer. None blocks « Continuer ».
 */
export type RegisterView =
  | { kind: 'same' }
  | { kind: 'gap'; text: string; lines: Map<string, string> }
  | { kind: 'none'; text: string }
  | { kind: 'unavailable'; text: string }

export function registerView(
  register: CompanyRegister | 'unavailable',
  ownership: Pick<CompanyOwnership, 'candidates'>,
  company: string,
  locale: Locale,
): RegisterView {
  if (register === 'unavailable') {
    return { kind: 'unavailable', text: t('partner.company.edit.register.unavailable', locale) }
  }
  const owners = register.owners
  if (!owners || owners.length === 0) {
    return { kind: 'none', text: say('partner.company.edit.register.none', locale, { company }) }
  }
  // The beneficial owners of the links declared or validated: a reading still to validate is not
  // a declaration (dashed, « Proposé, à valider »).
  const declared = new Map(
    ownership.candidates.filter((c) => !c.toValidate).map((c) => [c.personId, c.shareBp]),
  )
  const lines = new Map<string, string>()
  for (const o of owners) {
    const share = declared.get(o.personId)
    const differs = !declared.has(o.personId) || (o.percentBp !== null && share !== o.percentBp)
    if (!differs) continue
    const on = o.registeredOn ? day(o.registeredOn, locale) : null
    const said =
      o.percentBp === null
        ? t('partner.company.edit.register.line.named', locale)
        : say('partner.company.edit.register.line.share', locale, {
            share: percentOf(o.percentBp, locale),
          })
    lines.set(
      o.personId,
      on
        ? say('partner.company.edit.register.line.on', locale, { said, date: on })
        : say('partner.company.edit.register.line', locale, { said }),
    )
  }
  for (const [personId] of declared) {
    if (!owners.some((o) => o.personId === personId))
      lines.set(personId, t('partner.company.edit.register.line.absent', locale))
  }
  if (lines.size === 0) return { kind: 'same' }
  return {
    kind: 'gap',
    text: say('partner.company.edit.register.gap', locale, { who: registerWho(owners, locale) }),
    lines,
  }
}

/** One line under the graph (D2 v215 state 2): who holds what, and where it stands. */
export type OwnershipLine = {
  linkId: string
  text: string
  meta: string | null
  /** « Écart »: the register says otherwise. */
  gap: boolean
  /** « Modifier » (declared by the adviser), « Vérifier » (proposed by a reading). */
  action: 'edit' | 'verify' | null
}

/** « 90 % du capital », « des droits de vote », a link's share in words. */
export function shareText(type: string, bp: number | null, locale: Locale): string {
  const known = [...SHARE_TYPES, 'controls'].find((k) => k === type)
  if (!known) return ''
  const key = `partner.company.edit.share.${known}` as MessageKey
  if (known === 'controls' || bp === null) return t(`${key}.bare` as MessageKey, locale)
  return say(key, locale, { percent: percentOf(bp, locale) })
}

export function ownershipLines(
  o: CompanyOwnership,
  view: RegisterView,
  locale: Locale,
): OwnershipLine[] {
  const nameOf = (id: string) => o.nodes.find((n) => n.id === id)?.name ?? ''
  const kindOf = (id: string) => o.nodes.find((n) => n.id === id)?.kind
  const owners = new Set(o.candidates.filter((c) => !c.toValidate).map((c) => c.personId))
  const docTitle = (id: string | null | undefined) =>
    id ? (o.documents?.find((d) => d.id === id)?.title ?? null) : null
  return o.links
    .filter((l) => l.type !== 'legal_representative' && l.state !== 'discarded')
    .map((l) => {
      const of = l.to === o.subject ? '' : ` · ${nameOf(l.to)}`
      const text = `${nameOf(l.from)} · ${shareText(l.type, l.percentBp, locale)}${of}`
      const gapLine = view.kind === 'gap' ? view.lines.get(l.from) : undefined
      if (gapLine && l.to === o.subject) {
        return { linkId: l.id, text, meta: gapLine, gap: true, action: null }
      }
      const source = docTitle(l.source?.documentId)
      if (l.state === 'proposed') {
        return {
          linkId: l.id,
          text,
          meta: source
            ? say('partner.company.edit.line.proposed', locale, { source })
            : t('partner.company.edit.line.proposed.bare', locale),
          gap: false,
          action: 'verify',
        }
      }
      if (l.declared?.by.you) {
        const parts = [
          source
            ? say('partner.company.edit.line.yours.from', locale, { source })
            : t('partner.company.edit.line.yours', locale),
        ]
        const below =
          kindOf(l.from) === 'person' &&
          SHARE_TYPES.includes(l.type) &&
          l.percentBp !== null &&
          l.percentBp <= THRESHOLD_BP &&
          !owners.has(l.from)
        if (below) parts.push(t('partner.company.edit.line.below', locale))
        return {
          linkId: l.id,
          text,
          meta: parts.join(' · '),
          gap: false,
          action: l.can?.edit ? 'edit' : null,
        }
      }
      return { linkId: l.id, text, meta: null, gap: false, action: null }
    })
}

/** One thing left before the file goes, or after it (D2 v215 state 10). */
export type TodoItem = {
  key: string
  title: string
  /** « Étape 2 · à déposer ». */
  meta: string
  step: CompanyStepKey
  /** « À vous », with the button that leads to the step; or the legal representative. */
  who: 'you' | 'representative'
  action: 'drop' | 'complete' | null
}

/** The rule's words in the line « Preuve de la règle de signature ». */
const RULE_WORDS = {
  one_of_n: 'partner.company.edit.todo.rule.one_of_n',
  two_of_n: 'partner.company.edit.todo.rule.two_of_n',
  delegation: 'partner.company.edit.todo.rule.delegation',
} as const satisfies Record<string, MessageKey>

/** The pieces the legal representative gives when the adviser leaves them, by step. */
const LEFT: Record<string, CompanyStepKey> = {
  registration_extract: 'identity',
  annual_accounts: 'identity',
  ownership_chart: 'ownership',
  share_register: 'ownership',
  bank_statement_header: 'funds',
}

/**
 * What is left (D2 v215 states 10 and 10 c): the adviser's own first, « À vous », which hold
 * « Envoyer » (the articles, dropped at step 2; the proof of a signature rule chosen without
 * one); then what is left to the legal representative, which does not hold it (a piece of a
 * person who is not the client, a piece of the company not given). The client's own piece is his
 * file's (state 5): never asked here.
 */
export function companyTodo(
  file: CompanyFile,
  people: CompanyPeople | null,
  clientPersonId: string | null,
  locale: Locale,
): TodoItem[] {
  const items = file.sections.flatMap((s) => s.items)
  const open = (kind: string) => items.some((i) => i.kind === kind && OPEN.includes(i.status))
  const out: TodoItem[] = []
  if (open('articles_of_association')) {
    out.push({
      key: 'articles',
      title: t('inv.ef.kind.articles_of_association', locale),
      meta: t('partner.company.edit.todo.articles.meta', locale),
      step: 'ownership',
      who: 'you',
      action: 'drop',
    })
  }
  const rule = people?.rule
  // Chosen by the adviser without a proof read (« Saisi par vous »): the register's or the seed's
  // rule asks nothing of them.
  if (rule && open('signatory_powers') && rule.source === 'team' && !rule.document) {
    out.push({
      key: 'rule',
      title: t('partner.company.edit.todo.rule', locale),
      meta: say('partner.company.edit.todo.rule.meta', locale, {
        rule: t(RULE_WORDS[rule.kind], locale),
      }),
      step: 'people',
      who: 'you',
      action: 'complete',
    })
  }
  for (const p of people?.persons ?? []) {
    if (p.id === clientPersonId) continue
    if (p.piece.status !== 'requested' && p.piece.status !== 'refused') continue
    out.push({
      key: `piece-${p.id}`,
      title: say('partner.company.edit.todo.piece', locale, {
        name: `${p.firstNames} ${p.lastName}`.trim(),
      }),
      meta: t('partner.company.edit.todo.left.people', locale),
      step: 'people',
      who: 'representative',
      action: null,
    })
  }
  for (const [kind, step] of Object.entries(LEFT)) {
    if (!open(kind)) continue
    out.push({
      key: kind,
      title: t(`inv.ef.kind.${kind}` as MessageKey, locale),
      meta: t(`partner.company.edit.todo.left.${step}` as MessageKey, locale),
      step,
      who: 'representative',
      action: null,
    })
  }
  return out
}

/** The rail's « À compléter : … » under a step where the adviser still owes something (10 c). */
export function todoByStep(todo: TodoItem[], locale: Locale) {
  const by: Partial<Record<CompanyStepKey, string>> = {}
  for (const step of ['ownership', 'people'] as const) {
    const mine = todo.filter((i) => i.who === 'you' && i.step === step)
    if (mine.length === 0) continue
    by[step] = say('partner.company.edit.todo.rail', locale, {
      what: mine
        .map((i) => t(`partner.company.edit.todo.rail.${i.key}` as MessageKey, locale))
        .join(', '),
    })
  }
  return by
}

/**
 * An American person among the signatories or the beneficial owners (D2 v215 state 13), or an
 * American entity (step 4, « Entité américaine ? Oui »): the file goes, the subscription is
 * handled with 1vest's team.
 */
export function usPersons(people: CompanyPeople | null): string[] {
  return (people?.persons ?? [])
    .filter((p) => (p.signatory || p.owner) && p.identity?.nationalities.includes('US'))
    .map((p) => p.id)
}

/** « 02/12/2026 » as `2026-12-02`; null when it is no day. */
export function dayFromText(text: string): string | null {
  const m = /^\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})\s*$/.exec(text)
  if (!m) return null
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const at = new Date(Date.UTC(y, mo - 1, d))
  if (at.getUTCFullYear() !== y || at.getUTCMonth() !== mo - 1 || at.getUTCDate() !== d) return null
  return `${m[3]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** `2026-12-02` written « 02/12/2026 », as the field takes it. */
export const textFromDay = (iso: string | null | undefined) =>
  iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : ''

/** « 12,5 » as 1 250 bp; null when it is no percentage between 0,01 and 100. */
export function bpFromText(text: string): number | null {
  const v = Number(text.replace(/\s|%/g, '').replace(',', '.'))
  if (!Number.isFinite(v) || v <= 0 || v > 100) return null
  const bp = Math.round(v * 100)
  return Math.abs(bp - v * 100) < 1e-6 ? bp : null
}

/** 1 250 bp as « 12,5 », as the field reads it. */
export const textFromBp = (bp: number | null | undefined, locale: Locale) =>
  bp === null || bp === undefined
    ? ''
    : new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
        maximumFractionDigits: 2,
        useGrouping: false,
      }).format(bp / 100)

/**
 * Who follows a company the firm already has (D2 v215 state 12), each part said only when it is
 * known: no « foyer — », no adviser named when the company has none.
 */
export function followedLine(followed: NonNullable<FirmCompany['followed']>, locale: Locale) {
  const { household, adviser } = followed
  if (adviser?.you)
    return household
      ? say('partner.company.find.followed.you', locale, { household })
      : t('partner.company.find.followed.you.plain', locale)
  if (adviser && household)
    return say('partner.company.find.followed', locale, { household, adviser: adviser.name })
  if (adviser)
    return say('partner.company.find.followed.adviser', locale, { adviser: adviser.name })
  if (household) return say('partner.company.find.followed.household', locale, { household })
  return t('partner.company.find.followed.plain', locale)
}
