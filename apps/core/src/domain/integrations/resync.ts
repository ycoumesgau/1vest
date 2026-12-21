import { and, eq, gte, like, ne } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached, dailyCap } from '../demo/caps'
import { visible, visibleHolder } from '../demo/visitors'
import type { ScreeningProvider } from '../files/screening'
import { scheduledScreening } from '../files/screening-monitor'
import { atomically, forbidden, type Outcome, ok, providerUnavailable } from '../outcome'
import { rescreenDays } from '../reads/screening'
import { lookupCompany } from '../registry/companies'
import type { RegisterSource } from '../registry/recherche-entreprises'
import { record, type Writer } from '../write'

/** The timeline row of a « Resynchroniser » on BO-93 other than Salesforce's: the cap counts it. */
export const INTEGRATION_RESYNC = 'integration.resync_requested'

export type ResyncLink = 'screening' | 'register' | 'push'
export const RESYNC_LINKS: readonly ResyncLink[] = ['screening', 'register', 'push']

/**
 * The number the register is asked to prove it answers: INSEE's own (a public administration,
 * never a client), so that the probe looks up nothing of anyone's.
 */
export const REGISTER_PROBE = '120027016'

/** How far back a refused push is sent again. */
const PUSH_WINDOW_MS = 24 * 60 * 60 * 1000

export type Resynced = {
  link: ResyncLink
  /** Files screened, the register's answer (1), or pushes queued again. */
  n: number
  /** Screening: owed files left for the next night, the provider's night quota reached. */
  left?: number
}

/**
 * BO-93 « Resynchroniser » on a link `core` asks itself (the owner's choice of 14 December 2026,
 * on the four links D3 v226 draws): the screening runs the files whose screening is owed since
 * the provider failed (the night's pass, owed only, under its quota); the register is asked one
 * known number; the pushes the service refused since yesterday are queued again. The
 * administrator's, under the day's cap (`CAPS.integration_resync`), counted on its row, written
 * before the link is asked. A link that still fails answers 503, its line « Refusée ».
 */
export async function resyncLink(
  db: Database,
  w: Writer,
  link: string,
  deps: { provider: ScreeningProvider; register?: RegisterSource },
): Promise<Outcome<Resynced>> {
  if (w.rights.audience !== 'backoffice' || !w.rights.staffRoles.includes('admin'))
    return forbidden()
  if (!RESYNC_LINKS.includes(link as ResyncLink)) return forbidden()
  const since = new Date(w.now.getTime() - PUSH_WINDOW_MS)
  // The cap, the row and, for push, the queue itself in one transaction (rule 7); the screening
  // and the register are asked after it, outside any lock, and a refusal answers 503.
  const asked = await atomically(db, async (tx) => {
    if (await capReached(tx as unknown as Database, w.rights.userId, 'integration_resync', w.now))
      return dailyCap('integration_resync')
    // The pushes the service refused (`expo_…`), but an app removed from its phone, since
    // yesterday, of the visitor's own.
    const queued =
      link === 'push'
        ? await tx
            .update(t.outboxMessage)
            .set({ status: 'pending', attempts: 0, notBefore: null })
            .where(
              and(
                eq(t.outboxMessage.channel, 'push'),
                eq(t.outboxMessage.status, 'failed'),
                like(t.outboxMessage.lastError, 'expo\\_%'),
                ne(t.outboxMessage.lastError, 'expo_device_not_registered'),
                gte(t.outboxMessage.createdAt, since),
                visible([t.outboxMessage.visitorId]),
              ),
            )
            .returning({ id: t.outboxMessage.id })
        : null
    await record(tx, w, {
      subjectType: 'integration',
      subjectId: w.rights.userId,
      action: INTEGRATION_RESYNC,
      after: queued ? { link, n: queued.length } : { link },
      staffOnly: true,
    })
    return ok(queued?.length ?? 0)
  })
  if (!asked.ok) return asked
  if (link === 'screening') {
    const pass = await scheduledScreening(db, w, await rescreenDays(db), deps.provider, undefined, {
      owed: true,
      where: visibleHolder(t.investorFile.holderId),
    })
    const [failed] = await db
      .select({ at: t.screeningFailure.at })
      .from(t.screeningFailure)
      .where(
        and(
          eq(t.screeningFailure.provider, deps.provider.name),
          gte(t.screeningFailure.at, w.now),
          ne(t.screeningFailure.reason, 'quota'),
        ),
      )
      .limit(1)
    if (failed) return providerUnavailable('unavailable')
    return ok({ link: 'screening', n: pass.screened, left: pass.left })
  }
  if (link === 'register') {
    const probe = await lookupCompany(db, REGISTER_PROBE, 'all', deps.register)
    if (!probe.found && probe.reason === 'register_unavailable')
      return providerUnavailable('unavailable')
    return ok({ link: 'register', n: 1 })
  }
  return ok({ link: 'push', n: asked.value })
}
