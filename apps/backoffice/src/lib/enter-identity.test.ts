import { t } from '@1vest/i18n'
import { describe, expect, it } from 'vitest'
import { ENTRIES, enterBody, sourcesOf } from './enter'
import {
  bankData,
  bankHint,
  bankToday,
  byCode,
  doneText,
  type IdentityTyped,
  ibanMasked,
  idDocumentIn,
  identityData,
  identityStart,
  identityToday,
  orderPaymentNote,
  paymentNote,
  personToday,
  pieceExpired,
  thirdToday,
} from './enter-identity'

const today = '2026-11-30'
const piece = { documentId: 'd1', source: 'post', receivedOn: '2026-11-12' }
const typed: IdentityTyped = {
  type: 'identity_card',
  number: ' X4RT7HQ29 ',
  issuingCountry: 'FR',
  issuedOn: '21/10/2026',
  expiresOn: '20/10/2036',
  civility: 'Mme',
  lastName: 'Aubrac',
  birthName: 'Aubrac',
  firstNames: 'Mathilde, Claire',
  birthDate: '03/06/1981',
  birthCountry: 'FR',
  birthCommune: '12202',
  birthPlace: 'Rodez',
  nationality: 'FR',
  other: 'no',
  nationality2: '',
}
const bankTyped = {
  iban: 'FR76 3000 6000 0112 3456 7890 189',
  bic: 'AGRIFRPP',
  accountHolder: 'Mathilde Aubrac',
  joint: '',
}
const file = {
  civility: 'Mme',
  lastName: 'Aubrac',
  birthName: 'Aubrac',
  firstNames: 'Mathilde, Claire',
  birthDate: '1981-06-03',
  birthCountry: 'FR',
  birthCommune: '12202',
  birthDepartment: '12',
  birthPlace: 'Rodez',
  nationalities: ['FR', 'BE', 'IT'],
  idDocument: {
    type: 'identity_card',
    number: '120612304871',
    expiresOn: '2026-10-02',
    effectiveExpiresOn: '2026-10-02',
    documentId: 'old',
  },
}

describe('« Identité et pièce d’identité » (D3 v132, v133 `BO-21-saisir-identite`)', () => {
  it('sends the person and the new piece, both sides of a card one piece received', () => {
    expect(identityData(typed, file, piece, today)).toEqual({
      data: {
        civility: 'Mme',
        lastName: 'Aubrac',
        birthName: 'Aubrac',
        firstNames: 'Mathilde, Claire',
        birthDate: '1981-06-03',
        birthCountry: 'FR',
        birthCommune: '12202',
        birthPlace: 'Rodez',
        nationalities: ['FR'],
        idDocument: {
          type: 'identity_card',
          number: 'X4RT7HQ29',
          issuingCountry: 'FR',
          issuedOn: '2026-10-21',
          expiresOn: '2036-10-20',
          documentId: 'd1',
          backDocumentId: 'd1',
          source: 'post',
          receivedOn: '2026-11-12',
        },
      },
    })
    // A passport has one page; born abroad, a city written freely and no commune.
    const abroad = identityData(
      {
        ...typed,
        type: 'passport',
        birthCountry: 'BE',
        birthCommune: '12202',
        birthPlace: 'Liège',
        other: 'yes',
        nationality2: 'BE',
      },
      file,
      piece,
      today,
    )
    expect(abroad).toMatchObject({
      data: { birthCountry: 'BE', birthPlace: 'Liège', nationalities: ['FR', 'BE', 'IT'] },
    })
    const data = 'data' in abroad ? abroad.data : {}
    expect([
      'birthCommune' in data,
      'birthDepartment' in data,
      'backDocumentId' in (data.idDocument as object),
    ]).toEqual([false, false, false])
  })

  it('names each side its own piece when the other side came apart (D3 v137 `-identite-recto`)', () => {
    const ids = (other: { documentId: string; side: 'front' | 'back' }, type = 'identity_card') => {
      const out = identityData({ ...typed, type }, file, { ...piece, other }, today)
      if (!('data' in out)) return out
      const id = out.data.idDocument as Record<string, unknown>
      return [id.documentId, id.backDocumentId]
    }
    expect(ids({ documentId: 'd2', side: 'back' })).toEqual(['d1', 'd2'])
    expect(ids({ documentId: 'd2', side: 'front' })).toEqual(['d2', 'd1'])
    expect(ids({ documentId: 'd2', side: 'back' }, 'residence_permit')).toEqual(['d1', 'd2'])
    // A passport has one page: no other side joins it.
    expect(ids({ documentId: 'd2', side: 'back' }, 'passport')).toEqual({ error: 'invalid' })
  })

  it('sends the other side only as its own piece, never the first one twice', () => {
    const posted = {
      entry: 'identity',
      source: 'post',
      documentId: 'd1',
      received: '12/11/2026',
      reason: 'Pièce reçue.',
      fields: {},
      origins: [],
      identity: typed,
    }
    const body = (otherSide: { documentId: string; side: string }) =>
      enterBody({ ...posted, otherSide }, ENTRIES, file, today)
    expect(body({ documentId: 'd2', side: 'back' })).toMatchObject({
      kind: 'identity',
      body: { documentId: 'd1', data: { idDocument: { documentId: 'd1', backDocumentId: 'd2' } } },
    })
    expect(body({ documentId: 'd2', side: 'side' })).toEqual({ error: 'invalid' })
    expect(body({ documentId: 'd1', side: 'back' })).toEqual({ error: 'invalid' })
    // No other side named: the one piece holds both.
    expect(body({ documentId: '', side: '' })).toMatchObject({
      body: { data: { idDocument: { documentId: 'd1', backDocumentId: 'd1' } } },
    })
  })

  it('takes a piece issued today, a person born today, every field at core’s length', () => {
    const at = (over: Partial<IdentityTyped>) =>
      'data' in identityData({ ...typed, ...over }, file, piece, today)
    expect([
      at({ issuedOn: '30/11/2026' }),
      at({ birthDate: '30/11/2026' }),
      at({ number: 'x'.repeat(40) }),
      at({ lastName: 'x'.repeat(100), birthName: 'x'.repeat(100), firstNames: 'x'.repeat(200) }),
      at({ birthCountry: 'BE', birthPlace: 'x'.repeat(100) }),
      at({ lastName: 'x'.repeat(101) }),
      at({ birthName: 'x'.repeat(101) }),
      at({ firstNames: 'x'.repeat(201) }),
      at({ birthCountry: 'BE', birthPlace: 'x'.repeat(101) }),
    ]).toEqual([true, true, true, true, true, false, false, false, false])
    expect('data' in bankData({ ...bankTyped, accountHolder: 'x'.repeat(200) }, {}, piece)).toBe(
      true,
    )
  })

  it('keeps a French commune typed by hand, as core takes it (PRD 1.14)', () => {
    const byHand = {
      ...file,
      birthCommune: undefined,
      birthDepartment: undefined,
      birthPlace: 'Saint-Amans',
    }
    const start = identityStart(byHand)
    expect([start.birthCountry, start.birthCommune, start.birthPlace]).toEqual([
      'FR',
      '',
      'Saint-Amans',
    ])
    const sent = identityData(
      { ...typed, birthCommune: '', birthPlace: 'Saint-Amans' },
      byHand,
      piece,
      today,
    )
    expect(sent).toMatchObject({ data: { birthCountry: 'FR', birthPlace: 'Saint-Amans' } })
    expect('birthCommune' in ('data' in sent ? sent.data : {})).toBe(false)
    expect(
      identityData({ ...typed, birthCommune: '', birthPlace: '' }, byHand, piece, today),
    ).toEqual({
      error: 'invalid.birthCommune.required',
    })
  })

  it('names the first field it misses, as the dialog shows it', () => {
    const missing = (over: Partial<IdentityTyped>) =>
      identityData({ ...typed, ...over }, file, piece, today)
    expect([
      missing({ number: 'x'.repeat(41) }),
      missing({ type: 'driving_licence' }),
      missing({ number: ' ' }),
      missing({ issuingCountry: '' }),
      missing({ issuedOn: '' }),
      missing({ issuedOn: '31/02/2026' }),
      missing({ issuedOn: '01/12/2026' }),
      missing({ expiresOn: '' }),
      missing({ expiresOn: '21/10/2026' }),
      missing({ civility: 'Mx' }),
      missing({ lastName: ' ' }),
      missing({ birthName: '' }),
      missing({ firstNames: '' }),
      missing({ birthDate: '1981-06-03' }),
      missing({ birthDate: '01/12/2026' }),
      missing({ birthCountry: '' }),
      missing({ birthCommune: '', birthPlace: '' }),
      missing({ birthCountry: 'BE', birthPlace: ' ' }),
      missing({ nationality: '' }),
      missing({ other: '' }),
      missing({ other: 'yes', nationality2: '' }),
      missing({ other: 'yes', nationality2: 'FR' }),
    ]).toEqual([
      { error: 'invalid.number.too_long' },
      { error: 'invalid.idDocument.type.required' },
      { error: 'invalid.idDocument.number.required' },
      { error: 'invalid.idDocument.issuingCountry.required' },
      { error: 'invalid.idDocument.issuedOn.required' },
      { error: 'invalid.idDocument.issuedOn.invalid' },
      { error: 'invalid.idDocument.issuedOn.future' },
      { error: 'invalid.idDocument.expiresOn.required' },
      { error: 'invalid.idDocument.expiresOn.before' },
      { error: 'invalid.civility.required' },
      { error: 'invalid.lastName.required' },
      { error: 'invalid.birthName.required' },
      { error: 'invalid.firstNames.required' },
      { error: 'invalid.birthDate.invalid' },
      { error: 'invalid.birthDate.future' },
      { error: 'invalid.birthCountry.required' },
      { error: 'invalid.birthCommune.required' },
      { error: 'invalid.birthPlace.required' },
      { error: 'invalid.nationality.required' },
      { error: 'invalid.other.required' },
      { error: 'invalid.nationality2.required' },
      { error: 'invalid.nationality2.same' },
    ])
  })

  it('starts from the person the file holds, the piece’s fields empty', () => {
    expect(identityStart(file)).toEqual({
      ...typed,
      type: '',
      number: '',
      issuingCountry: '',
      issuedOn: '',
      expiresOn: '',
      other: 'yes',
      nationality2: 'BE',
    })
    expect([identityStart(null).other, identityStart({ nationalities: ['FR'] }).other]).toEqual([
      '',
      'no',
    ])
    // No birth name kept: core's is the last name (INV-41).
    expect(identityStart({ lastName: 'Aubrac' }).birthName).toBe('Aubrac')
    expect(idDocumentIn(file)).toEqual({
      type: 'identity_card',
      number: '120612304871',
      expiresOn: '2026-10-02',
    })
    expect(idDocumentIn({})).toBe(null)
    // The file's piece said expired the day after its end, not on it.
    expect(
      ['2026-10-01', '2026-10-02', '2026-10-03'].map((d) =>
        pieceExpired({ expiresOn: '2026-10-02' }, d),
      ),
    ).toEqual([false, false, true])
    expect(pieceExpired({ expiresOn: '' }, today)).toBe(false)
  })
})

describe('« Coordonnées bancaires » (D3 v132, v133 `BO-21-saisir-banque`)', () => {
  const bank = {
    iban: 'fr76 3000 6000 0112 3456 7890 189',
    bic: ' agri frpp xxx ',
    accountHolder: ' Mathilde Aubrac ',
    joint: '',
  }
  it('sends the account read on the RIB received, which it names', () => {
    expect(bankData(bank, { iban: 'old', jointAccount: true }, piece)).toEqual({
      data: {
        iban: 'FR7630006000011234567890189',
        bic: 'AGRIFRPPXXX',
        accountHolder: 'Mathilde Aubrac',
        jointAccount: false,
        documentId: 'd1',
        source: 'post',
        receivedOn: '2026-11-12',
      },
    })
    expect(bankData({ ...bank, joint: 'on' }, {}, piece)).toMatchObject({
      data: { jointAccount: true },
    })
    // The demonstration's visibly fictitious account passes, as in `core`.
    expect(
      'data' in bankData({ ...bank, iban: 'FR00 0000 0000 0000 0000 0000 000' }, {}, piece),
    ).toBe(true)
    expect(
      [
        { iban: ' ' },
        { iban: 'FR76 3000 6000 0112 3456 7890 188' },
        { iban: 'FR76 3000 6000 0112 3456 7890 18' },
        { bic: '' },
        { bic: 'AGRI' },
        { accountHolder: ' ' },
        { accountHolder: 'x'.repeat(201) },
      ].map((over) => bankData({ ...bank, ...over }, {}, piece)),
    ).toEqual([
      { error: 'invalid.iban.required' },
      { error: 'invalid.iban.check' },
      { error: 'invalid.iban.check' },
      { error: 'invalid.bic.required' },
      { error: 'invalid.bic.format' },
      { error: 'invalid.accountHolder.required' },
      { error: 'invalid.accountHolder.too_long' },
    ])
    expect([ibanMasked('FR76 3000 6000 0112 3456 7890 189'), ibanMasked('FR76')]).toEqual([
      'FR76 ···· 0189',
      'FR76',
    ])
  })

  it('says what the new account does to the order’s payment, as core acts on it (D3 v133)', () => {
    const debit = (status: string, direction = 'incoming') => ({
      direction,
      method: 'direct_debit',
      status,
    })
    expect([
      paymentNote('transfer', [], false),
      paymentNote(undefined, [debit('matched')], true),
      paymentNote(null, [], false),
      // A debit not taken, its mandate in force: the mandate ends once the holder confirms.
      paymentNote('direct_debit', [debit('expected')], true),
      // No mandate in force: none to end.
      paymentNote('direct_debit', [debit('expected')], false),
      // Taken (core's `debitCollected`), a remainder still expected included.
      paymentNote('direct_debit', [debit('expected'), debit('received')], true),
      paymentNote('direct_debit', [debit('matched')], true),
      // Not taken: a debit in mismatch or refunded, a transfer received, an outgoing one.
      paymentNote('direct_debit', [debit('mismatch'), debit('refunded')], true),
      paymentNote(
        'direct_debit',
        [{ direction: 'incoming', method: 'transfer', status: 'matched' }],
        true,
      ),
      paymentNote('direct_debit', [debit('matched', 'outgoing')], true),
    ]).toEqual([
      'transfer',
      null,
      null,
      'debit',
      null,
      'debit.collected',
      'debit.collected',
      'debit',
      'debit',
      'debit',
    ])
  })

  it('reads the order’s method, payments and mandate for that sentence', () => {
    const debit = { direction: 'incoming', method: 'direct_debit', status: 'received' }
    const mandate = { reference: 'M1' }
    expect([
      orderPaymentNote({ paymentMethod: { method: 'transfer' } }, []),
      // Before the signature, the answer.
      orderPaymentNote({ paymentMethod: null, answers: { paymentMethod: 'transfer' } }, []),
      orderPaymentNote({ paymentMethod: { method: 'direct_debit', mandate } }, []),
      orderPaymentNote({ paymentMethod: { method: 'direct_debit', mandate } }, [debit]),
      orderPaymentNote({ paymentMethod: { method: 'direct_debit', mandate: null } }, []),
      // The payments not read: nothing said of a debit.
      orderPaymentNote({ paymentMethod: { method: 'direct_debit', mandate } }, null),
      orderPaymentNote({ paymentMethod: { method: 'transfer' } }, null),
    ]).toEqual(['transfer', 'transfer', 'debit', 'debit.collected', null, null, 'transfer'])
  })

  it('says the file’s piece, account and person today', () => {
    const say = (key: string, values?: Record<string, string | number>) =>
      values ? `${key} ${JSON.stringify(values)}` : key
    // The piece's effective end (core's extension of a French card), not its printed one.
    const extended = {
      idDocument: {
        type: 'identity_card',
        number: 'N1',
        expiresOn: '2024-02-14',
        effectiveExpiresOn: '2029-02-14',
      },
    }
    expect([
      identityToday(extended, today, say),
      identityToday(file, today, say),
      identityToday({}, today, say),
    ]).toEqual([
      'bo.enter.today.identity {"type":"bo.enter.identity.lower.identity_card","number":"N1","date":"14/02/2029"}',
      'bo.enter.today.identity.expired {"type":"bo.enter.identity.lower.identity_card","number":"120612304871","date":"02/10/2026"}',
      'bo.enter.today.identity.none',
    ])
    expect([
      bankToday({ iban: 'FR7630006000011234567890189', accountHolder: 'M. Aubrac' }, say),
      bankToday({ iban: 'FR7630006000011234567890189' }, say),
      bankToday(null, say),
    ]).toEqual([
      'bo.enter.today.bank {"iban":"FR76 ···· 0189","holder":"M. Aubrac"}',
      'bo.enter.today.bank.unnamed {"iban":"FR76 ···· 0189"}',
      'bo.enter.today.bank.none',
    ])
    // The person: her civility in the language's words; « inchangé » only when there is one.
    expect([
      personToday(file, 'f', say),
      personToday({ civility: 'M.', lastName: 'Aubrac' }, 'm', say).other,
      personToday(null, 'f', say),
    ]).toEqual([
      {
        same: 'bo.enter.today.person.same',
        other:
          'bo.enter.today.person.f {"name":"bo.enter.civility.Mme Mathilde, Claire Aubrac","date":"03/06/1981"}',
      },
      'bo.enter.today.person.nodate {"name":"bo.enter.civility.M Aubrac"}',
      { same: 'bo.enter.today.person.none', other: 'bo.enter.today.person.none' },
    ])
    // A third nationality only: two say nothing.
    const name = (iso2: string) => `nat-${iso2}`
    expect([
      thirdToday(file, name, say),
      thirdToday({ nationalities: ['FR', 'BE'] }, name, say),
    ]).toEqual(['bo.enter.identity.third {"nationality":"nat-IT"}', undefined])
    // The hint: the code and the task, then the payment's sentence, a debit's by gender.
    expect([
      bankHint('debit', 'Paul Aubrac', 'm', say),
      bankHint('debit.collected', 'Mathilde', 'f', say),
      bankHint(null, 'Mathilde', 'f', say),
    ]).toEqual([
      'bo.enter.bank.hint {"name":"Paul Aubrac"} bo.enter.bank.debit.m {"name":"Paul Aubrac"}',
      'bo.enter.bank.hint {"name":"Mathilde"} bo.enter.bank.debit.collected',
      'bo.enter.bank.hint {"name":"Mathilde"}',
    ])
    // On an approved file, core asks her code (#353): D3 v133's words, the debit's too.
    expect([
      bankHint('debit', 'Paul Aubrac', 'm', say, true),
      bankHint('debit.collected', 'Mathilde', 'f', say, true),
    ]).toEqual([
      'bo.enter.bank.hint.code {"name":"Paul Aubrac"} bo.enter.bank.debit.code.m {"name":"Paul Aubrac"}',
      'bo.enter.bank.hint.code {"name":"Mathilde"} bo.enter.bank.debit.collected',
    ])
    expect(
      ['approved', 'in_review', 'update_due', 'submitted', 'restricted'].map((status) =>
        byCode({ status }),
      ),
    ).toEqual([true, false, false, false, false])
    expect(byCode(null)).toBe(false)
    // The toast: « avec un code » on an approved file only, and for the account only.
    const approved = { status: 'approved' }
    expect([
      doneText('bank', 'f', approved),
      doneText('bank', 'm', { status: 'in_review' }),
      doneText('identity', 'f', approved),
      doneText('tax', 'm', approved),
      doneText('situation', 'f', null),
    ]).toEqual([
      'bo.enter.done.text.bank.code.f',
      'bo.enter.done.text.bank.m',
      'bo.enter.done.text.identity.f',
      'bo.enter.done.text.means.m',
      'bo.enter.done.text.f',
    ])
    // An address with the proof received (D3 v138 `-justificatif-etats`, 8), for it alone.
    expect([
      doneText('residence', 'f', null, true),
      doneText('residence', 'm', null),
      doneText('bank', 'f', null, true),
    ]).toEqual([
      'bo.enter.done.text.residence.proof.f',
      'bo.enter.done.text.residence.m',
      'bo.enter.done.text.bank.f',
    ])
    expect(t('bo.enter.done.text.residence.proof.f', 'fr')).toBe(
      'Pour le compte de {{name}}, avec le justificatif reçu. Elle n’aura qu’à confirmer l’adresse dans son espace ; la souscription reste « {{status}} ».',
    )
  })

  it('takes an identity or a RIB from a piece only, never by phone (D3 v133)', () => {
    expect([
      sourcesOf('identity'),
      sourcesOf('bank'),
      sourcesOf('piece'),
      sourcesOf('phone'),
    ]).toEqual([
      ['email', 'post'],
      ['email', 'post'],
      ['email', 'post'],
      ['email', 'post', 'phone'],
    ])
    const posted = {
      entry: 'bank',
      source: 'phone',
      documentId: '',
      received: '12/11/2026',
      reason: 'RIB reçu.',
      fields: { callee: 'client', calledAt: '09:40' },
      origins: [],
      bank,
    }
    expect(enterBody(posted, ENTRIES, null, today)).toEqual({ error: 'invalid.source.required' })
    expect(
      enterBody({ ...posted, source: 'post', documentId: 'd1' }, ENTRIES, null, today),
    ).toMatchObject({
      kind: 'bank_details',
      body: {
        source: 'post',
        receivedAt: '2026-11-12',
        data: { documentId: 'd1', source: 'post' },
      },
    })
  })
})

describe('the account the back office enters asks her code (D3 v133, core #353)', () => {
  const CODE = [
    'bo.enter.bank.hint.code',
    'bo.enter.bank.debit.code.f',
    'bo.enter.bank.debit.code.m',
    'bo.enter.done.text.bank.code.f',
    'bo.enter.done.text.bank.code.m',
  ] as const
  const PLAIN = [
    'bo.enter.bank.hint',
    'bo.enter.bank.debit.f',
    'bo.enter.bank.debit.m',
    'bo.enter.done.text.bank.f',
    'bo.enter.done.text.bank.m',
  ] as const

  it('says the code and the task on an approved file, in both languages', () => {
    expect(CODE.map((key) => t(key, 'fr'))).toEqual([
      'Un changement de compte est sensible : {{name}} le confirme avec un code dans son espace, puis la tâche « Valider le compte bancaire » s’ouvre au middle office.',
      'Cet ordre se règle par prélèvement : quand {{name}} confirmera le changement par code, le mandat sur l’ancien compte prendra fin. Elle signera un nouveau mandat une fois le nouveau compte validé.',
      'Cet ordre se règle par prélèvement : quand {{name}} confirmera le changement par code, le mandat sur l’ancien compte prendra fin. Il signera un nouveau mandat une fois le nouveau compte validé.',
      'Pour le compte de {{name}}. Elle le confirmera avec un code dans son espace ; la souscription reste « {{status}} ».',
      'Pour le compte de {{name}}. Il le confirmera avec un code dans son espace ; la souscription reste « {{status}} ».',
    ])
    expect(CODE.every((key) => /\bcode\b/.test(t(key, 'en')))).toBe(true)
    expect(t('bo.enter.bank.hint.code', 'en').includes('“Validate the bank account”')).toBe(true)
    // The task the hint names is the one the queue shows.
    expect(t('bo.task.validate_bank_account', 'fr')).toBe('Valider le compte bancaire')
    expect(t('bo.task.validate_bank_account', 'en')).toBe('Validate the bank account')
  })

  it('names no code and no task on any other file, where core asks none', () => {
    const texts = PLAIN.flatMap((key) => [t(key, 'fr'), t(key, 'en')])
    expect(texts.some((text) => /\bcode\b|Valider|Validate/.test(text))).toBe(false)
  })
})
