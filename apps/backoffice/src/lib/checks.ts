import type { CheckLine } from './core'
import { withoutPureRegistered } from './eligibility'
import type { Say, Words } from './formats'

/**
 * The words of a check line of BO-21 (D3 v92, `BO-21-controle`, `-regarder`, `-hors-parcours`;
 * ADR `2026-11-29-the-check-lines`): `core` gives each line a `code` and raw `params` (amounts in
 * cents, fees in basis points, times in ISO 8601); the screen says them. A line's source is the
 * sentence under its label; a blocking line says why; a line to look at says, in its panel,
 * what to see, the values to compare and the facts to see it by.
 */
export type CheckText = {
  source: string
  block: string | null
  see: string
  /** Two values side by side (line 9: the holder, and the account's holder). */
  compare: { label: string; value: string; icon: 'person' | 'bank' }[][]
  facts: { label: string; value: string }[]
  /** Line 9's piece (D3, « La pièce »): the holder's bank statement, for a reader of the file. */
  piece: string | null
}

export type CheckKind = 'ok' | 'look' | 'block' | 'info'
export type CheckContext = {
  channel: string | null | undefined
  /** The order's share class (line 1 names it): line 8 says its cap by it, as D3 writes. */
  shareClass?: string | null
}

type Fmt = Pick<Words, 'say' | 'money' | 'date' | 'time' | 'locale'>

/** A line's result as the screen marks it. */
export function resultOf(line: CheckLine): CheckKind {
  const r = line.result as string
  if (r === 'conforme' || r === 'ok') return 'ok'
  if (r === 'blocking' || r === 'block') return 'block'
  return r === 'info' ? 'info' : 'look'
}

export type CheckCounts = { ok: number; look: number; seen: number; block: number; info: number }

export function countsOf(lines: CheckLine[]): CheckCounts {
  const of = (kind: CheckKind) => lines.filter((l) => resultOf(l) === kind)
  return {
    ok: of('ok').length,
    look: of('look').length,
    seen: of('look').filter((l) => l.seen).length,
    block: of('block').length,
    info: of('info').length,
  }
}

/**
 * The tab's points (D3: `BO-21-controle` counts 4 with its three lines seen, `-hors-parcours` 5
 * with one of three seen): every line to look at, seen or not, every blocking line, the
 * information.
 */
export const pointsOf = (c: CheckCounts) => ({ block: c.block, look: c.look, info: c.info })

/** What is left before the decision: the blocking lines, and the lines to look at not seen. */
export const leftOf = (c: CheckCounts) => ({ block: c.block, unseen: c.look - c.seen })

/**
 * « Valider la souscription » comes from the lines: nothing left on them. Lines not read (a failed
 * read) hold it, except on an institutional order, which has no BO-21 lines.
 */
export const readyToCheck = (
  canCheck: boolean,
  counts: CheckCounts | null,
  channel: string | null | undefined,
) => {
  if (!canCheck) return false
  if (!counts) return channel === 'institutional'
  const left = leftOf(counts)
  return left.block + left.unseen === 0
}

/**
 * « Marquer comme vu » in a line's panel: the middle office's (`check` in the order's actions),
 * on an order under review, on a line to look at (`core` holds the same rule).
 */
export const canMarkSeen = (
  s: { status: string; actions: string[]; middleOfficeCheckedAt?: string | null },
  line: CheckLine | null | undefined,
) =>
  // BO-21's check of a retail order, or BO-22's acceptance of an LP's (#721 point 29).
  ((s.status === 'under_review' && s.actions.includes('check') && !s.middleOfficeCheckedAt) ||
    (s.status === 'signed' && s.actions.includes('confirm_commitment'))) &&
  !!line &&
  resultOf(line) === 'look'

/** A comment as `core` counts it: a form sends a line break as CRLF, the browser counted one. */
export const commentOf = (raw: string) => raw.replace(/\r\n/g, '\n') || null

/**
 * What is left before the decision, as D3 writes it in the head (`BO-21-regarder`,
 * `-hors-parcours`): the count, the kind of each line, where, and what a blocking line stops;
 * « Tout est fait » once nothing is.
 */
export function leftToDo(
  counts: CheckCounts,
  say: Say,
): { done: boolean; title: string; text: string } {
  const { block, unseen } = leftOf(counts)
  const total = block + unseen
  if (total === 0)
    return { done: true, title: say('bo.todo.done.title'), text: say('bo.todo.done') }
  const kinds = (kind: 'look' | 'block', n: number) =>
    say(n === 1 ? `bo.todo.${kind}.one` : `bo.todo.${kind}`, { n })
  const what =
    block && unseen
      ? say('bo.todo.both', { block: kinds('block', block), n: unseen })
      : block
        ? kinds('block', block)
        : kinds('look', unseen)
  const stops = block > 0 ? ` ${say(block === 1 ? 'bo.todo.stops.one' : 'bo.todo.stops')}` : ''
  return {
    done: false,
    title: say(total === 1 ? 'bo.todo.left.one' : 'bo.todo.left', { n: total }),
    text: `${say('bo.todo.where', { what })}${stops}`,
  }
}

/** The note beside « Valider la souscription »: available, or what it waits for (D3). */
export function checkNote(counts: CheckCounts, ready: boolean, say: Say): string {
  if (ready) return say('bo.sub.check.ready')
  const { block, unseen } = leftOf(counts)
  if (block === 0) return say('bo.sub.check.wait')
  const parts = [
    say(block === 1 ? 'bo.sub.check.left.block.one' : 'bo.sub.check.left.block', { n: block }),
    ...(unseen > 0
      ? [
          say(unseen === 1 ? 'bo.sub.check.left.unseen.one' : 'bo.sub.check.left.unseen', {
            n: unseen,
          }),
        ]
      : []),
  ]
  return say('bo.sub.check.wait.block', { left: parts.join(', ') })
}

/** The facts each line to look at shows in its panel, in this order. */
const FACTS: Record<number, string[]> = {
  9: ['ibanEnd', 'ribIban', 'mandate'],
  10: ['amount', 'base', 'threshold', 'acceptedAt'],
  11: ['amount', 'base', 'share', 'threshold'],
  13: ['changedAt', 'days'],
}

const MONEY = new Set(['amount', 'minimum', 'base', 'maximum', 'held'])
const BASIS_POINTS = new Set(['entryFeeBp', 'capBp'])
const PERCENT = new Set(['threshold'])

/** A count of units in the singular: under 2 in French (« 0 part », « 1,5 part »), 1 in English. */
const oneUnit = (n: number, locale: 'fr' | 'en') => (locale === 'fr' ? n < 2 : n === 1)

/** « 150,00 € » from `core`'s « 150.000000 »: two decimals at least, the ones it holds after. */
const navMoney = (value: string, locale: 'fr' | 'en') =>
  new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  })
    .format(Number(value))
    .replace(/\u202f/g, '\u00a0')

/** « 02/2026 » from `2026-02`; nothing from a version that is not a month (a document's id). */
const month = (v: string | undefined) => {
  const m = v ? /^(\d{4})-(\d{2})$/.exec(v) : null
  return m ? `${m[2]}/${m[1]}` : ''
}

/** The day of an instant in Paris, to tell whether two times fall on the same day. */
const parisDay = (at: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(at))

export function checkText(line: CheckLine, f: Fmt, context: CheckContext): CheckText {
  const { say } = f
  const p = line.params ?? {}
  const n = line.n
  const percent = (value: number) =>
    say('bo.check.percent', {
      n: new Intl.NumberFormat(f.locale === 'en' ? 'en-GB' : 'fr-FR', {
        maximumFractionDigits: 2,
      }).format(value),
    })
  const cents = (key: string) => (p[key] === undefined ? null : Number(p[key]))
  // Each value as the screen writes it: money whole unless it has cents, a fee as a percent, a
  // time as its date and its hour (`…Date`, `…Time`).
  const values: Record<string, string> = {}
  for (const [key, raw] of Object.entries(p)) {
    if (MONEY.has(key)) {
      const minor = Number(raw)
      values[key] = f.money(minor, 'EUR', minor % 100 === 0 ? 0 : 2)
    } else if (BASIS_POINTS.has(key)) values[key] = percent(Number(raw) / 100)
    else if (PERCENT.has(key)) values[key] = percent(Number(raw))
    else if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) {
      values[key] = f.date(raw)
      values[`${key}Date`] = f.date(raw)
      values[`${key}Time`] = f.time(raw)
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) values[key] = f.date(`${raw}T12:00:00Z`)
    else values[key] = raw
  }
  const amount = cents('amount')
  const base = cents('base')
  // Line 11: the order's share of the least the holder declared, as D3 writes it (« 18 % »);
  // to a tenth when the whole percent would read as the threshold it is over (10,4 %, not 10 %).
  if (n === 11 && amount !== null && base) {
    const exact = (amount * 100) / base
    const whole = Math.round(exact)
    const over = line.code === 'over' && whole <= Number(p.threshold)
    values.share = percent(over ? Math.ceil(exact * 10) / 10 : whole)
  }
  if (!values.class && context.shareClass) values.class = context.shareClass
  // A direct order's fee is the house's, none when the class sets none (`core` reads it as 0).
  if (n === 8 && context.channel === 'direct' && p.capBp === undefined) values.capBp = percent(0)
  // Line 5: the groups left, as `core` names them (`missing`), not counted against its constant.
  const missing = p.missing ? p.missing.split(',').filter(Boolean) : []
  if (n === 5 && missing.length) values.left = String(missing.length)
  if (p.paymentMethod) values.paymentMethod = say(`bo.method.${p.paymentMethod}`) || p.paymentMethod
  // The whole IBAN to a reader of the holder's file (`core` sends `iban`), its end otherwise.
  if (p.iban) values.ibanEnd = p.iban.replace(/(.{4})(?=.)/g, '$1\u00a0')
  else if (p.ibanEnd) values.ibanEnd = say('bo.check.iban.end', { end: p.ibanEnd })
  // Line 9: the IBAN the automatic reading read on the account's piece (#218), beside the file's.
  if (n === 9 && p.ribIban) values.ribIban = p.ribIban.replace(/(.{4})(?=.)/g, '$1\u00a0')
  if (p.days)
    values.days = say(p.days === '1' ? 'bo.check.days.one' : 'bo.check.days', { n: p.days })
  if (p.channel) values.channel = say(`bo.check.channel.${p.channel}`) || p.channel
  const number = (raw: string) =>
    new Intl.NumberFormat(f.locale === 'en' ? 'en-GB' : 'fr-FR', {
      maximumFractionDigits: 6,
    }).format(Number(raw))
  // Line 1, a minimum in units (#656, D3 v165 `BO-21-minimum-etats`): « 658 parts, soit
  // 98 700,00 € à la dernière valeur liquidative, 150,00 € au 13/11/2026 », in place of the amount.
  if (n === 1 && p.units) {
    values.units = number(p.units)
    if (p.nav && p.navDate && p.minimum && line.code !== 'below_access_floor')
      values.minimum = say(
        p.units === '1' ? 'bo.check.1.minimum.units.one' : 'bo.check.1.minimum.units',
        {
          units: values.units,
          minimum: f.money(Number(p.minimum), 'EUR', 2),
          nav: navMoney(p.nav, f.locale),
          navDate: values.navDate ?? '',
        },
      )
  }
  // Line 1 with the class's maximum on the total subscribed in the fund (D3 v186
  // `BO-21-plafond-etats`, #790): the total with this order, and the most the order may be.
  if (n === 1 && p.maximum && p.held !== undefined && amount !== null) {
    const held = Number(p.held)
    const whole = (minor: number) => f.money(minor, 'EUR', minor % 100 === 0 ? 0 : 2)
    values.total = whole(held + amount)
    values.room = whole(Math.max(0, Number(p.maximum) - held))
  }
  // Line 2, a class without the pure registered form: its routes, as BO-61 names them.
  if (n === 2 && p.routes) {
    const names = p.routes
      .split(',')
      .filter(Boolean)
      .map((r) => say(`bo.check.route.${r}`) || r)
    values.routes =
      names.length > 1
        ? say('bo.check.and', { list: names.slice(0, -1).join(', '), last: names.at(-1) ?? '' })
        : (names[0] ?? '')
    values.holder = say(
      p.holder === 'legal_entity' ? 'bo.check.holder.entity' : 'bo.check.holder.person',
    )
  }

  // BO-22's lines (#721 point 29): the category and its status, the rule, the names in a list.
  const list = (raw: string | undefined) => {
    const names = (raw ?? '').split('|').filter(Boolean)
    if (names.length === 0) return say('bo.inst.nobody')
    return names.length > 1
      ? say('bo.check.and', { list: names.slice(0, -1).join(', '), last: names.at(-1) ?? '' })
      : (names[0] ?? '')
  }
  if (n === 15) {
    if (p.category) values.category = say(`bo.inst.category.${p.category}`) || p.category
    if (p.status) values.status = say(`bo.inst.status.${p.status}`) || p.status
  }
  // A role that does not read the entity's file gets line 16 without its rule (#1287): the
  // line's plain words then stand.
  if (n === 16 && p.rule) {
    values.rule =
      (p.rule === 'delegation' && p.needed === '2'
        ? say('bo.inst.rule.delegation.two')
        : say(`bo.inst.rule.${p.rule}`)) || ''
    values.signed = list(p.signed)
    values.left = list(p.left)
  }
  const variant = variantOf(line, context, base)
  // A sentence whose value `core` left out (no amount on a draft, no withdrawal period) gives
  // way to the line's plain words rather than show a placeholder.
  const filled = (key: string) => {
    const text = say(key, values)
    return text.includes('{{') ? '' : text
  }
  const said =
    n === 4 && line.code !== 'paper' && line.code !== 'not_signed'
      ? readings(p, f)
      : filled(`bo.check.${n}.source.${variant}`) || say(`bo.check.${n}.source`)
  // On the total subscribed in the fund, the units already subscribed there (D3 v165).
  const source =
    n === 1 &&
    p.units &&
    p.heldUnits !== undefined &&
    (variant === 'met' || variant === 'below.units')
      ? `${said} ${say(oneUnit(Number(p.heldUnits), f.locale) ? 'bo.check.1.heldUnits.one' : 'bo.check.1.heldUnits', { n: number(p.heldUnits) })}`
      : said
  const blocked =
    resultOf(line) === 'block'
      ? filled(`bo.check.${n}.block.${variant}`) || say('bo.check.block')
      : null
  // Above the maximum, the class that starts there (D3 v186: « À partir de 250 000 € au total,
  // c'est la part C »), when `core` found one.
  const block =
    blocked && n === 1 && line.code === 'above_maximum' && p.nextClass && p.nextFrom
      ? `${blocked} ${say(
          p.basis === 'cumulated' ? 'bo.check.1.next.cumulated' : 'bo.check.1.next',
          {
            from: f.money(Number(p.nextFrom), 'EUR', Number(p.nextFrom) % 100 === 0 ? 0 : 2),
            class: p.nextClass,
          },
        )}`
      : blocked
  // A band the session does not read (`base` left out by `core`) says the source alone.
  const unread = (n === 10 || n === 11) && base === null && line.code !== 'not_declared'
  const see = (unread ? '' : filled(`bo.check.${n}.see.${variant}`)) || source
  const compare =
    n === 9 && p.holderName && (p.ribHolder || p.accountHolder)
      ? [
          [
            {
              label: say('bo.check.fact.holderName'),
              value: p.holderName,
              icon: 'person' as const,
            },
            // The holder read on the RIB when it was read (#218, D3), the account's otherwise.
            p.ribHolder
              ? {
                  label: say('bo.check.fact.ribHolder'),
                  value: p.ribHolder,
                  icon: 'bank' as const,
                }
              : {
                  label: say('bo.check.fact.accountHolder'),
                  value: p.accountHolder as string,
                  icon: 'bank' as const,
                },
          ],
        ]
      : []
  const facts = (FACTS[n] ?? [])
    .filter((k) => values[k])
    .map((k) => ({
      label: say(`bo.check.fact.${n}.${k}`) || say(`bo.check.fact.${k}`),
      value: values[k] as string,
    }))
    .filter((fact) => fact.label)
  const piece = n === 9 && p.documentId ? p.documentId : null
  return { source, block, see, compare, facts, piece }
}

/**
 * A line's title: line 1 names the maximum when the class has one (D3 v186
 * `BO-21-plafond-etats`, « Montant entre le minimum et le maximum de la part »).
 */
export function checkTitle(line: Pick<CheckLine, 'n' | 'params'>, say: Say): string {
  if (line.n === 1 && line.params?.maximum) return say('bo.check.1.max')
  return say(`bo.check.${line.n}`)
}

/**
 * The sentence's variant: the line's code, made precise where its params differ (no minimum,
 * no cap, the direct channel, a test's result, a band read or not, no name, one or several).
 */
function variantOf(line: CheckLine, context: CheckContext, base: number | null): string {
  const p = line.params ?? {}
  const code = line.code
  switch (line.n) {
    case 1:
      if (code === 'minimum_unknown' && p.units === '1') return 'minimum_unknown.one'
      // The class's maximum on the total subscribed in the fund (D3 v186, #790): the amount
      // already subscribed said when there is one.
      if (p.maximum && p.basis === 'cumulated' && (code === 'met' || code === 'above_maximum'))
        return `${code}.max${Number(p.held ?? 0) > 0 ? '.held' : ''}`
      // An AIF's waiver (D3 v186 states 3 and 4): the holder named, with the day compliance
      // confirmed its status, or the status declared and not yet confirmed.
      if (code === 'waived' && p.holderName && p.aifSince) return 'waived.since'
      if (code === 'below' && p.aifDeclared && p.holderName) return 'below.aif_declared'
      // A minimum in units below: the order is to be corrected (D3 v165 `BO-21-minimum-etats`).
      if (code === 'below' && p.units && p.nav) return 'below.units'
      if (code !== 'met') return code
      if (!p.minimum) return 'met.none'
      // On the total subscribed, a minimum in units says the units subscribed instead (D3 v165).
      if (p.units && p.basis === 'cumulated') return code
      // Under the class's minimum yet met: its basis let the order through (#616).
      return Number(p.amount) < Number(p.minimum) &&
        (p.basis === 'initial' || p.basis === 'cumulated')
        ? `met.after.${p.basis}`
        : code
    case 2:
      // A class whose holding routes leave out the pure registered form (#656, D3 v165).
      if (code === 'not_on_the_platform' && withoutPureRegistered(p.routes?.split(',') ?? []))
        return 'not_on_the_platform.routes'
      // An entity holds the order (#615): « personne morale » where D3 says « particulier »; an
      // LP team's class not open to legal persons, before its entity is chosen.
      if (code === 'met' && p.holder === 'legal_entity') return 'met.entity'
      return code === 'not_eligible' && context.channel === 'institutional'
        ? 'not_eligible.lp'
        : code
    case 5:
      if (code === 'missing') return p.missing?.split(',').length === 1 ? 'missing.one' : code
      if (code !== 'accepted' || !p.from || !p.to) return code
      if (p.from === p.to) return 'accepted.at'
      return parisDay(p.from) === parisDay(p.to) ? 'accepted.between' : 'accepted.span'
    case 6:
      return (code === 'paper' || code === 'electronic') && !p.signatory ? `${code}.unnamed` : code
    case 7:
      if (code === 'attested' && !p.by) return 'attested.unnamed'
      return code === 'test' && p.result ? `test.${p.result}` : code
    case 8:
      if (context.channel === 'direct') return `${code}.direct`
      // A class subscribed without a distribution fee (VFC 3 E, D3 v186): said, met or not.
      if (p.noDistributionFee === 'true' && (code === 'within' || code === 'no_distribution_fee'))
        return `${code === 'within' ? 'within' : code}.nofee`
      return code === 'within' && !p.capBp ? 'within.none' : code
    case 10:
      return (code === 'under' || code === 'not_accepted') && base === null
        ? `${code}.unread`
        : code
    case 11:
      if (code === 'not_declared') return code
      if (base === null) return `${code}.unread`
      return base === 0 ? `${code}.zero` : code
    case 12:
      if (code === 'confirmed' && p.count === '1') return 'confirmed.one'
      return code === 'unconfirmed' && p.unconfirmed === '1' ? 'unconfirmed.one' : code
    default:
      return code
  }
}

/**
 * Line 4 as D3 writes it: the key information document with its version and when it was read
 * (or only opened), before or after the order was entered; each other document and when it was
 * read; the signature. A time on the day of the time written before it is its hour alone.
 */
function readings(p: Record<string, string>, f: Fmt): string {
  const { say } = f
  let day: string | null = null
  const when = (at: string) => {
    const today = parisDay(at)
    const same = today === day
    day = today
    return same
      ? say('bo.check.4.at.time', { time: f.time(at) })
      : say('bo.check.4.at.day', { date: f.date(at), time: f.time(at) })
  }
  const parts: string[] = []
  // The documents the signatory was given to read (`core`): one of them not read before the
  // signature says so.
  const given = new Set((p.given ?? '').split(',').filter(Boolean))
  // Read to its end when `core` has the reading; opened otherwise (a fund with no KID file).
  const read = !!p.kidReadAt
  const kidAt = p.kidReadAt || p.kidOpenedAt
  if (kidAt) {
    const version = month(p.kidVersion)
    const at = when(kidAt)
    const order = p.orderAt
      ? say(kidAt <= p.orderAt ? 'bo.check.4.order.before' : 'bo.check.4.order.after', {
          when: when(p.orderAt),
        })
      : ''
    const key = `bo.check.4.kid${read ? '.read' : ''}${version ? '.version' : ''}`
    parts.push(say(key, { version, when: at, order }))
    if (!read && given.has('kid')) parts.push(say('bo.check.4.kid.unread'))
  } else {
    parts.push(say('bo.check.4.kid.none'))
    if (p.orderAt) parts.push(say('bo.check.4.order', { when: when(p.orderAt) }))
  }
  if (p.regulationReadAt) {
    // The month of its publication (`regulationEdition`); the version is a document's id.
    const version = month(p.regulationEdition) || month(p.regulationVersion)
    parts.push(
      say(version ? 'bo.check.4.regulation.version' : 'bo.check.4.regulation', {
        version,
        when: when(p.regulationReadAt),
      }),
    )
  } else if (given.has('regulation')) parts.push(say('bo.check.4.regulation.none'))
  parts.push(
    p.formReadAt
      ? say('bo.check.4.form', { when: when(p.formReadAt) })
      : say('bo.check.4.form.none'),
  )
  if (p.signedAt) parts.push(say('bo.check.4.signed', { when: when(p.signedAt) }))
  return parts.join(' ')
}

/**
 * The actions of BO-21's blocking lines that are not a request (D3 v165 `BO-21-minimum-etats`):
 * line 1 with no NAV to read a minimum in units at, « Saisir une valeur liquidative » (BO-62,
 * `nav.manage`); line 2 on a class without the pure registered form, « Voir la part » (BO-61,
 * `fund.manage`). A session without the right gets the line without a button (null).
 */
export function lineActions(
  lines: CheckLine[],
  may: { fund: boolean; nav: boolean } | null,
  fundId: string,
  shareClass: string | null | undefined,
  say: Say,
  entityFile?: string | null,
): Partial<Record<number, { href: string; label: string } | null>> {
  const actions: Partial<Record<number, { href: string; label: string } | null>> = {}
  const part = shareClass ? `?part=${encodeURIComponent(shareClass)}` : ''
  for (const line of lines) {
    if (resultOf(line) !== 'block') continue
    // An AIF's status declared, not yet confirmed (D3 v186 state 4): the entity's file, where
    // compliance confirms it; only for whom BO-42 is served.
    if (line.n === 1 && line.code === 'below' && line.params?.aifDeclared)
      actions[1] = entityFile
        ? {
            href: `/conformite/entites/${encodeURIComponent(entityFile)}`,
            label: say('bo.check.action.entityFile'),
          }
        : null
    if (line.n === 1 && line.code === 'minimum_unknown')
      actions[1] = may?.nav
        ? {
            href: `/fonds/${fundId}/valeurs-liquidatives${part}`,
            label: say('bo.check.action.nav'),
          }
        : null
    if (line.n === 2 && withoutPureRegistered(line.params?.routes?.split(',') ?? []))
      actions[2] = may?.fund
        ? { href: `/fonds/${fundId}${part}`, label: say('bo.check.action.class') }
        : null
  }
  return actions
}

/**
 * The line buttons of a record (D3 v165), reading the session's rights on the fund only when a
 * blocking line offers one: `readOffice` is `fundOffice`, its answer null or `unavailable` when
 * core does not give them, and then no line has a button.
 */
export async function lineActionsOf(
  lines: CheckLine[],
  readOffice: () => Promise<{ may: { fund: boolean; nav: boolean } } | 'unavailable' | null>,
  fundId: string,
  shareClass: string | null | undefined,
  say: Say,
  entityFile?: string | null,
): Promise<Partial<Record<number, { href: string; label: string } | null>>> {
  const offers = lines.some(
    (l) =>
      resultOf(l) === 'block' &&
      ((l.n === 1 && l.code === 'minimum_unknown') ||
        (l.n === 2 && withoutPureRegistered(l.params?.routes?.split(',') ?? []))),
  )
  const office = offers ? await readOffice() : null
  const may = office && office !== 'unavailable' ? office.may : null
  return lineActions(lines, may, fundId, shareClass, say, entityFile)
}
