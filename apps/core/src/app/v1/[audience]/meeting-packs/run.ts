import { eq } from 'drizzle-orm'
import { chatModel, toolContextOf } from '../../../../api/assistant'
import { database } from '../../../../api/context'
import { later } from '../../../../api/domain'
import * as t from '../../../../domain/db/schema'
import { runAssembly } from '../../../../domain/meeting-packs/service'
import type { Writer } from '../../../../domain/write'

/**
 * The assembly of a pack after the answer (PAR-71, #558), within the request's life: the figures
 * read with the adviser's rights, the model's texts, in the pack's language. The model is the
 * assistant's (`assistantModel`); the route answers 503 before this when there is none.
 */
export function assembleLater(w: Writer, id: string) {
  later(async () => {
    const model = chatModel()
    const [pack] = await database()
      .select({ language: t.meetingPack.language })
      .from(t.meetingPack)
      .where(eq(t.meetingPack.id, id))
    const tools = pack ? await toolContextOf(w.rights, pack.language) : null
    // Its own instant: the assembly's outcome is logged when it ends; without a model or tools
    // since the request, it fails, and « Régénérer » is offered again.
    await runAssembly(
      database(),
      { ...w, now: new Date() },
      model && tools ? { model, tools } : null,
      id,
    )
  })
}
