'use client'

import { type MessageKey, t } from '@1vest/i18n'
import {
  Button,
  Dialog,
  FieldGrid,
  FileDrop,
  FileRow,
  fill,
  KeyValue,
  Mark,
  Note,
  Select,
  StatusBanner,
  TextField,
} from '@1vest/ui'
import { type ReactNode, useActionState, useRef, useState } from 'react'
import {
  checkCompanyExtract,
  dropCompanyExtract,
  type ExtractSaveState,
  saveCompanyExtract,
  withdrawCompanyExtract,
} from '../app/(parcours)/clients/[id]/societe/extract-actions'
import { AID_SOURCES } from '../lib/aid-identity'
import {
  comparedValues,
  EMPTY_EXTRACT,
  EMPTY_EXTRACT_READ,
  EXTRACT_KEYS,
  type ExtractKey,
  type ExtractRead,
  type ExtractState,
  extractAsRead,
  luhn,
  otherCompanyOf,
  shownExtract,
  sirenDigits,
} from '../lib/company-extract'
import type { RegistryReading } from '../lib/core'
import { isoDay } from '../lib/file-blocks'
import { ACCEPTED_DOCUMENTS, MAX_DOCUMENT_BYTES } from '../lib/upload'
import { prepareFileDocument } from '../lib/upload-actions'
import { KbisNote, kbisHelp, kbisSirenError } from './company-extract-note'
import { CompanyShell } from './company-shell'
import { sendToCore } from './send-to-core'
import './aid.css'

type Busy = { name: string; phase: 'sending' | 'reading'; progress: number }
type Trouble =
  | { kind: 'unreadable' | 'closed' }
  | { kind: 'upload'; name: string; message: MessageKey }

const UPLOAD: Record<string, MessageKey> = {
  daily_cap: 'partner.pay.file.daily_cap',
  too_large: 'partner.file.doc.error.too_large',
  content: 'partner.file.doc.error.content',
  limit: 'ui.refusal.limit',
}

/** A banner's first sentence in bold, as the frames set it. */
const lead = (text: string) => {
  const end = text.indexOf('. ')
  return end < 0 ? (
    <b>{text}</b>
  ) : (
    <>
      <b>{text.slice(0, end + 1)}</b>
      {text.slice(end + 1)}
    </>
  )
}

const readOf = (r: RegistryReading | null): ExtractRead => ({
  date: r?.date ?? null,
  legalName: r?.legalName ?? null,
  registrationNumber: r?.registrationNumber ?? null,
  president: r?.president ?? null,
})
const anyRead = (r: ExtractRead) => EXTRACT_KEYS.some((k) => r[k] !== null)

export type CompanyExtractProps = {
  clientId: string
  companyId: string
  /** The company's file, where the extract is filed. */
  fileId: string
  company: string
  frame: {
    steps: ComponentProps['steps']
    railTitle: string
    title: string
    savedAt: string | null
    update: { href: string; label: string; heading: ReactNode }
  }
  /** « Holding patrimoniale ou familiale », as the file holds it; null when none is chosen. */
  kind: string | null
  /** The adviser's draft, as « Enregistrer et revenir » kept it (20 b); none the first time. */
  initial: ExtractState | null
  locale: ComponentProps['locale']
}
type ComponentProps = Parameters<typeof CompanyShell>[0]

/**
 * Step 1 of PAR-22 « Dossier de la société » in update mode (D2 v184 `PAR-26-aide` 20 a):
 * « Retrouver la société » gives way to the new register extract (Kbis), dropped, read (« pièce
 * d'abord »), compared with the national register and the file, with its origin and its day; the
 * company's nature stays as the file holds it. « Enregistrer et revenir » saves it on the
 * identity block and goes back to « Aider le client » (20 b); leaving with a piece not saved asks
 * first (as 18 f).
 */
export function CompanyExtractStep({
  clientId,
  companyId,
  fileId,
  company,
  frame,
  kind,
  initial,
  locale,
}: CompanyExtractProps) {
  const say = (key: MessageKey, values?: Record<string, string | number>) =>
    values ? fill(t(key, locale), values) : t(key, locale)
  const [state, setState] = useState<ExtractState>(initial ?? EMPTY_EXTRACT)
  const [busy, setBusy] = useState<Busy | null>(null)
  const [trouble, setTrouble] = useState<Trouble | null>(null)
  const [unread, setUnread] = useState<'unavailable' | 'readings' | null>(null)
  const [leaving, setLeaving] = useState<(() => void) | null>(null)
  const [answer, save, saving] = useActionState<ExtractSaveState, FormData>(
    saveCompanyExtract,
    null,
  )
  const form = useRef<HTMLFormElement>(null)
  const now = useRef(state)
  now.current = state
  const turn = useRef(0)
  const abort = useRef<AbortController | null>(null)
  const id = `company-extract-${companyId}`

  // The draft's own piece stays: the next save replaces it, or the draft keeps it.
  const kept = initial?.piece?.documentId ?? null
  const letGo = (documentId: string) => {
    if (documentId === kept) return
    void withdrawCompanyExtract({ documentId }).catch(() => undefined)
  }

  const take = async (files: File[]) => {
    const file = files[0]
    if (!file) return
    const mine = ++turn.current
    abort.current?.abort()
    setTrouble(null)
    const present = now.current.piece
    if (present) {
      letGo(present.documentId)
      setState((s) => ({ ...s, piece: null, note: null }))
    }
    setBusy({ name: file.name, phase: 'sending', progress: 0 })
    const controller = new AbortController()
    abort.current = controller
    const uploaded = await sendToCore(
      file,
      { holderId: companyId, investorFileId: fileId },
      prepareFileDocument,
      { current: null },
      {
        progress: (pct) => {
          if (mine === turn.current) setBusy({ name: file.name, phase: 'sending', progress: pct })
        },
        signal: controller.signal,
      },
    )
    if (mine !== turn.current) return
    if ('error' in uploaded) {
      setBusy(null)
      if (uploaded.error === 'closed') setTrouble({ kind: 'closed' })
      else if (uploaded.error !== 'cancelled') {
        const message = UPLOAD[uploaded.error] ?? 'partner.file.doc.error.unavailable'
        setTrouble({ kind: 'upload', name: file.name, message })
      }
      return
    }
    setBusy({ name: file.name, phase: 'reading', progress: 100 })
    const dropped = await dropCompanyExtract({ companyId, uploaded }).catch(
      () => ({ ok: false, error: 'failed' }) as const,
    )
    if (mine !== turn.current) {
      if (dropped.ok) letGo(dropped.documentId)
      return
    }
    setBusy(null)
    if (!dropped.ok) {
      setTrouble(
        dropped.error === 'failed' || dropped.error === 'limit'
          ? {
              kind: 'upload',
              name: file.name,
              message:
                dropped.error === 'limit'
                  ? 'ui.refusal.limit'
                  : 'partner.file.doc.error.unavailable',
            }
          : { kind: dropped.error },
      )
      if (dropped.error === 'unreadable') setState((s) => ({ ...s, source: '', receivedOn: '' }))
      return
    }
    const got = readOf(dropped.reading)
    setUnread(dropped.unread ?? null)
    setState((s) => {
      const fields = { ...s.fields }
      for (const k of EXTRACT_KEYS) {
        const stood = fields[k] === '' || extractAsRead(s, k)
        const value = got[k]
        if (stood && value !== null) fields[k] = shown(k, value)
      }
      return {
        ...s,
        piece: {
          documentId: dropped.documentId,
          name: file.name,
          read: anyRead(got),
          ...(dropped.pages ? { pages: dropped.pages } : {}),
        },
        fields,
        read: got,
        note: dropped.reading?.note ?? null,
      }
    })
    // The note compares what was read; a field typed before and kept is compared at its blur.
    compared.current = JSON.stringify({
      legalName: got.legalName,
      registrationNumber: got.registrationNumber ? sirenDigits(got.registrationNumber) : null,
      president: got.president,
    })
  }

  // D2 v216 `PAR-26-kbis`: a field corrected is compared again at its blur, the last answer kept.
  const compared = useRef(initial ? JSON.stringify(comparedValues(initial)) : '')
  const checkTurn = useRef(0)
  const recheck = (s: ExtractState) => {
    if (!s.piece) return
    const values = comparedValues(s)
    const key = JSON.stringify(values)
    if (key === compared.current) return
    compared.current = key
    const mine = ++checkTurn.current
    // Not compared (the register's cap, `core` silent): the last note no longer says these values,
    // so it goes, and the next blur asks again; the save stays `core`'s to refuse (422).
    const failed = () => {
      if (mine !== checkTurn.current) return
      compared.current = ''
      setState((x) => ({ ...x, note: null }))
    }
    void checkCompanyExtract({ companyId, values })
      .then((note) => {
        if (!note) return failed()
        if (mine === checkTurn.current) setState((x) => ({ ...x, note }))
      })
      .catch(failed)
  }
  const takeRegister = (key: ExtractKey) => (value: string) => {
    const next = { ...now.current, fields: { ...now.current.fields, [key]: value } }
    now.current = next
    setState(next)
    recheck(next)
  }

  /** A value read, as its field shows it: a fictitious SIREN says so (« 000 000 081 (fictif) »). */
  const shown = (k: ExtractKey, value: string) => {
    const digits = k === 'registrationNumber' ? sirenDigits(value) : null
    return digits && !luhn(digits)
      ? say('partner.aid.co.fictitious', { siren: value })
      : shownExtract(k, value)
  }

  const remove = () => {
    turn.current += 1
    abort.current?.abort()
    setBusy(null)
    setTrouble(null)
    const piece = now.current.piece
    if (piece) letGo(piece.documentId)
    setState((s) => {
      const fields = { ...s.fields }
      for (const k of EXTRACT_KEYS) if (extractAsRead(s, k)) fields[k] = ''
      return { ...s, piece: null, fields, read: EMPTY_EXTRACT_READ, note: null }
    })
  }

  const setField = (key: ExtractKey, value: string) =>
    setState((s) => ({ ...s, fields: { ...s.fields, [key]: value } }))

  // Something not saved (as 18 f): a piece, a field, its origin or its day changed since the
  // draft, or a piece under way.
  const base = initial ?? EMPTY_EXTRACT
  const changed = (s: ExtractState) =>
    s.piece?.documentId !== base.piece?.documentId ||
    s.source !== base.source ||
    s.receivedOn !== base.receivedOn ||
    EXTRACT_KEYS.some((k) => s.fields[k] !== base.fields[k])
  const onLeave = (go: () => void) => {
    if (changed(now.current) || busy) setLeaving(() => go)
    else go()
  }
  const discard = () => {
    const go = leaving
    remove()
    setLeaving(null)
    go?.()
  }

  const problem = (key: string) => {
    const code = answer?.problems?.[key as ExtractKey]
    if (!code) return undefined
    if (code === 'required') return say('partner.file.error.required')
    if (code === 'date') return say('partner.file.error.date')
    if (code === 'future') return say('partner.aid.co.error.future')
    if (code === 'siren') return say('partner.aid.co.error.siren')
    return undefined
  }
  const markOf = (key: ExtractKey) => {
    const read = state.read[key]
    if (read !== null) {
      return extractAsRead(state, key) ? (
        <Mark icon="document" text={say('partner.aid.co.mark.read')} />
      ) : (
        <Mark
          icon="edit"
          text={say('partner.aid.co.mark.corrected', { value: shownExtract(key, read) })}
        />
      )
    }
    if (state.fields[key].trim()) return <Mark icon="edit" text={say('partner.file.mark.typed')} />
    return say('partner.aid.co.help.missing')
  }
  const helpOf = (key: ExtractKey) => {
    const base = markOf(key)
    return kbisHelp(state, key, base, takeRegister(key), locale) ?? base
  }
  const pages = state.piece?.pages ?? null
  const meta = state.piece?.read
    ? pages
      ? say('partner.aid.res.read.pages', {
          pages:
            pages === 1
              ? say('partner.aid.res.page')
              : say('partner.aid.res.pages', { count: pages }),
        })
      : say('partner.aid.res.read')
    : say('partner.aid.res.kept')
  // D2 v184 20 a's note when everything matches; « même président » is said only once a
  // president was read. Otherwise D2 v216's one note, and its before/after (`KbisNote`).
  const check = state.note?.state === 'match' && !!state.read.president && (
    <Note icon="check-circle">{say('partner.aid.co.check.both')}</Note>
  )
  // Another company's SIREN holds the save, with its reason (D2 v216 1 b, #899).
  const other = otherCompanyOf(state.note)
  const holdId = `${id}-hold`
  const received = state.receivedOn.trim()

  return (
    <form
      ref={form}
      action={save}
      // Another company's extract is never sent: not by « Entrée » in a field either (1 b).
      onSubmit={(event) => {
        if (otherCompanyOf(now.current.note)) event.preventDefault()
      }}
    >
      <input type="hidden" name="clientId" value={clientId} />
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="retour" value={frame.update.href} />
      <input type="hidden" name="state" value={JSON.stringify(state)} />
      <CompanyShell
        steps={frame.steps}
        railTitle={frame.railTitle}
        title={frame.title}
        savedAt={frame.savedAt}
        fields={null}
        back={{ label: frame.update.label, href: frame.update.href }}
        next={{
          label: t('partner.company.update.save', locale),
          type: 'submit',
          busy: saving,
          disabled: !!other,
          describedBy: other ? holdId : undefined,
        }}
        update={frame.update}
        onLeave={onLeave}
        locale={locale}
      >
        <div className="iv-vstack par-company__main">
          {answer?.error && (
            <StatusBanner tone="error" wide locale={locale}>
              {say(
                answer.error === 'closed'
                  ? 'partner.aid.id.closed'
                  : answer.error === 'piece'
                    ? 'partner.aid.co.error.piece'
                    : answer.error === 'other_company'
                      ? 'partner.aid.kbis.other.lead'
                      : answer.error === 'limit'
                        ? 'ui.refusal.limit'
                        : 'partner.aid.co.error.failed',
              )}
            </StatusBanner>
          )}
          <section className="iv-box iv-vstack" aria-labelledby={`${id}-piece`}>
            <h2 className="iv-box__title" id={`${id}-piece`}>
              {say('partner.aid.co.piece')}
            </h2>
            {trouble?.kind === 'unreadable' && (
              <StatusBanner tone="error" wide locale={locale}>
                {lead(say('partner.aid.co.unreadable'))}
              </StatusBanner>
            )}
            {trouble?.kind === 'closed' && (
              <StatusBanner tone="error" wide locale={locale}>
                {say('partner.aid.id.closed')}
              </StatusBanner>
            )}
            {busy ? (
              <FileRow
                name={busy.name}
                state={busy.phase}
                progress={busy.progress}
                message={busy.phase === 'reading' ? say('partner.aid.co.reading') : undefined}
                onCancel={remove}
                onRemove={remove}
                removeLabel={say('partner.aid.id.remove', { name: busy.name })}
                locale={locale}
              />
            ) : state.piece ? (
              <FileRow
                name={state.piece.name}
                state="ok"
                message={meta}
                onRemove={remove}
                removeLabel={say('partner.aid.id.remove', { name: state.piece.name })}
                locale={locale}
              />
            ) : (
              <>
                {trouble?.kind === 'upload' && (
                  <FileRow
                    name={trouble.name}
                    state="error"
                    message={say(trouble.message)}
                    locale={locale}
                  />
                )}
                <FileDrop
                  title={say('partner.aid.co.drop')}
                  overTitle={say('partner.file.doc.drop.over')}
                  hint={say('partner.aid.co.drop.hint')}
                  accept={ACCEPTED_DOCUMENTS.join(',')}
                  maxBytes={MAX_DOCUMENT_BYTES}
                  onFiles={(files) => void take(files)}
                  locale={locale}
                />
              </>
            )}
            {state.piece && (
              <>
                {!anyRead(state.read) && (
                  <StatusBanner tone="warning" wide locale={locale}>
                    {lead(
                      say(
                        unread === 'unavailable'
                          ? 'partner.aid.co.unavailable'
                          : unread === 'readings'
                            ? 'partner.aid.co.readings'
                            : 'partner.aid.co.nothing',
                      ),
                    )}
                  </StatusBanner>
                )}
                <FieldGrid>
                  {EXTRACT_KEYS.map((k) => (
                    <TextField
                      key={k}
                      label={say(`partner.aid.co.${k}` as MessageKey)}
                      value={state.fields[k]}
                      inputMode={k === 'date' ? 'numeric' : 'text'}
                      onChange={(event) => setField(k, event.target.value)}
                      onBlur={() => recheck(now.current)}
                      help={helpOf(k)}
                      error={
                        problem(k) ??
                        (k === 'registrationNumber'
                          ? kbisSirenError(state.note, company, locale)
                          : undefined)
                      }
                      locale={locale}
                    />
                  ))}
                </FieldGrid>
                {check}
                <KbisNote state={state} company={company} locale={locale} />
              </>
            )}
            <div className="par-aid-id__meta">
              <div className="par-aid-id__source">
                <Select
                  label={say('partner.file.doc.source')}
                  value={state.source}
                  options={AID_SOURCES.map((v) => ({
                    value: v,
                    label: say(`partner.file.doc.source.${v}` as MessageKey),
                  }))}
                  onChange={(event) => setState((s) => ({ ...s, source: event.target.value }))}
                  error={problem('source')}
                  locale={locale}
                />
              </div>
              <div className="par-aid-id__received">
                <TextField
                  label={say('partner.file.doc.received')}
                  value={state.receivedOn}
                  inputMode="numeric"
                  onChange={(event) => setState((s) => ({ ...s, receivedOn: event.target.value }))}
                  error={
                    problem('receivedOn') ??
                    (received && !isoDay(received) && answer?.problems
                      ? say('partner.file.error.date')
                      : undefined)
                  }
                  locale={locale}
                />
              </div>
            </div>
          </section>
          <section className="iv-box iv-vstack" aria-labelledby={`${id}-client`}>
            <h2 className="iv-box__title" id={`${id}-client`}>
              {t('partner.company.client.title', locale)}
            </h2>
            <KeyValue
              items={[
                {
                  label: t('partner.company.kind', locale),
                  value: kind
                    ? say('partner.company.kind.unchanged', { kind })
                    : say('partner.aid.co.none'),
                },
              ]}
            />
            <p className="iv-t-footnote iv-muted">{say('partner.aid.co.nature.note')}</p>
          </section>
          {other && (
            <p className="iv-t-footnote iv-muted par-kbis__hold" id={holdId}>
              {say('partner.aid.kbis.other.hold', { company })}
            </p>
          )}
        </div>
      </CompanyShell>
      <Dialog
        open={leaving !== null}
        onClose={() => setLeaving(null)}
        role="alertdialog"
        title={t('ui.rowpanel.unsaved', locale)}
        locale={locale}
        actions={
          <>
            <Button variant="tertiary" onClick={discard}>
              {say('partner.aid.id.unsaved.discard')}
            </Button>
            <Button variant="secondary" onClick={() => setLeaving(null)}>
              {say('partner.aid.id.unsaved.cancel')}
            </Button>
            {/* Another company's extract cannot be saved: leaving only drops it or stays (1 b). */}
            {!other && (
              <Button
                onClick={() => {
                  setLeaving(null)
                  form.current?.requestSubmit()
                }}
              >
                {t('ui.save', locale)}
              </Button>
            )}
          </>
        }
      >
        {say(
          now.current.piece?.documentId !== base.piece?.documentId || busy
            ? 'partner.aid.co.unsaved'
            : 'partner.aid.co.unsaved.fields',
          { company },
        )}
      </Dialog>
    </form>
  )
}
