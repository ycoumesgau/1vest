import type { MessageKey } from '@1vest/i18n'
import { AdviserCard, Icon } from '@1vest/ui'
import NextLink from 'next/link'
import { AssistedBranch } from '@/components/assisted-branch'
import { requestContact } from '@/components/contact-actions'
import { Journey } from '@/components/journey'
import { BRANCH_CASES, type BranchCase } from '@/lib/branch'
import { contactTexts } from '@/lib/contact'
import { journeySteps, journeyTexts, savedAt } from '@/lib/journey'
import { masked, maskedPhone } from '@/lib/mask'
import { loadOrder } from '@/lib/order'
import { sayer } from '@/lib/text'

/**
 * INV-51 « Ce n'est pas votre situation ? » (D1 v209 `BrancheAssistee`, v212
 * `BrancheAssisteeDirect`), from « Qui investit ? » of the fund step: the situations the model
 * holds, each ending on « Cette situation est prévue » and a contact request for that case. The
 * order stays as it is; « Continuer » waits, as the frames draw it.
 */
export default async function AutreSituation({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ cas?: string }>
}) {
  const [{ id }, { cas }] = await Promise.all([params, searchParams])
  const x = await sayer()
  const { sub, owner, file, flow } = await loadOrder(id, { journey: true })
  const say = (key: string) => x.say(key as MessageKey)
  const civility =
    (file?.blocks.find((b) => b.kind === 'identity')?.data?.civility as string | undefined) ??
    owner?.person?.civility
  const g = civility === 'Mme' ? 'f' : 'm'
  const phone =
    (file?.blocks.find((b) => b.kind === 'contact')?.data?.phone as string | undefined) ??
    owner?.person?.phone ??
    null
  // An advised client reads her adviser beside the request (`BrancheAssistee`); a direct one,
  // our team only (`BrancheAssisteeDirect`).
  const adviser = sub.adviser?.name ?? owner?.referent?.name
  const firm = sub.firm?.name ?? owner?.adviserFirm?.name
  const advised = Boolean(adviser && firm)
  const city = owner?.adviserFirm?.city
  const steps = journeySteps(id, 'fonds', x, flow)
  const back = `/souscrire/${id}/fonds`
  const initial = (BRANCH_CASES as readonly string[]).includes(cas ?? '')
    ? (cas as BranchCase)
    : 'alone'
  return (
    <Journey
      steps={steps}
      saved={savedAt(sub, x)}
      next={{ href: back, blocked: true }}
      texts={journeyTexts(x)}
      locale={x.l}
    >
      <div className="inv-journey-body inv-branch">
        <div className="inv-branch-head">
          <NextLink className="iv-link iv-link--back" href={back}>
            <Icon name="chevron-left" />
            {/* The step's own name: « Fonds, part… » on the advised path (D1 v212
                `BrancheAssistee`), the rail's name on the direct one (`BrancheAssisteeDirect`). */}
            {x.say(sub.channel === 'direct' ? 'inv.journey.step.fonds' : 'inv.fund.title')}
          </NextLink>
          <h1 className="iv-journey__title">{x.say('inv.assist.title')}</h1>
        </div>
        {owner && (
          <AssistedBranch
            cases={BRANCH_CASES.map((c) => ({
              value: c,
              label: say(`inv.assist.case.${c}`),
              description: say(`inv.assist.case.${c}.desc`),
            }))}
            initial={initial}
            email={owner.person?.email ? masked(owner.person.email) : ''}
            phone={phone ? maskedPhone(phone) || null : null}
            open={owner.contactRequest ?? null}
            ask={requestContact.bind(null, owner.id)}
            back={{ href: back, label: x.say('inv.assist.back') }}
            adviser={
              advised ? (
                <AdviserCard
                  name={adviser as string}
                  title={
                    city ? x.say('inv.adviser.title.city', { city }) : x.say('inv.adviser.title')
                  }
                  firm={firm as string}
                  color={
                    firm === owner?.adviserFirm?.name
                      ? (owner?.adviserFirm?.color ?? undefined)
                      : undefined
                  }
                  locale={x.l}
                />
              ) : undefined
            }
            texts={{
              question: x.say('inv.assist.question'),
              own: { title: x.say('inv.assist.own'), body: say(`inv.assist.own.body.${g}`) },
              contact: {
                lead: say(`inv.assist.planned.${advised ? 'advised' : 'direct'}`),
                ...contactTexts(x, g),
                placeholder: x.say('inv.assist.placeholder'),
                caption: say(`inv.assist.caption.${advised ? 'advised' : 'direct'}`),
              },
            }}
            locale={x.l}
          />
        )}
      </div>
    </Journey>
  )
}
