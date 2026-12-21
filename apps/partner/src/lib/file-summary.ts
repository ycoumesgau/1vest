import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { type ComboEntry, fill } from '@1vest/ui'
import { FILE_STEPS, type FileStepKey } from './client-file'
import type { FileView } from './core'
import { frenchDay } from './file-blocks'

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

/**
 * « Vérification et envoi » (D2 PAR-24 · États, state 2): the file in a few lines, as the client
 * will read it; a block not filled says so.
 */
export function fileSummary(
  file: FileView,
  female: boolean,
  countries: ComboEntry[],
  locale: Locale,
  /** « Annecy (74) » for a commune's code, from `@1vest/places` (state 2's identity row). */
  commune: (code: string) => string = () => '',
): { label: string; value: string }[] {
  const data = (kind: string) => file.blocks?.find((b) => b.kind === kind)?.data
  const country = (code: unknown) => countries.find((c) => c.value === code)?.label ?? str(code)
  const missing = t('partner.file.sum.missing', locale)
  const say = (key: string, values: Record<string, string>) =>
    fill(t((female ? `${key}.f` : key) as MessageKey, locale), values)
  const identityLine = (id: Record<string, unknown>) => {
    const values = {
      names: `${str(id.firstNames)} ${str(id.lastName)}`.trim(),
      date: frenchDay(id.birthDate),
    }
    const place = id.birthCommune ? commune(str(id.birthCommune)) : str(id.birthPlace)
    return place
      ? say('partner.file.sum.identity.value.place', { ...values, place })
      : say('partner.file.sum.identity.value', values)
  }
  const rows: { label: string; value: string }[] = []
  const id = data('identity')
  const doc = obj(id?.idDocument)
  rows.push({
    label: t('partner.file.sum.identity', locale),
    value: id ? identityLine(id) : missing,
  })
  const docType = doc.type ? t(`partner.file.id.type.${str(doc.type)}` as MessageKey, locale) : ''
  rows.push({
    label: t('partner.file.sum.document', locale),
    value: !docType
      ? missing
      : doc.source && doc.receivedOn
        ? `${docType}, ${fill(t(`partner.file.sum.document.${str(doc.source)}` as MessageKey, locale), { date: frenchDay(doc.receivedOn) })}`
        : docType,
  })
  // « Rencontre » is the step's own (SendStep): `core` holds the statement only once sent.
  const address = obj(data('contact')?.address)
  rows.push({
    label: t('partner.file.sum.address', locale),
    value: address.line1
      ? `${str(address.line1)}, ${str(address.postalCode)} ${str(address.city)}, ${country(address.country)}`
      : missing,
  })
  const residences = data('tax_residence')?.residences
  const first = Array.isArray(residences) ? obj(residences[0]) : {}
  rows.push({
    label: t('partner.file.sum.tax', locale),
    value: first.country ? country(first.country) : missing,
  })
  const iban = str(data('bank_details')?.iban).replace(/\s/g, '')
  rows.push({
    label: t('partner.file.sum.bank', locale),
    value: iban
      ? fill(t('partner.file.sum.bank.value', locale), { last: iban.slice(-4) })
      : missing,
  })
  return rows
}

/** Answers only the client gives (investor PRD 1.2): shown, never a correction for the adviser. */
const CLIENT_ONLY = new Set(['certification_due', 'not_certified', 'us_person', 'uncertain'])

/** One step's open points before sending (partner PRD PAR-24, rule 3). */
export type StepPoints = {
  step: FileStepKey
  lines: { text: string; level: 'blocking' | 'warning' }[]
  /** Whether the adviser can fix one of them on the step (not only the client). */
  fixable: boolean
}

/**
 * « Points à vérifier » (D2 PAR-24 · États, state 2), from what `core` reads in each block
 * (#210): the steps not filled, what they lack, and the points `core` found, blocking first.
 */
export function filePoints(file: FileView, locale: Locale): StepPoints[] {
  const known = (code: string) =>
    (t(`partner.file.point.${code}` as MessageKey, locale) as string | undefined) ??
    t('partner.file.point.unknown', locale)
  const out: StepPoints[] = []
  for (const step of FILE_STEPS) {
    if (!step.block) continue
    const block = file.blocks?.find((b) => b.kind === step.block)
    if (!block) {
      out.push({
        step: step.key,
        lines: [{ text: t('partner.file.point.absent', locale), level: 'blocking' }],
        fixable: true,
      })
      continue
    }
    const lines: StepPoints['lines'] = []
    const missing = block.missing?.length ?? 0
    if (missing > 0) {
      lines.push({
        text:
          missing === 1
            ? t('partner.file.point.missing.one', locale)
            : fill(t('partner.file.point.missing.many', locale), { count: String(missing) }),
        level: 'blocking',
      })
    }
    const points = [...(block.points ?? [])].sort((a, b) =>
      a.level === b.level ? 0 : a.level === 'blocking' ? -1 : 1,
    )
    const texts = new Set<string>()
    for (const point of points) {
      const text = known(point.code)
      if (texts.has(text)) continue
      texts.add(text)
      lines.push({ text, level: point.level })
    }
    if (lines.length === 0) continue
    out.push({
      step: step.key,
      lines,
      fixable: missing > 0 || points.some((p) => !CLIENT_ONLY.has(p.code)),
    })
  }
  return out
}
