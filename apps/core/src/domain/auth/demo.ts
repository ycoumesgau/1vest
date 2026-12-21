import { and, eq, gt, inArray, isNull, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import { currentVisitor } from '../db/context'
import * as t from '../db/schema'
import { lockRegister } from '../register/lock'
import { seedId } from '../seed/ids'
import {
  ADVISER_FIRM,
  CLIENT_1,
  LP_1,
  LP_2,
  OTHER_FIRM,
  type Persona,
  STAFF,
} from '../seed/personas'
import { digest } from './secrets'
import {
  AUDIENCES,
  type Audience,
  type AuthConfig,
  IP_FACTOR_WITH_VISITOR,
  type Opened,
  openSession,
} from './signIn'

/**
 * The demo profiles of the sign-in screens (INV-01, PAR-01, BO-01) and of « Changer de profil »:
 * a profile opens its space already signed in (D1 INV-01, « son espace s'ouvre déjà connecté »).
 * A profile is a persona of the seed, and opens the seed's own user only, found by its seed id:
 * never an account of the sign-up or born of an invitation at the same address (foundations,
 * section 12, the guards of issue #160), so typing a persona's alias at the sign-up puts nothing
 * in the picker.
 *
 * `role` names the line under the name (an i18n key of the portal), `place` the firm or group
 * it names. Every portal lists every profile, the same list in all three (owner's request of 30
 * November 2026: from the back office too, a demo moves to any space): its own audience's first,
 * then the others in the order of `AUDIENCES`, each in the order below: the twelve of D0 v99's
 * PersonaPicker. Groupe Montclar's is D1's: Hugues Montclar, its team administrator (D1 v252
 * `Entites`, `Equipe`, « Hugues Montclar, administrateur de l'équipe, Groupe Montclar »), where
 * D0 drew its contact, Paul Estève, whose account is born of the invitation (INV-03) and so is
 * no seed user. One waits for its seed user (issue #168), and takes its place then: the direct
 * client, Inès Kervella, after the first investor. The list skips a profile whose user is
 * missing.
 */
export type ProfileRole =
  | 'investor_advised'
  | 'lp_representative'
  | 'lp_team_admin'
  | 'adviser'
  | 'firm_admin'
  | 'sales'
  | 'middle_office'
  | 'middle_office_second'
  | 'compliance'
  | 'compliance_second'
  | 'admin'

type Definition = {
  persona: Persona
  audience: Audience
  role: ProfileRole
  place?: string
}

const staff = (key: string) => {
  const found = STAFF.find((p) => p.key === key)
  if (!found) throw new Error(`no staff persona ${key}`)
  return found
}

export const DEMO_PROFILES: readonly Definition[] = [
  { persona: CLIENT_1, audience: 'investor', role: 'investor_advised' },
  {
    persona: LP_1.representative,
    audience: 'investor',
    role: 'lp_team_admin',
    place: LP_1.groupName,
  },
  {
    persona: LP_2.teamAdmin,
    audience: 'investor',
    role: 'lp_team_admin',
    place: LP_2.groupName,
  },
  {
    persona: ADVISER_FIRM.adviser,
    audience: 'partner',
    role: 'adviser',
    place: ADVISER_FIRM.legalName,
  },
  {
    persona: ADVISER_FIRM.admin,
    audience: 'partner',
    role: 'firm_admin',
    place: ADVISER_FIRM.legalName,
  },
  {
    persona: OTHER_FIRM.adviser,
    audience: 'partner',
    role: 'adviser',
    place: OTHER_FIRM.legalName,
  },
  {
    persona: staff('staff-middle-office'),
    audience: 'backoffice',
    role: 'middle_office',
  },
  {
    persona: staff('staff-middle-office-second'),
    audience: 'backoffice',
    role: 'middle_office_second',
  },
  { persona: staff('staff-sales'), audience: 'backoffice', role: 'sales' },
  { persona: staff('staff-compliance'), audience: 'backoffice', role: 'compliance' },
  {
    persona: staff('staff-compliance-second'),
    audience: 'backoffice',
    role: 'compliance_second',
  },
  { persona: staff('staff-admin'), audience: 'backoffice', role: 'admin' },
]

export type DemoProfile = {
  key: string
  /** For the portal's server, which finds its session's profile by it; never sent to a browser. */
  userId: string
  name: string
  /** For the words of the role line, which French genders (« Investisseuse »). */
  civility: 'M.' | 'Mme'
  audience: Audience
  role: ProfileRole
  place: string | null
}

/** Profiles are open only where `DEMO_PROFILES` is `on` on `core` (auth ADR, demo profiles). */
export const profilesEnabled = (env: Record<string, string | undefined> = process.env) =>
  env.DEMO_PROFILES === 'on'

const userOf = (persona: Persona) => seedId('user', persona.key)

/** The users the picker opens, whoever the visitor: shared by every visitor (#160). */
export const profileUserIds = (): ReadonlySet<string> =>
  new Set(DEMO_PROFILES.map((p) => userOf(p.persona)))

/**
 * The profiles a portal's sign-in and « Changer de profil » show: all of them, its own audience
 * first, then the other audiences in the order of `AUDIENCES`; only those whose user exists and
 * is active.
 */
export async function listProfiles(db: Database, audience: Audience): Promise<DemoProfile[]> {
  const order = (p: Definition) => (p.audience === audience ? -1 : AUDIENCES.indexOf(p.audience))
  // A stable sort: within an audience, the order of `DEMO_PROFILES`.
  const sorted = [...DEMO_PROFILES].sort((a, b) => order(a) - order(b))
  const users = await db
    .select({ id: t.appUser.id, audience: t.appUser.audience, name: t.appUser.displayName })
    .from(t.appUser)
    .where(
      and(
        inArray(
          t.appUser.id,
          sorted.map((p) => userOf(p.persona)),
        ),
        isNull(t.appUser.disabledAt),
      ),
    )
  return sorted.flatMap((p) => {
    const user = users.find((u) => u.id === userOf(p.persona) && u.audience === p.audience)
    if (!user) return []
    return [
      {
        key: p.persona.key,
        userId: user.id,
        name: user.name,
        civility: p.persona.civility,
        audience: p.audience,
        role: p.role,
        place: p.place ?? null,
      },
    ]
  })
}

/**
 * Demo profiles opened per visitor's IP and hour (issue #160, point 1: the door has a limit of
 * its own). A meeting behind one office address switches profiles often; a loop does not pass.
 */
export const PROFILES_PER_IP_PER_HOUR = 60
/** With a visitor's mark (guided journeys ADR, point D): 60 per visitor, the IP's ten times. */
export const PROFILES_PER_VISITOR_PER_HOUR = 60

/**
 * Opens a session of this audience for a demo profile. Refused (`unknown_profile`) for a key
 * that is not a profile, a profile of another audience (a portal opens only its own sessions),
 * or a profile whose user is missing or disabled; `limited` past the IP's limit of the hour,
 * counted on the timeline's rows of this door (the IP as a keyed digest).
 */
export async function openProfile(
  db: Database,
  config: AuthConfig,
  input: { audience: Audience; key: string; ip: string; userAgent?: string | null },
): Promise<Opened | { status: 'unknown_profile' } | { status: 'limited' }> {
  const profile = DEMO_PROFILES.find((p) => p.persona.key === input.key)
  if (!profile || profile.audience !== input.audience) return { status: 'unknown_profile' }
  const now = config.now?.() ?? new Date()
  const ipHash = digest(config.secret, 'ip', input.ip)
  return db.transaction(async (tx) => {
    // Serialise one IP's openings so a burst cannot pass the count; the chain's lock comes after
    // the count, before any write, so a burst refused here never holds every writer (as the
    // code's requests do, `signIn.ts`).
    await tx.execute(sql`SELECT pg_advisory_xact_lock(3, hashtext(${ipHash}))`)
    const [opened] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, 'auth.session_opened'),
          sql`${t.timelineEvent.after}->>'ipHash' = ${ipHash}`,
          gt(t.timelineEvent.occurredAt, new Date(now.getTime() - 3_600_000)),
        ),
      )
    // Per visitor, on the rows its requests wrote (`visitor_action`, outside the register's form).
    const visitor = currentVisitor()?.visitor ?? null
    const [byVisitor] = visitor
      ? await tx
          .select({ n: sql<number>`count(*)::int` })
          .from(t.visitorAction)
          .where(
            and(
              eq(t.visitorAction.visitorId, visitor),
              eq(t.visitorAction.action, 'auth.session_opened'),
              gt(t.visitorAction.occurredAt, new Date(now.getTime() - 3_600_000)),
            ),
          )
      : [{ n: 0 }]
    const ipLimit = PROFILES_PER_IP_PER_HOUR * (visitor ? IP_FACTOR_WITH_VISITOR : 1)
    if ((opened?.n ?? 0) >= ipLimit || (byVisitor?.n ?? 0) >= PROFILES_PER_VISITOR_PER_HOUR)
      return { status: 'limited' } as const
    await lockRegister(tx)
    const [user] = await tx
      .select({ id: t.appUser.id })
      .from(t.appUser)
      .where(
        and(
          eq(t.appUser.id, userOf(profile.persona)),
          eq(t.appUser.audience, input.audience),
          isNull(t.appUser.disabledAt),
        ),
      )
    if (!user) return { status: 'unknown_profile' } as const
    return openSession(tx, config, {
      userId: user.id,
      audience: input.audience,
      now,
      method: 'demo_profile',
      userAgent: input.userAgent,
      ipHash,
    })
  })
}
