import { signingDevice } from '@1vest/portal/native/server'
import { KeyValue } from '@1vest/ui'
import { notFound, redirect } from 'next/navigation'
import { Signature } from '@/components/signature'
import { onEachBiometric } from '@/lib/biometric'
import { statusName } from '@/lib/entity-tax'
import { readEntityTax, readTaxForm } from '@/lib/entity-tax-read'
import { askChallenge } from '@/lib/face-id-actions'
import { dossierPath, type FileKey } from '@/lib/file-key'
import { journeyTexts } from '@/lib/journey'
import { sayer } from '@/lib/text'
import { readForm, requestTaxCode, signTax, signTaxWithFaceId } from '../actions'

/**
 * INV-65's form signed by the legal representative (D1 (suite) v31 21 e: « Lire et signer », then
 * INV-68's `SignatureLecteur` and `SignatureCode`): the form read to its last page, then signed by
 * the code sent to her account's address, or by Face ID in the app. Only she, while the form waits
 * for her: anyone else goes back to the section.
 */
export async function SignerView({ id, entity }: { id: FileKey; entity: string }) {
  const section = `${dossierPath(id)}/fiscalite`
  const view = await readEntityTax(id)
  if (!view) notFound()
  if (!view.can.sign) redirect(section)
  // The form unread (`core` refusing or failing it): the block says the documents are unavailable.
  const [form, phone] = await Promise.all([readTaxForm(id), signingDevice()])
  const x = await sayer()
  const pages = form?.pages ?? 1
  const title = x.say('inv.et.form.name')
  const status = view.taxStatus ? statusName(view.taxStatus, x) : ''
  return (
    <Signature
      summary={
        <section className="iv-box" aria-labelledby="et-sign-summary">
          <div className="iv-box__head">
            <h2 className="iv-box__title" id="et-sign-summary">
              {title}
            </h2>
          </div>
          <KeyValue
            stacked
            items={[
              { label: x.say('inv.et.sign.summary.entity'), value: entity },
              { label: x.say('inv.et.sign.summary.status'), value: status },
            ]}
          />
        </section>
      }
      signSummary={[{ label: x.say('inv.et.sign.summary.form'), value: title }]}
      docs={
        form && [
          {
            key: 'tax_self_certification',
            version: view.form.sent?.at ?? '',
            documentId: null,
            title,
            pages,
            page: 0,
            read: null,
            meta: pages === 1 ? x.say('inv.sign.meta.one') : x.say('inv.sign.meta', { n: pages }),
          },
        ]
      }
      read={readForm.bind(null, id)}
      formHref={`${section}/formulaire`}
      request={requestTaxCode.bind(null, id)}
      sign={signTax.bind(null, id)}
      next={section}
      mask=""
      texts={{
        title: x.say('inv.et.sign.title'),
        signTitle: x.say('inv.et.sign.sign_title'),
        warning: x.say('inv.et.sign.warning'),
        caption: onEachBiometric('inv.sign.caption', () => x.say('inv.signatures.caption')),
        captionApp: x.say('inv.signatures.caption'),
        hint: x.say('inv.et.sign.hint'),
        sent: x.say('inv.sign.sent'),
        of: x.say('inv.sign.of'),
        unavailable: x.say('inv.sign.unavailable'),
        failed: x.say('inv.sign.failed'),
        code: {
          invalid: x.say('inv.sign.code.invalid'),
          expired: x.say('inv.sign.code.expired'),
          attempts: x.say('inv.sign.code.attempts'),
          short: x.say('inv.sign.code.short'),
        },
      }}
      journey={journeyTexts(x)}
      locale={x.l}
      faceId={
        phone
          ? {
              fund: title,
              note: x.say('inv.et.sign.faceid.note'),
              challenge: askChallenge.bind(null, {
                purpose: 'file',
                investorFileId: view.fileId,
              }),
              sign: signTaxWithFaceId.bind(null, id, view.fileId),
            }
          : undefined
      }
    />
  )
}
