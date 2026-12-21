import { pdfResponse } from '../../../../../../api/assistant'
import { database } from '../../../../../../api/context'
import { answer, documentStorage, route, storageUnavailable } from '../../../../../../api/domain'
import { StorageUnavailable } from '../../../../../../domain/documents/storage'
import { exportPack } from '../../../../../../domain/meeting-packs/service'

export const dynamic = 'force-dynamic'

/**
 * « Exporter en PDF » (PAR-71, rule 4): once read only (409); the export is written to the
 * timeline before the PDF is answered; with the presented fund's key information document.
 */
export const GET = route(async ({ writer, params }) => {
  // The key information document of a presented fund is read from the store and attached.
  const storage = documentStorage()
  if (!storage) return storageUnavailable()
  try {
    const pdf = await exportPack(database(), writer(), storage, params.id as string)
    return pdf.ok ? pdfResponse(pdf.value) : answer(pdf)
  } catch (e) {
    if (e instanceof StorageUnavailable) return storageUnavailable()
    throw e
  }
})
