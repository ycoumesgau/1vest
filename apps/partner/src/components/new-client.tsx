'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { saidFor } from '@1vest/portal/refusal'
import {
  Avatar,
  Button,
  ButtonLink,
  FileDrop,
  FileRow,
  fill,
  formatNumber,
  Icon,
  IllustrationSlot,
  JourneyShell,
  List,
  ListItem,
  Note,
  PhoneField,
  RadioCard,
  RadioCards,
  Select,
  StatusBanner,
  TextArea,
  TextField,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useActionState, useMemo, useRef, useState, useTransition } from 'react'
import type { NewClientState } from '../app/(parcours)/clients/actions'
import type {
  PrefillAnswer,
  PrefillSave,
  preparePrefill,
} from '../app/(parcours)/clients/prefill-actions'
import type { FileChoices } from '../lib/file-blocks'
import { countryEntries } from '../lib/places'
import type { PrefillReading } from '../lib/prefill'
import { ACCEPTED_DOCUMENTS, MAX_DOCUMENT_BYTES, type Uploaded } from '../lib/upload'
import { useLocalDocument } from './local-pages'
import { Notice, PrefillReview } from './prefill-review'
import { sendToCore } from './send-to-core'
import { UploadCap } from './upload-cap'

type Mode = 'upload' | 'type' | 'invite'

/** PAR-22's « Déposer un document existant » (lot 4): `core`'s three calls, from the server. */
export type PrefillActions = {
  prepare: typeof preparePrefill
  read: (key: string) => Promise<PrefillAnswer>
  save: (input: PrefillSave) => Promise<NewClientState>
}

/** Where the document stands: chosen, sent and read (state 1), or refused (state 2). */
type Phase =
  | { at: 'choose' }
  | { at: 'sending'; pct: number }
  | { at: 'reading' }
  | { at: 'refused'; why: 'unreadable' | 'unavailable' | 'readings_cap' | 'uploads_cap' }
  | { at: 'review'; reading: PrefillReading }

const say = (key: MessageKey, locale: Locale, values: Record<string, string> = {}) =>
  fill(t(key, locale), values)

/** A field's error from `core`'s code: the field's own words, else the code's, else « invalid ». */
function errorOf(state: NewClientState, name: string, locale: Locale): string | undefined {
  const code = state?.fields?.[name]
  if (!code) return undefined
  const own = t(`partner.new.error.${name}.${code}` as MessageKey, locale) as string | undefined
  const general = t(`partner.new.error.${code}` as MessageKey, locale) as string | undefined
  return own ?? general ?? t('partner.new.error.invalid', locale)
}

/**
 * PAR-22 « Nouveau client » (D2 v118 and v153, PAR-22 and PAR-22 · États 1 to 4): how the client
 * is created, from a document already filled (read, then reviewed in PAR-23), typed by the
 * adviser or invited to fill alone, then who the client is and who follows them. A client of the
 * firm with the same e-mail is shown instead of a second one; a person 1vest knows elsewhere is
 * refused with no explanation.
 */
export function NewClientForm({
  action,
  referents,
  me,
  firm,
  householdId = null,
  prefill,
  bands,
  back = null,
  locale,
}: {
  action: (state: NewClientState, form: FormData) => Promise<NewClientState>
  /**
   * Opened from step 1's « Créer un nouveau client » (D2 v211 PAR-31-revue 5): the part of the
   * new subscription, by its id and its words, to come back to once the client is created.
   */
  back?: { part: string | null; label: string | null } | null
  /** « Déposer un document existant »: offered when given (PAR-23, lot 4). */
  prefill?: PrefillActions
  /** « Ajouter une personne au foyer » (D2 v148 PAR-21-foyer): the household joined. */
  householdId?: string | null
  /** The firm's advisers, the signed-in one first. */
  referents: { id: string; name: string }[]
  me: { id: string; name: string }
  firm: { id: string; name: string | null } | null
  /** The brackets PAR-23 proposes, as BO-94 sets them (D2 v208 `PAR-23-situation`). */
  bands?: FileChoices['bands']
  locale: Locale
}) {
  const [state, submit, busy] = useActionState(action, null)
  const [mode, setMode] = useState<Mode>(prefill ? 'upload' : 'type')
  const [file, setFile] = useState<File | null>(null)
  const [phase, setPhase] = useState<Phase>({ at: 'choose' })
  const [missing, setMissing] = useState(false)
  const [saved, setSaved] = useState<NewClientState>(null)
  const [saving, startSaving] = useTransition()
  const sent = useRef<{ file: File; uploaded: Uploaded } | null>(null)
  // The document is shown from the adviser's own file: `core` keeps no copy once read.
  const doc = useLocalDocument(mode === 'upload' ? file : null)
  const countries = useMemo(() => countryEntries(locale), [locale])
  const [civility, setCivility] = useState('M.')
  const [lastName, setLastName] = useState('')
  // Kept in state: a form action resets the fields it does not control, and a refusal must not.
  const [firstNames, setFirstNames] = useState('')
  const [email, setEmail] = useState('')
  const [referent, setReferent] = useState(me.id)
  // The proposed message follows the name until the adviser changes it.
  const [message, setMessage] = useState<string | null>(null)
  const proposed = say(
    firm?.name ? 'partner.new.message.default' : 'partner.new.message.default.nofirm',
    locale,
    {
      civility: t(
        civility === 'Mme' ? 'partner.new.civility.mrs' : 'partner.new.civility.mr',
        locale,
      ),
      lastName,
      adviser: me.name,
      firm: firm?.name ?? '',
    },
  )
  const steps = [
    { label: t('partner.new.step.mode', locale), state: 'current' as const },
    // D2 v153 PAR-22: from a document, its reading is checked before the file (PAR-23).
    ...(mode === 'upload'
      ? [{ label: t('partner.new.step.review', locale), state: 'todo' as const }]
      : []),
    {
      label: t('partner.new.step.file', locale),
      state: 'todo' as const,
      meta: t('partner.new.step.file.meta', locale),
    },
  ]

  /** A document chosen: shown at once, sent only when the adviser asks to read it. */
  const choose = (files: File[]) => {
    const chosen = files[0]
    if (!chosen) return
    setFile(chosen)
    setMissing(false)
    setPhase({ at: 'choose' })
    sent.current = null
  }
  const removeFile = () => {
    setFile(null)
    setPhase({ at: 'choose' })
    sent.current = null
  }

  /**
   * « Lire le document » (PAR-23 · États, state 1): the bytes to `core`'s signed URL, then read
   * once; `core` removes them whatever happens, so a new try sends them again.
   */
  const readNow = async () => {
    if (!prefill) return
    if (!file) {
      setMissing(true)
      return
    }
    setPhase({ at: 'sending', pct: 0 })
    sent.current = null
    const uploaded = await sendToCore(file, firm?.id ?? null, prefill.prepare, sent, {
      progress: (pct) => setPhase((p) => (p.at === 'sending' ? { at: 'sending', pct } : p)),
    })
    if ('error' in uploaded) {
      setPhase({
        at: 'refused',
        why: uploaded.error === 'daily_cap' ? 'uploads_cap' : 'unavailable',
      })
      return
    }
    setPhase({ at: 'reading' })
    const answer = await prefill
      .read(uploaded.key)
      .catch((): PrefillAnswer => ({ ok: false, error: 'unavailable' }))
    sent.current = null
    if (answer.ok) {
      setSaved(null)
      setPhase({ at: 'review', reading: answer.reading })
    } else {
      setPhase({
        at: 'refused',
        why: answer.error === 'daily_cap' ? 'readings_cap' : answer.error,
      })
    }
  }

  const referentName = referents.find((r) => r.id === referent)?.name ?? me.name
  // Under the title of each of PAR-22's steps, the way back to the subscription (state 5).
  const backLine = back && (
    <StatusBanner role="note" wide locale={locale}>
      {back.label
        ? say('partner.new.back.part', locale, { part: back.label })
        : t('partner.new.back', locale)}{' '}
      <NextLink
        className="iv-link"
        href={`/souscriptions/nouvelle${back.part ? `?part=${back.part}` : ''}`}
      >
        {t('partner.new.back.link', locale)}
      </NextLink>
    </StatusBanner>
  )
  if (prefill && mode === 'upload' && phase.at === 'review' && file) {
    return (
      <PrefillReview
        reading={phase.reading}
        bands={bands}
        fileName={file.name}
        document={doc}
        referent={referentName}
        countries={countries}
        state={saved}
        busy={saving}
        onSave={(values, accepted) =>
          startSaving(async () => {
            setSaved(
              await prefill.save({
                readingId: phase.reading.readingId,
                values,
                asRead: accepted,
                referent,
                firm: firm?.id ?? null,
                household: householdId,
                locale,
                back: back ? { part: back.part } : null,
              }),
            )
          })
        }
        // « Annuler et supprimer le document »: `core` removed it once read; the file goes too.
        onCancel={removeFile}
        back={backLine || undefined}
        saveLabel={back ? t('partner.new.start.back', locale) : undefined}
        locale={locale}
      />
    )
  }
  const pages = doc.kind === 'pdf' || doc.kind === 'image' ? doc.pages : null
  const size = file ? formatNumber(Math.max(0.1, file.size / 1_048_576), locale, 1) : ''
  const ready = !pages
    ? say('partner.prefill.ready', locale, { size })
    : pages === 1
      ? say('partner.prefill.ready.page', locale, { size })
      : say('partner.prefill.ready.pages', locale, { count: String(pages), size })
  const working = phase.at === 'sending' || phase.at === 'reading'
  return (
    <form action={submit} className="par-new-form">
      <input type="hidden" name="mode" value={mode} />
      <input type="hidden" name="locale" value={locale} />
      {firm && <input type="hidden" name="firm" value={firm.id} />}
      {householdId && <input type="hidden" name="household" value={householdId} />}
      {back && <input type="hidden" name="back" value="1" />}
      {back?.part && <input type="hidden" name="part" value={back.part} />}
      <JourneyShell
        railTitle={t('partner.new.rail', locale)}
        railLabel={t('partner.new.rail.label', locale)}
        steps={steps}
        title={t('partner.new.title', locale)}
        fields="required"
        heading="h1"
        next={
          mode === 'upload'
            ? {
                label: t('partner.prefill.read', locale),
                type: 'button',
                busy: working,
                onClick: () => void readNow(),
              }
            : undefined
        }
        linkAs={NextLink}
        locale={locale}
      >
        <div className="iv-vstack par-new">
          {backLine}
          <section className="iv-box" aria-labelledby="par-new-mode">
            <h2 id="par-new-mode" className="iv-box__title par-new__boxtitle">
              {t('partner.new.mode', locale)}
            </h2>
            <RadioCards legend={<span className="iv-sr">{t('partner.new.mode', locale)}</span>}>
              {prefill && (
                <RadioCard
                  name="entryMode"
                  value="upload"
                  icon="upload"
                  checked={mode === 'upload'}
                  onChange={() => setMode('upload')}
                  label={t('partner.new.mode.upload', locale)}
                  description={t('partner.new.mode.upload.desc', locale)}
                />
              )}
              <RadioCard
                name="entryMode"
                value="type"
                icon="edit"
                checked={mode === 'type'}
                onChange={() => setMode('type')}
                label={t('partner.new.mode.type', locale)}
                description={t('partner.new.mode.type.desc', locale)}
              />
              <RadioCard
                name="entryMode"
                value="invite"
                icon="mail"
                checked={mode === 'invite'}
                onChange={() => setMode('invite')}
                label={t('partner.new.mode.invite', locale)}
                description={t('partner.new.mode.invite.desc', locale)}
              />
            </RadioCards>
          </section>

          {mode === 'upload' ? (
            <>
              <section className="iv-box iv-vstack par-prefill__doc" aria-labelledby="par-new-doc">
                <div className="iv-box__head">
                  <h2 id="par-new-doc" className="iv-box__title">
                    {t('partner.prefill.doc', locale)}
                  </h2>
                </div>
                {working ? (
                  // PAR-23 · États, state 1: the reading under way, its illustration above its title.
                  <>
                    <div className="iv-illuhead" aria-live="polite">
                      <IllustrationSlot state="progress" />
                      <h3 className="iv-t-title-3">{t('partner.prefill.reading.title', locale)}</h3>
                      <p className="iv-t-body iv-muted">
                        {t('partner.prefill.reading.body', locale)}
                      </p>
                    </div>
                    {file && (
                      <FileRow
                        name={file.name}
                        state="reading"
                        message={
                          phase.at === 'sending'
                            ? say('partner.prefill.reading.sending', locale, {
                                pct: String(Math.round(phase.pct)),
                              })
                            : pages && pages > 1
                              ? say('partner.prefill.reading.pages', locale, {
                                  count: String(pages),
                                })
                              : t('partner.prefill.reading.file', locale)
                        }
                        locale={locale}
                      />
                    )}
                  </>
                ) : phase.at === 'refused' && phase.why === 'uploads_cap' ? (
                  <UploadCap onDismiss={() => setPhase({ at: 'choose' })} locale={locale} />
                ) : phase.at === 'refused' ? (
                  // PAR-23 · États, state 2: nothing read; the document is already removed.
                  <div className="iv-vstack par-prefill__refused">
                    <StatusBanner
                      tone={phase.why === 'readings_cap' ? 'info' : 'error'}
                      title={t(
                        phase.why === 'unreadable'
                          ? 'partner.prefill.unreadable.title'
                          : phase.why === 'readings_cap'
                            ? 'partner.prefill.capped.title'
                            : 'partner.prefill.unavailable.title',
                        locale,
                      )}
                      wide
                    >
                      {` ${t(
                        phase.why === 'unreadable'
                          ? 'partner.prefill.unreadable'
                          : phase.why === 'readings_cap'
                            ? 'partner.prefill.capped'
                            : 'partner.prefill.unavailable',
                        locale,
                      )}`}
                    </StatusBanner>
                    <div className="iv-hstack">
                      <Button variant="secondary" onClick={removeFile}>
                        {t('partner.prefill.unreadable.again', locale)}
                      </Button>
                      <Button variant="tertiary" onClick={() => setMode('type')}>
                        {t('partner.prefill.unreadable.type', locale)}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <Notice title={t('partner.prefill.notice.title', locale)}>
                      {t('partner.prefill.notice', locale)}
                    </Notice>
                    <div className="iv-vstack par-prefill__files">
                      {file && (
                        <FileRow
                          name={file.name}
                          state="ok"
                          message={ready}
                          onRemove={removeFile}
                          locale={locale}
                        />
                      )}
                      <FileDrop
                        title={t(
                          file ? 'partner.prefill.drop.other' : 'partner.prefill.drop',
                          locale,
                        )}
                        overTitle={t('partner.prefill.drop.over', locale)}
                        hint={t('partner.prefill.drop.hint', locale)}
                        accept={ACCEPTED_DOCUMENTS.join(',')}
                        maxBytes={MAX_DOCUMENT_BYTES}
                        onFiles={choose}
                        locale={locale}
                      />
                      {missing && (
                        <p className="iv-field__error" role="alert">
                          {t('partner.prefill.missing', locale)}
                        </p>
                      )}
                    </div>
                  </>
                )}
              </section>
              <section className="iv-box iv-vstack" aria-labelledby="par-new-follow">
                <div className="iv-box__head">
                  <h2 id="par-new-follow" className="iv-box__title">
                    {t('partner.new.follow', locale)}
                  </h2>
                </div>
                <Select
                  label={t('partner.new.referent', locale)}
                  name="referent"
                  value={referent}
                  onChange={(event) => setReferent(event.target.value)}
                  options={referents.map((r) => ({
                    value: r.id,
                    label:
                      r.id === me.id
                        ? say('partner.new.referent.me', locale, { name: r.name })
                        : r.name,
                  }))}
                  help={t('partner.new.referent.help', locale)}
                  locale={locale}
                />
              </section>
            </>
          ) : (
            <>
              {state?.duplicate && (
                <div className="iv-vstack par-new__found">
                  <StatusBanner
                    tone="warning"
                    title={t('partner.new.duplicate.title', locale)}
                    wide
                  >
                    {t('partner.new.duplicate.body', locale)}
                  </StatusBanner>
                  <List>
                    <ListItem
                      href={`/clients/${state.duplicate.id}`}
                      linkAs={NextLink}
                      lead={<Avatar name={state.duplicate.name} size="sm" decorative />}
                      title={state.duplicate.name}
                      meta={say('partner.new.duplicate.meta', locale, {
                        referent: state.duplicate.referent ?? t('partner.dash', locale),
                        file: (
                          (t(
                            `partner.clients.file.${state.duplicate.fileStatus ?? 'draft'}` as MessageKey,
                            locale,
                          ) as string | undefined) ?? t('partner.clients.file.draft', locale)
                        ).toLocaleLowerCase(locale),
                      })}
                      trail={
                        <>
                          {t('partner.new.duplicate.open', locale)}
                          <Icon name="chevron-right" />
                        </>
                      }
                    />
                  </List>
                </div>
              )}
              {state?.elsewhere && (
                <div className="iv-vstack par-new__found">
                  <StatusBanner tone="error" title={t('partner.new.elsewhere.title', locale)} wide>
                    {t('partner.new.elsewhere.body', locale)}
                  </StatusBanner>
                  <div className="iv-hstack">
                    <ButtonLink as={NextLink} variant="secondary" href="/aide">
                      {t('partner.new.elsewhere.contact', locale)}
                    </ButtonLink>
                    <ButtonLink as={NextLink} variant="tertiary" href="/clients">
                      {t('partner.new.elsewhere.back', locale)}
                    </ButtonLink>
                  </div>
                </div>
              )}
              {state?.error && (
                <StatusBanner tone="error" wide>
                  {saidFor(state.error, t('partner.journey.error', locale), locale)}
                </StatusBanner>
              )}

              <section
                className="iv-box iv-vstack par-new__client"
                aria-label={t('partner.new.client', locale)}
              >
                <Select
                  label={t('partner.new.civility', locale)}
                  name="civility"
                  value={civility}
                  onChange={(event) => setCivility(event.target.value)}
                  options={[
                    { value: 'M.', label: t('partner.new.civility.mr', locale) },
                    { value: 'Mme', label: t('partner.new.civility.mrs', locale) },
                  ]}
                  error={errorOf(state, 'civility', locale)}
                  locale={locale}
                />
                <TextField
                  label={t('partner.new.last_name', locale)}
                  name="lastName"
                  autoComplete="off"
                  value={lastName}
                  onChange={(event) => setLastName(event.target.value)}
                  error={errorOf(state, 'lastName', locale)}
                  locale={locale}
                />
                <TextField
                  label={t('partner.new.first_name', locale)}
                  name="firstNames"
                  autoComplete="off"
                  value={firstNames}
                  onChange={(event) => setFirstNames(event.target.value)}
                  error={errorOf(state, 'firstNames', locale)}
                  locale={locale}
                />
                <TextField
                  label={t('partner.new.email', locale)}
                  name="email"
                  type="email"
                  autoComplete="off"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  error={errorOf(state, 'email', locale)}
                  locale={locale}
                />
                <PhoneField
                  label={t('partner.new.phone', locale)}
                  name="mobilePhone"
                  autoComplete="off"
                  error={errorOf(state, 'mobilePhone', locale)}
                  locale={locale}
                />
                <Select
                  label={t('partner.new.referent', locale)}
                  name="referent"
                  value={referent}
                  onChange={(event) => setReferent(event.target.value)}
                  options={referents.map((r) => ({
                    value: r.id,
                    label:
                      r.id === me.id
                        ? say('partner.new.referent.me', locale, { name: r.name })
                        : r.name,
                  }))}
                  help={t('partner.new.referent.help', locale)}
                  error={errorOf(state, 'referentAdviserId', locale)}
                  locale={locale}
                />
                {mode === 'invite' && (
                  <>
                    <TextArea
                      label={t('partner.new.message', locale)}
                      name="message"
                      rows={9}
                      value={message ?? proposed}
                      onChange={setMessage}
                      help={t('partner.new.message.help', locale)}
                      error={errorOf(state, 'message', locale)}
                      locale={locale}
                    />
                    <Note icon="mail">{t('partner.new.invite.note', locale)}</Note>
                  </>
                )}
                <div className="iv-hstack par-new__go">
                  {mode === 'invite' ? (
                    <Button variant="primary" type="submit" icon="send" busy={busy}>
                      {t(back ? 'partner.new.invite.send.back' : 'partner.new.invite.send', locale)}
                    </Button>
                  ) : (
                    <Button variant="primary" type="submit" busy={busy}>
                      {t(back ? 'partner.new.start.back' : 'partner.new.start', locale)}
                    </Button>
                  )}
                </div>
              </section>
            </>
          )}
        </div>
      </JourneyShell>
    </form>
  )
}
