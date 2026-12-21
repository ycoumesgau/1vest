'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import {
  Button,
  Check,
  Dialog,
  FileDrop,
  FileRow,
  fill,
  RadioCard,
  RadioCards,
  Select,
  StatusBanner,
  TextField,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import {
  fileCompanyDelegation,
  saveCompanyRule,
} from '../app/(parcours)/clients/[id]/societe/edit-actions'
import type { CompanyPeople } from '../lib/company-core'
import { ACCEPTED_DOCUMENTS, MAX_DOCUMENT_BYTES } from '../lib/upload'
import { prepareFileDocument } from '../lib/upload-actions'
import { sendToCore } from './send-to-core'

const say = (key: MessageKey, locale: Locale, values: Record<string, string> = {}) =>
  fill(t(key, locale), values)

/**
 * « Règle de signature » (D2 v215 `PAR-22-societe-saisie` 8): one signatory alone, or two
 * together among the people marked « Signataire », then what provides it: an article of the
 * articles filed at step 2, or a delegation of powers dropped here. Chosen without its proof, the
 * rule is « Saisi par vous » and step 6 counts « Preuve de la règle de signature » as left.
 */
export function CompanyRulePanel({
  onClose,
  clientId,
  companyId,
  fileId,
  people,
  articles,
  locale,
}: {
  onClose: () => void
  clientId: string
  companyId: string
  fileId: string
  people: CompanyPeople
  articles: { id: string; title: string } | null
  locale: Locale
}) {
  const router = useRouter()
  const signatories = people.persons.filter((p) => p.signatory)
  const rule = people.rule
  const [kind, setKind] = useState<'one_of_n' | 'two_of_n'>(
    rule.kind === 'two_of_n' ? 'two_of_n' : 'one_of_n',
  )
  const [chosen, setChosen] = useState<string[]>(
    rule.people && rule.people.length > 0
      ? rule.people
      : signatories.filter((p) => p.representative).map((p) => p.id),
  )
  const [proof, setProof] = useState<'clause' | 'delegation' | null>(
    // `core` keeps a clause as « article 12 » with the articles; a delegation, its piece alone.
    rule.reference ? 'clause' : rule.document ? 'delegation' : null,
  )
  const [article, setArticle] = useState(rule.reference?.replace(/^article\s+/i, '') ?? '')
  const [delegation, setDelegation] = useState<{ id: string; name: string } | null>(null)
  const [going, setGoing] = useState<{ name: string; progress: number } | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, start] = useTransition()
  const nameOf = (id: string) => {
    const p = people.persons.find((q) => q.id === id)
    if (!p) return ''
    const fn = p.entityFunction ?? p.office
    return `${p.firstNames} ${p.lastName}${fn ? `, ${fn.toLocaleLowerCase(locale)}` : ''}`
  }

  const drop = async (files: File[]) => {
    const file = files[0]
    if (!file) return
    setFailed(null)
    setGoing({ name: file.name, progress: 0 })
    const uploaded = await sendToCore(
      file,
      { holderId: companyId, investorFileId: fileId },
      prepareFileDocument,
      { current: null },
      { progress: (pct) => setGoing({ name: file.name, progress: pct }) },
    )
    if ('error' in uploaded) {
      setGoing(null)
      setFailed(t('partner.company.piece.error.upload', locale))
      return
    }
    const filed = await fileCompanyDelegation(clientId, companyId, uploaded)
    setGoing(null)
    if (!filed.ok) {
      setFailed(t('partner.company.piece.error.content', locale))
      return
    }
    setDelegation({ id: filed.id, name: file.name })
  }

  const submit = () => {
    const people = kind === 'two_of_n' ? chosen : chosen.slice(0, 1)
    if (kind === 'two_of_n' ? people.length < 2 : people.length !== 1) {
      setError(t(`partner.company.edit.rule.error.${kind}`, locale))
      return
    }
    setError(null)
    const given =
      proof === 'clause' && articles && article.trim()
        ? { kind: 'clause' as const, documentId: articles.id, article: article.trim() }
        : proof === 'delegation' && delegation
          ? { kind: 'delegation' as const, documentId: delegation.id }
          : null
    start(async () => {
      const answer = await saveCompanyRule(clientId, companyId, { kind, people, proof: given })
      if (answer.ok) {
        router.refresh()
        onClose()
        return
      }
      setFailed(
        answer.fields?.people === 'not_signatory'
          ? t('partner.company.edit.rule.error.not_signatory', locale)
          : t('partner.company.edit.panel.failed', locale),
      )
    })
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('partner.company.edit.rule.title', locale)}
      wide
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('inv.ed.panel.cancel', locale)}
          </Button>
          <Button onClick={submit} busy={busy}>
            {t('partner.company.edit.rule.save', locale)}
          </Button>
        </>
      }
      locale={locale}
    >
      <div className="iv-vstack par-company__panel">
        <RadioCards
          legend={t('partner.company.edit.rule.title', locale)}
          error={error ?? undefined}
        >
          <RadioCard
            name="rule"
            value="one_of_n"
            checked={kind === 'one_of_n'}
            onChange={() => setKind('one_of_n')}
            label={t('partner.company.edit.rule.one', locale)}
            description={t('partner.company.edit.rule.one.desc', locale)}
          />
          <RadioCard
            name="rule"
            value="two_of_n"
            checked={kind === 'two_of_n'}
            onChange={() => setKind('two_of_n')}
            label={t('partner.company.edit.rule.two', locale)}
            description={t('partner.company.edit.rule.two.desc', locale)}
          />
        </RadioCards>
        {kind === 'one_of_n' ? (
          <Select
            label={t('partner.company.edit.rule.who.one', locale)}
            value={chosen[0] ?? ''}
            onChange={(e) => setChosen([e.target.value])}
            options={signatories.map((p) => ({ value: p.id, label: nameOf(p.id) }))}
            locale={locale}
          />
        ) : (
          <fieldset className="iv-vstack iv-fieldset">
            <legend className="iv-field__label">
              {t('partner.company.edit.rule.who.two', locale)}
            </legend>
            {signatories.map((p) => (
              <Check
                key={p.id}
                label={nameOf(p.id)}
                checked={chosen.includes(p.id)}
                onChange={(e) =>
                  setChosen((c) => (e.target.checked ? [...c, p.id] : c.filter((x) => x !== p.id)))
                }
              />
            ))}
            {signatories.length < 2 && (
              <p className="iv-t-footnote iv-muted">
                {t('partner.company.edit.rule.two.few', locale)}
              </p>
            )}
          </fieldset>
        )}
        <RadioCards legend={t('partner.company.edit.rule.proof', locale)}>
          <RadioCard
            name="proof"
            value="clause"
            checked={proof === 'clause'}
            disabled={!articles}
            onChange={() => setProof('clause')}
            label={t('partner.company.edit.rule.clause', locale)}
            description={t(
              articles
                ? 'partner.company.edit.rule.clause.desc'
                : 'partner.company.edit.rule.clause.none',
              locale,
            )}
          />
          <RadioCard
            name="proof"
            value="delegation"
            checked={proof === 'delegation'}
            onChange={() => setProof('delegation')}
            label={t('partner.company.edit.rule.delegation', locale)}
            description={t('partner.company.edit.rule.delegation.desc', locale)}
          />
        </RadioCards>
        {proof === 'clause' && articles && (
          <TextField
            label={say('partner.company.edit.rule.article', locale, { title: articles.title })}
            value={article}
            onChange={(e) => setArticle(e.target.value)}
          />
        )}
        {proof === 'delegation' &&
          (delegation ? (
            <FileRow
              name={delegation.name}
              state="filed"
              message={t('partner.company.edit.rule.delegation.filed', locale)}
              onRemove={() => setDelegation(null)}
              locale={locale}
            />
          ) : going ? (
            <FileRow name={going.name} state="sending" progress={going.progress} locale={locale} />
          ) : (
            <FileDrop
              title={t('partner.company.edit.rule.delegation.drop', locale)}
              overTitle={t('partner.company.piece.over', locale)}
              hint={t('partner.company.piece.hint', locale)}
              accept={ACCEPTED_DOCUMENTS.join(',')}
              maxBytes={MAX_DOCUMENT_BYTES}
              onFiles={(files) => void drop(files)}
              locale={locale}
            />
          ))}
        <p className="iv-t-footnote iv-muted">{t('partner.company.edit.rule.note', locale)}</p>
        {failed && (
          <StatusBanner tone="error" wide>
            {failed}
          </StatusBanner>
        )}
      </div>
    </Dialog>
  )
}
