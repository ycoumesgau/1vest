import { Badge, FieldGrid, Icon, PageColumns, Select, TextField, VideoBlock } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { short } from '../../../../../lib/formats'
import {
  clockOf,
  fundOffice,
  fundSheet,
  opens,
  type Poster,
  percentField,
  type RetroRule,
  rate,
  type Sheet,
  UNAVAILABLE,
} from '../../../../../lib/funds'
import { type Words, words } from '../../../../../lib/say'
import { Outcome, Page, type Query } from '../../../_parts/frame'
import { Region } from '../../../_parts/region'
import { saveRedemptionsAction, saveVideoAction } from '../actions'
import { Facts } from '../facts'
import { SaveWhenChanged } from '../participations/save'
import { PosterField, type ShownPoster } from './poster'
import '../fund.css'

export const dynamic = 'force-dynamic'

/**
 * BO-61 « Rachats, vidéo et rémunération » (#572; D3 v145 `BO-61-rachats-video`): the fund's
 * redemption terms as its regulations publish them, its presentation video and the preview the
 * fund's page shows, and each class's retrocession rule, read only. The page is the middle
 * office's and the administrator's (`fund.manage`, as the screen inventory gives BO-61).
 */
export default async function PageRedemptions({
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
  const [fund, office] = await Promise.all([fundSheet(id), fundOffice(id)])
  if (fund === UNAVAILABLE || office === UNAVAILABLE) return <Unavailable w={w} />
  // BO-61 is the middle office's and the administrator's (screen inventory): others, nothing.
  if (!fund || !opens(office, 'fund')) notFound()
  const may = office.may.fund
  return (
    <Page title={fund.name}>
      <Outcome query={query} w={w} />
      <div className="bo-head">
        <Link className="iv-link iv-link--back" href={`/fonds/${fund.id}`}>
          <Icon name="chevron-left" />
          {say('bo.fs.r.back')}
        </Link>
      </div>
      <Facts fund={fund} w={w} />
      <PageColumns
        stay
        sideLabel={say('bo.fs.v.preview')}
        main={
          <div className="bo-stack bo-stack--lg">
            <RedemptionForm fund={fund} w={w} />
            <VideoForm fund={fund} poster={office.poster ?? null} may={may} w={w} />
          </div>
        }
        side={
          <>
            <div className="iv-box">
              <div className="iv-box__head">
                <h2 className="iv-box__title">{say('bo.fs.v.preview')}</h2>
              </div>
              {fund.video ? (
                <VideoBlock
                  title={fund.name}
                  kicker={fund.video.title ?? undefined}
                  demo
                  poster={
                    // The fund's own poster (#585), else the demonstration's.
                    fund.video.posterDocumentId
                      ? `/piece/${encodeURIComponent(fund.video.posterDocumentId)}`
                      : fund.code === 'onevest-capital-europe-3'
                        ? '/affiches/video-vce3.jpg'
                        : '/affiches/video-variante.jpg'
                  }
                  src={fund.video.embedUrl}
                  hostHref={fund.video.url}
                  locale={locale}
                />
              ) : (
                <p className="iv-muted">{say('bo.fs.v.none')}</p>
              )}
            </div>
            <p className="iv-note">
              <Icon name="info" />
              <span>{say('bo.fs.v.note')}</span>
            </p>
          </>
        }
      />
      <Retrocessions fund={fund} rules={office.retroRules} w={w} />
    </Page>
  )
}

const FREQUENCIES = ['weekly', 'fortnightly', 'monthly', 'quarterly', 'half_yearly']

/**
 * « Conditions de rachat » (D3 v145 `BO-61-rachats-video`): how often a redemption window
 * opens, the day and hour it closes, its notice, the value it is executed at, its cap, the time
 * to pay and the end of the lock-up period, as the fund's regulations publish them (empty when
 * they do not; #585), each written as a sentence and saved when changed.
 */
function RedemptionForm({ fund, w }: { fund: Sheet; w: Words }) {
  const { say, locale } = w
  const { liquidity } = fund
  const period = liquidity.redemption ?? 'monthly'
  // The day of the fund's period, its hour and its zone, as the rules give them: Paris said in
  // words, another zone by its name.
  const cutOff = liquidity.cutOff
    ? say(`bo.fs.r.cutOff.sentence.${period}`, {
        time: clockOf(liquidity.cutOff.time, locale),
        zone:
          liquidity.cutOff.timeZone === 'Europe/Paris'
            ? say('bo.fs.r.cutOff.paris')
            : liquidity.cutOff.timeZone,
      })
    : ''
  const notice = liquidity.notice ? say(`bo.fs.r.notice.previous_period.${period}`) : ''
  const execution = liquidity.execution ? say('bo.fs.r.execution.next_nav') : ''
  // An evergreen fund whose redemption terms were read, with no end of lock-up, has none
  // (D3: « Aucun blocage »); a fund whose rules give no terms says nothing (#238).
  const from = liquidity.from
    ? w.date(liquidity.from)
    : fund.fundType === 'evergreen' && liquidity.redemption
      ? say('bo.fs.r.from.none')
      : ''
  return (
    <form
      id="bo61r-form"
      className="iv-box"
      aria-labelledby="bo61r-titre"
      action={saveRedemptionsAction}
    >
      <input type="hidden" name="fund" value={fund.id} />
      <input type="hidden" name="frequencyWas" value={liquidity.redemption ?? ''} />
      <input type="hidden" name="capWas" value={liquidity.capBp ?? ''} />
      <input type="hidden" name="fromWas" value={liquidity.from ?? ''} />
      <input type="hidden" name="cutOffWas" value={cutOff} />
      <input type="hidden" name="noticeWas" value={notice} />
      <input type="hidden" name="executionWas" value={execution} />
      <input type="hidden" name="paymentWas" value={liquidity.paymentMonths ?? ''} />
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo61r-titre">
          {say('bo.fs.r.title')}
        </h2>
        <span className="iv-muted">
          {say(fund.fundType === 'evergreen' ? 'bo.fs.r.evergreen' : 'bo.fs.r.closed')}
        </span>
      </div>
      <FieldGrid>
        <Select
          label={say('bo.fs.r.frequency')}
          name="frequency"
          defaultValue={liquidity.redemption ?? ''}
          options={[
            { value: '', label: say('bo.fs.unpublished') },
            ...FREQUENCIES.map((f) => ({ value: f, label: say(`bo.fs.r.freq.${f}`) })),
          ]}
          locale={locale}
        />
        <TextField
          className="iv-fieldgrid__wide"
          label={say('bo.fs.r.cutOff')}
          name="cutOff"
          placeholder={say('bo.fs.unpublished')}
          defaultValue={cutOff}
          locale={locale}
        />
        <TextField
          label={say('bo.fs.r.notice')}
          name="notice"
          placeholder={say('bo.fs.unpublished')}
          help={liquidity.redemption === 'monthly' ? say('bo.fs.r.notice.help') : undefined}
          defaultValue={notice}
          locale={locale}
        />
        <TextField
          className="iv-fieldgrid__wide"
          label={say('bo.fs.r.execution')}
          name="execution"
          placeholder={say('bo.fs.unpublished')}
          defaultValue={execution}
          locale={locale}
        />
        <TextField
          label={say('bo.fs.r.cap')}
          name="cap"
          inputMode="decimal"
          suffix={say('bo.fs.r.cap.unit')}
          help={say('bo.fs.r.cap.help')}
          placeholder={say('bo.fs.unpublished')}
          defaultValue={percentField(liquidity.capBp, locale)}
          locale={locale}
        />
        <TextField
          label={say('bo.fs.r.payment')}
          name="payment"
          inputMode="numeric"
          suffix={say('bo.fs.r.payment.unit')}
          help={say('bo.fs.r.payment.help')}
          placeholder={say('bo.fs.unpublished')}
          defaultValue={liquidity.paymentMonths ?? ''}
          locale={locale}
        />
        <TextField
          className="iv-fieldgrid__wide"
          label={say('bo.fs.r.from')}
          name="from"
          inputMode="numeric"
          help={say('bo.fs.r.from.help')}
          placeholder={say('bo.fs.unpublished')}
          defaultValue={from}
          locale={locale}
        />
      </FieldGrid>
      <div className="iv-box__foot">
        <SaveWhenChanged form="bo61r-form" label={say('bo.fs.save')} />
        <p className="iv-note bo61-note">
          <Icon name="info" />
          <span>{say('bo.fs.r.note')}</span>
        </p>
      </div>
    </form>
  )
}

/** A read `core` could not answer: said, never shown as an empty fund. */
function Unavailable({ w }: { w: Words }) {
  return (
    <Page title={w.say('bo.fs.r.back')}>
      <p className="iv-note">{w.say('bo.fs.unavailable')}</p>
    </Page>
  )
}

/** « 1 920 × 1 080 px, déposée le 03/11/2026 par Sarah B. »: the poster's line, as read. */
function posterLine(poster: Poster | null, w: Words): ShownPoster {
  if (!poster) return null
  const { say, locale } = w
  const n = new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR')
  const filed = say(poster.filedBy ? 'bo.fs.v.poster.filedBy' : 'bo.fs.v.poster.filed', {
    date: w.date(poster.filedAt.slice(0, 10)),
    who: short(poster.filedBy),
  })
  const meta =
    poster.width && poster.height
      ? say('bo.fs.v.poster.meta', {
          size: say('bo.fs.v.poster.size', {
            width: n.format(poster.width),
            height: n.format(poster.height),
          }),
          filed,
        })
      : filed.charAt(0).toUpperCase() + filed.slice(1)
  return { documentId: poster.documentId, title: poster.title, meta }
}

/**
 * « Présentation vidéo »: its address at its host, its title and its poster (#585); « Retirer
 * la vidéo ».
 */
function VideoForm({
  fund,
  poster,
  may,
  w,
}: {
  fund: Sheet
  poster: Poster | null
  may: boolean
  w: Words
}) {
  const { say, locale } = w
  return (
    <form id="bo61v-form" className="iv-box" aria-labelledby="bo61v-titre" action={saveVideoAction}>
      <input type="hidden" name="fund" value={fund.id} />
      <input type="hidden" name="posterWas" value={poster?.documentId ?? ''} />
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo61v-titre">
          {say('bo.fs.v.title')}
        </h2>
        {fund.video ? (
          <Badge tone="success">{say('bo.fs.v.shown')}</Badge>
        ) : (
          <Badge>{say('bo.fs.v.none')}</Badge>
        )}
      </div>
      <FieldGrid>
        <TextField
          className="iv-fieldgrid__wide"
          label={say('bo.fs.v.url')}
          name="videoUrl"
          type="url"
          help={say('bo.fs.v.url.help')}
          defaultValue={fund.video?.url ?? ''}
          disabled={!may}
          locale={locale}
        />
        <TextField
          className="iv-fieldgrid__wide"
          label={say('bo.fs.v.titleField')}
          name="videoTitle"
          help={say('bo.fs.v.titleField.help')}
          defaultValue={fund.video?.title ?? ''}
          maxLength={120}
          disabled={!may}
          locale={locale}
        />
        <PosterField
          fundId={fund.id}
          poster={posterLine(poster, w)}
          disabled={!may}
          locale={locale}
          words={{
            label: say('bo.fs.v.poster'),
            help: say('bo.fs.v.poster.help'),
            replace: say('bo.fs.v.poster.replace'),
            add: say('bo.fs.v.poster.add'),
            size: say('bo.fs.v.poster.size'),
            mine: say('bo.fs.v.poster.mine'),
            mineNoSize: say('bo.fs.v.poster.mineNoSize'),
            sending: say('bo.navs.add.attach.sending'),
            failed: say('bo.fs.add.kid.failed'),
            cap: say('bo.fs.add.kid.cap'),
          }}
        />
      </FieldGrid>
      {may && (
        <div className="iv-box__foot">
          <SaveWhenChanged form="bo61v-form" label={say('bo.fs.save')} />
          {fund.video && (
            <button type="submit" name="remove" value="1" className="iv-button iv-button--tertiary">
              {say('bo.fs.v.remove')}
            </button>
          )}
        </div>
      )}
    </form>
  )
}

/** « 22.1, 22.4 »: the articles a rule's source names. */
const articlesOf = (source: string) =>
  (source.match(/art\.?\s*(.+)$/i)?.[1]?.match(/\d+(?:\.\d+)*/g) ?? []).join(', ')

/**
 * « Rémunération des distributeurs »: each class's rule as the fund's regulations publish it,
 * read only; a class whose rule `core` does not hold says « Non publié ».
 */
function Retrocessions({ fund, rules, w }: { fund: Sheet; rules: RetroRule[]; w: Words }) {
  const { say, locale } = w
  return (
    <Region cls="iv-datatable-wrap" by="bo61d-titre">
      <table className="iv-datatable iv-datatable--compact">
        <caption id="bo61d-titre">
          {say('bo.fs.d.title')}
          <small>{say('bo.fs.d.note')}</small>
        </caption>
        <thead>
          <tr>
            <th scope="col" style={{ width: 72 }}>
              {say('bo.fs.d.col.class')}
            </th>
            <th scope="col">{say('bo.fs.d.col.base')}</th>
            <th scope="col" style={{ width: 250 }}>
              {say('bo.fs.d.col.max')}
            </th>
            <th scope="col" style={{ width: 150 }}>
              {say('bo.fs.d.col.reduced')}
            </th>
            <th scope="col" style={{ width: 160 }}>
              {say('bo.fs.d.col.end')}
            </th>
            <th scope="col" style={{ width: 150 }}>
              {say('bo.fs.d.col.article')}
            </th>
          </tr>
        </thead>
        <tbody>
          {fund.shareClasses.map((c) => {
            const r = rules.find((x) => x.shareClassId === c.id)
            if (!r)
              return (
                <tr key={c.id}>
                  <td>
                    <b>{c.code}</b>
                  </td>
                  {/* No rule in `core` is a rule not published there, never « none ». */}
                  <td colSpan={5}>
                    <span className="iv-muted">{say('bo.fs.unpublished')}</span>
                  </td>
                </tr>
              )
            return (
              <tr key={c.id}>
                <td>
                  <b>{r.code}</b>
                </td>
                <td>
                  {say(`bo.fs.d.base.${r.base}`) || r.base}
                  <span className="bo-sub">
                    {say('bo.fs.d.fee', { rate: rate(r.feeBp, locale) })}
                  </span>
                </td>
                <td>
                  {say(`bo.fs.d.${r.isMaximum ? 'max' : 'equal'}.${r.unit}`, {
                    rate: rate(r.maxBp, locale),
                  })}
                </td>
                <td>
                  {r.pureRegisteredBp === null
                    ? say('bo.fs.d.reduced.none')
                    : say('bo.fs.d.reduced', { rate: rate(r.pureRegisteredBp, locale) })}
                </td>
                <td>{r.validUntil ? w.date(r.validUntil) : say('bo.fs.d.end.none')}</td>
                <td>
                  {articlesOf(r.source) || (
                    <span className="iv-muted">{say('bo.fs.unpublished')}</span>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </Region>
  )
}
