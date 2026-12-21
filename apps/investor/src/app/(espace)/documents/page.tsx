import { type Doc, DocumentsView } from '@/components/documents'
import { api, type Fund, holderId } from '@/lib/core'
import { docOf, sorted, typesOf, yearsOf } from '@/lib/documents'
import { sayer } from '@/lib/text'

/**
 * INV-80 « Documents » (D1 `Documents`, `DocumentsFonds`): the client's own documents, then the
 * documents of the funds held and of the funds open in the catalogue. `?onglet=fonds&fonds={id}`
 * opens the second tab on one fund (« Tous les documents du fonds », INV-21).
 */
export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{ onglet?: string; fonds?: string }>
}) {
  const { onglet, fonds } = await searchParams
  const x = await sayer()
  const holder = await holderId()
  const [personal, book, catalogue, subs, owner] = await Promise.all([
    holder ? api.documents(holder) : [],
    holder ? api.positions(holder) : null,
    api.catalogue(),
    api.subscriptions(),
    holder ? api.holder(holder) : null,
  ])
  const held = [...new Set(book?.positions.map((p) => p.fund.id) ?? [])]
  const open = catalogue.filter((f) => f.openForSubscription && !held.includes(f.id))
  const funds = (
    await Promise.all([...held, ...open.map((f) => f.id)].map((id) => api.fund(id)))
  ).filter((f): f is Fund => Boolean(f))
  const byId = new Map([...catalogue, ...funds].map((f) => [f.id, f]))
  const fundOfSub = new Map(subs.map((s) => [s.id, s.fundId]))

  const mine: Doc[] = personal.map((doc) => {
    const fundId = doc.subscriptionId
      ? (fundOfSub.get(doc.subscriptionId) ?? null)
      : (doc.fundId ?? null)
    return docOf(doc, fundId, fundId ? byId.get(fundId)?.name : x.say('inv.docs.fund.mine'), x)
  })
  const published: Doc[] = funds.flatMap((fund) =>
    (fund.documents ?? []).map((doc) => docOf(doc, fund.id, fund.name, x, fund)),
  )
  const adviser = owner?.referent?.name

  return (
    <div className="inv-page">
      <DocumentsView
        tab={onglet === 'fonds' ? 'funds' : 'mine'}
        fund={fonds ?? ''}
        mine={{
          intro: adviser
            ? x.say('inv.docs.mine.intro', { name: adviser })
            : x.say('inv.docs.mine.intro.direct'),
          docs: sorted(mine),
          empty: { title: x.say('inv.docs.empty'), body: x.say('inv.docs.empty.body') },
          funds: held.map((id) => ({ value: id, label: byId.get(id)?.name ?? '' })),
          allFunds: x.say('inv.docs.fund.mine'),
          types: typesOf(mine, x),
          years: yearsOf(mine),
          other: {
            title: x.say('inv.docs.other.funds'),
            body: x.say('inv.docs.other.funds.body'),
          },
        }}
        funds={{
          intro: x.say('inv.docs.funds.intro'),
          docs: sorted(published),
          empty: { title: x.say('inv.docs.none') },
          funds: funds.map((f) => ({ value: f.id, label: f.name })),
          allFunds: x.say('inv.docs.fund.all'),
          types: typesOf(published, x),
          years: yearsOf(published),
          other: {
            title: x.say('inv.docs.other.mine'),
            body: x.say('inv.docs.other.mine.body'),
          },
        }}
        texts={{
          tabs: x.say('inv.docs.tabs'),
          mine: x.say('inv.docs.mine'),
          funds: x.say('inv.docs.funds'),
          search: x.say('inv.docs.search'),
          searchHint: x.say('inv.docs.search.hint'),
          fund: x.say('inv.docs.fund'),
          type: x.say('inv.docs.type'),
          typeAll: x.say('inv.docs.type.all'),
          year: x.say('inv.docs.year'),
          yearAll: x.say('inv.docs.year.all'),
          count: x.say('inv.docs.count', { n: '{{n}}' }),
          countOne: x.say('inv.docs.count.one'),
          countNone: x.say('inv.docs.count.none'),
          none: x.say('inv.docs.none'),
          noneBody: x.say('inv.docs.none.body'),
        }}
        locale={x.l}
      />
      <p className="iv-t-caption iv-muted inv-flat">{x.say('inv.risk')}</p>
    </div>
  )
}
