import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { authorize } from '../../../../../domain/access/authorize'
import { currentVisitor } from '../../../../../domain/db/context'
import { checkPresenter } from '../../../../../domain/demo/presenter'
import { resetCounts } from '../../../../../domain/demo/runs'
import { forbidden, notFound, ok } from '../../../../../domain/outcome'

export const dynamic = 'force-dynamic'

/**
 * DL-15 « Vérifier le code »: the presenter's code, then what a reset or a checkpoint would erase
 * (the accounts of the sign-up, the journey files), shown before it confirms. The reset and each
 * checkpoint check the code again.
 */
export const POST = route(
  async ({ rights, body, ip }) => {
    const db = database()
    const decision = await authorize(db, rights, 'demo.reset', { kind: 'house' })
    if (!decision.allowed) return answer(decision.status === 404 ? notFound() : forbidden())
    const checked = await checkPresenter(
      db,
      { visitor: currentVisitor()?.visitor ?? null, ip },
      body.code,
    )
    if (!checked.ok) return answer(checked)
    return answer(ok(await resetCounts(db)))
  },
  { body: true },
)
