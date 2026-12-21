import { notFound, redirect } from 'next/navigation'
import { api, holderId } from './core'
import { baseOf, FILE_OPEN, type Flow, offlineOf, stepsOf } from './journey'
import { loadOrder } from './order'

export { FILE_OPEN }

/**
 * A step of the file (INV-40 to INV-48), in either rail that walks it: under an order whose
 * holder has no file approved before it (`direct`, D1 `Rail`), or on its own before any order
 * (`dossier`, D1 v201). An order on the return rail goes to its first step; a file no longer
 * open to the holder, on its own, goes back to the home.
 */
export async function loadFileStep(id?: string) {
  if (id) {
    const order = await loadOrder(id, { journey: true })
    // Another rail does not walk the file: its first step.
    if (order.flow !== 'direct') redirect(`${baseOf(id, order.flow)}/${stepsOf(order.flow)[0]}`)
    if (!order.file || !order.sub.holderId) notFound()
    return {
      id,
      flow: 'direct' as Flow,
      holder: order.sub.holderId,
      file: order.file,
      owner: order.owner,
      /** The order held with the team, as `core` says it (D1 v215): its file is still sent. */
      held: offlineOf(order.sub).length > 0,
    }
  }
  const holder = await holderId()
  if (!holder) notFound()
  const [owner, file] = await Promise.all([api.holder(holder), api.file(holder)])
  if (!file) notFound()
  if (!FILE_OPEN.includes(file.status)) redirect('/')
  return { id: '', flow: 'dossier' as Flow, holder, file, owner, held: false }
}

export type FileStep = Awaited<ReturnType<typeof loadFileStep>>
