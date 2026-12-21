// D2 PAR-33-papier (#243): when the entry is offered, what holds « Déposer le bulletin », the lines
// of the checks, the order's head once a form waits, and its « Avancement ».
import { describe, expect, it } from 'vitest'
import { pdfOfJpegs } from '../components/photo-pdf'
import type { PaperReading, Subscription, TimelineLine } from './core'
import { ownerOf } from './owner'
import {
  asksMandate,
  dateProblem,
  formRows,
  mandateRows,
  mayFilePaper,
  type PaperStep,
  paperBanner,
  readDay,
  showDay,
  whyNot,
} from './paper'
import { progress } from './progress'

const conform: PaperReading = {
  form: {
    subscriber: 'Thibault Lescure',
    fund: 'VCE 3',
    shareClass: 'A',
    amount: 3_500_000,
    entryFeeBp: 300,
    signed: true,
    signedOn: '2026-11-30',
    receivedOn: '2026-11-30',
  },
  formChecks: {
    subscriber: 'conform',
    fundAndClass: 'conform',
    amountAndFees: 'conform',
    signature: 'conform',
  },
  formPages: { subscriber: 1, fundAndClass: 1, amountAndFees: 2, signature: 4, receivedOn: 4 },
  formPageCount: 4,
  mandate: {
    holder: 'Thibault Lescure',
    iban: 'FR760000DEMO000000000000000',
    signed: true,
    signedOn: '2026-11-30',
  },
  mandateChecks: { holder: 'conform', account: 'conform', signature: 'conform' },
  conform: true,
  fields: {},
  receivedOn: '2026-11-30',
}

/** The money's narrow spaces, as plain ones, to compare with the frames' words. */
const plain = (text: string | undefined) => text?.replace(/[\u202f\u00a0]/g, ' ')

const step = (over: Partial<PaperStep> = {}): PaperStep => ({
  form: 'read',
  read: conform,
  date: { iso: '2026-11-30', state: 'accepted' },
  attestedOn: '2026-11-28',
  today: '2026-11-30',
  asksMandate: true,
  mandate: 'read',
  ...over,
})

describe('the entry « Déposer un bulletin signé sur papier » (state 9)', () => {
  const sub = { status: 'awaiting_signature', actions: ['file_paper_form'], paperSignature: null }
  it('is offered at « En attente de signature », when core offers the filing', () => {
    expect(mayFilePaper(sub)).toBe(true)
  })
  it('is not offered at another status, without the action, or while a form waits', () => {
    expect(mayFilePaper({ ...sub, status: 'awaiting_adviser' })).toBe(false)
    expect(mayFilePaper({ ...sub, actions: ['cancel'] })).toBe(false)
    expect(
      mayFilePaper({
        ...sub,
        paperSignature: {
          formDocumentId: 'd',
          mandateDocumentId: null,
          receivedAt: '2026-11-30',
          filedAt: '2026-11-30T10:20:00.000Z',
        },
      }),
    ).toBe(false)
  })
  it('asks a paper mandate for a debit with no mandate in force only', () => {
    const debit = { method: 'direct_debit' as const, directDebitOffered: true }
    expect(asksMandate({ paymentMethod: { ...debit, mandate: null } } as never)).toBe(true)
    expect(
      asksMandate({ paymentMethod: { ...debit, mandate: { ibanLast4: '0000' } } } as never),
    ).toBe(false)
    expect(asksMandate({ paymentMethod: { method: 'transfer', mandate: null } } as never)).toBe(
      false,
    )
  })
})

describe('the day of receipt (states 4 and 6)', () => {
  it('reads « JJ/MM/AAAA » and refuses a day that does not exist', () => {
    expect(readDay('30/11/2026')).toBe('2026-11-30')
    expect(readDay(' 1/2/2026 ')).toBe('2026-02-01')
    expect(readDay('31/11/2026')).toBe(null)
    expect(readDay('2026-11-30')).toBe(null)
    expect(showDay('2026-11-30')).toBe('30/11/2026')
  })
  it('refuses a day before the attestation, or after today', () => {
    expect(dateProblem('2026-11-26', '2026-11-28', '2026-11-30')).toBe('before')
    expect(dateProblem('2026-12-01', '2026-11-28', '2026-11-30')).toBe('future')
    expect(dateProblem(null, '2026-11-28', '2026-11-30')).toBe('invalid')
    expect(dateProblem('2026-11-28', '2026-11-28', '2026-11-30')).toBe(null)
    // Not received before the day read beside the signature (core refuses `before_signature`).
    expect(dateProblem('2026-11-29', '2026-11-28', '2026-11-30', '2026-11-30')).toBe(
      'before_signature',
    )
    expect(dateProblem('2026-11-30', '2026-11-28', '2026-11-30', '2026-11-30')).toBe(null)
    expect(whyNot(step({ date: { iso: '2026-11-29', state: 'accepted' } }))).toBe('date')
  })
})

describe('« Déposer le bulletin » and the line above it', () => {
  it('goes with the form read and conform, the day accepted, the mandate read (state 1)', () => {
    expect(whyNot(step())).toBe(null)
  })
  it('waits for the form first, then for the reading (states 2 and 3)', () => {
    expect(whyNot(step({ form: 'none', read: null }))).toBe('form')
    expect(whyNot(step({ form: 'reading', read: null }))).toBe('reading')
    expect(whyNot(step({ mandate: 'reading' }))).toBe('reading')
  })
  it('asks the day accepted, then the mandate or its absence (state 4)', () => {
    const proposed = { iso: '2026-11-30', state: 'proposed' as const }
    expect(whyNot(step({ date: proposed, mandate: 'none' }))).toBe('accept_mandate')
    expect(whyNot(step({ date: proposed }))).toBe('accept')
    expect(whyNot(step({ mandate: 'none' }))).toBe('mandate')
    expect(whyNot(step({ mandate: 'declined' }))).toBe(null)
    expect(whyNot(step({ asksMandate: false, mandate: 'none' }))).toBe(null)
  })
  it('stays off while the form differs from the order (state 5)', () => {
    const differs = { ...conform, formChecks: { ...conform.formChecks, amountAndFees: 'differs' } }
    expect(whyNot(step({ read: differs as PaperReading }))).toBe('differs')
    const unsigned = { ...conform, formChecks: { ...conform.formChecks, signature: 'missing' } }
    expect(whyNot(step({ read: unsigned as PaperReading }))).toBe('differs')
  })
  it('stays off while the mandate differs from the file', () => {
    const other = {
      ...conform,
      mandateChecks: { holder: 'conform', account: 'differs', signature: 'conform' },
    }
    expect(whyNot(step({ read: other as PaperReading }))).toBe('mandate_differs')
  })
  it('stays off on a day refused, accepted or corrected (state 6)', () => {
    expect(whyNot(step({ date: { iso: '2026-11-26', state: 'accepted' } }))).toBe('date')
    expect(whyNot(step({ date: { iso: '2026-12-02', state: 'corrected' } }))).toBe('date')
    expect(whyNot(step({ date: { iso: null, state: 'corrected' } }))).toBe('date')
    expect(whyNot(step({ date: { iso: '2026-11-30', state: 'corrected' } }))).toBe(null)
  })
})

const ctx = {
  sub: { amount: 3_500_000, entryFeeBp: 300, currency: 'EUR' },
  name: 'Thibault Lescure',
  female: false,
  fundLine: 'VCE 3, part A',
  attestedOn: '2026-11-28',
  locale: 'fr' as const,
}

describe('« Bulletin comparé à la souscription »', () => {
  it('writes the four lines of state 1', () => {
    const rows = formRows(conform, ctx)
    expect(rows.map((r) => r.ok)).toEqual([true, true, true, true])
    expect(plain(rows[2]?.label)).toBe(
      'Montant : 35 000 €, frais d’entrée 3 %, soit 1 050 €, total 36 050 €',
    )
    expect(rows[3]?.label).toBe('Signature de Thibault Lescure, datée du 30/11/2026')
    // Each line says the page core read it on (D2 PAR-33-papier state 1).
    expect(rows.map((r) => r.source)).toEqual([
      'Lu page 1, identique au dossier',
      'Lu page 1',
      'Lu page 2, identique à la souscription',
      'Lu page 4, après l’attestation d’adéquation du 28/11/2026',
    ])
    expect(rows.some((r) => r.blocked !== undefined)).toBe(false)
  })
  it('says « sur le bulletin » for a page core did not find', () => {
    const read = {
      ...conform,
      formPages: {
        subscriber: null,
        fundAndClass: 1,
        amountAndFees: null,
        signature: null,
        receivedOn: null,
      },
    }
    const rows = formRows(read, ctx)
    expect(rows[0]?.source).toBe('Lu sur le bulletin, identique au dossier')
    expect(rows[1]?.source).toBe('Lu page 1')
  })
  it('compares an amount that differs, and says what to change (state 5)', () => {
    const read = {
      ...conform,
      form: { ...conform.form, amount: 3_000_000 },
      formChecks: { ...conform.formChecks, amountAndFees: 'differs' as const },
    }
    const rows = formRows(read, ctx)
    const amount = rows[2]
    expect(amount?.ok).toBe(false)
    expect(amount?.label).toBe('Montant différent de la souscription')
    expect(amount?.source).toBe('Lu page 2')
    expect(amount?.compare?.page).toBe(2)
    expect({ order: plain(amount?.compare?.order), paper: plain(amount?.compare?.paper) }).toEqual({
      order: '35 000 € · frais 1 050 €',
      paper: '30 000 € · frais 900 €',
    })
    expect(plain(amount?.blocked)).toBe(
      'Ce bulletin ne peut pas être déposé. Si Thibault Lescure veut investir 30 000 €, modifiez la souscription : il signera le bulletin mis à jour, en ligne ou sur papier.',
    )
    expect(rows.filter((r) => r.blocked).length).toBe(1)
  })
  it("marks only what differs: the fees alone when the amount is the order's", () => {
    const read = {
      ...conform,
      form: { ...conform.form, entryFeeBp: 200 },
      formChecks: { ...conform.formChecks, amountAndFees: 'differs' as const },
    }
    const marks = formRows(read, ctx)[2]?.compare?.marks ?? []
    expect(marks.map(plain)).toEqual(['700 €'])
  })
  it('says a signature missing, never as conform', () => {
    const read = {
      ...conform,
      formChecks: { ...conform.formChecks, signature: 'missing' as const },
    }
    const rows = formRows(read, { ...ctx, female: true })
    expect(rows[3]?.ok).toBe(false)
    expect(rows[3]?.label).toBe('Signature introuvable sur le bulletin')
    expect(rows[3]?.blocked?.includes('la cliente signera')).toBe(true)
  })
  it('writes the mandate lines, the account by fours', () => {
    const rows = mandateRows(conform, { name: 'Thibault Lescure', locale: 'fr' })
    expect(rows.map((r) => r.ok)).toEqual([true, true, true])
    expect(rows[1]?.label).toBe('Compte débité (fictif) : FR76 0000 DEMO 0000 0000 0000 000')
    expect(rows[2]?.label).toBe('Signé par Thibault Lescure le 30/11/2026')
    const undated = mandateRows(
      {
        ...conform,
        mandate: { ...(conform.mandate as NonNullable<PaperReading['mandate']>), signedOn: null },
      },
      { name: 'Thibault Lescure', locale: 'fr' },
    )
    expect(undated[2]?.label).toBe('Signé par Thibault Lescure')
  })
})

const waiting: NonNullable<Subscription['paperSignature']> = {
  formDocumentId: 'f',
  mandateDocumentId: 'm',
  receivedAt: '2026-11-30',
  filedAt: '2026-11-30T10:20:00.000Z',
}

describe('the order once a paper form waits (PAR-33 · États state 4, PAR-33-papier state 8)', () => {
  it('says the filing and the mandate in the banner', () => {
    const banner = paperBanner(waiting, 'Thibault Lescure', false, 'fr')
    expect(banner.title).toBe('Bulletin papier déposé le 30/11/2026.')
    expect(banner.body.includes('Le mandat papier remplace le mandat en ligne')).toBe(true)
    const alone = paperBanner({ ...waiting, mandateDocumentId: null }, 'A', false, 'fr')
    expect(alone.body.includes('mandat papier')).toBe(false)
  })
  it('waits on 1vest', () => {
    const sub = {
      status: 'awaiting_signature',
      ownerUserId: 'me',
      ownerRole: 'investor',
      paperSignature: waiting,
    } as unknown as Subscription
    expect(ownerOf(sub, 'me', 'fr').who).toBe('onevest')
  })
  it('puts the filing, then the middle office’s recording, in place of the signature', () => {
    const line = (action: string, at: string): TimelineLine => ({
      id: action,
      action,
      actorUserId: 'u1',
      actorName: 'Julien Abadie',
      onBehalfOfHolderId: null,
      source: 'in_app',
      before: null,
      after: null,
      reason: null,
      occurredAt: at,
    })
    const lines = [
      line('subscription.created', '2026-11-27T09:00:00.000Z'),
      line('subscription.attest', '2026-11-28T09:20:00.000Z'),
      line('subscription.paper_form_filed', '2026-11-30T10:20:00.000Z'),
    ]
    const steps = progress(
      'awaiting_signature',
      lines,
      undefined,
      false,
      'fr',
      null,
      false,
      waiting,
    )
    const filed = steps.find((s) => s.label.startsWith('Bulletin signé sur papier'))
    expect(filed?.label).toBe('Bulletin signé sur papier déposé, avec le mandat')
    expect(filed?.state).toBe('done')
    expect(filed?.meta).toBe('Julien Abadie · reçu le 30/11/2026 · déposé le 30/11/2026, 11:20')
    const record = steps.find((s) => s.label === 'Signature papier à enregistrer')
    expect(record?.state).toBe('current')
    expect(record?.meta).toBe('Middle office de 1vest')
    expect(steps.some((s) => s.label === 'Bulletin signé')).toBe(false)
    const plain = progress('awaiting_signature', lines, undefined, false, 'fr')
    expect(plain.some((s) => s.label === 'Signature papier à enregistrer')).toBe(false)
  })
})

describe('the pages photographed, as one PDF (state 10)', () => {
  it('writes one page per photo, each image a JPEG, with offsets that point at its objects', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9])
    const pdf = pdfOfJpegs([
      { bytes: jpeg, width: 100, height: 141 },
      { bytes: jpeg, width: 141, height: 100 },
    ])
    const text = new TextDecoder('latin1').decode(pdf)
    expect(text.startsWith('%PDF-1.4')).toBe(true)
    expect(text.includes('/Count 2')).toBe(true)
    expect(text.split('/Filter /DCTDecode').length - 1).toBe(2)
    const xref = Number(/startxref\n(\d+)/.exec(text)?.[1])
    expect(text.slice(xref, xref + 4)).toBe('xref')
    const offsets = [...text.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]))
    expect(offsets.length).toBe(8)
    offsets.forEach((at, i) => {
      expect(text.slice(at, at + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`)
    })
  })
})
