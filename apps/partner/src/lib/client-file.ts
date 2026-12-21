import { type Locale, t } from '@1vest/i18n'
import type { JourneyStep } from '@1vest/ui'

/**
 * The steps of PAR-24 (D2 v119): INV-41 to INV-45 on the client's behalf, then « Vérification et
 * envoi ». The slug is the step's address under `/clients/{id}/remplir/`; the block is what the
 * step writes (`files/{id}/blocks/{kind}`).
 */
export const FILE_STEPS = [
  { key: 'identity', slug: 'identite', block: 'identity' },
  { key: 'contact', slug: 'coordonnees', block: 'contact' },
  { key: 'situation', slug: 'situation', block: 'wealth_and_source_of_funds' },
  { key: 'tax', slug: 'fiscalite', block: 'tax_residence' },
  { key: 'bank', slug: 'banque', block: 'bank_details' },
  { key: 'send', slug: 'envoi', block: null },
] as const

export type FileStepKey = (typeof FILE_STEPS)[number]['key']
export type FileStepSlug = (typeof FILE_STEPS)[number]['slug']

export const stepOfSlug = (slug: string) => FILE_STEPS.find((s) => s.slug === slug) ?? null

/** The address of a step of a client's file. */
export const stepHref = (holderId: string, key: FileStepKey) =>
  `/clients/${encodeURIComponent(holderId)}/remplir/${FILE_STEPS.find((s) => s.key === key)?.slug}`

/** The step after this one, or null on the last. */
export function nextStep(key: FileStepKey): FileStepKey | null {
  const at = FILE_STEPS.findIndex((s) => s.key === key)
  return FILE_STEPS[at + 1]?.key ?? null
}

/**
 * The rail of PAR-24 (D2 v119): every step is a link (the adviser moves freely in the file); a
 * step whose block is saved is done; « Résidence fiscale et statut » says it waits for the client.
 */
export function fileSteps(
  current: FileStepKey,
  holderId: string,
  saved: ReadonlySet<string>,
  locale: Locale,
): JourneyStep[] {
  return FILE_STEPS.map((step) => ({
    label: t(`partner.file.step.${step.key}`, locale),
    state:
      step.key === current
        ? 'current'
        : step.block && saved.has(step.block) && step.key !== 'tax'
          ? 'done'
          : 'todo',
    href: step.key === current ? undefined : stepHref(holderId, step.key),
    meta: step.key === 'tax' ? t('partner.file.step.tax.meta', locale) : undefined,
  }))
}

/**
 * Where a step goes back to once saved, when opened from PAR-26's « Aider le client » (D2 v173
 * `PAR-26-suite` state 3): the list of updates with its drawer, never another page or site.
 */
export function returnTo(value: unknown): string | null {
  if (typeof value !== 'string' || !value.startsWith('/clients/mises-a-jour')) return null
  const url = new URL(value, 'http://partner')
  return url.origin === 'http://partner' && url.pathname === '/clients/mises-a-jour'
    ? `${url.pathname}${url.search}`
    : null
}
