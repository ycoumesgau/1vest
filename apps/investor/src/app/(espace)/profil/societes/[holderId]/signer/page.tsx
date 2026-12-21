import { PageHead } from '@1vest/portal/client'
import { signingDevice } from '@1vest/portal/native/server'
import { KeyValue, Mark } from '@1vest/ui'
import NextLink from 'next/link'
import { notFound, redirect } from 'next/navigation'
import {
  askCompanyCode,
  markCompanyDocumentRead,
  signCompanyFile,
  signCompanyWithFaceId,
} from '@/app/(espace)/profil/societes/actions'
import { Signature, type ToRead } from '@/components/signature'
import {
  type CompanyDocument,
  companyHref,
  fictitious,
  signerOffice,
  siren,
  titleOf,
} from '@/lib/company-file'
import { readCompanyDocument, readCompanyFile } from '@/lib/company-file-read'
import { askChallenge } from '@/lib/face-id-actions'
import { journeyTexts } from '@/lib/journey'
import { sayer } from '@/lib/text'

/** The section of the file each document prints: an update signs those it changed (5 b). */
const PRINTS: Record<CompanyDocument, string> = {
  beneficial_owners_declaration: 'ownership',
  tax_self_certification: 'tax',
}

/**
 * « Signer pour la société » (D1 (suite) v64 3 a, 3 b): the company's two documents, built by
 * `core` from the file, read to their end in the kit's viewer, then signed with one code by
 * e-mail, or Face ID in the app, the box ticked first. Only while `core` opens the signature: a
 * block left to confirm, a report waiting or a file no longer his leads back to the file.
 */
export default async function CompanySignPage({
  params,
}: {
  params: Promise<{ holderId: string }>
}) {
  const { holderId } = await params
  const reads = await readCompanyFile(holderId)
  if (!reads) notFound()
  const { review } = reads
  const back = companyHref(review.holderId)
  if (review.lock && review.lock !== 'documents') redirect(back)
  if (review.update && !review.update.signs) redirect(back)
  const x = await sayer()
  const changed = review.sections.filter((s) => s.changedAt).map((s) => s.key as string)
  const documents = review.documents.filter(
    (d) => !review.update || changed.includes(PRINTS[d.key]),
  )
  const [pdfs, phone] = await Promise.all([
    Promise.all(documents.map((d) => readCompanyDocument(review.holderId, d.key))),
    signingDevice(),
  ])
  const hour = (at: string) => x.hour(at)
  const prepared = review.sentAt ? x.day(review.sentAt) : null
  const docs: ToRead[] = documents.map((d, i) => {
    const pages = pdfs[i]?.pages ?? 1
    return {
      key: d.key,
      version: d.version,
      documentId: null,
      href: `${back}/documents/${d.key}`,
      title: x.say(`inv.cf.doc.${d.key}`),
      pages,
      page: 0,
      read: d.readAt ? { date: x.day(d.readAt), time: hour(d.readAt) } : null,
      meta: prepared
        ? x.say('inv.cf.doc.meta', { date: prepared })
        : pages === 1
          ? x.say('inv.sign.meta.one')
          : x.say('inv.sign.meta', { n: pages }),
    }
  })
  const office = signerOffice(reads)
  const its = titleOf(review, office, x, true)
  const reference = reads.people?.rule.reference ?? null
  const accepted = review.signer.powersAcceptedAt
  const confirmedAt = review.sections
    .map((s) => s.confirmedAt)
    .filter((at): at is string => Boolean(at))
    .sort()
    .at(-1)
  const extract = review.extract?.on ?? reads.identity?.registry.consultedOn ?? null
  const one = docs.length === 1
  const legal = x.say(accepted ? 'inv.cf.sign.legal.accepted' : 'inv.cf.sign.legal')
  const summary = (
    <section className="iv-box iv-confirm" aria-labelledby="cf-sign-summary">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="cf-sign-summary">
          {x.say('inv.cf.sign.summary')}
        </h2>
        <NextLink className="iv-link iv-t-footnote" href={back}>
          {x.say('inv.cf.sign.review')}
        </NextLink>
      </div>
      <KeyValue
        stacked
        items={[
          {
            label: x.say('inv.cf.sign.company'),
            value: (
              <>
                {review.name}
                {review.registrationNumber && (
                  <span className="iv-mark">
                    {x.say('inv.cf.sign.siren', {
                      number: fictitious(review.registrationNumber)
                        ? x.say('inv.cf.row.siren.value', {
                            number: siren(review.registrationNumber),
                          })
                        : siren(review.registrationNumber),
                    })}
                  </span>
                )}
              </>
            ),
          },
          {
            label: x.say('inv.cf.sign.signatory'),
            value: (
              <>
                {x.say('inv.cf.sign.signatory.value', {
                  name: review.signer.name,
                  title: titleOf(review, office, x),
                })}
                {extract && (
                  <Mark
                    icon="document"
                    text={x.say('inv.cf.mark.extract', { date: x.day(extract) })}
                  />
                )}
              </>
            ),
          },
          ...(reference
            ? [
                {
                  label: x.say('inv.cf.sign.powers'),
                  value: (
                    <>
                      {x.say('inv.cf.sign.powers.rule', { reference })}
                      <Mark
                        icon="shield-check"
                        text={
                          accepted
                            ? x.say('inv.cf.sign.powers.accepted', { date: x.day(accepted) })
                            : x.say('inv.cf.sign.powers.to_accept')
                        }
                      />
                    </>
                  ),
                },
              ]
            : []),
          ...(confirmedAt && !review.update
            ? [
                {
                  label: x.say('inv.cf.sign.file'),
                  value: x.say('inv.cf.sign.file.value', {
                    n: review.sections.length,
                    date: x.day(confirmedAt),
                  }),
                },
              ]
            : []),
        ]}
      />
    </section>
  )
  return (
    <>
      <PageHead
        title={x.say('inv.cf.sign.title')}
        back={{ href: back, label: x.say('inv.cf.sign.back', { company: review.name }) }}
      />
      <Signature
        bare
        summary={summary}
        signSummary={[]}
        rule={x.say(one ? 'inv.cf.sign.box.lead.one' : 'inv.cf.sign.box.lead')}
        docs={pdfs.every(Boolean) ? docs : null}
        read={markCompanyDocumentRead.bind(null, review.holderId)}
        formHref={back}
        request={askCompanyCode.bind(null, review.holderId)}
        sign={signCompanyFile.bind(null, review.holderId)}
        next={`${back}?signe=1`}
        mask=""
        consent={{
          label: x.say(one ? 'inv.cf.sign.box.single' : 'inv.cf.sign.box', {
            company: review.name,
            title: its,
          }),
          why: x.say('inv.cf.sign.why.box'),
          whyRead: x.say(one ? 'inv.cf.sign.why.read.one' : 'inv.cf.sign.why.read'),
        }}
        texts={{
          title: x.say('inv.cf.sign.title'),
          signTitle: x.say('inv.cf.sign.box.title', { company: review.name }),
          warning: '',
          caption: { faceid: legal, android: legal },
          captionApp: legal,
          hint: x.say('inv.cf.sign.code.hint'),
          sent: x.say('inv.cf.sign.code.sent'),
          of: x.say('inv.sign.of'),
          unavailable: x.say('inv.sign.unavailable'),
          failed: x.say('inv.cf.sign.failed'),
          request: x.say('inv.cf.sign.code.get'),
          action: x.say('inv.cf.sign.action'),
          code: {
            invalid: x.say('inv.sign.code.invalid'),
            expired: x.say('inv.cf.sign.expired'),
            attempts: x.say('inv.cf.sign.attempts'),
            short: x.say('inv.sign.code.short'),
          },
        }}
        journey={journeyTexts(x)}
        locale={x.l}
        faceId={
          phone
            ? {
                fund: review.name,
                // MOB-04's sheet names the company, the signatory and the documents (6 d).
                sheet: {
                  title: x.say('inv.cf.sign.action'),
                  rows: [
                    { label: x.say('inv.cf.sign.company'), value: review.name },
                    {
                      label: x.say('inv.cf.sign.signatory'),
                      value: x.say('inv.cf.sign.signatory.value', {
                        name: review.signer.name,
                        title: titleOf(review, office, x),
                      }),
                    },
                    {
                      label: x.say('inv.cf.face.documents'),
                      value: one ? (docs[0]?.title ?? '') : x.say('inv.cf.face.documents.both'),
                    },
                  ],
                },
                note: x.say('inv.cf.face.note'),
                challenge: askChallenge.bind(null, {
                  purpose: 'file',
                  investorFileId: review.fileId,
                }),
                sign: signCompanyWithFaceId.bind(null, review.holderId, review.fileId),
              }
            : undefined
        }
      />
    </>
  )
}
