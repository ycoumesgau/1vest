import type { Welcome } from '@/lib/core'
import type { Texts } from '@/lib/text'
import { phasePath } from '@/lib/tunnel'

/** INV-04's `suite`: where « Continuer » leads after « Bienvenue ». */
export const RESUME_PARAM = 'suite'

/**
 * Where « Continuer » may lead after INV-04 for an LP team (D1 v270 `BienvenueInstit`): phase 1 of
 * a subscription, as INV-03's « Commencer » named it (answer, point 7), and nothing else, so the
 * address is no open redirect. Null: the space.
 */
export function resumeOf(resume: string | null | undefined): string | null {
  const id = /^\/engagement\/([^/]+)\/entite$/.exec(resume ?? '')?.[1]
  if (id) return phasePath(id, 'vehicle')
  // A signatory invited with the tax form: on to the form she signs (#1152, v51 4 b).
  const signer = /^\/engagement\/([0-9a-f-]{36})\/dossier\/fiscalite\/signer$/.exec(resume ?? '')
  if (signer) return `/engagement/${signer[1]}/dossier/fiscalite/signer`
  // The same, invited from the entity's own file, outside any order (#1176).
  const own = /^\/entites\/([0-9a-f-]{36})\/dossier\/fiscalite\/signer$/.exec(resume ?? '')
  return own ? `/entites/${own[1]}/dossier/fiscalite/signer` : null
}

/** INV-03's « Commencer » before the gate: through « Bienvenue », on to phase 1 (answer, point 7). */
export const throughWelcome = (path: string) =>
  `/bienvenue?${new URLSearchParams({ [RESUME_PARAM]: path })}`

/** What INV-04 says to one scope (D1 (suite) v4, v6, v11 `BienvenueInstitPerimetre`). */
export type ScopeWelcome = {
  lead: string
  lines: { icon: 'signature' | 'document' | 'clock' | 'entity' | 'calendar'; text: string }[]
  note: string | null
  caption: string
}

/**
 * INV-04 for an outside adviser (`scope: 'subscription'`) or a member of entities only
 * (`scope: 'entities'`). The adviser's lead names who opened the access, the group and the last
 * day; line 1 names the entity, else the group « entité à choisir » (v11); the pieces line tells a
 * reader they can read them (D1 (suite) v21). The member's lead names the entity, or lists them; the note
 * says the role (one sentence per role when they differ), then who manages the team (D1 (suite)
 * v22, #723 point 20).
 */
export function scopeWelcome(
  welcome: Extract<Welcome, { scope: 'entities' | 'subscription' }>,
  x: Pick<Texts, 'say' | 'day' | 'l'>,
): ScopeWelcome {
  const { say } = x
  if (welcome.scope === 'subscription') {
    const date = welcome.endsOn ? x.day(welcome.endsOn) : null
    const lead = welcome.setBy
      ? say(date ? 'inv.welcome.lp.adviser.lead' : 'inv.welcome.lp.adviser.lead.open', {
          setBy: welcome.setBy,
          group: welcome.group,
          ...(date ? { date } : {}),
        })
      : say(
          date ? 'inv.welcome.lp.adviser.lead.nobody' : 'inv.welcome.lp.adviser.lead.nobody.open',
          { group: welcome.group, ...(date ? { date } : {}) },
        )
    const role = say(`inv.welcome.lp.adviser.role.${welcome.role}`)
    const order = welcome.entity
      ? say('inv.welcome.lp.adviser.order', { entity: welcome.entity, fund: welcome.fund, role })
      : say('inv.welcome.lp.adviser.order.group', {
          group: welcome.group,
          fund: welcome.fund,
          role,
        })
    return {
      lead,
      lines: [
        { icon: 'signature', text: order },
        {
          icon: 'document',
          text: say(
            welcome.role === 'viewer'
              ? 'inv.welcome.lp.adviser.pieces.read'
              : 'inv.welcome.lp.adviser.pieces',
          ),
        },
        ...(date
          ? [{ icon: 'clock' as const, text: say('inv.welcome.lp.adviser.ends', { date }) }]
          : []),
      ],
      note: null,
      caption: say('inv.welcome.lp.adviser.caption'),
    }
  }
  const names = welcome.entities.map((e) => e.name)
  const list = (entities: string[]) =>
    new Intl.ListFormat(x.l, { type: 'conjunction' }).format(entities)
  const one = names.length <= 1
  const n = one ? 'entity' : 'entities'
  const lead = one
    ? say('inv.welcome.lp.entity.lead', { entity: names[0] ?? '' })
    : say('inv.welcome.lp.entities.lead', {
        entities: list(names),
      })
  // One sentence per role, naming its entities, when the roles differ (D1 (suite) v22, 20.8):
  // never one sentence that promises a right on every entity.
  const byRole = ROLES.map((r) => ({
    r,
    of: (welcome.roles ?? []).filter((e) => e.role === r).map((e) => e.entity),
  })).filter(({ of }) => of.length > 0)
  const role =
    byRole.length > 1
      ? byRole
          .map(({ r, of }) => say(`inv.welcome.lp.mixed.${r}`, { entities: list(of) }))
          .join(' ')
      : say(`inv.welcome.lp.${n}.${welcome.role}`)
  const ask = adminsOf(welcome.admins, say)
  return {
    lead,
    lines: [
      { icon: 'entity', text: say(`inv.welcome.lp.${n}.file`) },
      { icon: 'signature', text: say(`inv.welcome.lp.${n}.subscriptions`) },
      { icon: 'calendar', text: say(`inv.welcome.lp.${n}.commitments`) },
    ],
    note: `${role} ${ask}`,
    caption: say('inv.welcome.lp.entity.caption'),
  }
}

/** The roles, in the order their sentences come (D1 (suite) v22, 20.8). */
const ROLES = ['signatory', 'preparer', 'viewer'] as const

/**
 * Who manages the team, after every role's sentence: one, two, three names, then a count (D1
 * v275); nobody: write to 1vest (D1 (suite) v22, 20.6 and 20.9).
 */
function adminsOf(admins: string[], say: Texts['say']): string {
  const [first = '', second = '', third = ''] = admins
  if (admins.length === 0) return say('inv.welcome.lp.admins.none')
  if (admins.length === 1) return say('inv.welcome.lp.admins.one', { first })
  if (admins.length === 2) return say('inv.welcome.lp.admins.two', { first, second })
  if (admins.length === 3) return say('inv.welcome.lp.admins.three', { first, second, third })
  return say('inv.welcome.lp.admins.many', { count: String(admins.length), first, second })
}
