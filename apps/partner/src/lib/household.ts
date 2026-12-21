import { type Locale, type MessageKey, t } from '@1vest/i18n'
import type { BadgeTone } from '@1vest/ui'
import type { Line, MemberActions } from '../components/household-people'
import type { HouseholdFile } from './core'
import { counted, say } from './format'

/** What PAR-21-foyer and its tabs share: the words of its persons and subscribers (D2 v148). */
export const FILE_TONE: Record<string, BadgeTone> = {
  approved: 'success',
  update_due: 'warning',
  restricted: 'error',
  rejected: 'error',
}

export type Subscriber = HouseholdFile['subscribers'][number]
export type Member = HouseholdFile['members'][number]
export type Gender = 'f' | 'm'

export const genderOf = (civility: string | null | undefined): Gender =>
  civility === 'Mme' ? 'f' : 'm'
/** « de » or « d' » before a company's name. */
export const of = (name: string, locale: Locale) =>
  /^[aeiouyhàâéèêîôû]/i.test(name)
    ? say('partner.household.of.vowel', locale)
    : say('partner.household.of', locale)

/** « président », « gérante », « représentant légal », « signataire habilitée ». */
export function roleOf(
  type: 'legal_representative' | 'authorised_signatory',
  legalForm: string | null,
  g: Gender,
  locale: Locale,
) {
  if (type === 'authorised_signatory') return say(`partner.household.role.signatory.${g}`, locale)
  const form = (legalForm ?? '').toUpperCase()
  const role =
    /\bSAS/.test(form) || form === 'SA'
      ? 'president'
      : /SARL|EURL|SCI|SC\b/.test(form)
        ? 'manager'
        : 'legal'
  return say(`partner.household.role.${role}.${g}` as MessageKey, locale)
}

export const percent = (bp: number | null, locale: Locale) =>
  bp === null
    ? null
    : new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
        style: 'percent',
        maximumFractionDigits: 2,
      }).format(bp / 10_000)

/** The line under a person's name (« Personnes du foyer »). */
export function personMeta(m: Member, file: HouseholdFile, locale: Locale) {
  const g = genderOf(m.civility)
  const company = (holderId: string) => file.subscribers.find((s) => s.holderId === holderId)
  const signs = m.signs.map((s) => {
    const c = company(s.holderId)
    return say('partner.household.person.signs', locale, {
      role: roleOf(s.type, c?.legalForm ?? null, g, locale),
      of: of(s.name, locale),
      company: s.name,
    })
  })
  const owns = m.owns
    .filter((o) => !m.signs.some((s) => s.holderId === o.holderId))
    .map((o) =>
      say(`partner.household.person.owns.${g}`, locale, {
        of: of(o.name, locale),
        company: o.name,
      }),
    )
  const line = [
    m.mainContact ? say('partner.household.person.main', locale) : null,
    m.tie ? say(`partner.household.tie.${m.tie}.${g}`, locale) : null,
    m.holderId ? say('partner.household.person.own', locale) : null,
    ...signs,
    ...owns,
    m.holderId ? null : say('partner.household.person.none', locale),
  ]
    .filter(Boolean)
    .join(' · ')
  return line.charAt(0).toLocaleUpperCase(locale) + line.slice(1)
}

/** « Lui-même », « Anne Santerre, présidente ». */
export function signatoryOf(s: Subscriber, locale: Locale) {
  const who = s.signatory
  if (!who) return t('partner.dash', locale)
  const g = genderOf(who.civility)
  if (who.type === 'self') return say(`partner.household.self.${g}`, locale)
  return say('partner.household.signatory', locale, {
    name: who.name,
    role: roleOf(who.type, s.legalForm, g, locale),
  })
}

/** « Holding · SIREN 000 000 081 (fictif) · 1 fonds », « En nom propre · 2 fonds ». */
export function subscriberMeta(s: Subscriber, locale: Locale) {
  const funds = s.line?.funds.length ?? 0
  return [
    s.type === 'person'
      ? say('partner.household.own_name', locale)
      : s.companyKind
        ? say(`partner.household.kind.${s.companyKind}`, locale)
        : s.legalForm,
    s.type === 'person' || !s.registrationNumber
      ? null
      : say('partner.household.registration', locale, { number: s.registrationNumber }),
    funds > 0 ? counted('partner.household.funds', funds, locale) : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/**
 * Whether a subscriber's file waits on its review: past its date (« Revue dépassée »), falling
 * due, or not. Judged by the date, not by the file's flag (D2 v148 PAR-21-foyer).
 */
export function waits(
  f: { dueOn: string | null; due: string | null; overdue: boolean },
  today: string,
): 'overdue' | 'due' | 'none' {
  if (!f.dueOn || !(f.overdue || f.due)) return 'none'
  return f.dueOn < today ? 'overdue' : 'due'
}

/** « foyer Santerre » inside a sentence; a household with no name is its main contact's. */
export function householdIn(file: HouseholdFile, locale: Locale) {
  if (file.name && locale === 'fr')
    return file.name.charAt(0).toLocaleLowerCase('fr') + file.name.slice(1)
  if (file.name) return file.name
  const main = file.members.find((m) => m.mainContact) ?? file.members[0]
  return say('partner.household.in.of', locale, { name: main?.name ?? '' })
}

/**
 * What becomes of the household's companies when a person leaves it (D2 v150 states 8 and 9),
 * or attaches to another (state 3): one goes with them when they alone sign for it among the
 * members; one stays when another member signs for it, or is linked to it alone.
 */
export function companyLines(file: HouseholdFile, m: Member, locale: Locale): Line[] {
  const g = genderOf(m.civility)
  const household = householdIn(file, locale)
  const lines: Line[] = []
  const others = file.members.filter((o) => o.personId !== m.personId)
  const names = (people: Member[]) =>
    new Intl.ListFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', { type: 'conjunction' }).format(
      people.map((p) => p.name),
    )
  for (const s of file.subscribers) {
    if (s.type !== 'legal_entity') continue
    const company = [s.name, s.legalForm].filter(Boolean).join(' ')
    const mine = m.signs.find((x) => x.holderId === s.holderId)
    const owns = m.owns.some((x) => x.holderId === s.holderId)
    const signers = others.filter((o) => o.signs.some((x) => x.holderId === s.holderId))
    const linked = others.filter(
      (o) =>
        o.signs.some((x) => x.holderId === s.holderId) ||
        o.owns.some((x) => x.holderId === s.holderId),
    )
    // The last member of a household takes every company of it (core's rule, so that a household
    // is never left with companies and nobody).
    if (others.length === 0) {
      lines.push({
        strong: say(`partner.household.leave.follows.${g}`, locale, { company }),
        rest: mine
          ? say(`partner.household.leave.follows.why.${g}`, locale, {
              role: roleOf(mine.type, s.legalForm, g, locale),
            })
          : say(`partner.household.leave.follows.alone.${g}`, locale),
      })
      continue
    }
    if (!mine && !owns) {
      // « Alcyon Invest SAS reste au foyer Santerre, avec Anne Santerre. » (state 9)
      if (linked.length > 0)
        lines.push({
          strong: say('partner.household.leave.stays', locale, { company, household }),
          rest: say('partner.household.leave.stays.with', locale, { names: names(linked) }),
        })
      continue
    }
    if (mine && signers.length === 0) {
      const role = roleOf(mine.type, s.legalForm, g, locale)
      lines.push({
        strong: say(`partner.household.leave.follows.${g}`, locale, { company }),
        rest:
          linked.length === 0
            ? say(`partner.household.leave.follows.why.${g}`, locale, { role })
            : // « il en est le président, Anne Santerre n'y signe pas. » (state 9)
              say(
                `partner.household.leave.follows.unsigned${linked.length > 1 ? '.many' : ''}.${g}`,
                locale,
                { role, names: names(linked) },
              ),
      })
      continue
    }
    const signer = signers[0]
    const sg = genderOf(signer?.civility)
    const type = signer?.signs.find((x) => x.holderId === s.holderId)?.type
    lines.push({
      strong: say('partner.household.leave.stays', locale, { company, household }),
      rest: [
        signer && type
          ? say('partner.household.leave.stays.why', locale, {
              name: signer.name,
              role: roleOf(type, s.legalForm, sg, locale),
            })
          : '.',
        owns ? say(`partner.household.leave.stays.owner.${g}`, locale, { name: m.name }) : '',
      ].join(''),
    })
  }
  return lines
}

/**
 * A line of « Personnes du foyer »: its menu and the window of « Sortir du foyer » (D2 v150 states
 * 7 to 9). A company goes with the person leaving when they alone sign for it in the household;
 * it stays when someone else does, the person keeping what they own of it.
 */
export function memberActions(
  file: HouseholdFile,
  m: Member,
  context: { referent: string | null; review: { year: number; on: string } | null },
  locale: Locale,
  day: (iso: string) => string,
): MemberActions {
  const g = genderOf(m.civility)
  const household = householdIn(file, locale)
  const lines: Line[] = companyLines(file, m, locale)
  if (context.referent)
    lines.push({
      rest: say('partner.household.leave.referent', locale, { name: context.referent }),
    })
  if (context.review)
    lines.push({
      rest: say('partner.household.leave.review', locale, {
        year: context.review.year,
        date: day(context.review.on),
      }),
    })
  const others = file.members.filter((o) => o.personId !== m.personId)
  return {
    householdId: file.id,
    personId: m.personId,
    name: m.name,
    href: m.holderId ? `/clients/${m.holderId}` : null,
    canBeMain: !m.mainContact,
    leave:
      file.members.length < 2
        ? null
        : {
            title: say('partner.household.leave.title', locale, { name: m.name, household }),
            body: say(`partner.household.leave.body.${g}`, locale),
            main: m.mainContact
              ? {
                  text: say(`partner.household.leave.main.${g}`, locale),
                  legend: say('partner.household.leave.new_main', locale),
                  others: others.map((o) => ({ personId: o.personId, name: o.name })),
                }
              : null,
            lines,
            done: say(`partner.household.leave.done.${g}`, locale, { name: m.name, household }),
          },
    labels: {
      actions: say('partner.household.member.actions', locale, { name: m.name }),
      see: say('partner.household.member.see', locale),
      main: say('partner.household.member.main', locale),
      leave: say('partner.household.member.leave', locale),
      cancel: say('partner.household.dialog.cancel', locale),
      submit: say('partner.household.member.leave', locale),
      failed: say('partner.household.leave.failed', locale),
      mainDone: say('partner.household.main.done', locale, { name: m.name }),
    },
  }
}
