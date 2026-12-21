'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { saidFor } from '@1vest/portal/refusal'
import {
  Badge,
  FileRow,
  fill,
  type JourneyStep,
  KeyValue,
  RadioCard,
  RadioCards,
  StatusBanner,
  TextArea,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useActionState, useState } from 'react'
import {
  type AccountState,
  saveCompanyAccount,
  withdrawCompanyRib,
} from '../app/(parcours)/clients/[id]/societe/actions'
import type { CompanyAccount } from '../lib/company-core'
import { FUNDS_ORIGINS, FUNDS_TEXT_MAX, type FundsOrigin } from '../lib/company-terms'
import { CompanyPieceDrop } from './company-piece'
import { CompanyShell } from './company-shell'

const say = (key: MessageKey, locale: Locale, values: Record<string, string> = {}) =>
  fill(t(key, locale), values)

/** « au nom d’Étienne Rouvière »: the French article elides before a vowel. */
const VOWEL = /^[aeiouyhàâäéèêëîïôöûüœ]/i

/** « FR76 0000 … », an IBAN read in fours with no-break spaces. */
const ibanText = (iban: string) => iban.replace(/\s/g, '').replace(/(.{4})(?=.)/g, '$1\u00a0')

type Frame = {
  steps: JourneyStep[]
  railTitle: string
  title: string
  savedAt: string | null
  backHref: string
  update: { href: string; label: string; heading: ReactNode } | null
  /** A file sent or with 1vest (D2 v215 10 b): read only, said why. */
  closed?: { text: string; clientHref: string } | null
}

function accountError(
  state: AccountState,
  account: CompanyAccount,
  names: { company: string },
  locale: Locale,
): string | null {
  const error = state?.error
  if (!error) return null
  if (error === 'other_holder') {
    return say('partner.company.funds.error.other_holder', locale, {
      name: account.otherHolder ?? '',
      company: names.company,
    })
  }
  if (
    error === 'outside' ||
    error === 'closed' ||
    error === 'failed' ||
    error === 'unusable' ||
    error === 'origin'
  ) {
    return t(`partner.company.funds.error.${error}`, locale)
  }
  return saidFor(error, t('partner.company.funds.error.failed', locale), locale)
}

/**
 * PAR-22 step 5 « Origine des fonds et compte » (D2 v198 `PAR-22-societe-etats` 4), on the
 * company's file, which its subscriptions' order form takes up (#1245): where the money comes from
 * and its « Précisions » (dictated or typed), then the account, its RIB first, read then accepted
 * as read by « Continuer », or typed when nothing was read. The evidence of the origin stays each
 * subscription's (core keeps it per order outside an LP's file, #1176).
 */
export function CompanyAccountStep({
  clientId,
  companyId,
  fileId,
  frame,
  company,
  answers,
  rib,
  ribItemId,
  account,
  unusable,
  editable,
  originEditable,
  locale,
}: {
  clientId: string
  companyId: string
  fileId: string
  frame: Frame
  /** The company's name, as the register gives it. */
  company: string
  /** The origin of funds and its details the file keeps (`company-origin.ts`). */
  answers: { origin: FundsOrigin | null; explanation: string | null }
  /** The RIB filed on its item, if any. */
  rib: { name: string } | null
  /** The RIB's item, where a RIB is filed. */
  ribItemId: string | null
  account: CompanyAccount
  /** The RIB read gives no IBAN `core` accepts (`ribUnusable`): removed, then another dropped. */
  unusable: boolean
  editable: boolean
  /** The file takes the origin (`file.fill`), 1vest's decision on the account aside. */
  originEditable: boolean
  locale: Locale
}) {
  const router = useRouter()
  const [state, save, saving] = useActionState<AccountState, FormData>(saveCompanyAccount, null)
  const [removeFailed, setRemoveFailed] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [origin, setOrigin] = useState<FundsOrigin | null>(answers.origin)
  const error = accountError(state, account, { company }, locale)
  // Pièce d'abord (D2 v215 9): the adviser never types an IBAN; a RIB read with no valid IBAN,
  // or not read at all, is « Illisible », to replace.
  const unreadable = editable && Boolean(rib) && (unusable || account.mode === 'unread')
  const otherHolder = Boolean(account.documentId && account.otherHolder)
  const blocked =
    Boolean(account.documentId && (account.otherHolder || account.outside)) || unreadable
  const remove = async () => {
    setRemoving(true)
    setRemoveFailed(false)
    const answer = await withdrawCompanyRib({ clientId, companyId }).catch(() => ({ ok: false }))
    setRemoving(false)
    if (!answer.ok) setRemoveFailed(true)
    router.refresh()
  }
  const holder = account.accountHolder ?? account.proposed?.accountHolder ?? null
  const iban = account.iban ?? account.proposed?.iban ?? null
  const ribLine = unreadable
    ? t('partner.company.edit.rib.unreadable', locale)
    : otherHolder && iban
      ? say('partner.company.edit.rib.other', locale, { iban: ibanText(iban) })
      : account.mode === 'read'
        ? t(
            account.otherHolder
              ? 'partner.company.funds.rib.read.plain'
              : 'partner.company.funds.rib.read',
            locale,
          )
        : t('partner.company.funds.rib.unread', locale)
  return (
    <form action={save}>
      <input type="hidden" name="clientId" value={clientId} />
      <input type="hidden" name="companyId" value={companyId} />
      {frame.update && <input type="hidden" name="retour" value={frame.update.href} />}
      <CompanyShell
        steps={frame.steps}
        railTitle={frame.railTitle}
        title={frame.title}
        savedAt={frame.savedAt}
        fields={null}
        back={{ label: t('partner.company.back', locale), href: frame.backHref }}
        closed={frame.closed ?? null}
        next={{
          label: t('partner.company.continue', locale),
          type: 'submit',
          busy: saving || removing,
          disabled: blocked,
          describedBy: blocked ? 'company-account-blocked' : undefined,
        }}
        update={frame.update}
        locale={locale}
      >
        <div className="iv-vstack par-company__main">
          <p className="iv-t-body iv-muted">{t('partner.company.funds.lead', locale)}</p>
          {error && (
            <StatusBanner tone="error" wide>
              {error}
            </StatusBanner>
          )}
          {!editable && !frame.closed && (
            <StatusBanner tone="info" wide>
              {t('partner.company.funds.readonly', locale)}
            </StatusBanner>
          )}
          <RadioCards legend={t('partner.company.funds.origin', locale)} row>
            {FUNDS_ORIGINS.map((o) => (
              <RadioCard
                key={o}
                name="origin"
                value={o}
                label={t(`partner.company.funds.origin.${o}`, locale)}
                checked={origin === o}
                disabled={!originEditable}
                onChange={() => setOrigin(o)}
              />
            ))}
          </RadioCards>
          <TextArea
            name="explanation"
            label={t('partner.company.funds.explanation', locale)}
            defaultValue={answers.explanation ?? ''}
            help={t('partner.company.funds.explanation.help', locale)}
            error={
              state?.fields?.explanation
                ? t('partner.company.funds.explanation.too_long', locale)
                : undefined
            }
            keepHelp
            maxLength={FUNDS_TEXT_MAX}
            readOnly={!originEditable}
            rows={3}
            locale={locale}
          />
          <div className="iv-vstack par-company__piece">
            <p className="iv-field__label">{t('partner.company.funds.rib', locale)}</p>
            {rib ? (
              <div className="iv-hstack">
                <FileRow
                  name={rib.name}
                  state={blocked ? 'error' : 'ok'}
                  message={ribLine}
                  onRemove={editable && !removing && !blocked ? () => void remove() : undefined}
                  removeLabel={say('partner.company.funds.rib.remove', locale, { name: rib.name })}
                  onReplace={editable && !removing && blocked ? () => void remove() : undefined}
                  replaceLabel={t('partner.company.edit.rib.replace', locale)}
                  locale={locale}
                />
                {(unreadable || otherHolder) && (
                  <Badge tone={unreadable ? 'error' : 'warning'}>
                    {t(
                      unreadable
                        ? 'partner.company.edit.rib.badge.unreadable'
                        : 'partner.company.edit.rib.badge.other',
                      locale,
                    )}
                  </Badge>
                )}
              </div>
            ) : editable && ribItemId ? (
              <>
                <CompanyPieceDrop
                  clientId={clientId}
                  companyId={companyId}
                  fileId={fileId}
                  itemId={ribItemId}
                  step="funds"
                  title={t('partner.company.funds.rib.drop', locale)}
                  hint={t('partner.company.funds.rib.hint', locale)}
                  reading={t('partner.company.funds.rib.reading', locale)}
                  locale={locale}
                />
                <p className="iv-t-footnote iv-muted">
                  {t('partner.company.funds.rib.none', locale)}
                </p>
              </>
            ) : null}
            {removeFailed && (
              <StatusBanner tone="error" wide>
                {t('partner.company.funds.error.remove', locale)}
              </StatusBanner>
            )}
          </div>
          {blocked && (
            <StatusBanner tone={account.otherHolder ? 'warning' : 'error'} wide>
              {account.otherHolder
                ? say(
                    VOWEL.test(account.otherHolder)
                      ? 'partner.company.edit.rib.other.banner.vowel'
                      : 'partner.company.edit.rib.other.banner',
                    locale,
                    { name: account.otherHolder, company },
                  )
                : account.outside
                  ? t('partner.company.funds.error.outside', locale)
                  : t('partner.company.edit.rib.unreadable.banner', locale)}
            </StatusBanner>
          )}
          {blocked && (
            <p className="iv-t-footnote iv-muted" id="company-account-blocked">
              {t('partner.company.edit.rib.held', locale)}
            </p>
          )}
          {rib && iban && !unreadable ? (
            <KeyValue
              items={[
                {
                  label: t('partner.company.funds.iban', locale),
                  value: say(
                    account.fictitious
                      ? 'partner.company.funds.iban.value'
                      : 'partner.company.funds.iban.value.real',
                    locale,
                    { iban: ibanText(iban), holder: holder ?? company },
                  ),
                },
              ]}
            />
          ) : null}
        </div>
      </CompanyShell>
    </form>
  )
}
