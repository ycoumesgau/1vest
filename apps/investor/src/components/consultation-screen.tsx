import type { MessageKey } from '@1vest/i18n'
import { PageCrumb, PageHead } from '@1vest/portal/client'
import { ContactCard, DemoTag, formatPercent, KeyValue, PageColumns, StatusBanner } from '@1vest/ui'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { ConsultationVote, type VoteTexts } from '@/components/consultation-vote'
import { VOTE_KEYS } from '@/components/consultation-vote-keys'
import { type ConsultationVoter, parisClock, percentOf } from '@/lib/assemblies'
import { ASSEMBLIES } from '@/lib/calendar'
import { api } from '@/lib/core'
import { clockOf, longDay } from '@/lib/dealing'
import { groupId, readGroup } from '@/lib/group'
import { INVESTOR_RELATIONS } from '@/lib/relations'
import type { Texts } from '@/lib/text'
import { sayer } from '@/lib/text'

/** The client's texts: the vote's box, its code, and the kit's words for a choice. */

/** « A et B », « A, B et C ». */
const listOf = (names: string[], x: Texts) =>
  names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')}${x.say('inv.cons.and')}${names.at(-1)}`

/** « Hugues Montclar », « A et B », « A, B et 2 autres » (D1 (suite) v57 7 a). */
const peopleOf = (names: string[], x: Texts) =>
  names.length > 3
    ? x.say('inv.cons.others', { names: names.slice(0, 2).join(', '), count: names.length - 2 })
    : listOf(names, x)

/** « deux résolutions adoptées, une rejetée » (D1 (suite) v57 11). */
function summaryOf(adopted: number, rejected: number, x: Texts) {
  const n = (count: number) =>
    count >= 1 && count <= 10 ? x.say(`inv.cons.n.${count}` as MessageKey) : String(count)
  const one = (count: number) => (count === 1 ? 'one' : 'many')
  if (adopted === 0)
    return x.say(`inv.cons.sum.only.rejected.${one(rejected)}` as MessageKey, {
      count: n(rejected),
    })
  const yes = x.say(`inv.cons.sum.adopted.${one(adopted)}` as MessageKey, { count: n(adopted) })
  if (rejected === 0) return yes
  return `${yes}, ${x.say(`inv.cons.sum.rejected.${one(rejected)}` as MessageKey, { count: n(rejected) })}`
}

/**
 * INV-28 « Consultation des investisseurs » (D1 v269 `Consultation`, v236 `ConsultationVotee` and
 * `ConsultationResultat`, (suite) v57 `ConsultationEtats` and `MConsultation`): what the session
 * reads of one consultation (`GET consultations/{id}`), the banner that says who votes for whom,
 * the resolutions and the vote of each of its entities, the consultation and the weight of the
 * votes beside them.
 */
export async function ConsultationScreen({ id }: { id: string }) {
  const [x, c, group] = await Promise.all([
    sayer(),
    api.consultation(id),
    groupId().then((g) => (g ? readGroup(g) : null)),
  ])
  if (!c) notFound()
  const closed = c.state === 'closed'
  const closes = c.closesAt ? parisClock(c.closesAt) : null
  const closesText = closes
    ? x.say('inv.cons.about.closes.at', {
        date: longDay(closes.day, x),
        time: clockOf(closes.time, x),
      })
    : ''
  const closesInline = closes
    ? x.say('inv.cons.about.closes.at', {
        date: longDay(closes.day, x, false),
        time: clockOf(closes.time, x),
      })
    : ''
  const opened = c.openedAt ?? c.opensOn
  const title = x.say('inv.cons.title')
  const pct = (ppm: number, decimals = 1) =>
    formatPercent(percentOf(ppm), { locale: x.l, decimals })

  const mine = c.voters.filter((v) => v.signatory)
  const voted = (v: ConsultationVoter) => Boolean(v.vote)
  const notConcerned = c.notConcerned.map((n) => n.name)
  const notSaid =
    notConcerned.length === 0
      ? ''
      : x.say(notConcerned.length === 1 ? 'inv.cons.not.one' : 'inv.cons.not.many', {
          names: listOf(notConcerned, x),
        })

  // The banners above the resolutions: who votes for whom, or what was recorded.
  const banners: ReactNode[] = []
  const votedBanner = (v: ConsultationVoter, rest: ConsultationVoter[]) => {
    const vote = v.vote
    if (!vote) return null
    const at = { date: x.day(vote.at), time: x.hour(vote.at) }
    const body = rest.length
      ? x.say(vote.by.me ? 'inv.cons.voted.rest.me' : 'inv.cons.voted.rest.other', {
          ...at,
          name: vote.by.name,
          names: listOf(
            rest.map((r) => r.name),
            x,
          ),
          closes: closesInline,
        })
      : x.say(vote.by.me ? 'inv.cons.voted.me' : 'inv.cons.voted.other', {
          ...at,
          name: vote.by.name,
          closes: closesInline,
        })
    return (
      <StatusBanner
        key={`voted-${v.holderId}`}
        tone="success"
        title={x.say('inv.cons.voted.title', { entity: v.name })}
        wide
        locale={x.l}
      >
        {body}
      </StatusBanner>
    )
  }
  if (closed) {
    const first = c.resolutions[0]?.result
    const adopted = c.resolutions.filter((r) => r.result?.adopted).length
    const missed = c.voters.filter((v) => !voted(v)).map((v) => v.name)
    banners.push(
      <StatusBanner
        key="closed"
        role="note"
        title={x.say('inv.cons.closed.title', {
          date: closes ? x.day(closes.day) : '',
          summary: summaryOf(adopted, c.resolutions.length - adopted, x),
        })}
        wide
        locale={x.l}
      >
        {[
          first ? x.say('inv.cons.closed.body', { share: pct(1_000_000 - first.novote) }) : '',
          missed.length === 1
            ? x.say('inv.cons.closed.missed', { entity: missed[0] ?? '' })
            : missed.length > 1
              ? x.say('inv.cons.closed.missed.many', { names: listOf(missed, x) })
              : '',
        ]
          .filter(Boolean)
          .join(' ')}
      </StatusBanner>,
    )
  } else if (mine.length > 0) {
    const done = mine.filter(voted)
    const rest = mine.filter((v) => !voted(v))
    if (done.length > 0) {
      // The latest recorded first, with the votes still to give (8 b); each one once all are.
      const latest = [...done].sort((a, b) => (b.vote?.at ?? '').localeCompare(a.vote?.at ?? ''))
      if (rest.length > 0) banners.push(votedBanner(latest[0] as ConsultationVoter, rest))
      else for (const v of latest) banners.push(votedBanner(v, []))
    } else {
      const names = mine.map((v) => v.name)
      banners.push(
        <StatusBanner
          key="mine"
          role="note"
          title={
            names.length === 1
              ? x.say('inv.cons.one.title', { entity: names[0] ?? '' })
              : names.length === 2
                ? x.say('inv.cons.many.title.two')
                : x.say('inv.cons.many.title', { count: names.length })
          }
          wide
          locale={x.l}
        >
          {[
            names.length === 1
              ? x.say('inv.cons.one.body')
              : names.length === 2
                ? x.say('inv.cons.many.body.two', { a: names[0] ?? '', b: names[1] ?? '' })
                : x.say('inv.cons.many.body', { names: listOf(names, x) }),
            notSaid,
          ]
            .filter(Boolean)
            .join(' ')}
        </StatusBanner>,
      )
    }
  }
  // The entities the session reads but does not sign for (7 a, 7 c; 10 a once voted).
  if (!closed)
    for (const v of c.voters.filter((v) => !v.signatory)) {
      if (v.vote) {
        banners.push(votedBanner(v, []))
        continue
      }
      if (v.signatories.length > 0) {
        banners.push(
          <StatusBanner
            key={`reader-${v.holderId}`}
            role="note"
            title={x.say('inv.cons.reader.title', { entity: v.name })}
            wide
            locale={x.l}
          >
            {x.say('inv.cons.reader.body', {
              entity: v.name,
              names: peopleOf(
                v.signatories.map((s) => s.name),
                x,
              ),
            })}
          </StatusBanner>,
        )
        continue
      }
      const admin = v.teamAdmins[0]
      banners.push(
        <StatusBanner
          key={`nobody-${v.holderId}`}
          tone="warning"
          role="note"
          title={x.say('inv.cons.nobody.title', { entity: v.name })}
          wide
          locale={x.l}
        >
          {!admin ? (
            x.say('inv.cons.nobody.none')
          ) : admin.me ? (
            <>
              {x.say('inv.cons.nobody.admin.before', { admin: admin.name })}
              <NextLink className="iv-link" href="/equipe">
                {x.say('inv.cons.nobody.admin.link')}
              </NextLink>
              {x.say('inv.cons.nobody.admin.after')}
            </>
          ) : (
            x.say('inv.cons.nobody.other', { admin: admin.name })
          )}
        </StatusBanner>,
      )
    }

  const docLink = (docId: string, key: MessageKey, className = 'iv-link iv-nowrap') => (
    <NextLink className={className} href={`/documents/${docId}`}>
      {x.say(key)}
    </NextLink>
  )
  const majority = c.resolutions[0]?.majority ?? 'simple'
  const texts: VoteTexts = Object.fromEntries(VOTE_KEYS.map((k) => [k, x.say(k)]))

  const main = (
    <ConsultationVote
      consultationId={c.id}
      closed={closed}
      titled={mine.length > 1}
      rule={
        closed
          ? `${x.say(`inv.cons.rule.${majority}` as MessageKey)}${c.example ? ` ${x.say('inv.cons.rule.example')}` : ''}`
          : undefined
      }
      resolutions={c.resolutions.map((r) => ({
        id: r.id,
        rank: r.rank,
        title: r.title,
        text: (
          <>
            {r.text}
            {r.textDocument && <> {docLink(r.textDocument.id, 'inv.cons.read')}</>}
          </>
        ),
        tally: r.result
          ? {
              for: percentOf(r.result.for),
              against: percentOf(r.result.against),
              abstain: percentOf(r.result.abstain),
              novote: percentOf(r.result.novote),
              adopted: r.result.adopted,
            }
          : null,
      }))}
      voters={c.voters.map((v) => ({
        holderId: v.holderId,
        name: v.name,
        weight: percentOf(v.weightPpm),
        canVote: v.canVote,
        cast: v.vote
          ? {
              choices: Object.fromEntries(
                c.resolutions.flatMap((r) => {
                  const choice = r.choices[v.holderId]
                  return choice ? [[r.id, choice]] : []
                }),
              ),
              by: v.vote.by.name,
              date: x.day(v.vote.at),
              time: x.hour(v.vote.at),
            }
          : null,
      }))}
      texts={texts}
      locale={x.l}
    />
  )

  const mark = (text: string) => <span className="iv-mark">{text}</span>
  const about = (
    <section className="iv-box inv-stack inv-gap12" aria-labelledby="h-cons">
      <h2 className="iv-t-headline" id="h-cons">
        {x.say('inv.cons.about')}
      </h2>
      <KeyValue
        stacked
        items={[
          { key: 'fund', label: x.say('inv.cons.about.fund'), value: c.fund.name },
          ...(opened
            ? [{ key: 'opened', label: x.say('inv.cons.about.opened'), value: longDay(opened, x) }]
            : []),
          ...(closes
            ? [
                {
                  key: 'closes',
                  label: x.say('inv.cons.about.closes'),
                  value: (
                    <>
                      {closesText}
                      {mark(x.say('inv.cons.about.paris'))}
                    </>
                  ),
                },
              ]
            : []),
          {
            key: 'result',
            label: x.say('inv.cons.about.result'),
            value:
              closed && closes
                ? x.say('inv.cons.about.result.at', {
                    date: x.day(closes.day),
                    time: x.hour(c.closesAt as string),
                  })
                : x.say('inv.cons.about.result.later'),
          },
        ]}
      />
      {c.letter && (
        <p className="inv-flush">
          {docLink(c.letter.id, 'inv.cons.about.letter', 'iv-link iv-t-subhead')}
        </p>
      )}
    </section>
  )

  const signer = (v: ConsultationVoter) => {
    if (v.vote)
      return (
        <>
          {v.vote.by.name}
          {mark(
            x.say('inv.cons.weight.voted', { date: x.day(v.vote.at), time: x.hour(v.vote.at) }),
          )}
        </>
      )
    if (v.signatories.length === 0) return x.say('inv.cons.weight.nobody')
    const me = v.signatories.some((s) => s.me)
    return (
      <>
        {peopleOf(
          v.signatories.map((s) => s.name),
          x,
        )}
        {closed
          ? mark(x.say('inv.cons.weight.missed'))
          : me
            ? mark(x.say('inv.cons.weight.you'))
            : mark(x.say('inv.cons.weight.pending'))}
      </>
    )
  }
  const weight =
    c.voters.length > 0 ? (
      <section className="iv-box inv-stack inv-gap12" aria-labelledby="h-poids">
        <h2 className="iv-t-headline" id="h-poids">
          {x.say(c.voters.length > 1 ? 'inv.cons.weight.many' : 'inv.cons.weight.one')}
        </h2>
        <KeyValue
          stacked
          items={c.voters.flatMap((v, i) => [
            { key: `${v.holderId}-e`, label: x.say('inv.cons.weight.entity'), value: v.name },
            {
              key: `${v.holderId}-c`,
              label: x.say('inv.cons.weight.commitment'),
              value: <span className="iv-tnum">{x.money(v.commitmentAmount)}</span>,
            },
            {
              key: `${v.holderId}-w`,
              label: x.say('inv.cons.weight.weight'),
              value: (
                <span className="iv-tnum">
                  {pct(v.weightPpm, 2)}
                  {mark(
                    [
                      i === 0 ? x.say('inv.cons.weight.mark') : '',
                      c.example ? x.say('inv.cons.weight.example') : '',
                    ]
                      .filter(Boolean)
                      .join(' '),
                  )}
                </span>
              ),
            },
            { key: `${v.holderId}-s`, label: x.say('inv.cons.weight.signer'), value: signer(v) },
          ])}
        />
      </section>
    ) : null

  const contact = group?.contact
  const side = (
    <div className="inv-stack inv-gap24">
      {about}
      {weight}
      <div className="inv-wide-only">
        <ContactCard
          contact={
            contact
              ? {
                  name: contact.name,
                  role: contact.position || x.say('inv.group.contact.role'),
                  email: contact.email,
                  phone: contact.phone ?? '',
                  tel: contact.phone ? `+33${contact.phone.replace(/\D/g, '').slice(1)}` : '',
                }
              : {
                  name: x.say('inv.ir.name'),
                  role: x.say('inv.ir.role'),
                  email: INVESTOR_RELATIONS.email,
                  phone: INVESTOR_RELATIONS.phone,
                  tel: INVESTOR_RELATIONS.tel,
                }
          }
          locale={x.l}
        />
      </div>
    </div>
  )

  return (
    <div className="inv-page inv-vote">
      <PageHead
        title={title}
        phone={x.say('inv.cons.phone')}
        back={{ href: ASSEMBLIES, label: x.say('inv.vote.tab') }}
      />
      <PageCrumb
        items={[
          { label: x.say('inv.ev.crumb.commitments'), href: '/engagements' },
          { label: x.say('inv.vote.tab'), href: ASSEMBLIES },
        ]}
        current={title}
      />
      {/* On a phone the bar says « Consultation », the page its full title (MConsultation 6 a). */}
      <h2 className="iv-t-title-3 inv-phone-only inv-vote__phonetitle">{title}</h2>
      <p className="inv-vote__fundline">
        <span className="iv-t-subhead iv-muted">
          {x.say('inv.cons.sub', {
            fund: c.fund.name,
            from: opened ? x.day(opened) : '',
            to: closes ? x.day(closes.day) : '',
          })}
        </span>
        {c.example && <DemoTag locale={x.l} />}
      </p>
      {banners}
      <PageColumns sideWidth="320px" stay main={main} side={side} />
      <p className="iv-t-caption iv-muted">{x.say('inv.risk')}</p>
    </div>
  )
}
