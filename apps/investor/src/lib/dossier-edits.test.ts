import { describe, expect, it } from 'vitest'
import {
  addressFixOf,
  arrivingOf,
  asksPiece,
  CONTACT,
  CONTACT_STEP,
  changeShape,
  dossierRoutes,
  editFirstOf,
  editParts,
  homePiece,
  hourSaid,
  IDENTITY,
  offersContactChange,
  openedToEdit,
  reviewOf,
  SITUATION,
  situationComplete,
  stepBack,
  TAX,
  TAX_STEP,
  WRITE,
} from './dossier-edits'

const approved = { status: 'approved', update: null }
const open = { status: 'update_due', update: { sentAt: null } }
const sent = { status: 'submitted', update: { sentAt: '2026-12-08T09:00:00Z' } }

describe('#920 lot 5, where INV-101’s buttons lead', () => {
  it('a file « À jour », the holder in person: the update opened, the contact to INV-100', () => {
    // The tax card opens the update too (#954), as the situation's: no route of its own.
    expect(dossierRoutes(approved, true)).toEqual({
      opens: true,
      edits: { 'c-contact': CONTACT },
      held: false,
      frozen: false,
    })
  })

  it('a file « À jour », anyone else: no « Modifier » that `core` would refuse', () => {
    expect(dossierRoutes(approved, false)).toEqual({
      opens: false,
      edits: {},
      held: true,
      frozen: false,
    })
  })

  it('an update open: INV-106 at the situation’s editor, nothing opened again', () => {
    expect(dossierRoutes(open, true)).toEqual({
      opens: false,
      edits: {
        'c-situation': SITUATION,
        'c-suitability': SITUATION,
        'c-test': SITUATION,
        'c-eltif': SITUATION,
        'c-identity': IDENTITY,
        'c-contact': CONTACT_STEP,
        'c-tax': TAX_STEP,
      },
      held: false,
      frozen: false,
    })
  })

  it('an update open: the address and the tax block open their step, not INV-106 closed', () => {
    // INV-106 showed them closed, « Confirmer · Modifier » again: the step its own « Modifier » opens.
    expect(CONTACT_STEP).toBe('/dossier/coordonnees?retour=%2Fprofil%2Fdossier%2Fmise-a-jour')
    expect(TAX_STEP).toBe('/dossier/residence-fiscale?retour=%2Fprofil%2Fdossier%2Fmise-a-jour')
    // An update opened for the tax block has its editor on INV-106 (`u-tax`).
    const forTax = { status: 'update_due', update: { sentAt: null, edit: 'tax_residence' } }
    expect(dossierRoutes(forTax, true).edits['c-tax']).toBe(TAX)
  })

  it('#938, #934: 1vest holds the file (sent, in review, an item asked, refused): not a button', () => {
    const frozen = { opens: false, edits: {}, held: true, frozen: true }
    for (const herself of [true, false]) {
      // An update sent puts the file in review, as one sent first.
      expect(dossierRoutes(sent, herself)).toEqual(frozen)
      // An item asked during the review (#934): only what is asked keeps its button.
      for (const status of ['submitted', 'in_review', 'info_requested', 'rejected'])
        expect(dossierRoutes({ status, update: null }, herself)).toEqual(frozen)
    }
    // An item asked with her update open and not sent: INV-106 stays hers (D1, #938).
    expect(dossierRoutes({ status: 'info_requested', update: { sentAt: null } }, true).frozen).toBe(
      false,
    )
    expect(
      dossierRoutes({ status: 'info_requested', update: { sentAt: '2026-12-01' } }, true).frozen,
    ).toBe(true)
  })

  it('#938: « Écrire à 1vest » opens INV-105 on « Mon dossier »', () => {
    expect(WRITE).toBe('/profil/aide?sujet=investor_file')
  })

  it('reads how INV-106 and INV-100 were reached', () => {
    expect(editFirstOf({ modifier: 'situation' })).toBe('u-situation')
    expect(editFirstOf({ modifier: 'identite' })).toBe('u-identity')
    expect(editFirstOf({ modifier: 'fiscalite' })).toBe('u-tax')
    expect(TAX).toBe('/profil/dossier/mise-a-jour?modifier=fiscalite#u-tax')
    expect(editFirstOf({ modifier: 'tax' })).toBe(undefined)
    expect(editFirstOf({})).toBe(undefined)
    expect(arrivingOf({ coordonnees: '1' })).toBe(true)
    expect(arrivingOf({ coordonnees: '0' })).toBe(false)
    expect(arrivingOf({})).toBe(false)
  })

  it('offers « Modifier vos coordonnées » on a file « À jour », to the holder in person alone', () => {
    expect(offersContactChange(approved, true)).toBe(true)
    expect(offersContactChange(approved, false)).toBe(false)
    expect(offersContactChange(open, true)).toBe(false)
    expect(offersContactChange({ status: 'approved', update: { sentAt: null } }, true)).toBe(false)
    expect(offersContactChange(null, true)).toBe(false)
  })

  it('#954 also in an update she opened to change her tax block, nothing declared nor sent', () => {
    const mine = { status: 'update_due', update: { sentAt: null, edit: 'tax_residence' } }
    expect(offersContactChange(mine, true)).toBe(true)
    expect(offersContactChange(mine, false)).toBe(false)
    // A move already declared in it, or sent: no second one.
    expect(offersContactChange({ ...mine, update: { ...mine.update, change: {} } }, true)).toBe(
      false,
    )
    expect(
      offersContactChange({ ...mine, update: { ...mine.update, sentAt: '2026-12-08' } }, true),
    ).toBe(false)
    // Restricted, or opened by the review: not this way.
    expect(offersContactChange({ ...mine, status: 'restricted' }, true)).toBe(false)
    // Opened for her situation: the tax block's link is not there, nor this offer.
    expect(
      offersContactChange(
        { ...mine, update: { ...mine.update, edit: 'wealth_and_source_of_funds' } },
        true,
      ),
    ).toBe(false)
  })
})

describe('#920 lot 5, whether INV-106 asks a new identity document', () => {
  const today = '2026-12-08'
  it('a review or a piece asks it, as before', () => {
    expect(asksPiece('2031-05-31', null, today)).toBe(true)
    expect(asksPiece('2031-05-31', undefined, today)).toBe(true)
  })

  it('an update she opened for her situation asks it only once the piece ends soon', () => {
    const edit = 'wealth_and_source_of_funds'
    expect(asksPiece('2031-05-31', edit, today)).toBe(false)
    expect(asksPiece('2027-03-01', edit, today)).toBe(true)
    expect(asksPiece('2026-11-30', edit, today)).toBe(true)
  })

  it('no end, nothing to ask', () => {
    expect(asksPiece(undefined, null, today)).toBe(false)
  })
})

describe('#920 lot 5, INV-106’s review with no change declared', () => {
  const today = '2026-12-08'
  const base = { identityDone: false, edit: null, late: false, today }
  it('a review asks the piece, under its banner, with no « Tout est exact »', () => {
    expect(reviewOf({ ...base, expiresOn: '2031-05-31' })).toEqual({
      piece: true,
      banner: true,
      unchanged: false,
    })
  })

  it('a piece already given is not asked again; the review keeps its banner', () => {
    expect(reviewOf({ ...base, expiresOn: '2031-05-31', identityDone: true })).toEqual({
      piece: false,
      banner: true,
      unchanged: true,
    })
    // Given in this update, the new piece is a change: « Tout est exact » confirms the rest, and
    // the update goes with her code (J10, the review of 16 December 2026).
    expect(
      reviewOf({ ...base, expiresOn: '2036-12-03', identityDone: true, identityRenewed: true }),
    ).toEqual({ piece: false, banner: true, unchanged: false })
  })

  it('an update she opened for her situation (#958): no banner, never « Tout est exact »', () => {
    const edit = 'wealth_and_source_of_funds'
    expect(reviewOf({ ...base, expiresOn: '2031-05-31', edit })).toEqual({
      piece: false,
      banner: false,
      unchanged: false,
    })
    // Restricted, its padlock banner stays.
    expect(reviewOf({ ...base, expiresOn: '2031-05-31', edit, late: true }).banner).toBe(true)
    // A piece ending soon joins the update, with no banner of its own.
    expect(reviewOf({ ...base, expiresOn: '2027-01-15', edit })).toEqual({
      piece: true,
      banner: false,
      unchanged: false,
    })
    // Its new piece given, still nothing to confirm as it stands.
    expect(reviewOf({ ...base, expiresOn: '2027-01-15', edit, identityDone: true })).toEqual({
      piece: false,
      banner: false,
      unchanged: false,
    })
  })
})

describe('#958, INV-10 for an update she opened to change a block', () => {
  const open = { edit: 'wealth_and_source_of_funds', change: null, sentAt: null }
  it('owes no date: opened by her, nothing declared, not sent, not restricted', () => {
    expect(openedToEdit(open, false)).toBe(true)
  })
  it('owes one otherwise', () => {
    expect(openedToEdit(null, false)).toBe(false)
    expect(openedToEdit({ ...open, edit: null }, false)).toBe(false)
    expect(openedToEdit({ ...open, change: { kind: 'country' } }, false)).toBe(false)
    expect(openedToEdit({ ...open, sentAt: '2026-12-08T09:00:00Z' }, false)).toBe(false)
    expect(openedToEdit(open, true)).toBe(false)
    // The review date come during it (#974): `core` serves its answer date, and the home says it.
    expect(openedToEdit({ ...open, answerBy: '2027-05-11' }, false)).toBe(false)
  })
})

describe('the parts an update she opened names (#974)', () => {
  it('the block she opened it for, then each part saved since, once, in INV-106’s order', () => {
    const at = '2026-12-08T09:00:00Z'
    const change = (kind: string) => ({
      kind,
      savedAt: at,
      source: 'holder',
      fields: [],
      was: null,
    })
    expect(editParts({ edit: 'wealth_and_source_of_funds', changes: [] })).toEqual([
      'wealth_and_source_of_funds',
    ])
    expect(
      editParts({
        edit: 'wealth_and_source_of_funds',
        changes: [change('contact'), change('wealth_and_source_of_funds'), change('quiz')],
      }),
    ).toEqual(['wealth_and_source_of_funds', 'contact'])
    // The PEP status is saved with the tax residence, on its page: one part, named once.
    expect(
      editParts({ edit: null, changes: [change('pep_status'), change('tax_residence')] }),
    ).toEqual(['tax_residence'])
    // Another's save (an adviser's, 1vest's) is not hers.
    expect(
      editParts({ edit: null, changes: [{ kind: 'contact', source: 'adviser_on_behalf' }] }),
    ).toEqual([])
    expect(editParts(null)).toEqual([])
  })

  it('an hour reads « 10 h 42 » in French, « 10:42 » in English, in Paris', () => {
    expect(hourSaid('2026-12-08T09:42:00.000Z', 'fr')).toBe('10\u00a0h\u00a042')
    expect(hourSaid('2026-12-08T09:42:00.000Z', 'en')).toBe('10:42')
  })

  it('a situation is complete with every field `core` requires of it', () => {
    const whole = {
      professionalStatus: 'executive',
      profession: 'Dirigeante',
      sector: 'J',
      company: 'Exemple SAS',
      incomeBand: 'b1',
      netWealthBand: 'b1',
      financialAssetsBand: 'b1',
      debtServiceBand: 'b1',
      sourceOfFunds: ['savings'],
    }
    expect(situationComplete(whole)).toBe(true)
    expect(situationComplete({ ...whole, company: '' })).toBe(false)
    expect(situationComplete({ ...whole, sourceOfFunds: [] })).toBe(false)
    expect(situationComplete({ ...whole, sourceOfFunds: ['other'] })).toBe(false)
    const student = { ...whole, professionalStatus: 'student', sector: undefined, company: '' }
    expect(situationComplete(student)).toBe(true)
  })

  it('a contact’s line names the phone alone, or the address with its proof', () => {
    expect(changeShape(['phone'])).toBe('phone')
    expect(changeShape(['address'])).toBe('address')
    expect(changeShape(['address', 'proof'])).toBe('address')
    expect(changeShape(['address', 'phone'])).toBe('other')
    expect(changeShape(['proof'])).toBe('other')
    expect(changeShape([])).toBe('other')
  })
})

describe('homePiece (D1 `Accueil`, suite v12 `DossierRevueAppels`, #963)', () => {
  const at = (o: Partial<Parameters<typeof homePiece>[0]>) =>
    homePiece({ expiring: true, held: null, updateState: null, pieceUpdate: false, ...o })
  it('a piece that ends, nothing else: its row and its card with « Mettre à jour »', () => {
    expect(at({})).toEqual({ row: true, card: 'offer' })
  })
  it('in review: no row, the card with its sentence alone', () => {
    expect(at({ held: 'review' })).toEqual({ row: false, card: 'held' })
  })
  it('an item requested: as in review, its own rows apart (#934)', () => {
    expect(at({ held: 'requested' })).toEqual({ row: false, card: 'held' })
  })
  it('refused: neither', () => {
    expect(at({ held: 'rejected' })).toEqual({ row: false, card: null })
  })
  it('an update: the row only while the piece opened it, none once sent', () => {
    expect(at({ updateState: 'due', pieceUpdate: true }).row).toBe(true)
    expect(at({ updateState: 'due' }).row).toBe(false)
    expect(at({ updateState: 'sent' }).row).toBe(false)
  })
  it('no piece ending: nothing', () => {
    expect(at({ expiring: false })).toEqual({ row: false, card: null })
  })
})

describe('where a step of the file leads back once saved (#934, #974)', () => {
  it('INV-106 from its « Modifier »; an answer page only for « Corriger mon adresse »', () => {
    expect(stepBack('/profil/dossier/mise-a-jour')).toBe('/profil/dossier/mise-a-jour')
    expect(stepBack('/profil/dossier/demandes/r-1')).toBeNull()
    expect(stepBack('/profil/dossier/demandes/r-1', true)).toBe('/profil/dossier/demandes/r-1')
    expect(stepBack('/profil/dossier/mise-a-jour', true)).toBe('/profil/dossier/mise-a-jour')
    // A subscription's request (INV-56, #920 INV-A4).
    expect(stepBack('/souscriptions/s-1/demandes/r-1', true)).toBe(
      '/souscriptions/s-1/demandes/r-1',
    )
    expect(stepBack('/souscriptions/s-1/demandes/r-1')).toBeNull()
    expect(stepBack('/souscriptions/s-1/demandes/r-1/x', true)).toBeNull()
  })

  it('follows nothing else', () => {
    for (const away of [
      'https://exemple.fr',
      '//exemple.fr',
      '/profil/dossier/mise-a-jour/../../x',
      '/profil/dossier/demandes/r-1/x',
      '/',
    ])
      expect(stepBack(away, true)).toBeNull()
    expect(stepBack(['/profil/dossier/mise-a-jour'], true)).toBeNull()
    expect(stepBack(undefined)).toBeNull()
  })
})

describe('« Corriger mon adresse » from a request (#920 INV-A4)', () => {
  const back = '/souscriptions/s-1/demandes/r-1'
  it('opens the block where the address can be changed now', () => {
    expect(addressFixOf('approved', back)).toBe(CONTACT)
    expect(addressFixOf('info_requested', back)).toBe(
      `/dossier/coordonnees?retour=${encodeURIComponent(back)}`,
    )
  })
  it('is not offered while the file is sent or in review', () => {
    for (const status of ['submitted', 'in_review', 'draft', 'rejected', null, undefined])
      expect(addressFixOf(status, back)).toBeUndefined()
  })
})
