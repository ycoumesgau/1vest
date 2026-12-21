import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { editPack, getPackPage } from '../../../../../domain/meeting-packs/service'

export const dynamic = 'force-dynamic'

/**
 * PAR-71: the pack, its sections, their facts and the figures the PDF prints from them (`figures`,
 * the preview's blocks), the PDF's cover and page 2's head (`cover`, `head`), and its assembly
 * (`running`, `done`, `failed`).
 */
export const GET = route(async ({ rights, params }) =>
  answer(await getPackPage(database(), rights, params.id as string)),
)

/**
 * PAR-71: `{ sections?: [{ key, kept, text? }], note?, purpose?, purposeText?, fundIds?,
 * meetingOn? }`,
 * every section of the pack in the adviser's order; an empty text leaves the figures only,
 * proposed again at the next assembly (D2 v163, v164). The meeting changed after an assembly
 * waits for « Régénérer » (409 `needs_regeneration`); who it is for never changes (400). Any
 * change unticks « J'ai relu ce document », but « Date du rendez-vous » alone (`meetingOn`,
 * `YYYY-MM-DD` or null; 400 `future` after today in Paris; D2 v182), which the annual review
 * recorded from the pack follows (`reviewOn`; 409 `review_year_taken`).
 */
export const PATCH = route(
  async ({ body, writer, params }) =>
    answer(
      await editPack(database(), writer(), params.id as string, {
        sections: body.sections,
        note: body.note,
        purpose: body.purpose,
        purposeText: body.purposeText,
        fundIds: body.fundIds,
        holderId: body.holderId,
        householdId: body.householdId,
        meetingOn: body.meetingOn,
      }),
    ),
  { body: true },
)
