import { t } from '@1vest/i18n'
import { redemptionCalls } from '@1vest/portal/redemptions/server'
import { clientRecord } from '../../lib/client'
import { feminine, isCompany } from '../../lib/format'
import { session } from '../../lib/session'
import { ENDED, endedContent } from './content'
import { UrlPanel } from './url-panel'
import '../redemption.css'

/**
 * « Demande de rachat RACH-… » over the client's tab (D2 v182 `PAR-21-rachat-fin`), when the
 * address names an ended request (`?rachat=…`) of one of the clients the page shows: the firm's
 * read of it from `core`, which decides what it may see. A request in progress, another
 * client's, or one `core` refuses draws no panel: the page stays as it is.
 */
export async function EndedRequestPanel({
  requestId,
  holderIds,
  close,
}: {
  requestId: string | undefined
  /** The clients of the page: one, or a household's members. */
  holderIds: string[]
  /** The page without the panel. */
  close: string
}) {
  if (!requestId) return null
  const calls = redemptionCalls('partner')
  // Refused or unknown (`core`'s 4xx): no panel. Out of reach (a 5xx, the network): the panel
  // says its read failed, with « Réessayer », rather than a click that seems to do nothing.
  const read = await calls.detail(requestId).then(
    (r) => ({ r }),
    () => null,
  )
  if (!read) {
    const { locale } = await session()
    return (
      <UrlPanel close={close} title={t('partner.rf.title.plain', locale)} failed locale={locale} />
    )
  }
  const { r } = read
  if (!r || !ENDED.includes(r.status) || !holderIds.includes(r.holder.id)) return null
  const [{ locale }, record, terms] = await Promise.all([
    session(),
    clientRecord(r.holder.id),
    // `core` failing on the class leaves the panel without the cap's rate and the action.
    calls.terms(r.holder.id, r.shareClass.id).catch(() => null),
  ])
  if (!record) return null
  const holder = { female: feminine(record.holder), company: isCompany(record.holder) }
  // « Préparer un rachat » where PAR-25 offers it: the firm may ask one today on this class.
  const may = Boolean(terms?.open && terms.nav && terms.availableScaled > 0)
  const { title, sub, body } = endedContent({
    r,
    holder,
    capBp: terms?.capBp ?? null,
    againHref: may
      ? `/clients/${encodeURIComponent(r.holder.id)}/rachat?part=${encodeURIComponent(r.shareClass.id)}`
      : null,
    locale,
  })
  return (
    <UrlPanel close={close} title={title} sub={sub} locale={locale}>
      {body}
    </UrlPanel>
  )
}
