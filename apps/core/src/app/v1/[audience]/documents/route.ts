import { database } from '../../../../api/context'
import {
  answer,
  documentStorage,
  later,
  paperEngine,
  route,
  shown,
  storageUnavailable,
  str,
} from '../../../../api/domain'
import { json } from '../../../../api/handler'
import { registerFundUpload } from '../../../../domain/documents/fund-documents'
import { PARTNER_SOURCES, registerUpload } from '../../../../domain/documents/service'
import { readPieceOnUpload } from '../../../../domain/files/piece-reading'
import { shownDocument, sideOf } from '../../../../domain/reads'

export const dynamic = 'force-dynamic'

const SOURCES = ['in_app', 'email', 'post', 'phone', ...PARTNER_SOURCES] as const

/** Step 2: the bytes are in the bucket; `core` checks them and files the document. */
export const POST = route(
  async ({ body, rights, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    // A holder's document, or a fund's (#583): exactly one of the two.
    const fundId = str(body, 'fundId')
    if ((fundId === undefined) === (body.holderId === undefined)) {
      return json(422, { error: 'one_attachment' })
    }
    if (fundId !== undefined) {
      const filed = await registerFundUpload(database(), writer(), storage, {
        fundId,
        shareClassId: str(body, 'shareClassId') ?? null,
        key: body.key,
        category: body.category,
        title: body.title,
        mimeType: body.mimeType,
        periodEnd: body.periodEnd,
        language: body.language,
      })
      return answer(
        shown(filed, (doc) => shownDocument(doc)),
        201,
      )
    }
    const holderId = str(body, 'holderId') ?? ''
    const receivedAt = str(body, 'receivedAt') ?? null
    const given = str(body, 'source')
    const source = SOURCES.find((s) => s === given)
    if (given !== undefined && !source) {
      return answer({ ok: false, status: 400, error: 'invalid', fields: { source: 'unknown' } })
    }
    const w = writer(holderId)
    const requirementId = str(body, 'requirementId') ?? null
    const filed = await registerUpload(database(), w, storage, {
      holderId,
      subscriptionId: str(body, 'subscriptionId') ?? null,
      investorFileId: str(body, 'investorFileId') ?? null,
      requirementId,
      key: str(body, 'key') ?? '',
      category: str(body, 'category') ?? '',
      title: str(body, 'title') ?? '',
      mimeType: str(body, 'mimeType') ?? '',
      source,
      receivedAt,
      reason: str(body, 'reason') ?? null,
      unsent: body.unsent === true,
      ...(body.personId !== undefined ? { personId: str(body, 'personId') ?? '' } : {}),
    })
    // BO-41: a piece dropped on an item is read once filed, after the answer.
    if (filed.ok && requirementId) {
      const documentId = filed.value.id
      // Its own instant: the reading runs after the answer.
      later(() =>
        readPieceOnUpload(
          database(),
          { ...w, now: new Date() },
          storage,
          paperEngine(),
          requirementId,
          documentId,
        ),
      )
    }
    return answer(
      shown(
        filed,
        // The day it arrived, as it was filed (a day, checked by the service); filed by this
        // session, from its side.
        (doc) =>
          shownDocument(
            doc,
            doc.source === 'in_app' ? null : (receivedAt ?? null),
            sideOf(rights.audience),
          ),
      ),
      201,
    )
  },
  { body: true, partnerSources: PARTNER_SOURCES },
)
