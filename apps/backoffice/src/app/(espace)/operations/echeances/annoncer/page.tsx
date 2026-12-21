import { Icon } from '@1vest/ui'
import Link from 'next/link'
import { funds } from '../../../../../lib/core'
import { words } from '../../../../../lib/say'
import { Page } from '../../../_parts/frame'
import { AnnounceForm, type FundChoice } from '../announce-form'
import '../events.css'

export const dynamic = 'force-dynamic'

/**
 * BO-82 « Annoncer une échéance » (D3 v145 `BO-82-annonce`, lot 7, #439): the form, and who will
 * see the event. The funds are the house's, by name; `core` refuses what does not fit a fund (a
 * call on a fund without commitments).
 */
export default async function Announce() {
  const w = await words()
  const { say, locale } = w
  const byId = await funds()
  const choices: FundChoice[] = [...byId.values()]
    .map((f) => ({
      id: f.id,
      name: f.name,
      classes: f.shareClasses
        .map((c) => ({ id: c.id, code: c.code }))
        .sort((a, b) => a.code.localeCompare(b.code, locale)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, locale))
  return (
    <Page>
      <div className="bo-head">
        <Link className="iv-link iv-link--back" href="/operations/echeances">
          <Icon name="chevron-left" />
          {say('bo.ev.back')}
        </Link>
      </div>
      <AnnounceForm funds={choices} locale={locale} />
    </Page>
  )
}
