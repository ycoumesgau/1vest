import { randomBytes } from 'node:crypto'
import { and, desc, eq, inArray } from 'drizzle-orm'
import { loadRights } from '../access/authorize'
import { unseal } from '../auth/secrets'
import { insertInvestorAccount, recordAccountCreated } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Storage } from '../documents/storage'
import { startReview, submitFile } from '../files/service'
import { PERSON_PIECE_CATEGORY, PERSON_PIECE_KIND } from '../institutional/entity-persons'
import { accept, type InvitationConfig } from '../invitations/service'
import { type Outcome, Refused } from '../outcome'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { FICTITIOUS_IBAN } from '../seed/people'
import { aliasAddress, LP_1, mailbox } from '../seed/personas'
import { act, createInstitutional } from '../subscriptions/service'
import { type Tx, writer } from '../write'
import { type CheckpointDocumentKey, checkpointFile, MONTCLAR_PIECES } from './documents'

/**
 * BO-94's third checkpoint: the institutional file in progress, with the graph proposed, as the
 * back-office design draws it (BO-42). An invented family holding: Groupe Montclar subscribes
 * 5,000,000 € to Scale-up IV through Corbélie Participations SAS. The subscription runs through
 * the domain's services, from sales to compliance's review; the graph, the file's content and
 * its documents, which the institutional track (S-C) will declare through its own services, are
 * written here as the seed writes its rows.
 */
const key = (k: string) => `montclar-${k}`
const orgId = (k: string) => seedId('organisation', key(k))
const personId = (k: string) => seedId('person', key(k))
export const MONTCLAR = {
  /** LP 1's group, which the seed holds (`seed/personas.ts`). */
  group: seedId('organisation', LP_1.groupKey),
  entity: orgId('sas'),
  /** The family's holding company, which the seed holds too (LP 1's `entity`). */
  sc: orgId('sc'),
  holder: seedId('holder', key('sas')),
  file: seedId('investor_file', key('sas')),
  preparer: seedId('user', key('preparer')),
  persons: {
    hugues: personId('hugues'),
    aurelie: personId('aurelie'),
    bastien: personId('bastien'),
  },
  /** The link the AI proposed (BO-42, « Propositions à valider »). */
  proposed: seedId('relationship', key('bastien:owns_capital:sc')),
  growthIv: seedId('fund', 'onevest-scale-up-fund-iv'),
  amount: 500_000_000,
} as const

const user = (k: string) => seedId('user', k)
/** Throws the refusal, which rolls the whole checkpoint back. */
function need<T>(outcome: Outcome<T>): T {
  if (!outcome.ok) throw new Refused(outcome)
  return outcome.value
}

/**
 * BO-42's days, counted back from the restore so that the file never looks months old: prepared
 * on day -15 (« depuis le 22/10 »), submitted, screened and taken up on day -3 (« 03/11 »), the
 * graph validated on day -2 (« 04/11 »), Hugues Montclar's powers accepted on day -1 (« 05/11 »).
 */
const DAY = 86_400_000
/**
 * A day of BO-42, counted in Paris from the restore's day, at 09:00 UTC plus some minutes: a step
 * never slips past midnight in Paris, nor does a restore made after midnight in Paris and before
 * it in UTC count from the day before.
 */
const daysBefore = (now: Date, days: number, minutes = 0) => {
  const today = now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
  const day = new Date(Date.parse(`${today}T09:00:00.000Z`) - days * DAY)
  day.setUTCMinutes(minutes)
  return day
}

/** Builds the checkpoint on the fresh seed; answers the subscription it prepared. */
export async function prepareMontclar(
  tx: Tx,
  now: Date,
  env: Record<string, string | undefined>,
  storage: Storage | null = null,
): Promise<string> {
  // The services open their own transactions: inside this one they are savepoints.
  const db = tx as unknown as Database
  const as = async (userId: string, audience: 'investor' | 'backoffice', at: Date) =>
    writer(await loadRights(tx, { sessionId: 'demo', userId, audience }), { now: at })
  const prepared = daysBefore(now, 15)
  const submitted = daysBefore(now, 3)
  const box = mailbox(env)
  // The start link is followed here at once and its e-mail is not sent (the checkpoint deletes
  // the outbox): a key of this restore only seals it.
  const config: InvitationConfig = {
    secret: randomBytes(32).toString('hex'),
    investorUrl: 'https://investor.invalid',
    mailbox: `${box.local}@${box.domain}`,
  }

  // BO-23: sales opens the subscription for the group, and sends the start link (E3).
  const sales = await as(user('staff-sales'), 'backoffice', prepared)
  const sub = need(
    await createInstitutional(db, sales, {
      clientGroupId: MONTCLAR.group,
      fundId: MONTCLAR.growthIv,
      amount: MONTCLAR.amount,
    }),
  )
  const preparerEmail = aliasAddress(LP_1.contact.alias, box)
  need(
    await act(db, sales, sub.id, 'invite', {
      invitee: {
        email: preparerEmail,
        name: `${LP_1.contact.firstNames} ${LP_1.contact.lastName}`,
        position: 'Directeur administratif et financier',
      },
      invitation: config,
    }),
  )

  // INV-03: Paul Estève opens the link and asks for his code; his account is born then, at the
  // invited address, in the invitation's language, as `requestCode` writes it (no code and no
  // session here). He takes the file (« Je m'en occupe »): preparer only, as
  // Hugues Montclar administers the group's team (D1 v252, #611).
  const opened = daysBefore(now, 15, 30)
  await insertInvestorAccount(tx, {
    id: MONTCLAR.preparer,
    email: preparerEmail,
    name: `${LP_1.contact.firstNames} ${LP_1.contact.lastName}`,
    locale: 'fr',
    now: opened,
  })
  await recordAccountCreated(tx, MONTCLAR.preparer, opened, 'invitation')
  const taken = daysBefore(now, 15, 35)
  need(
    await accept(db, await as(MONTCLAR.preparer, 'investor', taken), config, {
      token: await sentToken(tx, config, preparerEmail),
      choice: 'take',
      name: `${LP_1.contact.firstNames} ${LP_1.contact.lastName}`,
      position: 'Directeur administratif et financier',
    }),
  )
  const paul = (at: Date) => as(MONTCLAR.preparer, 'investor', at)
  need(
    await act(db, await paul(daysBefore(now, 15, 40)), sub.id, 'select_vehicle', {
      holderId: MONTCLAR.holder,
      shareClassId: shareClassId('onevest-scale-up-fund-iv', 'I'),
    }),
  )

  // The SAS's file and its graph as its preparer declared them, then the KYB: started,
  // submitted with its documents received, screened (the entity and its two declared owners),
  // and taken up by compliance.
  const docs = await file(tx, daysBefore(now, 14), storage)
  await links(tx, daysBefore(now, 14, 30), docs)
  need(await act(db, await paul(submitted), sub.id, 'start_kyb'))
  await people(tx, daysBefore(now, 13), storage)
  // INV-65's form, given on paper (the seed's block, nothing typed online): its item received,
  // or the file could not go (`taxPending`), the graph being still proposed.
  await tx
    .update(t.requirement)
    .set({ status: 'received', documentId: docs.selfCertification, updatedAt: submitted })
    .where(
      and(
        eq(t.requirement.investorFileId, MONTCLAR.file),
        eq(t.requirement.kind, 'tax_self_certification'),
      ),
    )
  // INV-66's answers for this commitment, as D1 v269 `OrigineFonds` prints them; the account is
  // the file's (`bank_details` above).
  const [order] = await tx
    .select({ answers: t.subscription.answers })
    .from(t.subscription)
    .where(eq(t.subscription.id, sub.id))
  await tx
    .update(t.subscription)
    .set({
      answers: {
        ...(order?.answers as Record<string, unknown>),
        funds: {
          origin: 'subsidiary_dividends',
          explanation:
            'Dividendes versés en 2026 par les sociétés du groupe, au titre de l’exercice 2025.',
          otherPayer: null,
          by: MONTCLAR.preparer,
          at: daysBefore(now, 13).toISOString(),
        },
      },
    })
    .where(eq(t.subscription.id, sub.id))
  const sent = daysBefore(now, 3, 5)
  need(await submitFile(db, await paul(sent), MONTCLAR.file))
  await received(tx, sent, docs)
  const compliance = (at: Date) => as(user('staff-compliance'), 'backoffice', at)
  need(await startReview(db, await compliance(daysBefore(now, 3, 60)), MONTCLAR.file))
  // Compliance's review so far: the graph validated, then Hugues Montclar's powers.
  await validate(tx, { graph: daysBefore(now, 2), powers: daysBefore(now, 1) })
  return sub.id
}

/**
 * INV-64's cards as the preparer completed them before the file went: each person's identity
 * piece (an invented copy, `documents.ts`) read and written on the SAS's file (`file_person`),
 * their answer on a public function, Bastien Montclar's address; the people's item received.
 */
export async function people(
  tx: Tx,
  at: Date,
  storage: Storage | null,
  by: string = MONTCLAR.preparer,
) {
  let latest: string | null = null
  for (const who of ['hugues', 'aurelie', 'bastien'] as const) {
    const piece = MONTCLAR_PIECES[who]
    const documentId = seedId('document', key(`identite-${who}`))
    await tx.insert(t.document).values({
      id: documentId,
      class: 'kyc',
      category: PERSON_PIECE_CATEGORY,
      title: `${piece.label} (copie)`,
      holderId: MONTCLAR.holder,
      investorFileId: MONTCLAR.file,
      personId: MONTCLAR.persons[who],
      visibility: 'holder',
      ...(await checkpointFile(
        `demo/checkpoints/montclar-identite-${who}.pdf` as CheckpointDocumentKey,
        at,
        storage,
      )),
      source: 'demo',
      uploadedBy: by,
      createdAt: at,
    })
    latest = documentId
    const onFile = {
      identity: {
        birthDate: piece.birthDate,
        birthPlace: piece.birthPlace,
        nationalities: ['FR'],
      },
      idDocument: {
        type: piece.type,
        number: piece.number,
        expiresOn: piece.expiresOn,
        documentId,
        backDocumentId: null,
      },
      publicFunction: { isPep: false, closeToPep: false },
      sources: {
        identity: 'document' as const,
        idDocument: 'document' as const,
        residence: 'team' as const,
        publicFunction: 'team' as const,
      },
      updatedAt: at,
    }
    await tx
      .insert(t.filePerson)
      .values({
        id: seedId('file_person', key(`sas:${who}`)),
        investorFileId: MONTCLAR.file,
        personId: MONTCLAR.persons[who],
        ...onFile,
        createdAt: at,
      })
      .onConflictDoUpdate({
        target: [t.filePerson.investorFileId, t.filePerson.personId],
        set: onFile,
      })
  }
  // A beneficial owner owes his address (PRD INV-64): Bastien's, as the team gave it.
  await tx
    .update(t.person)
    .set({
      address: {
        line1: '12 rue de la Démonstration',
        postalCode: '69006',
        city: 'Lyon',
        country: 'FR',
      },
    })
    .where(eq(t.person.id, MONTCLAR.persons.bastien))
  await tx
    .update(t.requirement)
    .set({ status: 'received', documentId: latest, updatedAt: at })
    .where(
      and(
        eq(t.requirement.investorFileId, MONTCLAR.file),
        eq(t.requirement.kind, PERSON_PIECE_KIND),
      ),
    )
}

/** The file's items that its documents answer, received with them (BO-42, « Pièces »). */
export async function received(tx: Tx, at: Date, docs: Documents) {
  const answers: [string, string][] = [
    ['registration_extract', docs.kbis],
    ['articles_of_association', docs.statutesSas],
    ['ownership_chart', docs.capTable],
    ['signatory_powers', docs.appointment],
  ]
  for (const [kind, documentId] of answers) {
    await tx
      .update(t.requirement)
      .set({ status: 'received', documentId, updatedAt: at })
      .where(and(eq(t.requirement.investorFileId, MONTCLAR.file), eq(t.requirement.kind, kind)))
  }
}

/** The token the start link carries, read as the e-mail's reader would. */
async function sentToken(tx: Tx, config: InvitationConfig, email: string): Promise<string> {
  const [mail] = await tx
    .select({ params: t.outboxMessage.params })
    .from(t.outboxMessage)
    .where(and(eq(t.outboxMessage.recipientAddress, email)))
    .orderBy(desc(t.outboxMessage.createdAt))
    .limit(1)
  const { link } = unseal(config.secret, mail?.params.sealed as string) as { link: string }
  return new URL(link as string).searchParams.get('token') as string
}

/** The SAS's documents, as its preparer uploaded them. */
export type Documents = Record<
  'kbis' | 'statutesSas' | 'capTable' | 'appointment' | 'statutesSc' | 'selfCertification',
  string
>

/**
 * The SAS's file as its preparer declared it, with its documents: invented papers
 * (`documents.ts`, issue #28), whose bytes the restore writes under their keys.
 */
export async function file(
  tx: Tx,
  at: Date,
  storage: Storage | null,
  by: string = MONTCLAR.preparer,
): Promise<Documents> {
  const { hugues, aurelie } = MONTCLAR.persons
  // The SAS, its draft file and its register's identity are the seed's (LP 1's `subscriber`).
  const [registry] = await tx
    .select({ data: t.fileBlock.data })
    .from(t.fileBlock)
    .where(eq(t.fileBlock.id, seedId('file_block', key('sas:identity'))))
  const blocks: {
    kind: (typeof t.fileBlock.$inferInsert)['kind']
    data: Record<string, unknown>
  }[] = [
    {
      kind: 'identity',
      data: {
        ...(registry?.data as Record<string, unknown> | undefined),
        legalName: 'Corbélie Participations SAS',
        legalForm: 'Société par actions simplifiée',
        country: 'FR',
        city: 'Lyon',
        shareCapital: 200_000_000,
        // INV-60's « Continuer »: the kind its register proposed, confirmed by its preparer.
        entityKind: 'holding',
        officers: [
          { personId: hugues, role: 'president' },
          { personId: aurelie, role: 'chief_executive' },
        ],
        // INV-62's answers, as D1 v248 « section envoyée pour revue » prints them.
        answers: {
          purpose: 'Détenir et gérer les participations du groupe familial Montclar.',
          businessCountries: 'France',
          regulated: 'no',
          listed: 'no',
          balanceSheet: 'above',
          turnover: 'below',
          equity: 'below',
        },
      },
    },
    // The entity's declaration names both (BO-42, « Déclaration de l'entité »).
    {
      kind: 'beneficial_owners',
      data: {
        owners: [
          { personId: hugues, percentageBp: 6800 },
          { personId: aurelie, percentageBp: 4800 },
        ],
      },
    },
    { kind: 'tax_residence', data: { country: 'FR', fatca: 'non_us_entity', crs: 'passive_nfe' } },
    {
      kind: 'bank_details',
      data: { accountHolder: 'Corbélie Participations SAS', iban: FICTITIOUS_IBAN },
    },
  ]
  // The register's identity becomes the preparer's version 2, as a block saved in the portal.
  await tx
    .update(t.fileBlock)
    .set({ supersededAt: at })
    .where(eq(t.fileBlock.id, seedId('file_block', key('sas:identity'))))
  await tx.insert(t.fileBlock).values(
    blocks.map((b) => ({
      id: seedId('file_block', key(b.kind === 'identity' ? 'sas:identity:2' : `sas:${b.kind}`)),
      investorFileId: MONTCLAR.file,
      kind: b.kind,
      version: b.kind === 'identity' ? 2 : 1,
      data: b.data,
      source: 'holder' as const,
      enteredBy: by,
      createdAt: at,
    })),
  )
  const doc = async (slug: string, category: string, title: string) => {
    const id = seedId('document', key(slug))
    await tx.insert(t.document).values({
      id,
      class: 'kyc',
      category,
      title,
      holderId: MONTCLAR.holder,
      investorFileId: MONTCLAR.file,
      visibility: 'holder',
      ...(await checkpointFile(
        `demo/checkpoints/montclar-${slug}.pdf` as CheckpointDocumentKey,
        at,
        storage,
      )),
      source: 'demo',
      uploadedBy: by,
      createdAt: at,
    })
    return id
  }
  const docs: Documents = {
    kbis: await doc('kbis', 'registration_extract', 'Extrait Kbis'),
    statutesSas: await doc('statuts-sas', 'articles_of_association', 'Statuts de la SAS'),
    capTable: await doc('table-de-capitalisation', 'ownership_chart', 'Table de capitalisation'),
    appointment: await doc('pv-nomination', 'signatory_powers', 'Procès-verbal de nomination'),
    statutesSc: await doc(
      'statuts-sc',
      'articles_of_association',
      'Statuts de SC Montclar Patrimoine',
    ),
    selfCertification: await doc(
      'autocertification',
      'tax_self_certification',
      'Auto-certification fiscale',
    ),
  }
  // « Deux signataires, conjointement » comes from the SAS's statutes, article 14 (BO-42 block 4).
  await tx
    .update(t.holder)
    .set({ signatureRuleDocumentId: docs.statutesSas, signatureRuleReference: 'article 14' })
    .where(eq(t.holder.id, MONTCLAR.holder))
  // « Propositions à valider »: the AI read Bastien Montclar's share in the SC's statutes,
  // page 4. The graph's proposals are ownership links; powers are read apart (« Pouvoirs »).
  await tx.insert(t.relationship).values({
    id: MONTCLAR.proposed,
    fromPersonId: MONTCLAR.persons.bastien,
    toOrganisationId: MONTCLAR.sc,
    type: 'owns_capital',
    percentageBp: 4000,
    sourceDocumentId: docs.statutesSc,
    // A reading proposes, never validates (#889).
    proposedBy: 'reading',
    createdAt: at,
  })
  // INV-64: Bastien Montclar's card names him as the cap table reads him, nothing more (D1 v269).
  await tx
    .insert(t.filePerson)
    .values({
      id: seedId('file_person', key('sas:bastien')),
      investorFileId: MONTCLAR.file,
      personId: MONTCLAR.persons.bastien,
      sources: { identity: 'cap_table' },
      createdAt: at,
      updatedAt: at,
    })
    .onConflictDoNothing()
  await tx.insert(t.aiProposal).values({
    id: seedId('ai_proposal', key('bastien:owns_capital:sc')),
    userId: by,
    holderId: MONTCLAR.holder,
    tool: 'graph.propose_relationship',
    content: { relationshipId: MONTCLAR.proposed, documentId: docs.statutesSc, page: 4 },
    createdAt: at,
  })
  return docs
}

const linkId = (name: string) => seedId('relationship', key(name))
/** What compliance decided by the restore: the graph on day -2, Hugues Montclar's powers on -1. */
const DECIDED = {
  graph: [
    'hugues:usufruct:sc',
    'aurelie:bare_ownership:sc',
    'sc:owns_capital:sas',
    'hugues:owns_capital:sas',
    'hugues:beneficial_owner:sas',
  ],
  powers: ['hugues:legal_representative:sas'],
} as const

/**
 * The graph of BO-42 as its preparer declared it, every link proposed: the ownership links,
 * Hugues Montclar as beneficial owner (68 %), the two officers' powers. Aurélie Montclar as a
 * candidate owner (48 %) is computed by the rules from the validated graph: nothing is written
 * for her as owner.
 */
export async function links(tx: Tx, at: Date, docs: Documents) {
  const { hugues, aurelie } = MONTCLAR.persons
  const sc = MONTCLAR.sc
  const sas = MONTCLAR.entity
  const link = (name: string, row: Omit<typeof t.relationship.$inferInsert, 'id'>) => ({
    id: linkId(name),
    ...row,
    createdAt: at,
  })
  await tx.insert(t.relationship).values([
    link('hugues:usufruct:sc', {
      fromPersonId: hugues,
      toOrganisationId: sc,
      type: 'usufruct',
      percentageBp: 6000,
      sourceDocumentId: docs.statutesSc,
    }),
    link('aurelie:bare_ownership:sc', {
      fromPersonId: aurelie,
      toOrganisationId: sc,
      type: 'bare_ownership',
      percentageBp: 6000,
      sourceDocumentId: docs.statutesSc,
    }),
    link('sc:owns_capital:sas', {
      fromOrganisationId: sc,
      toOrganisationId: sas,
      type: 'owns_capital',
      percentageBp: 8000,
      sourceDocumentId: docs.capTable,
    }),
    link('hugues:owns_capital:sas', {
      fromPersonId: hugues,
      toOrganisationId: sas,
      type: 'owns_capital',
      percentageBp: 2000,
      sourceDocumentId: docs.capTable,
    }),
    link('hugues:beneficial_owner:sas', {
      fromPersonId: hugues,
      toOrganisationId: sas,
      type: 'beneficial_owner',
      percentageBp: 6800,
    }),
    // « Hugues Montclar, président »: his powers accepted on the Kbis extract.
    link('hugues:legal_representative:sas', {
      fromPersonId: hugues,
      toOrganisationId: sas,
      type: 'legal_representative',
      sourceDocumentId: docs.kbis,
    }),
    // « Aurélie Montclar, directrice générale »: her powers wait for compliance.
    link('aurelie:legal_representative:sas', {
      fromPersonId: aurelie,
      toOrganisationId: sas,
      type: 'legal_representative',
      sourceDocumentId: docs.appointment,
    }),
  ])
}

/**
 * Compliance's review so far: the ownership links validated and Hugues Montclar confirmed, then
 * his powers accepted; Bastien Montclar's link and Aurélie Montclar's powers wait.
 */
async function validate(tx: Tx, at: { graph: Date; powers: Date }) {
  for (const [phase, names] of [
    ['graph', DECIDED.graph],
    ['powers', DECIDED.powers],
  ] as const) {
    await tx
      .update(t.relationship)
      .set({ status: 'validated', validatedBy: user('staff-compliance'), validatedAt: at[phase] })
      .where(inArray(t.relationship.id, names.map(linkId)))
  }
}
