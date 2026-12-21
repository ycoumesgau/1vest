import { authConfig, database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import { changeBankAccount } from '../../../../../../domain/files/bank-account'
import { shownSavedBlock } from '../../../../../../domain/reads'

export const dynamic = 'force-dynamic'

/**
 * INV-101: `{ iban, bic, accountHolder, documentId, code }` changes the account of an approved
 * file, its RIB filed first, confirmed by the code only (INV-45, rule 5). Answers the block,
 * « En cours de contrôle », and `suspended`, the orders whose debit waits for a new mandate.
 */
export const PUT = route(
  async ({ body, params, rights, writer }) => {
    const changed = await changeBankAccount(
      database(),
      writer(),
      params.id as string,
      {
        iban: body.iban,
        bic: body.bic,
        accountHolder: body.accountHolder,
        documentId: body.documentId,
      },
      body.code,
      authConfig().secret,
    )
    // The block as the read shows it, and the orders suspended.
    return answer(
      changed.ok
        ? {
            ...changed,
            value: {
              block: await shownSavedBlock(
                database(),
                rights,
                changed.value.block,
                process.env.DEMO_MAILBOX,
              ),
              suspended: changed.value.suspended,
            },
          }
        : changed,
    )
  },
  { body: true },
)
