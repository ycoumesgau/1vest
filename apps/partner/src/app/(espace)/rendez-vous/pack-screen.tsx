'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { PageCrumb, PageTitle } from '@1vest/portal/client'
import {
  AiTag,
  Badge,
  type BuilderSection,
  Button,
  ButtonLink,
  Check,
  DateField,
  Dialog,
  Disclosure,
  DocumentBuilder,
  FieldsNote,
  fill,
  IlluHead,
  KeyValue,
  Note,
  Outcome,
  pluralForm,
  Select,
  Skeleton,
  StatusBanner,
  TextArea,
  TextField,
  Toast,
  Toasts,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { clock, day } from '../../../lib/format'
import {
  type Answer,
  FUNDS_MAX,
  type Pack,
  PURPOSE_TEXT_MAX,
  PURPOSES,
  type Purpose,
  type Refusal,
  type ShareMember,
  TEXT_MAX,
} from '../../../lib/meeting-pack-shape'
import { readDay, showDay } from '../../../lib/paper'
import { type Editing, PackPreview, pagesOf, titleOf } from './[id]/pack-preview'
import { ReviewOffer } from './[id]/review-offer'
import {
  assemblePack,
  changeMeeting,
  changeMeetingDate,
  editPack,
  preparePack,
  reviewPack,
  sharePack,
} from './actions'
import {
  companiesOf,
  HouseholdShare,
  householdIn,
  namesOf,
  ofCompanies,
  reachOf,
  type ShareResult,
} from './share-dialog'
import './pack.css'

/**
 * PAR-71 « Dossier de rendez-vous » (D2 v153; v163 `PAR-71-regenerer`; v164 `PAR-71-etats`,
 * `PAR-71-etats-suite`): « Le rendez-vous », then before the first assembly « Préparer le
 * dossier », while it runs « Assemblage du dossier… », after it the DocumentBuilder: « Contenu »
 * to tick and order, « Mot du conseiller », the preview with each text to edit, « J'ai relu ce
 * document », the export and the sharing; « Régénérer avec les données du jour » re-reads the
 * figures and keeps the adviser's texts.
 */

export type Target = {
  kind: 'client' | 'household'
  id: string
  name: string
  /** The client's or the household's file. */
  href: string
  /** « elle est prévenue »: the client is a woman. */
  female: boolean
}

/** A fund the pack may present: the class the firm's agreement opens, by the fund's name. */
export type FundOption = {
  shareClassId: string
  name: string
  /** In the one line « Le rendez-vous » folds into on a phone (D2 v164 state 9). */
  shortName?: string | null
}

/** The phone's width, where « Le rendez-vous » folds into one line (D2 v164 state 9). */
const PHONE = '(max-width: 599.98px)'
const onPhoneChange = (done: () => void) => {
  const media = window.matchMedia(PHONE)
  media.addEventListener('change', done)
  return () => media.removeEventListener('change', done)
}
const usePhone = () =>
  useSyncExternalStore(
    onPhoneChange,
    () => window.matchMedia(PHONE).matches,
    () => false,
  )

type Trouble =
  | 'cap'
  | 'unavailable'
  | 'failed_first'
  | 'failed_write'
  | 'failed_version'
  | 'failed_share'

const say = (key: MessageKey, locale: Locale, values: Record<string, string | number> = {}) =>
  fill(t(key, locale), Object.fromEntries(Object.entries(values).map(([k, v]) => [k, String(v)])))
const counted = (key: string, n: number, locale: Locale, values: Record<string, string> = {}) =>
  say(`${key}.${pluralForm(n, locale)}` as MessageKey, locale, { ...values, count: n })

/** What a refused write says on the page. */
/**
 * The sentence once a household's pack is shared (D2 v167 state 5), by the dialog's rule of whose
 * figures each member reads. A household of one reads like a client's pack, with a company or not
 * (D2 v182 15 a).
 */
function sharedText(
  chosen: ShareMember[],
  members: ShareMember[],
  companies: string[],
): MessageKey {
  const one = chosen.length === 1
  const gender = chosen[0]?.civility === 'Mme' ? 'f' : 'm'
  const reach = reachOf(chosen.length, members, companies)
  const ownCompanies = members[0]?.companies ?? []
  if (one && members.length === 1 && companies.every((c) => ownCompanies.includes(c)))
    return `partner.par71.shared.text.${gender}`
  if (one)
    return `partner.par71.shared.text.one.${reach === 'companies' ? 'companies' : 'household'}.${gender}`
  if (reach === 'other') return 'partner.par71.shared.text.two'
  if (reach === 'others') return 'partner.par71.shared.text.many'
  return `partner.par71.shared.text.many.${reach}`
}

/** A member's line of « Portefeuille »: in their own name, through companies, or both. */
function portfolioLine(m: ShareMember, locale: Locale): string {
  return say(
    m.holderId
      ? m.companies.length > 0
        ? 'partner.par71.shared.both'
        : 'partner.par71.shared.own'
      : 'partner.par71.shared.through',
    locale,
    { name: m.name, companies: companiesOf(m.companies, locale) },
  )
}

function troubleOf(refusal: Refusal, fallback: Trouble): Trouble {
  if (refusal.status === 429 && refusal.feature === 'meeting_packs') return 'cap'
  if (refusal.status === 503 && refusal.error === 'assistant_unavailable') return 'unavailable'
  if (refusal.gate === 'changed') return 'failed_version'
  return fallback
}

/** The texts « Régénérer » keeps and the ones it proposes again (D2 v163, state 1). */
function regenCounts(pack: Pack, locale: Locale) {
  const kept = pack.sections.filter((s) => s.kept && s.kind !== 'fund_presented')
  const hand = kept.filter((s) => s.text && s.textByHand)
  const names = [
    ...(pack.note && pack.noteByHand ? [t('partner.par71.regen.name.note', locale)] : []),
    ...hand.map((s) =>
      say('partner.par71.regen.name.section', locale, { section: titleOf(s, pack, locale) }),
    ),
  ]
  const proposed = kept.length - hand.length + (pack.noteByHand && pack.note ? 0 : 1)
  return { kept: names.length, names, proposed }
}

/** The day in Paris of an instant, as `core` dates « J'ai relu ». */
const parisDay = (iso: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(iso))

function MeetingBox({
  target,
  funds,
  purpose,
  purposeText,
  fundIds,
  date,
  meetingOn,
  locked,
  onPurpose,
  onPurposeText,
  onPurposeTextDone,
  onFund,
  children,
  locale,
}: {
  target: Target
  funds: FundOption[]
  purpose: Purpose | ''
  purposeText: string
  fundIds: string[]
  /** « Date du rendez-vous » (D2 v182 14 a, 14 b), once there is a pack. */
  date?: React.ReactNode
  /** Its day, in the line « Le rendez-vous » folds into on a phone (D2 v182 14 c). */
  meetingOn?: string | null
  locked: boolean
  onPurpose: (purpose: Purpose) => void
  onPurposeText: (text: string) => void
  onPurposeTextDone: () => void
  onFund: (id: string, on: boolean) => void
  children?: React.ReactNode
  locale: Locale
}) {
  const helpId = useId()
  const phone = usePhone()
  const optional = <span className="iv-muted">{t('partner.par71.meeting.optional', locale)}</span>
  const fields = (
    <div className="iv-fieldgrid">
      <Select
        label={t('partner.par71.meeting.for', locale)}
        options={[{ value: target.id, label: target.name }]}
        value={target.id}
        disabled={locked}
        help={locked ? t('partner.par71.meeting.locked', locale) : undefined}
        onChange={() => undefined}
        locale={locale}
      />
      <Select
        label={t('partner.par71.meeting.purpose', locale)}
        placeholder={t('partner.par71.meeting.purpose.choose', locale)}
        options={PURPOSES.map((p) => ({
          value: p,
          label: t(`partner.pack.purpose.${p}`, locale),
        }))}
        value={purpose}
        onChange={(event) => onPurpose(event.target.value as Purpose)}
        locale={locale}
      />
      {purpose === 'other' && (
        <TextField
          className="par-pack__wide"
          label={t('partner.par71.meeting.purpose_text', locale)}
          value={purposeText}
          maxLength={PURPOSE_TEXT_MAX}
          help={say('partner.par71.meeting.purpose_text.help', locale, {
            n: purposeText.length,
            max: PURPOSE_TEXT_MAX,
          })}
          onChange={(event) => onPurposeText(event.target.value)}
          onBlur={onPurposeTextDone}
          locale={locale}
        />
      )}
      {date}
      <fieldset className="iv-field par-pack__funds">
        <legend className="iv-field__label">
          {t('partner.par71.meeting.funds', locale)} {optional}
        </legend>
        <div className="iv-vstack">
          {funds.map((f) => {
            const on = fundIds.includes(f.shareClassId)
            return (
              <Check
                key={f.shareClassId}
                label={f.name}
                checked={on}
                disabled={!on && fundIds.length >= FUNDS_MAX}
                aria-describedby={helpId}
                onChange={(event) => onFund(f.shareClassId, event.target.checked)}
              />
            )
          })}
        </div>
        <p className="iv-field__help" id={helpId}>
          {funds.length > 0
            ? t('partner.par71.meeting.funds.help', locale)
            : t('partner.par71.meeting.funds.none', locale)}
        </p>
      </fieldset>
    </div>
  )
  // On a phone, once assembled: one line that opens, whom, what and which funds (v164 state 9).
  if (phone && locked) {
    const line = [
      target.name,
      purpose === 'other' && purposeText.trim()
        ? purposeText.trim()
        : purpose
          ? t(`partner.pack.purpose.${purpose}`, locale)
          : null,
      // The meeting's day, once there is one: none before the review (D2 v182 14 c).
      meetingOn ? day(meetingOn, locale) : null,
      ...funds.filter((f) => fundIds.includes(f.shareClassId)).map((f) => f.shortName ?? f.name),
    ].filter(Boolean)
    return (
      <section className="iv-box" aria-label={t('partner.par71.meeting', locale)}>
        <Disclosure
          plain
          summary={
            <span className="iv-t-footnote">
              <b>{t('partner.par71.meeting', locale)}</b>
              {line.map((part) => ` · ${part}`).join('')}
            </span>
          }
        >
          <FieldsNote locale={locale} />
          {fields}
        </Disclosure>
        {children}
      </section>
    )
  }
  return (
    <section className="iv-box" aria-label={t('partner.par71.meeting', locale)}>
      <h2 className="iv-box__title">{t('partner.par71.meeting', locale)}</h2>
      <FieldsNote locale={locale} />
      {fields}
      {children}
    </section>
  )
}

export function PackScreen({
  target,
  funds,
  pack,
  locale,
}: {
  target: Target
  funds: FundOption[]
  pack: Pack | null
  locale: Locale
}) {
  const router = useRouter()
  const [purpose, setPurpose] = useState<Purpose | ''>(pack?.purpose ?? '')
  const [purposeText, setPurposeText] = useState(pack?.purposeText ?? '')
  const [fundIds, setFundIds] = useState<string[]>(pack?.funds.map((f) => f.shareClassId) ?? [])
  const [busy, setBusy] = useState(false)
  const [trouble, setTrouble] = useState<Trouble | null>(null)
  const [order, setOrder] = useState<Pack['sections'] | null>(null)
  const [editing, setEditing] = useState<Editing>(null)
  const [note, setNote] = useState(pack?.note ?? '')
  const [page, setPage] = useState(1)
  const [asking, setAsking] = useState(false)
  const positionsId = useId()
  const changedId = useId()
  const [done, setDone] = useState<{ kept: number; proposed: number; at: string } | null>(null)
  const [shared, setShared] = useState<string | null>(null)
  // A household's pack: the members it was shared with (D2 v164 `PAR-71-etats` state 5).
  const [sharedWith, setSharedWith] = useState<ShareMember[] | null>(null)
  // A household of one member who holds in their own name (D2 v182 15 a): its holder, unless the
  // pack also reads a company the member does not hold through (15 h below).
  const only = target.kind === 'household' ? pack?.share.members : undefined
  const alone =
    only?.length === 1 && (pack?.share.companies ?? []).every((c) => only[0]?.companies.includes(c))
      ? (only[0]?.holderId ?? null)
      : null
  // A household of one whose pack also reads companies the member is no longer linked to (D2
  // v192 15 h, 15 i): a confirmation that names them, then the client's outcome with them.
  const lone = only?.length === 1 && only[0]?.holderId ? only[0] : undefined
  const formerCompanies = lone
    ? (pack?.share.companies ?? []).filter((c) => !lone.companies.includes(c))
    : []
  const former =
    lone && formerCompanies.length > 0 ? { member: lone, companies: formerCompanies } : undefined
  // A household where no member holds in their own name (D2 v182 15 f): nobody to share with.
  const nobody =
    target.kind === 'household' && (pack?.share.members ?? []).every((m) => !m.holderId)
  const nobodyId = useId()
  const [sharing, setSharing] = useState(false)
  const [offered, setOffered] = useState<{ householdId: string; personIds: string[] } | null>(null)
  // « J'ai relu » ticked or unticked here, until the pack read again says so.
  const [ticked, setTicked] = useState<boolean | null>(null)
  // « Date du rendez-vous » as typed, its refusal, and the day the review moved to (D2 v182).
  const [dateText, setDateText] = useState(pack?.meetingOn ? showDay(pack.meetingOn) : '')
  const [dateError, setDateError] = useState<string | null>(null)
  const [reviewMoved, setReviewMoved] = useState<string | null>(null)
  const regen = useRef<{ kept: number; proposed: number } | null>(null)

  // The page's pack is the server's; the order and ticks written wait for it (optimistic).
  const version = pack?.version
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new version of the pack resets what the page held
  useEffect(() => {
    setOrder(null)
    setTicked(null)
    setNote(pack?.note ?? '')
    setDateText(pack?.meetingOn ? showDay(pack.meetingOn) : '')
  }, [version])

  // While an assembly runs, the page reads the pack again every 2 s (D2 v164, state 1).
  const running = pack?.assembly === 'running'
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => router.refresh(), 2000)
    return () => clearInterval(timer)
  }, [running, router])

  // A regeneration this page asked that ended: its banner, with the counts it announced.
  useEffect(() => {
    if (!pack || pack.assembly === 'running' || !regen.current) return
    if (pack.assembly === 'done' && pack.assembledAt) {
      setDone({ ...regen.current, at: pack.assembledAt })
      setPage(1)
    }
    regen.current = null
  }, [pack])

  const stopped = trouble === 'cap' || trouble === 'unavailable'
  const crumbs = (
    <>
      <PageTitle title={t('partner.pack.title', locale)} />
      <PageCrumb
        items={[
          { label: t('partner.clients.title', locale), href: '/clients' },
          { label: target.name, href: target.href },
        ]}
        current={t('partner.par71.crumb', locale)}
      />
    </>
  )

  const answered = <T,>(answer: Answer<T>, fallback: Trouble): answer is { ok: true; value: T } => {
    if (answer.ok) return true
    // The holders or the meeting changed meanwhile (a race): the page reads the pack again, and
    // its banner says what to do (D2 v168 13 a).
    if (answer.refusal.gate === 'needs_regeneration') {
      setTrouble(null)
      router.refresh()
      return false
    }
    setTrouble(troubleOf(answer.refusal, fallback))
    return false
  }

  const banners = (
    <>
      {trouble === 'cap' && (
        <StatusBanner tone="warning" wide title={t('partner.par71.cap', locale)} locale={locale}>
          {` ${t('partner.par71.cap.text', locale)}`}
        </StatusBanner>
      )}
      {trouble === 'unavailable' && (
        <StatusBanner
          tone="warning"
          wide
          title={t('partner.par71.unavailable', locale)}
          locale={locale}
        >
          {` ${t('partner.par71.unavailable.text', locale)}`}
        </StatusBanner>
      )}
    </>
  )

  // ---------- Before the first assembly (D2 v164 `PAR-71-etats-suite`, states 1, 4, 5, 6) ----------
  if (!pack) {
    const ready = purpose !== '' && (purpose !== 'other' || purposeText.trim() !== '')
    const prepare = async () => {
      if (!ready || busy || stopped) return
      setBusy(true)
      setTrouble(null)
      const answer = await preparePack({
        ...(target.kind === 'client' ? { holderId: target.id } : { householdId: target.id }),
        purpose: purpose as Purpose,
        ...(purpose === 'other' ? { purposeText } : {}),
        fundIds: funds.map((f) => f.shareClassId).filter((id) => fundIds.includes(id)),
      })
      if (answered(answer, 'failed_first')) {
        router.replace(`/rendez-vous/${answer.value.id}`)
        return
      }
      setBusy(false)
    }
    const noteText =
      purpose === 'other' && purposeText.trim() === ''
        ? t('partner.par71.prepare.purpose_text', locale)
        : t('partner.par71.prepare.note', locale)
    return (
      <div className="iv-vstack par-page par-pack">
        {crumbs}
        <div className="par-head">
          <p className="iv-t-body iv-muted">{t('partner.par71.intro', locale)}</p>
        </div>
        <MeetingBox
          target={target}
          funds={funds}
          purpose={purpose}
          purposeText={purposeText}
          fundIds={fundIds}
          locked={false}
          onPurpose={setPurpose}
          onPurposeText={setPurposeText}
          onPurposeTextDone={() => undefined}
          onFund={(id, on) =>
            setFundIds((ids) => (on ? [...ids, id] : ids.filter((x) => x !== id)))
          }
          locale={locale}
        >
          <div className="iv-hstack par-pack__prepare">
            <Button
              icon="assistant"
              aria-disabled={!ready || busy || stopped || undefined}
              onClick={prepare}
            >
              {t('partner.par71.prepare', locale)}
            </Button>
            <span className="iv-t-footnote iv-muted">{noteText}</span>
          </div>
        </MeetingBox>
        <div className={trouble ? 'iv-box' : 'iv-box par-pack__empty'}>
          {trouble === 'failed_first' ? (
            <StatusBanner
              tone="error"
              wide
              title={t('partner.par71.failed.first', locale)}
              actions={
                <Button variant="secondary" size="sm" icon="refresh" onClick={prepare}>
                  {t('partner.par71.retry', locale)}
                </Button>
              }
              locale={locale}
            >
              {` ${t('partner.par71.failed.first.text', locale)}`}
            </StatusBanner>
          ) : stopped ? (
            banners
          ) : (
            <p className="iv-t-footnote iv-muted">{t('partner.par71.prepare.empty', locale)}</p>
          )}
        </div>
        <Note>{t('partner.par71.figures.note', locale)}</Note>
      </div>
    )
  }

  // ---------- The pack ----------
  const id = pack.id
  const sections = order ?? pack.sections
  const view: Pack = { ...pack, sections }
  const pages = pagesOf(view)
  const shown = Math.min(page, pages)
  const assembledAt = pack.assembledAt
    ? say('partner.par71.assembled_at', locale, {
        date: day(pack.assembledAt, locale),
        time: clock(pack.assembledAt, locale),
      })
    : null
  const reviewed = ticked ?? (pack.validatedAt !== null && !pack.needsRegeneration)
  // What keeps the pack from being read: core refuses « J'ai relu » until « Régénérer ».
  const blockedBy = pack.needsRegeneration
    ? pack.holdersChanged
      ? positionsId
      : pack.meetingChangedAt
        ? changedId
        : undefined
    : undefined
  const firstFailed = pack.assembly === 'failed' && !pack.assembledAt
  const againFailed = pack.assembly === 'failed' && Boolean(pack.assembledAt)

  const write = async (
    input: Parameters<typeof editPack>[1],
    then?: () => void,
  ): Promise<boolean> => {
    setBusy(true)
    setTrouble(null)
    const answer = await editPack(id, input)
    setBusy(false)
    if (!answered(answer, 'failed_write')) {
      setOrder(null)
      return false
    }
    then?.()
    router.refresh()
    return true
  }

  const saveMeeting = async (next: {
    purpose: Purpose | ''
    purposeText: string
    fundIds: string[]
  }) => {
    if (next.purpose === '' || (next.purpose === 'other' && next.purposeText.trim() === '')) return
    setBusy(true)
    setTrouble(null)
    const answer = await changeMeeting(id, {
      purpose: next.purpose,
      purposeText: next.purpose === 'other' ? next.purposeText : null,
      fundIds: funds.map((f) => f.shareClassId).filter((x) => next.fundIds.includes(x)),
    })
    setBusy(false)
    if (answered(answer, 'failed_write')) router.refresh()
  }

  /**
   * « Date du rendez-vous » left (D2 v182 14 b): saved alone, with no new reading; empty, the day
   * of the review. A day after today is refused under the field; the review that follows it says
   * where it moved (14 e).
   */
  const saveDate = async () => {
    const text = dateText.trim()
    const asked = text === '' ? null : readDay(text)
    if (text !== '' && !asked) {
      setDateError(t('partner.paper.date.invalid', locale))
      return
    }
    setDateError(null)
    if (asked === (pack.meetingOn ?? null)) return
    setBusy(true)
    setTrouble(null)
    const answer = await changeMeetingDate(id, asked)
    setBusy(false)
    if (!answer.ok) {
      const field = answer.refusal.fields?.meetingOn
      if (field === 'future' || field === 'invalid') {
        setDateError(
          t(
            field === 'future' ? 'partner.par71.meeting.date.future' : 'partner.paper.date.invalid',
            locale,
          ),
        )
        return
      }
      // Another year while the review follows (D2 v190 14 g): said under the field, which keeps
      // what was typed; the saved date and the cover do not change.
      if (answer.refusal.error === 'review_other_year' && pack.review) {
        setDateError('review_other_year')
        return
      }
      answered(answer, 'failed_write')
      setDateText(pack.meetingOn ? showDay(pack.meetingOn) : '')
      return
    }
    setReviewMoved(answer.value.reviewOn ?? null)
    router.refresh()
  }

  const assemble = async () => {
    if (busy || stopped) return
    setBusy(true)
    setTrouble(null)
    const counts = regenCounts(view, locale)
    const answer = await assemblePack(id)
    setBusy(false)
    setAsking(false)
    if (answered(answer, 'failed_write')) {
      regen.current = pack.assembledAt ? { kept: counts.kept, proposed: counts.proposed } : null
      setDone(null)
      setEditing(null)
      router.refresh()
    }
  }

  const saveText = (text: string) => {
    if (!editing) return
    const key = editing.key
    void write(
      {
        sections: sections.map((s) => ({
          key: s.key,
          kept: s.kept,
          ...(s.key === key ? { text } : {}),
        })),
      },
      () => setEditing(null),
    )
  }

  const builderSections: BuilderSection[] = sections.map((s) => {
    const label = titleOf(s, pack, locale)
    let badge: React.ReactNode
    if (pack.regenerated) {
      if (!s.kept) badge = <Badge tone="plain">{t('partner.par71.badge.off', locale)}</Badge>
      else if (s.kind !== 'fund_presented' && s.text && s.textByHand && s.factsChanged)
        badge = <Badge tone="warning">{t('partner.par71.badge.reread', locale)}</Badge>
      else if (s.kind !== 'fund_presented' && !s.textByHand)
        badge = (
          <Badge tone="plain">
            <AiTag locale={locale} /> {t('partner.par71.badge.proposed', locale)}
          </Badge>
        )
      else badge = <Badge tone="plain">{t('partner.par71.badge.figures', locale)}</Badge>
    }
    return { id: s.key, label, on: s.kept, ...(badge ? { badge } : {}) }
  })

  const counts = regenCounts(view, locale)
  const dialog = (
    <Dialog
      open={asking}
      onClose={() => setAsking(false)}
      title={t('partner.par71.regen.title', locale)}
      wide
      stack
      actions={
        <>
          <Button variant="secondary" onClick={() => setAsking(false)}>
            {t('partner.par71.regen.cancel', locale)}
          </Button>
          <Button icon="refresh" aria-disabled={busy || undefined} onClick={assemble}>
            {t('partner.par71.regen.short', locale)}
          </Button>
        </>
      }
      locale={locale}
    >
      <p>{t('partner.par71.regen.lead', locale)}</p>
      <ul className="iv-t-body par-pack__counts">
        <li>
          <b>{t('partner.par71.regen.kept', locale)}</b>{' '}
          {counts.kept === 0
            ? t('partner.par71.regen.kept.none', locale)
            : counted('partner.par71.regen.kept.text', counts.kept, locale, {
                names: counts.names.join(', '),
              })}
        </li>
        <li>
          <b>{t('partner.par71.regen.proposed', locale)}</b>{' '}
          {counts.proposed === 0
            ? t('partner.par71.regen.proposed.none', locale)
            : counted('partner.par71.regen.proposed.text', counts.proposed, locale)}
        </li>
      </ul>
      <p className="iv-t-footnote iv-muted">
        {say(
          target.kind === 'client'
            ? `partner.par71.regen.foot.${target.female ? 'f' : 'm'}`
            : 'partner.par71.regen.foot',
          locale,
          { name: pack.for.name },
        )}
      </p>
    </Dialog>
  )

  const head = (
    <div className="par-head">
      <p className="iv-t-body iv-muted">{t('partner.par71.intro', locale)}</p>
      {pack.assembledAt && (
        <div className="iv-vstack par-head__text par-pack__regen">
          <Button
            variant="secondary"
            icon="refresh"
            disabled={running || stopped}
            aria-haspopup="dialog"
            onClick={() => setAsking(true)}
          >
            {t('partner.par71.regenerate', locale)}
          </Button>
          {assembledAt && <span className="iv-t-footnote iv-muted">{assembledAt}</span>}
        </div>
      )}
    </div>
  )

  const doneBanner = done && (
    <StatusBanner
      tone="success"
      wide
      title={say('partner.par71.regen.done', locale, { date: day(done.at, locale) })}
      onDismiss={() => setDone(null)}
      locale={locale}
    >
      {` ${say('partner.par71.regen.done.text', locale, {
        kept:
          done.kept === 0
            ? t('partner.par71.regen.done.kept.none', locale)
            : counted('partner.par71.regen.done.kept', done.kept, locale),
        proposed:
          done.proposed === 0
            ? t('partner.par71.regen.done.proposed.none', locale)
            : counted('partner.par71.regen.done.proposed', done.proposed, locale),
      })}`}
    </StatusBanner>
  )

  const failedBanner = (first: boolean) => (
    <StatusBanner
      tone="error"
      wide
      title={t(first ? 'partner.par71.failed.first' : 'partner.par71.failed.again', locale)}
      actions={
        <Button
          variant="secondary"
          size="sm"
          icon="refresh"
          disabled={busy || stopped}
          onClick={assemble}
        >
          {t('partner.par71.retry', locale)}
        </Button>
      }
      locale={locale}
    >
      {` ${
        first
          ? t('partner.par71.failed.first.text', locale)
          : say('partner.par71.failed.again.text', locale, {
              date: day(pack.assembledAt ?? '', locale),
              time: clock(pack.assembledAt ?? new Date().toISOString(), locale),
            })
      }`}
    </StatusBanner>
  )

  const writeBanner = trouble &&
    ['failed_write', 'failed_version', 'failed_share'].includes(trouble) && (
      <StatusBanner tone="error" wide locale={locale}>
        {t(
          trouble === 'failed_version'
            ? 'partner.par71.failed.version'
            : trouble === 'failed_share'
              ? 'partner.par71.failed.share'
              : 'partner.par71.failed.write',
          locale,
        )}
      </StatusBanner>
    )

  const meetingOn = pack.meetingOn ?? null
  const dateHelp = pack.review
    ? pack.review.follows && meetingOn
      ? say('partner.par71.meeting.date.help.follows', locale, {
          date: day(meetingOn, locale),
          name: target.name,
        })
      : say('partner.par71.meeting.date.help.own', locale, { name: target.name })
    : !meetingOn
      ? t('partner.par71.meeting.date.help.empty', locale)
      : pack.validatedAt && meetingOn === parisDay(pack.validatedAt)
        ? t('partner.par71.meeting.date.help.read', locale)
        : say('partner.par71.meeting.date.help.other', locale, { date: day(meetingOn, locale) })
  // D2 v190 14 g: « sa fiche » opens the client's file (PAR-21), where the review is changed.
  const otherYear = (() => {
    if (dateError !== 'review_other_year' || !pack.review) return null
    const year = pack.review.on.slice(0, 4)
    const [before = '', after = ''] = say('partner.par71.meeting.date.other_year', locale, {
      year,
      name: target.name,
    }).split('{{link}}')
    return (
      <>
        {before}
        <NextLink className="iv-link" href={target.href}>
          {t('partner.par71.meeting.date.other_year.link', locale)}
        </NextLink>
        {after}
      </>
    )
  })()
  const meeting = (
    <MeetingBox
      target={target}
      funds={funds}
      purpose={purpose}
      purposeText={purposeText}
      fundIds={fundIds}
      meetingOn={meetingOn}
      date={
        <DateField
          label={
            <>
              {t('partner.par71.meeting.date', locale)}{' '}
              <span className="iv-muted">{t('partner.par71.meeting.optional', locale)}</span>
            </>
          }
          value={dateText}
          onChange={(event) => {
            setDateText(event.target.value)
            setDateError(null)
          }}
          onBlur={() => void saveDate()}
          help={dateHelp}
          error={
            otherYear ?? (dateError === 'review_other_year' ? undefined : dateError) ?? undefined
          }
          locale={locale}
        />
      }
      locked
      onPurpose={(p) => {
        setPurpose(p)
        void saveMeeting({ purpose: p, purposeText, fundIds })
      }}
      onPurposeText={setPurposeText}
      onPurposeTextDone={() => {
        if (purposeText.trim() !== (pack.purposeText ?? ''))
          void saveMeeting({ purpose, purposeText, fundIds })
      }}
      onFund={(fund, on) => {
        const next = on ? [...fundIds, fund] : fundIds.filter((x) => x !== fund)
        setFundIds(next)
        void saveMeeting({ purpose, purposeText, fundIds: next })
      }}
      locale={locale}
    >
      {pack.needsRegeneration && pack.meetingChangedAt && !pack.holdersChanged && !running && (
        <div className="par-pack__changed" id={changedId}>
          <StatusBanner
            tone="warning"
            wide
            title={t('partner.par71.changed', locale)}
            actions={
              <Button
                size="sm"
                icon="refresh"
                disabled={stopped}
                aria-haspopup="dialog"
                onClick={() => setAsking(true)}
              >
                {t('partner.par71.regen.short', locale)}
              </Button>
            }
            locale={locale}
          >
            {` ${t('partner.par71.changed.text', locale)}`}
          </StatusBanner>
        </div>
      )}
    </MeetingBox>
  )

  let body: React.ReactNode
  if (running) {
    body = (
      <section className="iv-box iv-vstack par-pack__running">
        <IlluHead state="progress" title={t('partner.par71.assembling', locale)}>
          {say('partner.par71.assembling.text', locale, { name: pack.for.name })}
        </IlluHead>
        <Skeleton height={240} />
      </section>
    )
  } else if (firstFailed) {
    body = <div className="iv-box">{stopped ? banners : failedBanner(true)}</div>
  } else if (shared) {
    body = (
      <div className="iv-vstack par-pack__shared">
        {sharedWith && (alone || former) ? (
          // A household of one: the client's sentence and name, and its portfolio (D2 v182 15 a);
          // with the companies it is no longer linked to, named (v192 15 i).
          <>
            <Outcome
              state="resolved"
              title={say(
                `partner.par71.shared.${sharedWith[0]?.civility === 'Mme' ? 'f' : 'm'}`,
                locale,
                { name: shared },
              )}
            >
              {former
                ? say(
                    `partner.par71.shared.former.${former.member.civility === 'Mme' ? 'f' : 'm'}`,
                    locale,
                    { companies: ofCompanies(former.companies, locale) },
                  )
                : t(sharedText(sharedWith, pack.share.members, pack.share.companies ?? []), locale)}
            </Outcome>
            <KeyValue
              items={[
                { label: t('partner.par71.shared.for', locale), value: shared },
                { label: t('partner.par71.shared.with', locale), value: shared },
                {
                  label: t('partner.par71.shared.portfolio', locale),
                  value: former
                    ? say(
                        `partner.par71.shared.former.portfolio.${former.companies.length > 1 ? 'many' : 'one'}`,
                        locale,
                        {
                          line: portfolioLine(former.member, locale),
                          companies: companiesOf(former.companies, locale),
                        },
                      )
                    : pack.share.members.map((m) => portfolioLine(m, locale)).join(', '),
                },
              ]}
            />
          </>
        ) : sharedWith ? (
          <>
            <Outcome
              state="resolved"
              title={say(
                `partner.par71.shared.household${householdIn(target.name, locale).of}`,
                locale,
                {
                  household: householdIn(target.name, locale).name,
                  names: shared,
                },
              )}
            >
              {t(sharedText(sharedWith, pack.share.members, pack.share.companies ?? []), locale)}
            </Outcome>
            <KeyValue
              items={[
                {
                  label: t('partner.par71.shared.for', locale),
                  value: say('partner.par71.shared.for.value', locale, {
                    household: target.name,
                    names: namesOf(pack.share.members, locale),
                  }),
                },
                {
                  label: t('partner.par71.shared.with', locale),
                  value: sharedWith.map((m) => m.name).join(', '),
                },
                {
                  label: t('partner.par71.shared.portfolio', locale),
                  value: say('partner.par71.shared.portfolio.value', locale, {
                    lines: pack.share.members.map((m) => portfolioLine(m, locale)).join(', '),
                  }),
                },
              ]}
            />
          </>
        ) : (
          <Outcome
            state="resolved"
            title={say(`partner.par71.shared.${target.female ? 'f' : 'm'}`, locale, {
              name: shared,
            })}
          >
            {t(`partner.par71.shared.text.${target.female ? 'f' : 'm'}`, locale)}
          </Outcome>
        )}
        <div className="iv-hstack par-pack__actions">
          <ButtonLink variant="secondary" size="sm" href={target.href}>
            {t(
              target.kind === 'client' || alone || former
                ? 'partner.par71.shared.back'
                : 'partner.par71.shared.back.household',
              locale,
            )}
          </ButtonLink>
          <Button
            variant="tertiary"
            size="sm"
            onClick={() => {
              setShared(null)
              setSharedWith(null)
            }}
          >
            {t('partner.par71.shared.reopen', locale)}
          </Button>
        </div>
        {offered && (
          <ReviewOffer
            packId={id}
            review={offered}
            name={shared}
            meetingOn={meetingOn}
            validatedAt={pack.validatedAt}
            locale={locale}
          />
        )}
      </div>
    )
  } else {
    body = (
      <>
        <DocumentBuilder
          label={t('partner.par71.content.label', locale)}
          title={t('partner.par71.content.title', locale)}
          hint={t('partner.par71.content.hint', locale)}
          titleAs="h2"
          sections={builderSections}
          onChange={(next) => {
            const byKey = new Map(sections.map((s) => [s.key, s]))
            const updated = next.flatMap((b) => {
              const s = byKey.get(b.id)
              return s ? [{ ...s, kept: b.on }] : []
            })
            setOrder(updated)
            void write({ sections: updated.map((s) => ({ key: s.key, kept: s.kept })) })
          }}
          preview={
            <PackPreview
              pack={view}
              page={shown}
              editing={editing}
              onEdit={(key) => {
                const s = sections.find((x) => x.key === key)
                setEditing(key && s ? { key, text: s.text ?? '' } : null)
              }}
              onEditing={(text) => setEditing((e) => (e ? { ...e, text } : e))}
              onSave={() => saveText(editing?.text.trim() ?? '')}
              onClear={() => saveText('')}
              busy={busy}
              locale={locale}
            />
          }
          page={shown}
          pages={pages}
          onPage={(n) => {
            setEditing(null)
            setPage(n)
          }}
          reviewed={reviewed}
          onReviewed={async (value) => {
            // Waiting for « Régénérer »: the check is closed, and nothing is sent if it is reached.
            if (busy || (value && blockedBy)) return
            setBusy(true)
            setTrouble(null)
            setTicked(value)
            const answer = await reviewPack(id, value, pack.version)
            setBusy(false)
            if (!answer.ok) setTicked(null)
            if (answered(answer, 'failed_write')) {
              setDone(null)
              router.refresh()
            }
          }}
          onShare={
            target.kind === 'client'
              ? async () => {
                  if (busy) return
                  setBusy(true)
                  setTrouble(null)
                  const answer = await sharePack(id)
                  setBusy(false)
                  if (answered(answer, 'failed_share')) {
                    setShared(answer.value.documents[0]?.name ?? pack.for.name)
                    setOffered(answer.value.review ?? null)
                    router.refresh()
                  }
                }
              : alone
                ? // A household of one shares as a client's pack: no dialog (D2 v182 15 a).
                  () => void shareWith([alone])
                : // A household's pack: the members, chosen in a dialog (D2 v167 11 a).
                  () => {
                    if (!busy) setSharing(true)
                  }
          }
          shareHasPopup={target.kind === 'household' && !alone && !nobody ? 'dialog' : undefined}
          shareBlockedBy={nobody ? nobodyId : undefined}
          onExport={() => {
            window.location.assign(`/rendez-vous/${id}/pdf`)
          }}
          aside={
            <div className="par-pack__aside">
              <TextArea
                label={t('partner.par71.note', locale)}
                optional
                value={note}
                onChange={setNote}
                onBlur={() => {
                  if (note.trim() !== (pack.note ?? '')) void write({ note })
                }}
                maxLength={TEXT_MAX}
                rows={4}
                help={
                  pack.note && !pack.noteByHand ? (
                    <>
                      <AiTag locale={locale} /> {t('partner.par71.note.ai', locale)}
                    </>
                  ) : pack.note && pack.noteByHand ? (
                    t('partner.par71.note.hand', locale)
                  ) : undefined
                }
                locale={locale}
              />
            </div>
          }
          why={
            reviewed
              ? undefined
              : done
                ? t('partner.par71.regen.unticked', locale)
                : t('partner.par71.why', locale)
          }
          blockedBy={blockedBy}
          locale={locale}
        />
        {nobody && (
          // D2 v182 15 f: under the foot, the reason the share button is closed by.
          <p className="iv-t-footnote iv-muted" id={nobodyId}>
            {t('partner.par71.share.nobody', locale)}
          </p>
        )}
      </>
    )
  }

  // « Partager avec … » in a household's dialog: shared, refused because the household changed
  // (D2 v169 13 e, the dialog says it and the page reads the pack again), or failed.
  const shareWith = async (holderIds: string[]): Promise<ShareResult> => {
    if (busy) return 'failed'
    setBusy(true)
    setTrouble(null)
    const answer = await sharePack(id, holderIds)
    setBusy(false)
    if (answer.ok) {
      const list = pack.share.members.filter((m) => m.holderId && holderIds.includes(m.holderId))
      setShared(namesOf(list, locale))
      setSharedWith(list)
      setOffered(answer.value.review ?? null)
      setSharing(false)
      router.refresh()
      return 'shared'
    }
    if (answer.refusal.gate === 'needs_regeneration') {
      router.refresh()
      return 'needs_regeneration'
    }
    setTrouble(troubleOf(answer.refusal, 'failed_share'))
    setSharing(false)
    return 'failed'
  }

  // The holders changed since the assembly (D2 v168 13 a, 13 d; with the meeting, 13 b): one
  // banner atop the page until « Régénérer », which the reading, export and sharing wait for.
  const positionsBanner = pack.holdersChanged && !running && (
    <div id={positionsId}>
      <StatusBanner
        tone="warning"
        wide
        title={t('partner.par71.positions', locale)}
        actions={
          <Button
            size="sm"
            icon="refresh"
            disabled={stopped}
            aria-haspopup="dialog"
            onClick={() => setAsking(true)}
          >
            {t('partner.par71.regen.short', locale)}
          </Button>
        }
        locale={locale}
      >
        {` ${t(
          `partner.par71.positions.${pack.meetingChangedAt ? 'both.' : ''}${
            target.kind === 'client' ? 'client' : 'household'
          }`,
          locale,
        )}`}
      </StatusBanner>
    </div>
  )

  return (
    <div className="iv-vstack par-page par-pack">
      {crumbs}
      {head}
      {positionsBanner}
      {doneBanner}
      {againFailed && !running && failedBanner(false)}
      {!firstFailed && banners}
      {writeBanner}
      {meeting}
      {reviewMoved && (
        <Toasts>
          <Toast onClose={() => setReviewMoved(null)} locale={locale}>
            {say('partner.par71.meeting.date.moved', locale, {
              name: target.name,
              date: day(reviewMoved, locale),
            })}
          </Toast>
        </Toasts>
      )}
      {body}
      <Note>{t('partner.par71.figures.note', locale)}</Note>
      {dialog}
      {target.kind === 'household' && (
        <HouseholdShare
          open={sharing}
          household={target.name}
          members={pack.share.members}
          companies={pack.share.companies ?? []}
          former={former}
          busy={busy}
          onShare={shareWith}
          onRegenerate={() => setAsking(true)}
          onClose={() => setSharing(false)}
          locale={locale}
        />
      )}
    </div>
  )
}
