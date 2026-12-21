import { authConfig, database, invitationConfig } from '../../../../../../../api/context'
import {
  answer,
  documentStorage,
  obj,
  paperEngine,
  readingUnavailable,
  route,
  shown,
  storageUnavailable,
  str,
} from '../../../../../../../api/domain'
import { notFound } from '../../../../../../../api/handler'
import { StorageUnavailable } from '../../../../../../../domain/documents/storage'
import { screeningProvider } from '../../../../../../../domain/files/live-screening'
import { shownSubscription } from '../../../../../../../domain/reads'
import {
  type SubscriptionAction,
  TRANSITIONS,
} from '../../../../../../../domain/subscriptions/machine'
import {
  paperReadingBy,
  ReadingUnavailable,
} from '../../../../../../../domain/subscriptions/paper-reading'
import { type ActInput, act } from '../../../../../../../domain/subscriptions/service'

export const dynamic = 'force-dynamic'

const METHODS = ['email_code', 'face_id'] as const
const ADDRESSEES = ['investor', 'adviser'] as const

/** One named action per change of status (domain API ADR, "Writes are actions"). */
export const POST = route(
  async ({ body, params, rights, writer }) => {
    const action = params.action as string
    if (!Object.hasOwn(TRANSITIONS, action)) return notFound()
    const method = str(body, 'method')
    const addressee = str(body, 'addressee')
    const invitee = obj(body, 'invitee')
    const engine = action === 'file_paper_form' ? paperEngine() : null
    const storage = documentStorage()
    const input: ActInput = {
      reason: str(body, 'reason'),
      reportDocumentId: str(body, 'reportDocumentId'),
      method: METHODS.find((m) => m === method),
      deviceId: str(body, 'deviceId'),
      challenge: body.challenge,
      proof: body.proof,
      code: body.code,
      secret: authConfig().secret,
      storage,
      documentId: str(body, 'documentId'),
      mandateDocumentId: str(body, 'mandateDocumentId'),
      receivedAt: str(body, 'receivedAt'),
      signedOn: str(body, 'signedOn'),
      transfer: body.transfer === true,
      paperReading: engine && storage ? paperReadingBy(engine, storage) : undefined,
      subject: str(body, 'subject'),
      addressee: ADDRESSEES.find((a) => a === addressee),
      addresseeUserId: str(body, 'addresseeUserId'),
      dueOn: str(body, 'dueOn'),
      message: str(body, 'message'),
      sharedReason: str(body, 'sharedReason'),
      to: str(body, 'to') as ActInput['to'],
      ownerUserId: str(body, 'ownerUserId'),
      owner: str(body, 'owner') as ActInput['owner'],
      holderId: str(body, 'holderId'),
      shareClassId: str(body, 'shareClassId'),
      invitee: invitee
        ? {
            email: typeof invitee.email === 'string' ? invitee.email : '',
            name: typeof invitee.name === 'string' ? invitee.name : '',
            position: typeof invitee.position === 'string' ? invitee.position : '',
            locale: invitee.locale === 'en' ? 'en' : 'fr',
          }
        : undefined,
      invitation: invitationConfig(),
      screening: screeningProvider(database(), rights.userId),
    }
    try {
      return answer(
        shown(
          await act(database(), writer(), params.id as string, action as SubscriptionAction, input),
          (sub) => shownSubscription(rights, sub),
        ),
      )
    } catch (e) {
      // The signed form is filed in the bucket (INV-54): no signature while it is unavailable.
      if (e instanceof StorageUnavailable) return storageUnavailable()
      // The engine could not read the form: nothing was filed.
      if (e instanceof ReadingUnavailable)
        return storage ? readingUnavailable() : storageUnavailable()
      throw e
    }
  },
  { body: true },
)
