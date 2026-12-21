'use client'

import type { Locale } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import {
  ActionBar,
  Button,
  Check,
  Compare,
  ConfirmCard,
  ConfirmPage,
  Dialog,
  type DictationSettle,
  DocumentViewer,
  FileDrop,
  fill,
  Mark,
  Note,
  OtpField,
  OwnershipGraph,
  RadioCard,
  RadioCards,
  StatusBanner,
  TextArea,
  Toast,
  Toasts,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import { Fragment, type ReactNode, useEffect, useRef, useState, useTransition } from 'react'
import {
  askCompanyCode,
  confirmCompanySection,
  fileReportPiece,
  prepareReportPiece,
  reportCompanySection,
  signCompanyFile,
} from '@/app/(espace)/profil/societes/actions'
import type { BlockView, CompanySection } from '@/lib/company-file'
import { downloadUrl } from '@/lib/download'
import { fileOf, PdfPage, usePdf } from './pdf-pages'

/** The longest « Ce qui est exact » `core` takes (`REPORT_MAX`). */
const REPORT_MAX = 1000
const MAX_BYTES = 20 * 1024 * 1024

export type CompanyBar = {
  left: number
  held: number
  status: string
  next: { key: CompanySection; say: string } | null
}

/**
 * The blocks of a firm's company's file, as its representative confirms them (D1 (suite) v64
 * `SocieteDossier`, `SocieteDossierEtats` 2 a to 2 e) or confirms the update his adviser prepared
 * (5 b): read only, each value with its mark; « Confirmer » and « Signaler une erreur » at each
 * block's foot; the bar that counts what is left and opens « Signer pour la société »; the update's
 * box and its code. `core` keeps every state; a gesture writes, then the page reads again.
 */
export function CompanyFileScreen({
  holderId,
  fileId,
  company,
  adviser,
  mode,
  blocks,
  bar,
  confirmedDays,
  signHref,
  updateSigns,
  updateBox,
  doneHref,
  laterHref,
  rest,
  texts,
  locale,
}: {
  holderId: string
  fileId: string
  company: string
  adviser: string
  mode: 'review' | 'update'
  blocks: BlockView[]
  bar: CompanyBar
  /** Each confirmed block's day, as the page says it. */
  confirmedDays: Partial<Record<CompanySection, string>>
  signHref: string
  /** An update that touches a document is signed (3), not confirmed by its box. */
  updateSigns: boolean
  /** « Je confirme ce changement au nom de … ». */
  updateBox: string
  /** Where the page goes once the update is confirmed (5 c). */
  doneHref: string
  /** « Reprendre plus tard » (2 a) or « Plus tard » (5 b): where the page is left for. */
  laterHref: string
  /** What the page shows between the blocks and the update's box (5 b « Le reste du dossier »). */
  rest?: ReactNode
  texts: Record<string, string>
  locale: Locale
}) {
  const say = (key: string, values?: Record<string, string | number>) =>
    values ? fill(texts[key] ?? key, values) : (texts[key] ?? key)
  const router = useRouter()
  const [busy, start] = useTransition()
  const [now, setNow] = useState<Set<CompanySection>>(new Set())
  const [failed, setFailed] = useState<number | false>(false)
  const [reporting, setReporting] = useState<BlockView | null>(null)
  const [sent, setSent] = useState(false)
  const [viewing, setViewing] = useState<{ label: string; documentId: string } | null>(null)
  const [agreed, setAgreed] = useState(false)
  const [coding, setCoding] = useState<{ to: string } | null>(null)

  const confirm = (key: CompanySection) =>
    start(async () => {
      const result = await confirmCompanySection(holderId, key)
      if (result.ok) {
        setNow((all) => new Set(all).add(key))
        setFailed(false)
      } else setFailed(result.status)
      router.refresh()
    })

  // The code is asked once the box is ticked: the bar stays locked until then (5 b).
  const askCode = () => {
    if (!agreed) return
    start(async () => {
      const result = await askCompanyCode(holderId)
      if (result.ok) setCoding({ to: result.to ?? '' })
      else setFailed(result.status)
    })
  }

  const update = mode === 'update'
  const total = blocks.length
  const reports = blocks.filter((b) => b.state === 'reported' || b.state === 'checking')
  return (
    <>
      {failed !== false && (
        <StatusBanner tone="error" wide locale={locale}>
          {failedText(failed, say('inv.cf.confirm.failed'), locale)}
        </StatusBanner>
      )}
      <ConfirmPage pairs={!update} due locale={locale}>
        {blocks.map((b) => (
          <Block
            key={b.key}
            block={b}
            update={update}
            confirmedNow={now.has(b.key) && b.state === 'confirmed'}
            confirmedOn={confirmedDays[b.key]}
            onConfirm={() => confirm(b.key)}
            onReport={() => setReporting(b)}
            onOpen={setViewing}
            say={say}
            locale={locale}
          />
        ))}
      </ConfirmPage>
      {rest}
      {update && !updateSigns && (
        <section className="iv-box" aria-labelledby="cf-update-confirm" id="cf-update-box">
          <div className="iv-box__head">
            <h2 className="iv-box__title" id="cf-update-confirm">
              {say('inv.cf.update.confirm.title')}
            </h2>
          </div>
          <Check
            label={updateBox}
            checked={agreed}
            onChange={(event) => setAgreed(event.target.checked)}
          />
          <p className="iv-t-footnote iv-muted inv-flat">{say('inv.cf.update.code.note')}</p>
        </section>
      )}
      {update ? (
        <ActionBar
          total={1}
          nature="blocks"
          left={reports.length > 0 || (!updateSigns && !agreed) ? 1 : 0}
          say={
            reports.length > 0 ? (
              say('inv.cf.update.why.reports', { adviser })
            ) : (
              <>
                {say(total === 1 ? 'inv.cf.update.left.one' : 'inv.cf.update.left.other', {
                  n: total,
                })}
                {/* Why the button waits, under the count that describes it (5 b). */}
                {!updateSigns && !agreed && (
                  <span className="iv-t-caption iv-muted" style={{ display: 'block' }}>
                    {say('inv.cf.update.why.box')}
                  </span>
                )}
              </>
            )
          }
          next={{
            name: say('inv.cf.update.confirm.title'),
            href: reports[0] ? `#cf-${reports[0].key}` : '#cf-update-box',
          }}
          doneSay={say(total === 1 ? 'inv.cf.update.left.one' : 'inv.cf.update.left.other', {
            n: total,
          })}
          plain
          later={{ label: say('inv.cf.update.later'), href: laterHref }}
          action={
            updateSigns
              ? { label: say('inv.cf.sign.action'), onClick: () => router.push(signHref) }
              : { label: say('inv.cf.update.action'), onClick: askCode, busy }
          }
          locale={locale}
        />
      ) : (
        <ActionBar
          total={total}
          nature="blocks"
          left={bar.left + bar.held}
          say={bar.held > 0 ? bar.status : undefined}
          sayNext={bar.held > 0}
          next={bar.next ? { name: bar.next.say, href: `#cf-${bar.next.key}` } : undefined}
          doneSay={bar.status}
          later={{ label: say('inv.cf.later'), href: laterHref }}
          action={{ label: say('inv.cf.sign.action'), onClick: () => router.push(signHref) }}
          locale={locale}
        />
      )}
      {reporting && (
        <ReportDialog
          block={reporting}
          holderId={holderId}
          fileId={fileId}
          adviser={adviser}
          company={company}
          onClose={() => setReporting(null)}
          onSent={() => {
            setReporting(null)
            setSent(true)
            router.refresh()
          }}
          say={say}
          locale={locale}
        />
      )}
      {coding && (
        <CodeDialog
          to={coding.to}
          onCancel={() => setCoding(null)}
          onResend={askCode}
          sign={(code) => signCompanyFile(holderId, code, agreed)}
          onDone={() => router.push(doneHref)}
          say={say}
          locale={locale}
        />
      )}
      {viewing && (
        <Viewer doc={viewing} onClose={() => setViewing(null)} say={say} locale={locale} />
      )}
      <Toasts>
        {sent && (
          <Toast onClose={() => setSent(false)} locale={locale}>
            {say('inv.cf.report.sent', { adviser })}
          </Toast>
        )}
      </Toasts>
    </>
  )
}

type Say = (key: string, values?: Record<string, string | number>) => string

/** A block's values, each with its mark (the kit's `iv-kv`), for a block laid out its own way. */
function Values({ rows }: { rows: BlockView['rows'] }) {
  if (rows.length === 0) return null
  return (
    <dl className="iv-kv">
      {rows.map((r) => (
        <Fragment key={r.key}>
          <dt>{r.label}</dt>
          <dd>
            {r.value}
            {r.mark && <Mark {...r.mark} />}
          </dd>
        </Fragment>
      ))}
    </dl>
  )
}

const HOLD = { display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' } as const
const SIDE = {
  flex: '1 1 320px',
  minWidth: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
} as const
const GREY = { background: 'var(--surface-2, var(--surface))', padding: '12px 16px' } as const

function Block({
  block: b,
  update,
  confirmedNow,
  confirmedOn,
  onConfirm,
  onReport,
  onOpen,
  say,
  locale,
}: {
  block: BlockView
  update: boolean
  confirmedNow: boolean
  confirmedOn: string | undefined
  onConfirm: () => void
  onReport: () => void
  onOpen: (doc: { label: string; documentId: string }) => void
  say: Say
  locale: Locale
}) {
  const due = b.state === 'to_confirm' || b.state === 'corrected' || b.state === 'changed'
  const held = b.state === 'reported' || b.state === 'checking'
  // The register's word: in agreement, a note; in disagreement, a warning and what to do (v70 4 a, 5 a).
  const note = b.warning ? (
    <>
      <StatusBanner tone="warning" title={b.warning.title} wide locale={locale}>
        {' '}
        {b.warning.text}
      </StatusBanner>
      <p className="iv-t-footnote iv-muted inv-flat">{b.warning.after}</p>
    </>
  ) : (
    b.note && (
      <Note icon="check-circle">
        {b.note.title && <b>{b.note.title}</b>} {b.note.text}
      </Note>
    )
  )
  const opens = b.opens.map((o) => (
    <Button
      key={o.documentId}
      variant="tertiary"
      size="sm"
      icon="document"
      onClick={() => onOpen(o)}
    >
      {o.label}
    </Button>
  ))
  // Détention (D1 `SocieteDossier`): the graph, beside its holders, the register's word, the
  // pieces and their « Ouvrir », across the page's two columns.
  const body = b.graph && (
    <div style={HOLD}>
      <div style={{ flex: '1 1 420px', minWidth: 0 }}>
        <OwnershipGraph
          label={b.graph.label}
          nodes={b.graph.nodes}
          edges={b.graph.edges}
          subject={b.graph.subject}
          locale={locale}
        />
      </div>
      <div style={SIDE}>
        <Values rows={b.rows} />
        {note}
        <Values rows={b.pieces} />
        {opens.length > 0 && (
          <div className="iv-hstack" style={{ gap: 8, flexWrap: 'wrap' }}>
            {opens}
          </div>
        )}
      </div>
    </div>
  )
  return (
    <ConfirmCard
      id={`cf-${b.key}`}
      title={b.title}
      status={b.badge}
      confirmable={b.state === 'corrected' || b.state === 'changed'}
      wide={Boolean(body)}
      body={body || undefined}
      lead={
        b.compare && (
          <Compare
            sides={[
              { icon: 'history', source: b.compare.before.source, value: b.compare.before.value },
              { icon: 'person', source: b.compare.after.source, value: b.compare.after.value },
            ]}
          />
        )
      }
      items={[...b.rows, ...(body ? [] : b.pieces)].map((r) => ({
        label: r.label,
        value: r.value,
        ...(r.mark ? { from: r.mark } : {}),
      }))}
      keepFrom
      confirmedNow={!update && confirmedNow}
      confirmedOn={!update && !confirmedNow && b.state === 'confirmed' ? confirmedOn : undefined}
      onConfirm={!update && due ? onConfirm : undefined}
      aboveFoot={
        <>
          {!body && note}
          {b.footnote && <p className="iv-t-footnote iv-muted inv-flat">{b.footnote}</p>}
          {b.ownFile && (
            <p className="iv-t-footnote iv-muted inv-flat">
              {say('inv.cf.own_file.note')}{' '}
              <NextLink className="iv-link" href="/profil/dossier">
                {say('inv.cf.own_file.link')}
              </NextLink>
            </p>
          )}
          {b.report && (
            <div className="iv-box" style={GREY}>
              <p className="iv-t-footnote inv-flat">
                <b>{b.report.title}</b>
                <br />
                {b.report.quote}
              </p>
            </div>
          )}
          {b.answer && (
            <div className="iv-box" style={GREY}>
              <p className="iv-t-footnote inv-flat">
                <b>{b.answer.title}</b>
                {b.answer.quote && (
                  <>
                    <br />
                    {b.answer.quote}
                  </>
                )}
              </p>
            </div>
          )}
          {b.transmitted && (
            <Note icon="shield-check">
              <b>{b.transmitted.title}</b> {b.transmitted.text}
            </Note>
          )}
        </>
      }
      footAction={
        held ? (
          b.report && (
            <p className="iv-t-footnote iv-muted inv-flat" style={{ flex: 1 }}>
              {b.report.status}
            </p>
          )
        ) : (
          <>
            {!body && opens}
            <Button variant="tertiary" size="sm" icon="flag" onClick={onReport}>
              {say('inv.cf.report')}
            </Button>
          </>
        )
      }
      locale={locale}
    />
  )
}

/** « Signaler une erreur à … » (2 b): the value, what is exact, a piece of his, optional. */
function ReportDialog({
  block,
  holderId,
  fileId,
  adviser,
  company,
  onClose,
  onSent,
  say,
  locale,
}: {
  block: BlockView
  holderId: string
  fileId: string
  adviser: string
  company: string
  onClose: () => void
  onSent: () => void
  say: Say
  locale: Locale
}) {
  const [field, setField] = useState('')
  const [text, setText] = useState('')
  const [piece, setPiece] = useState<File | null>(null)
  const [errors, setErrors] = useState<{ field?: string; text?: string; send?: string }>({})
  const [busy, start] = useTransition()
  const settle = useRef<DictationSettle | null>(null)
  const send = async () => {
    // A dictation under way gives its last words first (D0 v90).
    const words = settle.current ? await settle.current() : text
    if (words !== text) setText(words)
    const wrong = {
      ...(field ? {} : { field: say('inv.cf.report.required.which') }),
      ...(!words.trim()
        ? { text: say('inv.cf.report.required.text') }
        : words.trim().length > REPORT_MAX
          ? { text: say('inv.cf.report.too_long', { max: REPORT_MAX }) }
          : {}),
    }
    setErrors(wrong)
    if (Object.keys(wrong).length) return
    start(async () => {
      let documentId: string | null = null
      if (piece) {
        const place = await prepareReportPiece(holderId, fileId, {
          mimeType: piece.type,
          sizeBytes: piece.size,
        })
        const put = place.ok
          ? await fetch(place.url, {
              method: 'PUT',
              headers: { 'content-type': piece.type },
              body: piece,
            }).catch(() => null)
          : null
        const filed =
          place.ok && put?.ok
            ? await fileReportPiece(holderId, fileId, {
                key: place.key,
                mimeType: piece.type,
                name: piece.name,
              })
            : null
        if (!filed?.ok) return setErrors({ send: say('inv.cf.report.failed') })
        documentId = filed.id
      }
      const result = await reportCompanySection(holderId, {
        section: block.key,
        field,
        text: words.trim(),
        documentId,
      })
      if (result.ok) onSent()
      else setErrors({ send: say('inv.cf.report.failed') })
    })
  }
  return (
    <Dialog
      open
      onClose={onClose}
      title={say('inv.cf.report.title', { adviser })}
      wide
      stack
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {say('inv.cf.report.cancel')}
          </Button>
          <Button busy={busy} onClick={send}>
            {say('inv.cf.report.send', { adviser })}
          </Button>
        </>
      }
      locale={locale}
    >
      {errors.send && (
        <StatusBanner tone="error" locale={locale}>
          {errors.send}
        </StatusBanner>
      )}
      <p className="inv-flat">
        {say('inv.cf.report.lead', { block: block.title, company, adviser })}
      </p>
      <RadioCards legend={say('inv.cf.report.which')} row error={errors.field}>
        {block.fields.map((f) => (
          <RadioCard
            key={f.value}
            name="cf-report-field"
            label={f.label}
            checked={field === f.value}
            onChange={() => setField(f.value)}
          />
        ))}
      </RadioCards>
      <TextArea
        label={say('inv.cf.report.right')}
        value={text}
        rows={2}
        onChange={setText}
        error={errors.text}
        settle={settle}
        locale={locale}
      />
      <p className="iv-field__label">{say('inv.cf.report.proof')}</p>
      <FileDrop
        title={piece ? piece.name : say('inv.cf.report.proof.drop')}
        overTitle={say('inv.cf.report.proof.drop')}
        hint={say('inv.cf.report.proof.hint')}
        accept="application/pdf,image/jpeg,image/png"
        maxBytes={MAX_BYTES}
        onFiles={(files) => setPiece(files[0] ?? null)}
        plain
        locale={locale}
      />
    </Dialog>
  )
}

/** The update's code (5 b): six digits from the e-mail, then « Confirmer ». */
function CodeDialog({
  to,
  onCancel,
  onResend,
  sign,
  onDone,
  say,
  locale,
}: {
  to: string
  onCancel: () => void
  onResend: () => void
  sign: (code: string) => Promise<{ ok: boolean; fields?: Record<string, string>; status?: number }>
  onDone: () => void
  say: Say
  locale: Locale
}) {
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, start] = useTransition()
  const go = () => {
    if (code.length !== 6) return setError(say('inv.cf.sign.why.code'))
    start(async () => {
      const result = await sign(code)
      if (result.ok) return onDone()
      const why = result.fields?.code
      setError(
        why === 'expired'
          ? say('inv.cf.sign.expired')
          : why === 'attempts'
            ? say('inv.cf.sign.attempts')
            : why
              ? say('inv.cf.sign.invalid')
              : say('inv.cf.sign.failed'),
      )
    })
  }
  return (
    <Dialog
      open
      onClose={onCancel}
      title={say('inv.cf.update.confirm.title')}
      actions={
        <>
          <Button variant="secondary" onClick={onCancel}>
            {say('inv.cf.update.code.cancel')}
          </Button>
          <Button busy={busy} onClick={go}>
            {say('inv.cf.update.code.confirm')}
          </Button>
        </>
      }
      locale={locale}
    >
      <OtpField
        label={say('inv.cf.update.code.label')}
        value={code}
        onChange={(value) => {
          setCode(value)
          setError(null)
        }}
        help={say('inv.cf.sign.code.sent', { to })}
        error={error ?? undefined}
        onResend={onResend}
        locale={locale}
      />
    </Dialog>
  )
}

/** « Ouvrir l'extrait », « Ouvrir les statuts »: the piece in the kit's viewer. */
function Viewer({
  doc,
  onClose,
  say,
  locale,
}: {
  doc: { label: string; documentId: string }
  onClose: () => void
  say: Say
  locale: Locale
}) {
  const reading = usePdf(fileOf(doc.documentId))
  const pages = reading.pdf?.numPages ?? 1
  const download = async () => {
    const url = await downloadUrl(doc.documentId)
    if (url) window.open(url, '_blank', 'noopener')
  }
  return (
    <DocumentViewer
      title={doc.label}
      meta={say('inv.cf.viewer.meta')}
      pages={pages}
      state={reading.state}
      {...reading.viewer}
      onDownload={download}
      onClose={onClose}
      locale={locale}
    >
      {reading.state === 'ready' &&
        Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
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
        ))}
    </DocumentViewer>
  )
}

/**
 * « Dossier validé, vos pouvoirs acceptés » (4 b): shown once (« Le bandeau de succès s'affiche
 * une fois »), then the page has its facts alone. The browser remembers it was seen, by company
 * and approval; before it knows, nothing is drawn.
 */
export function ApprovedBanner({
  id,
  title,
  text,
  locale,
}: {
  id: string
  title: string
  text: string
  locale: Locale
}) {
  const [show, setShow] = useState(false)
  useEffect(() => {
    const key = `iv-investor-company-approved:${id}`
    try {
      if (localStorage.getItem(key)) return
      localStorage.setItem(key, String(Date.now()))
    } catch {
      // A browser that keeps nothing shows it each time.
    }
    setShow(true)
  }, [id])
  if (!show) return null
  return (
    <StatusBanner tone="success" title={title} wide locale={locale}>
      {text}
    </StatusBanner>
  )
}
