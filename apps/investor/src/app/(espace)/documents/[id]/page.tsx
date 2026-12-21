import { PageHead } from '@1vest/portal/client'
import { DocumentRow, List, PageColumns } from '@1vest/ui'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import { Reader } from '@/components/reader'
import { api, type Fund, type FundDocument, holderId } from '@/lib/core'
import { categoryOf, isFresh, originOf, titleOf, typeOf } from '@/lib/documents'
import { docLinesOf } from '@/lib/fund-page'
import { pagesOf } from '@/lib/pdf'
import { sayer } from '@/lib/text'

/**
 * INV-81 « Lecteur de document » (D1 `Lecteur`): the document in the viewer, « Ce document »
 * beside it and the other documents of its fund. A document is found among the client's own and
 * those of the funds held or open in the catalogue; another is a 404 (`core` checks the right to
 * read again on the download). « Poser une question sur ce document » belongs to the assistant's
 * ticket, not built here.
 */
export default async function ReaderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ depuis?: string }>
}) {
  const { id } = await params
  const origin = originOf((await searchParams).depuis)
  const x = await sayer()
  const holder = await holderId()
  const [personal, book, catalogue, subs] = await Promise.all([
    holder ? api.documents(holder) : [],
    holder ? api.positions(holder) : null,
    api.catalogue(),
    api.subscriptions(),
  ])
  let doc: FundDocument | undefined = personal.find((d) => d.id === id)
  let fund: Fund | null = null
  // A subscription's piece by its subscription; a redemption's notice by its own fund (#841).
  const fundId = doc?.subscriptionId
    ? subs.find((s) => s.id === doc?.subscriptionId)?.fundId
    : doc?.fundId
  if (doc && fundId) fund = await api.fund(fundId)
  if (!doc) {
    const held = [...new Set(book?.positions.map((p) => p.fund.id) ?? [])]
    const open = catalogue.filter((f) => f.openForSubscription && !held.includes(f.id))
    const funds = await Promise.all([...held, ...open.map((f) => f.id)].map((f) => api.fund(f)))
    fund = funds.find((f) => f?.documents?.some((d) => d.id === id)) ?? null
    doc = fund?.documents?.find((d) => d.id === id)
  }
  if (!doc) notFound()

  const pages = await pagesOf(doc.id)
  const code = doc.shareClassId
    ? fund?.shareClasses.find((c) => c.id === doc.shareClassId)?.code
    : undefined
  const title = code ? x.say('inv.doc.part', { name: titleOf(doc, x), code }) : titleOf(doc, x)
  const type = categoryOf(doc, x)
  // D1 v227 `Lecteur`: the fund's others as its page names them (« Document d'informations clés,
  // part A · Février 2026 », « Rapport annuel 2026 · Exercice clos le 30/06/2026 »). A fund she
  // holds shows only the documents of her own units' classes (owner's test of 16/12/2026).
  const heldClasses = new Set(
    book?.positions.filter((p) => p.fund.id === fund?.id).map((p) => p.shareClass.id) ?? [],
  )
  const byId = new Map((fund?.documents ?? []).map((d) => [d.id, d]))
  const others = fund
    ? docLinesOf(fund, x)
        .filter((d) => d.id !== doc.id)
        .filter((d) => {
          const cls = byId.get(d.id)?.shareClassId
          return heldClasses.size === 0 || !cls || heldClasses.has(cls)
        })
        .slice(0, 4)
    : []
  const back =
    origin ??
    (fund && !personal.some((d) => d.id === id) ? '/documents?onglet=fonds' : '/documents')

  const main = (
    <div className="inv-stack inv-gap12 inv-reader">
      <h2 className="iv-sr" id="h-lect">
        {x.say('inv.reader.doc')}
      </h2>
      <Reader
        id={doc.id}
        title={title}
        meta={[
          fund?.name,
          typeOf(doc),
          pages === 1
            ? x.say('inv.doc.pages.one')
            : pages
              ? x.say('inv.doc.pages', { n: pages })
              : null,
        ]
          .filter(Boolean)
          .join(' · ')}
        pages={pages}
        back={back}
        locale={x.l}
      />
    </div>
  )

  const side = (
    <>
      <section className="iv-box inv-stack inv-gap16" aria-labelledby="h-doc">
        <h2 className="iv-t-headline" id="h-doc">
          {x.say('inv.reader.this')}
        </h2>
        <dl className="iv-kv iv-kv--stacked">
          {fund && (
            <>
              <dt>{x.say('inv.reader.fund')}</dt>
              <dd>{fund.name}</dd>
            </>
          )}
          {type && (
            <>
              <dt>{x.say('inv.reader.type')}</dt>
              <dd>{type}</dd>
            </>
          )}
          {doc.publishedAt && (
            <>
              <dt>{x.say('inv.reader.version')}</dt>
              <dd>{x.day(doc.publishedAt)}</dd>
            </>
          )}
        </dl>
      </section>
      {others.length > 0 && (
        <section className="inv-stack inv-gap8" aria-labelledby="h-autres">
          <h2 className="iv-t-headline" id="h-autres">
            {x.say('inv.reader.others')}
          </h2>
          <List>
            {others.map((other) => {
              const file = byId.get(other.id)
              return (
                <DocumentRow
                  key={other.id}
                  title={other.title}
                  type={file ? typeOf(file) : 'PDF'}
                  meta={other.meta}
                  href={`/documents/${other.id}${origin ? `?depuis=${encodeURIComponent(origin)}` : ''}`}
                  linkAs={NextLink}
                  fresh={file ? isFresh(file) : false}
                  locale={x.l}
                />
              )
            })}
          </List>
        </section>
      )}
    </>
  )

  return (
    <div className="inv-page">
      <PageHead
        title={title}
        back={
          origin
            ? {
                href: origin,
                label:
                  fund && /^\/(portefeuille|engagements|souscrire\/fonds)\//.test(origin)
                    ? fund.name
                    : x.say('inv.reader.back'),
              }
            : undefined
        }
      />
      <PageColumns main={main} side={side} sideWidth="340px" stay />
      <p className="iv-t-caption iv-muted inv-flat">{x.say('inv.risk')}</p>
    </div>
  )
}
