import type { MessageKey } from '@1vest/i18n'
import { ShellAskPush } from '@1vest/portal/native/mount'
import { IllustrationSlot, KeyFacts } from '@1vest/ui'
import { notFound, redirect } from 'next/navigation'
import { OfflineContact } from '@/components/file/offline-contact'
import { Journey } from '@/components/journey'
import { stepContact } from '@/lib/contact'
import { FILE_OPEN } from '@/lib/file-context'
import { dataOf } from '@/lib/file-step'
import {
  ADVISED_HELD_STEP,
  journeySteps,
  journeyTexts,
  OFFLINE_STEP,
  offlineOf,
} from '@/lib/journey'
import { loadOrder } from '@/lib/order'
import { sayer } from '@/lib/text'

/**
 * After INV-48 on a direct order, the order held with 1vest's team (D1 v215
 * `DossierEnvoyeHorsLigne`, PRD 10, section 5): a United States person or an account outside the
 * EU and the EEA, as `core` says it (`blockedBy`). The file is sent as any other; the amount, the
 * declarations and the signature are not offered online, and send back here. « Être contactée
 * pour la suite », or her request already sent; the foot goes back to the home.
 */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const x = await sayer()
  const { sub, fund, owner, file, flow } = await loadOrder(id, { journey: true })
  // Nothing holds it: the order goes on online. A file still to send: its summary first.
  const [held] = offlineOf(sub)
  if (!held) redirect(`/souscrire/${id}/montant`)
  if (sub.channel !== 'direct') redirect(`/souscrire/${id}/${ADVISED_HELD_STEP}`)
  if (!file || !sub.holderId) notFound()
  if (FILE_OPEN.includes(file.status)) redirect(`/souscrire/${id}/recapitulatif`)
  const civility = dataOf(file.blocks, 'identity').civility ?? owner?.person?.civility
  const g = civility === 'Mme' ? 'f' : 'm'
  const firstName = (
    (dataOf(file.blocks, 'identity').firstNames as string | undefined) ??
    owner?.person?.firstNames ??
    ''
  ).split(' ')[0] as string
  const sent = file.blocks
    .map((b) => b.confirmedByHolderAt)
    .filter((t): t is string => Boolean(t))
    .sort()
    .at(-1)
  const say = (key: string, values?: Record<string, string>) => x.say(key as MessageKey, values)
  const contact = stepContact(x, g, { owner, holder: sub.holderId, file }, held)
  return (
    <Journey
      steps={journeySteps(id, OFFLINE_STEP, x, flow)}
      stepName={say('inv.offline.name')}
      foot="none"
      next={{ href: '/', label: say('inv.offline.home') }}
      texts={journeyTexts(x, flow)}
      locale={x.l}
    >
      <div className="inv-journey-body inv-top inv-offline">
        <ShellAskPush />
        <div className="iv-illuhead">
          <IllustrationSlot size="md" state="resolved" />
          <h1 className="iv-t-title-2">{say('inv.offline.title')}</h1>
          <p>{say(`inv.offline.lead.${g}`, { name: firstName })}</p>
        </div>
        <KeyFacts
          facts={[
            {
              label: say('inv.offline.file'),
              value: sent ? say('inv.offline.file.sent', { date: x.day(sent) }) : '',
              sub: say('inv.offline.file.checking'),
            },
            {
              label: say('inv.offline.order'),
              value: say('inv.offline.order.team'),
              sub: fund?.name,
            },
          ]}
        />
        <OfflineContact
          title={say(
            owner?.adviserFirmId ? 'inv.offline.outcome.advised' : 'inv.offline.outcome.direct',
          )}
          body={say(held === 'us_person' ? `inv.offline.us_person.${g}` : `inv.offline.${held}`, {
            fund: fund?.name ?? '',
          })}
          contact={
            contact && {
              ...contact,
              texts: {
                ...contact.texts,
                title: say(`inv.offline.contact.${g}`),
                caption: say('inv.offline.contact.caption'),
              },
            }
          }
          locale={x.l}
        />
        <p className="iv-t-caption iv-muted inv-flat">{say('inv.offline.steps')}</p>
      </div>
    </Journey>
  )
}
