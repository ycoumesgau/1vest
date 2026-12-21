import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { formatPercent } from '@1vest/ui'
import type { PaperCheck, PaperReading, Subscription } from './core'
import { day, money, say } from './format'

/**
 * D2 PAR-33 « Déposer un bulletin signé sur papier » (v132, #243): what the dialog shows and
 * when it lets the form go, from the order and what `core` read on the scans (core #280). The
 * reading proposes; the adviser checks, accepts the day of receipt, and files.
 */

/** Paris day of an instant, `YYYY-MM-DD`: the house's days are Paris days. */
export const parisDay = (at: Date) => at.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })

/**
 * The entry of « Autres actions » (PAR-33 · États state 1, PAR-33-papier state 9): only while the
 * order is « En attente de signature » and `core` offers the filing, which it does not while a
 * form already waits to be recorded.
 */
export const mayFilePaper = (sub: Pick<Subscription, 'status' | 'actions' | 'paperSignature'>) =>
  sub.status === 'awaiting_signature' &&
  sub.actions.includes('file_paper_form') &&
  !sub.paperSignature

/** The order pays by direct debit. */
export const paysByDebit = (sub: Pick<Subscription, 'paymentMethod'>) =>
  sub.paymentMethod.method === 'direct_debit'

/**
 * Section 2 « Mandat de prélèvement signé » (rule 7.4-3): an order paid by direct debit with no
 * mandate in force. A mandate the client signed online pays the debit: `core` takes no paper
 * mandate beside it, nor a turn to the transfer (`in_force`, `mandate_in_force`).
 */
export const asksMandate = (sub: Pick<Subscription, 'paymentMethod'>) =>
  paysByDebit(sub) && !sub.paymentMethod.mandate

/** « 30/11/2026 » from `2026-11-30`. */
export const showDay = (iso: string) => {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/** `2026-11-30` from « 30/11/2026 » (or « 30/11/26 »? no: four digits), or null. */
export function readDay(text: string): string | null {
  const m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(text)
  if (!m) return null
  const iso = `${m[3]}-${(m[2] as string).padStart(2, '0')}-${(m[1] as string).padStart(2, '0')}`
  const at = new Date(`${iso}T12:00:00.000Z`)
  return Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== iso ? null : iso
}

/** Why a day of receipt cannot be filed (PAR-33-papier state 6), or null. */
export function dateProblem(
  iso: string | null,
  attestedOn: string,
  today: string,
  /** The day read beside the signature: a form is not received before it is signed (core #280). */
  signedOn?: string | null,
): 'invalid' | 'before' | 'future' | 'before_signature' | null {
  if (iso === null) return 'invalid'
  if (iso > today) return 'future'
  if (iso < attestedOn) return 'before'
  if (signedOn && iso < signedOn) return 'before_signature'
  return null
}

export type PaperStep = {
  /** A form dropped: being sent or read, or read. */
  form: 'none' | 'reading' | 'read'
  read: PaperReading | null
  /** The day of receipt: proposed by the reading, accepted, or typed by the adviser. */
  date: { iso: string | null; state: 'proposed' | 'accepted' | 'corrected' | 'unread' }
  attestedOn: string
  today: string
  /** Section 2 is shown (`asksMandate`). */
  asksMandate: boolean
  /** A mandate dropped and read, or « Le client n'a pas signé de mandat papier ». */
  mandate: 'none' | 'reading' | 'read' | 'declined'
}

/**
 * Why « Déposer le bulletin » stays off, as the line above the buttons says it (PAR-33-papier
 * states 2 to 7), or null when the form may go: read and conform, the day accepted and possible,
 * and the mandate read and conform or declined.
 */
export function whyNot(step: PaperStep): string | null {
  if (step.form === 'none') return 'form'
  if (step.form === 'reading' || step.mandate === 'reading' || !step.read) return 'reading'
  const formOk = Object.values(step.read.formChecks).every((c) => c === 'conform')
  if (!formOk) return 'differs'
  if (step.mandate === 'read') {
    const checks = step.read.mandateChecks
    if (!checks || !Object.values(checks).every((c) => c === 'conform')) return 'mandate_differs'
  }
  const mandateOwed =
    step.asksMandate && (step.mandate === 'none' || (step.mandate === 'read' && !step.read.mandate))
  if (dateProblem(step.date.iso, step.attestedOn, step.today, step.read.form.signedOn)) {
    return 'date'
  }
  if (step.date.state === 'proposed' || step.date.state === 'unread') {
    return mandateOwed ? 'accept_mandate' : 'accept'
  }
  if (mandateOwed) return 'mandate'
  return null
}

export type CheckRow = {
  key: string
  ok: boolean
  label: string
  source?: string
  /** What the order says and what the form says, for a value that differs. */
  compare?: {
    order: string
    paper: string
    /** The values of `paper` that differ, marked (state 5); all of it when absent. */
    marks?: string[]
    /** The page of the form the value was read on: « Bulletin, page 2 ». */
    page?: number | null
  }
  /** The sentence under a blocking line (state 5). */
  blocked?: string
}

type Context = {
  sub: Pick<Subscription, 'amount' | 'entryFeeBp' | 'currency'>
  name: string
  female: boolean
  /** « VCE 3, part A ». */
  fundLine: string
  attestedOn: string
  locale: Locale
}

const fees = (amount: number, bp: number | null) => (bp ? Math.round((amount * bp) / 10_000) : 0)

const rate = (bp: number, locale: Locale) =>
  formatPercent(bp / 100, { locale, decimals: bp % 100 === 0 ? 0 : 2 })

/** « Montant : 35 000 €, frais d'entrée 3 %, soit 1 050 €, total 36 050 € ». */
function amountLabel(amount: number, bp: number | null, currency: string, locale: Locale) {
  const f = fees(amount, bp)
  return bp
    ? say('partner.paper.check.amount', locale, {
        amount: money(amount, locale, 0, currency),
        rate: rate(bp, locale),
        fees: money(f, locale, 0, currency),
        total: money(amount + f, locale, 0, currency),
      })
    : say('partner.paper.check.amount.no_fees', locale, {
        amount: money(amount, locale, 0, currency),
      })
}

const named = (key: string, check: PaperCheck, locale: Locale) =>
  t(`partner.paper.check.${key}.${check}` as MessageKey, locale)

/** The lines of « Bulletin comparé à la souscription » (states 1, 4 and 5), in the frame's order. */
export function formRows(read: PaperReading, ctx: Context): CheckRow[] {
  const { locale, sub, name, female } = ctx
  const c = read.formChecks
  const f = read.form
  const currency = sub.currency
  // « Lu page 2 » when core found the page (core #280), « Lu sur le bulletin » otherwise.
  const pages = read.formPages ?? {}
  const at = (page: number | null | undefined) =>
    page
      ? say('partner.paper.check.read.page', locale, { page })
      : t('partner.paper.check.read', locale)
  const rows: CheckRow[] = [
    c.subscriber === 'conform'
      ? {
          key: 'subscriber',
          ok: true,
          label: say('partner.paper.check.subscriber', locale, { name }),
          source: say('partner.paper.check.subscriber.src', locale, { read: at(pages.subscriber) }),
        }
      : {
          key: 'subscriber',
          ok: false,
          label: named('subscriber', c.subscriber, locale),
          ...(c.subscriber === 'differs' && f.subscriber
            ? {
                source: at(pages.subscriber),
                compare: { order: name, paper: f.subscriber, page: pages.subscriber },
              }
            : {}),
        },
    c.fundAndClass === 'conform'
      ? {
          key: 'fund',
          ok: true,
          label: say('partner.paper.check.fund', locale, { fund: ctx.fundLine }),
          source: say('partner.paper.check.fund.src', locale, { read: at(pages.fundAndClass) }),
        }
      : {
          key: 'fund',
          ok: false,
          label: named('fund', c.fundAndClass, locale),
          ...(c.fundAndClass === 'differs'
            ? {
                source: at(pages.fundAndClass),
                compare: {
                  order: ctx.fundLine,
                  paper: [f.fund, f.shareClass].filter(Boolean).join(' · '),
                  page: pages.fundAndClass,
                },
              }
            : {}),
        },
    c.amountAndFees === 'conform'
      ? {
          key: 'amount',
          ok: true,
          label: amountLabel(sub.amount ?? 0, sub.entryFeeBp, currency, locale),
          source: say('partner.paper.check.amount.src', locale, { read: at(pages.amountAndFees) }),
        }
      : {
          key: 'amount',
          ok: false,
          label: named('amount', c.amountAndFees, locale),
          ...(c.amountAndFees === 'differs' && f.amount !== null
            ? {
                source: at(pages.amountAndFees),
                compare: {
                  order: say('partner.paper.check.value.amount', locale, {
                    amount: money(sub.amount ?? 0, locale, 0, currency),
                    fees: money(fees(sub.amount ?? 0, sub.entryFeeBp), locale, 0, currency),
                  }),
                  paper: say('partner.paper.check.value.amount', locale, {
                    amount: money(f.amount, locale, 0, currency),
                    fees: money(fees(f.amount, f.entryFeeBp), locale, 0, currency),
                  }),
                  page: pages.amountAndFees,
                  // Only what differs: the amount, the fees, or both (state 5).
                  marks: [
                    ...(f.amount !== (sub.amount ?? 0)
                      ? [money(f.amount, locale, 0, currency)]
                      : []),
                    ...(fees(f.amount, f.entryFeeBp) !== fees(sub.amount ?? 0, sub.entryFeeBp)
                      ? [money(fees(f.amount, f.entryFeeBp), locale, 0, currency)]
                      : []),
                  ],
                },
              }
            : {}),
        },
    c.signature === 'conform' && f.signedOn
      ? {
          key: 'signature',
          ok: true,
          label: say('partner.paper.check.signature', locale, { name, date: showDay(f.signedOn) }),
          source: say('partner.paper.check.signature.src', locale, {
            read: at(pages.signature),
            date: showDay(ctx.attestedOn),
          }),
        }
      : {
          key: 'signature',
          ok: false,
          label: named('signature', c.signature === 'conform' ? 'missing' : c.signature, locale),
          ...(c.signature === 'differs' && f.signedOn
            ? {
                source: say('partner.paper.check.signature.differs.src', locale, {
                  read: at(pages.signature),
                  date: showDay(f.signedOn),
                  attested: showDay(ctx.attestedOn),
                }),
              }
            : {}),
        },
  ]
  // One sentence, under the first line that blocks (state 5): the amount's names what to change.
  const first = rows.find((r) => !r.ok)
  if (first) {
    const g = female ? '.f' : ''
    first.blocked =
      first.key === 'amount' && c.amountAndFees === 'differs' && f.amount !== null
        ? say(`partner.paper.check.blocked${g}` as MessageKey, locale, {
            name,
            amount: money(f.amount, locale, 0, currency),
          })
        : t(`partner.paper.check.blocked.other${g}` as MessageKey, locale)
  }
  return rows
}

/** « FR76 0000 DEMO 0000 … », by fours. */
export const groupIban = (iban: string) =>
  iban
    .replace(/\s+/g, '')
    .replace(/(.{4})/g, '$1 ')
    .trim()

/** The lines of « Mandat comparé au dossier » (state 1). */
export function mandateRows(read: PaperReading, ctx: Pick<Context, 'name' | 'locale'>): CheckRow[] {
  const { locale, name } = ctx
  const c = read.mandateChecks
  const m = read.mandate
  if (!c || !m) return []
  const rows: CheckRow[] = [
    c.holder === 'conform'
      ? {
          key: 'holder',
          ok: true,
          label: say('partner.paper.check.holder', locale, { name: m.holder ?? name }),
          source: t('partner.paper.check.holder.src', locale),
        }
      : {
          key: 'holder',
          ok: false,
          label: named('holder', c.holder, locale),
          ...(c.holder === 'differs' && m.holder
            ? { compare: { order: name, paper: m.holder } }
            : {}),
        },
    c.account === 'conform' && m.iban
      ? {
          key: 'account',
          ok: true,
          label: say('partner.paper.check.account', locale, { iban: groupIban(m.iban) }),
          source: t('partner.paper.check.account.src', locale),
        }
      : {
          key: 'account',
          ok: false,
          label: named('account', c.account === 'conform' ? 'missing' : c.account, locale),
        },
    c.signature === 'conform'
      ? {
          key: 'mandate_signed',
          ok: true,
          label: m.signedOn
            ? say('partner.paper.check.mandate_signed.on', locale, {
                name: m.holder ?? name,
                date: showDay(m.signedOn),
              })
            : say('partner.paper.check.mandate_signed', locale, { name: m.holder ?? name }),
          source: t('partner.paper.check.mandate_signed.src', locale),
        }
      : { key: 'mandate_signed', ok: false, label: named('mandate_signed', c.signature, locale) },
  ]
  const first = rows.find((r) => !r.ok)
  if (first) first.blocked = t('partner.paper.check.mandate.blocked', locale)
  return rows
}

/**
 * PAR-33 · États state 4: the order's head while a form filed waits to be recorded, the banner's
 * title and its sentences.
 */
export function paperBanner(
  paper: NonNullable<Subscription['paperSignature']>,
  name: string,
  female: boolean,
  locale: Locale,
) {
  return {
    title: say('partner.paper.banner.title', locale, { date: day(paper.filedAt, locale) }),
    body: [
      t('partner.paper.banner', locale),
      ...(paper.mandateDocumentId
        ? [say(`partner.paper.banner.mandate${female ? '.f' : ''}` as MessageKey, locale, { name })]
        : []),
    ].join(' '),
  }
}

/** The text of a comparison cut into its parts, the differing values marked. */
export function markedParts(text: string, marks?: string[]): { text: string; mark: boolean }[] {
  if (!marks) return [{ text, mark: true }]
  const parts: { text: string; mark: boolean }[] = []
  let rest = text
  for (const m of marks) {
    const at = m ? rest.indexOf(m) : -1
    if (at < 0) continue
    if (at > 0) parts.push({ text: rest.slice(0, at), mark: false })
    parts.push({ text: m, mark: true })
    rest = rest.slice(at + m.length)
  }
  if (rest) parts.push({ text: rest, mark: false })
  return parts
}
