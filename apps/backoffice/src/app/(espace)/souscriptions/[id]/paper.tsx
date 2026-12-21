import { AiTag, Icon, StatusTimeline, TextArea, TextField, type TimelineStep } from '@1vest/ui'
import Link from 'next/link'
import type { ReactNode } from 'react'
import type { DocumentRow, Subscription } from '../../../../lib/core'
import {
  conformCount,
  type PaperFiling,
  type PaperHolding,
  type PaperRecording,
  type PaperStory,
  type PaperVoiding,
  totalOf,
  turnOf,
  typedDay,
  voidedSaid,
} from '../../../../lib/paper'
import { short, type Words } from '../../../../lib/say'
import { recordPaperSignature } from '../../actions'
import { percent } from './tabs'

/**
 * BO-21 for a form signed on paper and filed by the adviser (#243; D3 v107 `BO-21-papier`,
 * `-papier-enregistrer`, `-papier-annule`, and v109's variants: `-sans-mandat`, `-enregistree`,
 * `-annule-montant`, `-annule-autre`, `-refus-jour`, `-refus-bandeau`): the banner above the tabs,
 * the « Déclarations et signature » tab while the filing waits, once a correction voided it or once
 * the signature is recorded, and the dialog that records it. Everything shown is `core`'s:
 * `paperSignature` and the order's timeline.
 */

type Names = { adviser: string; holder: string }

/** The scan's name as filed, or what it is when the holder's documents do not list it. */
const fileName = (docs: DocumentRow[], id: string | null | undefined, fallback: string) =>
  docs.find((d) => d.id === id)?.title ?? fallback

const at = (iso: string, w: Words) => ({ date: w.date(iso), time: w.time(iso) })

/** The banner of BO-21: the filing to record, or the filing a correction voided. */
export function PaperBanner({
  story,
  names,
  record,
  reject,
  w,
}: {
  story: PaperStory
  names: Names
  /** The dialog's address, when the session may record the signature. */
  record: string | null
  /** The refusal's dialog, when the session may refuse the order (a file refused, #1009). */
  reject?: string | null
  w: Words
}) {
  const { say } = w
  if (story.closed) {
    // D3 v217 `BO-21-signature-dossier-refuse`: the online signature closed, the order's decision.
    return (
      <div className="iv-banner iv-banner--warning iv-wide" role="status">
        <Icon name="warning" />
        <div className="iv-banner__body">
          <b>{say('bo.sigclosed.title')}</b>
          {say('bo.sigclosed.text', { holder: names.holder, refused: w.date(story.closed.at) })}
          {reject && (
            <div className="iv-banner__actions">
              <Link
                className="iv-button iv-button--secondary iv-button--sm"
                href={reject}
                scroll={false}
              >
                {say('bo.paper.held.reject')}
              </Link>
            </div>
          )}
        </div>
      </div>
    )
  }
  if (story.held) {
    // D3 v211 `BO-21-papier-dossier-refuse`: why before any click, and the order's decision.
    const h = story.held
    const f = h.filing
    return (
      <div className="iv-banner iv-banner--warning iv-wide" role="status">
        <Icon name="warning" />
        <div className="iv-banner__body">
          <b>{say('bo.paper.held.title')}</b>
          {say(f?.mandateDocumentId ? 'bo.paper.held.text.mandate' : 'bo.paper.held.text', {
            adviser: f?.by.name ?? names.adviser,
            holder: names.holder,
            date: f ? w.date(f.at) : '',
            refused: w.date(h.at),
          })}
          {reject && (
            <div className="iv-banner__actions">
              <Link
                className="iv-button iv-button--secondary iv-button--sm"
                href={reject}
                scroll={false}
              >
                {say('bo.paper.held.reject')}
              </Link>
            </div>
          )}
        </div>
      </div>
    )
  }
  if (story.waiting) {
    const f = story.waiting
    return (
      <div className="iv-banner iv-wide" role="status">
        <Icon name="document" />
        <div className="iv-banner__body">
          <b>{say(f.toTransfer ? 'bo.paper.banner.title.transfer' : 'bo.paper.banner.title')}</b>
          {say(
            f.toTransfer
              ? 'bo.paper.banner.text.transfer'
              : f.mandateDocumentId
                ? 'bo.paper.banner.text.mandate'
                : 'bo.paper.banner.text',
            {
              adviser: names.adviser,
              holder: names.holder,
              ...at(f.at, w),
            },
          )}
          {record && (
            <div className="iv-banner__actions">
              <Link
                className="iv-button iv-button--primary iv-button--sm"
                href={record}
                scroll={false}
              >
                {say('bo.paper.record')}
              </Link>
            </div>
          )}
        </div>
      </div>
    )
  }
  if (!story.voided) return null
  const v = story.voided
  const said = voidedSaid(v, w.me?.user.id)
  return (
    <div className="iv-banner iv-banner--warning iv-wide" role="status">
      <Icon name="warning" />
      <div className="iv-banner__body">
        <b>{say('bo.paper.voided.title')}</b>
        {say(said.key, {
          name: short(v.by.name),
          adviser: names.adviser,
          holder: names.holder,
          before: said.fee
            ? percent(said.fee.before, w)
            : said.amount
              ? w.money(said.amount.before, undefined, 0)
              : '',
          after: said.fee
            ? percent(said.fee.after, w)
            : said.amount
              ? w.money(said.amount.after, undefined, 0)
              : '',
          ...at(v.at, w),
        })}
      </div>
    </div>
  )
}

const Box = ({
  id,
  title,
  aside,
  children,
}: {
  id: string
  title: string
  aside?: ReactNode
  children: ReactNode
}) => (
  <section className="iv-box" aria-labelledby={id}>
    <div className="iv-box__head">
      <h2 className="iv-box__title" id={id}>
        {title}
      </h2>
      {aside}
    </div>
    {children}
  </section>
)

/** A scan of the filing, opened full screen as every piece of the back office (`/piece/:id`). */
function Scan({ id, title, meta, w }: { id: string; title: string; meta: string; w: Words }) {
  return (
    <div className="iv-docrow">
      <span className="iv-docrow__icon">
        <Icon name="document" />
      </span>
      <span className="iv-docrow__text">
        <span className="iv-docrow__title">{title}</span>
        <span className="iv-docrow__meta">{meta}</span>
      </span>
      <a
        aria-haspopup="dialog"
        className="iv-button iv-button--tertiary iv-button--sm"
        href={`/piece/${encodeURIComponent(id)}`}
        data-title={title}
        aria-label={w.say('bo.paper.see.label', { title })}
      >
        {w.say('bo.paper.see')}
      </a>
    </div>
  )
}

/** « Reçu le » and where the day comes from: kept as read on the form, or typed by the adviser. */
function Received({ f, w }: { f: PaperFiling; w: Words }) {
  const { say } = w
  const page = f.reading?.formPages?.receivedOn
  // Unknown when no filing line was read: no source said.
  const from =
    f.dayRead === null
      ? null
      : !f.dayRead
        ? say('bo.paper.received.typed')
        : page
          ? say('bo.paper.received.read', { page })
          : say('bo.paper.received.read.nopage')
  return (
    <>
      <dt>{say('bo.paper.received')}</dt>
      <dd>
        {w.date(f.receivedAt)}
        {from && <span className="bo-sub">{from}</span>}
      </dd>
    </>
  )
}

/** The mandate's scan: filed with the form, or, once recorded, the mandate that replaces the online one. */
function mandateMeta(f: PaperFiling, file: string, w: Words, replaces = false) {
  const pages = f.reading?.mandatePageCount
  const key = replaces ? 'bo.paper.mandate.meta.replaces' : 'bo.paper.mandate.meta'
  return pages
    ? w.say(pages === 1 ? `${key}.page` : `${key}.pages`, { file, pages: String(pages) })
    : w.say(key, { file })
}

function formMeta(f: PaperFiling, file: string, adviser: string, w: Words) {
  const pages = f.reading?.formPageCount
  return w.say(pages ? 'bo.paper.form.meta.pages' : 'bo.paper.form.meta', {
    file,
    pages: String(pages ?? ''),
    adviser,
    ...at(f.at, w),
  })
}

/** « Déclarations et signature » while a paper form waits, or once a correction voided it. */
export function PaperTab({
  s,
  story,
  names,
  docs,
  w,
}: {
  s: Subscription
  story: PaperStory
  names: Names
  docs: DocumentRow[]
  w: Words
}) {
  const { say } = w
  const waiting = story.waiting
  const voided = story.voided
  const recorded = story.recorded
  return (
    <div className="iv-pagecols">
      <div className="iv-pagecols__main">
        {waiting ? (
          <WaitingSignature
            f={waiting}
            names={names}
            docs={docs}
            ask={s.actions.includes('request_info')}
            total={totalOf(s, w)}
            w={w}
          />
        ) : story.closed ? (
          <ClosedSignature s={s} at={story.closed.at} w={w} />
        ) : story.held ? (
          <HeldSignature h={story.held} names={names} docs={docs} w={w} />
        ) : voided ? (
          <VoidedSignature v={voided} names={names} docs={docs} w={w} />
        ) : recorded ? (
          <RecordedSignature r={recorded} names={names} docs={docs} w={w} />
        ) : null}
        <PaperDeclarations s={s} story={story} names={names} w={w} />
      </div>
      <aside className="iv-pagecols__side" aria-label={say('bo.paper.side')}>
        <div className="iv-box">
          <div className="iv-box__head">
            <h2 className="iv-box__title">{say('bo.paper.next')}</h2>
          </div>
          <StatusTimeline
            steps={stepsOf(story, { ...names, total: totalOf(s, w) }, w, {
              sentAt: s.statusChangedAt,
              declaredAt:
                s.declarationsAccepted
                  .map((d) => d.acceptedAt)
                  .sort()
                  .at(-1) ?? null,
            })}
            flat
            locale={w.locale}
          />
        </div>
        {story.held || story.closed ? (
          <div className="iv-box">
            <div className="iv-box__head">
              <h2 className="iv-box__title">{say('bo.paper.held.side.title')}</h2>
            </div>
            <p className="iv-note">
              <Icon name="info" />
              <span>
                {say(story.closed ? 'bo.sigclosed.side.note' : 'bo.paper.held.side.note')}
              </span>
            </p>
          </div>
        ) : (
          <div className="iv-box">
            <div className="iv-box__head">
              <h2 className="iv-box__title">
                {say(voided ? 'bo.paper.again.title' : 'bo.paper.change.title')}
              </h2>
            </div>
            <p className="iv-note">
              <Icon name={voided ? 'info' : 'warning'} />
              <span>
                {voided
                  ? say('bo.paper.again.note', { adviser: names.adviser })
                  : say(waiting ? 'bo.paper.change.note' : 'bo.paper.recorded.change.note', {
                      holder: names.holder,
                    })}
              </span>
            </p>
          </div>
        )}
      </aside>
    </div>
  )
}

function WaitingSignature({
  f,
  names,
  docs,
  ask,
  total,
  w,
}: {
  f: PaperFiling
  names: Names
  docs: DocumentRow[]
  /** The middle office may open a request to the adviser (`request_info`, while the form waits). */
  ask: boolean
  /** What the order asks: the transfer it turns to when filed without a mandate. */
  total: string
  w: Words
}) {
  const { say } = w
  const reading = f.reading
  return (
    <Box
      id="bo21p-sig"
      title={say('bo.paper.sig.title')}
      aside={<span className="iv-badge iv-badge--warning">{say('bo.paper.sig.badge')}</span>}
    >
      <div className="bo-stack">
        <Scan
          id={f.formDocumentId}
          title={say('bo.paper.form')}
          meta={formMeta(
            f,
            fileName(docs, f.formDocumentId, say('bo.paper.form')),
            names.adviser,
            w,
          )}
          w={w}
        />
        {f.mandateDocumentId && (
          <Scan
            id={f.mandateDocumentId}
            title={say('bo.paper.mandate')}
            meta={mandateMeta(f, fileName(docs, f.mandateDocumentId, say('bo.paper.mandate')), w)}
            w={w}
          />
        )}
        <dl className="iv-kv">
          <Received f={f} w={w} />
          {f.toTransfer && (
            <>
              <dt>{say('bo.paper.nomandate')}</dt>
              <dd>
                {say('bo.paper.nomandate.value')}
                <span className="bo-sub">
                  {f.turnedAt
                    ? say('bo.paper.nomandate.sub.turned', {
                        total,
                        holder: names.holder,
                        ...at(f.turnedAt, w),
                      })
                    : say('bo.paper.nomandate.sub', { total, holder: names.holder })}
                </span>
              </dd>
            </>
          )}
          {reading && <ReadingAtFiling reading={reading} w={w} />}
        </dl>
        {ask && (
          <p className="iv-note">
            <Icon name="info" />
            <span>{say('bo.paper.ask', { adviser: names.adviser })}</span>
          </p>
        )}
      </div>
    </Box>
  )
}

/** « Lecture automatique au dépôt »: the points of the form, and of the mandate filed with it. */
function ReadingAtFiling({
  reading,
  w,
}: {
  reading: NonNullable<PaperFiling['reading']>
  w: Words
}) {
  const { say } = w
  return (
    <>
      <dt>{say('bo.paper.reading')}</dt>
      <dd>
        <div>
          <span className="iv-result iv-result--ok">
            <Icon name="check-circle" />
            {say('bo.paper.reading.form', { n: conformCount(reading.formChecks) })}
          </span>
          <span className="bo-sub">{say('bo.paper.reading.form.what')}</span>
        </div>
        {reading.mandateChecks && (
          <div style={{ marginTop: 8 }}>
            <span className="iv-result iv-result--ok">
              <Icon name="check-circle" />
              {say('bo.paper.reading.mandate', {
                n: conformCount(reading.mandateChecks),
              })}
            </span>
            <span className="bo-sub">{say('bo.paper.reading.mandate.what')}</span>
          </div>
        )}
      </dd>
    </>
  )
}

/** The amount and the fee of a correction, as the order shows them. */
function changeWords(c: PaperVoiding['changes'][number], w: Words) {
  const { say } = w
  if (c.field === 'entryFeeBp' && typeof c.before === 'number' && typeof c.after === 'number')
    return say('bo.paper.voided.change.entryFeeBp', {
      before: percent(c.before, w),
      after: percent(c.after, w),
    })
  if (c.field === 'amount' && typeof c.before === 'number' && typeof c.after === 'number')
    return say('bo.paper.voided.change.amount', {
      before: w.money(c.before),
      after: w.money(c.after),
    })
  return say('bo.paper.voided.change.other')
}

/** The filing held by the file's refusal (D3 v211 `BO-21-papier-dossier-refuse`, #1009). */
/** The signature box once the online signature is closed by the file's refusal (D3 v217). */
function ClosedSignature({ s, at: closedAt, w }: { s: Subscription; at: string; w: Words }) {
  const { say } = w
  return (
    <Box
      id="bo21p-sig"
      title={say('bo.paper.sig.title')}
      aside={<span className="iv-badge iv-badge--plain">{say('bo.sigclosed.badge')}</span>}
    >
      <div className="bo-stack">
        <dl className="iv-kv">
          <dt>{say('bo.sigclosed.sent')}</dt>
          <dd>{say('bo.sigclosed.sent.at', at(s.statusChangedAt, w))}</dd>
          <dt>{say('bo.sigclosed.online')}</dt>
          <dd>
            {say('bo.sigclosed.online.since', { date: w.date(closedAt) })}
            <span className="bo-sub">{say('bo.sigclosed.online.sub')}</span>
          </dd>
        </dl>
        <p className="iv-note">
          <Icon name="lock" />
          <span>{say('bo.sigclosed.lock')}</span>
        </p>
      </div>
    </Box>
  )
}

function HeldSignature({
  h,
  names,
  docs,
  w,
}: {
  h: PaperHolding
  names: Names
  docs: DocumentRow[]
  w: Words
}) {
  const { say } = w
  const f = h.filing
  return (
    <Box
      id="bo21p-sig"
      title={say('bo.paper.sig.title')}
      aside={<span className="iv-badge iv-badge--plain">{say('bo.paper.sig.badge.held')}</span>}
    >
      <div className="bo-stack">
        <p>{say('bo.paper.held.none')}</p>
        {f && (
          <div>
            <Scan
              id={f.formDocumentId}
              title={say('bo.paper.held.form')}
              meta={`${formMeta(
                f,
                fileName(docs, f.formDocumentId, say('bo.paper.form')),
                names.adviser,
                w,
              )}. ${say('bo.paper.held.kept')}`}
              w={w}
            />
            {f.mandateDocumentId && (
              <Scan
                id={f.mandateDocumentId}
                title={say('bo.paper.held.mandate')}
                meta={(() => {
                  const pages = f.reading?.mandatePageCount
                  const key = 'bo.paper.held.mandate.meta'
                  return say(pages ? (pages === 1 ? `${key}.page` : `${key}.pages`) : key, {
                    file: fileName(docs, f.mandateDocumentId, say('bo.paper.mandate')),
                    pages: String(pages ?? ''),
                  })
                })()}
                w={w}
              />
            )}
          </div>
        )}
        {f && (
          <dl className="iv-kv">
            <Received f={f} w={w} />
            {f.reading && <ReadingAtFiling reading={f.reading} w={w} />}
          </dl>
        )}
        <p className="iv-note">
          <Icon name="lock" />
          <span>{say('bo.paper.held.lock')}</span>
        </p>
      </div>
    </Box>
  )
}

function VoidedSignature({
  v,
  names,
  docs,
  w,
}: {
  v: PaperVoiding
  names: Names
  docs: DocumentRow[]
  w: Words
}) {
  const { say } = w
  const me = voidedSaid(v, w.me?.user.id).me
  const by = me ? say('bo.paper.voided.you') : short(v.by.name)
  const f = v.filing
  const changes = v.changes.length > 0 ? v.changes.map((c) => changeWords(c, w)) : []
  const when = at(v.at, w)
  return (
    <Box
      id="bo21p-sig"
      title={say('bo.paper.sig.title')}
      aside={<span className="iv-badge iv-badge--plain">{say('bo.paper.sig.badge.voided')}</span>}
    >
      <div className="bo-stack">
        <p>{say(me ? 'bo.paper.voided.none.me' : 'bo.paper.voided.none', { name: by })}</p>
        {f && (
          <Scan
            id={f.formDocumentId}
            title={say('bo.paper.voided.form')}
            meta={say(
              w.date(f.at) === when.date
                ? 'bo.paper.voided.form.meta.sameday'
                : 'bo.paper.voided.form.meta',
              {
                file: fileName(docs, f.formDocumentId, say('bo.paper.form')),
                adviser: names.adviser,
                ...at(f.at, w),
                vdate: when.date,
                vtime: when.time,
              },
            )}
            w={w}
          />
        )}
        {f?.mandateDocumentId && (
          <Scan
            id={f.mandateDocumentId}
            title={say('bo.paper.voided.mandate')}
            meta={say('bo.paper.voided.mandate.meta', {
              file: fileName(docs, f.mandateDocumentId, say('bo.paper.mandate')),
            })}
            w={w}
          />
        )}
        <dl className="iv-kv">
          <dt>{say('bo.paper.voided.change')}</dt>
          <dd>
            {changes.length > 0
              ? changes.map((c) => (
                  <span key={c} style={{ display: 'block' }}>
                    {c}
                  </span>
                ))
              : say('bo.paper.voided.change.other')}
            <span className="bo-sub">
              {v.reason
                ? say('bo.paper.voided.change.by.reason', { name: by, ...when, reason: v.reason })
                : say('bo.paper.voided.change.by', { name: by, ...when })}
            </span>
          </dd>
        </dl>
      </div>
    </Box>
  )
}

const endWithDot = (text: string) => (text.endsWith('.') ? text : `${text}.`)

/** « Signé le » and how the day was given: as read, corrected, or typed with none read. */
const signedSource = (r: PaperRecording, w: Words) =>
  r.signedOn ? w.say(`bo.paper.signed.${r.signedOn.as}`) : null

/** The signature recorded from the filing (D3 v109 `BO-21-papier-enregistree`). */
function RecordedSignature({
  r,
  names,
  docs,
  w,
}: {
  r: PaperRecording
  names: Names
  docs: DocumentRow[]
  w: Words
}) {
  const { say } = w
  const f = r.filing
  const by = short(r.by.name)
  return (
    <Box
      id="bo21p-sig"
      title={say('bo.paper.sig.title')}
      aside={
        <span className="iv-badge iv-badge--success">{say('bo.paper.sig.badge.recorded')}</span>
      }
    >
      <div className="bo-stack">
        {f && (
          <p>
            {/* « Enregistré par Sarah B. »: the short name ends the sentence with its own dot. */}
            {endWithDot(
              say('bo.paper.recorded.text', {
                holder: names.holder,
                date: w.date(f.receivedAt),
                name: by,
              }),
            )}
          </p>
        )}
        {f && (
          <Scan
            id={f.formDocumentId}
            title={say('bo.paper.form')}
            meta={formMeta(
              f,
              fileName(docs, f.formDocumentId, say('bo.paper.form')),
              names.adviser,
              w,
            )}
            w={w}
          />
        )}
        {f?.mandateDocumentId && (
          <Scan
            id={f.mandateDocumentId}
            title={say('bo.paper.mandate')}
            meta={mandateMeta(
              f,
              fileName(docs, f.mandateDocumentId, say('bo.paper.mandate')),
              w,
              true,
            )}
            w={w}
          />
        )}
        <dl className="iv-kv">
          {r.signedOn && (
            <>
              <dt>{say('bo.paper.signed')}</dt>
              <dd>
                {w.date(r.signedOn.day)}
                <span className="bo-sub">{signedSource(r, w)}</span>
              </dd>
            </>
          )}
          {f && <Received f={f} w={w} />}
          {f?.toTransfer && (
            <>
              <dt>{say('bo.paper.nomandate')}</dt>
              <dd>
                {say('bo.paper.nomandate.value')}
                <span className="bo-sub">
                  {say('bo.paper.nomandate.sub.recorded', { holder: names.holder })}
                </span>
              </dd>
            </>
          )}
          {r.reason && (
            <>
              <dt>{say('bo.paper.reason')}</dt>
              <dd>
                {say('bo.paper.reason.value', { reason: r.reason })}
                <span className="bo-sub">
                  {say('bo.paper.reason.by', { name: by, ...at(r.at, w) })}
                </span>
              </dd>
            </>
          )}
          {f?.reading && <ReadingAtFiling reading={f.reading} w={w} />}
        </dl>
      </div>
    </Box>
  )
}

/** The declarations stay the holder's (D3 v107): accepted in their space, the adviser's attestation. */
function PaperDeclarations({
  s,
  story,
  names,
  w,
}: {
  s: Subscription
  story: PaperStory
  names: Names
  w: Words
}) {
  const { say } = w
  const n = s.declarationsAccepted.length
  const last = s.declarationsAccepted
    .map((d) => d.acceptedAt)
    .sort()
    .at(-1)
  return (
    <Box
      id="bo21p-decl"
      title={say('bo.paper.decl.title')}
      aside={
        <span className={`iv-badge${n === 6 ? ' iv-badge--success' : ''}`}>
          {say('bo.decl.count', { n })}
        </span>
      }
    >
      <div className="bo-stack">
        <dl className="iv-kv">
          <dt>{say('bo.paper.decl.accepted')}</dt>
          <dd>
            {last
              ? say('bo.paper.decl.accepted.by', { holder: names.holder, date: w.date(last) })
              : say('bo.paper.decl.none')}
          </dd>
          {story.attested && (
            <>
              <dt>{say('bo.paper.decl.attested')}</dt>
              <dd>
                {say('bo.paper.decl.attested.by', {
                  name: story.attested.by.name ?? '',
                  ...at(story.attested.at, w),
                })}
              </dd>
            </>
          )}
        </dl>
        {!story.closed && (
          <p className="iv-note">
            <Icon name="lock" />
            <span>{say('bo.paper.decl.note')}</span>
          </p>
        )}
      </div>
    </Box>
  )
}

/** « Ce qui se passe ensuite »: what was done, what waits, what follows. */
export function stepsOf(
  story: PaperStory,
  names: Names & { total: string },
  w: Words,
  /** The order's own days, for the online signature closed (D3 v217). */
  order?: { sentAt: string; declaredAt: string | null },
): TimelineStep[] {
  const { say } = w
  const steps: TimelineStep[] = []
  if (story.closed) {
    // D3 v217: declared, sent to the signature, closed by the file's refusal, then the decision.
    const day = w.date(story.closed.at)
    if (order?.declaredAt)
      steps.push({
        label: say('bo.sigclosed.tl.declared'),
        state: 'done',
        meta: say('bo.sigclosed.tl.declared.meta', {
          holder: names.holder,
          date: w.date(order.declaredAt),
        }),
      })
    if (order)
      steps.push({
        label: say('bo.sigclosed.tl.sent'),
        state: 'done',
        meta: say('bo.sigclosed.tl.sent.meta', at(order.sentAt, w)),
      })
    steps.push(
      {
        label: say('bo.sigclosed.tl.closed'),
        state: 'refused',
        meta: say('bo.sigclosed.tl.closed.meta', { date: day }),
      },
      {
        label: say('bo.paper.tl.decide'),
        state: 'current',
        meta: say('bo.paper.tl.decide.meta', { date: day }),
      },
    )
    return steps
  }
  const r = story.recorded
  // Once recorded, the story starts at the filing (D3 v109 `BO-21-papier-enregistree`).
  if (story.attested && !r)
    steps.push({
      label: say('bo.paper.tl.attested'),
      state: 'done',
      meta: say('bo.paper.tl.attested.meta', {
        name: story.attested.by.name ?? '',
        ...at(story.attested.at, w),
      }),
    })
  const f = story.waiting ?? story.held?.filing ?? story.voided?.filing ?? r?.filing ?? null
  if (f)
    steps.push({
      label: say(
        f.mandateDocumentId
          ? 'bo.paper.tl.filed.mandate'
          : f.toTransfer
            ? 'bo.paper.tl.filed.transfer'
            : 'bo.paper.tl.filed',
      ),
      state: 'done',
      // Once recorded, the day of receipt is said beside the signature: here, who filed and when.
      meta: r
        ? say('bo.paper.tl.filed.at', { name: f.by.name ?? names.adviser, ...at(f.at, w) })
        : say('bo.paper.tl.filed.meta', {
            name: f.by.name ?? names.adviser,
            received: w.date(f.receivedAt),
            ...at(f.at, w),
          }),
    })
  // D3 v110 `BO-21-papier-virement-depot`: core turned the order at the filing, by itself.
  if (turnOf(f) === 'filing')
    steps.push({
      label: say('bo.paper.tl.turned'),
      state: 'done',
      meta: say('bo.paper.tl.turned.meta'),
    })
  if (story.waiting) {
    steps.push(
      {
        label: say('bo.paper.tl.record'),
        state: 'current',
        meta: say(
          turnOf(story.waiting) === 'due'
            ? 'bo.paper.tl.record.meta.transfer'
            : 'bo.paper.tl.record.meta',
          { date: w.date(story.waiting.at) },
        ),
      },
      { label: say('bo.paper.tl.review'), state: 'todo', meta: say('bo.paper.tl.review.meta') },
    )
  } else if (story.held) {
    // D3 v211: the recording stopped by the file's refusal, then the order's decision.
    const day = w.date(story.held.at)
    steps.push(
      {
        label: say('bo.paper.tl.held'),
        state: 'refused',
        meta: say('bo.paper.tl.held.meta', { date: day }),
      },
      {
        label: say('bo.paper.tl.decide'),
        state: 'current',
        meta: say('bo.paper.tl.decide.meta', { date: day }),
      },
    )
  } else if (story.voided) {
    const v = story.voided
    const me = voidedSaid(v, w.me?.user.id).me
    steps.push(
      {
        label: say('bo.paper.tl.voided'),
        state: 'refused',
        meta: say(v.reason ? 'bo.paper.tl.voided.meta' : 'bo.paper.tl.voided.meta.noreason', {
          name: me ? say('bo.paper.voided.you') : short(v.by.name),
          ...at(v.at, w),
        }),
      },
      {
        label: say('bo.paper.tl.sign'),
        state: 'current',
        meta: say('bo.paper.tl.sign.meta', { holder: names.holder }),
      },
      { label: say('bo.paper.tl.review'), state: 'todo', meta: say('bo.paper.tl.review.after') },
    )
  } else if (r) {
    steps.push(
      {
        label: say('bo.paper.tl.recorded'),
        state: 'done',
        meta: say(
          turnOf(f) === 'recording'
            ? 'bo.paper.tl.recorded.meta.transfer'
            : 'bo.paper.tl.recorded.meta',
          { name: short(r.by.name), ...at(r.at, w) },
        ),
      },
      { label: say('bo.paper.tl.review'), state: 'current', meta: say('bo.paper.tl.review.now') },
    )
    // The paper mandate is debited once the order is approved; without one, the order waits for
    // the holder's transfer (D3 v110 `BO-21-papier-sans-mandat-enregistree`).
    if (f?.mandateDocumentId)
      steps.push({
        label: say('bo.paper.tl.debit'),
        state: 'todo',
        meta: say('bo.paper.tl.debit.meta'),
      })
    else if (f?.toTransfer)
      steps.push({
        label: say('bo.paper.tl.transfer', { total: names.total }),
        state: 'todo',
        meta: say('bo.paper.tl.transfer.meta', { holder: names.holder }),
      })
  }
  return steps
}

/** The dialog « Enregistrer une signature papier » (D3 v107 `BO-21-papier-enregistrer`). */
export function RecordPaper({
  s,
  f,
  story,
  names,
  docs,
  back,
  again,
  w,
}: {
  s: Subscription
  f: PaperFiling
  story: PaperStory
  names: Names
  docs: DocumentRow[]
  back: string
  /** A refusal: its code, and what was typed before it. */
  again: { error: string | null; signedOn: string | null; reason: string | null }
  w: Words
}) {
  const { say, locale } = w
  const reading = f.reading
  const mandate = f.mandateDocumentId
  const signedPage = reading?.formPages?.signature ?? null
  const checks = [
    ...Object.values(reading?.formChecks ?? {}),
    ...Object.values((mandate && reading?.mandateChecks) || {}),
  ]
  const points = checks.filter((c) => c === 'conform').length
  const toCheck = checks.length - points
  const form = reading?.form
  const readDay = form?.signedOn ?? null
  // `core`'s bound: the day the order came to « À signer » (ADR, paper form).
  const attested = w.date(s.statusChangedAt)
  // A refusal of the day of signature is said under its field; any other, atop the dialog, with
  // what is kept (D3 v109 `BO-21-papier-refus-jour`, `-refus-bandeau`).
  const dayError = again.error?.startsWith('invalid.signedOn.')
    ? say(`bo.error.${again.error}`, { date: attested })
    : undefined
  const otherError =
    again.error && !dayError
      ? again.error === 'failed' || again.error === 'unavailable'
        ? say('bo.paper.dlg.error.failed')
        : say('bo.paper.dlg.error.kept', {
            error: say(`bo.error.${again.error}`) || say('bo.error.failed'),
          })
      : null
  const sig = readDay
    ? say(signedPage ? 'bo.paper.dlg.reading.sig.page' : 'bo.paper.dlg.reading.sig', {
        signedOn: w.date(readDay),
        page: String(signedPage ?? ''),
      })
    : say(signedPage ? 'bo.paper.dlg.reading.sig.noday.page' : 'bo.paper.dlg.reading.sig.noday', {
        page: String(signedPage ?? ''),
      })
  // The help under « Signé le »: where the day was read and the bound; after a refusal, the day
  // read; with none read, that the day is the middle office's own.
  const dayHelp = !readDay ? (
    say('bo.paper.dlg.signed.none', { date: attested })
  ) : (
    <>
      <AiTag locale={locale} />{' '}
      {dayError
        ? say(signedPage ? 'bo.paper.dlg.signed.read' : 'bo.paper.dlg.signed.read.nopage', {
            page: String(signedPage ?? ''),
            day: w.date(readDay),
          })
        : say(signedPage ? 'bo.paper.dlg.signed.help' : 'bo.paper.dlg.signed.help.nopage', {
            page: String(signedPage ?? ''),
            date: attested,
          })}
    </>
  )
  return (
    <form id="bo21-papier" action={recordPaperSignature} className="bo-stack">
      {otherError && (
        <div className="iv-banner iv-banner--error iv-wide" role="alert">
          <Icon name="error" />
          <div className="iv-banner__body">
            <b>{say('bo.paper.dlg.error.title')}</b>
            {otherError}
          </div>
        </div>
      )}
      <p>
        {say(mandate ? 'bo.paper.dlg.lead' : 'bo.paper.dlg.lead.one', {
          reference: s.reference,
          holder: names.holder,
        })}
      </p>
      <div>
        <Scan
          id={f.formDocumentId}
          title={say('bo.paper.form')}
          meta={formMeta(
            f,
            fileName(docs, f.formDocumentId, say('bo.paper.form')),
            names.adviser,
            w,
          )}
          w={w}
        />
        {mandate && (
          <Scan
            id={mandate}
            title={say('bo.paper.mandate.debit')}
            meta={mandateMeta(f, fileName(docs, mandate, say('bo.paper.mandate.debit')), w)}
            w={w}
          />
        )}
      </div>
      {reading && form && (
        <div className="iv-proposal">
          <p className="iv-proposal__head">
            <AiTag locale={locale} />
            {toCheck > 0
              ? say('bo.paper.dlg.reading.todo', { n: points, m: toCheck })
              : say('bo.paper.dlg.reading', { n: points })}
          </p>
          <p>
            {say(mandate ? 'bo.paper.dlg.reading.form' : 'bo.paper.dlg.reading.one', {
              amount: w.money(form.amount, s.currency, 0),
              fee: percent(form.entryFeeBp, w),
              sig,
            })}
            {mandate && reading.mandateChecks && <> {say('bo.paper.dlg.reading.mandate')}</>}
          </p>
          {/* A point to check is named in the head; with every point conform, check the scans. */}
          {toCheck === 0 && (
            <p className="iv-proposal__src">
              {say(mandate ? 'bo.paper.dlg.reading.check' : 'bo.paper.dlg.reading.check.one')}
            </p>
          )}
        </div>
      )}
      <dl className="iv-kv">
        <Received f={f} w={w} />
        {turnOf(f) === 'filing' && (
          <>
            <dt>{say('bo.sub.pay')}</dt>
            <dd>
              {say('bo.sub.pay.transfer')}
              <span className="bo-sub">{say('bo.sub.pay.turned.sub')}</span>
            </dd>
          </>
        )}
      </dl>
      {/* Turned already at the filing (core today), recording changes nothing of the payment. */}
      {turnOf(f) === 'due' && (
        <div className="iv-banner iv-banner--warning iv-wide" role="note">
          <Icon name="warning" />
          <div className="iv-banner__body">
            <b>{say('bo.paper.dlg.transfer.title')}</b>
            {say('bo.paper.dlg.transfer.text', {
              adviser: names.adviser,
              holder: names.holder,
              total: totalOf(s, w),
            })}
          </div>
        </div>
      )}
      {/* The day of signature is read on the form: offered only with the reading `core` keeps. */}
      {reading && (
        <TextField
          name="signedOn"
          label={say('bo.paper.dlg.signed')}
          inputMode="numeric"
          defaultValue={again.signedOn ?? typedDay(readDay)}
          error={dayError}
          help={story.attested ? dayHelp : undefined}
          locale={locale}
        />
      )}
      <TextArea
        name="reason"
        label={say('bo.paper.dlg.reason')}
        help={say('bo.paper.dlg.reason.help')}
        required
        rows={2}
        defaultValue={
          again.reason ??
          say(
            mandate
              ? 'bo.paper.dlg.reason.default.mandate'
              : f.toTransfer
                ? 'bo.paper.dlg.reason.default.transfer'
                : 'bo.paper.dlg.reason.default',
          )
        }
        locale={locale}
      />
      <input type="hidden" name="subscription" value={s.id} />
      <input type="hidden" name="form" value={f.formDocumentId} />
      <input type="hidden" name="back" value={back} />
      <p className="iv-note">
        <Icon name="info" />
        <span>
          {say(
            mandate
              ? 'bo.paper.dlg.note.mandate'
              : f.toTransfer
                ? f.turnedAt
                  ? 'bo.paper.dlg.note.turned'
                  : 'bo.paper.dlg.note.transfer'
                : 'bo.paper.dlg.note',
          )}
        </span>
      </p>
    </form>
  )
}

/**
 * « Enregistrer une signature papier » refused while it was open, the file refused meanwhile (D3
 * v211 `BO-21-papier-dossier-refuse-enregistrer`, 409 `file_rejected`): what happened, the scans,
 * and that nothing typed was kept. Only « Fermer ».
 */
export function RecordPaperHeld({
  s,
  h,
  names,
  docs,
  w,
}: {
  s: Subscription
  h: PaperHolding
  names: Names
  docs: DocumentRow[]
  w: Words
}) {
  const { say } = w
  const f = h.filing
  return (
    <div className="bo-stack">
      <div className="iv-banner iv-banner--error iv-wide" role="alert">
        <Icon name="error" />
        <div className="iv-banner__body">
          <b>{say('bo.paper.dlg.held.title')}</b>
          {say(f?.mandateDocumentId ? 'bo.paper.dlg.held.text.mandate' : 'bo.paper.dlg.held.text', {
            holder: names.holder,
          })}
        </div>
      </div>
      <p>{say('bo.paper.dlg.held.lead', { reference: s.reference, holder: names.holder })}</p>
      {f && (
        <div>
          <Scan
            id={f.formDocumentId}
            title={say('bo.paper.form')}
            meta={formMeta(
              f,
              fileName(docs, f.formDocumentId, say('bo.paper.form')),
              names.adviser,
              w,
            )}
            w={w}
          />
          {f.mandateDocumentId && (
            <Scan
              id={f.mandateDocumentId}
              title={say('bo.paper.mandate.debit')}
              meta={mandateMeta(
                f,
                fileName(docs, f.mandateDocumentId, say('bo.paper.mandate.debit')),
                w,
              )}
              w={w}
            />
          )}
        </div>
      )}
      <p>{say('bo.paper.dlg.held.kept')}</p>
    </div>
  )
}
