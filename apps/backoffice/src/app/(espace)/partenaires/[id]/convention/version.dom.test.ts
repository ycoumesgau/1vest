// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgreementDraft, AgreementProposal } from '../../../../../lib/agreement-version'

// BO-51 « Nouvelle version de la convention » (D3 v176 `BO-51-nouvelle-version`; its states, D3
// v187 `BO-51-nouvelle-version-etats`) and « Première convention » (D3 v187
// `BO-51-premiere-convention`): the signed agreement first, its reading in the fields, each rate
// checked as its field is left, and what stops « Enregistrer », in a summary and under each
// field. The actions are stood in for; the words are the catalogue's French.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}))
const actions = vi.hoisted(() => ({
  prepareAgreement: vi.fn(),
  readAgreementAction: vi.fn(),
  saveVersionAction: vi.fn(),
}))
vi.mock('./actions', () => actions)
const upload = vi.hoisted(() => ({ answer: null as null | { error: string } }))
vi.mock('@1vest/portal/upload', () => ({
  sendToCore: async (file: File) =>
    upload.answer ?? { key: 'firms/f/agreements/k1', mimeType: file.type, title: file.name },
}))

const { VersionPanel } = await import('./version')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const VCE = 'c0000000-0000-4000-8000-000000000001'
const VFC = 'c0000000-0000-4000-8000-000000000002'
const vce = {
  shareClassId: VCE,
  fund: { id: 'f1', name: '1vest Capital Europe 3', shortName: 'VCE 3' },
  classCode: 'A',
  open: true,
  entryFeeCapBp: 400,
  entryFeeMaxBp: 400,
  retrocessionBp: 4500,
  takesRetro: true,
  rule: {
    feeBp: 180,
    base: 'nav_share' as const,
    unit: 'pct_of_fee' as const,
    maxBp: 5000,
    pureRegistered: false,
    source: 'VCE 3 rules, art. 22.4',
    article: '22.4',
  },
}
const eec = {
  shareClassId: VFC,
  fund: { id: 'f2', name: '1vest Founders Club 3', shortName: 'VFC 3' },
  classCode: 'A',
  open: true,
  entryFeeCapBp: 400,
  entryFeeMaxBp: 400,
  retrocessionBp: null,
  takesRetro: false,
  rule: null,
}
const draft: AgreementDraft = {
  version: 3,
  follows: { version: 2, startsOn: '2026-01-15', endsOn: null },
  readingCap: 30,
  classes: [vce, eec],
}
const read: AgreementProposal = {
  ...draft,
  signedOn: '2026-11-26',
  signedPage: 6,
  startsOn: '2027-01-01',
  startsArticle: '1',
  annexPage: 5,
  pageCount: 6,
  rates: [
    { shareClassId: VCE, entryFeeCapBp: 400, retrocessionBp: 4800 },
    { shareClassId: VFC, entryFeeCapBp: 400, retrocessionBp: null },
  ],
  terms: null,
  termsArticles: null,
}
// A first agreement: no version followed, the classes still unrated (D3 v187).
const firstDraft: AgreementDraft = {
  version: 1,
  follows: null,
  readingCap: 30,
  classes: [
    { ...vce, entryFeeCapBp: null, retrocessionBp: null },
    { ...eec, entryFeeCapBp: null, takesRetro: true },
  ],
}
const firstRead: AgreementProposal = {
  ...firstDraft,
  signedOn: '2026-12-02',
  signedPage: 9,
  startsOn: '2027-01-01',
  startsArticle: '2',
  annexPage: 7,
  pageCount: 9,
  rates: [{ shareClassId: VCE, entryFeeCapBp: 350, retrocessionBp: 4000 }],
  terms: {
    model: 'retrocession',
    modelArticle: '4',
    frequency: 'quarterly',
    frequencyArticle: '5',
    minimumAmount: 5000,
    minimumArticle: '5',
    invoicingMode: 'self_billing',
    invoicingArticle: '6',
  },
  termsArticles: { from: '4', to: '6' },
}

let root: Root
beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>'
  root = createRoot(document.getElementById('app') as HTMLElement)
  for (const f of Object.values(actions)) f.mockReset()
  upload.answer = null
  actions.saveVersionAction.mockResolvedValue(undefined)
  actions.readAgreementAction.mockResolvedValue(read)
})
afterEach(async () => {
  await act(async () => root.unmount())
})

async function open(given: AgreementDraft | null = draft) {
  await act(async () => {
    root.render(
      h(VersionPanel, {
        firmId: 'f',
        firmName: 'Cabinet Orvalis Conseil',
        draft: given,
        close: '/partenaires/f/convention',
        locale: 'fr',
      }),
    )
  })
  await act(async () => {})
}
const panel = () => document.querySelector('[role="dialog"]') as HTMLElement
const flat = (s: string | null | undefined) => (s ?? '').replace(/[\u00a0\u202f\u2009]/g, ' ')
const text = () => flat(panel().textContent)
const button = (label: string) =>
  [...panel().querySelectorAll('button')].find((b) => b.textContent === label) as HTMLButtonElement
const labelled = (label: string) =>
  [...panel().querySelectorAll('input')].find(
    (i) =>
      panel().querySelector(`label[for="${i.id}"]`)?.textContent === label ||
      i.getAttribute('aria-label') === label,
  ) as HTMLInputElement
const describedBy = (input: HTMLInputElement) =>
  flat(
    (input.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => (id ? document.getElementById(id)?.textContent : ''))
      .join(' '),
  )
/** What is said in a rate's cell: its error, what was read, « Était », the check. */
const cell = (input: HTMLInputElement) => flat(input.closest('td, .bo51v-cell')?.textContent)
async function drop(
  file = new File(['%PDF-1.7'], 'convention-v3-signee.pdf', { type: 'application/pdf' }),
) {
  const input = panel().querySelector('input[type="file"]') as HTMLInputElement
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await act(async () => {})
  await act(async () => {})
}
async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    input.focus()
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function leave(input: HTMLInputElement) {
  await act(async () => {
    input.blur()
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
  })
}
async function save(label = 'Enregistrer la version 3') {
  await act(async () => button(label).click())
  await act(async () => {})
}
const RETRO = 'Rétrocession, 1vest Capital Europe 3, en % des frais de gestion'
const ENTRY = 'Plafond des droits d’entrée, 1vest Capital Europe 3, en %'

describe('BO-51 « Nouvelle version de la convention »', () => {
  it('opens on the version followed’s rates, and sums up what is missing on « Enregistrer »', async () => {
    await open()
    expect(text()).toContain(
      'Cabinet Orvalis Conseil, version 3. La version 2 reste en vigueur jusqu’à la date d’effet.',
    )
    expect(labelled(RETRO).value).toBe('45')
    expect(text()).toContain('Repris de la version 2')
    await save()
    expect(text()).toContain('3 champs à corriger')
    expect(text()).toContain('La convention signée, Signée le, En vigueur le.')
    expect(text()).toContain(
      'Déposez la convention signée : une version ne s’enregistre pas sans elle.',
    )
    expect(text()).toContain('Saisissez la date de signature, lue sur la convention.')
    expect(actions.saveVersionAction).not.toHaveBeenCalled()
    // Each name in the summary leads to its field.
    const link = [...panel().querySelectorAll('a')].find((a) => a.textContent === 'Signée le')
    await act(async () => link?.click())
    expect(document.activeElement).toBe(labelled('Signée le'))
  })

  it('fills the days and rates read, says what changes, and saves them in basis points', async () => {
    await open()
    await drop()
    expect(text()).toContain('Lecture automatique : 2 dates et 3 taux remplis')
    expect(text()).toContain(
      'Signature page 6, date d’effet à l’article 1, taux de l’annexe page 5. Un seul taux change : la rétrocession de 1vest Capital Europe 3 passe de 45 % à 48 %.',
    )
    expect(text()).toContain('PDF, 6 pages, déposé par vous')
    expect(labelled('Signée le').value).toBe('26/11/2026')
    expect(text()).toContain('Lue article 1. La version 2 s’arrête le 31/12/2026.')
    expect(text()).toContain('Sous le maximum')
    expect(text()).toContain('Maximum 50 %, article 22.4')
    expect(text()).toContain('Était 45 % en version 2')
    // A retrocession read is said in the reading's box, not under its field (the main frame); an
    // entry fee cap the version followed had keeps no tag either.
    expect(cell(labelled(RETRO)).includes('Lu page 5.')).toBe(false)
    expect(cell(labelled(ENTRY)).includes('Lu page 5.')).toBe(false)
    // A rate read as the version followed had it says no « Était ».
    expect(cell(labelled(ENTRY)).includes('Était')).toBe(false)
    await save()
    expect(actions.saveVersionAction).toHaveBeenCalledWith('f', {
      key: 'firms/f/agreements/k1',
      title: 'convention-v3-signee.pdf',
      signedOn: '2026-11-26',
      startsOn: '2027-01-01',
      rates: [
        { shareClassId: VCE, entryFeeCapBp: 400, retrocessionBp: 4800 },
        { shareClassId: VFC, entryFeeCapBp: 400, retrocessionBp: null },
      ],
      terms: null,
    })
  })

  it('says where a changed entry fee cap was read (state 10)', async () => {
    actions.readAgreementAction.mockResolvedValue({
      ...read,
      rates: [
        { shareClassId: VCE, entryFeeCapBp: 350, retrocessionBp: 4800 },
        { shareClassId: VFC, entryFeeCapBp: 400, retrocessionBp: null },
      ],
    })
    await open()
    await drop()
    expect(labelled(ENTRY).value).toBe('3,50')
    expect(cell(labelled(ENTRY))).toContain('Lu page 5.')
    expect(cell(labelled(ENTRY))).toContain('Était 4 % en version 2')
  })

  it('keeps a rate typed before the reading, and says what the reading found under it', async () => {
    await open()
    await type(labelled(RETRO), '47')
    await leave(labelled(RETRO))
    await drop()
    expect(labelled(RETRO).value).toBe('47')
    expect(cell(labelled(RETRO))).toContain('Lu page 5 : 48 %')
    // The reading's box says what was read, not what was typed (D3 v187, state 6).
    expect(text()).toContain('passe de 45 % à 48 %')
    expect(text().includes('à 47 %')).toBe(false)
    // « Annuler » only closes: the kit's tertiary button (D3 v187, the drawer's foot).
    const cancel = [...document.querySelectorAll('.iv-sidepanel__foot button')].find(
      (b) => b.textContent === 'Annuler',
    )
    expect(cancel?.classList.contains('iv-button--tertiary')).toBe(true)
  })

  it('checks a rate once its field is left, never while it is typed', async () => {
    await open()
    await drop()
    await type(labelled(RETRO), '52')
    expect(text().includes('Au-dessus du maximum')).toBe(false)
    expect(text().includes('Au plus 50 %')).toBe(false)
    await leave(labelled(RETRO))
    expect(text()).toContain('Au-dessus du maximum')
    expect(describedBy(labelled(RETRO))).toContain(
      'Au plus 50 %, le maximum du règlement du fonds. Un taux au-dessus ne s’enregistre pas.',
    )
    // Typed again, the field says nothing until it is left (D3 v187, state 6).
    await type(labelled(RETRO), '53')
    expect(describedBy(labelled(RETRO)).includes('Au plus 50 %')).toBe(false)
    expect(text().includes('Au-dessus du maximum')).toBe(false)
    await leave(labelled(RETRO))
    expect(text()).toContain('Au-dessus du maximum')
    await type(labelled(RETRO), 'x')
    await save()
    expect(text()).toContain('1 champ à corriger')
    // What the version followed had stays said under a value that is not a number (state 7).
    expect(cell(labelled(RETRO))).toContain('Était 45 % en version 2')
    expect(text()).toContain('Saisissez un nombre, par exemple 48 ou 47,5.')
    expect(actions.saveVersionAction).not.toHaveBeenCalled()
  })

  it('says core’s refusals under their fields, with the version’s days', async () => {
    await open()
    await drop()
    actions.saveVersionAction.mockResolvedValue({
      fields: { startsOn: 'not_after_version', [`rates.${VCE}.retrocessionBp`]: 'above_max' },
      error: null,
    })
    await save()
    // Under their fields only: no summary for a refusal of `core` (D3 v187, state 8).
    expect(text().includes('à corriger')).toBe(false)
    expect(describedBy(labelled('En vigueur le'))).toContain(
      'La version 2 est en vigueur depuis le 15/01/2026 : la version 3 prend effet après cette date.',
    )
    expect(describedBy(labelled(RETRO))).toContain(
      'Au plus 50 %, le maximum du règlement du fonds.',
    )
    // Typing in a refused field takes its refusal away.
    await type(labelled('En vigueur le'), '02/01/2027')
    expect(text().includes('prend effet après cette date')).toBe(false)
    actions.saveVersionAction.mockResolvedValue({
      fields: {},
      error: 'La convention est suspendue : une nouvelle version ne s’enregistre pas.',
    })
    await type(labelled(RETRO), '48')
    await save()
    expect(text()).toContain(
      'La convention est suspendue : une nouvelle version ne s’enregistre pas.',
    )
  })

  it('leaves the days to type when the reading is unavailable, or its daily cap reached', async () => {
    actions.readAgreementAction.mockResolvedValue({ error: 'unavailable', pageCount: 6 })
    await open()
    await drop()
    expect(text()).toContain('La lecture automatique est indisponible pour le moment')
    // The file's pages, counted by `core` without the reading (D3 v187, state 3).
    expect(text()).toContain('PDF, 6 pages, déposé par vous')
    expect(labelled('Signée le').value).toBe('')
    expect(labelled(RETRO).value).toBe('45')
    await act(async () => root.unmount())
    root = createRoot(document.getElementById('app') as HTMLElement)
    actions.readAgreementAction.mockResolvedValue({ error: 'daily_cap' })
    await open()
    await drop()
    expect(text()).toContain('Plafond quotidien des lectures automatiques atteint')
    expect(text()).toContain('Votre compte a fait les 30 lectures automatiques permises par jour')
  })

  it('says when the reading found nothing, and keeps the file', async () => {
    actions.readAgreementAction.mockResolvedValue({
      ...read,
      signedOn: null,
      startsOn: null,
      rates: [],
    })
    await open()
    await drop()
    expect(text()).toContain('La lecture automatique n’a rien pu lire')
    expect(button('Remplacer')).toBeDefined()
  })

  it('refuses a file that is no PDF, or too big, before sending it', async () => {
    await open()
    await drop(new File(['x'], 'convention.docx', { type: 'application/msword' }))
    expect(text()).toContain('Ce fichier n’est pas un PDF. Déposez la convention signée, en PDF.')
    expect(button('Choisir un autre fichier')).toBeDefined()
    expect(actions.readAgreementAction).not.toHaveBeenCalled()
    const big = new File(['%PDF'], 'convention.pdf', { type: 'application/pdf' })
    Object.defineProperty(big, 'size', { value: 24.6 * 1024 * 1024 })
    await drop(big)
    expect(text()).toContain('Ce fichier fait 24,6 Mo : 20 Mo au plus.')
    await drop(new File(['%PDF-1.7 /Encrypt 5 0 R'], 'convention.pdf', { type: 'application/pdf' }))
    expect(text()).toContain('Ce fichier ne s’ouvre pas : déposez une version sans mot de passe.')
    upload.answer = { error: 'daily_cap' }
    await drop()
    expect(text()).toContain('Le nombre de dépôts du jour est atteint.')
    expect(actions.readAgreementAction).not.toHaveBeenCalled()
  })

  it('says so when core does not serve the version to follow', async () => {
    await open(null)
    expect(text()).toContain('La version en vigueur de la convention ne s’affiche pas.')
    expect(button('Enregistrer la version 3')).toBeUndefined()
  })
})

describe('BO-51 « Première convention »', () => {
  it('opens with no part, and asks for the terms and a part on « Enregistrer »', async () => {
    await open(firstDraft)
    expect(text()).toContain('Première convention')
    expect(text()).toContain('Aucune part. Ajoutez les parts de l’annexe de la convention.')
    await save('Enregistrer la convention')
    expect(text()).toContain('7 champs à corriger')
    expect(text()).toContain('Choisissez le modèle de rémunération, lu sur la convention.')
    expect(text()).toContain('Ajoutez au moins une part de l’annexe de la convention.')
    expect(actions.saveVersionAction).not.toHaveBeenCalled()
  })

  it('fills the terms and parts read, adds a part by hand, and saves the terms', async () => {
    actions.readAgreementAction.mockResolvedValue(firstRead)
    await open(firstDraft)
    await drop()
    expect(text()).toContain('Lecture automatique : 2 dates, 4 termes, 1 part et 2 taux remplis')
    expect(text()).toContain(
      'Signature page 9, date d’effet à l’article 2, termes aux articles 4 à 6, parts et taux de l’annexe page 7.',
    )
    expect(labelled('Montant minimal payé').value).toBe('50,00')
    expect(cell(labelled(RETRO))).toContain('Lu annexe, page 7.')
    // « Ajouter une part »: the classes offered, not those already listed.
    await act(async () => button('Ajouter une part').click())
    const items = [...panel().querySelectorAll('[role="menuitem"]')]
    expect(items.map((i) => i.textContent)).toEqual(['1vest Founders Club 3, part A'])
    await act(async () => (items[0] as HTMLElement).click())
    await type(labelled('Plafond des droits d’entrée, 1vest Founders Club 3, en %'), '4,00')
    await type(labelled('Rétrocession, 1vest Founders Club 3, en % des frais de gestion'), '30')
    await save('Enregistrer la convention')
    expect(actions.saveVersionAction).toHaveBeenCalledWith('f', {
      key: 'firms/f/agreements/k1',
      title: 'convention-v3-signee.pdf',
      signedOn: '2026-12-02',
      startsOn: '2027-01-01',
      rates: [
        { shareClassId: VCE, entryFeeCapBp: 350, retrocessionBp: 4000 },
        { shareClassId: VFC, entryFeeCapBp: 400, retrocessionBp: 3000 },
      ],
      terms: {
        model: 'retrocession',
        frequency: 'quarterly',
        minimumAmount: 5000,
        invoicingMode: 'self_billing',
      },
    })
  })
})
