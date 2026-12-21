import { Badge, Disclosure, Disclosures, Icon, RequestThread } from '@1vest/ui'
import { bo, type InvestorFile } from '../../../../../lib/core'
import {
  emailedBadge,
  emailedState,
  type Gender,
  gestureOn,
  originOf,
  sentKey,
} from '../../../../../lib/emailed'
import {
  addresseeOf,
  answerOf,
  authorOf,
  badgeOf,
  endedKey,
  type People,
  type RequestThreadRead,
  senderOf,
  waits,
} from '../../../../../lib/requests'
import { short, type Words } from '../../../../../lib/say'
import { advisers, staff } from '../../../../../lib/subjects'
import { RequestFoot } from '../../../_parts/emailed'
import { StayLink } from '../../../_parts/refusal'
import { ThreadMessages } from '../../../souscriptions/[id]/tabs'

/**
 * BO-41 « Demandes » (D3 v209 `BO-21-email-etats`, state 6): the file's requests as BO-21 shows
 * an order's, those waiting first, newest first, then those ended, folded. The middle office
 * comes here by its task and acts only on the requests; the pieces, the points and the decision
 * stay compliance's. A piece attached goes to « Pièces », « À contrôler ».
 */
export async function FileRequests({
  file,
  holder,
  gender,
  advised,
  query,
  tab,
  w,
}: {
  file: InvestorFile
  holder: string
  gender: Gender
  /** The holder has an adviser, who reads what is answered for her (her order's). */
  advised: boolean
  query: Record<string, string | string[] | undefined>
  tab: string
  w: Words
}) {
  const { say, locale } = w
  const reads = await Promise.all(file.requests.map((r) => bo.request(r.id)))
  const threads = reads.filter((r): r is RequestThreadRead => r !== null)
  const missing = threads.length < file.requests.length
  const [team, partners] = await Promise.all([staff(), advisers()])
  const people: People = {
    me: w.me ? { id: w.me.user.id, name: w.me.user.displayName } : null,
    holder,
    adviser: { id: null, name: null, firm: null },
    advisers: partners,
    staff: team,
  }
  const staffName = (id: string | null | undefined) =>
    (id ? short(team.get(id)?.name) : '') || say('bo.owner.middle_office')
  const me = w.me?.user.id
  const answers = (w.me?.staffRoles ?? []).includes('middle_office')
  const docs = threads.some((r) => r.messages.some((m) => m.documentIds.length > 0))
    ? ((await bo.holderDocuments(file.holderId)) ?? [])
    : []
  const view = (r: RequestThreadRead) => {
    const { to, line } = addresseeOf(r, people, say)
    const sent = say(sentKey(r), {
      by: senderOf(r, people, say),
      date: w.date(r.createdAt),
      time: w.time(r.createdAt),
      due: w.date(r.dueOn ?? null),
    })
    const ask = r.messages[0]
    const badge = emailedState(r) === 'emailed' ? emailedBadge(gender) : badgeOf(r)
    const answer = answerOf(r)
    return {
      r,
      meta: `${line} ${sent}`,
      status: { tone: badge.tone, label: say(badge.key) },
      ended: say(endedKey(r), {
        date: w.date(r.closedAt),
        time: w.time(r.closedAt),
        by: answer ? authorOf(answer, people, say) : to,
      }),
      messages: r.messages.map((m) => ({
        id: m.id,
        who: authorOf(m, people, say, m === ask),
        time: say('bo.req.msg.at', { date: w.date(m.createdAt), time: w.time(m.createdAt) }),
        dateTime: m.createdAt,
        mine: m.authorUserId === me,
        body: m.body,
        // The pieces by their names; their verdicts are « Pièces »' (compliance's).
        attachments: m.documentIds.flatMap((id) => {
          const doc = docs.find((d) => d.id === id)
          const origin = originOf(doc, w)
          return doc
            ? [
                {
                  name: doc.title,
                  href: `/piece/${encodeURIComponent(id)}`,
                  ...(origin ? { origin } : {}),
                },
              ]
            : []
        }),
      })),
    }
  }
  const byNewest = (a: RequestThreadRead, b: RequestThreadRead) =>
    b.createdAt.localeCompare(a.createdAt)
  const open = threads.filter(waits).sort(byNewest).map(view)
  const ended = threads
    .filter((r) => !waits(r))
    .sort(byNewest)
    .map(view)
  return (
    <div className="bo-stack">
      {file.requests.length === 0 && (
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.file.req.none')}</span>
        </p>
      )}
      {missing && (
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.file.req.unavailable')}</span>
        </p>
      )}
      {open.map((v) => (
        <RequestThread
          key={v.r.id}
          id={`bo21q-${v.r.id}`}
          title={v.r.subject}
          meta={v.meta}
          status={v.status}
          messages={v.messages}
          linkAs={StayLink}
          locale={locale}
        >
          <RequestFoot
            r={v.r}
            holder={holder}
            gender={gender}
            advised={advised}
            canAnswer={answers}
            gesture={gestureOn(query, v.r.id)}
            tab={tab}
            staffName={staffName}
            w={w}
          />
        </RequestThread>
      ))}
      {ended.length > 0 && (
        <div className="bo-qclosed">
          <h2 className="bo-qclosed__title">
            {say('bo.req.ended.title')}
            <small>
              {say(ended.length === 1 ? 'bo.req.ended.sub.one' : 'bo.req.ended.sub', {
                n: ended.length,
              })}
            </small>
          </h2>
          <Disclosures>
            {ended.map((v) => (
              <Disclosure
                key={v.r.id}
                summary={
                  <>
                    {v.r.subject}
                    <span className="bo-sub">{v.ended}</span>
                  </>
                }
                meta={<Badge tone={v.status.tone}>{v.status.label}</Badge>}
              >
                <div className="bo-qbody">
                  <p className="iv-thread__meta">{v.meta}</p>
                  <ThreadMessages messages={v.messages} locale={locale} />
                </div>
              </Disclosure>
            ))}
          </Disclosures>
        </div>
      )}
    </div>
  )
}
