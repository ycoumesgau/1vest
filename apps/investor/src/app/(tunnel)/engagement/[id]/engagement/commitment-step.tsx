'use client'

import type { Locale } from '@1vest/i18n'
import {
  type ActionLeft,
  Badge,
  Button,
  Check,
  ContactCard,
  DocumentViewer,
  formatAmount,
  Icon,
  KeyValue,
  List,
  Mark,
  PageColumns,
  PhaseBar,
  type Phases,
  parseEuros,
  StatusBanner,
  TextField,
  WhoActs,
  type WhoActsProps,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Journey } from '@/components/journey'
import { fileOf, PdfPage, sizedMeta, usePdf } from '@/components/pdf-pages'
import { downloadUrl } from '@/lib/download'
import {
  acceptGroup,
  confirmAmount,
  type Done,
  openDocument,
  saveAmount,
  unconfirmAmount,
} from './actions'
import '../../../tunnel.css'

/**
 * The amount (D1 (suite) v11 `EngagementMontant`): in cents; the mark under it (« Indiqué par
 * 1vest, à confirmer », « …, confirmé par … », « Modifié par … au lieu de … »); the box that
 * confirms 1vest's amount, to whoever fills the commitment, ticked with who and when once
 * confirmed; `plain` for a reader who may not fill it: the amount read, no field, no box.
 */
export type Amount = {
  cents: number | null
  currency: string
  mark?: { icon: 'entity' | 'edit'; text: string } | null
  confirm?: { checked: boolean; note: string | null } | null
  plain?: boolean
}

/** One of the fund's documents of phase 3, its texts already in the reader's language. */
export type CommitmentDoc = {
  category: 'regulation' | 'kid'
  id: string
  title: string
  /** « PDF ». */
  type: string
  /** The version an opening records (the document's publication, else its id). */
  version: string
  pages: number | null
  /** « Ouvert le 02/12/2026 à 10:51 » once opened, else « PDF · 3 pages ». */
  meta: string
  opened: boolean
  /** « Version de février 2026 · PDF · 3 pages », in the viewer. */
  viewerMeta: string
}

/** One group of declarations, its texts already in the reader's language. */
export type CommitmentGroupRow = {
  key: string
  title: string
  summary: string
  /** « Accepté par Paul Estève le 02/12/2026 à 11:05 »; null while not accepted. */
  accepted: string | null
  /** « Documents » waits for the fund's documents asked to be opened (`core` refuses it before). */
  blocked: boolean
}

type Texts = Record<
  | 'title'
  | 'fundTitle'
  | 'fund'
  | 'class'
  | 'byOnevest'
  | 'byOnevestF'
  | 'amount'
  | 'amountHelp'
  | 'amountMissing'
  | 'amountInvalid'
  | 'amountBelow'
  | 'amountBelowFloor'
  | 'amountAbove'
  | 'amountUnknown'
  | 'amountFrozen'
  | 'amountFailed'
  | 'confirm'
  | 'confirmFailed'
  | 'docsTitle'
  | 'docsCaption'
  | 'docOpened'
  | 'docOpen'
  | 'docReopen'
  | 'docFailed'
  | 'declTitle'
  | 'declIntro'
  | 'accept'
  | 'accepted'
  | 'todo'
  | 'documentsFirst'
  | 'documentsGo'
  | 'declFailed'
  | 'statusTitle'
  | 'review'
  | 'statusBody'
  | 'statusFile'
  | 'helpTitle'
  | 'helpBody'
  | 'risk'
  | 'later'
  | 'mobile'
  | 'next'
  | 'handoverTitle'
  | 'handoverBody'
  | 'close',
  string
>

/**
 * INV-67's step (D1 v248 `Engagement`, `EngagementEtats`): « Fonds et montant », the amount saved
 * in `core` as the field is left; « Les documents du fonds », each opening recorded with its
 * version, the document shown in the viewer; « Les déclarations », six groups each accepted on
 * behalf of the entity, « Documents » once the documents asked are open; the aside « Où en est le
 * dossier » and the contact. The foot counts what is left, and « Aller aux signatures » stays
 * locked, with why, until phase 4 opens.
 */
export function CommitmentStep({
  id,
  phases,
  at,
  who,
  saved,
  complete,
  fund,
  amount,
  docs,
  unavailable = null,
  groups,
  status,
  contact,
  left,
  next,
  editable,
  amountOpen = true,
  texts,
  locale,
}: {
  id: string
  phases: Phases
  at: number
  who: Pick<WhoActsProps, 'who' | 'children' | 'since' | 'link'> | null
  /** « 11:06 »: the time of the last record. */
  saved: string
  /** « Engagement complet » and its sentence, at the top of the content (`EngagementEtats`). */
  complete: { title: string; body: string } | null
  fund: { name: string; className: string | null; byOnevest: boolean }
  /** The amount `core` holds, in cents, and how it stands against 1vest's (#721 point 26). */
  amount: Amount
  docs: CommitmentDoc[]
  /** A document asked but not to be found (not published, or the fund's read failed), said. */
  unavailable?: string | null
  groups: CommitmentGroupRow[]
  /** « En revue par la conformité de 1vest », since when, and the file's screen if it has one. */
  status: { since: string | null; fileHref: string | null } | null
  contact?: Parameters<typeof ContactCard>[0]['contact']
  /** The foot's count while the commitment lacks something, or the reason phase 4 is closed. */
  left: { say: string; first: string } | null
  /** Phase 4's screen once it opens; null while it has none. */
  next: string | null
  /** The reader prepares or signs the commitment while it is open; else everything is read only. */
  editable: boolean
  /** The amount alone waits on the class (`core` refuses it without one). */
  amountOpen?: boolean
  texts: Texts
  locale: Locale
}) {
  const router = useRouter()
  const [shown, setShown] = useState<string | null>(null)
  const [docFailed, setDocFailed] = useState(false)
  const [pending, setPending] = useState<string | null>(null)
  const [declFailed, setDeclFailed] = useState<string | null>(null)
  const [, start] = useTransition()
  const doc = docs.find((d) => d.id === shown)
  const reading = usePdf(doc?.pages ? fileOf(doc.id) : null)

  const open = (d: CommitmentDoc) => {
    setShown(d.id)
    setDocFailed(false)
    if (!editable) return
    start(async () => {
      const result = await openDocument(id, d.category, d.version)
      // A new opening of a document already opened is recorded as well; its failure changes
      // nothing the phase asks, so only a first opening's is said.
      if (!result.ok && !d.opened) setDocFailed(true)
      if (result.ok) router.refresh()
    })
  }
  const accept = (key: string) => {
    setDeclFailed(null)
    setPending(key)
    start(async () => {
      const result = await acceptGroup(id, key)
      setPending(null)
      if (!result.ok) {
        setDeclFailed(key)
        return
      }
      router.refresh()
    })
  }
  const download = async (documentId: string) => {
    const url = await downloadUrl(documentId)
    if (url) window.open(url, '_blank', 'noopener')
  }

  const main = (
    <div className="inv-stack inv-gap32">
      <section className="iv-box inv-stack inv-gap12" aria-labelledby="h-fund">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="h-fund">
            {texts.fundTitle}
          </h2>
        </div>
        <KeyValue
          stacked
          items={[
            {
              key: 'fund',
              label: texts.fund,
              value: (
                <>
                  {fund.name}
                  {fund.byOnevest && <Mark icon="entity" text={texts.byOnevest} />}
                </>
              ),
            },
            ...(fund.className
              ? [
                  {
                    key: 'class',
                    label: texts.class,
                    value: (
                      <>
                        {fund.className}
                        {fund.byOnevest && <Mark icon="entity" text={texts.byOnevestF} />}
                      </>
                    ),
                  },
                ]
              : []),
          ]}
        />
        <div id="inv-commitment-amount" className="inv-stack inv-gap8">
          <AmountField
            id={id}
            amount={amount}
            editable={editable && amountOpen}
            texts={texts}
            locale={locale}
          />
        </div>
      </section>

      <div className="inv-stack inv-gap12">
        <h2 className="iv-t-headline" id="h-fdocs">
          {texts.docsTitle}
        </h2>
        {docFailed && (
          <StatusBanner tone="error" wide locale={locale}>
            {texts.docFailed}
          </StatusBanner>
        )}
        {unavailable && (
          <StatusBanner tone="error" wide locale={locale}>
            {unavailable}
          </StatusBanner>
        )}
        <List className="iv-list--toread">
          {docs.map((d) => (
            <li key={d.id}>
              <div className="iv-docrow">
                <span className="iv-docrow__icon" aria-hidden="true">
                  {d.type}
                </span>
                <span className="iv-docrow__text">
                  <span className="iv-docrow__title">
                    {d.title}
                    {d.opened && (
                      <>
                        {' '}
                        <Badge tone="success">{texts.docOpened}</Badge>
                      </>
                    )}
                  </span>
                  <span className="iv-docrow__meta">{d.meta}</span>
                </span>
                <Button
                  variant={d.opened ? 'tertiary' : 'secondary'}
                  size="sm"
                  onClick={() => open(d)}
                >
                  {d.opened ? texts.docReopen : texts.docOpen}
                  <span className="iv-sr"> {d.title}</span>
                </Button>
              </div>
            </li>
          ))}
        </List>
        {doc && (
          <DocumentViewer
            key={doc.id}
            title={doc.title}
            meta={doc.viewerMeta}
            loadingMeta={sizedMeta(doc.viewerMeta, reading.viewer.progress?.total, locale)}
            pages={doc.pages ?? 1}
            state={doc.pages ? reading.state : 'failed'}
            height={420}
            onDownload={() => download(doc.id)}
            {...reading.viewer}
            onRetry={doc.pages ? reading.retry : () => router.refresh()}
            locale={locale}
          >
            {doc.pages && reading.state === 'ready'
              ? Array.from({ length: doc.pages }, (_, i) => i + 1).map((n) => (
                  <PdfPage
                    key={n}
                    pdf={reading.pdf}
                    n={n}
                    locale={locale}
                    onFail={reading.fail}
                    onDrawn={reading.drawn}
                    due={reading.due(n)}
                    pending
                  />
                ))
              : undefined}
          </DocumentViewer>
        )}
        <p className="iv-t-caption iv-muted inv-flat">{texts.docsCaption}</p>
      </div>

      <div className="inv-stack inv-gap12">
        <h2 className="iv-t-headline" id="h-decl">
          {texts.declTitle}
        </h2>
        <p className="iv-t-subhead inv-flat">{texts.declIntro}</p>
        {groups.map((g) => {
          const done = g.accepted !== null
          return (
            <section
              key={g.key}
              id={`decl-${g.key}`}
              className={done ? 'iv-box inv-decl' : 'iv-box inv-decl inv-decl--next'}
              aria-labelledby={`decl-${g.key}-h`}
            >
              <div className="iv-box__head">
                <h3 className="iv-box__title" id={`decl-${g.key}-h`}>
                  {g.title}
                </h3>
                <Badge tone={done ? 'success' : 'warning'}>
                  {done ? texts.accepted : texts.todo}
                </Badge>
              </div>
              <p className={done ? 'iv-t-footnote inv-flat' : 'iv-t-subhead inv-flat'}>
                {g.summary}
              </p>
              {g.blocked && !done && editable ? (
                <p className="iv-note">
                  <Icon name="info" />
                  <span>
                    {texts.documentsFirst}{' '}
                    <a className="iv-link" href="#h-fdocs">
                      {texts.documentsGo}
                    </a>
                  </span>
                </p>
              ) : (
                <Check
                  label={texts.accept}
                  description={g.accepted ?? undefined}
                  checked={done || pending === g.key}
                  // An acceptance is not withdrawn here: a group accepted stays ticked.
                  disabled={done || !editable || pending !== null}
                  onChange={() => accept(g.key)}
                />
              )}
              {declFailed === g.key && (
                <StatusBanner tone="error" wide locale={locale}>
                  {texts.declFailed}
                </StatusBanner>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )

  const side = (
    <>
      {status && (
        <section className="iv-box inv-stack inv-gap8" aria-labelledby="h-st">
          <div className="iv-box__head">
            <h2 className="iv-box__title" id="h-st">
              {texts.statusTitle}
            </h2>
          </div>
          <WhoActs who="onevest" since={status.since ?? undefined} locale={locale}>
            {texts.review}
          </WhoActs>
          <p className="iv-t-footnote inv-flat">{texts.statusBody}</p>
          {status.fileHref && (
            <p className="inv-flat">
              <NextLink className="iv-link iv-t-footnote" href={status.fileHref}>
                {texts.statusFile}
              </NextLink>
            </p>
          )}
        </section>
      )}
      <section className="iv-box inv-stack inv-gap8" aria-labelledby="h-aide">
        <h2 className="iv-t-headline" id="h-aide">
          {texts.helpTitle}
        </h2>
        <p className="iv-t-footnote">{texts.helpBody}</p>
        <ContactCard contact={contact} plain locale={locale} />
      </section>
    </>
  )

  // The foot (D1 v248): the count while something is left, or phase 4's reason; the button leads
  // to the first point left, locked, never to an error.
  // Complete with phase 4 open, the foot says its own done state (`EngagementEtats`, « Engagement
  // complet », #721 point 25.4).
  const foot: ActionLeft | undefined = left
    ? { left: 1, nature: 'points', say: left.say, next: { name: '', href: `#${left.first}` } }
    : complete && next
      ? { left: 0, nature: 'points', doneSay: complete.title }
      : undefined
  return (
    <Journey
      fields="required"
      phases={
        <>
          <PhaseBar phases={phases} at={at} linkAs={NextLink} locale={locale} />
          {who && <WhoActs {...who} band locale={locale} />}
        </>
      }
      title={texts.title}
      saved={saved}
      left={foot}
      next={
        left
          ? { href: `#${left.first}`, label: texts.next }
          : next
            ? { href: next, label: texts.next }
            : undefined
      }
      texts={{
        railTitle: '',
        railLabel: '',
        later: texts.later,
        mobile: texts.mobile,
        next: texts.next,
        handoverTitle: texts.handoverTitle,
        handoverBody: texts.handoverBody,
        close: texts.close,
      }}
      locale={locale}
    >
      <div className="inv-tunnel inv-stack inv-gap24">
        {complete && (
          <StatusBanner tone="success" title={complete.title} wide role="status" locale={locale}>
            {complete.body}
          </StatusBanner>
        )}
        <PageColumns main={main} side={side} stay />
        <p className="iv-t-caption iv-muted inv-tunnel-risk">{texts.risk}</p>
      </div>
    </Journey>
  )
}

/**
 * « Montant de l'engagement » (investor PRD 10.1: pre-filled, a change reported to the sales
 * contact): saved in `core` when the field is left or on Enter, then the page is read again. A
 * refusal is said under the field; an empty field is said missing, never sent.
 */
function AmountField({
  id,
  amount,
  editable,
  texts,
  locale,
}: {
  id: string
  amount: Amount
  editable: boolean
  texts: Texts
  locale: Locale
}) {
  const router = useRouter()
  const shown = (cents: number | null) =>
    cents == null
      ? ''
      : formatAmount(cents / 100, { locale, currency: amount.currency, decimals: 2 })
  const [text, setText] = useState(shown(amount.cents))
  const [error, setError] = useState<string | null>(null)
  // `core` refused the change because a first signature froze it: the field turns read-only.
  const [frozen, setFrozen] = useState(false)
  const open = editable && !frozen
  // While the amount is saved the field holds still and says it is busy, until the page reads again.
  const [saving, start] = useTransition()
  const why = (result: Exclude<Done, { ok: true }>) => {
    if (result.gate === 'signatures') {
      setFrozen(true)
      return texts.amountFrozen
    }
    const field = result.fields?.amount
    return field === 'below_minimum'
      ? texts.amountBelow
      : field === 'below_access_floor'
        ? texts.amountBelowFloor
        : field === 'above_maximum'
          ? texts.amountAbove
          : field === 'minimum_unknown'
            ? texts.amountUnknown
            : field === 'invalid'
              ? texts.amountInvalid
              : texts.amountFailed
  }
  const send = () => {
    if (!open) return
    // An English amount groups by commas (« €5,000,000.00 », the field's own pre-fill).
    const cents = parseEuros(locale === 'en' ? text.replace(/,/g, '') : text)
    if (cents === null) return setError(texts.amountMissing)
    if (Number.isNaN(cents) || cents <= 0) return setError(texts.amountInvalid)
    setError(null)
    // The same amount is never sent: leaving the field is no confirmation of 1vest's amount
    // (`core` would record one); only the box confirms it (D1 (suite) v11 `EngagementMontant`).
    if (cents === amount.cents) return
    start(async () => {
      const result = await saveAmount(id, cents)
      if (result.ok) router.refresh()
      else setError(why(result))
    })
  }
  // The box: ticked, 1vest's amount confirmed (`PUT commitment-amount` with it); unticked, the
  // confirmation withdrawn (`DELETE …/confirmation`). Refused, it says why and stays as it was.
  const [confirming, startConfirm] = useTransition()
  const tick = (checked: boolean) => {
    if (!open || amount.cents == null) return
    const cents = amount.cents
    setError(null)
    startConfirm(async () => {
      const result = checked ? await confirmAmount(id, cents) : await unconfirmAmount(id)
      if (result.ok) router.refresh()
      // A refusal of the amount itself (its class's minimum moved with the NAV, say) says
      // why, as the field does; anything else asks to try again.
      else
        setError(
          result.gate === 'signatures' || result.fields?.amount ? why(result) : texts.confirmFailed,
        )
    })
  }
  const mark = amount.mark && (
    <p className="iv-field__help">
      <Mark icon={amount.mark.icon} text={amount.mark.text} />
    </p>
  )
  // A reader who may not fill the commitment reads the amount, its mark beside it.
  if (amount.plain)
    return (
      <KeyValue
        stacked
        items={[
          {
            key: 'amount',
            label: texts.amount,
            value: (
              <span className="iv-tnum">
                {shown(amount.cents)}
                {amount.mark && <Mark icon={amount.mark.icon} text={amount.mark.text} />}
              </span>
            ),
          },
        ]}
      />
    )
  return (
    <>
      <TextField
        label={texts.amount}
        name="amount"
        inputMode="decimal"
        autoComplete="off"
        required
        readOnly={!open || saving}
        aria-busy={saving || undefined}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={send}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            send()
          }
        }}
        help={texts.amountHelp}
        error={error ?? undefined}
        locale={locale}
      />
      {mark}
      {amount.confirm && (
        <Check
          label={texts.confirm}
          description={amount.confirm.checked ? (amount.confirm.note ?? undefined) : undefined}
          checked={amount.confirm.checked !== confirming}
          disabled={!open || confirming || saving}
          aria-busy={confirming || undefined}
          onChange={(event) => tick(event.target.checked)}
        />
      )}
    </>
  )
}
