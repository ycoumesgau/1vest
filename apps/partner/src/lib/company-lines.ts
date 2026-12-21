import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { fill } from '@1vest/ui'
import type { CompanyIdentity, CompanyPeople, FirmCompany } from './company-core'
import { day } from './format'

const say = (key: MessageKey, locale: Locale, values: Record<string, string> = {}) =>
  fill(t(key, locale), values)

/** « 000 000 074 », the SIREN read in threes with no-break spaces. */
export const sirenText = (siren: string) => siren.replace(/(\d{3})(?=\d)/g, '$1\u00a0')

/** A company's line: its SIREN (fictitious for the demo's), seat, registration, president. */
export function companyLine(
  c: Pick<FirmCompany, 'origin' | 'registration' | 'city' | 'registeredOn' | 'president'>,
  locale: Locale,
): string {
  return [
    c.registration
      ? say(
          c.origin === 'demo' ? 'partner.company.find.siren' : 'partner.company.find.siren.real',
          locale,
          { siren: sirenText(c.registration) },
        )
      : null,
    c.city ? say('partner.company.find.city', locale, { city: c.city }) : null,
    c.registeredOn
      ? say('partner.company.find.registered', locale, { date: day(c.registeredOn, locale) })
      : null,
    c.president ? say('partner.company.find.president', locale, { name: c.president.name }) : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** A country's name from its ISO code, in the page's language (« France »). */
export function countryName(code: string, locale: Locale): string {
  try {
    const names = new Intl.DisplayNames([locale === 'fr' ? 'fr-FR' : 'en-GB'], { type: 'region' })
    return names.of(code) ?? code
  } catch {
    return code
  }
}

/**
 * « Élise Tramontane, présidente »: the register's legal representative with the office the
 * register gives (a firm's company has a president, `firm-companies.ts`; a manager otherwise),
 * in the officer's gender.
 */
export function officerText(name: string, role: string | null, female: boolean, locale: Locale) {
  const manager = role === 'manager'
  return say(
    manager
      ? female
        ? 'partner.company.rep.manager.f'
        : 'partner.company.rep.manager'
      : female
        ? 'partner.company.rep.value.f'
        : 'partner.company.rep.value',
    locale,
    { name },
  )
}

/**
 * Who « Envoyer à … » goes to, as `core` holds them (step 3's legal representative), in their
 * gender (the register's civility, or the client's when it is the client) and what they sign as.
 */
export function representativeOf(
  people: Pick<CompanyPeople, 'persons'> | null,
  identity: Pick<CompanyIdentity, 'registry'> | null,
  client: { personId: string | null; female: boolean },
  locale: Locale,
): { name: string; female: boolean; office: string } | null {
  const rep = people?.persons.find((p) => p.representative)
  if (!rep) return null
  const name = `${rep.firstNames} ${rep.lastName}`
  const officer = identity?.registry.officers.find((o) => o.name === name)
  const female = rep.id === client.personId ? client.female : officer?.civility === 'Mme'
  return { name, female, office: officeText(rep.office ?? officer?.role ?? null, female, locale) }
}

const OFFICES = ['president', 'chief_executive', 'manager'] as const

/** « présidente », « gérant », « directeur général »; a legal representative otherwise. */
export function officeText(office: string | null, female: boolean, locale: Locale): string {
  const role = OFFICES.find((o) => o === office) ?? 'representative'
  return t(`partner.company.office.${role}${female ? '.f' : ''}` as MessageKey, locale)
}
