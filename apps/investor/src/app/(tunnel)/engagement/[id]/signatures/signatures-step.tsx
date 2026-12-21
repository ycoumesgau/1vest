'use client'

import type { Locale } from '@1vest/i18n'
import type { FaceIdSigning } from '@1vest/portal/native/face-id'
import {
  ButtonLink,
  ContactCard,
  DocumentRow,
  PageColumns,
  PhaseBar,
  type Phases,
  SignatureBlock,
  type Signer,
  StatusBanner,
  WhoActs,
  type WhoActsProps,
} from '@1vest/ui'
import NextLink from 'next/link'
import type { ReactNode } from 'react'
import { Journey } from '@/components/journey'
import { Signature, type SignatureTexts, type ToRead } from '@/components/signature'
import { downloadUrl } from '@/lib/download'
import type { Done } from './actions'
import '../../../tunnel.css'

/** The texts of the step's frame, already in the reader's language. */
export type StepTexts = {
  title: string
  signTitle: string
  helpTitle: string
  helpBody: string
  risk: string
  later: string
  mobile: string
  handoverTitle: string
  handoverBody: string
  close: string
}

/**
 * What the aside says when the reader does not sign here and now: phase 4 not open yet (the
 * commitment to complete), a signatory already signed or not one, or phase 5 (the signed form).
 */
export type Still = {
  /**
   * « Les signatures s'ouvrent une fois l'engagement complet. », its count and its way; or the
   * reader's own signature held, said before any gesture (#897), with no way from here.
   */
  locked?: {
    title: string
    body: string
    /**
     * `warning`: the signatures suspended by a restricted file (D1 (suite) v11); `error`: the
     * entity file 1vest refused (D1 suite v23 `SignaturesEntiteRefuse`, #1009).
     */
    tone?: 'warning' | 'error'
    action?: { label: string; href: string; primary?: boolean }
  }
  /** « Bulletin signé sur papier, reçu et déposé par 1vest le … » under the list. */
  paper?: string
  /** « Engagement confirmé », the amount and the entity, and the way to the portfolio (v269, v286). */
  done?: { title: string; body: string; action: { label: string; href: string } }
  /** The signatories could not be read: said in place of an empty list. */
  unavailable?: string
  /** The signed form, once the last signature is given. */
  signed?: { title: string; meta: string; documentId: string }
  note?: ReactNode
}

/** The signature asked of the reader, read before signing (INV-54's block, D1 v269). */
export type Signing = {
  docs: ToRead[] | null
  mask: string
  read: (category: string, version: string, page: number, done: boolean) => Promise<Done>
  request: () => Promise<Done & { to?: string }>
  sign: (code: string) => Promise<Done>
  formHref: string
  /** Where the signature leads: this page again, read in its signed state. */
  next: string
  texts: SignatureTexts
  faceId?: FaceIdSigning
}

/**
 * INV-68 « Récapitulatif et signatures » (D1 v269 `SignaturesEntite` and its states): the
 * commitment and the entity's file as they will be signed, on the left; on the right, the
 * signatories with the rule, and the reader's own reading and signature when it is theirs to
 * give. Each signatory signs on their own device; the page is read again after a signature.
 */
export function SignaturesStep({
  phases,
  at,
  who,
  lead,
  summary,
  signers,
  rule,
  signing,
  still,
  contact,
  saved,
  texts,
  locale,
}: {
  phases: Phases
  at: number
  who: Pick<WhoActsProps, 'who' | 'children' | 'since' | 'link'> | null
  /** The sentence under the title. */
  lead: string
  /** « L'engagement » and « Le dossier de l'entité ». */
  summary: ReactNode
  signers: Signer[]
  rule: string | null
  signing: Signing | null
  still: Still
  contact?: Parameters<typeof ContactCard>[0]['contact']
  saved?: string
  texts: StepTexts
  locale: Locale
}) {
  const bar = (
    <>
      <PhaseBar phases={phases} at={at} linkAs={NextLink} locale={locale} />
      {who && <WhoActs {...who} band locale={locale} />}
    </>
  )
  const help = (
    <section className="iv-box inv-stack inv-gap8" aria-labelledby="h-aide">
      <h2 className="iv-t-headline" id="h-aide">
        {texts.helpTitle}
      </h2>
      <p className="iv-t-footnote">{texts.helpBody}</p>
      <ContactCard contact={contact} plain locale={locale} />
    </section>
  )
  const page = (block: ReactNode) => (
    <div className="inv-tunnel inv-stack inv-gap24">
      <p className="iv-t-subhead inv-flat">{lead}</p>
      <PageColumns
        main={<div className="inv-stack inv-gap16">{summary}</div>}
        side={
          <div className="inv-stack inv-gap16">
            {block}
            {help}
          </div>
        }
        stay
      />
      <p className="iv-t-caption iv-muted inv-tunnel-risk">{texts.risk}</p>
    </div>
  )
  const journey = {
    railTitle: '',
    railLabel: '',
    later: texts.later,
    mobile: texts.mobile,
    next: '',
    handoverTitle: texts.handoverTitle,
    handoverBody: texts.handoverBody,
    close: texts.close,
  }

  if (signing)
    return (
      <Signature
        phases={bar}
        layout={({ block }) =>
          page(
            <>
              {/* The signatories unread: said in the signing layout too, not an empty list. */}
              {still.unavailable && (
                <StatusBanner tone="warning" wide locale={locale}>
                  {still.unavailable}
                </StatusBanner>
              )}
              {block}
            </>,
          )
        }
        signers={signers}
        rule={rule ?? undefined}
        summary={null}
        signSummary={[]}
        docs={signing.docs}
        read={signing.read}
        formHref={signing.formHref}
        request={signing.request}
        sign={signing.sign}
        next={signing.next}
        mask={signing.mask}
        texts={{ ...signing.texts, title: texts.title, signTitle: texts.signTitle }}
        journey={journey}
        locale={locale}
        saved={saved}
        faceId={signing.faceId}
      />
    )

  const download = async (documentId: string) => {
    const url = await downloadUrl(documentId)
    if (url) window.open(url, '_blank', 'noopener')
  }
  return (
    <Journey phases={bar} title={texts.title} saved={saved} texts={journey} locale={locale}>
      {page(
        <>
          {still.unavailable && (
            <StatusBanner tone="warning" wide locale={locale}>
              {still.unavailable}
            </StatusBanner>
          )}
          {still.done && (
            <StatusBanner
              tone="success"
              title={still.done.title}
              wide
              actions={
                <ButtonLink
                  variant="secondary"
                  size="sm"
                  href={still.done.action.href}
                  as={NextLink}
                >
                  {still.done.action.label}
                </ButtonLink>
              }
              locale={locale}
            >
              {still.done.body}
            </StatusBanner>
          )}
          <SignatureBlock
            id="h-sign"
            title={texts.signTitle}
            rule={rule ?? undefined}
            signers={signers}
            // The held signatures' banner and the paper form's line sit in the card, under the
            // list (D1 (suite) v11 `SignaturesEntiteEtats`).
            suspended={
              still.locked && (
                <StatusBanner
                  title={still.locked.title}
                  icon={still.locked.tone === 'error' ? 'info' : 'lock'}
                  tone={still.locked.tone}
                  wide
                  role="status"
                  actions={
                    still.locked.action && (
                      <ButtonLink
                        variant={still.locked.action.primary ? 'primary' : 'secondary'}
                        size="sm"
                        href={still.locked.action.href}
                        as={NextLink}
                      >
                        {still.locked.action.label}
                      </ButtonLink>
                    )
                  }
                  locale={locale}
                >
                  {still.locked.body}
                </StatusBanner>
              )
            }
            note={still.paper}
            locale={locale}
          />
          {still.signed && (
            <ul className="iv-list">
              <DocumentRow
                title={still.signed.title}
                type="PDF"
                meta={still.signed.meta}
                onDownload={() => void download(still.signed?.documentId ?? '')}
                locale={locale}
              />
            </ul>
          )}
          {still.note && <p className="iv-t-caption iv-muted inv-flat">{still.note}</p>}
        </>,
      )}
    </Journey>
  )
}
