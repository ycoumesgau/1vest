import { Badge, ButtonLink, List, ListItem } from '@1vest/ui'
import NextLink from 'next/link'
import { changedWords, companyHref, type MyCompany } from '@/lib/company-file'
import type { Texts } from '@/lib/text'

/**
 * Where a firm's company appears once its file is sent to its representative (D1 (suite) v64 1):
 * the home's line in « Ce qui est attendu de vous » (1 a, 2 d, 5 a), gone once he has signed or
 * confirmed, and the profile's « Vos sociétés » (1 b), one row a company, absent without one.
 */

const OFFICES = ['president', 'chief_executive', 'manager'] as const
type Office = (typeof OFFICES)[number]
const officeOf = (c: MyCompany): Office | null => OFFICES.find((o) => o === c.office) ?? null

/** The words of his function: the register's office (« au titre de la présidence »), else his role. */
const titleOf = (c: MyCompany, x: Texts) => {
  const office = officeOf(c)
  return office ? x.say(`inv.cf.title.${office}`) : x.say(`inv.cf.title.${c.role}`)
}

/** « vous en avez la présidence » (1 b), else his role. */
const roleOf = (c: MyCompany, x: Texts) => {
  const office = officeOf(c)
  return office ? x.say(`inv.cf.profile.office.${office}`) : x.say(`inv.cf.profile.role.${c.role}`)
}

/**
 * The meta of a company's order to sign (4 c): « 1vest Capital Europe 3 · préparée par
 * Julien Abadie le 18/12/2026 · au titre de la présidence »; the fund and his function alone when
 * the timeline names no one.
 */
export function companyOrderMeta(
  c: MyCompany,
  fund: string,
  by: { actorName?: string | null; occurredAt: string } | null | undefined,
  x: Texts,
) {
  return by?.actorName
    ? x.say('inv.cf.home.order.meta', {
        fund,
        name: by.actorName,
        date: x.day(by.occurredAt),
        title: titleOf(c, x),
      })
    : x.say('inv.cf.home.order.meta.short', { fund, title: titleOf(c, x) })
}

/** The home's lines: a company that waits on him, one line and one button each. */
export function companyHomeLines(companies: MyCompany[], x: Texts) {
  return companies.flatMap((c) => {
    const href = companyHref(c.holderId)
    const adviser = c.preparedBy ?? ''
    const title = titleOf(c, x)
    const last = c.changed.at(-1)
    if (c.state === 'to_sign')
      return [
        <ListItem
          key={`company-${c.holderId}`}
          icon="entity"
          title={x.say('inv.cf.home.sign', { company: c.name })}
          meta={x.say('inv.cf.home.sign.meta', {
            adviser,
            date: c.sentAt ? x.day(c.sentAt) : '',
            title,
          })}
          trail={
            <ButtonLink size="sm" href={href} as={NextLink}>
              {x.say('inv.cf.home.open')}
            </ButtonLink>
          }
        />,
      ]
    // Answered without a change (D1 (suite) v70 3 c): « Confirmer le dossier de … ».
    if (c.state === 'correction' && !c.corrected && c.answered)
      return [
        <ListItem
          key={`company-${c.holderId}`}
          icon="entity"
          title={x.say('inv.cf.home.answered', { company: c.name })}
          meta={x.say(
            c.answered.blocks > 1 ? 'inv.cf.home.answered.meta.n' : 'inv.cf.home.answered.meta',
            {
              who: c.answered.onevest ? x.say('inv.cf.onevest') : c.answered.by,
              date: x.day(c.answered.at),
              n: c.answered.blocks,
            },
          )}
          trail={
            <ButtonLink size="sm" href={href} as={NextLink}>
              {x.say('inv.cf.home.open')}
            </ButtonLink>
          }
        />,
      ]
    if (c.state === 'correction')
      return [
        <ListItem
          key={`company-${c.holderId}`}
          icon="entity"
          title={x.say('inv.cf.home.correction', { company: c.name })}
          meta={x.say('inv.cf.home.correction.meta', { adviser: last?.by || adviser, title })}
          trail={
            <ButtonLink size="sm" href={href} as={NextLink}>
              {x.say('inv.cf.home.open')}
            </ButtonLink>
          }
        />,
      ]
    if (c.state === 'update')
      return [
        <ListItem
          key={`company-${c.holderId}`}
          icon="entity"
          title={x.say('inv.cf.home.update', { company: c.name })}
          meta={x.say('inv.cf.home.update.meta', {
            what: changedWords(c, x),
            adviser: last?.by || adviser,
            date: last ? x.day(last.at) : '',
            title,
          })}
          trail={
            <ButtonLink size="sm" href={href} as={NextLink}>
              {x.say('inv.cf.home.see_update')}
            </ButtonLink>
          }
        />,
      ]
    return []
  })
}

const TONE: Record<MyCompany['state'], 'warning' | 'info' | 'success'> = {
  to_sign: 'warning',
  correction: 'warning',
  update: 'warning',
  in_review: 'info',
  up_to_date: 'success',
}

/** The badge's state: a block answered without a change keeps « À confirmer et signer » (3 c). */
const shownState = (c: MyCompany): MyCompany['state'] =>
  c.state === 'correction' && !c.corrected && c.answered ? 'to_sign' : c.state

/**
 * The profile's line of a company (D1 (suite) v64 1 b, v70 1 a to 2 a): who acted last and what
 * is left, by its state.
 */
export function profileMeta(c: MyCompany, x: Texts) {
  const line = metaLine(c, x)
  // A value passed on to 1vest (2 a), whatever the line: « · 1 valeur en vérification chez 1vest ».
  return c.checking
    ? `${line} · ${x.say(c.checking > 1 ? 'inv.cf.profile.checking.n' : 'inv.cf.profile.checking', { n: c.checking })}`
    : line
}

function metaLine(c: MyCompany, x: Texts) {
  const state = shownState(c)
  const last = c.changed.at(-1)
  if (state === 'up_to_date' && c.approvedAt)
    return x.say('inv.cf.profile.meta.approved', { date: x.day(c.approvedAt) })
  if (state === 'in_review' && c.signedAt)
    return x.say(c.updated ? 'inv.cf.profile.meta.review.update' : 'inv.cf.profile.meta.review', {
      date: x.day(c.signedAt),
    })
  if (state === 'correction' && c.corrected)
    return x.say(
      c.corrected.blocks > 1 ? 'inv.cf.profile.meta.corrected.n' : 'inv.cf.profile.meta.corrected',
      {
        adviser: c.corrected.by || x.say('inv.cf.onevest'),
        date: x.day(c.corrected.at),
        n: c.corrected.blocks,
      },
    )
  if (state === 'update' && last)
    return x.say('inv.cf.profile.meta.update', {
      what: changedWords(c, x),
      adviser: last.by || (c.preparedBy ?? ''),
      date: x.day(last.at),
      role: roleOf(c, x),
    })
  // Answered without a change (3 c): the home's words.
  if (c.answered && !c.corrected)
    return x.say(
      c.answered.blocks > 1 ? 'inv.cf.home.answered.meta.n' : 'inv.cf.home.answered.meta',
      {
        who: c.answered.onevest ? x.say('inv.cf.onevest') : c.answered.by,
        date: x.day(c.answered.at),
        n: c.answered.blocks,
      },
    )
  return x.say('inv.cf.profile.meta', {
    adviser: c.preparedBy ?? '',
    date: c.sentAt ? x.day(c.sentAt) : '',
    role: roleOf(c, x),
  })
}

/** « Vos sociétés » (1 b), above « Votre espace »: none without a company. */
export function CompaniesSection({
  companies,
  x,
  where,
}: {
  companies: MyCompany[]
  x: Texts
  /** The profile draws it twice, one shown by width (`MProfil`): each its own heading's id. */
  where: 'wide' | 'narrow'
}) {
  if (companies.length === 0) return null
  return (
    <section
      className={`inv-stack inv-gap12 inv-${where}-only`}
      aria-labelledby={`h-companies-${where}`}
    >
      <h2 className="iv-t-title-3 inv-flat" id={`h-companies-${where}`}>
        {x.say('inv.cf.profile.title')}
      </h2>
      <List>
        {companies.map((c) => (
          <ListItem
            key={c.holderId}
            icon="entity"
            href={companyHref(c.holderId)}
            linkAs={NextLink}
            title={
              <>
                {c.name}{' '}
                <Badge tone={TONE[shownState(c)]}>{x.say(`inv.cf.profile.${shownState(c)}`)}</Badge>
              </>
            }
            meta={profileMeta(c, x)}
          />
        ))}
      </List>
    </section>
  )
}
