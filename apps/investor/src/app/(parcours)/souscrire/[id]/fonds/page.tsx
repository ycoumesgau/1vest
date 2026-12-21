import { IllustrationSlot, KeyFacts, Mark } from '@1vest/ui'
import NextLink from 'next/link'
import { Journey } from '@/components/journey'
import { KidPanel, type PanelDoc } from '@/components/kid-panel'
import { KID_CUE } from '@/lib/cues'
import { titleOf, typeOf } from '@/lib/documents'
import { classLine, factsOf, kindOf } from '@/lib/facts'
import { journeySteps, journeyTexts, nextOf, savedAt } from '@/lib/journey'
import { loadOrder } from '@/lib/order'
import { pagesOf } from '@/lib/pdf'
import { sayer } from '@/lib/text'
import { openKid } from '../actions'

/** INV-51 « Fonds, part et informations clés » (D1 `FondsPart`). */
export default async function Fonds({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const x = await sayer()
  const { sub, fund, shareClass, prepared, flow } = await loadOrder(id, {
    journey: true,
    entry: true,
  })
  const docs = (fund?.documents ?? []).filter(
    (d) =>
      (d.category === 'kid' && (!d.shareClassId || d.shareClassId === sub.shareClassId)) ||
      d.category === 'regulation',
  )
  const kid = docs.find((d) => d.category === 'kid')
  const rules = docs.find((d) => d.category === 'regulation')
  const month = (at: string | null) =>
    at
      ? new Intl.DateTimeFormat(x.l === 'en' ? 'en-GB' : 'fr-FR', {
          month: 'long',
          year: 'numeric',
        }).format(new Date(at))
      : null
  const shown: PanelDoc[] = await Promise.all(
    [kid, rules]
      .filter((d) => d !== undefined)
      .map(async (d) => {
        const pages = await pagesOf(d.id)
        const isKid = d.category === 'kid'
        const version = month(d.publishedAt)
        const title =
          isKid && shareClass ? x.say('inv.kid.class', { code: shareClass.code }) : titleOf(d, x)
        return {
          id: d.id,
          title,
          type: typeOf(d),
          kid: isKid,
          version: d.publishedAt ?? d.id,
          pages,
          meta:
            [
              version,
              isKid && sub.kidOpenedAt
                ? x.say('inv.kid.opened', {
                    date: x.day(sub.kidOpenedAt),
                    time: x.hour(sub.kidOpenedAt),
                  })
                : null,
            ]
              .filter(Boolean)
              .join(' · ') || typeOf(d),
          viewerMeta: [
            version && x.say('inv.doc.version', { version }),
            typeOf(d),
            pages ? x.say('inv.doc.pages', { n: pages }) : null,
          ]
            .filter(Boolean)
            .join(' · '),
        }
      }),
  )
  const opened = Boolean(sub.kidOpenedAt)
  const facts = factsOf(fund, shareClass, x)
  return (
    <Journey
      steps={journeySteps(id, 'fonds', x, flow)}
      saved={savedAt(sub, x)}
      next={{
        href: nextOf(id, 'fonds', flow),
        blocked: !opened,
        cue: { name: KID_CUE, reason: x.say('inv.fund.cue.kid') },
      }}
      texts={journeyTexts(x)}
      locale={x.l}
    >
      <div className="inv-journey-body inv-top">
        <div className="iv-illuhead inv-grow">
          <IllustrationSlot state="resolved" size="md" />
          <h1 className="iv-t-title-2">{x.say('inv.fund.title')}</h1>
          <p>{x.say(prepared ? 'inv.fund.intro.advised' : 'inv.fund.intro')}</p>
        </div>
        <div className="inv-cols">
          <div className="inv-journey-body">
            <section className="inv-stack inv-gap6" aria-labelledby="h-qui">
              <h2 className="iv-t-headline" id="h-qui">
                {x.say('inv.fund.who')}
              </h2>
              <p className="iv-t-body">{x.say('inv.fund.who.alone')}</p>
              <p className="inv-flat">
                <NextLink
                  className="iv-link iv-t-subhead"
                  href={`/souscrire/${id}/fonds/autre-situation`}
                >
                  {x.say('inv.assist.link')}
                </NextLink>
              </p>
            </section>
            {fund && (
              <section className="inv-stack inv-gap8" aria-labelledby="h-fonds">
                <h2 className="iv-t-headline" id="h-fonds">
                  {x.say('inv.fund.fund')}
                </h2>
                <div className="iv-box inv-stack inv-gap4">
                  <span className="iv-t-subhead">
                    <b>{fund.name}</b>
                  </span>
                  <span className="iv-t-footnote iv-muted">{kindOf(fund, x)}</span>
                  {prepared && (
                    <Mark
                      icon="person"
                      text={x.say('inv.fund.chosen', {
                        name: prepared.name,
                        date: x.day(prepared.at),
                      })}
                    />
                  )}
                </div>
              </section>
            )}
            {shareClass && (
              <section className="inv-stack inv-gap8" aria-labelledby="h-part">
                <h2 className="iv-t-headline" id="h-part">
                  {x.say('inv.fund.class')}
                </h2>
                <div className="iv-box inv-stack inv-gap4">
                  <span className="iv-t-subhead">
                    <b>{x.say('inv.order.class', { code: shareClass.code })}</b>
                  </span>
                  {shareClass.isin && (
                    <span className="iv-t-footnote iv-muted">{shareClass.isin}</span>
                  )}
                  {classLine(shareClass, x) && (
                    <span className="iv-t-footnote iv-muted">{classLine(shareClass, x)}</span>
                  )}
                  <span className="iv-t-footnote iv-muted">{x.say('inv.fund.class.yours')}</span>
                </div>
                {(fund?.reservedClasses ?? 0) > 0 && (
                  <p className="iv-t-footnote iv-muted">{x.say('inv.fund.class.others')}</p>
                )}
              </section>
            )}
            <section className="inv-stack inv-gap6" aria-labelledby="h-mode">
              <h2 className="iv-t-headline" id="h-mode">
                {x.say('inv.fund.holding')}
              </h2>
              <p className="iv-t-subhead">
                {x.say(
                  sub.holdingForm === 'administered_registered'
                    ? 'inv.fund.holding.administered'
                    : 'inv.fund.holding.pure',
                )}
              </p>
            </section>
          </div>
          <KidPanel
            docs={shown}
            opened={opened}
            openedAt={
              sub.kidOpenedAt
                ? {
                    date: x.day(sub.kidOpenedAt),
                    time: x.hour(sub.kidOpenedAt),
                    version: month(kid?.publishedAt ?? null) ?? sub.kidOpenedVersion ?? '',
                  }
                : undefined
            }
            open={openKid.bind(null, id)}
            facts={facts.length > 0 ? <KeyFacts facts={facts} /> : null}
            texts={{
              title: x.say('inv.kid.title'),
              read: x.say('inv.kid.read'),
              toRead: x.say('inv.kid.toread'),
              open: x.say('inv.kid.open'),
              given: x.say(prepared ? 'inv.kid.given' : 'inv.kid.here'),
              missing: x.say('inv.kid.missing'),
              failed: x.say('inv.kid.failed'),
              risk: x.say('inv.risk'),
            }}
            locale={x.l}
          />
        </div>
      </div>
    </Journey>
  )
}
