'use client'

import type { Locale } from '@1vest/i18n'
import {
  Button,
  Check,
  Dialog,
  FieldsNote,
  FileDrop,
  FileRow,
  formatAmount,
  Note,
  parseEuros,
  RadioCard,
  RadioCards,
  Select,
  TextField,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useId, useRef, useState, useTransition } from 'react'
import { putBytes } from '@/components/file/piece'
import type { RuleEdit, RuleKind } from '@/lib/entity-people-view'
import { pagesOfFile } from '@/lib/file-pages'
import { fileItemPiece, prepareItemPiece, type Refusal } from '../piece-actions'
import { saveSignatureRule } from './actions'

/** What `core` takes for a piece (frames.md 6.99: « PDF, JPEG, PNG ou HEIC, 20 Mo au plus »). */
const ACCEPT = 'application/pdf,image/jpeg,image/png'
const MAX_BYTES = 20 * 1024 * 1024
const KINDS: readonly RuleKind[] = ['one_of_n', 'two_of_n', 'delegation']

export type RuleDialogTexts = {
  title: string
  kind: string
  kinds: Record<RuleKind, string>
  delegationDesc: string
  who: string
  whoHelp: string
  limit: string
  limitHelp: string
  proof: string
  proofClause: string
  proofDelegation: string
  articles: string
  articlesHelp: string
  article: string
  articleHelp: string
  delegation: string
  delegationDrop: string
  delegationHint: string
  over: string
  received: string
  /** « Bien reçu · {{n}} pages » (v34 5), by number. */
  receivedPages: { one: string; other: string }
  replace: string
  chooseAnother: string
  mb: string
  refused: Record<Refusal, string>
  note: string
  cancel: string
  save: string
  /** « Un signataire seul : cochez une seule personne. », by kind (14 c). */
  count: Record<RuleKind, string>
  /** « La limite ({{limit}}) est sous le montant de l'engagement ({{amount}}) : … » (14 b). */
  below: string
  limitMissing: string
  articleMissing: string
  pieceMissing: string
  /** D1 (suite) v34 4 to 6. */
  articlesMissing: string
  articlesNone: string
  articlesNote: string
  articlesGo: string
  articlesGoTail: string
  staged: string
  remove: string
  failed: string
}

type Errors = Partial<
  Record<'people' | 'limit' | 'article' | 'articles' | 'piece' | 'form', string>
>
/** A delegation sent to storage, filed on the item only when the rule is saved (v34 5). */
type Staged = { key: string; mimeType: string; name: string; pages: number | null; bytes: number }

/**
 * « Règle de signature », « Modifier » (D1 (suite) v31 `PersonnesEtatsOuverts` 14 a to 14 c): a
 * kit dialog, the 300 px column being too narrow. Who engages the entity, which of the people
 * with the signatory role, the delegation's limit, and what proves it: a clause of the articles
 * deposited in « Identité de l'entité », or a delegation of powers deposited here, which becomes a
 * piece of the section on its item as it is filed. The count of boxes and the limit are said on
 * save, under their fields; `core` decides again and its refusal is said the same way.
 */
export function RuleDialog({
  id,
  edit,
  open,
  onClose,
  texts,
  locale,
}: {
  id: string
  edit: RuleEdit
  open: boolean
  onClose: () => void
  texts: RuleDialogTexts
  locale: Locale
}) {
  const router = useRouter()
  const base = useId()
  const [kind, setKind] = useState<RuleKind>(edit.kind)
  const [people, setPeople] = useState<string[]>(edit.people)
  const [limit, setLimit] = useState(edit.limit)
  const [proof, setProof] = useState<'clause' | 'delegation'>(edit.proof)
  const [articleDoc, setArticleDoc] = useState(edit.articleDoc ?? '')
  const [article, setArticle] = useState(edit.article)
  const [piece, setPiece] = useState(edit.delegation)
  const [staged, setStaged] = useState<Staged | null>(null)
  const [sending, setSending] = useState<{ name: string; progress: number } | null>(null)
  const [dropOpen, setDropOpen] = useState(!edit.delegation)
  const [errors, setErrors] = useState<Errors>({})
  const [saving, start] = useTransition()
  const stop = useRef<AbortController | null>(null)
  const clause = edit.articles.length > 0
  /** « Annuler », « Fermer », Escape: a delegation still going is stopped, not filed. */
  const close = () => {
    stop.current?.abort()
    onClose()
  }

  const euros = (cents: number) =>
    formatAmount(cents / 100, { locale, decimals: cents % 100 === 0 ? 0 : 2 })
  const size = (bytes: number) =>
    texts.mb.replace(
      '{{n}}',
      new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
        maximumFractionDigits: 1,
      }).format(bytes / 1024 / 1024),
    )
  const refuse = (file: File, why: Refusal) => {
    setSending(null)
    setErrors((e) => ({
      ...e,
      piece: texts.refused[why].replace('{{name}}', file.name).replace('{{size}}', size(file.size)),
    }))
  }

  /**
   * The delegation, sent as it is dropped, and filed on the item « Pouvoirs des signataires » when
   * the rule is saved: « Annuler » leaves no piece behind (v34 5).
   */
  const upload = async (file: File) => {
    setErrors((e) => ({ ...e, piece: undefined }))
    if (file.size > MAX_BYTES) return refuse(file, 'size')
    const abort = new AbortController()
    stop.current = abort
    setSending({ name: file.name, progress: 0 })
    const ready = await prepareItemPiece(id, edit.itemId, {
      mimeType: file.type,
      sizeBytes: file.size,
    }).catch(() => ({ ok: false as const, refused: 'cut' as const }))
    if (abort.signal.aborted) return
    if (!ready.ok) return refuse(file, ready.refused)
    const put = await putBytes(
      ready.url,
      file,
      (pct) => setSending({ name: file.name, progress: pct }),
      abort.signal,
    )
    if (abort.signal.aborted) return
    if (!put) return refuse(file, 'cut')
    const pages = await pagesOfFile(file).catch(() => null)
    setSending(null)
    setStaged({ key: ready.key, mimeType: file.type, name: file.name, pages, bytes: file.size })
    setDropOpen(false)
  }

  /** The boxes follow the card: one alone, two or more jointly, one under a delegation (14 c). */
  const counted = (k: RuleKind, n: number) => (k === 'two_of_n' ? n >= 2 : n === 1)

  const save = () => {
    const found: Errors = {}
    if (!counted(kind, people.length)) found.people = texts.count[kind]
    let cents: number | null = null
    if (kind === 'delegation') {
      const typed = parseEuros(locale === 'en' ? limit.replace(/,/g, '') : limit)
      if (typed === null || Number.isNaN(typed) || typed <= 0) found.limit = texts.limitMissing
      else if (edit.commitment !== null && typed < edit.commitment)
        found.limit = texts.below
          .replace('{{limit}}', euros(typed))
          .replace('{{amount}}', euros(edit.commitment))
      else cents = typed
    }
    const useClause = proof === 'clause' && clause
    if (useClause && !articleDoc) found.articles = texts.articlesMissing
    if (useClause && !article.trim()) found.article = texts.articleMissing
    // Said with the rest (v34 6 a), the zone in error as a refused attachment.
    const held = staged ?? (dropOpen ? null : piece)
    if (!useClause && !held) found.piece = texts.pieceMissing
    setErrors(found)
    if (Object.keys(found).length > 0) {
      // The focus on the first field in error (v34 6).
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(
            '.iv-dialog [aria-invalid="true"], .iv-dialog .iv-field--error input, .iv-dialog .iv-field--error button',
          )
          ?.focus(),
      )
      return
    }
    start(async () => {
      let delegation = piece?.id ?? ''
      if (!useClause && staged) {
        const { pages: _, bytes: __, ...toFile } = staged
        const filed = await fileItemPiece(id, edit.itemId, toFile).catch(() => ({
          ok: false as const,
          refused: 'cut' as const,
        }))
        if (!filed.ok) {
          setErrors({
            piece: texts.refused[filed.refused]
              .replace('{{name}}', staged.name)
              .replace('{{size}}', size(staged.bytes)),
          })
          setStaged(null)
          setDropOpen(true)
          return
        }
        delegation = filed.id
        setPiece({ id: filed.id, name: staged.name })
        setStaged(null)
      }
      const result = await saveSignatureRule(id, {
        kind,
        people,
        ...(kind === 'delegation' && cents !== null ? { limit: cents } : {}),
        proof: useClause
          ? { kind: 'clause', documentId: articleDoc, article: article.trim() }
          : { kind: 'delegation', documentId: delegation },
      })
      if (result.ok) {
        router.refresh()
        onClose()
        return
      }
      // The powers sent for review, or the file no longer the team's, meanwhile: the page is
      // read again, the box without « Modifier »; nothing to try again here.
      if (result.status === 409 || result.status === 403 || result.status === 404) {
        router.refresh()
        onClose()
        return
      }
      const f = result.fields ?? {}
      // A signatory or a piece that moved meanwhile: the page is read again under the dialog.
      if (f.people === 'not_signatory' || f['proof.documentId']) router.refresh()
      setErrors(
        f.limit === 'below_commitment' && cents !== null && edit.commitment !== null
          ? {
              limit: texts.below
                .replace('{{limit}}', euros(cents))
                .replace('{{amount}}', euros(edit.commitment)),
            }
          : f.people === 'one' || f.people === 'two_or_more'
            ? { people: texts.count[kind] }
            : { form: texts.failed },
      )
    })
  }

  const peopleError = `${base}-people-e`
  return (
    <Dialog
      open={open}
      onClose={close}
      title={texts.title}
      wide
      stack
      note={
        errors.form ? (
          <span className="iv-field__error" role="alert">
            {errors.form}
          </span>
        ) : undefined
      }
      actions={
        <>
          <Button variant="secondary" onClick={close}>
            {texts.cancel}
          </Button>
          <Button variant="primary" busy={saving || sending !== null} onClick={save}>
            {texts.save}
          </Button>
        </>
      }
      locale={locale}
    >
      <FieldsNote locale={locale} />
      <RadioCards legend={texts.kind}>
        {KINDS.map((k) => (
          <RadioCard
            key={k}
            name={`${base}-kind`}
            label={texts.kinds[k]}
            description={k === 'delegation' ? texts.delegationDesc : undefined}
            checked={kind === k}
            onChange={() => setKind(k)}
          />
        ))}
      </RadioCards>
      <fieldset
        className="inv-rule-who"
        aria-describedby={errors.people ? peopleError : `${base}-people-h`}
      >
        <legend className="iv-field__label">{texts.who}</legend>
        {edit.signatories.map((s, i) => (
          <Check
            key={s.id}
            aria-invalid={errors.people && i === 0 ? true : undefined}
            label={s.name}
            description={s.fn ?? undefined}
            checked={people.includes(s.id)}
            onChange={(e) =>
              setPeople((list) =>
                e.target.checked ? [...list, s.id] : list.filter((p) => p !== s.id),
              )
            }
          />
        ))}
        <p className="iv-field__help" id={`${base}-people-h`}>
          {texts.whoHelp}
        </p>
        {errors.people && (
          <div className="iv-field iv-field--error">
            <p className="iv-field__error" id={peopleError} role="alert">
              {errors.people}
            </p>
          </div>
        )}
      </fieldset>
      {kind === 'delegation' && (
        <div className="inv-rule-grid">
          <TextField
            label={texts.limit}
            help={texts.limitHelp}
            error={errors.limit}
            inputMode="decimal"
            value={limit}
            onChange={(e) => setLimit(e.target.value)}
            locale={locale}
          />
        </div>
      )}
      <RadioCards legend={texts.proof} row>
        {/* No articles on the file: the clause stays, disabled, and says why (v34 4). */}
        <RadioCard
          name={`${base}-proof`}
          label={texts.proofClause}
          description={clause ? undefined : texts.articlesNone}
          disabled={!clause}
          checked={proof === 'clause' && clause}
          onChange={() => setProof('clause')}
        />
        <RadioCard
          name={`${base}-proof`}
          label={texts.proofDelegation}
          checked={proof === 'delegation' || !clause}
          onChange={() => setProof('delegation')}
        />
      </RadioCards>
      {!clause && edit.articlesHref && (
        <Note>
          {texts.articlesNote}{' '}
          <a className="iv-link" href={edit.articlesHref}>
            {texts.articlesGo}
          </a>{' '}
          {texts.articlesGoTail}
        </Note>
      )}
      {proof === 'clause' && clause ? (
        <div className="inv-rule-grid">
          <Select
            label={texts.articles}
            help={texts.articlesHelp}
            error={errors.articles}
            options={edit.articles}
            value={articleDoc}
            onChange={(e) => setArticleDoc(e.target.value)}
            locale={locale}
          />
          <TextField
            label={texts.article}
            help={texts.articleHelp}
            error={errors.article}
            value={article}
            maxLength={20}
            onChange={(e) => setArticle(e.target.value)}
            locale={locale}
          />
        </div>
      ) : (
        <div className="inv-stack inv-gap8">
          <p className="iv-field__label">{texts.delegation}</p>
          {sending ? (
            <FileRow
              name={sending.name}
              state="sending"
              progress={sending.progress}
              onCancel={() => {
                stop.current?.abort()
                setSending(null)
              }}
              locale={locale}
            />
          ) : staged ? (
            <>
              <FileRow
                name={staged.name}
                state="ok"
                message={
                  staged.pages === null
                    ? texts.received
                    : texts.receivedPages[staged.pages === 1 ? 'one' : 'other'].replace(
                        '{{n}}',
                        String(staged.pages),
                      )
                }
                onReplace={() => {
                  setStaged(null)
                  setDropOpen(true)
                }}
                replaceLabel={texts.replace}
                onRemove={() => {
                  setStaged(null)
                  setDropOpen(!piece)
                }}
                removeLabel={texts.remove}
                locale={locale}
              />
              <p className="iv-field__help inv-flat">{texts.staged}</p>
            </>
          ) : piece && !dropOpen ? (
            <FileRow
              name={piece.name}
              state="ok"
              message={texts.received}
              onReplace={() => setDropOpen(true)}
              replaceLabel={texts.replace}
              locale={locale}
            />
          ) : (
            <div className={errors.piece ? 'iv-field iv-field--error' : undefined}>
              <FileDrop
                title={texts.delegationDrop}
                overTitle={texts.over}
                hint={texts.delegationHint}
                accept={ACCEPT}
                plain
                {...(errors.piece
                  ? { chooseLabel: texts.chooseAnother, describedBy: `${base}-piece-e` }
                  : {})}
                onFiles={(files) => {
                  const [file] = files
                  if (file) void upload(file)
                }}
                locale={locale}
              />
              {errors.piece && (
                <p className="iv-field__error" id={`${base}-piece-e`} role="alert">
                  {errors.piece}
                </p>
              )}
            </div>
          )}
        </div>
      )}
      <Note>{texts.note}</Note>
    </Dialog>
  )
}
