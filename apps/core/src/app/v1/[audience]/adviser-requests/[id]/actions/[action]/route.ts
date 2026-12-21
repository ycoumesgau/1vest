import { database, invitationConfig } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { notFound } from '../../../../../../../api/handler'
import {
  askAnotherAdviser,
  closeIntroduction,
  inviteFromIntroduction,
  proposeIntroduction,
} from '../../../../../../../domain/introductions/service'

export const dynamic = 'force-dynamic'

/**
 * « Proposer ce conseiller » `{ adviserFirmId, adviserUserId, message }` and « Clore sans suite »
 * `{ reason, note?, tellClient }` (sales, BO-25-relation); the firm's `invite`
 * `{ referentAdviserId, message, locale? }` (PAR-20-relation); the client's `another`, no body
 * (« Demander un autre conseiller » once a firm's invitation expired or was withdrawn).
 */
export const POST = route(
  async ({ params, body, writer }) => {
    const id = params.id as string
    switch (params.action) {
      case 'propose':
        return answer(
          await proposeIntroduction(database(), writer(), id, {
            adviserFirmId: body.adviserFirmId,
            adviserUserId: body.adviserUserId,
            message: body.message,
          }),
        )
      case 'close':
        return answer(
          await closeIntroduction(database(), writer(), id, {
            reason: body.reason,
            note: body.note,
            tellClient: body.tellClient,
          }),
        )
      case 'invite':
        return answer(
          await inviteFromIntroduction(database(), writer(), invitationConfig(), id, {
            referentAdviserId: body.referentAdviserId,
            message: body.message,
            locale: body.locale,
          }),
          201,
        )
      case 'another':
        return answer(await askAnotherAdviser(database(), writer(), id))
      default:
        return notFound()
    }
  },
  { body: true },
)
