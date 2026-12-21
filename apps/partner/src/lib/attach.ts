import type { Locale } from '@1vest/i18n'
import type { AttachProps, AttachTarget, ChangeLine } from '../components/household-attach'
import type { FirmHousehold, HouseholdFile } from './core'
import { say } from './format'
import { companyLines, type Gender, householdIn } from './household'

const full = (c: { firstNames: string; lastName: string }) => `${c.firstNames} ${c.lastName}`
const lower = (name: string, locale: Locale) =>
  locale === 'fr' ? name.charAt(0).toLocaleLowerCase('fr') + name.slice(1) : name

/** « Thibault Lescure, seul », « Antoine et Corentin Mercadier ». */
function clientsOf(h: FirmHousehold, genderOf: (personId: string) => Gender, locale: Locale) {
  const [one, ...rest] = h.clients
  if (one && rest.length === 0)
    return say(`partner.household.attach.alone.${genderOf(one.personId)}`, locale, {
      name: full(one),
    })
  const last = one?.lastName
  const list = new Intl.ListFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', { type: 'conjunction' })
  return h.clients.every((c) => c.lastName === last)
    ? `${list.format(h.clients.map((c) => c.firstNames))} ${last}`
    : list.format(h.clients.map(full))
}

/**
 * « Rattacher à un foyer » for a person of the firm (D2 v150 states 3 to 5): each household of the
 * firm they could join, with its field values and what changes. Built on the server, in words.
 */
export function attachProps(input: {
  person: { personId: string; name: string; gender: Gender }
  current: HouseholdFile
  households: FirmHousehold[]
  /** The advisers' and clients' genders, by id. */
  genderOf: (id: string) => Gender
  locale: Locale
  day: (iso: string) => string
}): AttachProps & { label: string } {
  const { person, current, locale } = input
  const g = person.gender
  const review = current.review.rows.find((r) => r.personId === person.personId)
  const alone = current.members.length === 1
  const referent = current.referent
  const self = current.members.find((m) => m.personId === person.personId)
  const targets: AttachTarget[] = input.households
    .filter((h) => h.id !== current.id && h.clients.length > 0)
    .map((h) => {
      const single = h.clients.length === 1 ? h.clients[0] : undefined
      // A household of one keeps its name when it has one; otherwise « Foyer Lescure ».
      const defaultName = single
        ? (h.name ?? `${say('partner.household.attach.prefix', locale)} ${single.lastName}`)
        : null
      const householdName =
        h.name ?? defaultName ?? full(h.clients[0] as FirmHousehold['clients'][number])
      const inHousehold = lower(householdName, locale)
      const others = new Intl.ListFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
        type: 'conjunction',
      }).format(h.clients.map(full))
      const lines: ChangeLine[] = [
        { rest: say(`partner.household.attach.joins.${g}`, locale, { name: person.name }) },
        // The companies that go with them, and those that stay, as when leaving (D2 v150 state 8).
        ...(self ? companyLines(current, self, locale) : []),
      ]
      if (h.referent) {
        const same = h.referent.id === referent?.id
        lines.push({
          before: say('partner.household.attach.referent', locale),
          strong: h.referent.name,
          rest: same
            ? say('partner.household.attach.referent.same', locale)
            : !referent
              ? say('partner.household.attach.referent.new', locale, { name: person.name })
              : say(
                  `partner.household.attach.referent.other.${input.genderOf(h.referent.id)}`,
                  locale,
                  {
                    old: referent.name,
                    name: person.name,
                  },
                ),
        })
      }
      if (review)
        lines.push({
          rest: say('partner.household.attach.review', locale, {
            year: current.review.year,
            date: input.day(review.reviewedOn),
            household: inHousehold,
          }),
        })
      lines.push({ rest: say('partner.household.attach.access', locale, { names: others }) })
      lines.push({ rest: say('partner.household.attach.pay', locale) })
      return {
        id: h.id,
        // « Lescure · Thibault Lescure, seul · Julien Abadie » (D2 v150 state 4).
        label: h.name ?? single?.lastName ?? full(h.clients[0] as FirmHousehold['clients'][number]),
        meta: [clientsOf(h, input.genderOf, locale), h.referent?.name].filter(Boolean).join(' · '),
        aliases: h.clients.map(full),
        single:
          single && defaultName
            ? {
                name: defaultName,
                help: say(
                  `partner.household.attach.name.help.${input.genderOf(single.personId)}`,
                  locale,
                  {
                    name: full(single),
                  },
                ),
              }
            : null,
        contacts: [
          ...h.clients.map((c) => ({ personId: c.personId, name: full(c) })),
          { personId: person.personId, name: person.name },
        ],
        main: h.clients[0]?.personId ?? null,
        lines,
        done: say(`partner.household.attach.done.${g}`, locale, {
          name: person.name,
          household: inHousehold,
        }),
        doneNamed: single
          ? say(`partner.household.attach.done.${g}`, locale, {
              name: person.name,
              household: '{{household}}',
            })
          : null,
      }
    })
  return {
    label: say('partner.household.attach', locale),
    personId: person.personId,
    targets,
    labels: {
      title: say('partner.household.attach.title', locale, { name: person.name }),
      current: alone
        ? referent
          ? say(`partner.household.attach.current.alone.${g}`, locale, { referent: referent.name })
          : say(`partner.household.attach.current.alone.none.${g}`, locale)
        : say(`partner.household.attach.current.${g}`, locale, {
            household: householdIn(current, locale),
          }),
      field: say('partner.household.attach.field', locale),
      help: say('partner.household.attach.help', locale),
      name: say('partner.household.attach.name', locale),
      contact: say('partner.household.attach.contact', locale),
      contactHelp: say('partner.household.attach.contact.help', locale),
      changes: say('partner.household.attach.changes', locale),
      cancel: say('partner.household.dialog.cancel', locale),
      submit: say('partner.household.attach.submit', locale),
      choose: say('partner.household.attach.choose', locale),
      failed: say('partner.household.leave.failed', locale),
      nameRequired: say('partner.household.attach.name.required', locale),
    },
  }
}
