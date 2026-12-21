import { EmptyState, Icon } from '@1vest/ui'
import Link from 'next/link'
import type { Words } from '../../../../lib/say'

/**
 * D3 v145 `BO-84-retrocessions-indisponible` and `-releve-indisponible`: `core` does not answer.
 * No figure of before is shown; « Réessayer » reads again.
 */
export function Down({ title, href, w }: { title: string; href: string; w: Words }) {
  return (
    <div role="alert">
      <EmptyState
        icon="error"
        title={title}
        headingLevel="h2"
        box
        action={
          <Link className="iv-button iv-button--secondary" href={href}>
            <Icon name="refresh" />
            {w.say('bo.ret.down.retry')}
          </Link>
        }
      >
        {w.say('bo.ret.down.body')}
      </EmptyState>
    </div>
  )
}
