import { createHash, randomUUID } from 'node:crypto'
import { type Locale, type MessageKey, t as text } from '@1vest/i18n'
import { and, desc, eq, isNotNull, or } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Address } from '../db/schema/parties'
import { type Block, type PageDocument, renderPdf } from '../documents/pdf'
import type { Storage } from '../documents/storage'
import { clientUsers, holderPlace } from '../subscriptions/people'
import { notify, record, type Tx, type Writer } from '../write'
import {
  type Answers,
  type Commitments,
  CRITERIA,
  type Criterion,
  KEY,
  KNOWLEDGE,
  type Preferences,
  type Profile,
  suitabilityParts,
} from './appropriateness'
import { sustainabilityOf } from './sustainability'

/**
 * The suitability statement of an ELTIF sold directly (ELTIF Regulation 30(1); MiFID II 25(6);
 * Delegated Regulation 2017/565, 54(12)): a PDF on a durable medium, generated after the test and
 * before the order, filed in « Mes documents ». Generated again when the investor gives the
 * express consent of a "not suitable" result; both versions are kept (D1, frames.md 5).
 */
export const STATEMENT_CATEGORY = 'suitability_statement'

export type StatementFacts = {
  locale: Locale
  /** When this version is issued: the test's time, or the consent's for the second one. */
  issuedAt: Date
  testedAt: Date
  validUntil: string | null
  suitable: boolean
  answers: Answers
  investor: {
    civility: string | null
    firstNames: string
    lastName: string
    birthDate: string | null
    address: Address | null
  }
  fund: {
    name: string
    shareClass: string
    profile: Profile
    years: number | null
    distributes: boolean
    /** The fund's rules allow units to be matched (30(2)). */
    unitMatching: boolean
  }
  /** Band codes of the block `wealth_and_source_of_funds` (INV-43). */
  financial: { income?: unknown; wealth?: unknown; assets?: unknown }
  consent: { name: string; at: Date } | null
  /**
   * #35: her sustainability preferences, what the fund publishes, the criteria it does not meet
   * and when she adapted her preferences for this order; null for a test without the question.
   */
  sustainability: {
    preferences: Preferences | null
    gaps: Criterion[]
    commitments: Commitments
    adaptedAt: Date | null
  } | null
}

const fill = (s: string, values: Record<string, string | number>) =>
  s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(values[k] ?? ''))

const PARIS = 'Europe/Paris'
export const intlLocale = (l: Locale) => (l === 'fr' ? 'fr-FR' : 'en-GB')
export const day = (d: Date, l: Locale) =>
  new Intl.DateTimeFormat(intlLocale(l), {
    timeZone: PARIS,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d)
export const time = (d: Date, l: Locale) =>
  new Intl.DateTimeFormat(intlLocale(l), {
    timeZone: PARIS,
    hour: '2-digit',
    minute: '2-digit',
  }).format(d)
/** A calendar date, 'YYYY-MM-DD', as dd/mm/yyyy in both languages. */
export const isoDay = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/')

/** Brand guide 4.3: « 1,2 M€ » / "€1.2m" from a million, in full below. */
const euros = (amount: number, l: Locale) =>
  amount >= 1_000_000
    ? fill(text('statement.amount.millions', l), {
        n: new Intl.NumberFormat(intlLocale(l), { maximumFractionDigits: 1 }).format(
          amount / 1_000_000,
        ),
      })
    : new Intl.NumberFormat(intlLocale(l), {
        style: 'currency',
        currency: 'EUR',
        maximumFractionDigits: 0,
      }).format(amount)

/**
 * A band of INV-43 in words, from its code: `50k_to_100k` (or `50k_100k`), `under_50k`,
 * `over_1m`. The lists of bands are parameters still to be set (BO-94); a code this cannot read
 * leaves its clause out rather than print a code.
 */
export function band(code: unknown, l: Locale, part = false): string | null {
  if (typeof code !== 'string') return null
  const amount = (n: string, unit?: string) =>
    euros(Number(n) * (unit === 'm' ? 1_000_000 : unit === 'k' ? 1_000 : 1), l)
  const range = /^(\d+(?:\.\d+)?)(k|m)?_(?:to_)?(\d+(?:\.\d+)?)(k|m)?$/.exec(code)
  if (range) {
    const key = part ? 'statement.band.range.part' : 'statement.band.range'
    return fill(text(key, l), {
      from: amount(range[1] as string, range[2]),
      to: amount(range[3] as string, range[4]),
    })
  }
  const under = /^(?:under|less_than|below)_(\d+(?:\.\d+)?)(k|m)?$/.exec(code)
  if (under)
    return fill(text('statement.band.under', l), { to: amount(under[1] as string, under[2]) })
  const over = /^(?:over|more_than|above)_(\d+(?:\.\d+)?)(k|m)?$/.exec(code)
  if (over)
    return fill(text('statement.band.over', l), { from: amount(over[1] as string, over[2]) })
  return null
}

const gender = (civility: string | null) =>
  civility === 'Mme' ? 'f' : civility === 'M.' ? 'm' : 'x'

/** Whether a key exists: some texts have a version per liquidity profile, some do not. */
const has = (key: string, l: Locale): key is MessageKey =>
  typeof text(key as MessageKey, l) === 'string'

const pct = (n: number) => `${n}\u00a0%`

/**
 * The fifth line of « Motifs » (#35, D1 (suite) v35, states 5 a and 5 b): no preference; or, per
 * criterion chosen, what she wants and what the fund publishes; then, the fund not meeting them,
 * the day she adapted them for this order.
 */
export function sustainabilityText(
  s: NonNullable<StatementFacts['sustainability']>,
  l: Locale,
): string {
  const tr = (key: MessageKey, values: Record<string, string | number> = {}) =>
    fill(text(key, l), values)
  const wants = s.preferences
  if (!wants) return tr('statement.sustainability.none')
  const c = s.commitments
  const source = c.publishedOn
    ? tr('statement.sustainability.source', { date: isoDay(c.publishedOn) })
    : ''
  const topics = new Intl.ListFormat(intlLocale(l), { type: 'conjunction' }).format(
    (wants.pai ?? []).map((t) => text(`statement.sustainability.topic.${t}` as MessageKey, l)),
  )
  const sentences: string[] = []
  for (const k of CRITERIA) {
    if (!(k in wants)) continue
    if (k === 'pai') {
      sentences.push(tr('statement.sustainability.wish.pai', { topics }))
      sentences.push(
        c.pai === true
          ? tr('statement.sustainability.met.pai', { source })
          : c.pai === false
            ? tr('statement.sustainability.not_considered')
            : tr('statement.sustainability.unpublished'),
      )
      continue
    }
    sentences.push(tr(`statement.sustainability.wish.${k}`, { share: pct(wants[k] as number) }))
    const held = c[k]
    sentences.push(
      held === null
        ? tr('statement.sustainability.unpublished')
        : tr(`statement.sustainability.met.${k}`, { share: pct(held), source }),
    )
  }
  if (s.gaps.length > 0 && s.adaptedAt) {
    sentences.push(
      tr('statement.sustainability.adapted', {
        date: day(s.adaptedAt, l),
        time: time(s.adaptedAt, l),
      }),
    )
  }
  return sentences.join(' ')
}

/**
 * The lines of « Motifs », in the order of the design, each with whether it matches: the four
 * parts the result reads, then sustainability, which never decides it (#35, rule 3).
 */
export function reasonLines(
  f: StatementFacts,
): { label: MessageKey; text: string; matches: boolean }[] {
  const l = f.locale
  const a = f.answers
  const profile = f.fund.profile
  const parts = suitabilityParts(a, profile)
  const tr = (key: MessageKey, values: Record<string, string | number> = {}) =>
    fill(text(key, l), values)
  const list = (items: string[]) =>
    new Intl.ListFormat(intlLocale(l), { type: 'conjunction' }).format(items)

  // Knowledge: what the answers show, never a score (frames.md, question 39).
  let knowledge: string
  if (parts.knowledge) knowledge = tr(`statement.knowledge.${profile}`)
  else {
    const missed = KNOWLEDGE.filter((k) => a[k] !== KEY[profile][k]).map((k) => {
      const own = `statement.topic.${k}.${profile}`
      return has(own, l) ? text(own, l) : text(`statement.topic.${k}` as MessageKey, l)
    })
    knowledge = tr(`statement.knowledge.gaps.${profile}`, { topics: list(missed) })
  }

  // Experience: what was held (E1), the unlisted investments (E2), and finance (E4).
  const held = (a.E1 ?? []).filter((v) => v !== 'none')
  const unlisted = a.E2 && a.E2 !== '0' ? a.E2 : null
  const products = list(held.map((p) => text(`statement.product.${p}` as MessageKey, l)))
  const count = unlisted ? text(`statement.experience.count.${unlisted}` as MessageKey, l) : ''
  const experience = [
    tr(
      `statement.experience.${held.length ? 'held' : 'none'}.${unlisted ? 'unlisted_some' : 'unlisted_none'}`,
      { products, count },
    ),
    a.E4 === 'yes' ? tr('statement.experience.finance') : null,
  ]
    .filter(Boolean)
    .join(' ')

  // Financial situation: the bands of INV-43, then the loss bearable (O2).
  const income = band(f.financial.income, l)
  const wealth = band(f.financial.wealth, l)
  const assets = band(f.financial.assets, l, true)
  const financial = [
    income ? tr('statement.financial.income', { band: income }) : null,
    wealth && assets
      ? tr('statement.financial.wealth_and_assets', { band: wealth, assets })
      : wealth
        ? tr('statement.financial.wealth', { band: wealth })
        : null,
    !wealth && assets
      ? tr('statement.financial.assets', { band: band(f.financial.assets, l) ?? assets })
      : null,
    a.O2 ? tr(`statement.loss.${a.O2}` as MessageKey) : null,
  ]
    .filter(Boolean)
    .join(' ')

  // Objectives and term: the first aim (O3), then the term (O1), with the fund's own figure.
  const term = f.fund.years ? tr(`statement.term.${profile}`, { years: f.fund.years }) : ''
  const objectives = [
    a.O3 ? tr(`statement.aim.${a.O3}` as MessageKey) : null,
    a.O3 === 'regular_income' && !f.fund.distributes ? tr('statement.aim.no_distribution') : null,
    a.O1 ? tr(`statement.stay.${profile}.${a.O1}` as MessageKey, { term }) : null,
  ]
    .filter(Boolean)
    .join(' ')

  return [
    { label: 'statement.reasons.knowledge', text: knowledge, matches: parts.knowledge },
    { label: 'statement.reasons.experience', text: experience, matches: parts.experience },
    { label: 'statement.reasons.financial', text: financial, matches: parts.financial },
    { label: 'statement.reasons.objectives', text: objectives, matches: parts.objectives },
    ...(f.sustainability
      ? [
          {
            label: 'statement.reasons.sustainability' as MessageKey,
            text: sustainabilityText(f.sustainability, l),
            matches: f.sustainability.gaps.length === 0,
          },
        ]
      : []),
  ]
}

/** The document, block by block, as the artboards draw it (frames.md 5.2). */
export function statementDocument(
  f: StatementFacts,
  options: { breaks?: boolean } = {},
): PageDocument {
  // The drawn page breaks (the consent, « À retenir » with the fifth line); `renderStatement`
  // lets the blocks flow instead when keeping them would run past two pages.
  const breaks = options.breaks ?? true
  const l = f.locale
  const tr = (key: MessageKey, values: Record<string, string | number> = {}) =>
    fill(text(key, l), values)
  const inv = f.investor
  const civility = inv.civility && has(`statement.civility.${inv.civility}`, l)
  const name = unbroken(
    [
      civility ? text(`statement.civility.${inv.civility}` as MessageKey, l) : null,
      `${inv.firstNames} ${inv.lastName.toLocaleUpperCase(intlLocale(l))}`,
    ]
      .filter(Boolean)
      .join(' '),
  )
  const fundName = f.fund.name.replace(/ (\d+)$/, '\u00a0$1')
  const address = inv.address
    ? [
        inv.address.line1,
        inv.address.line2,
        `${inv.address.postalCode} ${inv.address.city}`,
        region(inv.address.country, l),
      ]
        .filter(Boolean)
        .join(', ')
    : null
  const born = inv.birthDate
    ? tr(`statement.investor.born.${gender(inv.civility)}`, { date: isoDay(inv.birthDate) })
    : null
  const investorTail = [born ? `, ${born}.` : '.', address ? ` ${address}.` : ''].join('')

  const lines = reasonLines(f)
  // Sustainability is not counted: a gap never makes the fund « non adapté » (#35, rule 3).
  const off = lines.filter(
    (r) => !r.matches && r.label !== 'statement.reasons.sustainability',
  ).length
  // A "not suitable" result names how many answers do not match (one to four).
  const notSuitableDetail = `statement.result.not_suitable.detail.${Math.min(Math.max(off, 1), 4)}`

  const blocks: Block[] = [
    { kind: 'title', text: tr('statement.title') },
    { kind: 'text', runs: [{ text: tr('statement.subtitle') }] },
    { kind: 'heading', text: tr('statement.parties') },
    {
      kind: 'pairs',
      rows: [
        {
          label: tr('statement.investor'),
          value: [{ text: name, bold: true }, { text: investorTail }],
        },
        {
          label: tr('statement.fund'),
          value: [
            {
              text: tr('statement.fund.class', { fund: fundName, class: f.fund.shareClass }),
              bold: true,
            },
            {
              text: ` ${
                f.fund.profile === 'evergreen'
                  ? f.fund.years
                    ? tr('statement.fund.evergreen', { years: f.fund.years })
                    : tr('statement.fund.evergreen.no_term')
                  : f.fund.years
                    ? tr('statement.fund.closed_ended', { years: f.fund.years })
                    : tr('statement.fund.closed_ended.no_term')
              }`,
            },
          ],
        },
        { label: tr('statement.operation'), value: [{ text: tr('statement.operation.text') }] },
      ],
    },
    { kind: 'heading', text: tr('statement.assessed') },
    {
      kind: 'text',
      runs: [{ text: tr('statement.assessed.text', { date: day(f.testedAt, l) }) }],
    },
    { kind: 'heading', text: tr('statement.result') },
    f.suitable
      ? {
          kind: 'banner',
          tone: 'success',
          title: tr('statement.result.suitable'),
          text: f.validUntil
            ? tr('statement.result.suitable.detail', { date: isoDay(f.validUntil) })
            : '',
        }
      : {
          kind: 'banner',
          tone: 'warning',
          title: tr('statement.result.not_suitable'),
          text: tr(notSuitableDetail as MessageKey),
        },
  ]
  // ELTIF Regulation 30(2): a clear written alert when the fund's life exceeds ten years (an
  // evergreen fund has no term: its `years` is a holding period, not a life), and when its rules
  // allow units to be matched. Each in its box, after « Résultat » (D1 5.3).
  if (f.fund.profile === 'evergreen' || (f.fund.years ?? 0) > 10) {
    blocks.push({ kind: 'box', paragraphs: [[{ text: tr('statement.alert.long_life') }]] })
  }
  if (f.fund.unitMatching) {
    blocks.push({ kind: 'box', paragraphs: [[{ text: tr('statement.alert.unit_matching') }]] })
  }
  blocks.push(
    { kind: 'heading', text: tr('statement.reasons') },
    {
      kind: 'reasons',
      rows: lines.map((r) => ({
        label: tr(r.label),
        text: r.text,
        badge: tr(r.matches ? 'statement.badge.matches' : 'statement.badge.does_not_match'),
        tone: r.matches ? 'success' : 'warning',
      })),
    },
  )
  if (!f.suitable && f.consent) {
    blocks.push(
      // The consent is one piece, at the top of the second page in both artboards.
      { kind: 'heading', text: tr('statement.consent'), ...(breaks ? { breakBefore: true } : {}) },
      { kind: 'text', runs: [{ text: tr('statement.consent.text') }], keepWithNext: true },
      {
        kind: 'box',
        paragraphs: [
          [{ text: tr('statement.consent.quote'), bold: true }],
          [
            {
              text: tr(`statement.consent.record.${gender(inv.civility)}`, {
                name: f.consent.name,
                date: day(f.consent.at, l),
                time: time(f.consent.at, l),
              }),
            },
          ],
        ],
      },
    )
  }
  // #35: with its fifth line, a suitable statement runs to two pages as a "not suitable" one
  // does: « À retenir » opens the second.
  const twoPages = breaks && f.suitable && Boolean(f.sustainability)
  blocks.push(
    { kind: 'heading', text: tr('statement.note'), ...(twoPages ? { breakBefore: true } : {}) },
    { kind: 'text', runs: [{ text: tr('ui.docpage.risk') }] },
    {
      kind: 'text',
      runs: [
        {
          text:
            f.suitable && f.validUntil
              ? tr('statement.note.until', { date: isoDay(f.validUntil) })
              : tr('statement.note.changes'),
        },
      ],
    },
  )

  const issued = tr('statement.issued', { date: day(f.testedAt, l), time: time(f.testedAt, l) })
  // Completed by her consent, or by her adaptation of her preferences (#35), the later one.
  const done = [f.consent?.at, f.sustainability?.gaps.length ? f.sustainability.adaptedAt : null]
    .filter((d): d is Date => Boolean(d))
    .sort((a, b) => b.getTime() - a.getTime())[0]
  const completed = done
    ? day(done, l) === day(f.testedAt, l)
      ? tr('statement.completed', { time: time(done, l) })
      : tr('statement.completed_on', { date: day(done, l), time: time(done, l) })
    : ''
  return {
    title: tr('statement.document_title', { fund: f.fund.name }),
    language: l,
    at: f.issuedAt,
    header: {
      first: `${issued}${completed}`,
      next: tr('statement.running', { investor: name, fund: fundName }),
    },
    footer: [text('ui.footer.legal', l), text('demo.banner', l)],
    pageLabel: (n, total) => tr('statement.page', { n, total }),
    blocks,
  }
}

/**
 * The statement rendered, in two pages as the artboards draw it (#35): the consent, or with the
 * fifth line « À retenir », opens page 2. When a long case (an alert box, several criteria) would
 * then run to a third page, the blocks flow without those breaks instead.
 */
export async function renderStatement(f: StatementFacts) {
  const doc = statementDocument(f)
  const out = await renderPdf(doc)
  if (out.pages > 2) {
    const flowing = statementDocument(f, { breaks: false })
    return { doc: flowing, ...(await renderPdf(flowing)) }
  }
  return { doc, ...out }
}

/** Whether the fund paid a distribution to anyone: O3 « revenus réguliers » warns otherwise. */
export async function distributes(tx: Tx | Database, fundId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: t.operation.id })
    .from(t.operation)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.operation.shareClassId))
    .where(and(eq(t.shareClass.fundId, fundId), eq(t.operation.type, 'distribution')))
    .limit(1)
  return Boolean(row)
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null)

/** A country's name in the reader's language, or its code when the runtime has none. */
export function region(code: string, l: Locale): string {
  try {
    return new Intl.DisplayNames([intlLocale(l)], { type: 'region' }).of(code) ?? code
  } catch {
    return code
  }
}

/**
 * An address read from JSON, kept only when whole: every field a string, the country an ISO
 * 3166 code. A block's fields are checked per kind elsewhere, so they are read as untrusted here.
 */
export function addressOf(v: unknown): Address | null {
  if (!v || typeof v !== 'object') return null
  const a = v as Record<string, unknown>
  const line1 = str(a.line1)
  const postalCode = str(a.postalCode)
  const city = str(a.city)
  const country = typeof a.country === 'string' && /^[A-Z]{2}$/.test(a.country) ? a.country : null
  if (!line1 || !postalCode || !city || !country) return null
  if (a.line2 !== undefined && a.line2 !== null && typeof a.line2 !== 'string') return null
  const line2 = str(a.line2)
  return { line1, ...(line2 ? { line2 } : {}), postalCode, city, country }
}

/**
 * The holder's latest declared block of a kind, in the current file: entered by the holder, or
 * entered for them and confirmed by them. What another party entered and the holder has not
 * confirmed is not their declaration.
 */
export async function declaredBlock(
  tx: Pick<Tx, 'select'>,
  holderId: string,
  kind: (typeof t.fileBlockKind.enumValues)[number],
) {
  const [row] = await tx
    .select({ data: t.fileBlock.data })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .where(
      and(
        eq(t.investorFile.holderId, holderId),
        eq(t.investorFile.isCurrent, 'yes'),
        eq(t.fileBlock.kind, kind),
        // Superseded or not: an entry another party made and the holder has not confirmed
        // replaces their block, yet their declaration is still the one they made.
        or(eq(t.fileBlock.source, 'holder'), isNotNull(t.fileBlock.confirmedByHolderAt)),
      ),
    )
    .orderBy(desc(t.fileBlock.version))
    .limit(1)
  return (row?.data ?? {}) as Record<string, unknown>
}
/** « Inès Kervella »: the first of the first names, and the last name as written. */
export const consentName = (i: { firstNames: string; lastName: string }) =>
  unbroken(`${i.firstNames.split(/[\s,]+/)[0] ?? ''} ${i.lastName}`.trim())
/** D1 6.1, point 7: a person's name, and a fund's name with its number, never break a line. */
export const unbroken = (s: string) => s.replace(/ /g, '\u00a0')

const matchesAll = (a: Answers, profile: string) => {
  const p = suitabilityParts(a ?? {}, profile as Profile)
  return p.knowledge && p.experience && p.financial && p.objectives
}

/** The facts of one result, read from the order, the fund, the holder and its file. */
export async function statementFacts(
  tx: Tx,
  w: Writer,
  result: typeof t.suitability.$inferSelect,
  consent: boolean,
): Promise<StatementFacts> {
  const [row] = await tx
    .select({ sub: t.subscription, fund: t.fund, shareClass: t.shareClass })
    .from(t.subscription)
    .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.subscription.shareClassId))
    .where(eq(t.subscription.id, result.subscriptionId as string))
  if (!row) throw new Error('statement: the result has no order')
  const [holder] = await tx
    .select({ person: t.person })
    .from(t.holder)
    .innerJoin(t.person, eq(t.person.id, t.holder.personId))
    .where(eq(t.holder.id, result.holderId))
  const [user] = await tx
    .select({ locale: t.appUser.locale })
    .from(t.appUser)
    .where(eq(t.appUser.id, w.rights.userId))
  // The file's declarations first: the test comes before the file is confirmed (INV-48).
  const identity = await declaredBlock(tx, result.holderId, 'identity')
  const contact = await declaredBlock(tx, result.holderId, 'contact')
  const wealth = await declaredBlock(tx, result.holderId, 'wealth_and_source_of_funds')
  const person = holder?.person
  const address = addressOf(contact.address) ?? addressOf(person?.address)
  const investor: StatementFacts['investor'] = {
    civility: str(identity.civility) ?? person?.civility ?? null,
    firstNames: str(identity.firstNames) ?? person?.firstNames ?? '',
    lastName: str(identity.lastName) ?? person?.lastName ?? '',
    birthDate: str(identity.birthDate) ?? person?.birthDate ?? null,
    address,
  }
  return {
    locale: (user?.locale ?? 'fr') as Locale,
    issuedAt: w.now,
    testedAt: result.doneAt,
    validUntil: result.validUntil,
    // A house refusal (`blocked`) states the assessment as it came out: the refusal is the
    // house's, on top of the law (INV-46), and shown on screen.
    suitable:
      result.result === 'appropriate' ||
      (result.result === 'blocked' && matchesAll(result.answers as Answers, row.fund.fundType)),
    answers: (result.answers ?? {}) as Answers,
    investor,
    fund: {
      name: row.fund.name,
      shareClass: row.shareClass.code,
      profile: row.fund.fundType as Profile,
      years: row.fund.horizonYears,
      distributes: await distributes(tx, row.fund.id),
      unitMatching: row.fund.unitMatchingAllowed,
    },
    financial: {
      // INV-43's fields `situation.income_band`, `net_wealth_band`, `financial_assets_band`.
      income: str(wealth.incomeBand) ?? undefined,
      wealth: str(wealth.netWealthBand) ?? undefined,
      assets: str(wealth.financialAssetsBand) ?? undefined,
    },
    // [prénom nom] of the holder, as « Investisseur » names them: only the holder consents.
    consent:
      consent && result.warningAcknowledgedAt
        ? { name: consentName(investor), at: result.warningAcknowledgedAt }
        : null,
    sustainability: sustainabilityOf(result, row.fund.id),
  }
}

/**
 * Generates the statement of a result, stores its bytes, files it in « Mes documents » and ties
 * it to the result (`report_document_id`, the latest version). Returns the document's id.
 */
export async function issueStatement(
  tx: Tx,
  w: Writer,
  storage: Storage,
  result: typeof t.suitability.$inferSelect,
  consent = false,
): Promise<string> {
  const facts = await statementFacts(tx, w, result, consent)
  const { doc, bytes, pages } = await renderStatement(facts)
  const id = randomUUID()
  const key = `holders/${result.holderId}/${id}`
  await storage.write(key, Buffer.from(bytes))
  // The fund it assesses, kept when a deleted draft no longer names the order: a house refusal
  // holds for the fund while the test is valid (`refusedByHouse`).
  const [order] = result.subscriptionId
    ? await tx
        .select({ fundId: t.subscription.fundId })
        .from(t.subscription)
        .where(eq(t.subscription.id, result.subscriptionId))
    : []
  await tx.insert(t.document).values({
    id,
    fundId: order?.fundId ?? null,
    // A document of the order, kept in « Mes documents » as D1 draws it (5.1; the owner's
    // choice): a personal document, read as the holder's other documents are.
    class: 'personal',
    category: STATEMENT_CATEGORY,
    title: doc.title,
    holderId: result.holderId,
    subscriptionId: result.subscriptionId,
    language: facts.locale,
    visibility: 'holder',
    storageKey: key,
    mimeType: 'application/pdf',
    sizeBytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    pageCount: pages,
    source: 'generated',
    publishedAt: w.now,
    createdAt: w.now,
  })
  await tx
    .update(t.suitability)
    .set({ reportDocumentId: id })
    .where(eq(t.suitability.id, result.id))
  await record(tx, w, {
    subjectType: 'document',
    subjectId: id,
    holderId: result.holderId,
    action: 'document.added',
    after: {
      category: STATEMENT_CATEGORY,
      subscriptionId: result.subscriptionId,
      suitabilityId: result.id,
      withConsent: Boolean(facts.consent),
    },
  })
  // N10: "a new document is available", never its name (10, 12); the actor is not notified.
  const place = await holderPlace(tx, result.holderId, result.subscriptionId)
  await notify(tx, w, await clientUsers(tx, place), {
    code: 'N10',
    subjectType: 'document',
    subjectId: id,
    target: '/documents',
  })
  return id
}
