import { pct } from './firms'
import type { Words } from './say'

/**
 * BO-51 « Enregistrer une nouvelle version » and « Première convention » (D3 v176
 * `BO-51-nouvelle-version`; D3 v187 `BO-51-nouvelle-version-etats`, `BO-51-premiere-convention`):
 * the shapes `core` serves as the drawer opens (`GET /v1/backoffice/firms/{id}/agreements`) and
 * once the signed agreement is read (`…/agreements/reading`), and the words the drawer makes of
 * them. A rate is typed and shown as its rule counts it: « 48 » % of the management fee, « 4,00 »
 * % of the amount for the entry fee; `core` keeps it in basis points.
 */

export type VersionClass = {
  shareClassId: string
  fund: { id: string; name: string; shortName: string | null }
  classCode: string
  open: boolean
  /** The version followed's entry fee cap, in basis points of the amount; null when closed. */
  entryFeeCapBp: number | null
  /** The most the class publishes; null when it publishes none. */
  entryFeeMaxBp: number | null
  /** The version followed's retrocession as its rule counts it (4 500 for 45 % of the fee). */
  retrocessionBp: number | null
  /** Whether the version takes a retrocession on the class (« Aucune » otherwise). */
  takesRetro: boolean
  rule: {
    feeBp: number
    base: 'nav_share' | 'subscriptions_net' | 'min_subscriptions_nav' | 'nav_pro_rata_subscriptions'
    unit: 'pct_of_fee' | 'pct_of_nav'
    maxBp: number
    pureRegistered: boolean
    source: string
    article: string | null
  } | null
}

export type AgreementDraft = {
  version: number
  /** The version followed; null for a first agreement (D3 v187 `BO-51-premiere-convention`). */
  follows: { version: number; startsOn: string; endsOn: string | null } | null
  /** The automatic readings an account may make a day (« les 30 lectures »). */
  readingCap: number
  classes: VersionClass[]
}

export type ReadRate = {
  shareClassId: string
  entryFeeCapBp: number | null
  retrocessionBp: number | null
}

export type Model = 'retrocession' | 'no_retrocession'
export type Invoicing = 'self_billing' | 'firm_invoice'

/** A first agreement's terms as read, each with the article that says it. */
export type ProposedTerms = {
  model: Model | null
  modelArticle: string | null
  frequency: 'quarterly' | null
  frequencyArticle: string | null
  /** Cents. */
  minimumAmount: number | null
  minimumArticle: string | null
  invoicingMode: Invoicing | null
  invoicingArticle: string | null
}

export type AgreementProposal = AgreementDraft & {
  signedOn: string | null
  signedPage: number | null
  startsOn: string | null
  startsArticle: string | null
  annexPage: number | null
  pageCount: number | null
  rates: ReadRate[]
  terms: ProposedTerms | null
  termsArticles: { from: string; to: string } | null
}

/** What the drawer holds for a class: each rate as typed. */
export type TypedRate = { shareClassId: string; entry: string; retro: string }

/** A first agreement's terms as chosen and typed (the minimum in euros, « 50,00 »). */
export type TypedTerms = { model: string; frequency: string; minimum: string; invoicing: string }

export type RateField = 'entry' | 'retro'

/** A rate field's key in the drawer's state: `{class}.entry`, `{class}.retro`. */
export const fieldKey = (id: string, field: RateField) => `${id}.${field}`

const numberIn = (locale: Words['locale'], decimals: { min: number; max: number }) =>
  new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    minimumFractionDigits: decimals.min,
    maximumFractionDigits: decimals.max,
    useGrouping: false,
  })

/** « 4,00 » for an entry fee cap of 400 basis points: the field's text, without « % ». */
export const entryText = (bp: number, locale: Words['locale']) =>
  numberIn(locale, { min: 2, max: 2 }).format(bp / 100)

/** « 48 », « 47,5 » for a retrocession of 4 800, 4 750 basis points of the fee. */
export const retroText = (bp: number, locale: Words['locale']) =>
  numberIn(locale, { min: 0, max: 2 }).format(bp / 100)

/** « 50,00 » for a minimum of 5 000 cents. */
export const euroText = (cents: number, locale: Words['locale']) =>
  numberIn(locale, { min: 2, max: 2 }).format(cents / 100)

/** « 24,6 Mo » for a file's size. */
export const megabytes = (bytes: number, w: Pick<Words, 'say' | 'locale'>) =>
  w.say('bo.firm.version.mb', {
    n: numberIn(w.locale, { min: 1, max: 1 }).format(bytes / (1024 * 1024)),
  })

/**
 * A rate as typed, in basis points: « 48 », « 4,00 », « 47.5 % » → 4 800, 400, 4 750. Null when
 * it is not a rate with at most two decimals (« 4,005 », « quatre »), or empty.
 */
export function bpOf(typed: string): number | null {
  const text = typed.replace(/[\s  ]/g, '').replace(/%$/, '')
  if (!/^\d{1,3}(?:[.,]\d{1,2})?$/.test(text)) return null
  const [whole, part = ''] = text.split(/[.,]/)
  return Number(whole) * 100 + Number(part.padEnd(2, '0'))
}

/** An amount in euros as typed, in cents: « 50,00 », « 50 » → 5 000; '' → null; else NaN. */
export function centsOf(typed: string): number | null {
  const text = typed.replace(/[\s  ]/g, '').replace(/€$/, '')
  if (text === '') return null
  if (!/^\d{1,7}(?:[.,]\d{1,2})?$/.test(text)) return Number.NaN
  const [whole, part = ''] = text.split(/[.,]/)
  return Number(whole) * 100 + Number(part.padEnd(2, '0'))
}

/** What the reading gave for a rate field, in basis points; null when it gave none. */
export function readOf(
  read: Pick<AgreementProposal, 'rates'> | null,
  id: string,
  field: RateField,
): number | null {
  const line = read?.rates.find((r) => r.shareClassId === id)
  if (!line) return null
  return field === 'entry' ? line.entryFeeCapBp : line.retrocessionBp
}

/** The version followed's value of a rate field, in basis points; null for a first agreement. */
export const followedOf = (c: VersionClass, field: RateField) =>
  field === 'entry' ? (c.open ? c.entryFeeCapBp : null) : c.takesRetro ? c.retrocessionBp : null

const textOf = (field: RateField, bp: number | null, locale: Words['locale']) =>
  bp === null ? '' : field === 'entry' ? entryText(bp, locale) : retroText(bp, locale)

/** The rates the drawer opens with: the version followed's, or nothing in a first agreement. */
export function typedRates(classes: readonly VersionClass[], locale: Words['locale']): TypedRate[] {
  return classes.map((c) => ({
    shareClassId: c.shareClassId,
    entry: textOf('entry', followedOf(c, 'entry'), locale),
    retro: textOf('retro', followedOf(c, 'retro'), locale),
  }))
}

/**
 * The rates after a reading: each field takes what was read, else the version followed's; a
 * field typed by hand keeps its value (D3 v187, state 2: the reading never replaces a value
 * typed by hand, it says what it read under it).
 */
export function afterReading(
  classes: readonly VersionClass[],
  current: readonly TypedRate[],
  typed: ReadonlySet<string>,
  read: Pick<AgreementProposal, 'rates'> | null,
  locale: Words['locale'],
): TypedRate[] {
  return classes.map((c) => {
    const now = current.find((r) => r.shareClassId === c.shareClassId)
    const value = (field: RateField) => {
      if (typed.has(fieldKey(c.shareClassId, field))) return now?.[field] ?? ''
      if (field === 'entry' && !c.open) return ''
      if (field === 'retro' && !c.takesRetro) return ''
      return textOf(field, readOf(read, c.shareClassId, field) ?? followedOf(c, field), locale)
    }
    return { shareClassId: c.shareClassId, entry: value('entry'), retro: value('retro') }
  })
}

/** « Sous le maximum », « Au maximum », « Au-dessus du maximum »: a retrocession against its rule. */
export function retroCheck(c: VersionClass, typed: string): 'below' | 'at' | 'above' | null {
  const bp = bpOf(typed)
  if (bp === null || !c.rule) return null
  return bp < c.rule.maxBp ? 'below' : bp === c.rule.maxBp ? 'at' : 'above'
}

/**
 * What is wrong with a rate as typed, said under its field (D3 v187, states 6 and 7): not a
 * number or empty says what to type, and is not checked against the maximum; above the fund
 * rules' maximum, or the class's published cap, is refused. Null when it may be saved.
 */
export function rateProblem(
  c: VersionClass,
  field: RateField,
  typed: string,
  w: Pick<Words, 'say' | 'locale'>,
): string | null {
  const bp = bpOf(typed)
  if (field === 'retro') {
    if (bp === null) return w.say('bo.firm.version.error.retro_nan')
    if (c.rule && bp > c.rule.maxBp)
      return w.say('bo.firm.version.error.retro_above', { max: pct(c.rule.maxBp, w) })
    return null
  }
  const example = entryText(c.entryFeeMaxBp ?? c.entryFeeCapBp ?? 400, w.locale)
  if (typed.trim() === '') return w.say('bo.firm.version.error.entry_empty', { example })
  if (bp === null) return w.say('bo.firm.version.error.entry_nan', { example })
  if (c.entryFeeMaxBp !== null && bp > c.entryFeeMaxBp)
    return w.say('bo.firm.version.error.entry_above', { max: pct(c.entryFeeMaxBp, w) })
  return null
}

/** The fields a class asks for: its entry fee cap while open, its retrocession when it takes one. */
export const fieldsOf = (c: VersionClass, model: string | null = null): RateField[] => [
  ...(c.open ? (['entry'] as const) : []),
  ...(c.takesRetro && model !== 'no_retrocession' ? (['retro'] as const) : []),
]

/** How many dates, terms, classes and rates the reading filled (« 2 dates et 7 taux remplis »). */
export function filledOf(p: AgreementProposal) {
  const dates = Number(p.signedOn !== null) + Number(p.startsOn !== null)
  const rates = p.rates.reduce(
    (n, r) => n + Number(r.entryFeeCapBp !== null) + Number(r.retrocessionBp !== null),
    0,
  )
  const terms = p.terms
    ? Number(p.terms.model !== null) +
      Number(p.terms.frequency !== null) +
      Number(p.terms.minimumAmount !== null) +
      Number(p.terms.invoicingMode !== null)
    : 0
  return { dates, terms, parts: p.follows ? 0 : p.rates.length, rates }
}

const list = (items: string[], locale: Words['locale']) =>
  new Intl.ListFormat(locale === 'en' ? 'en-GB' : 'fr-FR', { type: 'conjunction' }).format(items)

/**
 * « Lecture automatique : 2 dates et 7 taux remplis » (D3 v176), « … : 2 dates, 4 termes, 4 parts
 * et 5 taux remplis » for a first agreement (D3 v187).
 */
export function filledTitle(p: AgreementProposal, w: Pick<Words, 'say' | 'locale'>) {
  const f = filledOf(p)
  const count = (kind: 'dates' | 'terms' | 'parts' | 'rates', n: number) =>
    w.say(`bo.firm.version.read.${kind}.${n === 1 ? 'one' : 'many'}`, { n })
  const pieces = p.follows
    ? [count('dates', f.dates), count('rates', f.rates)]
    : [
        count('dates', f.dates),
        count('terms', f.terms),
        count('parts', f.parts),
        count('rates', f.rates),
      ]
  return w.say('bo.firm.version.read.title', { filled: list(pieces, w.locale) })
}

export type RateChange = {
  c: VersionClass
  field: RateField
  from: number
  to: number
}

/** The rates that differ from the version followed's, as typed: computed, never read. */
export function changesOf(classes: readonly VersionClass[], typed: readonly TypedRate[]) {
  const changes: RateChange[] = []
  for (const c of classes) {
    const t = typed.find((r) => r.shareClassId === c.shareClassId)
    if (!t) continue
    for (const field of ['entry', 'retro'] as const) {
      const from = followedOf(c, field)
      const to = bpOf(t[field])
      if (from !== null && to !== null && to !== from) changes.push({ c, field, from, to })
    }
  }
  return changes
}

/**
 * What the reading found changing against the version followed: the reading's box says what was
 * read, never a value typed over it (D3 v187, state 6: « passe de 45 % à 48 % » with 52 typed).
 */
export function readChangesOf(
  classes: readonly VersionClass[],
  read: readonly {
    shareClassId: string
    entryFeeCapBp: number | null
    retrocessionBp: number | null
  }[],
) {
  const changes: RateChange[] = []
  for (const c of classes) {
    const r = read.find((x) => x.shareClassId === c.shareClassId)
    if (!r) continue
    for (const field of ['entry', 'retro'] as const) {
      const from = followedOf(c, field)
      const to = field === 'entry' ? r.entryFeeCapBp : r.retrocessionBp
      if (from !== null && to !== null && to !== from) changes.push({ c, field, from, to })
    }
  }
  return changes
}

/** « 48 % » in French (a no-break space), « 48% » in English. */
export const pctText = (text: string, locale: Words['locale']) =>
  locale === 'fr' ? `${text} %` : `${text}%`

/** A rate in a sentence: « 48 % », « 4,00 % ». */
export const ratePct = (field: RateField, bp: number, w: Pick<Words, 'locale'>) =>
  pctText(textOf(field, bp, w.locale), w.locale)

/** « de 1vest Capital Europe 3 », « de Climate Transition »: French elides before a vowel. */
export const ofFund = (name: string, locale: Words['locale']) =>
  locale !== 'fr' ? name : /^[aeiouyàâäéèêëîïôöûüh]/i.test(name) ? `d’${name}` : `de ${name}`

/**
 * What changes, against the version followed (D3 v176, D3 v187 state 9): « Aucun taux ne change
 * par rapport à la version 2. », « Un seul taux change : la rétrocession de 1vest Capital
 * Europe 3 passe de 45 % à 48 %. », or « 3 taux changent : » and one line per rate.
 */
export function changeSaid(
  changes: readonly RateChange[],
  previous: number,
  w: Pick<Words, 'say' | 'locale'>,
): { head: string; lines: string[] } {
  if (changes.length === 0)
    return { head: w.say('bo.firm.version.change.none', { previous }), lines: [] }
  if (changes.length === 1) {
    const x = changes[0] as RateChange
    const change = w.say(`bo.firm.version.change.${x.field}`, {
      fund: x.c.fund.name,
      of: ofFund(x.c.fund.name, w.locale),
      from: ratePct(x.field, x.from, w),
      to: ratePct(x.field, x.to, w),
    })
    return { head: w.say('bo.firm.version.change.one', { change }), lines: [] }
  }
  const lines = changes.map((x, i) => {
    const line = w.say(`bo.firm.version.change.line.${x.field}`, {
      fund: x.c.fund.name,
      from: ratePct(x.field, x.from, w),
      to: ratePct(x.field, x.to, w),
    })
    return `${line}${i === changes.length - 1 ? '.' : w.locale === 'fr' ? ' ;' : ';'}`
  })
  return { head: w.say('bo.firm.version.change.many', { n: changes.length }), lines }
}

/**
 * « Signature page 6, date d'effet à l'article 1, taux de l'annexe page 5. » (D3 v176); a first
 * agreement adds its terms and says « parts et taux de l'annexe » (D3 v187).
 */
export function wherePhrase(p: AgreementProposal, w: Pick<Words, 'say'>) {
  const f = filledOf(p)
  const terms = p.follows ? null : p.termsArticles
  const parts = [
    p.signedOn && p.signedPage !== null
      ? w.say('bo.firm.version.where.signed', { page: p.signedPage })
      : null,
    p.startsOn && p.startsArticle
      ? w.say('bo.firm.version.where.starts', { article: p.startsArticle })
      : null,
    terms
      ? terms.from === terms.to
        ? w.say('bo.firm.version.where.term', { article: terms.from })
        : w.say('bo.firm.version.where.terms', terms)
      : null,
    f.rates > 0 && p.annexPage !== null
      ? w.say(p.follows ? 'bo.firm.version.where.annex' : 'bo.firm.version.where.parts', {
          page: p.annexPage,
        })
      : null,
  ].filter((x): x is string => x !== null)
  if (parts.length === 0) return ''
  const said = parts.join(', ')
  return `${said.charAt(0).toUpperCase()}${said.slice(1)}.`
}

/** The day before a day: the version followed's last day (« s'arrête le 31/12/2026 »). */
export function dayBefore(day: string) {
  const at = Date.parse(`${day}T00:00:00Z`) - 86_400_000
  return new Date(at).toISOString().slice(0, 10)
}

/** Where a refusal goes in the drawer. */
export type FieldName =
  | { kind: 'signedOn' | 'startsOn' | 'key' | 'parts' }
  | { kind: 'terms'; term: 'model' | 'frequency' | 'invoicing' | 'minimumAmount' }
  | { kind: 'rate'; shareClassId: string; field: RateField | null }

/** What a refusal of `core` names: a day, the file, a term, the classes, or a class's rate. */
export function fieldOf(name: string): FieldName | null {
  if (name === 'signedOn' || name === 'startsOn') return { kind: name }
  if (name === 'key' || name === 'file') return { kind: 'key' }
  if (name === 'rates') return { kind: 'parts' }
  if (name === 'terms.invoicingMode') return { kind: 'terms', term: 'invoicing' }
  if (name === 'terms.model' || name === 'terms.frequency' || name === 'terms.minimumAmount')
    return { kind: 'terms', term: name.slice(6) as 'model' | 'frequency' | 'minimumAmount' }
  const m = /^rates\.([^.]+)(?:\.(entryFeeCapBp|retrocessionBp))?$/.exec(name)
  if (!m?.[1]) return null
  return {
    kind: 'rate',
    shareClassId: m[1],
    field: m[2] === 'entryFeeCapBp' ? 'entry' : m[2] === 'retrocessionBp' ? 'retro' : null,
  }
}

/** The drawer's key for a field: `signedOn`, `key`, `terms.model`, `{class}.retro`, `{class}`. */
export function keyOf(f: FieldName) {
  if (f.kind === 'terms') return `terms.${f.term}`
  if (f.kind === 'rate') return f.field ? fieldKey(f.shareClassId, f.field) : f.shareClassId
  return f.kind
}

/**
 * A refusal of `core` in words, under its field (D3 v187, states 5 and 8): the days with the
 * version followed's, an issued period's or the agreement's last day; a rate with its maximum.
 */
export function refusalText(
  f: FieldName,
  code: string,
  draft: AgreementDraft,
  w: Pick<Words, 'say' | 'locale' | 'date'>,
  sizeBytes: number | null = null,
): string {
  const say = (key: string, values?: Record<string, string | number>) =>
    w.say(key, values) || w.say('bo.firm.version.error.invalid')
  if (f.kind === 'signedOn' || f.kind === 'startsOn') {
    if (code === 'required')
      return say(
        f.kind === 'signedOn'
          ? 'bo.firm.version.error.signed.required'
          : 'bo.firm.version.error.starts.required',
      )
    const follows = draft.follows
    if (code === 'not_after_version' && follows)
      return say('bo.firm.version.error.not_after_version', {
        previous: follows.version,
        date: w.date(follows.startsOn),
        version: draft.version,
      })
    if (code === 'after_agreement_end' && follows?.endsOn)
      return say('bo.firm.version.error.after_agreement_end', { date: w.date(follows.endsOn) })
    return say(`bo.firm.version.error.${code}`)
  }
  if (f.kind === 'key') {
    if (code === 'type') return say('bo.firm.version.file.not_pdf')
    if (code === 'content') return say('bo.firm.version.file.content')
    if (code === 'size' && sizeBytes !== null)
      return say('bo.firm.version.file.too_big', { size: megabytes(sizeBytes, w) })
    return say(`bo.firm.version.error.${code}`)
  }
  if (f.kind === 'terms') return say(`bo.firm.version.error.terms.${f.term}`)
  if (f.kind !== 'rate') return say('bo.firm.version.error.parts')
  const c = draft.classes.find((x) => x.shareClassId === f.shareClassId)
  if (c && f.field === 'retro' && code === 'rate') return say('bo.firm.version.error.retro_nan')
  if (c?.rule && f.field === 'retro' && code === 'above_max')
    return say('bo.firm.version.error.retro_above', { max: pct(c.rule.maxBp, w) })
  if (c && f.field === 'entry' && code === 'rate')
    return say('bo.firm.version.error.entry_nan', {
      example: entryText(c.entryFeeMaxBp ?? c.entryFeeCapBp ?? 400, w.locale),
    })
  if (c && c.entryFeeMaxBp !== null && f.field === 'entry' && code === 'above_max')
    return say('bo.firm.version.error.entry_above', { max: pct(c.entryFeeMaxBp, w) })
  return say(`bo.firm.version.error.${code}`)
}

/** The terms a first agreement starts with: what was read, else nothing chosen. */
export function typedTerms(read: ProposedTerms | null, locale: Words['locale']): TypedTerms {
  return {
    model: read?.model ?? '',
    frequency: read?.frequency ?? '',
    minimum: read?.minimumAmount != null ? euroText(read.minimumAmount, locale) : '',
    invoicing: read?.invoicingMode ?? '',
  }
}

/** The first agreement's terms as `core` takes them, or the fields to correct. */
export function termsEntry(typed: TypedTerms):
  | {
      terms: {
        model: Model
        frequency: 'quarterly'
        minimumAmount: number | null
        invoicingMode: Invoicing
      }
    }
  | { fields: ('model' | 'frequency' | 'invoicing' | 'minimumAmount')[] } {
  const fields: ('model' | 'frequency' | 'invoicing' | 'minimumAmount')[] = []
  if (typed.model !== 'retrocession' && typed.model !== 'no_retrocession') fields.push('model')
  if (typed.frequency !== 'quarterly') fields.push('frequency')
  const minimum = centsOf(typed.minimum)
  if (minimum !== null && Number.isNaN(minimum)) fields.push('minimumAmount')
  if (typed.invoicing !== 'self_billing' && typed.invoicing !== 'firm_invoice')
    fields.push('invoicing')
  if (fields.length > 0) return { fields }
  return {
    terms: {
      model: typed.model as Model,
      frequency: 'quarterly',
      minimumAmount: minimum,
      invoicingMode: typed.invoicing as Invoicing,
    },
  }
}
