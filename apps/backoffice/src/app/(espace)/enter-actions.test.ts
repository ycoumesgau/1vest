import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core`, Next's redirect and cache, and the words stood in for: what the actions send, and
// what they refuse before `core` is asked.
const core = vi.hoisted(() => ({
  subscriptionOf: vi.fn(),
  holderOf: vi.fn(),
  write: vi.fn(),
  bo: { file: vi.fn(), holderDocuments: vi.fn(), fileChoices: vi.fn() },
}))
vi.mock('../../lib/core', () => core)
vi.mock('../../lib/say', () => ({
  words: async () => ({ say: (key: string) => (key.startsWith('bo.enter.') ? `<${key}>` : '') }),
}))
vi.mock('../../lib/holders', () => ({ parisDay: () => '2026-11-30', parisHour: () => '12:00' }))
const cache = vi.hoisted(() => ({ revalidatePath: vi.fn() }))
vi.mock('next/cache', () => cache)
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))

const { enterAction, fileReceived, prepareReceived, readReceived, removeReceived } = await import(
  './enter-actions'
)

const order = { id: 's1', holderId: 'h1', status: 'under_review', paperSignature: null }
const file = {
  id: 'f/1',
  staffEnters: ['contact', 'tax_residence'],
  blocks: [{ kind: 'contact', data: { phone: '+33600000001', address: { line1: 'Avant' } } }],
}
const piece = {
  id: 'd1',
  category: 'correspondence',
  subscriptionId: 's1',
  source: 'email',
  uploadedBySide: 'staff',
}

const form = (over: Record<string, string> = {}) => {
  const data = new FormData()
  const values = {
    subscription: 's1',
    back: '/souscriptions/s1?onglet=controle',
    entry: 'residence',
    source: 'email',
    documentId: 'd1',
    received: '30/11/2026',
    reason: 'Changement d’adresse.',
    line1: '8 rue des Tanneurs',
    line2: '',
    postalCode: '69005',
    city: 'Lyon',
    country: 'FR',
    ...over,
  }
  for (const [k, v] of Object.entries(values)) data.set(k, v)
  return data
}

beforeEach(() => {
  core.subscriptionOf.mockReset().mockResolvedValue(order)
  core.holderOf.mockReset().mockResolvedValue({ id: 'h1', file: { id: 'f/1' } })
  core.bo.file.mockReset().mockResolvedValue(file)
  core.bo.holderDocuments.mockReset().mockResolvedValue([piece])
  core.bo.fileChoices.mockReset().mockResolvedValue({ proofMaxMonths: 3 })
  core.write.mockReset().mockResolvedValue({ status: 200, body: {} })
})

describe('the server actions of « Saisir pour le compte de »', () => {
  it('saves the entry on the holder’s file, from the order, then says it on the page', async () => {
    await expect(enterAction(null, form())).rejects.toThrow(
      'redirect /souscriptions/s1?onglet=controle&fait=enter.residence',
    )
    expect(core.write).toHaveBeenCalledWith(
      'files/f%2F1/blocks/contact',
      {
        data: {
          phone: '+33600000001',
          address: {
            line1: '8 rue des Tanneurs',
            postalCode: '69005',
            city: 'Lyon',
            country: 'FR',
          },
        },
        source: 'email',
        receivedAt: '2026-11-30',
        reason: 'Changement d’adresse.',
        // The piece received, held by `core` until this save publishes it (#344).
        documentId: 'd1',
      },
      'PUT',
    )
  })

  it('sends the proof of address with it, at BO-94’s age, and says so (D3 v138 `-etats`)', async () => {
    const said = async (over: Record<string, string>) => {
      const thrown = await enterAction(null, form(over)).catch((e: Error) => e.message)
      return typeof thrown === 'string' ? thrown.replace(/^.*fait=/, '') : thrown
    }
    const proof = { proofType: 'energy_bill', proofDate: '05/11/2026' }
    expect(await said(proof)).toBe('enter.residence.proof')
    expect(core.write.mock.lastCall?.[1]).toMatchObject({
      data: {
        proof: { type: 'energy_bill', date: '2026-11-05', documentId: 'd1', source: 'email' },
      },
    })
    // Received on 30/11, a bill of 02/08 is older than three months: saved as without a proof,
    // the file's own kept, and never said received.
    core.bo.file.mockResolvedValue({
      ...file,
      blocks: [{ kind: 'contact', data: { proof: { type: 'water_bill', documentId: 'old' } } }],
    })
    expect(await said({ ...proof, proofDate: '02/08/2026' })).toBe('enter.residence')
    expect(core.write.mock.lastCall?.[1].data.proof).toEqual({
      type: 'water_bill',
      documentId: 'old',
    })
    // Six months in BO-94 keep it.
    core.bo.fileChoices.mockResolvedValue({ proofMaxMonths: 6 })
    expect(await said({ ...proof, proofDate: '02/08/2026' })).toBe('enter.residence.proof')
    // A home insurance certificate is held to its own months (BO-94), not the bills'.
    const insurance = { ...proof, proofType: 'home_insurance', proofDate: '02/08/2026' }
    core.bo.fileChoices.mockResolvedValue({ proofMaxMonths: 3, homeInsuranceMonths: 12 })
    expect(await said(insurance)).toBe('enter.residence.proof')
    core.bo.fileChoices.mockResolvedValue({ proofMaxMonths: 12, homeInsuranceMonths: 3 })
    expect(await said(insurance)).toBe('enter.residence')
    // BO-94 not read: refused, never saved on another age than the dialog showed.
    core.bo.fileChoices.mockResolvedValue(null)
    core.write.mockClear()
    expect(await enterAction(null, form(proof))).toMatchObject({ error: 'failed' })
    expect(core.write).not.toHaveBeenCalled()
    // Without a proof, nothing more is said, and BO-94 is not asked.
    core.bo.fileChoices.mockClear()
    expect(await said({})).toBe('enter.residence')
    expect(core.bo.fileChoices).not.toHaveBeenCalled()
  })

  it('reads each form’s fields by the block’s names, and every origin ticked', async () => {
    const wealth = {
      professionalStatus: 'employee',
      profession: 'Pharmacienne',
      sector: 'naf_q',
      incomeBand: 'a',
      netWealthBand: 'b',
      financialAssetsBand: 'c',
      debtServiceBand: 'd',
      sourceOfFunds: ['savings'],
    }
    core.bo.file.mockResolvedValue({
      ...file,
      staffEnters: ['contact', 'wealth_and_source_of_funds'],
      blocks: [...file.blocks, { kind: 'wealth_and_source_of_funds', data: wealth }],
    })
    const saved = async (over: Record<string, string>, origins: string[] = []) => {
      core.write.mockClear()
      const data = form(over)
      for (const o of origins) data.append('sourceOfFunds', o)
      await expect(enterAction(null, data)).rejects.toThrow('redirect')
      const [path, body] = core.write.mock.calls[0] ?? []
      return { path, data: (body as { data: Record<string, unknown> }).data }
    }
    // « Dirigeante d’entreprise »: the company is read.
    expect(
      await saved({
        entry: 'work',
        professionalStatus: 'executive',
        profession: 'Gérante',
        sector: 'naf_g',
        company: 'Officine Laborderie',
      }),
    ).toEqual({
      path: 'files/f%2F1/blocks/wealth_and_source_of_funds',
      data: {
        ...wealth,
        professionalStatus: 'executive',
        profession: 'Gérante',
        sector: 'naf_g',
        company: 'Officine Laborderie',
      },
    })
    // Two origins and « Précisez ».
    const origin = await saved({ entry: 'origin', sourceOfFundsDetail: 'Un prix littéraire.' }, [
      'savings',
      'other',
    ])
    expect(origin.data.sourceOfFunds).toEqual(['savings', 'other'])
    expect(origin.data.sourceOfFundsDetail).toBe('Un prix littéraire.')
    // The four bands.
    const means = await saved({
      entry: 'means',
      incomeBand: 'e',
      netWealthBand: 'f',
      financialAssetsBand: 'g',
      debtServiceBand: 'h',
    })
    expect(means.data).toMatchObject({
      incomeBand: 'e',
      netWealthBand: 'f',
      financialAssetsBand: 'g',
      debtServiceBand: 'h',
      professionalStatus: 'employee',
    })
    // The countries of tax residence, in their order.
    core.bo.file.mockResolvedValue({
      ...file,
      staffEnters: ['contact', 'tax_residence'],
      blocks: [
        ...file.blocks,
        { kind: 'tax_residence', data: { residences: [{ country: 'FR' }] } },
      ],
    })
    const tax = await saved({
      entry: 'tax',
      'residence.0.country': 'FR',
      'residence.0.mode': 'tin',
      'residence.0.tin': '1234567890123',
      'residence.1.country': 'BE',
      'residence.1.mode': 'none',
      'residence.1.reason': 'other',
      'residence.1.other': 'Égaré.',
    })
    expect(tax).toEqual({
      path: 'files/f%2F1/blocks/tax_residence',
      data: {
        residences: [
          { country: 'FR', tin: '1234567890123' },
          { country: 'BE', noTinReason: 'other', noTinOther: 'Égaré.' },
        ],
      },
    })
    // A sixth country is said, not cut.
    const six = Object.fromEntries(
      ['FR', 'BE', 'PT', 'IT', 'ES', 'DE'].flatMap((c, i) => [
        [`residence.${i}.country`, c],
        [`residence.${i}.mode`, 'none'],
        [`residence.${i}.reason`, 'not_yet_received'],
      ]),
    )
    core.write.mockClear()
    await expect(enterAction(null, form({ entry: 'tax', ...six }))).resolves.toMatchObject({
      error: 'invalid.residences.too_many',
    })
    expect(core.write).not.toHaveBeenCalled()
    // The mobile, over the contact block as the back office reads it.
    const phone = await saved({ entry: 'phone', phone: '+33 6 00 00 00 42' })
    expect(phone).toEqual({
      path: 'files/f%2F1/blocks/contact',
      data: { phone: '+33600000042', address: { line1: 'Avant' } },
    })
  })

  it('reads the identity and the account by their names, from a piece only (D3 v133)', async () => {
    const person = {
      civility: 'Mme',
      lastName: 'Laborderie',
      birthName: 'Laborderie',
      firstNames: 'Jeanne',
      birthDate: '1981-06-03',
      birthCountry: 'FR',
      birthCommune: '69123',
      birthDepartment: '69',
      birthPlace: 'Lyon',
      nationalities: ['FR'],
    }
    core.bo.file.mockResolvedValue({
      ...file,
      staffEnters: ['contact', 'identity', 'bank_details'],
      blocks: [
        ...file.blocks,
        { kind: 'identity', data: person },
        { kind: 'bank_details', data: { iban: 'FR00', jointAccount: true } },
      ],
    })
    const typed = {
      'id.type': 'passport',
      'id.number': 'X4RT7HQ29',
      'id.issuingCountry': 'FR',
      'id.issuedOn': '21/10/2026',
      'id.expiresOn': '20/10/2036',
      'id.civility': 'Mme',
      'id.lastName': 'Martin',
      'id.birthName': 'Laborderie',
      'id.firstNames': 'Jeanne',
      'id.birthDate': '03/06/1981',
      'id.birthCountry': 'FR',
      'id.birthCommune': '69123',
      'id.birthPlace': 'Lyon',
      'id.nationality': 'FR',
      'id.other': 'no',
      'id.nationality2': 'BE',
    }
    await expect(
      enterAction(null, form({ entry: 'identity', source: 'post', ...typed })),
    ).rejects.toThrow('redirect /souscriptions/s1?onglet=controle&fait=enter.identity')
    expect(core.write).toHaveBeenLastCalledWith(
      'files/f%2F1/blocks/identity',
      {
        data: {
          ...person,
          birthDepartment: undefined,
          lastName: 'Martin',
          idDocument: {
            type: 'passport',
            number: 'X4RT7HQ29',
            issuingCountry: 'FR',
            issuedOn: '2026-10-21',
            expiresOn: '2036-10-20',
            documentId: 'd1',
            source: 'post',
            receivedOn: '2026-11-30',
          },
        },
        source: 'post',
        receivedAt: '2026-11-30',
        reason: 'Changement d’adresse.',
        documentId: 'd1',
      },
      'PUT',
    )
    const bank = {
      entry: 'bank',
      'bank.iban': 'FR76 3000 6000 0112 3456 7890 189',
      'bank.bic': 'AGRIFRPPXXX',
      'bank.accountHolder': 'Jeanne Laborderie',
    }
    await expect(enterAction(null, form(bank))).rejects.toThrow('redirect')
    expect(core.write).toHaveBeenLastCalledWith(
      'files/f%2F1/blocks/bank_details',
      expect.objectContaining({
        data: {
          iban: 'FR7630006000011234567890189',
          bic: 'AGRIFRPPXXX',
          accountHolder: 'Jeanne Laborderie',
          jointAccount: false,
          documentId: 'd1',
          source: 'email',
          receivedOn: '2026-11-30',
        },
        // The piece its data names is held: `core` takes it only when the save names it too.
        documentId: 'd1',
      }),
      'PUT',
    )
    // Neither is taken by phone, whatever the form posts; a wrong IBAN is said, not sent.
    core.write.mockClear()
    const call = { source: 'phone', documentId: '', callee: 'client', calledAt: '09:40' }
    expect(await enterAction(null, form({ ...bank, ...call }))).toMatchObject({
      error: 'invalid.source.required',
    })
    expect(await enterAction(null, form({ entry: 'identity', ...typed, ...call }))).toMatchObject({
      error: 'invalid.source.required',
    })
    expect(
      await enterAction(null, form({ ...bank, 'bank.iban': 'FR76 3000 6000 0112 3456 7890 188' })),
    ).toMatchObject({ error: 'invalid.iban.check' })
    expect(core.write).not.toHaveBeenCalled()
  })

  it('joins a card’s other side, its own piece received for this order by the same channel', async () => {
    core.bo.file.mockResolvedValue({ ...file, staffEnters: ['contact', 'identity'] })
    const back = { ...piece, id: 'd2' }
    core.bo.holderDocuments.mockResolvedValue([piece, back])
    const typed = {
      entry: 'identity',
      'id.type': 'identity_card',
      'id.number': 'X4RT7HQ29',
      'id.issuingCountry': 'FR',
      'id.issuedOn': '21/10/2026',
      'id.expiresOn': '20/10/2036',
      'id.civility': 'Mme',
      'id.lastName': 'Martin',
      'id.birthName': 'Laborderie',
      'id.firstNames': 'Jeanne',
      'id.birthDate': '03/06/1981',
      'id.birthCountry': 'FR',
      'id.birthCommune': '69123',
      'id.birthPlace': 'Lyon',
      'id.nationality': 'FR',
      'id.other': 'no',
      otherDocumentId: 'd2',
      otherSide: 'back',
    }
    await expect(enterAction(null, form(typed))).rejects.toThrow('redirect')
    expect(core.write.mock.lastCall?.[1]).toMatchObject({
      documentId: 'd1',
      data: { idDocument: { documentId: 'd1', backDocumentId: 'd2', source: 'email' } },
    })
    core.write.mockClear()
    // Another channel, another order, a piece not filed, or another entry: refused unasked.
    for (const [other, over] of [
      [{ ...back, source: 'post' }, {}],
      [{ ...back, subscriptionId: 's2' }, {}],
      [{ ...back, category: 'identity' }, {}],
      [back, { entry: 'residence' }],
    ] as const) {
      core.bo.holderDocuments.mockResolvedValue([piece, other])
      expect(await enterAction(null, form({ ...typed, ...over }))).toMatchObject({
        error: 'invalid.document.required',
      })
    }
    expect(core.write).not.toHaveBeenCalled()
  })

  it('saves a call without a piece, its adviser only on an order an adviser follows', async () => {
    core.bo.holderDocuments.mockResolvedValue([])
    const call = {
      source: 'phone',
      documentId: '',
      received: '30/11/2026',
      callee: 'adviser',
      calledAt: '09:40',
    }
    // An order with no adviser, and a direct order naming the holder's referent: no adviser
    // to have called, whatever the form posts.
    await expect(enterAction(null, form(call))).resolves.toMatchObject({
      error: 'invalid.callee.required',
    })
    core.subscriptionOf.mockResolvedValue({ ...order, channel: 'direct', adviserUserId: 'u9' })
    await expect(enterAction(null, form(call))).resolves.toMatchObject({
      error: 'invalid.callee.required',
    })
    expect(core.write).not.toHaveBeenCalled()
    core.subscriptionOf.mockResolvedValue({ ...order, channel: 'advised', adviserUserId: 'u9' })
    await expect(enterAction(null, form(call))).rejects.toThrow('redirect')
    expect(core.write).toHaveBeenCalledWith(
      'files/f%2F1/blocks/contact',
      expect.objectContaining({ source: 'phone', callee: 'adviser', calledAt: '09:40' }),
      'PUT',
    )
    // A call names no piece to publish.
    const sent = (core.write.mock.lastCall ?? [])[1] as Record<string, unknown> | undefined
    expect(sent !== undefined && !('documentId' in sent)).toBe(true)
    expect(core.bo.holderDocuments).not.toHaveBeenCalled()
  })

  it('holds every step to the menu’s gates: a draft, an ended order, a paper form waiting', async () => {
    for (const s of [
      { ...order, status: 'draft' },
      { ...order, status: 'cancelled' },
      { ...order, paperSignature: { formDocumentId: 'p1' } },
    ]) {
      core.subscriptionOf.mockResolvedValue(s)
      expect(await enterAction(null, form())).toMatchObject({ error: 'unavailable' })
      expect(await prepareReceived('s1', { mimeType: 'application/pdf', sizeBytes: 10 })).toEqual({
        error: 'unavailable',
      })
      expect(
        await fileReceived('s1', {
          key: 'k',
          mimeType: 'application/pdf',
          title: 't',
          source: 'email',
        }),
      ).toEqual({ error: 'unavailable' })
      expect(await removeReceived('s1', 'd1')).toEqual({ ok: false })
      expect(await readReceived('s1', 'd1')).toEqual({ state: 'unavailable' })
    }
    core.subscriptionOf.mockResolvedValue(order)
    core.bo.file.mockResolvedValue({ ...file, staffEnters: [] })
    expect(await enterAction(null, form())).toMatchObject({ error: 'unavailable' })
    expect(core.write).not.toHaveBeenCalled()
  })

  it('takes only a piece received for this order, and says what the form misses', async () => {
    for (const other of [
      { ...piece, category: 'identity' },
      { ...piece, subscriptionId: 's2' },
      { ...piece, source: 'client_upload' },
      { ...piece, uploadedBySide: 'partner' },
      { ...piece, id: 'd2' },
    ]) {
      core.bo.holderDocuments.mockResolvedValue([other])
      expect(await enterAction(null, form())).toMatchObject({
        error: 'invalid.document.required',
      })
      expect(await removeReceived('s1', 'd1')).toEqual({ ok: false })
      expect(await readReceived('s1', 'd1')).toEqual({ state: 'unavailable' })
    }
    // The piece named is the one filed: never another document of the holder.
    core.bo.holderDocuments.mockResolvedValue([piece])
    expect(await enterAction(null, form({ documentId: 'd2' }))).toMatchObject({
      error: 'invalid.document.required',
    })
    expect(await removeReceived('s1', 'd2')).toEqual({ ok: false })
    expect(await enterAction(null, form({ reason: ' ' }))).toMatchObject({
      error: 'invalid.reason_required',
    })
    expect(core.write).not.toHaveBeenCalled()
  })

  it('removes the piece with a reason, as core asks (`deleteDocument`)', async () => {
    expect(await removeReceived('s1', 'd1')).toEqual({ ok: true })
    expect(core.write).toHaveBeenCalledWith(
      'documents/d1',
      { reason: '<bo.enter.remove.reason>' },
      'DELETE',
    )
  })

  it('has core read the piece filed for this order', async () => {
    core.write.mockResolvedValue({
      status: 200,
      body: { documentId: 'd1', receivedAt: null, sentOn: '2026-11-12', address: null, read: 1 },
    })
    expect(await readReceived('s1', 'd1')).toMatchObject({ state: 'read' })
    expect(core.write).toHaveBeenCalledWith('subscriptions/s1/received-reading', {
      documentId: 'd1',
    })
  })

  it('passes on to core the reading the save took (`readingOf`, core #344)', async () => {
    await expect(enterAction(null, form({ readingOf: 'd1' }))).rejects.toThrow('redirect')
    expect(core.write.mock.lastCall?.[1]).toMatchObject({ documentId: 'd1', readingOf: 'd1' })
    // Another piece's reading is never passed on.
    await expect(enterAction(null, form({ readingOf: 'd9' }))).rejects.toThrow('redirect')
    expect('readingOf' in ((core.write.mock.lastCall ?? [])[1] as object)).toBe(false)
  })

  it('finds the commune of a birth in France read on the piece, by its name (INV-41)', async () => {
    const identity = (birthPlace: string, birthCountry = 'FR') => ({
      status: 200,
      body: {
        documentId: 'd1',
        receivedAt: null,
        sentOn: null,
        address: null,
        identity: { birthPlace, birthCountry, lastName: 'Aubrac' },
        read: 3,
      },
    })
    const communeOf = async (place: string, country?: string) => {
      core.write.mockResolvedValue(identity(place, country))
      const read = await readReceived('s1', 'd1')
      const id = read.state === 'read' ? read.reading.identity : null
      return [id?.birthCommune, id?.birthTown]
    }
    // Its code, and its name as the official list writes it.
    expect(await communeOf('RODEZ (12)')).toEqual(['12202', 'Rodez'])
    expect(await communeOf('Commune qui n’existe pas')).toEqual([null, null])
    // Abroad, the place stays as written: no commune is looked for.
    expect(await communeOf('Rodez', 'PT')).toEqual([undefined, undefined])
  })

  it('files the piece as it came, under the order’s holder, by e-mail or post only', async () => {
    core.write.mockResolvedValue({ status: 201, body: { id: 'd9', pageCount: 3 } })
    const sent = { key: 'k', mimeType: 'application/pdf', title: 'email.pdf' }
    expect(await fileReceived('s1', { ...sent, source: 'post' })).toEqual({
      documentId: 'd9',
      pages: 3,
    })
    // The pages core could not count (#385): none, never a guess.
    for (const pageCount of [null, 0, 2.5, '3', undefined]) {
      core.write.mockResolvedValueOnce({ status: 201, body: { id: 'd9', pageCount } })
      expect(await fileReceived('s1', { ...sent, source: 'post' })).toEqual({
        documentId: 'd9',
        pages: null,
      })
    }
    expect(core.write).toHaveBeenCalledWith('documents', {
      holderId: 'h1',
      subscriptionId: 's1',
      ...sent,
      category: 'correspondence',
      source: 'post',
    })
    expect(await fileReceived('s1', { ...sent, source: 'phone' })).toEqual({ error: 'invalid' })
  })

  it('says a refusal of core in the dialog, and sends an ended session to sign in', async () => {
    core.write.mockResolvedValue({ status: 409, body: { error: 'wrong_status', status: 'closed' } })
    expect(await enterAction(null, form())).toMatchObject({
      error: 'conflict.wrong_status.closed',
    })
    core.write.mockResolvedValue({ status: 401, body: {} })
    await expect(enterAction(null, form())).rejects.toThrow('redirect /connexion')
  })

  it('classes the piece alone: core publishes it under its title, then the toast names it', async () => {
    const alone = { entry: 'piece', title: ' Lettre du 10/11/2026 ', source: 'post' }
    core.bo.holderDocuments.mockResolvedValue([{ ...piece, source: 'post' }])
    cache.revalidatePath.mockClear()
    await expect(enterAction(null, form(alone))).rejects.toThrow(
      'redirect /souscriptions/s1?onglet=controle&piece=d1&fait=enter.piece',
    )
    // Every page of the back office reads the piece classed.
    expect(cache.revalidatePath.mock.calls).toEqual([['/', 'layout']])
    expect(core.write.mock.calls).toEqual([
      [
        'documents/d1/publish',
        {
          reason: 'Changement d’adresse.',
          receivedAt: '2026-11-30',
          title: 'Lettre du 10/11/2026',
        },
      ],
    ])
    // No title, no call; core's refusal said; an ended session sent to sign in.
    core.write.mockClear()
    expect(await enterAction(null, form({ ...alone, title: '' }))).toMatchObject({
      error: 'invalid.title.required',
    })
    expect(core.write).not.toHaveBeenCalled()
    core.write.mockResolvedValue({
      status: 409,
      body: { error: 'wrong_status', status: 'published' },
    })
    expect(await enterAction(null, form(alone))).toMatchObject({
      error: 'conflict.piece.published',
    })
    // Another object's wrong status keeps the common text.
    core.write.mockResolvedValue({ status: 409, body: { error: 'wrong_status', status: 'held' } })
    expect(await enterAction(null, form(alone))).toMatchObject({
      error: 'conflict.wrong_status.held',
    })
    core.write.mockResolvedValue({ status: 401, body: {} })
    await expect(enterAction(null, form(alone))).rejects.toThrow('redirect /connexion')
    // Only a piece received for this order, filed by the dialog.
    core.write.mockClear()
    core.bo.holderDocuments.mockResolvedValue([{ ...piece, subscriptionId: 's2' }])
    expect(await enterAction(null, form(alone))).toMatchObject({
      error: 'invalid.document.required',
    })
    // Published as it is: received by the channel the form says (an e-mail is not a letter).
    core.bo.holderDocuments.mockResolvedValue([{ ...piece, source: 'email' }])
    expect(await enterAction(null, form(alone))).toMatchObject({
      error: 'invalid.document.required',
    })
    expect(core.write).not.toHaveBeenCalled()
  })
})
