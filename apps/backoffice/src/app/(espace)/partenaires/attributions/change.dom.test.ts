// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  AttributionsView,
  InstructionProposal,
  ToAttribute,
} from '../../../../lib/attributions'
import { formatsOf } from '../../../../lib/formats'

// BO-85's dialog (D3 v145 `BO-85-changement`; v172 `BO-85-attribuer`, `BO-85-etats`): the
// instruction first, its reading in the fields, and what stops « Enregistrer ». The actions are
// stood in for; the words are the catalogue's French.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}))
const actions = vi.hoisted(() => ({
  changeFirmAction: vi.fn(),
  prepareInstruction: vi.fn(),
  readInstructionAction: vi.fn(),
}))
vi.mock('./actions', () => actions)
vi.mock('@1vest/portal/upload', () => ({
  sendToCore: async (file: File) => ({
    key: 'attributions/k1',
    mimeType: file.type,
    title: file.name,
  }),
}))

const { ChangeDialog } = await import('./change')
const { changeWords, givenBy } = await import('./words')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const ANTOINE = 'a0000000-0000-4000-8000-000000000001'
const CASTEL = 'a0000000-0000-4000-8000-000000000002'
const VCE_A = 'c0000000-0000-4000-8000-000000000001'
const ESO_A = 'c0000000-0000-4000-8000-000000000002'
const LORMEL = 'f0000000-0000-4000-8000-000000000001'
const HELIANTHE = 'f0000000-0000-4000-8000-000000000002'
const OP = 'b0000000-0000-4000-8000-000000000001'
const vce = {
  shareClassId: VCE_A,
  fundName: '1vest Capital Europe 3',
  fundShortName: 'VCE 3',
  classCode: 'A',
  unitDecimals: 4,
}
const eso = {
  ...vce,
  shareClassId: ESO_A,
  fundName: '1vest Secondaries Opportunities 3',
  fundShortName: 'VFO 3',
}
const castel: ToAttribute = {
  kind: 'transfer',
  holderId: CASTEL,
  holderName: 'Honorine Castel',
  class: vce,
  unitsScaled: 1_500_000,
  since: '2026-09-22',
  operationId: OP,
  firm: null,
  from: {
    kind: 'donation',
    name: 'Maurice Castel',
    civility: 'M.',
    firm: { id: 'f-estuaire', name: 'Estuaire Gestion Privée' },
  },
}
const view: AttributionsView = {
  asOf: '2026-11-12T08:40:00.000Z',
  earliestOn: '2026-10-01',
  toAttribute: [castel],
  changes: [],
  holdings: [
    {
      holderId: ANTOINE,
      holderName: 'Antoine Mercadier',
      class: vce,
      firm: { id: LORMEL, name: 'Cabinet Lormel Conseil' },
      unitsScaled: 2_000_000,
      since: '2025-03-12',
    },
    {
      holderId: ANTOINE,
      holderName: 'Antoine Mercadier',
      class: eso,
      firm: { id: LORMEL, name: 'Cabinet Lormel Conseil' },
      unitsScaled: 400_000,
      since: '2025-03-12',
    },
  ],
  firms: [
    {
      id: HELIANTHE,
      name: 'Hélianthe Patrimoine',
      classes: [{ shareClassId: VCE_A, startsOn: '2026-01-15', endsOn: null }],
    },
    {
      id: LORMEL,
      name: 'Cabinet Lormel Conseil',
      classes: [
        { shareClassId: VCE_A, startsOn: '2025-01-01', endsOn: null },
        { shareClassId: ESO_A, startsOn: '2025-01-01', endsOn: null },
      ],
    },
  ],
}
const read = (over: Partial<InstructionProposal> = {}): InstructionProposal => ({
  holding: { holderId: ANTOINE, shareClassId: VCE_A, firmId: LORMEL },
  firmId: HELIANTHE,
  effectiveOn: '2026-10-16',
  signedOn: '2026-10-10',
  reason: 'Le client a rejoint le cabinet Hélianthe Patrimoine.',
  page: 1,
  filled: 4,
  ...over,
})

let root: Root
beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>'
  root = createRoot(document.getElementById('app') as HTMLElement)
  for (const f of Object.values(actions)) f.mockReset()
  actions.changeFirmAction.mockResolvedValue(undefined)
})
afterEach(async () => {
  await act(async () => root.unmount())
})

async function open(row: ToAttribute | null = null) {
  const w = { ...formatsOf('fr'), me: null }
  await act(async () => {
    root.render(
      h(ChangeDialog, {
        view,
        row,
        close: '/partenaires/attributions',
        words: changeWords(view, row, w),
        locale: 'fr',
      }),
    )
  })
  await act(async () => {})
}
const dialog = () => document.querySelector('[role="dialog"]') as HTMLElement
const text = () => dialog().textContent ?? ''
const button = (label: string) =>
  [...dialog().querySelectorAll('button')].find((b) => b.textContent === label) as HTMLButtonElement
async function drop() {
  const input = dialog().querySelector('input[type="file"]') as HTMLInputElement
  const file = new File(['%PDF'], 'instruction-mercadier.pdf', { type: 'application/pdf' })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await act(async () => {})
}
const field = (name: string) =>
  dialog().querySelector(`[name="${name}"]`) as HTMLInputElement | HTMLSelectElement
async function choose(name: string, value: string) {
  const select = field(name) as HTMLSelectElement
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(select, value)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

describe('BO-85 « Changer le cabinet d’une détention »', () => {
  it('says the instruction is missing under the drop zone, goes there, and sends nothing (v172 state 8)', async () => {
    await open()
    await act(async () => button('Enregistrer le changement').click())
    expect(
      text().includes(
        'Déposez l’instruction écrite du client : sans elle, le changement ne s’enregistre pas.',
      ),
    ).toBe(true)
    expect(dialog().querySelector('.iv-field--error')?.contains(document.activeElement)).toBe(true)
    expect(actions.changeFirmAction).not.toHaveBeenCalled()
  })

  it('fills the holding, the firm, the day and the reason from the reading, and saves them', async () => {
    actions.readInstructionAction.mockResolvedValue(read())
    await open()
    await drop()
    expect(text().includes('Lecture automatique : 3 champs remplis')).toBe(true)
    expect(text().includes('Client, détention, nouveau cabinet et date d’effet lus page 1.')).toBe(
      true,
    )
    expect(text().includes('Instruction signée le 10/10/2026.')).toBe(true)
    expect(field('holding').value).toBe(`${ANTOINE}.${VCE_A}.${LORMEL}`)
    expect(field('firm').value).toBe(HELIANTHE)
    expect(field('effectiveOn').value).toBe('16/10/2026')
    // Each field read says so, with the quarter shared to the day.
    expect(
      text().includes(
        'Lue page 1. Le trimestre est partagé à ce jour : 15 jours pour Cabinet Lormel Conseil, 77 jours pour Hélianthe Patrimoine.',
      ),
    ).toBe(true)
    expect(
      text().includes(
        'Reconnue page 1. Cabinet actuel : Cabinet Lormel Conseil, depuis le 12/03/2025.',
      ),
    ).toBe(true)
    await act(async () => button('Enregistrer le changement').click())
    expect(actions.changeFirmAction).toHaveBeenCalledWith({
      holderId: ANTOINE,
      shareClassId: VCE_A,
      fromFirmId: LORMEL,
      operationId: null,
      firmId: HELIANTHE,
      effectiveOn: '16/10/2026',
      reason: 'Le client a rejoint le cabinet Hélianthe Patrimoine.',
      key: 'attributions/k1',
      mimeType: 'application/pdf',
      title: 'instruction-mercadier.pdf',
      instructionOn: '2026-10-10',
    })
  })

  it('says a field the reading left, and a firm that is already the holding’s (v172 states 5, 9)', async () => {
    actions.readInstructionAction.mockResolvedValue(
      read({ firmId: LORMEL, effectiveOn: null, filled: 3 }),
    )
    await open()
    await drop()
    expect(text().includes('Lecture automatique : 2 champs sur 3')).toBe(true)
    expect(text().includes('Non lu : date d’effet, l’instruction n’en donne pas.')).toBe(true)
    expect(text().includes('Non lue. Saisissez la date d’effet.')).toBe(true)
    expect(
      text().includes(
        'Cabinet Lormel Conseil est déjà le cabinet de cette détention, depuis le 12/03/2025.',
      ),
    ).toBe(true)
    await act(async () => button('Enregistrer le changement').click())
    expect(actions.changeFirmAction).not.toHaveBeenCalled()
  })

  it('keeps a firm read whose agreement does not open the class, in error (v172 state 10)', async () => {
    actions.readInstructionAction.mockResolvedValue(
      read({ holding: { holderId: ANTOINE, shareClassId: ESO_A, firmId: LORMEL } }),
    )
    await open()
    await drop()
    expect(field('holding').value).toBe(`${ANTOINE}.${ESO_A}.${LORMEL}`)
    expect(
      text().includes(
        'La convention de Hélianthe Patrimoine n’ouvre pas VFO 3, part A. Choisissez un autre cabinet, ou « Sans cabinet ».',
      ),
    ).toBe(true)
    // « Sans cabinet » is offered for a holding a firm carries.
    await choose('firm', 'none')
    expect(text().includes('n’ouvre pas')).toBe(false)
  })

  it('says a day core refuses under the day, and keeps the entry (v172 state 6)', async () => {
    actions.readInstructionAction.mockResolvedValue(read())
    actions.changeFirmAction.mockResolvedValue({ error: 'TRIMESTRE-EMIS', field: 'effectiveOn' })
    await open()
    await drop()
    await act(async () => button('Enregistrer le changement').click())
    const error = dialog().querySelector('.iv-field__error')
    expect(error?.textContent).toBe('TRIMESTRE-EMIS')
    expect(field('effectiveOn').value).toBe('16/10/2026')
    expect(text().includes('instruction-mercadier.pdf')).toBe(true)
  })
})

describe('BO-85 « Attribuer » (D3 v172 `BO-85-attribuer`)', () => {
  it('says who gave a transfer, a firm’s client or a direct one, and nothing when unknown', () => {
    const w = { ...formatsOf('fr'), me: null }
    const tessier = { id: 'f-tessier', name: 'Cabinet Tessier Conseil' }
    const helianthe = { id: HELIANTHE, name: 'Hélianthe Patrimoine' }
    const lines = [
      castel.from,
      { kind: 'succession' as const, name: 'Lucienne Delcourt', civility: 'Mme', firm: null },
      { kind: 'sale' as const, name: 'Maurice Castel', civility: 'M.', firm: tessier },
      { kind: 'donation' as const, name: 'Odile Fenouillet', civility: 'Mme', firm: helianthe },
      null,
    ].map((from) => givenBy({ ...castel, from }, w))
    expect(lines).toEqual([
      'Donation de Maurice Castel, client d’Estuaire Gestion Privée',
      'Succession de Lucienne Delcourt, cliente en direct',
      'Cession par Maurice Castel, client de Cabinet Tessier Conseil',
      'Donation d’Odile Fenouillet, cliente d’Hélianthe Patrimoine',
      null,
    ])
  })

  it('fixes the holding, proposes the first open day, and says the days with no firm', async () => {
    actions.readInstructionAction.mockResolvedValue(
      read({
        holding: { holderId: CASTEL, shareClassId: VCE_A, firmId: null },
        effectiveOn: null,
        reason: 'La porteuse désigne Hélianthe Patrimoine pour suivre les parts reçues.',
        signedOn: '2026-10-28',
        filled: 3,
      }),
    )
    await open(castel)
    expect(text().includes('Attribuer les parts de Honorine Castel')).toBe(true)
    expect(text().includes('Honorine Castel : 1vest Capital Europe 3, part A, 150 parts')).toBe(
      true,
    )
    expect(text().includes('Transfert de parts du 22/09/2026')).toBe(true)
    expect(text().includes('Donation de Maurice Castel, client d’Estuaire Gestion Privée')).toBe(
      true,
    )
    expect(field('holding')).toBe(null)
    expect(field('effectiveOn').value).toBe('01/10/2026')
    expect(
      text().includes(
        'Le jour du transfert, le 22/09/2026, tombe dans le 3e trimestre 2026, déjà émis : un relevé émis ne change pas. Première date possible : 01/10/2026.',
      ),
    ).toBe(true)
    await drop()
    expect(text().includes('Lecture automatique : 2 champs remplis')).toBe(true)
    expect(text().includes('Cabinet et motif lus page 1.')).toBe(true)
    expect(text().includes('Instruction signée par Honorine Castel le 28/10/2026.')).toBe(true)
    expect(
      text().includes(
        'Du 22/09/2026 au 30/09/2026, les parts restent sans cabinet : aucune rétrocession. Au 4e trimestre 2026, elles comptent pour Hélianthe Patrimoine dès le 01/10/2026.',
      ),
    ).toBe(true)
    // A transfer is given to a firm: « Sans cabinet » is the row's own action.
    expect([...(field('firm') as HTMLSelectElement).options].some((o) => o.value === 'none')).toBe(
      false,
    )
    await act(async () => button('Enregistrer l’attribution').click())
    expect(actions.changeFirmAction).toHaveBeenCalledWith(
      expect.objectContaining({
        holderId: CASTEL,
        operationId: OP,
        fromFirmId: null,
        firmId: HELIANTHE,
        effectiveOn: '01/10/2026',
      }),
    )
  })
})
