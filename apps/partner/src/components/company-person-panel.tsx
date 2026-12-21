'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import {
  Button,
  Check,
  DateField,
  Dialog,
  FileDrop,
  FileRow,
  fill,
  KeyValue,
  Mark,
  RadioCard,
  RadioCards,
  StatusBanner,
  TextField,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import {
  addCompanyPerson,
  type Edited,
  fileCompanyNewPiece,
  saveCompanyCard,
  withdrawCompanyNewPiece,
} from '../app/(parcours)/clients/[id]/societe/edit-actions'
import type { CompanyPeople, NewPieceRead } from '../lib/company-core'
import { dayFromText, textFromDay } from '../lib/company-edit'
import { percentOf } from '../lib/company-graph'
import { ACCEPTED_DOCUMENTS, MAX_DOCUMENT_BYTES } from '../lib/upload'
import { prepareFileDocument } from '../lib/upload-actions'
import { sendToCore } from './send-to-core'

export type PersonPanelOpen = { kind: 'add' } | { kind: 'edit'; personId: string }

const say = (key: MessageKey, locale: Locale, values: Record<string, string> = {}) =>
  fill(t(key, locale), values)

const ERROR: Record<string, MessageKey> = {
  firstNames: 'inv.ed.error.first_names',
  lastName: 'inv.ed.error.last_name',
  birthDate: 'partner.company.edit.person.error.birth',
  roles: 'partner.company.edit.person.error.roles',
}

/**
 * Step 3's window on a person (D2 v215 `PAR-22-societe-saisie` 5 and 6). « Modifier » on a
 * client's card: what comes from his own file (his piece, his answer on a public function) is read
 * only here, the function is typed; the register's and the graph's roles are read, never ticked.
 * « Ajouter une personne »: a person who is not a client, her roles, and her piece dropped now
 * (read, its fields to check) or left to the legal representative, who gives it in confirming.
 */
export function CompanyPersonPanel({
  open,
  onClose,
  clientId,
  companyId,
  fileId,
  people,
  clientPersonId,
  clientFacts,
  representative,
  locale,
}: {
  open: PersonPanelOpen
  onClose: () => void
  clientId: string
  companyId: string
  fileId: string
  people: CompanyPeople
  clientPersonId: string | null
  clientFacts: { id: string; pep: string; update: string }
  representative: string
  locale: Locale
}) {
  const router = useRouter()
  const person = open.kind === 'edit' ? people.persons.find((p) => p.id === open.personId) : null
  const added = Boolean(person?.added)
  const isClient = person !== null && person !== undefined && person.id === clientPersonId
  const [firstNames, setFirstNames] = useState(person?.firstNames ?? '')
  const [lastName, setLastName] = useState(person?.lastName ?? '')
  const [fn, setFn] = useState(person?.entityFunction ?? '')
  const [birth, setBirth] = useState(textFromDay(person?.identity?.birthDate))
  const [signatory, setSignatory] = useState(Boolean(person?.signatory))
  const [control, setControl] = useState(Boolean(person?.owner && !person.owner.proposed))
  const [later, setLater] = useState<'now' | 'representative'>('now')
  const [piece, setPiece] = useState<{
    id: string
    name: string
    read: NewPieceRead | null
  } | null>(null)
  const [going, setGoing] = useState<{ name: string; progress: number; reading: boolean } | null>(
    null,
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState<string | null>(null)
  const [busy, start] = useTransition()
  const name = `${firstNames} ${lastName}`.trim()

  // What the graph gives her (« calculé d'après le graphe (10 %) »), by her names.
  const owner = person?.owner ?? null
  const share = owner?.shareBp ?? null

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
    const filed = await fileCompanyNewPiece(clientId, companyId, uploaded)
    setGoing(null)
    if (!filed.ok) {
      setFailed(t('partner.company.piece.error.content', locale))
      return
    }
    setPiece({ id: filed.id, name: chosen.name, read: filed.read })
    // Read: the names and the birth proposed where nothing was typed (« Lu automatiquement »).
    if (filed.read) {
      if (!firstNames && filed.read.firstNames) setFirstNames(filed.read.firstNames)
      if (!lastName && filed.read.lastName) setLastName(filed.read.lastName)
      if (!birth && filed.read.birthDate) setBirth(textFromDay(filed.read.birthDate))
    }
  }

  const replace = () => {
    if (piece) void withdrawCompanyNewPiece(clientId, companyId, piece.id)
    setPiece(null)
  }

  const close = () => {
    // A piece dropped for a card never saved is taken back.
    if (open.kind === 'add' && piece) void withdrawCompanyNewPiece(clientId, companyId, piece.id)
    onClose()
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
    const errs: Record<string, string> = {}
    const birthDate = birth.trim() ? dayFromText(birth) : null
    if (birth.trim() && !birthDate) errs.birthDate = 'invalid'
    if (open.kind === 'add') {
      if (!firstNames.trim()) errs.firstNames = 'required'
      if (!lastName.trim()) errs.lastName = 'required'
      if (!signatory && !control) errs.roles = 'required'
    }
    setErrors(errs)
    if (Object.keys(errs).length > 0) return
    setFailed(null)
    start(async () => {
      if (open.kind === 'edit') {
        const body: Record<string, unknown> = { entityFunction: fn.trim() || null }
        // A person the adviser added keeps her roles the adviser's; any other's are read.
        if (added) {
          body.roles = { representative: false, signatory, owner: control }
          if (birthDate) body.birthDate = birthDate
        }
        return done(await saveCompanyCard(clientId, companyId, open.personId, body))
      }
      const r = piece?.read
      const read = r
        ? (['birthDate', 'birthPlace', 'nationality'] as const).filter((k) =>
            k === 'birthDate' ? r.birthDate !== null && birthDate === r.birthDate : r[k] !== null,
          )
        : []
      return done(
        await addCompanyPerson(clientId, companyId, {
          roles: { signatory, owner: control },
          firstNames: firstNames.trim(),
          lastName: lastName.trim(),
          entityFunction: fn.trim() || null,
          ...(birthDate ? { birthDate } : {}),
          ...(r?.birthPlace ? { birthPlace: r.birthPlace } : {}),
          ...(r?.nationality ? { nationalities: [r.nationality] } : {}),
          ...(later === 'now' && piece
            ? {
                piece: {
                  documentId: piece.id,
                  ...(r?.type ? { type: r.type } : {}),
                  ...(r?.number ? { number: r.number } : {}),
                  ...(r?.expiresOn ? { expiresOn: r.expiresOn } : {}),
                  read,
                },
              }
            : {}),
        }),
      )
    })
  }

  const err = (k: string) =>
    errors[k] ? t(ERROR[k] ?? 'partner.company.edit.panel.invalid', locale) : undefined
  const officeMark =
    person?.office && !person.entityFunction ? (
      <Mark icon="document" text={t('partner.company.edit.person.fn.register', locale)} />
    ) : undefined

  return (
    <Dialog
      open
      onClose={close}
      title={
        open.kind === 'add'
          ? t('partner.company.edit.person.add', locale)
          : say('partner.company.edit.person.edit', locale, { name })
      }
      wide
      actions={
        <>
          <Button variant="secondary" onClick={close}>
            {t('inv.ed.panel.cancel', locale)}
          </Button>
          <Button onClick={submit} busy={busy}>
            {t(
              open.kind === 'add'
                ? 'partner.company.edit.person.add.submit'
                : 'partner.company.edit.person.save',
              locale,
            )}
          </Button>
        </>
      }
      locale={locale}
    >
      <div className="iv-vstack par-company__panel">
        {open.kind === 'add' && (
          <>
            <TextField
              label={t('inv.ed.panel.first_names', locale)}
              value={firstNames}
              onChange={(e) => setFirstNames(e.target.value)}
              error={err('firstNames')}
            />
            <TextField
              label={t('inv.ed.panel.last_name', locale)}
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              error={err('lastName')}
            />
          </>
        )}
        <TextField
          label={t('partner.company.edit.person.fn', locale)}
          value={fn}
          placeholder={person?.office ?? undefined}
          onChange={(e) => setFn(e.target.value)}
          help={officeMark}
        />
        {(open.kind === 'add' || added) && (
          <DateField
            label={t('partner.company.edit.person.birth', locale)}
            value={birth}
            onChange={(e) => setBirth(e.target.value)}
            error={err('birthDate')}
            locale={locale}
          />
        )}
        <fieldset className="iv-vstack iv-fieldset">
          <legend className="iv-field__label">
            {t('partner.company.edit.person.roles', locale)}
          </legend>
          {person?.representative && (
            <p className="iv-t-body">
              {t('partner.company.edit.person.role.representative', locale)}
            </p>
          )}
          <Check
            label={t('partner.company.edit.person.role.signatory', locale)}
            checked={signatory}
            disabled={open.kind === 'edit' && !added}
            description={
              open.kind === 'edit' && !added
                ? t('partner.company.edit.person.role.signatory.register', locale)
                : undefined
            }
            onChange={(e) => setSignatory(e.target.checked)}
          />
          {(open.kind === 'add' || added || owner) && (
            <p className="iv-t-footnote iv-muted">
              {share === null
                ? t('partner.company.edit.person.role.owner', locale)
                : say('partner.company.edit.person.role.owner.share', locale, {
                    share: percentOf(share, locale),
                  })}
            </p>
          )}
          {(open.kind === 'add' || added) && (
            <Check
              label={t('inv.ed.panel.type.controls', locale)}
              checked={control}
              onChange={(e) => setControl(e.target.checked)}
            />
          )}
          {errors.roles && (
            <p className="iv-field__error" role="alert">
              {err('roles')}
            </p>
          )}
        </fieldset>
        {isClient && (
          <>
            <KeyValue
              items={[
                {
                  label: t('partner.company.people.id', locale),
                  value: (
                    <span className="iv-vstack">
                      <Mark
                        icon="lock"
                        text={t('partner.company.edit.person.from_client', locale)}
                      />
                      <span>{clientFacts.id}</span>
                    </span>
                  ),
                },
                {
                  label: t('partner.company.people.pep', locale),
                  value: (
                    <span className="iv-vstack">
                      <Mark icon="lock" text={t('partner.company.edit.person.answered', locale)} />
                      <span>{clientFacts.pep}</span>
                    </span>
                  ),
                },
              ]}
            />
            <StatusBanner tone="info" wide>
              {t('partner.company.edit.person.locked', locale)}{' '}
              <NextLink className="iv-link" href={`/clients/${clientId}/dossier`}>
                {clientFacts.update}
              </NextLink>
              {t('partner.company.edit.person.locked.end', locale)}
            </StatusBanner>
          </>
        )}
        {open.kind === 'add' && (
          <div className="iv-vstack">
            <p className="iv-field__label">{t('partner.company.people.id', locale)}</p>
            {piece ? (
              <FileRow
                name={piece.name}
                state="ok"
                message={t(
                  piece.read
                    ? 'partner.company.edit.person.piece.read'
                    : 'partner.company.edit.person.piece.unread',
                  locale,
                )}
                onReplace={replace}
                replaceLabel={say('partner.company.edit.person.piece.replace', locale, {
                  name: piece.name,
                })}
                locale={locale}
              />
            ) : going ? (
              <FileRow
                name={going.name}
                state={going.reading ? 'reading' : 'sending'}
                progress={going.progress}
                message={going.reading ? t('partner.company.piece.reading', locale) : undefined}
                locale={locale}
              />
            ) : (
              later === 'now' && (
                <FileDrop
                  title={say('partner.company.edit.person.piece.drop', locale, {
                    name: name || t('partner.company.edit.person.piece.this', locale),
                  })}
                  overTitle={t('partner.company.piece.over', locale)}
                  hint={t('partner.company.edit.person.piece.hint', locale)}
                  accept={ACCEPTED_DOCUMENTS.join(',')}
                  maxBytes={MAX_DOCUMENT_BYTES}
                  onFiles={(files) => void drop(files)}
                  locale={locale}
                />
              )
            )}
            {piece?.read && (
              <div className="iv-vstack">
                {piece.read.number && (
                  <TextField
                    label={t('partner.company.edit.person.piece.number', locale)}
                    value={piece.read.number}
                    readOnly
                    help={
                      <Mark
                        icon="document"
                        text={t('partner.company.edit.person.piece.mark', locale)}
                      />
                    }
                  />
                )}
                {piece.read.expiresOn && (
                  <TextField
                    label={t('partner.company.edit.person.piece.valid', locale)}
                    value={textFromDay(piece.read.expiresOn)}
                    readOnly
                    help={
                      <Mark
                        icon="document"
                        text={t('partner.company.edit.person.piece.mark', locale)}
                      />
                    }
                  />
                )}
              </div>
            )}
            {!piece && (
              <RadioCards legend={t('partner.company.edit.person.piece.without', locale)}>
                <RadioCard
                  name="piece-later"
                  value="now"
                  checked={later === 'now'}
                  onChange={() => setLater('now')}
                  label={t('partner.company.edit.person.piece.now', locale)}
                />
                <RadioCard
                  name="piece-later"
                  value="representative"
                  checked={later === 'representative'}
                  onChange={() => setLater('representative')}
                  label={say('partner.company.edit.person.piece.rep', locale, {
                    name: representative,
                  })}
                  description={t('partner.company.edit.person.piece.rep.desc', locale)}
                />
              </RadioCards>
            )}
            <p className="iv-t-footnote iv-muted">
              {say('partner.company.edit.person.note', locale, {
                name: name || t('partner.company.edit.person.piece.this', locale),
                rep: representative,
              })}
            </p>
          </div>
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
