import { short, type Words } from './formats'

/**
 * BO-45 « Revues et mises à jour » (D3 v145 `BO-45-revues`, v172 `BO-45-etats`, `BO-45-lever`,
 * `BO-45-campagne`; #574): the files kept up to date as `core` gives them (`GET
 * /v1/backoffice/file-reviews`, ADR `2026-12-05-file-reviews.md`), and what the page says of
 * each. Pure: the page and its tests read the same sentences.
 */

export type ReviewBucket = 'overdue' | 'within30Days' | 'within90Days' | 'later'

type Decision = { at: string; byUserId: string | null; reason: string | null }

export type ReviewFile = {
  fileId: string
  holderId: string
  holderName: string | null
  holderType: string | null
  civility: string | null
  channel: string | null
  firm: { id: string; name: string | null } | null
  status: string
  nextReviewAt: string | null
  /** The day it is due: its review, or the day a declared change must be answered by. */
  dueOn: string | null
  vigilanceLevel: string | null
  escalationState: string
  bucket: ReviewBucket
  update: {
    since: string
    change: {
      kind: string
      residenceCountry?: string | null
      declaredOn?: string | null
    } | null
    answerBy: string | null
    sentAt: string | null
  } | null
  openedEarly: boolean
  endingBlock: { kind: string; validUntil: string | null; byHolder?: boolean } | null
  nextReminderAt: string | null
  reminders: { count: number; lastAt: string | null; dates: string[] }
  adviserToldAt: string | null
  complianceReviewAt: string | null
  restrictionProposedAt: string | null
  restriction: Decision | null
  restrictionLifted: Decision | null
  positions: {
    fundName: string | null
    fundShortName: string | null
    shareClass: string | null
    lastIssuedOn: string | null
  }[]
}

export type FileReviews = {
  asOf: string
  upToDate: { count: number; total: number }
  byReviewDate: Record<ReviewBucket, number>
  byBlock: {
    kind: string
    upToDate: number
    pendingValidation: number
    updateExpected: number
  }[]
  files: ReviewFile[]
}

/** The page's three lists (« En retard », « Dans les 90 jours », « Tous »). */
export const VIEWS = ['retard', 'bientot', 'tous'] as const
export type ReviewView = (typeof VIEWS)[number]

/**
 * A file's tab: « En retard » and « Dans les 90 jours » by its bucket, the update still to obtain
 * (approved or waiting for its holder); « Mise à jour reçue » quitte « En retard » et se lit dans
 * « Tous » (D3 v172 `BO-45-etats`, state 1), and so for the 90 days.
 */
export const inView = (file: ReviewFile, view: ReviewView) =>
  view === 'tous' ||
  (view === 'retard'
    ? file.bucket === 'overdue'
    : (file.bucket === 'within30Days' || file.bucket === 'within90Days') &&
      (file.status === 'approved' || WAITING.includes(file.status)))

export const viewCount = (page: FileReviews, view: ReviewView) =>
  page.files.filter((f) => inView(f, view)).length

/**
 * « Dossiers par date de prochaine revue »: the files of each bucket as the tabs list them, so
 * « Dans les 30 jours » and « 31 à 90 jours » add up to « Dans les 90 jours » (D3 v172
 * `BO-45-campagne`: 3 + 6 = 9); an update received is counted in « Plus tard » only when its
 * date is.
 */
export const bucketCount = (page: FileReviews, bucket: ReviewBucket) =>
  page.files.filter(
    (f) =>
      f.bucket === bucket && (bucket === 'overdue' || bucket === 'later' || inView(f, 'bientot')),
  ).length

/**
 * A tab's rows in its order (D3 v172): by the day due, the nearest first; « Tous » by name,
 * narrowed by the name searched.
 */
export function rowsOf(page: FileReviews, view: ReviewView, search = '') {
  const rows = page.files.filter((f) => inView(f, view))
  if (view !== 'tous')
    return rows.sort(
      (a, b) =>
        (a.dueOn ?? '').localeCompare(b.dueOn ?? '') ||
        (a.holderName ?? '').localeCompare(b.holderName ?? ''),
    )
  const wanted = fold(search)
  return rows
    .filter((f) => !wanted || fold(f.holderName ?? '').includes(wanted))
    .sort((a, b) => (a.holderName ?? '').localeCompare(b.holderName ?? '', 'fr'))
}

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()

/** The share of files up to date, a whole percent (« 86 % »). */
export const upToDatePct = (page: FileReviews) =>
  page.upToDate.total ? Math.round((page.upToDate.count / page.upToDate.total) * 100) : 0

/** The files whose update is open or held by a restriction: the ones a decision is about. */
export const WAITING = ['update_due', 'restricted']

const feminine = (file: ReviewFile) => file.civility === 'Mme'

type Say = Words['say']
type Formats = Pick<Words, 'say' | 'date' | 'locale'>

/** « Relance le 02/11/2026 », « Relances le 02/11/2026 et le 12/11/2026 ». */
export function remindersPhrase(dates: string[], w: Pick<Words, 'say' | 'date'>) {
  const days = dates.map((d) => w.date(d))
  if (days.length === 0) return ''
  if (days.length === 1) return w.say('bo.reviews.sub.reminder', { date: days[0] ?? '' })
  return w.say('bo.reviews.sub.reminders', {
    dates: days.slice(0, -1).join(w.say('bo.reviews.sub.reminders.comma')),
    last: days.at(-1) ?? '',
  })
}

/** « Le 20/10/2026, par Thomas L. », « par vous » when it is the reader's. */
function decidedPhrase(
  decision: Decision,
  w: Pick<Words, 'say' | 'date'>,
  staff: Map<string, { name: string }>,
  me: string | null,
) {
  const by =
    decision.byUserId && decision.byUserId === me
      ? w.say('bo.reviews.sub.by.me')
      : decision.byUserId
        ? short(staff.get(decision.byUserId)?.name ?? '')
        : ''
  // « par Thomas L. »: the initial's point ends the sentence.
  return by
    ? w.say('bo.reviews.sub.decided', { date: w.date(decision.at), by }).replace(/\.\.$/, '.')
    : w.say('bo.reviews.sub.decided.alone', { date: w.date(decision.at) })
}

const country = (code: string | null | undefined, locale: Words['locale']) => {
  if (!code) return ''
  try {
    return (
      new Intl.DisplayNames([locale === 'en' ? 'en-GB' : 'fr-FR'], { type: 'region' }).of(code) ??
      code
    )
  } catch {
    return code
  }
}

export type Step = {
  key:
    | 'none'
    | 'open'
    | 'reminded'
    | 'adviser_told'
    | 'compliance_review'
    | 'proposed'
    | 'decided'
    | 'lifted'
    | 'declared'
    | 'received'
  label: string
  /** « Aucune » is muted (D3 v172 state 8). */
  muted?: boolean
  sub: string | null
}

/**
 * The step of a file and its line (D3 v172 `BO-45-etats`, state 1): the furthest the file
 * reached, and under it what happened, with its dates.
 */
export function stepOf(
  file: ReviewFile,
  w: Formats,
  staff: Map<string, { name: string }> = new Map(),
  me: string | null = null,
): Step {
  const { say, date } = w
  const dates = file.reminders.dates.length
    ? file.reminders.dates
    : file.reminders.lastAt
      ? [file.reminders.lastAt]
      : []
  const reminders = remindersPhrase(dates, w)
  const silent = reminders ? say('bo.reviews.sub.silent', { reminders }) : ''
  const step = (key: Step['key'], sub: string | null): Step => ({
    key,
    label: say(`bo.reviews.step.${key}`),
    sub: sub || null,
  })
  if (file.status === 'approved')
    return {
      key: 'none',
      label: say('bo.reviews.step.none'),
      muted: true,
      sub: say(file.bucket === 'later' ? 'bo.reviews.sub.uptodate' : 'bo.reviews.sub.nothing'),
    }
  if (!WAITING.includes(file.status))
    return step(
      'received',
      file.update?.sentAt
        ? say(
            file.holderType === 'person'
              ? feminine(file)
                ? 'bo.reviews.sub.received.f'
                : 'bo.reviews.sub.received.m'
              : 'bo.reviews.sub.received',
            { date: date(file.update.sentAt) },
          )
        : say('bo.reviews.sub.inreview'),
    )
  if (file.status === 'restricted' && file.restriction)
    return step(
      'decided',
      [decidedPhrase(file.restriction, w, staff, me), silent].filter(Boolean).join(' '),
    )
  if (file.restrictionLifted)
    return step(
      'lifted',
      [decidedPhrase(file.restrictionLifted, w, staff, me), silent].filter(Boolean).join(' '),
    )
  if (file.restrictionProposedAt || file.status === 'restricted')
    return step('proposed', reminders ? say('bo.reviews.sub.noanswer', { reminders }) : null)
  if (file.escalationState === 'compliance_review') {
    const days =
      // Counted from the review day, as the schedule counts its 90 days (8.4).
      file.complianceReviewAt && file.nextReviewAt
        ? Math.round(
            (Date.parse(file.complianceReviewAt) - Date.parse(file.nextReviewAt)) / 86_400_000,
          )
        : null
    const parts = [
      reminders,
      file.adviserToldAt
        ? say('bo.reviews.sub.told.lower', { date: date(file.adviserToldAt) })
        : '',
    ].filter(Boolean)
    return step(
      'compliance_review',
      [
        parts.length ? `${parts.join(', ')}.` : '',
        file.complianceReviewAt && days
          ? say('bo.reviews.sub.review', { days, date: date(file.complianceReviewAt) })
          : '',
      ]
        .filter(Boolean)
        .join(' '),
    )
  }
  if (file.adviserToldAt)
    return step(
      'adviser_told',
      [
        reminders ? `${reminders}.` : '',
        say('bo.reviews.sub.told', { date: date(file.adviserToldAt) }),
      ]
        .filter(Boolean)
        .join(' '),
    )
  const early =
    file.openedEarly && file.update
      ? say('bo.reviews.sub.early', { date: date(file.update.since) })
      : ''
  if (reminders) return step('reminded', [early, reminders].filter(Boolean).join(' '))
  const change = file.update?.change
  if (change)
    return step(
      'declared',
      change.kind === 'country'
        ? say('bo.reviews.sub.declared.country', {
            date: date(change.declaredOn ?? file.update?.since ?? ''),
            country: country(change.residenceCountry, w.locale),
          })
        : say('bo.reviews.sub.declared.address', {
            date: date(change.declaredOn ?? file.update?.since ?? ''),
          }),
    )
  if (!file.update) return step('open', null)
  // Opened by the night at the piece's end, or by the client to replace it (`renew_identity`).
  const ending =
    file.endingBlock?.kind === 'wealth_and_source_of_funds' && file.endingBlock.byHolder
      ? // Or by the client to change her situation from INV-101 (`open_update`, #920 lot 5).
        say('bo.reviews.sub.renewal.situation')
      : file.endingBlock?.kind === 'tax_residence' && file.endingBlock.byHolder
        ? // Or her tax residence and PEP status (#954).
          say('bo.reviews.sub.renewal.tax')
        : file.endingBlock?.kind !== 'identity'
          ? ''
          : file.endingBlock.byHolder
            ? say('bo.reviews.sub.renewal.identity')
            : file.endingBlock.validUntil
              ? say('bo.reviews.sub.ended.identity', { date: date(file.endingBlock.validUntil) })
              : ''
  return step(
    'open',
    [
      file.openedEarly
        ? say('bo.reviews.sub.opened.early', { date: date(file.update.since) })
        : ending
          ? say('bo.reviews.sub.opened.why', { date: date(file.update.since), why: ending })
          : say('bo.reviews.sub.opened', { date: date(file.update.since) }),
      say('bo.reviews.sub.notyet'),
    ].join(' '),
  )
}

/**
 * « Nouvelles opérations »: « Restreintes, depuis le 20/10/2026 », « Ouvertes », and the day a
 * restriction was lifted under it.
 */
export function operationsOf(file: ReviewFile, w: Pick<Words, 'say' | 'date'>) {
  const { say, date } = w
  if (file.status === 'restricted')
    return {
      restricted: true,
      label: say('bo.reviews.ops.restricted'),
      sub: file.restriction
        ? say('bo.reviews.ops.since', { date: date(file.restriction.at) })
        : null,
    }
  return {
    restricted: false,
    label: say('bo.reviews.ops.open'),
    sub: file.restrictionLifted
      ? say('bo.reviews.ops.lifted', { date: date(file.restrictionLifted.at) })
      : null,
  }
}

/**
 * The action of a row (D3 v172): « Lever la restriction » on a restriction decided, « Décider
 * une restriction » on one proposed or lifted, « Ouvrir la revue » on an update received, else
 * « Ouvrir ». The middle office reads the page without deciding: it opens.
 */
export function actionOf(
  file: ReviewFile,
  decides: boolean,
): 'lift' | 'decide' | 'review' | 'open' {
  if (!WAITING.includes(file.status) && file.status !== 'approved') return 'review'
  if (!decides) return 'open'
  if (file.status === 'restricted') return 'lift'
  if (file.status === 'update_due' && (file.restrictionProposedAt || file.restrictionLifted))
    return 'decide'
  return 'open'
}

/** Where « Ouvrir » leads: the holder's sheet (BO-31); « Ouvrir la revue », the review (BO-41). */
export const openHref = (file: ReviewFile) =>
  actionOf(file, false) === 'review'
    ? `/conformite/dossiers/${encodeURIComponent(file.fileId)}`
    : `/investisseurs/${encodeURIComponent(file.holderId)}`

/** « Direct », « Conseillée, Hélianthe Patrimoine ». */
export function channelOf(file: ReviewFile, say: Say) {
  if (file.firm?.name)
    return say(feminine(file) ? 'bo.reviews.channel.advised.f' : 'bo.channel.advised.firm', {
      firm: file.firm.name,
    })
  return say(file.channel === 'advised' ? 'bo.channel.advised' : 'bo.channel.direct')
}

/** « VCE 3, part A. Parts émises le 06/11/2026 », one line per position. */
export function positionsOf(file: ReviewFile, w: Pick<Words, 'say' | 'date'>) {
  return file.positions.map((p) => {
    const fund = p.fundShortName ?? p.fundName ?? ''
    return p.lastIssuedOn
      ? w.say('bo.reviews.kv.position', {
          fund,
          class: p.shareClass ?? '',
          date: w.date(p.lastIssuedOn),
        })
      : w.say('bo.reviews.kv.position.nodate', { fund, class: p.shareClass ?? '' })
  })
}

/** A person reminded less than 48 hours ago is not in a campaign (D3 v172 state 5). */
export const remindedRecently = (file: ReviewFile, now: Date) =>
  !!file.nextReminderAt && Date.parse(file.nextReminderAt) > now.getTime()

/**
 * The files a campaign's confirmation names (D3 v172 state 5): those it sends to, those whose
 * person was reminded within 48 hours, and those it leaves aside, waiting for nothing from their
 * holder (core's `wrong_status`).
 */
export function campaignSplit(files: ReviewFile[], now: Date) {
  const open = (f: ReviewFile) => f.status === 'approved' || WAITING.includes(f.status)
  return {
    sent: files.filter((f) => open(f) && !remindedRecently(f, now)),
    recent: files.filter((f) => open(f) && remindedRecently(f, now)),
    aside: files.filter((f) => !open(f)),
  }
}

/** « Odile Thévenet et Yanis Carpentier ». */
export function namesPhrase(names: string[], say: Say) {
  if (names.length <= 1) return names[0] ?? ''
  return say('bo.reviews.names', {
    names: names.slice(0, -1).join(', '),
    last: names.at(-1) ?? '',
  })
}

export type CampaignSkip = {
  fileId: string
  reason: 'not_current' | 'wrong_status' | 'reminded_recently' | 'no_signatory'
}

const SKIPS: readonly CampaignSkip['reason'][] = [
  'not_current',
  'wrong_status',
  'reminded_recently',
  'no_signatory',
]
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

type Query = Record<string, string | string[] | undefined>
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** The ids a query lists (`?choix=…&choix=…`, or `id,id`): only ids, at most 200. */
export function idsOf(value: string | string[] | undefined) {
  const all = (Array.isArray(value) ? value : value ? [value] : []).flatMap((v) => v.split(','))
  return [...new Set(all.filter((id) => UUID.test(id)))].slice(0, 200)
}

/**
 * The campaign's answer as the page's address carries it after the launch (`?envoyes=id,…`,
 * `?ecartes=id~reason,…`): only what it can be, else nothing.
 */
export function campaignOf(query: Query) {
  if (first(query.fait) !== 'reviews.campaign') return null
  const sent = idsOf(query.envoyes)
  const skipped: CampaignSkip[] = []
  for (const part of (first(query.ecartes) ?? '').split(',').slice(0, 50)) {
    const [fileId, reason] = part.split('~')
    if (fileId && UUID.test(fileId) && SKIPS.includes(reason as CampaignSkip['reason']))
      skipped.push({ fileId, reason: reason as CampaignSkip['reason'] })
  }
  return { sent, skipped }
}

/** The toast after a campaign (D3 v172 state 4): how many requests left, and to whom. */
export function campaignToast(
  report: { sent: string[]; skipped: CampaignSkip[] },
  names: Map<string, string>,
  say: Say,
) {
  const title =
    report.sent.length === 1
      ? say('bo.reviews.toast.campaign.one')
      : say('bo.reviews.toast.campaign', { n: report.sent.length })
  const to = namesPhrase(report.sent.map((id) => names.get(id) ?? '').filter(Boolean), say)
  const left = report.skipped
    .map((s) => say(`bo.reviews.skip.${s.reason}`, { name: names.get(s.fileId) ?? '' }))
    .join(', ')
  return {
    title,
    text: [
      to ? say('bo.reviews.toast.campaign.to', { names: to }) : '',
      left ? say('bo.reviews.toast.campaign.skipped', { names: left }) : '',
    ]
      .filter(Boolean)
      .join(' '),
  }
}
