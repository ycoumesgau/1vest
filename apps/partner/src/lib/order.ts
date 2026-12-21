import { notFound } from 'next/navigation'
import { cache } from 'react'
import { partner } from './core'
import { feminine, holderName, isCompany } from './format'
import { fundIndex } from './lines'
import { companyParty } from './subscribers'

/** An order of the journey, with its client, file and the funds' names; 404 when not read. */
export const orderOf = cache(async (id: string) => {
  const sub = await partner.subscription(id)
  if (!sub?.holderId) notFound()
  const [holder, funds] = await Promise.all([partner.holder(sub.holderId), partner.funds()])
  if (!holder) notFound()
  const [file, party] = await Promise.all([
    holder.file ? partner.file(holder.file.id) : null,
    // A company subscribes: the client who signs for it, named first (D2 v211 `PAR-31-etats`).
    holder.type === 'legal_entity' ? companyParty(holder) : null,
  ])
  return {
    sub,
    holder,
    file,
    name: holderName(holder),
    female: feminine(holder),
    company: isCompany(holder),
    index: fundIndex(funds),
    funds,
    /** The company's party when it signs through someone (null for a person, or none named). */
    party: party?.signer ? party : null,
  }
})
