import { ShellAskPush } from '@1vest/portal/native/mount'
import { biometricOnServer } from '@1vest/portal/native/server'
import type { TimelineStep } from '@1vest/ui'
import { ButtonLink, Icon, IllustrationSlot, OwnerBadge, StatusTimeline } from '@1vest/ui'
import NextLink from 'next/link'
import { redirect } from 'next/navigation'
import { AppOffer } from '@/components/app-offer'
import { Journey } from '@/components/journey'
import { onBiometric, signedWith } from '@/lib/biometric'
import { api } from '@/lib/core'
import { journeySteps, journeyTexts } from '@/lib/journey'
import { loadOrder } from '@/lib/order'
import { mandateSignedWith, totalOf } from '@/lib/orders'
import { sayer } from '@/lib/text'

/**
 * INV-55 « Confirmation » (D1 `Confirmation`, `ConfirmationMandat`): the signature stamped, what
 * happens now, the way to the tracking, the signed documents once `core` files them, the mobile
 * app. An order not signed yet goes back to its journey.
 */
export default async function Confirmation({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const x = await sayer()
  const { sub, fund, owner, prepared, timeline, flow } = await loadOrder(id)
  if (!sub.signedAt) redirect(`/souscrire/${id}/signature`)
  const personal = owner ? await api.documents(owner.id) : []
  const mine = personal.filter((d) => d.subscriptionId === id)
  // The signed form `core` files in « Mes documents » (#68: `subscription_form` of the order).
  const form = mine.find(
    (d) =>
      d.category === 'signed_form' ||
      (d.category === 'subscription_form' && d.subscriptionId === id),
  )
  const mandateDoc = mine.find((d) => d.category === 'mandate')
  // Stamped « signé avec le même code » only when signed in the same act as the form.
  const mandate = mandateSignedWith(sub)
  const { total } = totalOf(sub)
  // The method of the signature and the phone that signed, from the latest signed line (#494);
  // a line from before `core` named the phone says the viewing phone's.
  const signed = signedWith(timeline)
  const face = signed.face
  const byFace = onBiometric('inv.done.by.face', signed.platform ?? (await biometricOnServer()))
  const at = { date: x.day(sub.signedAt), time: x.hour(sub.signedAt) }
  const debit = sub.paymentMethod.method === 'direct_debit'
  const adviser = prepared?.name || owner?.referent?.name

  const steps: TimelineStep[] = [
    {
      label: x.say('inv.done.check'),
      state: 'current',
      meta: x.say('inv.done.check.meta', { date: at.date }),
      extra: (
        <OwnerBadge
          owner="other"
          icon="shield-check"
          label={x.say('inv.owner.onevest')}
          locale={x.l}
        />
      ),
    },
    {
      label: x.say(debit ? 'inv.done.debit' : 'inv.done.transfer'),
      state: 'todo',
      meta: x.say(debit ? 'inv.done.debit.meta' : 'inv.done.transfer.meta', {
        total: x.money(total, sub.currency),
      }),
    },
    { label: x.say('inv.done.units'), state: 'todo', meta: x.say('inv.done.units.meta') },
  ]

  return (
    <Journey
      steps={journeySteps(id, 'confirmation', x, flow)}
      ended
      texts={journeyTexts(x)}
      locale={x.l}
    >
      <div className="inv-journey-body inv-measure800 inv-top24">
        <ShellAskPush />
        <div className="iv-illuhead">
          <IllustrationSlot state="resolved" size="md" />
          <h1 className="iv-t-title-2">
            {x.say(mandate ? 'inv.done.title.mandate' : 'inv.done.title')}
          </h1>
          <p>{x.say('inv.done.intro', { fund: fund?.name ?? '' })}</p>
        </div>
        {mandate ? (
          <div className="inv-stack inv-gap8">
            <div className="iv-sign__stamp">
              <Icon name="check-circle" />
              <div>
                <b>{x.say('inv.done.signed.form', at)}</b>
                {x.say(face ? byFace : 'inv.done.by.code')}
              </div>
            </div>
            <div className="iv-sign__stamp">
              <Icon name="check-circle" />
              <div>
                <b>
                  {x.say('inv.done.signed.mandate', {
                    date: x.day(mandate.signedAt),
                    time: x.hour(mandate.signedAt),
                  })}
                </b>
                {x.say('inv.done.by.same')}{' '}
                {x.say('inv.debit.reference', { reference: mandate.reference })}
              </div>
            </div>
          </div>
        ) : (
          <div className="iv-sign__stamp">
            <Icon name="check-circle" />
            <div>
              <b>{x.say('inv.done.signed', at)}</b>
              {x.say(face ? byFace : 'inv.done.by.code')}
            </div>
          </div>
        )}
        <section className="inv-stack inv-gap12" aria-labelledby="h-suite">
          <h2 className="iv-t-headline" id="h-suite">
            {x.say('inv.done.next')}
          </h2>
          <StatusTimeline steps={steps} flat locale={x.l} />
        </section>
        <div className="iv-hstack inv-actions">
          <ButtonLink variant="primary" href={`/souscriptions/${id}`} as={NextLink}>
            {x.say('inv.done.follow')}
          </ButtonLink>
          {form && (
            <NextLink className="iv-attach" href={`/documents/${form.id}`}>
              <Icon name="attach" />
              <span>{x.say('inv.done.form')}</span>
            </NextLink>
          )}
          {mandateDoc && (
            <NextLink className="iv-attach" href={`/documents/${mandateDoc.id}`}>
              <Icon name="attach" />
              <span>{x.say('inv.done.mandate')}</span>
            </NextLink>
          )}
        </div>
        <p className="iv-t-footnote iv-muted inv-flat">
          {[
            form ? x.say('inv.done.filed') : null,
            adviser && sub.channel === 'advised'
              ? x.say('inv.done.adviser', { name: adviser })
              : null,
            x.say('inv.done.mail'),
          ]
            .filter(Boolean)
            .join(' ')}
        </p>
        <AppOffer x={x} />
        <p className="iv-t-caption iv-muted inv-flat">{x.say('inv.risk')}</p>
      </div>
    </Journey>
  )
}
