import { and, desc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addFirmCompany, searchFirmCompanies } from '../clients/firm-companies'
import * as t from '../db/schema'
import { memoryStorage } from '../documents/storage'
import { seedId } from '../seed/ids'
import { type Kit, openKit, refusal, value } from '../test-kit'
import { openEntityFile } from './entity-file-adviser'
import { addOwnershipLink, getEntityOwnership } from './entity-ownership'
import { readEntityOwnership, readOwnershipProof } from './entity-ownership-reading'
import { getEntityPeople, savePersonCard } from './entity-people'
import { addPerson, removePerson } from './entity-person-add'
import { getEntityRegister } from './entity-register'
import { saveSignatureRule } from './entity-rule'

/**
 * #1290 (D2 v215 `PAR-22-societe-saisie` and `-cas`): what the adviser enters in a firm's company
 * file, by its holder, on the client's behalf (the graph, the people, the signature rule), and
 * what step 1 and step 2 read of the firm and of the register.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const user = (key: string) => seedId('user', key)
const LESCURE = seedId('holder', 'client-lescure')
const LESCURE_PERSON = seedId('person', 'client-lescure')
const LESTRADE = seedId('holder', 'client-lestrade')
const LESTRADE_SAS = '900000082'
const julien = () => kit.as(user('adviser'), 'partner')
const outsider = () => kit.as(user('other-adviser'), 'partner')

let company: { holderId: string; fileId: string }
const of = () => ({ holder: company.holderId })

beforeAll(async () => {
  company = value(
    await addFirmCompany(kit.db, await julien(), LESCURE, {
      company: { registration: '900000074' },
      entityKind: 'holding',
    }),
  )
  value(await openEntityFile(kit.db, await julien(), company.holderId))
})

describe('#1290 step 2: the adviser adds to the graph', () => {
  it('declares a link « Saisi par vous », read back as the adviser’s own', async () => {
    const w = await julien()
    const own = value(await getEntityOwnership(kit.db, w.rights, of()))
    const read = value(
      await addOwnershipLink(kit.db, w, of(), {
        kind: 'person',
        firstNames: 'Lou',
        lastName: 'Ferrazane',
        to: own.subject,
        type: 'owns_capital',
        percentBp: 1000,
      }),
    )
    const added = read.links.find((l) => l.type === 'owns_capital')
    expect(added).toMatchObject({ state: 'declared', percentBp: 1000 })
    expect(added?.declared?.by?.you).toBe(true)
    expect(added?.can.edit).toBe(true)
  })

  it('is refused to another firm (404) and to the investor side (404)', async () => {
    for (const w of [await outsider(), await kit.client()]) {
      expect(refusal(await addOwnershipLink(kit.db, w, of(), {}))).toMatchObject({ status: 404 })
    }
  })

  it('offers the file’s articles as the proof of a link, and reads them on the drop', async () => {
    const w = await julien()
    const storage = memoryStorage()
    const key = `holders/${company.holderId}/statuts-${Math.random()}.pdf`
    await storage.write?.(key, Buffer.from('%PDF-1.7\n% demonstration\n'))
    const [doc] = await kit.db
      .insert(t.document)
      .values({
        class: 'kyc',
        holderId: company.holderId,
        investorFileId: company.fileId,
        category: 'articles_of_association',
        title: 'Statuts de démonstration',
        fileName: 'statuts.pdf',
        storageKey: key,
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '0'.repeat(64),
        visibility: 'holder',
        source: 'demo',
      })
      .returning({ id: t.document.id })
    const own = value(await getEntityOwnership(kit.db, w.rights, of()))
    expect(own.documents).toContainEqual({
      id: doc?.id,
      title: 'statuts.pdf',
      kind: 'articles_of_association',
    })
    // Filed on its item, the articles are read: their associates proposed, dashed (D2 v215 4, 9).
    const [item] = await kit.db
      .update(t.requirement)
      .set({ status: 'received', documentId: doc?.id })
      .where(
        and(
          eq(t.requirement.investorFileId, company.fileId),
          eq(t.requirement.kind, 'articles_of_association'),
        ),
      )
      .returning({ id: t.requirement.id })
    const engine = {
      ownership: async () => ({
        links: [
          {
            holder: { kind: 'person' as const, firstNames: 'Jade', lastName: 'Statuts' },
            held: null,
            nature: 'owns_capital' as const,
            percent: 5,
            page: 7,
          },
        ],
      }),
    }
    value(await readEntityOwnership(kit.db, w, storage, engine, of(), { requirementId: item?.id }))
    const read = value(await getEntityOwnership(kit.db, w.rights, of()))
    const proposed = read.links.filter((l) => l.source?.documentId === doc?.id)
    expect(proposed).toEqual([
      expect.objectContaining({ state: 'proposed', percentBp: 500, type: 'owns_capital' }),
    ])
    // And as the proof of a link the adviser declares: its links read, nothing proposed.
    const proof = value(
      await readOwnershipProof(kit.db, w, storage, engine, of(), { documentId: doc?.id }),
    )
    expect(proof.links).toHaveLength(1)
  })

  it('compares with the register, its owners dated (« qui indique 100 % au … »)', async () => {
    const reg = value(await getEntityRegister(kit.db, (await julien()).rights, of()))
    expect(reg.owners).toEqual([
      expect.objectContaining({ personId: LESCURE_PERSON, percentBp: 10_000 }),
    ])
    expect(reg.owners?.[0]?.registeredOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})

describe('#1290 step 3: the adviser adds and changes people', () => {
  let added: string
  it('adds a person who is not a client, her piece left to the representative', async () => {
    const w = await julien()
    added = value(
      await addPerson(kit.db, w, of(), {
        roles: { signatory: true },
        firstNames: 'Lou',
        lastName: 'Ferrazane',
        entityFunction: 'Direction financière',
        birthDate: '1984-02-02',
      }),
    ).personId
    const people = value(await getEntityPeople(kit.db, w.rights, of()))
    const card = people.persons.find((p) => p.id === added)
    expect(card).toMatchObject({
      signatory: expect.anything(),
      entityFunction: 'Direction financière',
    })
    expect(card?.piece.status).toBe('requested')
    expect(card?.added?.byMe).toBe(true)
    // Declared at step 2 (10 %), her card is her node's: one person, not two (D2 v215 6, 7).
    const own = value(await getEntityOwnership(kit.db, w.rights, of()))
    expect(own.nodes.filter((n) => n.name === 'Lou Ferrazane').map((n) => n.id)).toEqual([added])
  })

  it('never takes the register’s representative over by his name: a new person, he stays', async () => {
    const w = await julien()
    // A link the adviser declares from him by name does not make him one of the adviser's own.
    const own = value(await getEntityOwnership(kit.db, w.rights, of()))
    value(
      await addOwnershipLink(kit.db, w, of(), {
        kind: 'person',
        firstNames: 'Thibault',
        lastName: 'Lescure',
        to: own.subject,
        type: 'owns_voting_rights',
        percentBp: 10_000,
      }),
    )
    const again = value(
      await addPerson(kit.db, w, of(), {
        roles: { signatory: true },
        firstNames: 'thibault',
        lastName: 'LESCURE',
        entityFunction: 'Homonyme',
        birthDate: '1990-03-03',
      }),
    ).personId
    expect(again).not.toBe(LESCURE_PERSON)
    value(await removePerson(kit.db, w, of(), again))
    const people = value(await getEntityPeople(kit.db, w.rights, of()))
    const lescure = people.persons.find((p) => p.id === LESCURE_PERSON)
    expect(lescure?.representative).toBe(true)
  })

  it('changes the function of the register’s legal representative, never his roles', async () => {
    const w = await julien()
    value(await savePersonCard(kit.db, w, of(), LESCURE_PERSON, { entityFunction: 'Président' }))
    // The register's and the graph's roles stay theirs: reported, never ticked over (INV-64).
    expect(
      refusal(
        await savePersonCard(kit.db, w, of(), LESCURE_PERSON, {
          roles: { representative: false, signatory: true, owner: false },
        }),
      ),
    ).toMatchObject({ status: 400, fields: { roles: 'read_only' } })
    const people = value(await getEntityPeople(kit.db, w.rights, of()))
    const card = people.persons.find((p) => p.id === LESCURE_PERSON)
    expect(card?.entityFunction).toBe('Président')
    expect(card?.representative).toBe(true)
  })

  it('chooses two signatories together before any proof is read: the rule saved, its item owed', async () => {
    const w = await julien()
    const saved = await saveSignatureRule(kit.db, w, of(), {
      kind: 'two_of_n',
      people: [LESCURE_PERSON, added],
    })
    expect(saved).toMatchObject({ ok: true, value: { kind: 'two_of_n' } })
    const [held] = await kit.db
      .select({ rule: t.holder.signatureRule, doc: t.holder.signatureRuleDocumentId })
      .from(t.holder)
      .where(eq(t.holder.id, company.holderId))
    expect(held).toEqual({ rule: 'two_of_n', doc: null })
    const [item] = await kit.db
      .select({ status: t.requirement.status })
      .from(t.requirement)
      .where(
        and(
          eq(t.requirement.investorFileId, company.fileId),
          eq(t.requirement.kind, 'signatory_powers'),
        ),
      )
      .orderBy(desc(t.requirement.createdAt))
      .limit(1)
    expect(item?.status).toBe('requested')
    const people = value(await getEntityPeople(kit.db, w.rights, of()))
    expect(people.rule).toMatchObject({ kind: 'two_of_n', document: null, reference: null })
  })

  it('still asks the investor side for the proof with the rule (400)', async () => {
    // The team's « Règle de signature » keeps its proof (D1 (suite) v31 14): only the adviser
    // chooses a rule before the proof is read.
    const hugues = await kit.as(user('montclar-hugues'), 'investor')
    const refused = refusal(
      await saveSignatureRule(
        kit.db,
        hugues,
        { holder: seedId('holder', 'montclar-sas') },
        {
          kind: 'one_of_n',
          people: [seedId('person', 'montclar-hugues')],
        },
      ),
    )
    expect(refused).toMatchObject({ status: 400 })
  })

  it('puts a proof received back to owed when the rule is saved again without one', async () => {
    const w = await julien()
    const [doc] = await kit.db
      .insert(t.document)
      .values({
        class: 'kyc',
        holderId: company.holderId,
        investorFileId: company.fileId,
        category: 'signatory_powers',
        title: 'Délégation de démonstration',
        fileName: 'delegation.pdf',
        storageKey: `holders/${company.holderId}/delegation-${Math.random()}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '0'.repeat(64),
        visibility: 'holder',
        source: 'demo',
      })
      .returning({ id: t.document.id })
    const item = async () =>
      (
        await kit.db
          .select({ status: t.requirement.status, doc: t.requirement.documentId })
          .from(t.requirement)
          .where(
            and(
              eq(t.requirement.investorFileId, company.fileId),
              eq(t.requirement.kind, 'signatory_powers'),
            ),
          )
          .orderBy(desc(t.requirement.createdAt))
          .limit(1)
      )[0]
    value(
      await saveSignatureRule(kit.db, w, of(), {
        kind: 'delegation',
        people: [LESCURE_PERSON],
        limit: 1_000_000,
        proof: { kind: 'delegation', documentId: doc?.id },
      }),
    )
    expect(await item()).toEqual({ status: 'received', doc: doc?.id })
    // The delegation proves a delegation, not two signatories together: owed again.
    value(
      await saveSignatureRule(kit.db, w, of(), {
        kind: 'two_of_n',
        people: [LESCURE_PERSON, added],
      }),
    )
    expect(await item()).toEqual({ status: 'requested', doc: null })
  })
})

describe('#1290 step 1: a company another firm follows, or this firm', () => {
  it('names who follows it in this firm, and the client whose record opens', async () => {
    const found = value(await searchFirmCompanies(kit.db, await julien(), LESCURE, '900000074'))
    const [c] = found.companies
    expect(c).toMatchObject({ reason: 'in_firm', holderId: company.holderId })
    expect(c?.followed?.client).toEqual({ holderId: LESCURE, name: 'Thibault Lescure' })
    expect(c?.followed?.adviser?.name).toBeTruthy()
  })

  it('reads his record in this firm only, never his record in another firm', async () => {
    const other = (await outsider()).rights.firms[0]?.adviserFirmId as string
    await kit.db.insert(t.holder).values({
      type: 'person',
      personId: LESCURE_PERSON,
      adviserFirmId: other,
      channelOfOrigin: 'advised',
    })
    // His record here rewritten after: the other firm's row comes first to a scan by person.
    await kit.db.update(t.holder).set({ updatedAt: new Date() }).where(eq(t.holder.id, LESCURE))
    const found = value(await searchFirmCompanies(kit.db, await julien(), LESCURE, '900000074'))
    expect(found.companies[0]?.followed?.client?.holderId).toBe(LESCURE)
  })

  it('refuses a company another firm follows, saying nothing of that firm', async () => {
    const other = (await outsider()).rights.firms[0]?.adviserFirmId as string
    const [org] = await kit.db
      .insert(t.organisation)
      .values({
        kind: 'legal_entity',
        legalName: 'Lestrade Patrimoine SAS',
        registrationNumber: LESTRADE_SAS,
      })
      .returning({ id: t.organisation.id })
    await kit.db.insert(t.holder).values({
      type: 'legal_entity',
      organisationId: org?.id as string,
      adviserFirmId: other,
      channelOfOrigin: 'advised',
    })
    const found = value(await searchFirmCompanies(kit.db, await julien(), LESTRADE, LESTRADE_SAS))
    expect(found.companies).toEqual([
      expect.objectContaining({ reason: 'other_firm', selectable: false, holderId: null }),
    ])
    expect(found.companies[0]?.followed ?? null).toBeNull()
    const add = refusal(
      await addFirmCompany(kit.db, await julien(), LESTRADE, {
        company: { registration: LESTRADE_SAS },
        entityKind: 'holding',
      }),
    )
    expect(add).toMatchObject({ status: 409, fields: { company: 'other_firm' } })
  })
})
