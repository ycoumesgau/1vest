import { eq, inArray, sql } from 'drizzle-orm'
import { database } from '../../../../api/context'
import { json, unauthenticated, withSession } from '../../../../api/handler'
import { sessionDevice } from '../../../../domain/account/devices'
import * as t from '../../../../domain/db/schema'
import { realAccounts } from '../../../../domain/demo/keep'

export const dynamic = 'force-dynamic'

/** Who the session is, and the rows its rights come from: what a portal needs to draw itself. */
export const GET = withSession(async (_request, rights) => {
  const [user] = await database()
    .select({
      id: t.appUser.id,
      displayName: t.appUser.displayName,
      locale: t.appUser.locale,
      // INV-103 « Apparence »: the portal sets the theme on every page, on every device.
      appearance: t.appUser.appearance,
      audience: t.appUser.audience,
      noticeAcceptedAt: t.appUser.noticeAcceptedAt,
    })
    .from(t.appUser)
    .where(eq(t.appUser.id, rights.userId))
  if (!user) return unauthenticated()
  // The firm's name heads the partner space's bar (D2, PAR-10); its legal line is the footer's.
  const ids = rights.firms.map((f) => f.adviserFirmId)
  const names = ids.length
    ? await database()
        .select({
          id: t.organisation.id,
          name: t.organisation.legalName,
          // The firm's legal line in the partner footer, under R8 (PAR-60).
          regulatoryStatus: t.organisation.regulatedStatus,
          regulatoryNumber: t.organisation.regulatoryNumber,
          professionalAssociation: t.organisation.professionalAssociation,
          // PAR-61: the logo's fingerprint, never its bytes; the portal asks for it by this.
          logo: sql<string | null>`${t.organisation.branding} -> 'logo' ->> 'hash'`,
        })
        .from(t.organisation)
        .where(inArray(t.organisation.id, ids))
    : []
  return json(200, {
    user,
    grants: rights.grants,
    firms: rights.firms.map((f) => {
      const firm = names.find((n) => n.id === f.adviserFirmId)
      return {
        ...f,
        name: firm?.name ?? null,
        logo: firm?.logo ?? null,
        legal: {
          regulatoryStatus: firm?.regulatoryStatus ?? null,
          regulatoryNumber: firm?.regulatoryNumber ?? null,
          professionalAssociation: firm?.professionalAssociation ?? null,
        },
      }
    }),
    staffRoles: rights.staffRoles,
    // An account a real person created (D0 v159): the soft reset keeps it, its toast says so.
    kept: (await realAccounts(database(), process.env.DEMO_MAILBOX, rights.userId)).length > 0,
    // MOB-04, INV-103: the app's device of this session, for a Face ID signature; null in a
    // browser. The investor's only: the other audiences have no device.
    ...(rights.audience === 'investor' ? await sessionDevice(database(), rights) : {}),
  })
})
