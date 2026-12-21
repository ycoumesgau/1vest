import { type Locale, type MessageKey, t as text } from '@1vest/i18n'
import { and, asc, eq } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { intlLocale, unbroken } from '../suitability/statement'
import { type PageDocument, renderPdf } from './pdf'
import { isSimulatedInstitutional } from './simulated-fund-documents'

/**
 * The rules and the key information documents of the simulated institutional funds (the owner,
 * 14 December 2026: simulated documents for these funds). An LP team's commitment (INV-67) asks
 * the fund's rules, and the class's key information document when the entity is a retail client;
 * its signatories read the same documents before signing (INV-68). A simulated fund publishes
 * neither, so without these pages the commitment's « Documents » could never be accepted. Each
 * page says what it is and holds no clause and no figure of the fund, as the stand-in DIC of a
 * published fund's unpublished class does (`demo-kid.ts`). The seed files a row for each
 * (`seed/simulated-documents.ts`) and the store renders it at its first read (`seed-documents.ts`).
 */
export const REGULATION_CATEGORY = 'regulation'
export const KID_CATEGORY = 'kid'

/** The day the pages are dated: fixed, so that the same fund always renders the same page. */
export const TERMS_AT = new Date('2026-12-15T09:00:00.000Z')

/** What a page is: the fund's rules, or the key information document of one of its classes. */
export type TermsPart = { kind: 'regulation' } | { kind: 'kid'; shareClassId: string }

const fill = (s: string, values: Record<string, string | number>) =>
  s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(values[k] ?? ''))
const say = (l: Locale, key: string, values: Record<string, string | number> = {}) =>
  fill(text(key as MessageKey, l), values)

/** A row's title in the fund's documents. */
export const termsTitle = (part: 'regulation' | 'kid', classCode: string, l: Locale) =>
  part === 'regulation'
    ? say(l, 'simterms.regulation.row')
    : say(l, 'simterms.kid.row', { code: classCode })

export type TermsFacts = {
  locale: Locale
  fund: { name: string; shortName: string; legalForm: string; domicile: string }
  managers: string[]
  /** The fund's classes (the rules), or the one class (its key information document). */
  classes: { code: string; isin: string | null }[]
  kind: 'regulation' | 'kid'
}

export function termsDocument(f: TermsFacts): PageDocument {
  const l = f.locale
  const regulation = f.kind === 'regulation'
  const heading = say(l, regulation ? 'simterms.regulation.heading' : 'simterms.kid.heading')
  const one = f.classes[0]
  const classRows = regulation
    ? [
        {
          label: say(l, 'simterms.classes'),
          value: [{ text: f.classes.map((c) => c.code).join(', ') }],
        },
      ]
    : [
        { label: say(l, 'simdoc.class'), value: [{ text: one?.code ?? '' }] },
        ...(one?.isin ? [{ label: say(l, 'simterms.isin'), value: [{ text: one.isin }] }] : []),
      ]
  return {
    title: regulation
      ? say(l, 'simterms.regulation.file', { fund: f.fund.shortName })
      : say(l, 'simterms.kid.file', { fund: f.fund.shortName, code: one?.code ?? '' }),
    language: l,
    at: TERMS_AT,
    header: { first: say(l, 'simterms.header'), next: say(l, 'simterms.header') },
    footer: [say(l, 'ui.footer.legal'), say(l, 'demo.banner')],
    pageLabel: (n, total) => say(l, 'simdoc.page', { n, total }),
    watermark: say(l, 'demo_kid.watermark'),
    blocks: [
      { kind: 'mark' },
      { kind: 'title', text: heading },
      { kind: 'tag', text: say(l, 'demo_kid.tag') },
      {
        kind: 'banner',
        tone: 'warning',
        title: say(l, 'simterms.banner.title'),
        text: say(l, regulation ? 'simterms.banner.regulation' : 'simterms.banner.kid'),
      },
      { kind: 'heading', text: say(l, 'simterms.product') },
      {
        kind: 'pairs',
        rows: [
          { label: say(l, 'simdoc.fund'), value: [{ text: unbroken(f.fund.name) }] },
          { label: say(l, 'simdoc.legal_form'), value: [{ text: f.fund.legalForm }] },
          {
            label: say(l, 'simdoc.domicile'),
            value: [
              {
                text:
                  new Intl.DisplayNames([intlLocale(l)], { type: 'region' }).of(f.fund.domicile) ??
                  f.fund.domicile,
              },
            ],
          },
          ...classRows,
          ...(f.managers.length > 0
            ? [
                {
                  label: say(l, regulation ? 'simdoc.manager' : 'demo_kid.manufacturer'),
                  value: [{ text: f.managers.map(unbroken).join(', ') }],
                },
              ]
            : []),
        ],
      },
      { kind: 'heading', text: say(l, 'demo_kid.what.heading') },
      {
        kind: 'bullets',
        items: say(l, regulation ? 'simterms.regulation.what.items' : 'demo_kid.what.items').split(
          '|',
        ),
      },
      { kind: 'text', runs: [{ text: say(l, 'simterms.where') }] },
    ],
  }
}

/** The facts of a page; null for a fund not simulated, or a class not of the fund. */
export async function termsFacts(
  db: Database,
  fundId: string,
  part: TermsPart,
): Promise<TermsFacts | null> {
  const [fund] = await db.select().from(t.fund).where(eq(t.fund.id, fundId))
  if (!fund) return null
  const classes = await db
    .select({
      id: t.shareClass.id,
      code: t.shareClass.code,
      isin: t.shareClass.isin,
      subscriberKinds: t.shareClass.subscriberKinds,
    })
    .from(t.shareClass)
    .where(eq(t.shareClass.fundId, fundId))
    .orderBy(asc(t.shareClass.code))
  if (!isSimulatedInstitutional(fund, classes)) return null
  const chosen =
    part.kind === 'regulation' ? classes : classes.filter((c) => c.id === part.shareClassId)
  if (chosen.length === 0) return null
  const managers = await db
    .selectDistinct({ name: t.organisation.legalName })
    .from(t.relationship)
    .innerJoin(t.organisation, eq(t.organisation.id, t.relationship.fromOrganisationId))
    .where(and(eq(t.relationship.toFundId, fundId), eq(t.relationship.type, 'manages')))
    .orderBy(asc(t.organisation.legalName))
  return {
    locale: 'fr',
    fund,
    managers: managers.map((m) => m.name),
    classes: chosen.map((c) => ({ code: c.code, isin: c.isin })),
    kind: part.kind,
  }
}

export async function renderFundTerms(
  db: Database,
  fundId: string,
  part: TermsPart,
): Promise<Uint8Array | null> {
  const facts = await termsFacts(db, fundId, part)
  return facts ? (await renderPdf(termsDocument(facts))).bytes : null
}
