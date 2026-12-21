'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { saidFor } from '@1vest/portal/refusal'
import {
  Badge,
  Button,
  Check,
  ChoiceGroup,
  ConfirmCard,
  FileDrop,
  FileRow,
  fill,
  formatNumber,
  JourneyShell,
  type JourneyStep,
  Mark,
  Note,
  type Provenance,
  SaveState,
  Select,
  StatusBanner,
  TextArea,
  TextButton,
  TextField,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import { startTransition, useActionState, useCallback, useRef, useState } from 'react'
import type { EvidenceAnswer } from '../app/(parcours)/souscriptions/[id]/remplir/actions'
import type { StepState } from '../app/(parcours)/souscriptions/actions'
import { DETAIL_MAX, marksOf, ORIGINS, type Proposal, type ReadMark, SOURCES } from '../lib/fill'
import { ACCEPTED_DOCUMENTS, MAX_DOCUMENT_BYTES } from '../lib/upload'
import { UploadCap } from './upload-cap'
import { useEvidence } from './use-evidence'

type Action = (state: StepState, form: FormData) => Promise<StepState>
type Drop = (input: {
  id: string
  uploaded?: unknown
  documentId?: string
}) => Promise<EvidenceAnswer>
type Withdraw = (input: { documentId: string }) => Promise<void>

const GROUP = 'origine-des-fonds'
const ALONE = ['risks', 'documents', 'fees', 'tax', 'advice'] as const

type Props = {
  action: Action
  send: Action
  /** Files the evidence dropped, then reads it (#239). */
  drop: Drop
  /** Withdraws the evidence dropped and let go before « Enregistrer » (#239). */
  withdraw?: Withdraw
  steps: JourneyStep[]
  railTitle: string
  id: string
  holderId: string
  name: string
  female: boolean
  /** The answers the order holds, to start from. */
  initial: { sources: string[]; detail: string }
  /** Filled for the client and not changed by them since: the card of state 9. */
  saved: { by: string } | null
  /** What the saving kept of the reading (`after.reading`): the marks of the card (state 9). */
  read?: {
    kind: string | null
    fields: { sourceOfFunds?: ReadMark; sourceOfFundsDetail?: ReadMark }
  } | null
  /** `core` offers the send (`send_for_confirmation`). */
  canSend: boolean
  /** « Envoyé à … le … à … », once sent and nothing changed since. */
  sentLine?: string
  footnote: string
  /** « 11:24 », the time of the last saving. */
  savedAt?: string
  today: string
  locale: Locale
}

/**
 * D2 PAR-33-remplir: the adviser fills, for the client, the group « Origine des fonds » of the
 * declarations, the document first (its origin and the day it came), then the sources and the
 * details. The other groups stay the client's, listed as such. Saved, the group reads as a card
 * « À confirmer » (state 9), and the foot sends the answers to the client, who accepts them alone.
 * The document is read as soon as it is dropped (#239): the answers it gives are prefilled, marked
 * « Lu sur … » while they stay as read, « Corrigé par vous » once changed; the card keeps the marks.
 *
 * Each saving draws the page again with a new `saveId` (the filling's id): the form then starts
 * again from it, closed on the card (state 9), with no document in hand.
 */
export function FillForm({ saveId, ...props }: Props & { saveId: string | null }) {
  return <Journey key={saveId ?? 'new'} {...props} />
}

function Journey({
  action,
  send,
  drop,
  withdraw,
  steps,
  railTitle,
  id,
  holderId,
  name,
  female,
  initial,
  saved,
  read,
  canSend,
  sentLine,
  footnote,
  savedAt,
  today,
  locale,
}: Props) {
  const router = useRouter()
  const f = female ? '.f' : ''
  const [state, submit, busy] = useActionState(action, null)
  const [sendState, doSend, sending] = useActionState(send, null)
  const [editing, setEditing] = useState(!saved)
  const [sources, setSources] = useState<string[]>(initial.sources)
  const [detail, setDetail] = useState(initial.detail)
  // What the adviser entered since the drop: the reading never replaces it (D2 v136, state a).
  const typed = useRef({ sources: false, detail: false })
  const prefill = useCallback((reading: Proposal) => {
    if (reading.sourceOfFunds.length > 0 && !typed.current.sources)
      setSources(reading.sourceOfFunds)
    if (reading.sourceOfFundsDetail && !typed.current.detail) setDetail(reading.sourceOfFundsDetail)
  }, [])
  const doc = useEvidence({ holderId, subscriptionId: id }, drop, prefill, withdraw)
  /** The evidence sent with the last « Enregistrer ». */
  const [sentId, setSentId] = useState<string | null>(null)
  // An answer already there at the drop (the client's, or one entered before) is entered too.
  const take = (files: File[]) => {
    typed.current = { sources: sources.length > 0, detail: detail.trim() !== '' }
    void doc.take(files)
  }
  const file = doc.file
  const sendForm = useRef<HTMLFormElement>(null)
  const label = (code: string) => t(`inv.decl.sof.${code}` as MessageKey, locale)
  const kindOf = (kind: string | null) =>
    kind
      ? t(`partner.evidence.kind.${kind}` as MessageKey, locale)
      : t('partner.evidence.kind.none', locale)
  const marks = marksOf(doc.reading, { sourceOfFunds: sources, sourceOfFundsDetail: detail })
  // « Cession immobilière : lu sur l'attestation de vente »; once changed, « Corrigé par vous »
  // and « Revenir à la lecture », which puts back the value read (D2 v136, state e).
  const markOf = (mark: ReadMark | undefined, back: () => void, what?: string) => {
    if (!mark || !doc.reading || doc.phase !== 'done') return null
    if (mark === 'corrected') {
      return (
        <span className="iv-hstack">
          <Mark icon="edit" text={t('partner.fill.corrected', locale)} />
          <TextButton onClick={back}>{t('partner.fill.read.back', locale)}</TextButton>
        </span>
      )
    }
    const kind = kindOf(doc.reading.kind)
    return (
      <Mark
        icon="document"
        text={
          what
            ? fill(t('partner.fill.read.answers', locale), { answers: what, kind })
            : fill(t('partner.fill.read.on', locale), { kind })
        }
      />
    )
  }
  const sourcesMark = markOf(
    marks.sourceOfFunds,
    () => setSources(doc.reading?.sourceOfFunds ?? []),
    sources.map(label).join(', '),
  )
  const detailMark = markOf(marks.sourceOfFundsDetail, () =>
    setDetail(doc.reading?.sourceOfFundsDetail ?? ''),
  )
  const closed = state?.error === 'closed' || doc.error === 'closed'
  // Under the day's cap the banner speaks alone: no earlier refusal stays under the zone (#216).
  const evidenceCode = doc.capped
    ? undefined
    : doc.error && doc.error !== 'closed'
      ? doc.error === 'plain'
        ? 'unavailable'
        : doc.error
      : state?.fields?.evidence === 'gone' && sentId !== doc.documentId
        ? undefined
        : state?.fields?.evidence
  const evidenceError = evidenceCode
    ? ((t(
        (evidenceCode === 'gone'
          ? 'partner.fill.evidence.gone'
          : `partner.attest.report.${evidenceCode}`) as MessageKey,
        locale,
      ) as string | undefined) ?? t('partner.attest.report.content', locale))
    : undefined
  const size = file ? formatNumber(Math.max(0.1, file.size / 1_048_576), locale, 1) : ''
  const fileMessage =
    doc.phase === 'reading'
      ? fill(t('partner.fill.reading', locale), { size })
      : doc.unread
        ? t('partner.fill.unread', locale)
        : !doc.reading
          ? t('partner.fill.by_you', locale)
          : doc.reading.read === 1
            ? t('partner.fill.read.one', locale)
            : doc.reading.read > 1
              ? fill(t('partner.fill.read.many', locale), { count: doc.reading.read })
              : t('partner.fill.read.none', locale)
  const fieldError = (key: string, code: string | undefined) =>
    code ? t(`partner.fill.${key}.${code}` as MessageKey, locale) : undefined
  const groupTitle = t('partner.fill.group', locale)
  const cardMark = (mark: ReadMark | undefined): Provenance | undefined =>
    !mark || !read
      ? undefined
      : mark === 'corrected'
        ? { icon: 'edit', text: t('partner.fill.corrected', locale) }
        : {
            icon: 'document',
            text: fill(t('partner.fill.read.on', locale), { kind: kindOf(read.kind) }),
          }
  const open = editing || !saved
  return (
    <>
      <JourneyShell
        railTitle={railTitle}
        railLabel={t('partner.journey.rail', locale)}
        steps={steps}
        title={t('partner.fill.title', locale)}
        fields="required"
        save={savedAt ? <SaveState state="saved" time={savedAt} locale={locale} /> : undefined}
        linkAs={NextLink}
        later={{
          label: t('partner.journey.later', locale),
          onClick: () => router.push(`/souscriptions/${id}`),
        }}
        next={
          open || canSend
            ? {
                label: fill(t('partner.fill.send', locale), { name }),
                busy: sending,
                onClick: () => sendForm.current?.requestSubmit(),
              }
            : undefined
        }
        left={
          open
            ? {
                left: 1,
                nature: 'saves',
                next: { name: t('partner.fill.group.name', locale), href: `#${GROUP}` },
              }
            : {
                left: 0,
                nature: 'saves',
                hint: sentLine ?? fill(t(`partner.fill.ready${f}` as MessageKey, locale), { name }),
              }
        }
        locale={locale}
      >
        <div className="iv-vstack par-fill">
          {closed ? (
            <StatusBanner tone="error" locale={locale}>
              {fill(t(`partner.fill.closed${f}` as MessageKey, locale), { name })}{' '}
              <NextLink className="iv-link" href={`/souscriptions/${id}`}>
                {t('partner.fill.closed.back', locale)}
              </NextLink>
            </StatusBanner>
          ) : (
            (state?.error || sendState?.error) && (
              <StatusBanner tone="error" locale={locale}>
                {saidFor(
                  sendState?.error ?? state?.error,
                  t(sendState?.error ? 'partner.fill.send.error' : 'partner.fill.error', locale),
                  locale,
                )}
              </StatusBanner>
            )
          )}
          <StatusBanner
            wide
            icon="edit"
            title={fill(t('partner.fill.banner', locale), { name })}
            locale={locale}
          >
            {` ${t(`partner.fill.banner.body${f}` as MessageKey, locale)}`}
          </StatusBanner>
          <section className="iv-box" aria-labelledby="seul">
            <div className="iv-box__head">
              <h3 id="seul" className="iv-box__title">
                {fill(t(`partner.fill.alone${f}` as MessageKey, locale), { name })}
              </h3>
            </div>
            <ul className="par-alone">
              {ALONE.map((g) => (
                <li key={g}>
                  <span>{t(`inv.decl.${g}.title` as MessageKey, locale)}</span>
                  <Mark icon="person" text={t(`partner.fill.reserved${f}` as MessageKey, locale)} />
                </li>
              ))}
            </ul>
          </section>
          {open ? (
            <form
              className="iv-box iv-confirm iv-confirm--open iv-vstack par-form"
              aria-labelledby={GROUP}
              onSubmit={(event) => {
                event.preventDefault()
                // The evidence is filed and read before its origin is given: a press while it goes
                // or is read saves nothing (D2 v136 state a draws « Enregistrer » as usual).
                // A document refused (by the upload, or by core at a saving) stays on its row until
                // it is replaced or removed: the answers never go without the document in hand.
                // A second press while saving is held by the kit's busy Button.
                if (doc.busy || (file && evidenceError)) return
                const data = new FormData(event.currentTarget)
                // core's « gone » speaks of the document sent: a new one dropped in its place
                // can be saved.
                setSentId(doc.documentId)
                startTransition(() => submit(data))
              }}
            >
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="holderId" value={holderId} />
              {doc.documentId && doc.phase === 'done' && (
                <input type="hidden" name="evidenceId" value={doc.documentId} />
              )}
              <div className="iv-box__head">
                <h3 id={GROUP} className="iv-box__title">
                  {groupTitle}
                </h3>
                <Badge tone="info">{t('partner.fill.group.todo', locale)}</Badge>
              </div>
              <p className="iv-t-body iv-muted">
                {fill(t(`partner.fill.lead${f}` as MessageKey, locale), { name })}
              </p>
              {doc.capped && <UploadCap onDismiss={doc.dismissCap} locale={locale} />}
              {file ? (
                <FileRow
                  name={file.name}
                  state={
                    doc.phase === 'sending'
                      ? 'sending'
                      : doc.phase === 'reading'
                        ? 'reading'
                        : evidenceError
                          ? 'error'
                          : 'ok'
                  }
                  progress={doc.progress}
                  message={evidenceError ?? fileMessage}
                  onCancel={doc.remove}
                  onRemove={doc.remove}
                  onReplace={doc.remove}
                  locale={locale}
                />
              ) : (
                <FileDrop
                  title={t('partner.fill.drop', locale)}
                  overTitle={t('partner.attest.drop.over', locale)}
                  hint={t('partner.attest.drop.hint', locale)}
                  accept={ACCEPTED_DOCUMENTS.join(',')}
                  maxBytes={MAX_DOCUMENT_BYTES}
                  onFiles={take}
                  locale={locale}
                />
              )}
              {!file && evidenceError && (
                <p className="iv-field__error" role="alert">
                  {evidenceError}
                </p>
              )}
              {file && (
                <div className="iv-fieldgrid">
                  <Select
                    label={t('partner.fill.origin', locale)}
                    name="origin"
                    defaultValue=""
                    placeholder={t('partner.fill.origin.pick', locale)}
                    options={ORIGINS.map((o) => ({
                      value: o,
                      label: t(
                        `partner.fill.origin.${o}${o === 'dropped_off' ? f : ''}` as MessageKey,
                        locale,
                      ),
                    }))}
                    error={fieldError('origin', state?.fields?.origin)}
                    locale={locale}
                  />
                  <TextField
                    label={t('partner.fill.received', locale)}
                    name="receivedOn"
                    type="date"
                    defaultValue={today}
                    max={today}
                    error={fieldError('received', state?.fields?.receivedOn)}
                    locale={locale}
                  />
                </div>
              )}
              {doc.phase === 'reading' && (
                <Note icon="document">{t('partner.fill.reading.note', locale)}</Note>
              )}
              {doc.phase === 'done' && doc.reading && doc.reading.read > 0 && (
                <Note icon="document">{t('partner.fill.prefilled', locale)}</Note>
              )}
              {doc.phase === 'done' && doc.unread && (
                <Note icon="info">
                  <b>
                    {t(
                      doc.unread === 'readings'
                        ? 'partner.fill.unread.readings'
                        : 'partner.fill.unread.failed',
                      locale,
                    )}
                  </b>{' '}
                  {t('partner.fill.unread.body', locale)}
                  {doc.unread === 'readings' ? (
                    ` ${t('partner.fill.unread.tomorrow', locale)}`
                  ) : (
                    <>
                      {' '}
                      <button type="button" className="iv-link" onClick={doc.retry}>
                        {t('partner.fill.unread.retry', locale)}
                      </button>
                    </>
                  )}
                </Note>
              )}
              <ChoiceGroup legend={t('inv.decl.sof.question', locale)}>
                <div className="par-sources">
                  {SOURCES.map((code) => (
                    <Check
                      key={code}
                      id={code === SOURCES[0] ? `${GROUP}-first` : undefined}
                      name="sourceOfFunds"
                      value={code}
                      checked={sources.includes(code)}
                      onChange={(event) => {
                        typed.current.sources = true
                        setSources((v) =>
                          event.target.checked ? [...v, code] : v.filter((x) => x !== code),
                        )
                      }}
                      label={label(code)}
                    />
                  ))}
                </div>
                {sourcesMark && <p className="iv-field__help">{sourcesMark}</p>}
              </ChoiceGroup>
              {state?.fields?.sourceOfFunds && (
                <p className="iv-field__error" role="alert">
                  {t('partner.fill.sources.missing', locale)}
                </p>
              )}
              <TextArea
                label={t('inv.decl.sof.detail', locale)}
                optional
                name="sourceOfFundsDetail"
                rows={2}
                value={detail}
                onChange={(value) => {
                  typed.current.detail = true
                  setDetail(value)
                }}
                help={detailMark ?? undefined}
                maxLength={DETAIL_MAX}
                error={fieldError('detail', state?.fields?.sourceOfFundsDetail)}
                locale={locale}
              />
              <p className="iv-t-footnote iv-muted">{footnote}</p>
              <div className="iv-box__foot">
                <Button
                  variant="tertiary"
                  size="sm"
                  onClick={() => {
                    if (!saved) {
                      // Nothing saved yet: the evidence dropped is withdrawn as the page is left.
                      doc.remove()
                      return router.push(`/souscriptions/${id}`)
                    }
                    // Back to the card as saved: what was ticked or dropped meanwhile is let go.
                    setSources(initial.sources)
                    setDetail(initial.detail)
                    doc.remove()
                    setEditing(false)
                  }}
                >
                  {t('ui.cancel', locale)}
                </Button>
                <Button variant="secondary" size="sm" type="submit" busy={busy}>
                  {t('ui.save', locale)}
                </Button>
              </div>
            </form>
          ) : (
            <ConfirmCard
              id={GROUP}
              title={groupTitle}
              status={{ tone: 'warning', label: t('partner.fill.group.confirm', locale) }}
              by={saved?.by}
              byIcon="edit"
              items={[
                {
                  label: t('inv.decl.sof.question', locale),
                  value: initial.sources.map(label).join(', '),
                  from: cardMark(read?.fields.sourceOfFunds),
                },
                ...(initial.detail
                  ? [
                      {
                        label: t('inv.decl.sof.detail', locale),
                        value: initial.detail,
                        from: cardMark(read?.fields.sourceOfFundsDetail),
                      },
                    ]
                  : []),
              ]}
              onEdit={() => setEditing(true)}
              editLabel={t('partner.fill.edit', locale)}
              locale={locale}
            />
          )}
        </div>
      </JourneyShell>
      <form
        ref={sendForm}
        hidden
        onSubmit={(event) => {
          event.preventDefault()
          const data = new FormData(event.currentTarget)
          startTransition(() => doSend(data))
        }}
      >
        <input type="hidden" name="id" value={id} />
      </form>
    </>
  )
}
