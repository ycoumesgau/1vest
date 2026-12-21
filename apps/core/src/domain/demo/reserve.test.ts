import { describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../documents/storage'
import { withNamesake } from '../files/live-screening'
import { JOURNEY_NAMESAKES, namesakeOf, plainName } from '../files/namesakes'
import { DEMO_PROVIDER } from '../files/screening'
import { FICTITIOUS_IBAN } from '../seed/people'
import { movedAddress } from './moved'
import { PIECES, type PieceClient, pieceFile, piecePaper, renewedPiece, STORE_MS } from './pieces'
import { yearsAfter } from './prepare'
import { LOOKALIKES, lookalikesNamed, personOf, RESERVE } from './reserve'
import { fileDone, fillIn, moveExample, type RunFile, stepsFor } from './run-file'
import { stepsOf } from './steps'

/**
 * The reserve of names and the look-alikes' namesakes (PRD 50, 6.4), the sample pieces made from
 * a file, and the steps of a journey to play read on its file (PRD 4.1, rule 3).
 */
describe('the reserve of names', () => {
  it('holds people of distinct names, none in a list, and look-alikes each with their namesake', async () => {
    const names = [...RESERVE, ...LOOKALIKES].map((p) => plainName(`${p.firstNames} ${p.lastName}`))
    expect(new Set(names).size).toBe(names.length)
    expect(lookalikesNamed()).toBe(true)
    for (const p of RESERVE) {
      const name = `${p.firstNames} ${p.lastName}`
      expect(await DEMO_PROVIDER.match({ id: 'x', kind: 'person', name }), name).toEqual([])
    }
  })

  it('serves a name again on the next round, born another day', () => {
    const first = personOf(LOOKALIKES, 1)
    const again = personOf(LOOKALIKES, 1 + LOOKALIKES.length)
    expect([again.lastName, again.birthDate === first.birthDate]).toEqual([first.lastName, false])
    expect(personOf(LOOKALIKES, 2 + 2 * LOOKALIKES.length).birthDate).not.toBe(
      personOf(LOOKALIKES, 2 + LOOKALIKES.length).birthDate,
    )
  })
})

describe('a look-alike’s namesake', () => {
  it('is found for the name, however written, and only for a person', async () => {
    const p = LOOKALIKES[1]
    const name = `${p?.firstNames} ${p?.lastName}`.toUpperCase()
    const found = await DEMO_PROVIDER.match({ id: 'x', kind: 'person', name })
    expect(found.map((m) => m.providerEntityId)).toEqual(['DEMO-NAMESAKE-J1-2'])
    expect(namesakeOf({ kind: 'company', name })).toBeNull()
  })

  it('joins the live answers marked as an example, a copy each time', () => {
    const name = JOURNEY_NAMESAKES[0]?.name as string
    const [added] = withNamesake({ kind: 'person', name }, [])
    if (!added) throw new Error('no namesake')
    expect(added.details?.example).toBe(true)
    ;(added.topics as string[]).push('changed')
    expect(namesakeOf({ kind: 'person', name })?.topics).toEqual(['role.pep'])
  })
})

const CLIENT: PieceClient = {
  civility: 'Mme',
  firstNames: 'Agathe',
  lastName: 'Fontanieu',
  birthDate: '1968-02-03',
  birthPlace: 'Lyon',
  address: { line1: '2 rue de la Démonstration', postalCode: '69003', city: 'Lyon' },
  idNumber: 'DEMO00000100',
  idIssuedOn: '2023-12-01',
  idExpiresOn: '2033-11-30',
  iban: FICTITIOUS_IBAN,
  bic: 'DEMOFRPP',
}

describe('a sample piece', () => {
  const client = CLIENT
  it('fails, under the chain’s lock, when the store does not answer in time', async () => {
    let asked = false
    const hung = {
      ...memoryStorage(),
      write: () => {
        asked = true
        return new Promise<void>(() => {})
      },
    }
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const made = pieceFile('r1', 'identity', client, new Date(), hung)
      const failed = made.then(
        () => false,
        () => true,
      )
      // pdf-lib's save yields by a zero timer every so many objects (a tagged PDF has more).
      while (!asked) await vi.advanceTimersByTimeAsync(0)
      vi.advanceTimersByTime(STORE_MS)
      expect(await failed).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('says the client’s name, is marked as an example, and names no account but the fictitious one', () => {
    for (const kind of PIECES) {
      const paper = piecePaper(kind, client, new Date('2026-12-07T09:00:00Z'))
      const words = JSON.stringify(paper)
      expect(paper.blocks[0], kind).toEqual({ kind: 'tag', text: 'Exemple de démonstration' })
      expect(words.includes('FONTANIEU') || words.includes('Fontanieu'), kind).toBe(true)
      for (const iban of words.match(/FR\d{2}(?: ?\d{4}){5} ?\d{3}/g) ?? [])
        expect(iban, kind).toBe(FICTITIOUS_IBAN)
    }
    expect(JSON.stringify(piecePaper('bank', client, new Date())).includes(FICTITIOUS_IBAN)).toBe(
      true,
    )
  })

  it('bears J6’s new address abroad, its country named, and a French one as before', () => {
    const at = new Date('2026-12-07T09:00:00Z')
    const abroad = JSON.stringify(
      piecePaper('address', { ...client, address: movedAddress('LU') }, at),
    )
    expect(abroad).toContain('14, rue de la Démonstration, L-1450 Luxembourg, Luxembourg')
    const home = JSON.stringify(piecePaper('address', client, at))
    expect(home).toContain(
      `${client.address.line1}, ${client.address.postalCode} ${client.address.city}"`,
    )
    // A country outside the table: its name for the city, for the visitor to correct.
    expect(movedAddress('JP')).toMatchObject({ postalCode: '', country: 'JP' })
    expect(movedAddress('JP').city).not.toBe('')
  })
})

const fileAt = (status: string, more: Partial<NonNullable<RunFile['order']>> = {}): RunFile => ({
  holderId: 'h',
  userId: 'u',
  name: 'Agathe Fontanieu',
  firstNames: 'Agathe',
  lastName: 'Fontanieu',
  sentToHolder: true,
  civility: 'Mme',
  order: {
    id: 'o',
    status,
    classId: 'c',
    attested: false,
    tested: false,
    checked: false,
    sectionsSent: false,
    graphValidated: false,
    committed: false,
    signatures: 0,
    ...more,
  },
  hit: null,
  review: null,
  introduction: null,
  ordersShown: false,
  redemption: null,
})

describe('a step of J1 read on its file', () => {
  it('is done once the order reaches it, and never on a refused order', () => {
    expect(fileDone('ordered', { ...fileAt('draft'), order: null })).toBe(false)
    expect(fileDone('ordered', fileAt('draft'))).toBe(true)
    expect(fileDone('attested', fileAt('draft'))).toBe(false)
    expect(fileDone('attested', fileAt('draft', { attested: true }))).toBe(true)
    // J3: the client's own test (INV-46), or an order past it.
    expect(fileDone('tested', fileAt('draft'))).toBe(false)
    expect(fileDone('tested', fileAt('draft', { attested: true }))).toBe(false)
    expect(fileDone('tested', fileAt('draft', { tested: true }))).toBe(true)
    expect(fileDone('tested', fileAt('awaiting_signature'))).toBe(false)
    expect(fileDone('tested', fileAt('under_review'))).toBe(true)
    expect(fileDone('sent', fileAt('awaiting_adviser'))).toBe(false)
    expect(fileDone('sent', fileAt('awaiting_signature'))).toBe(true)
    expect(fileDone('signed', fileAt('awaiting_signature'))).toBe(false)
    expect(fileDone('signed', fileAt('info_requested'))).toBe(true)
    expect(fileDone('checked', fileAt('under_review'))).toBe(false)
    expect(fileDone('checked', fileAt('under_review', { checked: true }))).toBe(true)
    expect(
      fileDone('cleared', { ...fileAt('under_review'), hit: { id: 'x', pending: true } }),
    ).toBe(false)
    expect(
      fileDone('cleared', { ...fileAt('under_review'), hit: { id: 'x', pending: false } }),
    ).toBe(true)
    expect(fileDone('cleared', fileAt('funded'))).toBe(true)
    expect(fileDone('issued', fileAt('funded'))).toBe(false)
    expect(fileDone('issued', fileAt('units_issued'))).toBe(true)
    expect(fileDone('ordered', fileAt('rejected'))).toBe(false)
  })

  it('is done for J10 on its update: reminded, sent, approved again', () => {
    const at = (status: string, reminded: boolean, sent: boolean): RunFile => ({
      ...fileAt('draft'),
      order: null,
      review: { id: 'f', status, sentToHolder: true, reminded, sent, moved: null, changed: false },
    })
    expect(fileDone('reminded', { ...fileAt('draft'), order: null })).toBe(false)
    expect(fileDone('reminded', at('update_due', false, false))).toBe(false)
    expect(fileDone('reminded', at('update_due', true, false))).toBe(true)
    // Sent without the adviser's reminder: the client did not wait for it.
    expect(fileDone('reminded', at('in_review', false, true))).toBe(true)
    expect(fileDone('updated', at('update_due', true, false))).toBe(false)
    expect(fileDone('updated', at('in_review', true, true))).toBe(true)
    expect(fileDone('renewed', at('in_review', true, true))).toBe(false)
    // Approved, never sent (its update not opened yet): not renewed.
    expect(fileDone('renewed', at('approved', false, false))).toBe(false)
    expect(fileDone('renewed', at('approved', true, true))).toBe(true)
  })

  it('is done for J6 on the change its client declared, then on its update sent', () => {
    const at = (
      moved: NonNullable<RunFile['review']>['moved'],
      sent = false,
      changed = moved !== null,
    ): RunFile => ({
      ...fileAt('draft'),
      order: null,
      review: {
        id: 'f',
        status: sent ? 'in_review' : 'update_due',
        sentToHolder: true,
        reminded: false,
        sent,
        moved,
        changed,
      },
    })
    expect(fileDone('declared', { ...fileAt('draft'), order: null })).toBe(false)
    expect(fileDone('declared', at(null))).toBe(false)
    // A new address at home is declared too: the step goes on (no dead end), without a country.
    expect(fileDone('declared', at(null, false, true))).toBe(true)
    expect(fileDone('declared', at({ country: 'LU', saved: false }))).toBe(true)
    expect(fileDone('updated', at({ country: 'LU', saved: true }))).toBe(false)
    expect(fileDone('updated', at({ country: 'LU', saved: true }, true))).toBe(true)
  })

  it('is done for J2 on its new client’s file: created, sent, entered, submitted, decided', () => {
    const at = (status: string, more: Partial<RunFile> = {}): RunFile => ({
      ...fileAt('draft'),
      order: null,
      sentToHolder: false,
      userId: null,
      review: {
        id: 'f',
        status,
        sentToHolder: false,
        reminded: false,
        sent: false,
        moved: null,
        changed: false,
      },
      ...more,
    })
    expect(fileDone('created', null)).toBe(false)
    expect(fileDone('created', at('draft'))).toBe(true)
    expect(fileDone('invited', at('draft'))).toBe(false)
    expect(fileDone('invited', at('draft', { sentToHolder: true }))).toBe(true)
    expect(fileDone('entered', at('draft'))).toBe(false)
    expect(fileDone('entered', at('draft', { userId: 'u' }))).toBe(true)
    for (const status of ['draft', 'update_due'])
      expect(fileDone('submitted', at(status))).toBe(false)
    for (const status of ['submitted', 'in_review', 'info_requested', 'approved', 'rejected'])
      expect(fileDone('submitted', at(status)), status).toBe(true)
    for (const status of ['draft', 'submitted', 'in_review'])
      expect(fileDone('decided', at(status)), status).toBe(false)
    // Approved, refused, or sent back with a question (BO-41's three decisions).
    for (const status of ['approved', 'rejected', 'info_requested'])
      expect(fileDone('decided', at(status)), status).toBe(true)
  })

  it('is done for J4 on her request: asked, proposed, welcomed by the firm, orders shown', () => {
    const at = (status: string | null, ordersShown = false): RunFile => ({
      ...fileAt('awaiting_signature'),
      introduction: status ? { id: 'i', status } : null,
      ordersShown,
    })
    expect(fileDone('asked', at(null))).toBe(false)
    expect(fileDone('asked', at('requested'))).toBe(true)
    for (const status of ['requested', 'declined', 'closed'])
      expect(fileDone('proposed', at(status)), status).toBe(false)
    for (const status of ['proposed', 'invited', 'accepted'])
      expect(fileDone('proposed', at(status)), status).toBe(true)
    expect(fileDone('welcomed', at('proposed'))).toBe(false)
    expect(fileDone('welcomed', at('invited'))).toBe(true)
    expect(fileDone('welcomed', at('accepted'))).toBe(true)
    // Accepted, her switch still off: the firm reads none of her direct orders yet.
    expect(fileDone('shown', at('accepted'))).toBe(false)
    expect(fileDone('shown', at('accepted', true))).toBe(true)
    // Her request's id in the back office's and the firm's pages.
    expect(fillIn('/mises-en-relation/:intro', { intro: 'i' })).toBe('/mises-en-relation/i')
    const [step] = stepsFor(
      [
        {
          app: 'backoffice',
          profile: 'p',
          at: '/mises-en-relation/:intro',
          reach: '^/mises-en-relation/:intro$',
        },
      ],
      at(null),
    )
    expect([step?.at, step?.reach]).toEqual(['/', '^$'])
  })

  it('chooses the class of the file’s order in BO-81’s example (J1, J3)', () => {
    for (const [journey, entry] of [
      ['J1', 'middle'],
      ['J3', 'client'],
    ] as const) {
      const steps = stepsFor(stepsOf(journey, entry), fileAt('approved', { classId: 'c-a' }))
      const example = steps
        .flatMap((s) => s.examples ?? [])
        .find((e) => e.page === '^/operations/centralisation$')
      expect(example?.fields, journey).toEqual({ part: 'c-a' })
    }
  })

  it('writes today as the partner portal takes a day: J2’s piece received', () => {
    const steps = stepsFor(
      stepsOf('J2', 'adviser'),
      fileAt('draft'),
      { clientEmail: null },
      new Date('2026-12-08T10:00:00Z'),
    )
    const fields = steps[1]?.examples?.[0]?.fields
    expect(fields?.['document.receivedOn']).toBe('08/12/2026')
  })

  it('gives J6’s update the new country’s tax residence, its certification left to tick', () => {
    const moved = { country: 'LU', saved: false }
    const steps = stepsFor(
      stepsOf('J6', 'client'),
      {
        ...fileAt('draft'),
        order: null,
        review: {
          id: 'f',
          status: 'update_due',
          sentToHolder: true,
          reminded: false,
          sent: false,
          moved,
          changed: true,
        },
      },
      { clientEmail: 'demo+parcours-1@example.test' },
      new Date('2026-12-14T18:00:00Z'),
      moveExample(moved),
    )
    const update = steps[1]?.examples?.find((e) => e.page === '^/profil/dossier/mise-a-jour$')
    expect(update?.piece).toEqual({ kind: 'address' })
    expect(update?.blocks).toEqual([
      { kind: 'tax_residence', data: { residences: [{ country: 'LU', tin: 'LU0000000000017' }] } },
    ])
    expect(JSON.stringify(update)).not.toContain('selfCertification')
    expect(steps[2]?.at).toBe('/conformite')
    expect(steps[2]?.reach).toBe('^/conformite(?:/dossiers/f)?$')
  })

  it('names the file in a step’s selector: J10’s « Relancer » on its client’s row', () => {
    const [remind] = stepsFor(stepsOf('J10', 'adviser'), fileAt('approved'))
    expect(remind?.points).toBe('[data-remind="h"]')
  })

  it('is done for J5 on her request: prepared, received, executed', () => {
    const at = (status: string | null): RunFile => ({
      ...fileAt('units_issued'),
      redemption: status ? { id: 'r', status } : null,
    })
    expect(fileDone('prepared', at(null))).toBe(false)
    expect(fileDone('prepared', at('draft'))).toBe(false)
    expect(fileDone('prepared', at('awaiting_confirmation'))).toBe(true)
    // Prepared, not yet confirmed by her code: not received.
    expect(fileDone('received', at('awaiting_confirmation'))).toBe(false)
    expect(fileDone('received', at('requested'))).toBe(true)
    expect(fileDone('executed', at('centralised'))).toBe(false)
    for (const status of ['executed', 'partly_executed', 'not_executed'])
      expect(fileDone('executed', at(status)), status).toBe(true)
    expect(fillIn('/portefeuille/rachats/:redemption', { redemption: 'r' })).toBe(
      '/portefeuille/rachats/r',
    )
  })

  it('is done for J7 on the LP team’s order: sent, graph, committed, signed, accepted', () => {
    expect(fileDone('sections_sent', fileAt('kyb_in_progress'))).toBe(false)
    expect(fileDone('sections_sent', fileAt('kyb_in_progress', { sectionsSent: true }))).toBe(true)
    expect(fileDone('graph_validated', fileAt('kyb_in_progress', { sectionsSent: true }))).toBe(
      false,
    )
    expect(fileDone('graph_validated', fileAt('kyb_in_progress', { graphValidated: true }))).toBe(
      true,
    )
    expect(fileDone('committed', fileAt('kyb_in_progress'))).toBe(false)
    expect(fileDone('committed', fileAt('kyb_in_progress', { committed: true }))).toBe(true)
    // One signature of the two the entity's rule asks: Hugues signed, not yet Aurélie.
    const once = fileAt('compliance_approved', { committed: true, signatures: 1 })
    expect([fileDone('first_signed', once), fileDone('cosigned', once)]).toEqual([true, false])
    expect(fileDone('first_signed', fileAt('compliance_approved'))).toBe(false)
    const signed = fileAt('signed', { committed: true, signatures: 2 })
    expect([fileDone('cosigned', signed), fileDone('accepted', signed)]).toEqual([true, false])
    expect(fileDone('accepted', fileAt('commitment_confirmed'))).toBe(true)
  })

  it('gives J10 a new identity piece, never the one that ended', () => {
    const now = new Date('2026-12-08T10:00:00Z')
    const ended = { ...CLIENT, idNumber: 'DEMO00000123', idExpiresOn: '2026-12-06' }
    const next = renewedPiece(ended, now)
    expect([next.idNumber, next.idIssuedOn, next.idExpiresOn]).toEqual([
      'DEMR00000123',
      '2026-11-26',
      '2036-11-25',
    ])
    const valid = { ...ended, idExpiresOn: '2026-12-08' }
    expect(renewedPiece(valid, now)).toBe(valid)
    // A card issued on 29 February runs ten years, to the 28th: never a day the calendar lacks.
    const leap = renewedPiece(ended, new Date('2028-03-12T10:00:00Z'))
    expect([leap.idIssuedOn, leap.idExpiresOn]).toEqual(['2028-02-29', '2038-02-28'])
    expect([yearsAfter('2028-02-29', -10), yearsAfter('2024-02-29', 10)]).toEqual([
      '2018-03-01',
      '2034-03-01',
    ])
  })

  it('opens its file’s pages, the space’s home while an id is not known yet', () => {
    expect(fillIn('/souscriptions/:order/montant', { order: 'o1' })).toBe(
      '/souscriptions/o1/montant',
    )
    const steps = stepsFor(
      stepsOf('J1', 'adviser'),
      { ...fileAt('draft'), order: null },
      {
        clientEmail: 'demo+parcours-0a1b2c3d4e@example.test',
      },
    )
    expect(steps.map((s) => s.at)).toEqual([
      '/clients/h',
      '/',
      '/',
      '/',
      '/',
      '/',
      '/operations',
      '/portefeuille',
    ])
    expect(steps[1]?.reach).toBe('^$')
    expect(steps[3]?.examples?.[0]?.fields).toEqual({
      email: 'demo+parcours-0a1b2c3d4e@example.test',
    })
    // The attestation's example names its day, in Paris.
    const later = stepsFor(
      stepsOf('J1', 'adviser'),
      fileAt('draft'),
      { clientEmail: null },
      new Date('2026-12-07T23:30:00Z'),
    )
    expect(later[1]?.examples?.[1]?.fields?.assessedOn).toBe('2026-12-08')
    expect(later[1]?.examples?.[1]?.piece).toEqual({ kind: 'suitability' })
  })

  it('opens the namesake to clear with its file, which BO-43 reads it from', () => {
    const review = {
      id: 'f',
      status: 'in_review',
      sentToHolder: true,
      reminded: false,
      sent: false,
      moved: null,
      changed: false,
    }
    const steps = stepsFor(stepsOf('J1', 'adviser'), {
      ...fileAt('signed'),
      hit: { id: 'x', pending: true },
      review,
    })
    expect(steps[5]?.at).toBe('/conformite/correspondances/x?dossier=f')
    // BO-80's way names the run's order (`SETTLE`).
    expect(steps[6]?.points?.includes('a[data-awaits][href$="ordre=o"]')).toBe(true)
    expect(steps[6]?.points?.includes(':order')).toBe(false)
    expect(new RegExp(steps[5]?.reach ?? '^$').test('/conformite/correspondances/x')).toBe(true)
  })
})
