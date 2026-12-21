'use client'

import { sendToCore, type Uploaded } from '@1vest/portal/upload'
import {
  AiTag,
  Check,
  ChoiceGroup,
  FieldGrid,
  FileDrop,
  FileRow,
  Icon,
  PanelSection,
  Proposal,
  Select,
  TextField,
} from '@1vest/ui'
import { Fragment, type ReactNode, useEffect, useRef, useState } from 'react'
import {
  addClassAction,
  type FiledDocument,
  fileFundDocument,
  type KidFill,
  prepareFundDocument,
  readKidAction,
} from './actions'
import { type WhoField, WhoMaySubscribe, type WhoWords } from './who'

/**
 * The fields the reading may fill, in the order the summary lists them (D3 v163
 * `BO-61-part-lue`: « Nom, code ISIN, devise, souscripteurs, clients professionnels, minimum de
 * souscription et droits d'entrée »).
 */
const READ = ['code', 'isin', 'currency', 'kinds', 'professional', 'minimum', 'feeCap'] as const
type Read = (typeof READ)[number]
/** What a KID never holds, in the order the summary lists them. */
const NEVER_READ = [
  'nominal',
  'basis',
  'routes',
  'retrocession',
  'source',
  'decimals',
  'channels',
] as const

/** Every text of the panel, said by the page's server in the session's language. */
export type AddClassWords = {
  kid: string
  drop: string
  over: string
  hint: string
  meta: { one: string; many: string; none: string }
  replace: string
  view: string
  filing: string
  failed: string
  cap: string
  content: string
  read: { title: { one: string; many: string }; text: { one: string; many: string }; src: string }
  /** « Part {{code}} », the name a code read is shown under. */
  readCode: string
  /** The field names the reading's summary lists, lowercase but the first. */
  names: Record<Read | (typeof NEVER_READ)[number], string>
  readOn: string
  /** « Lu page 1 du DIC, « Investisseurs de détail visés ». » */
  readKindsOn: string
  /** A field of « Qui peut souscrire » a KID never holds, once one is read. */
  readAbsent: string
  readSource: string
  readOnNoPage: string
  isinKey: string
  notRead: string
  nominalMissing: string
  decimalsMissing: string
  empty: { title: string; text: string }
  unavailable: { title: string; text: string }
  /** The day's readings spent: the document is kept, the fields typed. */
  readCap: string
  readCapTitle: string
  identity: string
  name: string
  namePlaceholder: string
  nameHelp: string
  isin: string
  isinPlaceholder: string
  isinHelp: string
  currency: string
  currencies: { value: string; label: string }[]
  nominal: string
  /** « 3. Qui peut souscrire »: the fund's rule and the class's fields (#616, D3 v163). */
  whoTitle: string
  who: WhoWords
  documents: { value: string; label: string }[]
  journeys: string
  feeCap: string
  decimals: string
  decimalsChoose: string
  decimalsHelp: string
  decimalsOptions: { value: string; label: string }[]
  channels: string
  advised: string
  direct: string
  note: string
}

type Piece =
  | { phase: 'sending'; name: string; pct: number; stop: AbortController }
  | { phase: 'filing' | 'reading'; name: string }
  | { phase: 'error'; name: string; message: string }
  | {
      phase: 'filed'
      name: string
      doc: FiledDocument
      fill: KidFill | null
      /** Why nothing fills the fields: nothing read, no reading ran, or the day's are spent. */
      why: 'empty' | 'unavailable' | 'cap' | null
    }

/**
 * « Ajouter une part » (D3 v145 `BO-61-part`, `BO-61-part-lue`): the KID first. Dropped, it goes
 * from the browser to `core`'s signed URL, `core` files it among the fund's documents (#583) and
 * its automatic reading fills the fields it holds, each with the page it was read on, for the
 * person to check (#584). The class is created a draft, with its KID (`kidDocumentId`).
 */
export function AddClassForm({
  fundId,
  words: w,
  locale,
}: {
  fundId: string
  words: AddClassWords
  locale: 'fr' | 'en'
}) {
  const [piece, setPiece] = useState<Piece | null>(null)
  const sent = useRef<{ file: File; uploaded: Uploaded } | null>(null)
  const filed = piece?.phase === 'filed' ? piece : null
  const fill = filed?.fill ?? null
  const kidId = filed?.doc.id ?? ''
  const kidField = useRef<HTMLInputElement>(null)
  // The KID filed, or dropped: its form hears it, as a field typed (the panel's action waits).
  useEffect(() => {
    const field = kidField.current
    if (field?.value === kidId) field.dispatchEvent(new Event('change', { bubbles: true }))
  }, [kidId])

  const drop = async (files: File[]) => {
    const file = files[0]
    if (!file) return
    const stop = new AbortController()
    sent.current = null
    setPiece({ phase: 'sending', name: file.name, pct: 0, stop })
    const uploaded = await sendToCore(file, fundId, prepareFundDocument, sent, {
      progress: (pct) =>
        setPiece((p) => (p?.phase === 'sending' && p.stop === stop ? { ...p, pct } : p)),
      signal: stop.signal,
    })
    if ('error' in uploaded) {
      if (uploaded.error === 'cancelled') return setPiece(null)
      const message =
        uploaded.error === 'daily_cap' ? w.cap : uploaded.error === 'content' ? w.content : w.failed
      return setPiece({ phase: 'error', name: file.name, message })
    }
    setPiece({ phase: 'filing', name: file.name })
    const doc = await fileFundDocument(fundId, uploaded, 'kid').catch(() => null)
    sent.current = null
    if (!doc || 'error' in doc) {
      const message = doc?.error === 'content' ? w.content : w.failed
      return setPiece({ phase: 'error', name: file.name, message })
    }
    setPiece({ phase: 'reading', name: file.name })
    const read = await readKidAction(fundId, doc.id).catch(() => null)
    if (!read || 'error' in read) {
      return setPiece({
        phase: 'filed',
        name: file.name,
        doc,
        fill: null,
        why:
          read?.error === 'empty' ? 'empty' : read?.error === 'daily_cap' ? 'cap' : 'unavailable',
      })
    }
    setPiece({ phase: 'filed', name: file.name, doc, fill: read, why: null })
  }

  /** « Lu page 1 du DIC. », with its tag; a field the reading left says so once a KID is read. */
  const help = (field: Read, own?: string): ReactNode => {
    if (!fill) return own
    if (!(field in fill.values)) return w.notRead
    const page = fill.pages[field]
    const said =
      field === 'kinds' && page
        ? w.readKindsOn.replace('{{page}}', String(page))
        : page
          ? w.readOn.replace('{{page}}', String(page))
          : w.readOnNoPage
    return (
      <>
        <AiTag locale={locale} /> {field === 'isin' ? `${said} ${w.isinKey}` : said}
      </>
    )
  }
  /** Under « Qui peut souscrire »: what was read, and what a KID never holds once one is read. */
  const whoHelp = (field: WhoField): ReactNode | undefined => {
    if (!fill) return undefined
    if (field === 'subscriberKinds') return help('kinds')
    if (field === 'professionalOnly') return help('professional')
    if (field === 'minimum') return help('minimum')
    return field === 'source' ? w.readSource : w.readAbsent
  }
  const value = (field: Read) => {
    const read = fill?.values[field]
    return field === 'code' && read ? w.readCode.replace('{{code}}', read) : read
  }
  const count = fill ? Object.keys(fill.values).length : 0
  const list = new Intl.ListFormat(locale === 'en' ? 'en-GB' : 'fr-FR', { type: 'conjunction' })
  const named = (fields: string[]) => {
    const said = list.format(fields.map((f) => w.names[f as keyof typeof w.names]))
    return said.charAt(0).toUpperCase() + said.slice(1)
  }
  const pages = filed?.doc.pageCount ?? null
  const meta =
    pages === null
      ? w.meta.none
      : (pages === 1 ? w.meta.one : w.meta.many).replace(
          '{{n}}',
          new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR').format(pages),
        )

  return (
    <form id="bo61-ajout" action={addClassAction}>
      <input type="hidden" name="fund" value={fundId} />
      <input ref={kidField} type="hidden" name="kidDocumentId" value={kidId} />
      <PanelSection title={w.kid}>
        {piece === null ? (
          <FileDrop
            title={w.drop}
            overTitle={w.over}
            hint={w.hint}
            accept="application/pdf"
            maxBytes={20 * 1024 * 1024}
            onFiles={(files) => void drop(files)}
            locale={locale}
          />
        ) : piece.phase === 'sending' ? (
          <FileRow
            name={piece.name}
            state="sending"
            progress={piece.pct}
            onCancel={() => piece.stop.abort()}
            locale={locale}
          />
        ) : piece.phase === 'filing' || piece.phase === 'reading' ? (
          <FileRow
            name={piece.name}
            state="reading"
            message={piece.phase === 'filing' ? w.filing : undefined}
            locale={locale}
          />
        ) : piece.phase === 'error' ? (
          <FileRow
            name={piece.name}
            state="error"
            message={piece.message}
            onReplace={() => setPiece(null)}
            locale={locale}
          />
        ) : fill ? (
          <>
            {/* D3 v145 `BO-61-part-lue`: the row read, « Remplacer » beside, no tick. */}
            {/* biome-ignore lint/a11y/useSemanticElements: the canvas's file row is a named group */}
            <div className="iv-file iv-file--ok" role="group" aria-label={w.kid}>
              <span className="iv-file__thumb">
                <Icon name="document" />
              </span>
              <span className="iv-file__text">
                <span className="iv-file__name">{piece.name}</span>
                <span className="iv-file__meta">{meta}</span>
              </span>
              <button
                type="button"
                className="iv-button iv-button--tertiary iv-button--sm"
                onClick={() => setPiece(null)}
              >
                {w.replace}
              </button>
            </div>
            <Proposal
              title={(count === 1 ? w.read.title.one : w.read.title.many).replace(
                '{{n}}',
                String(count),
              )}
              source={w.read.src}
              locale={locale}
            >
              {(count === 1 ? w.read.text.one : w.read.text.many)
                .replace('{{read}}', named(READ.filter((f) => f in fill.values)))
                .replace(
                  '{{missing}}',
                  named([...READ.filter((f) => !(f in fill.values)), ...NEVER_READ]),
                )}
            </Proposal>
          </>
        ) : filed ? (
          <>
            {/* D3 v127 `BO-21-saisir-echec`, `-indispo`: the document kept, nothing read. */}
            <FileRow
              name={filed.name}
              state="filed"
              message={meta}
              view={{ href: `/piece/${encodeURIComponent(filed.doc.id)}`, label: w.view }}
              onRemove={() => setPiece(null)}
              locale={locale}
            />
            <div className="iv-banner iv-banner--warning" role="status">
              <Icon name="warning" />
              <div className="iv-banner__body">
                <b>
                  {filed.why === 'empty'
                    ? w.empty.title
                    : filed.why === 'cap'
                      ? w.readCapTitle
                      : w.unavailable.title}
                </b>
                {filed.why === 'empty'
                  ? w.empty.text
                  : filed.why === 'cap'
                    ? w.readCap
                    : w.unavailable.text}
              </div>
            </div>
          </>
        ) : null}
      </PanelSection>
      {/* Keyed by the document read: a new reading writes the fields again. */}
      <Fragment key={filed?.doc.id ?? 'none'}>
        <PanelSection title={w.identity}>
          <FieldGrid>
            <TextField
              label={w.name}
              name="code"
              placeholder={w.namePlaceholder}
              help={help('code', w.nameHelp)}
              defaultValue={value('code')}
              required
              locale={locale}
            />
            <TextField
              label={w.isin}
              name="isin"
              placeholder={w.isinPlaceholder}
              help={help('isin', w.isinHelp)}
              defaultValue={value('isin')}
              maxLength={12}
              locale={locale}
            />
            <Select
              label={w.currency}
              name="currency"
              defaultValue="EUR"
              help={help('currency')}
              options={w.currencies}
              locale={locale}
            />
            <TextField
              label={w.nominal}
              name="nominal"
              inputMode="decimal"
              suffix="€"
              help={fill ? w.nominalMissing : undefined}
              locale={locale}
            />
          </FieldGrid>
        </PanelSection>
        <PanelSection title={w.whoTitle}>
          <WhoMaySubscribe
            words={w.who}
            value={{
              kinds: fill?.values.kinds?.split(',') ?? [],
              professionalOnly: fill?.values.professional === 'true',
              minimum: fill?.values.minimum ?? '',
              inUnits: false,
              basis: null,
              retrocession: null,
              routes: [],
              documentId: null,
              article: null,
            }}
            notes={{}}
            documents={w.documents}
            add
            helpOf={(field: WhoField) => whoHelp(field)}
            locale={locale}
          />
        </PanelSection>
        <Journeys w={w} locale={locale} fill={fill} help={help} value={value} />
      </Fragment>
      <p className="iv-note">
        <Icon name="info" />
        <span>{w.note}</span>
      </p>
    </form>
  )
}

/** « 4. Ce qui règle les parcours » (D3 v163): the entry fee's cap, divisibility, channels. */
function Journeys({
  w,
  locale,
  fill,
  help,
  value,
}: {
  w: AddClassWords
  locale: 'fr' | 'en'
  fill: KidFill | null
  help: (field: Read, own?: string) => ReactNode
  value: (field: Read) => string | undefined
}) {
  return (
    <PanelSection title={w.journeys}>
      <FieldGrid>
        <TextField
          label={w.feeCap}
          name="feeCap"
          inputMode="decimal"
          suffix="%"
          help={help('feeCap')}
          defaultValue={value('feeCap')}
          locale={locale}
        />
        <Select
          label={w.decimals}
          name="decimals"
          // « À choisir »: the rules set it, never the KID (D3 v163 `BO-61-part`).
          placeholder={w.decimalsChoose}
          help={fill ? w.decimalsMissing : w.decimalsHelp}
          options={w.decimalsOptions}
          locale={locale}
        />
      </FieldGrid>
      <ChoiceGroup legend={w.channels} className="bo61-wide">
        <div className="bo-checkinline">
          <Check name="channel" value="advised" label={w.advised} />
          <Check name="channel" value="direct" label={w.direct} />
        </div>
      </ChoiceGroup>
    </PanelSection>
  )
}
