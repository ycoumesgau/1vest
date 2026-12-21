import { ButtonLink, StatusBanner } from '@1vest/ui'
import NextLink from 'next/link'
import { Catalogue } from '@/components/catalogue'
import { cardOf, openToYou } from '@/lib/catalogue'
import { api, type Fund, holderId } from '@/lib/core'
import { refusedOf } from '@/lib/file-refused'
import { sayer } from '@/lib/text'

/**
 * INV-30 « Souscrire » (D1 `Catalogue`): an advised client is told first that the adviser will
 * approve an order started alone; then the funds open to the session, and every fund on demand
 * (`?vue=tous`), each card opening the fund's page (INV-31). A restricted file (D1 v228
 * `CatalogueRestreinte`) is told first that new subscriptions wait for its update, and its cards
 * only open the fund. A file 1vest refused (D1 suite v23, #1009) reads why instead, its cards
 * opening the fund only too.
 */
export default async function SubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ vue?: string }>
}) {
  const { vue } = await searchParams
  const x = await sayer()
  const holder = await holderId()
  const [catalogue, owner, file] = await Promise.all([
    api.catalogue(),
    holder ? api.holder(holder) : null,
    holder ? api.file(holder) : null,
  ])
  const restricted = file?.status === 'restricted'
  const due = file?.update?.answerBy ?? file?.update?.since
  const adviser = owner?.referent?.name
  // A file 1vest refused (D1 suite v23 `FondsRefuse`, #1009): the banner above the filters,
  // and cards that only open the fund, as for a restricted file.
  const refused = refusedOf(file, owner, x)
  const firm = owner?.adviserFirm?.name
  const female = owner?.person?.civility === 'Mme'
  // Open to the session first, those subscribed through an adviser only after them (D1
  // `Catalogue`), then the rest; each group by name, as `core` sends them.
  const rank = (f: Fund) => (!openToYou(f) ? 2 : f.adviserOnly ? 1 : 0)
  const cards = [...catalogue]
    .sort((a, b) => rank(a) - rank(b))
    .map((f) => cardOf(f, x, Boolean(adviser), restricted || Boolean(refused)))
  return (
    <Catalogue
      cards={cards}
      total={catalogue.length}
      view={vue === 'tous' ? 'all' : 'open'}
      locale={x.l}
      banner={
        refused ? (
          <StatusBanner
            tone="error"
            icon="info"
            role="status"
            wide
            title={refused.title}
            actions={
              <>
                <ButtonLink variant="secondary" size="sm" href={refused.act.href} as={NextLink}>
                  {refused.act.label}
                </ButtonLink>
                {/* D1 suite v66 3 b (#1258): « Écrire à mon conseiller » when she has one. */}
                {refused.write && (
                  <ButtonLink variant="tertiary" size="sm" href={refused.write.href} as={NextLink}>
                    {refused.write.label}
                  </ButtonLink>
                )}
              </>
            }
            locale={x.l}
          >
            {refused.catalogue}
          </StatusBanner>
        ) : restricted ? (
          <StatusBanner
            tone="warning"
            icon="lock"
            wide
            title={x.say('inv.catalogue.restricted.title')}
            actions={
              <ButtonLink href="/profil/dossier/mise-a-jour" size="sm" as={NextLink}>
                {x.say('inv.catalogue.restricted.go')}
              </ButtonLink>
            }
            locale={x.l}
          >
            {x.say('inv.catalogue.restricted.body', { date: due ? x.day(due) : '' })}
          </StatusBanner>
        ) : (
          adviser && (
            <StatusBanner
              icon="person"
              wide
              title={x.say(female ? 'inv.cat.advised.title.f' : 'inv.cat.advised.title')}
              locale={x.l}
            >
              {firm
                ? x.say(female ? 'inv.cat.advised.f' : 'inv.cat.advised', { name: adviser, firm })
                : x.say(female ? 'inv.cat.advised.nofirm.f' : 'inv.cat.advised.nofirm', {
                    name: adviser,
                  })}
            </StatusBanner>
          )
        )
      }
    />
  )
}
