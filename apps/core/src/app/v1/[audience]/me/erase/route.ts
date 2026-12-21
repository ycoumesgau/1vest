import { database } from '../../../../../api/context'
import { answer, documentStorage, route } from '../../../../../api/domain'
import { eraseOwnAccount, erasureView } from '../../../../../domain/account/erase'

export const dynamic = 'force-dynamic'

/**
 * « Supprimer mon compte » (#1105, Google Play): the caller's own account, born of the sign-up,
 * erased at once and for good; the session that asks ends with it. 409 `wrong_status` with
 * `status`: `not_own_account` (a demo profile or an invited account), `linked_account` (tied to
 * another tenant), `closed` once done.
 */
export const POST = route(async ({ writer }) =>
  answer(await eraseOwnAccount(database(), writer(), documentStorage())),
)

/** INV-103's box before the click: the button or the reason, and the orders in progress. */
export const GET = route(async ({ writer }) => answer(await erasureView(database(), writer())))
