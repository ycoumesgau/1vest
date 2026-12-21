import { type Locale, t } from '@1vest/i18n'
import type { JourneyStep } from '@1vest/ui'
import { returnTo } from './client-file'
import type { CompanyFile, Section } from './company-core'

/**
 * The steps of PAR-22 « Dossier de la société » (D2 v198 `PAR-22-societe`, `-etats`): the company's
 * file, prepared by the adviser for a client of the firm, then sent to its legal representative.
 * The slug is the step's address under `/clients/{client}/societe/{company}/`; the section is
 * INV-61's section the step fills (`core`'s routes by the holder, #1245).
 */
export const COMPANY_STEPS = [
  { key: 'identity', slug: 'identite', section: 'identity' },
  { key: 'ownership', slug: 'detention', section: 'ownership' },
  { key: 'people', slug: 'personnes', section: 'people' },
  { key: 'tax', slug: 'fiscalite', section: 'tax' },
  { key: 'funds', slug: 'origine', section: 'funds_and_account' },
  { key: 'send', slug: 'envoi', section: null },
] as const satisfies readonly { key: string; slug: string; section: Section | null }[]

export type CompanyStepKey = (typeof COMPANY_STEPS)[number]['key']

export const companyStepOfSlug = (slug: string) =>
  COMPANY_STEPS.find((s) => s.slug === slug) ?? null

/** Where « Ajouter une société » starts: step 1, the company not found yet. */
export const addCompanyHref = (clientId: string) =>
  `/clients/${encodeURIComponent(clientId)}/societe`

/** The company's file under its client. */
export const companyBase = (clientId: string, companyId: string) =>
  `${addCompanyHref(clientId)}/${encodeURIComponent(companyId)}`

export const companyStepHref = (clientId: string, companyId: string, key: CompanyStepKey) =>
  `${companyBase(clientId, companyId)}/${COMPANY_STEPS.find((s) => s.key === key)?.slug}`

/** The file sent (D2 `PAR-22-societe-etats` 6). */
export const companySentHref = (clientId: string, companyId: string) =>
  `${companyBase(clientId, companyId)}/envoye`

export function nextCompanyStep(key: CompanyStepKey): CompanyStepKey | null {
  const at = COMPANY_STEPS.findIndex((s) => s.key === key)
  return COMPANY_STEPS[at + 1]?.key ?? null
}

export function previousCompanyStep(key: CompanyStepKey): CompanyStepKey | null {
  const at = COMPANY_STEPS.findIndex((s) => s.key === key)
  return at > 0 ? (COMPANY_STEPS[at - 1]?.key ?? null) : null
}

/** A section is done when it owes nothing: every item given, none refused. */
export function sectionDone(file: CompanyFile | null, section: Section): boolean {
  const found = file?.sections.find((s) => s.key === section)
  return Boolean(found && found.totals.toProvide === 0 && found.totals.refused === 0)
}

/**
 * The rail of PAR-22 (D2 v198): « Identité de la société » first, then the five steps. Before the
 * company is added (`companyId` null), only step 1 is open; after, every step is a link (the
 * adviser moves freely in the file), a section that owes nothing is done.
 */
export function companySteps(
  current: CompanyStepKey,
  clientId: string,
  companyId: string | null,
  file: CompanyFile | null,
  locale: Locale,
  /**
   * What the adviser still owes at a step (D2 v215 10 c, « À compléter : statuts à déposer »),
   * and a file sent or with 1vest, whose every step reads « Terminée » (10 b).
   */
  left: { todo?: Partial<Record<CompanyStepKey, string>>; closed?: boolean } = {},
): JourneyStep[] {
  const at = COMPANY_STEPS.findIndex((s) => s.key === current)
  return COMPANY_STEPS.map((step, i) => {
    const owed = left.todo?.[step.key]
    // Before the step shown, a step where the adviser owes nothing is done: what is left there is
    // the legal representative's (D2 v215 10 c); after it, as its section stands.
    const before = left.todo !== undefined && i < at
    return {
      label: t(`partner.company.step.${step.key}`, locale),
      state:
        step.key === current
          ? 'current'
          : companyId && left.closed
            ? 'done'
            : owed
              ? 'todo'
              : companyId &&
                  (before ||
                    step.key === 'identity' ||
                    (step.section && sectionDone(file, step.section)))
                ? 'done'
                : 'todo',
      href:
        step.key === current || !companyId
          ? undefined
          : companyStepHref(clientId, companyId, step.key),
      meta:
        owed ?? (step.key === 'people' ? t('partner.company.step.people.meta', locale) : undefined),
    }
  })
}

/**
 * The update mode (D2 v184 `PAR-26-aide` 20 a): « Modifier » on a company's block of « Aider le
 * client » opens one step, without the rail, and comes back there. Only PAR-26's list is a place
 * to come back to, as for a person's step (`returnTo`).
 */
export const companyReturn = (value: unknown): string | null =>
  returnTo(value) ?? reportReturn(value)

/**
 * The pages whose panel answers a company's report: a client's, a household's (D2 v212 2), and
 * PAR-26's (v219 2).
 */
const REPORT_PAGE = /^\/clients\/((foyers\/)?[0-9a-f-]{36}|mises-a-jour)$/i

/** « Corriger » from « Aider … » on a report (D2 v212 2): back to that panel, on its page. */
export function reportReturn(value: unknown): string | null {
  if (typeof value !== 'string' || !value.startsWith('/clients/')) return null
  const url = new URL(value, 'http://partner')
  return url.origin === 'http://partner' &&
    REPORT_PAGE.test(url.pathname) &&
    /^[0-9a-f-]{36}$/i.test(url.searchParams.get('signalement') ?? '')
    ? `${url.pathname}?signalement=${url.searchParams.get('signalement')}`
    : null
}

/**
 * Whether a step opens in update mode: steps 1, 2, 3 and 5. The tax self-certification is the
 * legal representative's (D2 v184 `PAR-26-aide` 20 b), and the sending is the panel's.
 */
export const updatable = (key: CompanyStepKey) => key !== 'send' && key !== 'tax'

/**
 * Where the adviser takes a company file up again (D2 v215 `PAR-22-societe-cas` 15, « Étape 4
 * sur 6 »): the first step the adviser has not finished, else the send. « Détention » and
 * « Personnes » by what is left to them (`todoByStep`: what the legal representative gives never
 * holds them, 10 c); the tax self-certification by its answers, the account by its own state.
 */
export function resumeStep(
  owed: Partial<Record<CompanyStepKey, string>>,
  done: { tax: boolean; funds: boolean },
): { key: CompanyStepKey; number: number } {
  const open = (key: CompanyStepKey) =>
    key === 'tax' ? !done.tax : key === 'funds' ? !done.funds : owed[key] !== undefined
  const at = COMPANY_STEPS.findIndex((s) => s.key !== 'send' && open(s.key))
  const i = at === -1 ? COMPANY_STEPS.length - 1 : at
  return { key: COMPANY_STEPS[i]?.key ?? 'send', number: i + 1 }
}
