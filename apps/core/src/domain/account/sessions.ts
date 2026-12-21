import { and, desc, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm'
import { deviceOf, sessionLive } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { atomically, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { record, type Tx, type Writer } from '../write'
import { isDemoProfile } from './demo-profile'

/**
 * The token the mobile shell adds to its web view's user agent: a session opened from the app
 * reads `kind: 'app'`. Nothing else tells an app's session from a browser's.
 */
export const APP_MARKER = 'OnevestDemoApp'

/** Whether a user agent is the shell's: the marker followed by its version (`OnevestDemoApp/1.0`). */
export const isAppAgent = (userAgent: string | null | undefined) =>
  new RegExp(`${APP_MARKER}/\\d{1,4}\\.\\d{1,4}(\\.\\d{1,4})?(?![\\w.])`).test(userAgent ?? '')

export type OpenSession = {
  id: string
  kind: 'web' | 'app'
  /** The product name read from the user agent; null when it names none. */
  device: string | null
  /** No location is held (no IP lookup): always null, and the screen says nothing. */
  city: null
  current: boolean
  /** An app session: whether Face ID is on for a device of the account; null for a browser. */
  biometrics: boolean | null
  firstSeenAt: Date
  lastSeenAt: Date
}

const live = (now: Date) => and(isNull(t.session.revokedAt), sessionLive(now))

/**
 * INV-103, PAR-80 « Appareils connectés »: the account's open sessions, the latest first, the one
 * that reads marked `current`. Only the caller's own: a user row is one audience's.
 */
export async function listSessions(
  db: Database,
  w: Writer,
): Promise<{ sessions: OpenSession[]; demoProfile: boolean }> {
  // A demo profile is shared by every visitor who opens it: it sees its own session only, never
  // another visitor's device (the coordinator, 30/11, prolonging #160's guards).
  const own = !(await isDemoProfile(db, w.rights.userId))
  const rows = await db
    .select({
      id: t.session.id,
      userAgent: t.session.userAgent,
      createdAt: t.session.createdAt,
      lastSeenAt: t.session.lastSeenAt,
      // « Face ID sur cet appareil »: the flag of the device the session was opened on.
      faceId: t.device.biometricsEnabled,
    })
    .from(t.session)
    .leftJoin(
      t.device,
      and(
        eq(t.device.id, t.session.deviceId),
        eq(t.device.userId, t.session.userId),
        isNull(t.device.revokedAt),
      ),
    )
    .where(and(eq(t.session.userId, w.rights.userId), live(w.now), own ? undefined : ownSession(w)))
    .orderBy(desc(t.session.lastSeenAt), desc(t.session.createdAt))
  return {
    /** D1 v224 `SecuritePreferencesDemo`: this device only, no « Déconnecter les autres ». */
    demoProfile: !own,
    sessions: rows.map((r) => {
      const app = isAppAgent(r.userAgent)
      return {
        id: r.id,
        kind: app ? 'app' : 'web',
        device: deviceOf(r.userAgent) || null,
        city: null,
        current: r.id === w.rights.sessionId,
        biometrics: app ? r.faceId === true : null,
        firstSeenAt: r.createdAt,
        lastSeenAt: r.lastSeenAt,
      }
    }),
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Whether a writer's session is a row: an internal writer's (`'test'`, `'demo'`) is not. */
export const isSessionRow = (id: string) => UUID.test(id)

/** The caller's own session; none for an internal writer, whose session is not a row. */
const ownSession = (w: Writer) =>
  UUID.test(w.rights.sessionId) ? eq(t.session.id, w.rights.sessionId) : sql`false`

/**
 * The app's device of each session ended: revoked, its push token dropped, Face ID off. A device
 * belongs to the session that registered it (`devices.ts`); a phone signed out receives no push
 * and confirms nothing, and signing in again registers a new one.
 */
export async function endDevicesOf(tx: Tx, w: Writer, sessionIds: string[]) {
  if (sessionIds.length === 0) return
  const ended = await tx
    .update(t.device)
    .set({ revokedAt: w.now, pushToken: null, biometricsEnabled: false, signingKey: null })
    .where(
      and(
        isNull(t.device.revokedAt),
        inArray(
          t.device.id,
          tx
            .select({ id: sql<string>`${t.session.deviceId}` })
            .from(t.session)
            .where(and(inArray(t.session.id, sessionIds), eq(t.session.userId, w.rights.userId))),
        ),
      ),
    )
    .returning({ id: t.device.id })
  for (const device of ended) {
    await record(tx, w, {
      subjectType: 'user',
      subjectId: w.rights.userId,
      action: 'device.revoked',
      after: { deviceId: device.id, by: 'session_closed' },
      staffOnly: true,
    })
  }
}

export async function close(
  tx: Tx,
  w: Writer,
  ids: string[],
  by: 'account' | 'email_change' = 'account',
) {
  await endDevicesOf(tx, w, ids)
  for (const id of ids) {
    await record(tx, w, {
      subjectType: 'user',
      subjectId: w.rights.userId,
      action: 'auth.session_closed',
      after: { audience: w.rights.audience, sessionId: id, by },
      staffOnly: true,
    })
  }
}

/** Ends one open session of the account; its own is a sign-out. */
export async function signOutSession(
  db: Database,
  w: Writer,
  sessionId: string,
): Promise<Outcome<{ id: string }>> {
  if (!UUID.test(sessionId)) return notFound()
  // A demo profile ends its own session only: the others are other visitors'.
  const own = !(await isDemoProfile(db, w.rights.userId))
  if (!own && sessionId !== w.rights.sessionId) return notFound()
  return atomically(db, async (tx) => {
    const [ended] = await tx
      .update(t.session)
      .set({ revokedAt: w.now })
      .where(and(eq(t.session.id, sessionId), eq(t.session.userId, w.rights.userId), live(w.now)))
      .returning({ id: t.session.id })
    if (!ended) return notFound()
    await close(tx, w, [ended.id])
    return ok({ id: ended.id })
  })
}

/** « Déconnecter les autres appareils »: every open session of the account but the caller's. */
export async function signOutOthers(
  db: Database,
  w: Writer,
): Promise<Outcome<{ signedOut: number }>> {
  if (await isDemoProfile(db, w.rights.userId)) return wrongStatus('demo_profile')
  return atomically(db, async (tx) => {
    const ended = await tx
      .update(t.session)
      .set({ revokedAt: w.now })
      .where(
        and(
          eq(t.session.userId, w.rights.userId),
          UUID.test(w.rights.sessionId) ? ne(t.session.id, w.rights.sessionId) : undefined,
          live(w.now),
        ),
      )
      .returning({ id: t.session.id })
    await close(
      tx,
      w,
      ended.map((e) => e.id),
    )
    // A phone whose session went idle still receives pushes: it is signed out of them too.
    const idle = await tx
      .select({ id: t.session.id })
      .from(t.session)
      .where(
        and(
          eq(t.session.userId, w.rights.userId),
          UUID.test(w.rights.sessionId) ? ne(t.session.id, w.rights.sessionId) : undefined,
          isNull(t.session.revokedAt),
        ),
      )
    await endDevicesOf(
      tx,
      w,
      idle.map((e) => e.id),
    )
    return ok({ signedOut: ended.length })
  })
}
