import { notFound, redirect } from 'next/navigation'
import { api, holderId } from './core'
import { flowOf, heldPathOf } from './journey'
import { fundOf } from './orders'

/**
 * The statuses in which the client goes through the journey (INV-50 to INV-54). A draft is hers:
 * `core` shows a draft to its initiator only, so the one she reads is the one she opened from
 * « Souscrire » (INV-31), and the journey is where she fills it.
 */
export const IN_JOURNEY = ['draft', 'awaiting_investor', 'awaiting_signature']

/**
 * An order and what its screens name: its fund and class, its timeline, the holder. A read
 * `core` refuses is a 404, never a guess; `journey` sends an order no longer in the journey to
 * its tracking screen.
 */
export async function loadOrder(
  id: string,
  { journey = false, ordering = false, entry = false } = {},
) {
  const sub = await api.subscription(id)
  if (!sub) notFound()
  if (journey && !IN_JOURNEY.includes(sub.status)) redirect(`/souscriptions/${id}`)
  // INV-52 to INV-54 of an order `core` holds (D1 v215, v217): reached by their address, they
  // send to its state. An advised one lands there from its first steps too (`entry`: her
  // adviser's link, INV-50 and INV-51), since nothing is left for her to do online.
  const held = heldPathOf(sub)
  if (held && (ordering || (entry && sub.channel !== 'direct'))) redirect(held)
  const holder = sub.holderId ?? (await holderId())
  const [catalogue, timeline, owner, file] = await Promise.all([
    api.catalogue(),
    api.timeline(id),
    holder ? api.holder(holder) : null,
    holder ? api.file(holder) : null,
  ])
  // A file 1vest refused takes no signature (`core`'s `file_rejected`): a direct link to a step
  // of the journey lands on the order's page, which says so (D1 suite v18 `DossierRefuseAppels`).
  if (journey && file?.status === 'rejected') redirect(`/souscriptions/${id}`)
  const { fund: listed, shareClass } = fundOf(sub, catalogue)
  const fund = (await api.fund(sub.fundId)) ?? listed
  const created = timeline.find((l) => l.action === 'subscription.created')
  const byAdviser = sub.channel === 'advised' && created?.actorUserId === sub.adviserUserId
  // A company of his that his firm follows (`GET companies`); an LP entity's order keeps its own.
  // (Loaded only then: its reads are the server's, by the app's own paths.)
  const company =
    owner?.type === 'legal_entity' &&
    (await (await import('./company-file-read')).readMyCompanies()).some(
      (c) => c.holderId === owner.id,
    )
  return {
    sub,
    fund,
    shareClass: fund?.shareClasses.find((c) => c.id === sub.shareClassId) ?? shareClass,
    timeline,
    owner,
    /** The holder's file, as the holder reads it; null when `core` gives none. */
    file,
    /**
     * The rail the order runs (D1 `Rail`): the file's steps while it is to make; a company's
     * order, its own (D1 (suite) v64 4 c).
     */
    flow: company ? ('societe' as const) : flowOf(sub, file),
    /** Who prepared the order and when, for an advised one. */
    prepared:
      byAdviser && created ? { name: created.actorName ?? '', at: created.occurredAt } : null,
  }
}

export type Order = Awaited<ReturnType<typeof loadOrder>>
