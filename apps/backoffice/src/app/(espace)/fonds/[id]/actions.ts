'use server'

import { t } from '@1vest/i18n'
import { locale as localeOf, PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { outcome, withParam } from '../../../../lib/answers'
import { write } from '../../../../lib/core'
import {
  asRead,
  eurosField,
  fundSheet,
  HOLDING_ROUTES,
  isinValid,
  knownOf,
  MINIMUM_BASES,
  percentField,
  postedAsRead,
  RETROCESSION_KINDS,
  SUBSCRIBER_KINDS,
  sameSentence,
  typedBp,
  typedCents,
  typedCutOff,
  typedDay,
  typedDecimal,
  typedExecution,
  typedNotice,
  typedRule,
  typedUnits,
  typedWhole,
  UNAVAILABLE,
} from '../../../../lib/funds'
import { ownPath } from '../../../../lib/paths'

/**
 * BO-61 and BO-62's writes (#572): each posts to `core`, which checks and logs it, then comes back
 * to the page with what happened (`?fait=` or `?erreur=`). A field the page cannot read as a
 * number is refused here, under the same code `core` would give (`invalid.{field}.invalid`).
 */
const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}
const all = (form: FormData, name: string) =>
  form.getAll(name).filter((v): v is string => typeof v === 'string')

type Answer = { status: number; body: Parameters<typeof outcome>[1] }

async function finish(answer: Answer | null, back: string, ok: string, to = back) {
  if (answer?.status === 401) redirect(PATHS.signIn)
  revalidatePath(back.split('?')[0] as string)
  const error = answer ? outcome(answer.status, answer.body) : null
  if (error) redirect(withParam(back, 'erreur', error))
  redirect(withParam(to, 'fait', ok))
}

const refuse = (back: string, field: string, reason = 'invalid') =>
  redirect(withParam(back, 'erreur', `invalid.${field}.${reason}`))

/** A read `core` could not answer: the page says the action failed, and nothing is sent. */
const FAILED: Answer = { status: 503, body: {} }

const sameSet = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((x) => b.includes(x))

const oneOf = <T extends string>(value: string, known: readonly T[]): T | null =>
  (known as readonly string[]).includes(value) ? (value as T) : null

/**
 * « Qui peut souscrire » as posted (#616, D3 v163): the class's fields as `core` takes them, or
 * the field to refuse. A minimum is in euros or in units, never both: the other is emptied.
 */
type PostedEligibility =
  | { refuse: string; reason: string }
  | { values: Record<string, string | boolean | number | null | readonly string[]> }

function postedEligibility(form: FormData, locale: 'fr' | 'en'): PostedEligibility {
  const kinds = knownOf(all(form, 'kind'), SUBSCRIBER_KINDS)
  if (kinds.length === 0) return { refuse: 'subscriberKinds', reason: 'required' }
  const inUnits = text(form, 'minimumIn') === 'units'
  const amount = inUnits ? null : typedCents(text(form, 'minimum'), locale)
  const units = inUnits ? typedUnits(text(form, 'minimum')) : null
  if (Number.isNaN(amount)) return { refuse: 'minimumAmount', reason: 'invalid' }
  if (Number.isNaN(units) || units === 0) return { refuse: 'minimumUnits', reason: 'invalid' }
  // « Maximum de souscription », in euros; empty, none (#790, D3 v186).
  const maximum = typedCents(text(form, 'maximum'), locale)
  if (Number.isNaN(maximum) || maximum === 0) return { refuse: 'maximumAmount', reason: 'invalid' }
  const article = text(form, 'sourceArticle')
  if (article.length > 200) return { refuse: 'eligibilitySource', reason: 'invalid' }
  return {
    values: {
      subscriberKinds: kinds,
      professionalOnly: text(form, 'professional') === '1',
      minimumAmount: amount,
      minimumUnits: units,
      minimumBasis: oneOf(text(form, 'minimumBasis'), MINIMUM_BASES),
      maximumAmount: maximum,
      conditionsWaivedFor: text(form, 'waiveAif') === '1' ? ['aif'] : [],
      noDistributionFee: text(form, 'noDistributionFee') === '1',
      retrocessionKind: oneOf(text(form, 'retrocession'), RETROCESSION_KINDS),
      holdingRoutes: knownOf(all(form, 'route'), HOLDING_ROUTES),
      eligibilityDocumentId: text(form, 'sourceDocument') || null,
      eligibilitySource: article || null,
    },
  }
}

/**
 * BO-61 « Enregistrer les changements » (D3 v152 `BO-61-fonds`): the class's fields to its
 * class, « Profil de liquidité », « Régime » and the fund's terms to the fund. Only what differs
 * from the page as read (`was`, posted with the form) is sent, so a save logs what the user
 * changed and nothing else, and never undoes a colleague's change made since. The class is
 * written first; the fund's terms are refused alone, the class's change kept (`core` has no write
 * of both at once).
 */
export async function saveClassAction(form: FormData) {
  const fundId = text(form, 'fund')
  const classId = text(form, 'class')
  const page = ownPath(`/fonds/${encodeURIComponent(fundId)}`)
  const back = withParam(page, 'part', text(form, 'code'))
  const fund = await fundSheet(fundId)
  if (fund === UNAVAILABLE) return finish(FAILED, back, '')
  const cls = fund?.shareClasses.find((c) => c.id === classId)
  if (!fund || !cls) return finish({ status: 404, body: { error: 'not_found' } }, back, '')
  const was = postedAsRead(text(form, 'was'), asRead(fund, cls))
  const locale = await localeOf('backoffice')

  const klass: Record<string, unknown> = {}
  const who = postedEligibility(form, locale)
  if ('refuse' in who) return refuse(back, who.refuse, who.reason)
  for (const [key, value] of Object.entries(who.values)) {
    const before = was[key as keyof typeof was]
    const same = Array.isArray(value)
      ? Array.isArray(before) && sameSet(value, before)
      : value === before
    if (!same) klass[key] = value
  }
  // A source the list no longer offers (a KID deleted since) shows as none chosen: left as is,
  // unless another is chosen.
  const offered = fund.documents.some(
    (d) =>
      d.id === was.eligibilityDocumentId && (d.category === 'regulation' || d.category === 'kid'),
  )
  if (klass.eligibilityDocumentId === null && !offered) delete klass.eligibilityDocumentId
  for (const [name, key] of [
    ['feeCap', 'entryFeeCapBp'],
    ['feeDirect', 'entryFeeDirectBp'],
  ] as const) {
    const bp = typedBp(text(form, name), locale)
    if (Number.isNaN(bp) || (bp !== null && (bp < 0 || bp > 10_000))) return refuse(back, key)
    if (bp !== was[key]) klass[key] = bp
  }
  const decimals = text(form, 'decimals')
  if ((decimals === '0' || decimals === '3') && Number(decimals) !== was.unitDecimals)
    klass.unitDecimals = Number(decimals)
  const channels = all(form, 'channel')
  if (!sameSet(channels, was.channels)) klass.channels = channels
  const payments = all(form, 'payment')
  if (!sameSet(payments, was.paymentMethods)) klass.paymentMethods = payments
  const delivery = typedWhole(text(form, 'delivery'), 'days')
  if (Number.isNaN(delivery)) return refuse(back, 'deliveryDays')
  if (delivery !== was.deliveryDays) klass.deliveryDays = delivery

  const terms: Record<string, unknown> = {}
  const fundType = text(form, 'fundType')
  if ((fundType === 'evergreen' || fundType === 'closed_ended') && fundType !== was.fundType)
    terms.fundType = fundType
  const eltif = text(form, 'isEltif')
  if ((eltif === 'true' || eltif === 'false') && (eltif === 'true') !== was.isEltif)
    terms.isEltif = eltif === 'true'
  const lockUp = typedWhole(text(form, 'lockUp'), 'years')
  if (Number.isNaN(lockUp)) return refuse(back, 'lockUpYears')
  if (lockUp !== was.lockUpYears) terms.lockUpYears = lockUp
  const withdrawal = typedWhole(text(form, 'withdrawal'), 'days')
  if (Number.isNaN(withdrawal)) return refuse(back, 'withdrawalPeriodDays')
  if (withdrawal !== was.withdrawalPeriodDays) terms.withdrawalPeriodDays = withdrawal
  const tax = text(form, 'tax')
  if ((tax === 'proposed' || tax === 'not_proposed') && tax !== text(form, 'taxWas'))
    terms.taxOption = tax
  const calendar = text(form, 'calendar')
  const stored = fund.dealingCalendar?.rule ?? null
  if (calendar !== text(form, 'calendarWas')) {
    const typed = calendar === '' ? null : typedRule(calendar)
    if (calendar !== '' && !typed) return refuse(back, 'dealingCalendar')
    // The sentence names a weekday and a time; the rule keeps the time zone it held.
    const rule = typed ? { ...typed, timeZone: stored?.timeZone ?? typed.timeZone } : null
    const same =
      rule && stored
        ? rule.weekday === stored.weekday && rule.time === stored.time
        : rule === stored
    if (!same) {
      const { rule: _, ...rest } = fund.dealingCalendar ?? {}
      terms.dealingCalendar = rule ? { ...rest, rule } : rest
    }
  }

  let answer: Answer | null = null
  if (Object.keys(klass).length > 0) {
    answer = await write(`share-classes/${encodeURIComponent(classId)}`, klass, 'PATCH')
    if (answer.status >= 300) return finish(answer, back, '')
  }
  if (Object.keys(terms).length > 0) {
    answer = await write(`funds/${encodeURIComponent(fundId)}`, terms, 'PATCH')
  }
  return finish(answer, back, 'fund.saved')
}

/** « Créer la part en brouillon » (D3 v145 `BO-61-part`): a draft class, seen by no portal. */
export async function addClassAction(form: FormData) {
  const fundId = text(form, 'fund')
  const page = ownPath(`/fonds/${encodeURIComponent(fundId)}`)
  const back = withParam(page, 'ajouter', '1')
  // « Part F », as the field's example writes it, names the class « F ».
  const code = text(form, 'code')
    .replace(/^(part|class)\s+/i, '')
    .toUpperCase()
  const body: Record<string, unknown> = {
    code,
    currency: text(form, 'currency') || 'EUR',
    channels: all(form, 'channel'),
  }
  const isin = text(form, 'isin').replace(/\s/g, '').toUpperCase()
  if (isin && !isinValid(isin)) return refuse(back, 'isin')
  if (isin) body.isin = isin
  const locale = await localeOf('backoffice')
  const nominal = typedCents(text(form, 'nominal'), locale)
  if (Number.isNaN(nominal)) return refuse(back, 'nominal')
  if (nominal !== null) body.nominal = nominal
  // « Qui peut souscrire » (#616): what is set is sent; an empty field is left to `core`'s default.
  const who = postedEligibility(form, locale)
  if ('refuse' in who) return refuse(back, who.refuse, who.reason)
  for (const [key, value] of Object.entries(who.values)) {
    if (value !== null && value !== false && !(Array.isArray(value) && value.length === 0))
      body[key] = value
  }
  const cap = typedBp(text(form, 'feeCap'), locale)
  if (Number.isNaN(cap)) return refuse(back, 'entryFeeCapBp')
  if (cap !== null) body.entryFeeCapBp = cap
  const decimals = text(form, 'decimals')
  if (decimals === '0' || decimals === '3') body.unitDecimals = Number(decimals)
  // The KID dropped first (#584): the class takes it, still the staff's until published. A class
  // is never added here without it: D3 v145 `BO-61-part` holds « Créer la part » until it is filed.
  const kid = text(form, 'kidDocumentId')
  if (!kid) return refuse(back, 'kidDocumentId', 'required')
  body.kidDocumentId = kid
  const answer = await write(`funds/${encodeURIComponent(fundId)}/share-classes`, body, 'POST')
  return finish(answer, back, 'fund.classAdded', withParam(page, 'part', code))
}

/** A fund's document as the drop knows it once filed: its id, its name, its pages. */
export type FiledDocument = { id: string; title: string; pageCount: number | null }

const isId = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)

/**
 * A fund's document, step 1 (#583): `core`'s signed URL for the browser to put the bytes at,
 * counted in the day's uploads.
 */
export async function prepareFundDocument(
  fundId: string,
  file: { mimeType: string; sizeBytes: number },
): Promise<{ key: string; url: string } | { error: string }> {
  if (!isId(fundId)) return { error: 'unavailable' }
  const upload = await write<{ key?: string; url?: string }>('documents/uploads', {
    fundId,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
  })
  if (upload.status === 401) redirect(PATHS.signIn)
  if (upload.status === 429 && upload.body.error === 'daily_cap') return { error: 'daily_cap' }
  if (upload.status === 400) return { error: 'content' }
  if (upload.status !== 201 || !upload.body.key || !upload.body.url) return { error: 'unavailable' }
  return { key: upload.body.key, url: upload.body.url }
}

/**
 * Step 2: the bytes are there; `core` checks them and files the fund's document under its
 * category (`kid`, `nav_statement`, `video_poster`), titled by the file's name, a PDF's without
 * its extension as the seed titles them.
 */
export async function fileFundDocument(
  fundId: string,
  uploaded: { key: string; mimeType: string; title: string },
  category: 'kid' | 'nav_statement' | 'video_poster',
): Promise<FiledDocument | { error: string }> {
  if (!isId(fundId)) return { error: 'unavailable' }
  const title = uploaded.title.replace(/\.pdf$/i, '').slice(0, 200) || category
  const filed = await write<{ id?: string; title?: string; pageCount?: number | null }>(
    'documents',
    { fundId, key: uploaded.key, mimeType: uploaded.mimeType, category, title },
  )
  if (filed.status === 401) redirect(PATHS.signIn)
  if (filed.status === 400) return { error: 'content' }
  if (filed.status !== 201 || !filed.body.id) return { error: 'unavailable' }
  return {
    id: filed.body.id,
    title: filed.body.title ?? title,
    pageCount: filed.body.pageCount ?? null,
  }
}

/**
 * The fields a KID's reading fills (D3 v163 `BO-61-part-lue`: « Nom, code ISIN, devise,
 * souscripteurs, clients professionnels, minimum de souscription et droits d'entrée »).
 */
type KidField = 'code' | 'isin' | 'currency' | 'minimum' | 'feeCap' | 'kinds' | 'professional'

/** What the panel's fields show of a KID's reading, as each field writes it. */
export type KidFill = {
  /** The fields read, as their field shows them (`F`, « 100 000,00 », `all`). */
  values: Partial<Record<KidField, string>>
  /** The page each was read on, null when the reading gave none. */
  pages: Partial<Record<KidField, number | null>>
}

type KidAnswer = {
  fields?: {
    code?: string
    isin?: string
    currency?: string
    minimumAmount?: number
    entryFeeCapBp?: number
    subscriberKinds?: string[]
    professionalOnly?: boolean
  }
  pages?: Record<string, number>
  error?: string
}

/**
 * BO-61 « Lecture automatique » (D3 v145 `BO-61-part-lue`): `core` reads the KID filed for the
 * fund and answers the fields a class takes; they come back as the panel's fields write them,
 * for the person to check. An ISIN whose check digit is wrong, or a currency the panel does not
 * offer, is not proposed. `empty` when nothing was read, `unavailable` when no reading ran.
 */
export async function readKidAction(
  fundId: string,
  documentId: string,
): Promise<KidFill | { error: 'empty' | 'unavailable' | 'daily_cap' }> {
  if (!isId(fundId) || !isId(documentId)) return { error: 'unavailable' }
  const read = await write<KidAnswer>(
    `funds/${encodeURIComponent(fundId)}/share-classes/kid-reading`,
    { documentId },
  )
  if (read.status === 401) redirect(PATHS.signIn)
  if (read.status === 429) return { error: 'daily_cap' }
  if (read.status !== 200 || !read.body.fields) return { error: 'unavailable' }
  const locale = await localeOf('backoffice')
  const f = read.body.fields
  const values: KidFill['values'] = {}
  if (f.code) values.code = f.code
  if (f.isin && isinValid(f.isin)) values.isin = f.isin
  if (f.currency === 'EUR') values.currency = f.currency
  if (typeof f.minimumAmount === 'number') values.minimum = eurosField(f.minimumAmount, locale)
  if (typeof f.entryFeeCapBp === 'number') values.feeCap = percentField(f.entryFeeCapBp, locale)
  // « Souscripteurs » as the checks post them, in the order they are drawn.
  const kinds = knownOf(f.subscriberKinds ?? [], SUBSCRIBER_KINDS)
  if (kinds.length > 0) values.kinds = kinds.join(',')
  if (typeof f.professionalOnly === 'boolean') values.professional = String(f.professionalOnly)
  const from: Record<KidField, string> = {
    code: 'code',
    isin: 'isin',
    currency: 'currency',
    minimum: 'minimumAmount',
    feeCap: 'entryFeeCapBp',
    kinds: 'subscriberKinds',
    professional: 'professionalOnly',
  }
  const pages: KidFill['pages'] = {}
  for (const field of Object.keys(values) as (keyof KidFill['values'])[]) {
    pages[field] = read.body.pages?.[from[field]] ?? null
  }
  if (Object.keys(values).length === 0) return { error: 'empty' }
  return { values, pages }
}

/** « Publier la part »: a draft becomes a class the portals see (`core` asks its ISIN). */
export async function publishClassAction(form: FormData) {
  const fundId = text(form, 'fund')
  const page = ownPath(`/fonds/${encodeURIComponent(fundId)}`)
  const back = withParam(page, 'part', text(form, 'code'))
  const answer = await write(
    `share-classes/${encodeURIComponent(text(form, 'class'))}/actions/publish`,
    {},
    'POST',
  )
  return finish(answer, back, 'fund.published')
}

/** « Présentation vidéo », « Enregistrer les changements » and « Retirer la vidéo ». */
export async function saveVideoAction(form: FormData) {
  const fundId = text(form, 'fund')
  const back = ownPath(`/fonds/${encodeURIComponent(fundId)}/rachats`)
  if (text(form, 'remove') === '1') {
    const answer = await write(`funds/${encodeURIComponent(fundId)}`, { videoUrl: null }, 'PATCH')
    return finish(answer, back, 'fund.videoRemoved')
  }
  const url = text(form, 'videoUrl')
  const title = text(form, 'videoTitle')
  // « Image d'affiche » (#585): sent when another was filed; a poster needs a video.
  const poster = text(form, 'poster')
  const posterChanged = poster !== text(form, 'posterWas')
  const answer = await write(
    `funds/${encodeURIComponent(fundId)}`,
    url
      ? {
          videoUrl: url,
          videoTitle: title || null,
          ...(posterChanged ? { videoPosterDocumentId: poster || null } : {}),
        }
      : { videoUrl: null },
    'PATCH',
  )
  return finish(answer, back, url ? 'fund.video' : 'fund.videoRemoved')
}

const FREQUENCIES = ['weekly', 'fortnightly', 'monthly', 'quarterly', 'half_yearly']

/** « Aucun blocage », in either language: an evergreen fund's lock-up that never ends. */
const NO_LOCK_UP = (['fr', 'en'] as const).map((l) => t('bo.fs.r.from.none', l))

/**
 * « Conditions de rachat » (D3 v145 `BO-61-rachats-video`): the frequency of a redemption window,
 * its cut-off, notice and execution as sentences, its cap, the months to pay and the end of the
 * lock-up period (#585), each sent when it differs from the page as read.
 */
export async function saveRedemptionsAction(form: FormData) {
  const fundId = text(form, 'fund')
  const back = ownPath(`/fonds/${encodeURIComponent(fundId)}/rachats`)
  const locale = await localeOf('backoffice')
  const terms: Record<string, unknown> = {}
  const frequency = text(form, 'frequency')
  if (frequency !== '' && !FREQUENCIES.includes(frequency))
    return refuse(back, 'redemptionFrequency')
  if (frequency !== text(form, 'frequencyWas')) terms.redemptionFrequency = frequency || null
  const cap = typedBp(text(form, 'cap'), locale)
  if (Number.isNaN(cap) || (cap !== null && (cap < 1 || cap > 10_000)))
    return refuse(back, 'redemptionCapBp')
  if (String(cap ?? '') !== text(form, 'capWas')) terms.redemptionCapBp = cap
  const fromText = NO_LOCK_UP.some((none) => sameSentence(none, text(form, 'from')))
    ? ''
    : text(form, 'from')
  const from = fromText === '' ? null : typedDay(fromText)
  if (fromText !== '' && !from) return refuse(back, 'redemptionsFrom')
  if ((from ?? '') !== text(form, 'fromWas')) terms.redemptionsFrom = from
  // Each sentence is sent when it changed; it is read only then (the page wrote the others). A
  // cut-off keeps the time zone the fund's held.
  const zone = async () => {
    const fund = await fundSheet(fundId)
    return fund && fund !== UNAVAILABLE ? fund.liquidity?.cutOff?.timeZone : undefined
  }
  for (const [name, key, read] of [
    ['cutOff', 'redemptionCutOff', async (typed: string) => typedCutOff(typed, await zone())],
    ['notice', 'redemptionNotice', typedNotice],
    ['execution', 'redemptionExecution', typedExecution],
  ] as const) {
    const typed = text(form, name)
    if (sameSentence(typed, text(form, `${name}Was`))) continue
    const value = typed === '' ? null : await read(typed)
    if (typed !== '' && !value) return refuse(back, key)
    terms[key] = value
  }
  const payment = typedWhole(text(form, 'payment'), 'months')
  if (Number.isNaN(payment) || (payment !== null && (payment < 1 || payment > 12)))
    return refuse(back, 'redemptionPaymentMonths')
  if (String(payment ?? '') !== text(form, 'paymentWas')) terms.redemptionPaymentMonths = payment
  const answer =
    Object.keys(terms).length > 0
      ? await write(`funds/${encodeURIComponent(fundId)}`, terms, 'PATCH')
      : null
  return finish(answer, back, 'fund.redemptions')
}

/** BO-62 « Enregistrer la valeur » (D3 v145 `BO-62-vl`). */
export async function addNavAction(form: FormData) {
  const fundId = text(form, 'fund')
  const page = ownPath(`/fonds/${encodeURIComponent(fundId)}/valeurs-liquidatives`)
  const back = withParam(page, 'part', text(form, 'code'))
  const classId = text(form, 'shareClassId')
  if (!classId) return refuse(back, 'shareClassId', 'required')
  const date = typedDay(text(form, 'date'))
  if (!date) return refuse(back, 'date')
  const value = typedDecimal(text(form, 'value'), await localeOf('backoffice'))
  if (!value) return refuse(back, 'value')
  const source = text(form, 'source')
  // « Un texte, ou un document joint » (D3 v145 `BO-62-vl`): the document filed for the fund.
  const doc = text(form, 'sourceDocumentId')
  const answer = await write('navs', {
    shareClassId: classId,
    date,
    value,
    sourceText: source,
    ...(doc ? { sourceDocumentId: doc } : {}),
  })
  // Back to the class the value was entered for, which the form's « Part » may have changed.
  const chosen = answer.status < 300 ? await fundSheet(fundId) : null
  const code =
    chosen && chosen !== UNAVAILABLE
      ? chosen.shareClasses.find((c) => c.id === classId)?.code
      : undefined
  return finish(answer, back, 'nav.added', code ? withParam(page, 'part', code) : back)
}
