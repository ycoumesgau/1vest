'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import {
  Button,
  DateField,
  Dialog,
  FileDrop,
  FileRow,
  fill,
  Mark,
  Note,
  RadioCard,
  RadioCards,
  SegmentedControl,
  Select,
  StatusBanner,
  TextArea,
  TextField,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useMemo, useState, useTransition } from 'react'
import { searchCompanies } from '../app/(parcours)/clients/[id]/societe/actions'
import {
  actOnCompanyLink,
  addCompanyLink,
  type Edited,
  fileCompanyProof,
  readCompanyProof,
} from '../app/(parcours)/clients/[id]/societe/edit-actions'
import type { CompanyOwnership, FirmCompany, LinkBody, ProofLink } from '../lib/company-core'
import { bpFromText, dayFromText, textFromBp, textFromDay } from '../lib/company-edit'
import { countryEntries } from '../lib/places'
import { ACCEPTED_DOCUMENTS, MAX_DOCUMENT_BYTES } from '../lib/upload'
import { prepareFileDocument } from '../lib/upload-actions'
import { sendToCore } from './send-to-core'

/** What the panel opens on (D2 v215 `PAR-22-societe-saisie` 1, 1 b): a new link, or one to change. */
export type LinkPanelOpen =
  | { kind: 'add' }
  | { kind: 'edit'; linkId: string }
  | { kind: 'verify'; linkId: string }

/** « Nature du lien », INV-63's order (the legal representative is step 3's, not the graph's). */
const NATURES = ['owns_capital', 'owns_voting_rights', 'usufruct', 'bare_ownership', 'controls']
const SHARES = ['owns_capital', 'owns_voting_rights', 'usufruct', 'bare_ownership']
const MEANS = ['appoints_officers', 'veto', 'agreement', 'other'] as const

type Form = {
  who: 'person' | 'organisation'
  firstNames: string
  lastName: string
  legalName: string
  legalForm: string
  country: string
  registration: string
  to: string
  type: string
  percent: string
  startsOn: string
  means: string
  detail: string
  doc: string | null
  page: number | null
}

/** Which fields a reading gave (« Lu sur … »): changed by the adviser, they are « Saisi par vous ». */
type Read = Partial<Record<'firstNames' | 'lastName' | 'legalName' | 'type' | 'percent', string>>

function formOf(o: CompanyOwnership, open: LinkPanelOpen, locale: Locale): Form {
  const blank: Form = {
    who: 'person',
    firstNames: '',
    lastName: '',
    legalName: '',
    legalForm: '',
    country: 'FR',
    registration: '',
    to: o.subject,
    type: '',
    percent: '',
    startsOn: '',
    means: '',
    detail: '',
    doc: null,
    page: null,
  }
  if (open.kind === 'add') return blank
  const l = o.links.find((x) => x.id === open.linkId)
  const from = o.nodes.find((n) => n.id === l?.from)
  if (!l || !from) return blank
  return {
    ...blank,
    who: from.kind,
    firstNames: from.firstNames ?? '',
    lastName: from.lastName ?? '',
    legalName: from.kind === 'organisation' ? from.name : '',
    legalForm: from.legalForm ?? '',
    to: l.to,
    type: l.type,
    percent: textFromBp(l.percentBp, locale),
    startsOn: textFromDay(l.startsOn),
    doc: l.source?.documentId ?? null,
    page: l.source?.page ?? null,
  }
}

/** The 400's fields of `core`, under the panel's fields. */
const ERROR: Record<string, MessageKey> = {
  firstNames: 'inv.ed.error.first_names',
  lastName: 'inv.ed.error.last_name',
  legalName: 'inv.ed.error.legal_name',
  percentBp: 'inv.ed.error.percent.range',
  startsOn: 'inv.ed.error.starts_on',
  means: 'inv.ed.error.means',
}

/**
 * « Ajouter une personne ou une entité » (D2 v215 `PAR-22-societe-saisie` 1 and 1 b), in the
 * adviser's words: INV-63's window, the document first (« Pièce d'abord »), then who holds what.
 * A value read on the document keeps its mark; the link goes in the graph « Saisi par vous »,
 * the legal representative confirms it with the file. The same window changes a link the adviser
 * declared (« Modifier », « Retirer du graphe ») or checks one a reading proposed (« Vérifier »).
 */
export function CompanyLinkPanel({
  open,
  onClose,
  clientId,
  companyId,
  fileId,
  ownership,
  representative,
  extractOn,
  locale,
}: {
  open: LinkPanelOpen | null
  onClose: () => void
  clientId: string
  companyId: string
  fileId: string
  ownership: CompanyOwnership
  /** Who confirms: the company's legal representative. */
  representative: string
  /** The register's extract, which gives no split of the capital (« Extrait du registre du … »). */
  extractOn: string | null
  locale: Locale
}) {
  const router = useRouter()
  const at = open ?? { kind: 'add' as const }
  const [form, setForm] = useState<Form>(() => formOf(ownership, at, locale))
  const [read, setRead] = useState<Read>({})
  const [readFrom, setReadFrom] = useState<string | null>(null)
  const [stage, setStage] = useState<'find' | 'link'>('link')
  const [foreign, setForeign] = useState(false)
  const [found, setFound] = useState<FirmCompany[] | null>(null)
  const [q, setQ] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState<string | null>(null)
  const [going, setGoing] = useState<{ name: string; progress: number; reading: boolean } | null>(
    null,
  )
  const [busy, start] = useTransition()
  const countries = useMemo(() => countryEntries(locale), [locale])
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }))
  const documents = ownership.documents ?? []
  const titleOf = (id: string | null) => documents.find((d) => d.id === id)?.title ?? ''
  const entities = ownership.nodes.filter((n) => n.kind === 'organisation')
  const link = at.kind === 'add' ? null : ownership.links.find((l) => l.id === at.linkId)

  /** A field changed by hand loses its « Lu sur … » mark. */
  const typed = (k: keyof Read, patch: Partial<Form>) => {
    set(patch)
    setRead((r) => {
      if (!(k in r)) return r
      const { [k]: _, ...rest } = r
      return rest
    })
  }

  const prefill = (links: ProofLink[], title: string) => {
    const mine = links.find((l) =>
      form.who === 'person' ? l.holder.kind === 'person' : l.holder.kind === 'entity',
    )
    if (!mine) return
    const mark = mine.page
      ? say('partner.company.edit.panel.read.page', locale, { source: title, page: mine.page })
      : say('partner.company.edit.panel.read', locale, { source: title })
    const next: Partial<Form> = {
      type: mine.nature,
      percent: textFromBp(mine.percentBp, locale),
      page: mine.page,
    }
    const marks: Read = { type: mark, percent: mark }
    if (mine.holder.kind === 'person') {
      if (mine.holder.firstNames) {
        next.firstNames = mine.holder.firstNames
        marks.firstNames = mark
      }
      if (mine.holder.lastName) {
        next.lastName = mine.holder.lastName
        marks.lastName = mark
      }
    } else if (mine.holder.name) {
      next.legalName = mine.holder.name
      marks.legalName = mark
    }
    set(next)
    setRead(marks)
  }

  const choose = (id: string) => {
    set({ doc: id })
    setRead({})
    setReadFrom(id)
    start(async () => {
      const answer = await readCompanyProof(clientId, companyId, id)
      setReadFrom(null)
      if (answer.ok) prefill(answer.links, titleOf(id))
    })
  }

  const drop = async (files: File[]) => {
    const chosen = files[0]
    if (!chosen) return
    setFailed(null)
    setGoing({ name: chosen.name, progress: 0, reading: false })
    const uploaded = await sendToCore(
      chosen,
      { holderId: companyId, investorFileId: fileId },
      prepareFileDocument,
      { current: null },
      { progress: (pct) => setGoing({ name: chosen.name, progress: pct, reading: false }) },
    )
    if ('error' in uploaded) {
      setGoing(null)
      setFailed(t('partner.company.piece.error.upload', locale))
      return
    }
    setGoing({ name: chosen.name, progress: 100, reading: true })
    const filed = await fileCompanyProof(clientId, companyId, uploaded)
    if (!filed.ok) {
      setGoing(null)
      setFailed(t('inv.ed.panel.doc.add.failed', locale))
      return
    }
    set({ doc: filed.id })
    const answer = await readCompanyProof(clientId, companyId, filed.id)
    setGoing(null)
    router.refresh()
    if (answer.ok) prefill(answer.links, chosen.name)
  }

  const search = () =>
    start(async () => {
      const answer = await searchCompanies(clientId, q)
      // Only the demonstration's companies go in a graph: a real one is shown, never added.
      setFound(answer.ok ? answer.found.companies.filter((c) => c.origin === 'demo') : [])
    })

  const body = (): LinkBody | null => {
    const errs: Record<string, string> = {}
    const share = SHARES.includes(form.type)
    const bp = share ? bpFromText(form.percent) : null
    if (!form.type) errs.type = 'required'
    if (share && bp === null) errs.percentBp = 'invalid'
    const startsOn = form.startsOn.trim() ? dayFromText(form.startsOn) : null
    if (form.startsOn.trim() && !startsOn) errs.startsOn = 'invalid'
    if (form.who === 'person') {
      if (!form.firstNames.trim()) errs.firstNames = 'required'
      if (!form.lastName.trim()) errs.lastName = 'required'
    } else if (!form.legalName.trim()) errs.legalName = 'required'
    if (form.type === 'controls') {
      if (!form.means) errs.means = 'required'
      if (!form.detail.trim()) errs.detail = 'required'
    }
    setErrors(errs)
    if (Object.keys(errs).length > 0) return null
    return {
      kind: form.who,
      ...(form.who === 'person'
        ? { firstNames: form.firstNames.trim(), lastName: form.lastName.trim() }
        : {
            legalName: form.legalName.trim(),
            legalForm: form.legalForm.trim() || null,
            country: form.country || null,
            registrationNumber: form.registration.trim() || null,
          }),
      to: form.to,
      type: form.type,
      percentBp: bp,
      startsOn,
      ...(form.type === 'controls' ? { means: form.means, detail: form.detail.trim() } : {}),
      sourceDocumentId: form.doc,
      sourcePage: form.page,
    }
  }

  const done = (answer: Edited) => {
    if (answer.ok) {
      router.refresh()
      onClose()
      return
    }
    if (answer.status === 400 && answer.fields) setErrors(answer.fields)
    else setFailed(t('partner.company.edit.panel.failed', locale))
  }

  const submit = () => {
    const b = body()
    if (!b) return
    setFailed(null)
    start(async () => {
      if (at.kind === 'add') return done(await addCompanyLink(clientId, companyId, b))
      if (at.kind === 'edit')
        return done(await actOnCompanyLink(clientId, companyId, at.linkId, 'edit', b))
      // A proposal kept as read is validated; changed, it is corrected (its values replace it).
      const same = link && formOf(ownership, at, locale)
      const unchanged =
        same &&
        same.firstNames === form.firstNames &&
        same.lastName === form.lastName &&
        same.legalName === form.legalName &&
        same.type === form.type &&
        bpFromText(form.percent) === link.percentBp
      return done(
        await actOnCompanyLink(
          clientId,
          companyId,
          at.linkId,
          unchanged ? 'validate' : 'correct',
          unchanged ? {} : b,
        ),
      )
    })
  }

  const removeOrDiscard = () =>
    start(async () => {
      if (at.kind === 'add') return
      done(
        await actOnCompanyLink(
          clientId,
          companyId,
          at.linkId,
          at.kind === 'edit' ? 'remove' : 'discard',
          {},
        ),
      )
    })

  const err = (k: string) => {
    const code = errors[k]
    if (!code) return undefined
    const key = ERROR[k]
    return key ? t(key, locale) : t('partner.company.edit.panel.invalid', locale)
  }
  const markOf = (k: keyof Read) => (read[k] ? <Mark icon="document" text={read[k]} /> : undefined)

  const title = t(
    at.kind === 'add'
      ? 'inv.ed.panel.add'
      : at.kind === 'edit'
        ? 'inv.ed.panel.edit'
        : 'partner.company.edit.panel.verify',
    locale,
  )
  const findingEntity = at.kind === 'add' && form.who === 'organisation' && stage === 'find'
  const actions = (
    <>
      {at.kind !== 'add' && (
        <Button variant="secondary" onClick={removeOrDiscard} disabled={busy}>
          {t(
            at.kind === 'edit'
              ? 'partner.company.edit.panel.remove'
              : 'partner.company.edit.panel.discard',
            locale,
          )}
        </Button>
      )}
      <Button variant="secondary" onClick={onClose}>
        {t('inv.ed.panel.cancel', locale)}
      </Button>
      {findingEntity ? (
        <Button onClick={() => setStage('link')} disabled={!form.legalName.trim()}>
          {t('partner.company.continue', locale)}
        </Button>
      ) : (
        <Button onClick={submit} busy={busy}>
          {t(
            at.kind === 'add'
              ? 'inv.ed.panel.submit.add'
              : at.kind === 'edit'
                ? 'inv.ed.panel.submit.edit'
                : 'partner.company.edit.panel.validate',
            locale,
          )}
        </Button>
      )}
    </>
  )

  return (
    <Dialog
      open={open !== null}
      onClose={onClose}
      title={title}
      actions={actions}
      wide
      locale={locale}
    >
      <div className="iv-vstack par-company__panel">
        {at.kind === 'add' && (
          <SegmentedControl
            label={t('inv.ed.panel.tabs', locale)}
            options={[
              { value: 'person', label: t('inv.ed.panel.tab.person', locale) },
              { value: 'organisation', label: t('inv.ed.panel.tab.entity', locale) },
            ]}
            value={form.who}
            onChange={(who) => {
              set({ who })
              setStage(who === 'organisation' ? 'find' : 'link')
              setRead({})
            }}
          />
        )}
        {findingEntity ? (
          <div className="iv-vstack">
            {foreign ? (
              <>
                <TextField
                  label={t('inv.ed.panel.legal_name', locale)}
                  value={form.legalName}
                  onChange={(e) => set({ legalName: e.target.value })}
                />
                <Select
                  label={t('inv.ed.panel.country', locale)}
                  value={form.country}
                  onChange={(e) => set({ country: e.target.value })}
                  options={countries}
                  locale={locale}
                />
                <TextField
                  label={t('inv.ed.panel.registration', locale)}
                  value={form.registration}
                  onChange={(e) => set({ registration: e.target.value })}
                />
                <Note>{t('partner.company.edit.panel.foreign.note', locale)}</Note>
              </>
            ) : (
              <>
                <TextField
                  label={t('partner.company.edit.panel.find', locale)}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return
                    e.preventDefault()
                    search()
                  }}
                  help={t('partner.company.edit.panel.find.help', locale)}
                  trailing={
                    <Button variant="secondary" onClick={search} busy={busy}>
                      {t('partner.company.edit.panel.find.go', locale)}
                    </Button>
                  }
                />
                {found && found.length === 0 && (
                  <p className="iv-t-footnote iv-muted">
                    {t('partner.company.edit.panel.find.none', locale)}
                  </p>
                )}
                {found && found.length > 0 && (
                  <RadioCards legend={t('partner.company.edit.panel.find.legend', locale)}>
                    {found.map((c) => (
                      <RadioCard
                        key={c.registration ?? c.name}
                        name="entity"
                        value={c.registration ?? c.name}
                        checked={
                          form.registration === (c.registration ?? '') && form.legalName === c.name
                        }
                        onChange={() =>
                          set({
                            legalName: c.name,
                            legalForm: c.legalForm ?? '',
                            registration: c.registration ?? '',
                            country: 'FR',
                          })
                        }
                        label={c.name}
                        description={[c.registration, c.city].filter(Boolean).join(' · ')}
                      />
                    ))}
                  </RadioCards>
                )}
                <Button variant="tertiary" onClick={() => setForeign(true)}>
                  {t('partner.company.edit.panel.foreign', locale)}
                </Button>
              </>
            )}
          </div>
        ) : (
          <>
            <RadioCards legend={t('inv.ed.panel.doc', locale)}>
              {documents.map((d) => (
                <RadioCard
                  key={d.id}
                  name="doc"
                  value={d.id}
                  checked={form.doc === d.id}
                  onChange={() => choose(d.id)}
                  label={
                    d.kind === 'articles_of_association'
                      ? t('inv.ef.kind.articles_of_association', locale)
                      : d.title
                  }
                  description={
                    d.kind === 'articles_of_association'
                      ? t('partner.company.edit.panel.doc.articles', locale)
                      : d.title
                  }
                />
              ))}
              {extractOn && (
                <RadioCard
                  name="doc"
                  value="extract"
                  checked={false}
                  disabled
                  onChange={() => undefined}
                  label={say('partner.company.edit.panel.doc.extract', locale, { date: extractOn })}
                  description={t('partner.company.edit.panel.doc.extract.why', locale)}
                />
              )}
            </RadioCards>
            {going ? (
              <FileRow
                name={going.name}
                state={going.reading ? 'reading' : 'sending'}
                progress={going.progress}
                message={going.reading ? t('partner.company.piece.reading', locale) : undefined}
                locale={locale}
              />
            ) : (
              <FileDrop
                title={t('partner.company.edit.panel.doc.add', locale)}
                overTitle={t('partner.company.piece.over', locale)}
                hint={t('partner.company.piece.hint', locale)}
                accept={ACCEPTED_DOCUMENTS.join(',')}
                maxBytes={MAX_DOCUMENT_BYTES}
                onFiles={(files) => void drop(files)}
                locale={locale}
              />
            )}
            {readFrom && (
              <p className="iv-t-footnote iv-muted" aria-live="polite">
                {t('partner.company.piece.reading', locale)}
              </p>
            )}
            <p className="iv-t-footnote iv-muted">{t('partner.company.edit.panel.lead', locale)}</p>
            {form.who === 'person' ? (
              <>
                <TextField
                  label={t('inv.ed.panel.first_names', locale)}
                  value={form.firstNames}
                  onChange={(e) => typed('firstNames', { firstNames: e.target.value })}
                  error={err('firstNames')}
                  help={markOf('firstNames')}
                  disabled={at.kind === 'edit'}
                />
                <TextField
                  label={t('inv.ed.panel.last_name', locale)}
                  value={form.lastName}
                  onChange={(e) => typed('lastName', { lastName: e.target.value })}
                  error={err('lastName')}
                  help={markOf('lastName')}
                  disabled={at.kind === 'edit'}
                />
              </>
            ) : (
              <TextField
                label={t('inv.ed.panel.legal_name', locale)}
                value={form.legalName}
                onChange={(e) => typed('legalName', { legalName: e.target.value })}
                error={err('legalName')}
                help={markOf('legalName')}
                disabled={at.kind === 'edit'}
              />
            )}
            <Select
              label={t('inv.ed.panel.holds.entity', locale)}
              value={form.to}
              onChange={(e) => set({ to: e.target.value })}
              options={entities.map((n) => ({ value: n.id, label: n.name }))}
              locale={locale}
            />
            <RadioCards
              legend={t('inv.ed.panel.type', locale)}
              error={
                errors.type ? t('partner.company.edit.panel.type.required', locale) : undefined
              }
              more={markOf('type')}
            >
              {NATURES.filter((n) => form.who === 'person' || n !== 'controls').map((n) => (
                <RadioCard
                  key={n}
                  name="nature"
                  value={n}
                  checked={form.type === n}
                  onChange={() => typed('type', { type: n })}
                  label={t(`inv.ed.panel.type.${n}` as MessageKey, locale)}
                />
              ))}
            </RadioCards>
            {SHARES.includes(form.type) && (
              <TextField
                label={t('inv.ed.panel.percent', locale)}
                inputMode="decimal"
                value={form.percent}
                onChange={(e) => typed('percent', { percent: e.target.value })}
                suffix="%"
                error={err('percentBp')}
                help={markOf('percent')}
              />
            )}
            {form.type === 'controls' && (
              <>
                <Select
                  label={t('inv.ed.panel.means', locale)}
                  value={form.means}
                  onChange={(e) => set({ means: e.target.value })}
                  options={MEANS.map((m) => ({
                    value: m,
                    label: t(`inv.ed.panel.means.${m}`, locale),
                  }))}
                  error={err('means')}
                  locale={locale}
                />
                <TextArea
                  label={t('inv.ed.panel.detail', locale)}
                  value={form.detail}
                  onChange={(v) => set({ detail: v })}
                  help={t('inv.ed.panel.detail.help', locale)}
                  error={
                    errors.detail ? t('partner.company.edit.panel.invalid', locale) : undefined
                  }
                />
              </>
            )}
            <DateField
              label={t('partner.company.edit.panel.since', locale)}
              value={form.startsOn}
              onChange={(e) => set({ startsOn: e.target.value })}
              error={err('startsOn')}
              locale={locale}
            />
            <StatusBanner tone="info" wide>
              {say('partner.company.edit.panel.note', locale, { name: representative })}
            </StatusBanner>
          </>
        )}
        {failed && (
          <StatusBanner tone="error" wide>
            {failed}
          </StatusBanner>
        )}
      </div>
    </Dialog>
  )
}

const say = (key: MessageKey, locale: Locale, values: Record<string, string | number> = {}) =>
  fill(t(key, locale), Object.fromEntries(Object.entries(values).map(([k, v]) => [k, String(v)])))
