import { database, invitationConfig } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { updateClientContact } from '../../../../../../domain/files/contact'
import { getClientContact } from '../../../../../../domain/files/contact-read'

export const dynamic = 'force-dynamic'

/**
 * PAR-21's « Contact » block (D2 v177 `PAR-26-suite` state 14): the client's e-mail and phone, or
 * those of who signs for the company, their « Espace client », and whether the adviser edits them.
 */
export const GET = route(async ({ rights, params }) =>
  answer(await getClientContact(database(), rights, params.id as string)),
)

/**
 * « Ajouter son e-mail », « Ajouter ses coordonnées » (D2 v177 `PAR-26-suite` state 13): an
 * adviser adds or corrects the e-mail and the mobile phone of a client with no account yet.
 */
export const PUT = route(
  async ({ writer, params, body }) =>
    answer(
      await updateClientContact(
        database(),
        writer(),
        params.id as string,
        { email: body.email, phone: body.phone },
        invitationConfig(),
      ),
    ),
  { body: true },
)
