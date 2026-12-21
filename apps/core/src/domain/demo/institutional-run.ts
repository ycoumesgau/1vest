import { and, eq, isNull } from 'drizzle-orm'
import { loadRights } from '../access/authorize'
import { recordAccountCreated, type Transaction } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Storage } from '../documents/storage'
import { sendSection } from '../institutional/entity-file'
import { actOnOwnershipLink } from '../institutional/entity-ownership'
import { ownershipView } from '../institutional/entity-ownership-view'
import { saveEntityTax } from '../institutional/entity-tax'
import { type Outcome, Refused, wrongStatus } from '../outcome'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { act, createInstitutional } from '../subscriptions/service'
import { record, type Tx, writer } from '../write'
import { type CheckpointDocumentKey, checkpointFile } from './documents'
import { file, links, MONTCLAR, people, received } from './montclar'

/** Hugues Montclar, the group's president and team administrator: J7's LP (D1's demo profile). */
export const J7_LP = seedId('user', 'montclar-hugues')
/** Aurélie Montclar, managing director, the entity's second signatory: an account the run gives. */
export const J7_SIGNER = seedId('user', 'montclar-aurelie')
/** Scale-up IV's class I, the one an LP subscribes. */
const SCALE_UP_IV_I = shareClassId('onevest-scale-up-fund-iv', 'I')

function need<T>(outcome: Outcome<T>): T {
  if (!outcome.ok) throw new Refused(outcome)
  return outcome.value
}

const DAY = 86_400_000

/**
 * Hugues and Aurélie Montclar's addresses (INV-64), as the seed gives them (`seed/people.ts`): a
 * row made before the seed gave them has none (production's, 15 December 2026).
 */
const J7_ADDRESSES: [string, t.Address][] = [
  [
    MONTCLAR.persons.hugues,
    { line1: '3 montée de la Démonstration', postalCode: '69001', city: 'Lyon', country: 'FR' },
  ],
  [
    MONTCLAR.persons.aurelie,
    { line1: '41 cours de la Démonstration', postalCode: '69006', city: 'Lyon', country: 'FR' },
  ],
]

/**
 * J7 « Souscrire comme investisseur institutionnel » (S-C), as its start prepares it, played once
 * for everyone between two resets as J8 and J9 are (PRD 50, 6.6): Hugues Montclar opened Scale-up
 * IV's subscription for the group (INV-60, « Souscrire » of an LP) and chose Corbélie
 * Participations SAS; the team then filled the entity's file with its papers, as BO-94's
 * institutional checkpoint does (`montclar.ts`): identity and ownership, the graph, the people's
 * identity pieces and addresses, the persons' tax numbers, the origin of the funds; « Détention
 * et contrôle » sent. The visitor sends three sections (INV-61), compliance validates the graph
 * (BO-42), the visitor answers and signs the tax form (INV-65) and sends it, then commits.
 */
export async function prepareInstitutionalRun(
  tx: Tx,
  now: Date,
  storage: Storage | null,
  /** The run's address: Aurélie Montclar's, the second signatory, who signs from the mailbox. */
  clientEmail: string,
): Promise<{ holderId: string }> {
  const db = tx as unknown as Database
  const me = async (at: Date) =>
    writer(await loadRights(tx, { sessionId: 'demo', userId: J7_LP, audience: 'investor' }), {
      now: at,
    })
  // Played once between two resets (PRD 50, 6.6); a checkpoint restored with Corbélie's order
  // (`institutional_in_progress`) leaves nothing to start either.
  const [held] = await tx
    .select({ id: t.subscription.id })
    .from(t.subscription)
    .where(eq(t.subscription.holderId, MONTCLAR.holder))
    .limit(1)
  if (held) throw new Refused(wrongStatus('played'))
  const opened = new Date(now.getTime() - 2 * DAY)
  const sub = need(
    await createInstitutional(db, await me(opened), {
      clientGroupId: MONTCLAR.group,
      fundId: MONTCLAR.growthIv,
      amount: MONTCLAR.amount,
      shareClassId: SCALE_UP_IV_I,
    }),
  )
  need(
    await act(db, await me(new Date(opened.getTime() + 60_000)), sub.id, 'select_vehicle', {
      holderId: MONTCLAR.holder,
      shareClassId: SCALE_UP_IV_I,
    }),
  )
  const filled = new Date(now.getTime() - DAY)
  const docs = await file(tx, filled, storage, J7_LP)
  await links(tx, filled, docs)
  // The KYB opened, as the team's first section sent opens it: the file's items are asked.
  need(await act(db, await me(filled), sub.id, 'start_kyb'))
  await people(tx, filled, storage, J7_LP)
  // INV-64: the two officers' addresses, which their beneficial ownership asks; without them
  // « Personnes » owes an answer and cannot be sent (the replay of 15 December 2026).
  for (const [id, address] of J7_ADDRESSES)
    await tx
      .update(t.person)
      .set({ address })
      .where(and(eq(t.person.id, id), isNull(t.person.address)))
  // INV-65's form is the visitor's to sign (step 3): the start files no paper copy of it, which
  // would sit beside the signed one unanswered.
  await tx.delete(t.document).where(eq(t.document.id, docs.selfCertification))
  // INV-65: the persons' tax numbers, as the team typed them (the page's field takes no example);
  // the three questions, the signer and the signature are the visitor's (step 3), once
  // compliance validated the graph (step 2).
  need(
    await saveEntityTax(db, await me(filled), sub.id, {
      controlling: [
        { personId: MONTCLAR.persons.hugues, tin: '1 58 03 069 123 45' },
        { personId: MONTCLAR.persons.aurelie, tin: '2 86 06 069 234 56' },
        { personId: MONTCLAR.persons.bastien, tin: '1 89 09 069 345 67' },
      ],
    }),
  )
  // INV-66's answers for this commitment, as D1 v269 `OrigineFonds` prints them.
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
          by: J7_LP,
          at: filled.toISOString(),
        },
      },
    })
    .where(eq(t.subscription.id, sub.id))
  // …and the entity's block they fill (INV-66, read by INV-68's summary and BO-22's line 17).
  await tx.insert(t.fileBlock).values({
    id: seedId('file_block', 'montclar-sas:wealth_and_source_of_funds'),
    investorFileId: MONTCLAR.file,
    kind: 'wealth_and_source_of_funds',
    version: 1,
    data: { sourceOfFunds: ['subsidiary_dividends'] },
    source: 'holder',
    enteredBy: J7_LP,
    createdAt: filled,
  })
  await received(tx, filled, docs)
  // The items the checkpoint leaves to provide, each answered by its paper.
  for (const [kind, slug, title] of MORE) {
    const id = seedId('document', `montclar-${slug}`)
    await tx.insert(t.document).values({
      id,
      class: 'kyc',
      category: kind,
      title,
      holderId: MONTCLAR.holder,
      investorFileId: MONTCLAR.file,
      visibility: 'holder',
      ...(await checkpointFile(
        `demo/parcours/montclar-${slug}.pdf` as CheckpointDocumentKey,
        filled,
        storage,
      )),
      source: 'demo',
      uploadedBy: J7_LP,
      createdAt: filled,
    })
    await tx
      .update(t.requirement)
      .set({ status: 'received', documentId: id, updatedAt: filled })
      .where(and(eq(t.requirement.investorFileId, MONTCLAR.file), eq(t.requirement.kind, kind)))
  }
  // INV-72: the signatories of the entity, as its team administrator names them, its president
  // and its managing director (statutes, article 14, two jointly). Aurélie Montclar had no access:
  // she is given one at the run's address, where her codes arrive (PRD 50, 6.4).
  await tx.insert(t.appUser).values({
    id: J7_SIGNER,
    email: clientEmail,
    personId: seedId('person', 'montclar-aurelie'),
    audience: 'investor',
    displayName: 'Aurélie Montclar',
    noticeAcceptedAt: filled,
    createdAt: filled,
  })
  // The trail of an account and rights the team gives (INV-72): the same lines as an invitation.
  await recordAccountCreated(tx as unknown as Transaction, J7_SIGNER, filled, 'invitation')
  const team = await me(filled)
  for (const [key, userId] of [
    ['montclar-hugues', J7_LP],
    ['montclar-aurelie', J7_SIGNER],
  ] as const) {
    const id = seedId('access_grant', `${key}:montclar-sas:signatory`)
    await tx.insert(t.accessGrant).values({
      id,
      userId,
      scope: 'holder',
      holderId: MONTCLAR.holder,
      role: 'signatory',
      grantedBy: J7_LP,
      startsAt: filled,
      createdAt: filled,
    })
    await record(tx, team, {
      subjectType: 'access_grant',
      subjectId: id,
      holderId: MONTCLAR.holder,
      action: 'team.right_changed',
      after: { userId, scope: 'holder', role: 'signatory' },
    })
  }
  // « Détention et contrôle » sent, the first section, as INV-63's page sends it: the send waits
  // while a reading's proposal does (D1 (suite) v30 6), so the team validates each one first,
  // which declares it to compliance (D3 v224); the other four sections are the visitor's (step 1).
  const graph = await ownershipView(db, { id: MONTCLAR.file, holderId: MONTCLAR.holder }, filled)
  for (const l of graph?.links.filter((x) => x.state === 'proposed') ?? [])
    need(await actOnOwnershipLink(db, await me(filled), sub.id, l.id, 'validate', {}))
  need(await sendSection(db, await me(filled), sub.id, 'ownership'))
  return { holderId: MONTCLAR.holder }
}

/** J7's client in the guide (`guided.ts`): Aurélie Montclar, who signs from the mailbox. */
export const J7_CLIENT = {
  userId: J7_SIGNER,
  name: 'Aurélie Montclar',
  firstNames: 'Aurélie',
  lastName: 'Montclar',
  civility: 'Mme',
} as const

/** The items J7's papers answer (`documents.ts`, `J7_DOCUMENT_KEYS`): kind, file, title. */
const MORE: [string, string, string][] = [
  ['annual_accounts', 'comptes-annuels', 'Comptes annuels 2025'],
  [
    'beneficial_owners_declaration',
    'declaration-beneficiaires',
    'Déclaration des bénéficiaires effectifs',
  ],
  ['share_register', 'registre-titres', 'Registre des mouvements de titres'],
  ['bank_statement_header', 'releve-bancaire', 'Relevé de compte (en-tête)'],
  ['source_of_funds_statement', 'origine-des-fonds', 'Attestation sur l’origine des fonds'],
]
