import type { Texts } from './text'

/**
 * The order statuses before any signature, which a file 1vest refused leaves unsigned (#981):
 * with her adviser too, since `core` takes no signature and no completion of it.
 */
export const UNSIGNED = ['draft', 'awaiting_adviser', 'awaiting_investor', 'awaiting_signature']

/**
 * What INV-10 and an unsigned order's page say once 1vest has refused the file (D1 suite v18
 * `DossierRefuseAppels`, #981): the decision and its date, who explains the rest (her adviser,
 * or 1vest for a direct client), and what no longer happens. The reason is never written.
 */
export function refusedSaid(
  rejectedAt: string | null | undefined,
  /**
   * Her adviser, by name when known; null for a direct client. `write`: where « Écrire à mon
   * conseiller » opens the form (D1 suite v66 3 b, #1258), with its subject; none without one.
   */
  adviser: { name: string | null; write?: string | null } | null,
  /** How many of her orders wait for a signature that will not come. */
  pending: number,
  x: Texts,
) {
  const then = !adviser
    ? x.say('inv.home.rejected.direct')
    : adviser.name
      ? x.say('inv.home.rejected.adviser', { name: adviser.name })
      : x.say('inv.home.rejected.adviser.unnamed')
  const frozen = x.say(
    pending === 0
      ? 'inv.home.rejected.frozen'
      : pending === 1
        ? 'inv.home.rejected.frozen.one'
        : 'inv.home.rejected.frozen.many',
  )
  const on = rejectedAt ? x.say('inv.dossier.rejected.on', { date: x.day(rejectedAt) }) : null
  const decided = rejectedAt
    ? !adviser
      ? x.say('inv.track.refused.direct', { date: x.day(rejectedAt) })
      : adviser.name
        ? x.say('inv.track.refused.adviser', { date: x.day(rejectedAt), name: adviser.name })
        : x.say('inv.track.refused.adviser.unnamed', { date: x.day(rejectedAt) })
    : then
  return {
    /** A direct client: 1vest, not an adviser, explains the rest (« Écrire à 1vest »). */
    direct: !adviser,
    title: x.say('inv.dossier.rejected.title'),
    /** INV-10's card « Votre dossier ». */
    home: [on, then, frozen].filter(Boolean).join(' '),
    /** The banner of an unsigned order's page. */
    order: `${x.say('inv.track.refused.body')} ${decided}`,
    /** INV-31's box « Souscrire à ce fonds » (D1 suite v23 `FondsRefuse`, #1009). */
    fund: `${x.say('inv.fp.rejected.body')} ${decided}`,
    /** INV-30's banner above the filters (#1009). */
    catalogue: `${x.say('inv.catalogue.rejected.body')} ${decided}`,
    /** « Voir mon dossier » (INV-101), or « Écrire à 1vest » (INV-105) for a direct client. */
    act: !adviser
      ? { href: '/profil/aide?sujet=investor_file', label: x.say('inv.dossier.held.write') }
      : { href: '/profil/dossier', label: x.say('inv.profile.identity.see') },
    /** « Écrire à mon conseiller », beside `act` (D1 suite v66 3 b `FondsRefuse`), or null. */
    write: adviser?.write ? { href: adviser.write, label: x.say('inv.adv.msg.entry') } : null,
  }
}

/**
 * What INV-31 and INV-30 say in place of « Souscrire » once 1vest refused her file (D1 suite
 * v23 `FondsRefuse`, #1009), or null when her file is not refused. Her adviser, by name, when
 * she has one (a referent or a firm); a direct client is sent to 1vest.
 */
export function refusedOf(
  file: { status: string; rejectedAt?: string | null } | null | undefined,
  owner:
    | {
        type?: string
        referent?: { name: string } | null
        adviserFirm?: { name: string } | null
      }
    | null
    | undefined,
  x: Texts,
) {
  if (file?.status !== 'rejected') return null
  const advised = Boolean(owner?.referent || owner?.adviserFirm)
  return refusedSaid(
    file.rejectedAt,
    advised
      ? { name: owner?.referent?.name ?? null, write: writeHref(owner, 'investor_file') }
      : null,
    0,
    x,
  )
}

/**
 * « Écrire à mon conseiller » with its subject (and its subscription), for a client her adviser
 * follows (D1 suite v66 3, #1258); for an entity, « Au nom de » that entity (3 c), when its message
 * a firm follows it (`writesToAdviser`; its message is filed with it, #1307). Null without a
 * referent and a firm.
 */
export function writeHref(
  owner:
    | {
        id?: string
        type?: string
        referent?: { name: string } | null
        adviserFirm?: unknown
        writesToAdviser?: boolean
      }
    | null
    | undefined,
  subject?: 'investor_file' | 'subscription',
  subscriptionId?: string,
) {
  if (!owner?.referent || !owner.adviserFirm) return null
  const entity = owner.type !== 'person'
  if (entity && (!owner.writesToAdviser || !owner.id)) return null
  const asked = [
    ...(entity && owner.id ? [`entite=${encodeURIComponent(owner.id)}`] : []),
    ...(subject ? [`sujet=${subject}`] : []),
    ...(subject && subscriptionId ? [`souscription=${encodeURIComponent(subscriptionId)}`] : []),
  ]
  return `/profil/conseiller/ecrire${asked.length ? `?${asked.join('&')}` : ''}`
}
