import { ContactCard, DocumentRow, List, SummaryCard } from '@1vest/ui'
import NextLink from 'next/link'
import { homeCard, SimulatedMention, simulatedFunds } from '@/components/group-figures'
import { api, type FundDocument } from '@/lib/core'
import { isFresh, titleOf, typeOf } from '@/lib/documents'
import { groupId, readGroup } from '@/lib/group'
import type { Texts } from '@/lib/text'
import './group-home.css'

/**
 * INV-10's « Portefeuille du groupe » for an LP team (D1 v236 `AccueilInstit`): the group's value
 * at the last NAV of its funds, how many funds and the date, « Voir le groupe ». `core` gives the
 * figures (`GET client-groups/{id}`). Null when the session reads no group.
 */
export async function GroupPortfolio({ x }: { x: Texts }) {
  const id = await groupId()
  const view = id ? await readGroup(id) : null
  if (!view) return null
  const card = homeCard(view, x)
  return (
    <section className="inv-stack" aria-labelledby="h-pf">
      <h3 className="iv-t-title-3" id="h-pf">
        {x.say('inv.group.home.title')}
      </h3>
      <SummaryCard
        id="pf-value"
        wide
        label={x.say('inv.group.value')}
        value={card.value}
        meta={card.meta}
        action={
          <NextLink className="iv-link inv-on-inverse" href="/groupe">
            {x.say('inv.group.home.go')}
          </NextLink>
        }
        locale={x.l}
      />
      {/* Rule 9: under the card, in its section (D1 v261 `MentionSimuleInstit`). */}
      <SimulatedMention funds={simulatedFunds(view)} className="iv-t-footnote iv-muted" x={x} />
    </section>
  )
}

/**
 * « Derniers documents » on an LP team's home (D1 v236 `AccueilInstit`): the three latest of the
 * entities the session reads (each with its entity) and of their funds (with the fund). Absent
 * with none (PRD 9.2: only the first two blocks of the home show empty).
 */
export async function GroupDocuments({ x }: { x: Texts }) {
  const id = await groupId()
  const view = id ? await readGroup(id) : null
  if (!view) return null
  const fundIds = [...new Set(view.lines.map((l) => l.fund.id))]
  const [owned, funds] = await Promise.all([
    Promise.all(view.entities.map((e) => api.documents(e.holderId))),
    Promise.all(fundIds.map((f) => api.fund(f))),
  ])
  const docs: (FundDocument & { meta: string })[] = [
    ...view.entities.flatMap((e, i) =>
      (owned[i] ?? []).map((d) => ({ ...d, meta: [e.name, typeOf(d)].join(' · ') })),
    ),
    ...funds.flatMap((f) =>
      (f?.documents ?? []).map((d) => ({
        ...d,
        meta: [f?.name, typeOf(d)].filter(Boolean).join(' · '),
      })),
    ),
  ]
    .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))
    .slice(0, 3)
  if (docs.length === 0) return null
  return (
    <section className="inv-stack" aria-labelledby="h-docs">
      <div className="iv-hstack inv-between">
        <h3 className="iv-t-title-3" id="h-docs">
          {x.say('inv.home.docs')}
        </h3>
        <NextLink className="iv-link iv-t-footnote" href="/documents">
          {x.say('inv.home.docs.all')}
        </NextLink>
      </div>
      <List>
        {docs.map((doc) => (
          <DocumentRow
            key={doc.id}
            title={titleOf(doc, x)}
            type={typeOf(doc)}
            meta={doc.meta}
            href={`/documents/${doc.id}`}
            linkAs={NextLink}
            fresh={isFresh(doc)}
            locale={x.l}
          />
        ))}
      </List>
    </section>
  )
}

/** « Votre contact 1vest » on an LP team's home (D1 v236 `AccueilInstit`). */
export async function GroupContact({ x }: { x: Texts }) {
  const id = await groupId()
  const contact = id ? (await readGroup(id))?.contact : null
  if (!contact) return null
  return (
    <ContactCard
      contact={{
        name: contact.name,
        role: contact.position || x.say('inv.group.contact.role'),
        email: contact.email,
        phone: contact.phone ?? '',
        tel: contact.phone ? `+33${contact.phone.replace(/\D/g, '').slice(1)}` : '',
      }}
      locale={x.l}
    />
  )
}
