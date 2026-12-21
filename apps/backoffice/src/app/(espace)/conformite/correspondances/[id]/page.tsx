import { DemoTag, type HitRow, Icon, IllustrationSlot, ScreeningHit, TextArea } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { allSubscriptions, bo, holderName, holderOf } from '../../../../../lib/core'
import { hitDecider } from '../../../../../lib/holders'
import { short, words } from '../../../../../lib/say'
import { hitSource } from '../../../../../lib/screening'
import { ENDED } from '../../../../../lib/states'
import { Outcome, one, Page, type Query } from '../../../_parts/frame'
import { hitAction } from '../../../actions'

export const dynamic = 'force-dynamic'

/** Letters only, without accents or case: « Étienne ROUVIER » and « Etienne Rouvier » agree. */
const plain = (text: string | null | undefined) =>
  (text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z]/gi, '')
    .toLowerCase()

/** Same once plain, close when one holds the other, else different. */
function matchOf(a: string, b: string): HitRow['match'] {
  const x = plain(a)
  const y = plain(b)
  if (x && x === y) return 'same'
  if (x && y && (x.includes(y) || y.includes(x))) return 'close'
  return 'differs'
}

/**
 * BO-43, a possible match of the screening (D3 v92, `BO-43-correspondance`, `-confirmee`): the
 * person beside the list entry, field by field; « Écarter (faux positif) » and « Confirmer », of
 * the same weight, with a required reason. The match is on S-A's client (Q26).
 */
export default async function HitReview({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Query
}) {
  const { id } = await params
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  const fileId = one(query.dossier)
  const [hit, file, timeline] = await Promise.all([
    bo.hit(id),
    fileId ? bo.file(fileId) : null,
    fileId ? bo.fileTimeline(fileId) : null,
  ])
  const line = file?.screening?.find((h) => h.hitId === id)
  if (!hit && !line) notFound()
  const holder = file ? await holderOf(file.holderId) : null
  const person = holderName(holder)
  const identity = (file?.blocks.find((b) => b.kind === 'identity')?.data ?? {}) as Record<
    string,
    unknown
  >
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  const nationality = ((identity.nationalities ?? []) as string[])[0]
  const region = (code: string | null | undefined) => {
    if (!code) return ''
    try {
      return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code
    } catch {
      return code
    }
  }
  const decision = hit?.decision ?? line?.decision ?? 'pending'
  const name = hit?.name ?? line?.name ?? ''
  const score = Math.round((hit?.scoreBp ?? line?.scoreBp ?? 0) / 100)
  const topics = hit?.topics ?? line?.topics ?? []
  // The entry as the file’s screening line gives it (#210): `bo.hit` reads `GET screening-hits/:id`,
  // which `core` does not serve (null), hence the page’s `?dossier=` (`hitHref`).
  const entry = hit?.entry ?? (line?.details ? { list: null, ...line.details } : undefined)
  // A live provider's entry is a real list's (not S-B's invented namesake beside it): its list,
  // nature and source are said as they are, never as the demonstration's.
  // D3 v188 `BO-43-source-etats`: the lists named in plain words, their code below (`hitSource`).
  const source = hitSource(
    line ?? { provider: 'simulated', details: entry?.example ? { example: true } : null },
    say,
  )
  const { live, example } = source
  const lists = source.lists
  const notGiven = say('bo.hit.notGiven')
  const rows: HitRow[] = [
    {
      label: say('bo.hit.name'),
      person,
      entry: name,
      // Spelled alike, the entry is still only « close » while the score is short of 100 %.
      match: matchOf(person, name) === 'same' && score < 100 ? 'close' : matchOf(person, name),
    },
  ]
  // A provider's entry shows each field, « Non donné » where the entry holds none (D3 v188
  // `BO-43-correspondance-reelle`); its birth date may be a year alone (« 1972 »).
  const day = (d: string) => (/^\d{4}-\d{2}-\d{2}/.test(d) ? w.date(d) : d)
  if (entry?.birthDate || live) {
    const mine = str(identity.birthDate)
    rows.push({
      label: say('bo.field.birthDate'),
      person: w.date(mine || null),
      entry: entry?.birthDate ? day(entry.birthDate) : notGiven,
      match: entry?.birthDate && mine === entry.birthDate ? 'same' : 'differs',
    })
  }
  if (entry?.birthPlace || live) {
    rows.push({
      label: say('bo.hit.birthPlace'),
      person: str(identity.birthPlace),
      entry: entry?.birthPlace ?? notGiven,
      match: entry?.birthPlace ? matchOf(str(identity.birthPlace), entry.birthPlace) : 'differs',
    })
  }
  if (entry?.nationality || live) {
    rows.push({
      label: say('bo.hit.nationality'),
      person: region(nationality),
      entry: entry?.nationality ? region(entry.nationality) : notGiven,
      match: entry?.nationality && nationality === entry.nationality ? 'same' : 'differs',
    })
  }
  const subs = (await allSubscriptions()) ?? []
  const order = file
    ? subs.find((s) => s.holderId === file.holderId && !ENDED.includes(s.status))
    : undefined
  const back = file ? `/conformite/dossiers/${file.id}` : '/conformite'
  const here = `/conformite/correspondances/${id}${fileId ? `?dossier=${fileId}` : ''}`
  const ranAt = line?.ranAt ?? null
  const isCompliance = (w.me?.staffRoles as string[] | undefined)?.includes('compliance')
  // D3 v104 `BO-43-ecartee`: a match set aside is a plain badge, its outcome says who and when.
  const tone = decision === 'pending' ? 'warning' : decision === 'confirmed' ? 'error' : 'plain'
  const cleared = decision === 'cleared'
  const decider = hitDecider(timeline, id)
  const reason = hit?.reason ?? line?.reason ?? null
  const decidedAt = decider?.at ?? hit?.decidedAt ?? null
  return (
    <Page title={say('bo.hit.title')}>
      <Outcome query={query} w={w} />
      <div className="bo-head">
        <Link className="iv-link iv-link--back" href={back}>
          <Icon name="chevron-left" />
          {file ? say('bo.hit.back', { name: person }) : say('bo.file.back')}
        </Link>
      </div>
      <div className="iv-pagecols">
        <div className="iv-pagecols__main">
          <ScreeningHit
            id="bo43-title"
            level={2}
            title={say('bo.hit.possible')}
            status={{ tone, label: say(`bo.points.hit.${decision}`) }}
            tag={example ? <DemoTag locale={locale} /> : undefined}
            // A live entry with no list code says « y figure », never « sur 0 listes ».
            meta={say(
              live
                ? lists.length > 0
                  ? 'bo.hit.meta.live'
                  : 'bo.hit.meta.live.nolist'
                : 'bo.hit.meta',
              {
                date: w.date(ranAt),
                name: person,
                score,
                lists:
                  lists.length === 1
                    ? say('bo.hit.meta.lists.one')
                    : say('bo.hit.meta.lists', { n: lists.length }),
              },
            )}
            rows={rows}
            locale={locale}
            confirmed={decision === 'confirmed'}
            decide={
              decision === 'pending' && isCompliance ? (
                <form action={hitAction} className="bo-stack">
                  <input type="hidden" name="hit" value={id} />
                  <input type="hidden" name="back" value={here} />
                  <TextArea
                    name="reason"
                    label={say('bo.hit.reason')}
                    help={say('bo.hit.reason.help')}
                    required
                    rows={3}
                    className="bo-fill"
                    locale={locale}
                  />
                  <div className="iv-hstack">
                    <button
                      type="submit"
                      name="action"
                      value="clear"
                      className="iv-button iv-button--secondary"
                    >
                      {say('bo.hit.clear')}
                    </button>
                    <button
                      type="submit"
                      name="action"
                      value="confirm"
                      className="iv-button iv-button--secondary"
                    >
                      {say('bo.hit.confirm')}
                    </button>
                  </div>
                </form>
              ) : undefined
            }
            outcome={
              decision === 'pending'
                ? undefined
                : {
                    icon: decision === 'confirmed' ? 'flag' : 'check-circle',
                    title:
                      cleared && decider?.name && decidedAt
                        ? say('bo.hit.outcome.cleared.by', {
                            name: short(decider.name),
                            date: w.date(decidedAt),
                            time: w.time(decidedAt),
                          })
                        : decidedAt
                          ? say(`bo.hit.outcome.${decision}.on`, { date: w.date(decidedAt) })
                          : say(`bo.hit.outcome.${decision}`),
                    text: (cleared
                      ? [
                          reason ? say('bo.hit.outcome.reason', { text: reason }) : '',
                          say('bo.hit.outcome.cleared.text'),
                        ]
                      : [
                          say(`bo.hit.outcome.${decision}.text`),
                          reason ? say('bo.quote', { text: reason }) : '',
                        ]
                    )
                      .filter(Boolean)
                      .join(' '),
                  }
            }
          />
          {!cleared && (
            <p className="iv-note">
              <Icon name="info" />
              <span>{say('bo.hit.note')}</span>
            </p>
          )}
        </div>
        {cleared ? (
          <aside
            className="iv-pagecols__side iv-pagecols__side--stay"
            aria-label={say('bo.hit.cleared.side')}
          >
            <div className="iv-box">
              <div className="iv-box__head">
                <h2 className="iv-box__title">{say('bo.hit.cleared.title')}</h2>
              </div>
              <dl className="iv-kv iv-kv--stacked">
                <dt>{say('bo.hit.cleared.level')}</dt>
                <dd>{say('bo.hit.cleared.level.value')}</dd>
                <dt>{say('bo.hit.cleared.escalation')}</dt>
                <dd>{say('bo.hit.cleared.escalation.value')}</dd>
                <dt>{say('bo.hit.cleared.reason')}</dt>
                <dd>{say('bo.hit.cleared.reason.value')}</dd>
                <dt>{say('bo.hit.cleared.next')}</dt>
                <dd>{say('bo.hit.cleared.next.value', { name: person })}</dd>
              </dl>
              <p className="iv-note bo-note-top">
                <Icon name="info" />
                <span>{say('bo.hit.cleared.note')}</span>
              </p>
            </div>
          </aside>
        ) : (
          <aside className="iv-pagecols__side" aria-label={say('bo.hit.side')}>
            <div className="iv-outcome bo-fill">
              <IllustrationSlot size="md" state="progress" />
              <div className="iv-outcome__text">
                <p className="iv-outcome__title">{say('bo.hit.aside.title')}</p>
                <p>{say('bo.hit.aside.text')}</p>
              </div>
            </div>
            <div className="iv-box">
              <div className="iv-box__head">
                <h2 className="iv-box__title">{say('bo.hit.person')}</h2>
              </div>
              <dl className="iv-kv bo-kv-hit">
                <dt>{say('bo.hit.name')}</dt>
                <dd>{person}</dd>
                <dt>{say('bo.hit.role')}</dt>
                <dd>{say('bo.hit.role.holder')}</dd>
                {order && (
                  <>
                    <dt>{say('bo.file.order')}</dt>
                    <dd>
                      <Link className="iv-link" href={`/souscriptions/${order.id}`}>
                        {order.reference}
                      </Link>
                    </dd>
                  </>
                )}
              </dl>
            </div>
            <div className="iv-box">
              <div className="iv-box__head">
                <h2 className="iv-box__title">{source.title}</h2>
                {example && <DemoTag locale={locale} />}
              </div>
              <dl className="iv-kv bo-kv-hit">
                <dt>{say('bo.hit.sought')}</dt>
                <dd>
                  {say('bo.hit.sought.text')}
                  <span className="bo-sub">{say('bo.hit.sought.not')}</span>
                </dd>
                <dt>{source.label}</dt>
                <dd>
                  {lists.length > 0 ? (
                    lists.map((l) => (
                      <div key={l.code}>
                        {l.name}
                        <span className="bo-sub">{l.sub}</span>
                      </div>
                    ))
                  ) : (
                    <>
                      {entry?.list ?? source.list}
                      {example && (
                        <>
                          {' '}
                          <DemoTag locale={locale} />
                        </>
                      )}
                    </>
                  )}
                </dd>
                <dt>{say('bo.hit.nature')}</dt>
                <dd>{source.nature}</dd>
                <dt>{say('bo.hit.provider')}</dt>
                <dd>
                  {source.provider}
                  {source.href && (
                    <div>
                      <a
                        className="iv-link"
                        href={source.href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {say('bo.hit.source.see')}
                        <Icon name="open-in-new" />
                        <span className="iv-sr">{say('bo.hit.source.newtab')}</span>
                      </a>
                    </div>
                  )}
                </dd>
                {entry?.updatedOn && (
                  <>
                    <dt>{say('bo.hit.updated')}</dt>
                    <dd>
                      {w.date(entry.updatedOn)}
                      {live && <span className="bo-sub">{say('bo.hit.updated.live')}</span>}
                    </dd>
                  </>
                )}
                <dt>{say('bo.hit.score')}</dt>
                <dd>{say('bo.hit.score.value', { score })}</dd>
                {topics.length > 0 && (
                  <>
                    <dt>{say('bo.hit.topics')}</dt>
                    <dd>{topics.map((t) => say(`bo.topic.${t}`) || t).join(', ')}</dd>
                  </>
                )}
                {ranAt && (
                  <>
                    <dt>{say('bo.hit.run')}</dt>
                    <dd>
                      {/* D3 v188 `BO-43-correspondance-reelle`: « Du 12/11/2026, en direct ». */}
                      {(live
                        ? say('bo.hit.run.live', { date: w.date(ranAt) })
                        : say(`bo.hit.run.${line?.trigger ?? 'other'}`, { date: w.date(ranAt) })) ||
                        w.date(ranAt)}
                    </dd>
                  </>
                )}
              </dl>
            </div>
          </aside>
        )}
      </div>
    </Page>
  )
}
