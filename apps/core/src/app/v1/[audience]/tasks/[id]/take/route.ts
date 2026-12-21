import { database } from '../../../../../../api/context'
import { answer, documentStorage, later, paperEngine, route } from '../../../../../../api/domain'
import { readFilePieces } from '../../../../../../domain/files/piece-reading'
import { takeTask } from '../../../../../../domain/work/tasks'

export const dynamic = 'force-dynamic'
// The readings of a file's pieces, when compliance takes its review, run after the answer (#711).
export const maxDuration = 300

/** « Prendre » (BO-10): the session takes a task of its team. */
export const POST = route(async ({ params, writer }) => {
  const w = writer()
  const taken = await takeTask(database(), w, params.id as string)
  // BO-41 (#711): compliance taking a file's review reads what its pieces still wait for, those
  // of a file sent before the reading at the sending and those filed since, under its share.
  const storage = documentStorage()
  const fileId = taken.ok && taken.value.kind === 'review_file' ? taken.value.investorFileId : null
  if (fileId && taken.ok && taken.value.role === 'compliance' && storage) {
    later(() =>
      readFilePieces(database(), { ...w, now: new Date() }, storage, paperEngine(), fileId),
    )
  }
  return answer(taken)
})
