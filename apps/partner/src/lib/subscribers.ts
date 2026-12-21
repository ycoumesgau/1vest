import { companies } from './company-core'
import type { EntityKind } from './company-terms'
import { type ClientLine, type Holder, partner } from './core'
import { feminine } from './format'
import type { CompanyKind, CompanyParty, SubscriberHeld } from './subscriber-text'

const OF_NATURE: Record<EntityKind, CompanyKind> = {
  operating: 'operating_company',
  holding: 'family_holding',
  listed: 'listed',
  regulated: 'regulated',
  investment_fund: 'investment_fund',
  association: 'association',
  other: 'other',
}

const nameOf = (h: Holder) => h.organisation?.legalName ?? ''

/**
 * The company's party: from its household when it belongs to one (the seed's companies, PAR-62),
 * else from its file as the firm prepared it (PAR-22-societe): its people and the register.
 */
export async function companyParty(
  holder: Holder,
  /** The client, when known: their own gender when they sign for it. */
  client: Holder | null = null,
): Promise<CompanyParty | null> {
  if (holder.type !== 'legal_entity') return null
  const theirs = (personId: string, female: boolean) =>
    client?.personId === personId ? feminine(client) : female
  const household = holder.householdId ? await partner.household(holder.householdId) : null
  const listed = household?.subscribers.find((s) => s.holderId === holder.id)
  if (listed?.signatory) {
    return {
      holderId: holder.id,
      company: listed.name || nameOf(holder),
      kind: listed.companyKind ?? null,
      registration: listed.registrationNumber,
      signer: {
        personId: listed.signatory.personId,
        name: listed.signatory.name,
        female: theirs(listed.signatory.personId, listed.signatory.civility === 'Mme'),
        office: listed.signatory.type === 'legal_representative' ? 'president' : null,
      },
      owners: listed.owners.map((o) => ({ name: o.name, shareBp: o.percentBp })),
    }
  }
  const [file, identity, people] = await Promise.all([
    companies.file(holder.id),
    companies.identity(holder.id),
    companies.people(holder.id),
  ])
  const persons = people?.persons ?? []
  const signer = persons.find((p) => p.representative) ?? persons.find((p) => p.signatory) ?? null
  const officer = identity?.registry.officers.find(
    (o) => signer && o.name === `${signer.firstNames} ${signer.lastName}`,
  )
  return {
    holderId: holder.id,
    company: identity?.registry.legalName ?? nameOf(holder),
    kind: file?.kind ? OF_NATURE[file.kind] : null,
    registration: identity?.registry.registrationNumber ?? null,
    signer: signer
      ? {
          personId: signer.id,
          name: `${signer.firstNames} ${signer.lastName}`,
          female: theirs(signer.id, officer?.civility === 'Mme'),
          office: signer.representative ? (signer.office ?? officer?.role ?? 'president') : null,
        }
      : null,
    owners: persons
      .filter((p) => p.owner && !p.owner.proposed)
      .map((p) => ({ name: `${p.firstNames} ${p.lastName}`, shareBp: p.owner?.shareBp ?? null })),
    firmFile: true,
  }
}

/** A subscriber of PAR-31 step 1: the client in their own name, or one of their companies. */
export type SubscriberChoice = {
  holderId: string
  company: CompanyParty
  file: { id: string; status: string } | null
  /** When its file went to its legal representative, still a draft: « dossier chez … ». */
  sentToHolderAt: string | null
  /** Why it cannot subscribe now, as `core` answers it (restricted, refused). */
  held: SubscriberHeld
}

/**
 * The companies a client subscribes through (D2 v211 `PAR-31-etats`): those of their household
 * they sign for, and those the firm added for them (PAR-22-societe, the firm's demo register's
 * companies whose president they are). Each with its party and whether it may subscribe now.
 */
export async function clientCompanies(client: Holder): Promise<SubscriberChoice[]> {
  if (client.type !== 'person' || !client.personId) return []
  const [household, found] = await Promise.all([
    client.householdId ? partner.household(client.householdId) : Promise.resolve(null),
    // The firm's companies are a help here: never a reason for the step not to open.
    Promise.resolve()
      .then(() => companies.search(client.id, ''))
      .catch(() => null),
  ])
  const ids = new Set<string>()
  for (const s of household?.subscribers ?? []) {
    if (s.type === 'legal_entity' && s.signatory?.personId === client.personId) ids.add(s.holderId)
  }
  if (found?.status === 200) {
    for (const c of found.body.companies) {
      if (c.reason === 'in_firm' && c.holderId && c.president?.personId === client.personId)
        ids.add(c.holderId)
    }
  }
  const choices = await Promise.all(
    [...ids].map(async (id) => {
      const [holder, options] = await Promise.all([partner.holder(id), partner.startOptions(id)])
      if (!holder) return null
      // A draft sent to its legal representative: « dossier chez …, à confirmer » (D2 v215 14).
      const [party, sent] = await Promise.all([
        companyParty(holder, client),
        holder.file?.status === 'draft' ? partner.file(holder.file.id) : Promise.resolve(null),
      ])
      if (!party) return null
      // An American company, or one with an American signatory or beneficial owner, as `core`
      // reads it (D2 v215 13): « traitée avec l'équipe de 1vest ».
      const company = { ...party, us: options?.holderCases?.includes('us_person') ?? false }
      const held = options?.fileRejected
        ? { rejectedOn: options.fileRejectedOn ?? null }
        : options?.fileRestricted
          ? { restrictedAt: options.restrictedAt ?? null }
          : null
      const choice: SubscriberChoice = {
        holderId: id,
        company,
        file: holder.file,
        sentToHolderAt: sent?.sentToHolderAt ?? null,
        held,
      }
      return choice
    }),
  )
  return choices.filter((c) => c !== null)
}

/**
 * The client behind a company that subscribes (a draft's step 1 again, « Précédent »): the one who
 * signs for it, among the clients the adviser follows; their household's member first, else
 * by name, each checked by the person `core` gives. Null when none is followed here.
 */
export async function clientOfCompany(
  party: CompanyParty,
  company: Holder,
  mine: ClientLine[],
): Promise<Holder | null> {
  const signer = party.signer
  if (!signer) return null
  const household = company.householdId ? await partner.household(company.householdId) : null
  const member = household?.members.find((m) => m.personId === signer.personId && m.holderId)
  const ids = [
    ...(member?.holderId ? [member.holderId] : []),
    ...mine.filter((l) => l.type === 'person' && l.name === signer.name).map((l) => l.id),
  ]
  for (const id of new Set(ids)) {
    const holder = await partner.holder(id)
    if (holder?.type === 'person' && holder.personId === signer.personId) return holder
  }
  return null
}
