// @vitest-environment happy-dom
// « Modifier » on « Identité de la société » (D2 v184 `PAR-26-aide` 20 a): the new Kbis dropped,
// read, marked field by field and compared with the register and the file; leaving with it not
// saved asks first (as 18 f).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExtractState } from '../lib/company-extract'

const actions = vi.hoisted(() => ({
  checkCompanyExtract: vi.fn(async (_input: unknown): Promise<unknown> => null),
  dropCompanyExtract: vi.fn(),
  saveCompanyExtract: vi.fn(async () => null),
  withdrawCompanyExtract: vi.fn(async (_input: unknown) => undefined),
}))
vi.mock('../app/(parcours)/clients/[id]/societe/extract-actions', () => actions)
vi.mock('../lib/upload-actions', () => ({ prepareFileDocument: vi.fn() }))
const send = vi.hoisted(() => vi.fn())
vi.mock('./send-to-core', () => ({ sendToCore: send }))
const push = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const { CompanyExtractStep } = await import('./company-extract')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const DOC = '00000000-0000-4000-8000-00000000c002'
const BACK = '/clients/mises-a-jour?aider=h'

let root: Root | undefined
beforeEach(() => {
  send.mockImplementation(async (file: File) => ({
    key: `k/${file.name}`,
    mimeType: 'application/pdf',
    title: file.name,
  }))
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.clearAllMocks()
})
const text = (e: Element | null | undefined) =>
  (e?.textContent ?? '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim()
const settle = () => act(async () => await new Promise((r) => setTimeout(r, 0)))
const labelled = (label: string) =>
  [...document.querySelectorAll('.iv-field__label')].find((x) => text(x) === label)
const field = (label: string) =>
  document.getElementById(labelled(label)?.getAttribute('for') ?? '') as HTMLInputElement
const helpOf = (label: string) =>
  text(labelled(label)?.closest('.iv-field')?.querySelector('.iv-field__help'))
function type(input: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function drop(name: string) {
  const input = document.querySelector('.iv-drop input[type="file"]') as HTMLInputElement
  const file = new File([new Uint8Array(64)], name, { type: 'application/pdf' })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await settle()
  await settle()
}
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => text(b) === label) as HTMLButtonElement

function render(initial: ExtractState | null = null) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <CompanyExtractStep
        clientId="c"
        companyId="h"
        fileId="f"
        company="Santerre Participations SAS"
        frame={{
          steps: [],
          railTitle: '',
          title: 'Mise à jour du dossier de Santerre Participations SAS',
          savedAt: null,
          update: { href: BACK, label: 'Revenir à l’aide pour Olivier Santerre', heading: null },
        }}
        kind="Holding patrimoniale ou familiale"
        initial={initial}
        locale="fr"
      />,
    ),
  )
}

type Note = {
  state: string
  lines: Record<string, unknown>[]
  register?: { legalName: string | null; president: string | null } | null
}
const REGISTER = { legalName: 'Santerre Participations SAS', president: 'Olivier Santerre' }
const note = (n: Note) => ({ register: REGISTER, presidency: null, ...n })
const MATCH = note({ state: 'match', lines: [] })
const reading = (checked: unknown, over: Record<string, string> = {}) => ({
  ok: true,
  documentId: DOC,
  pages: 3,
  reading: {
    documentId: DOC,
    date: '2026-12-01',
    legalName: 'Santerre Participations SAS',
    registrationNumber: '000 000 081',
    president: 'Olivier Santerre',
    read: 4,
    note: checked,
    ...over,
  },
})

describe('the new Kbis in update mode (20 a)', () => {
  it('reads the extract, marks each field, and says it matches the register and the file', async () => {
    actions.dropCompanyExtract.mockResolvedValue(reading(MATCH))
    render()
    expect(text(document.body)).toContain('Holding patrimoniale ou familiale · inchangée')
    await drop('kbis-santerre-participations.pdf')
    expect(actions.dropCompanyExtract).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: 'h' }),
    )
    expect(field('Date de l’extrait').value).toBe('01/12/2026')
    expect(field('SIREN').value).toBe('000 000 081 (fictif)')
    expect(helpOf('Président')).toBe('Lu sur l’extrait')
    expect(text(document.body)).toContain('3 pages · lu automatiquement')
    expect(text(document.body)).toContain(
      'Concorde avec le registre national des entreprises et avec le dossier : même dénomination, même président.',
    )
    type(field('Président'), 'Olivier J. Santerre')
    expect(helpOf('Président')).toBe('Corrigé par vous. Lu sur l’extrait : « Olivier Santerre »')
  })

  it('warns of a name the register gives otherwise, and takes the register’s value (1)', async () => {
    actions.dropCompanyExtract.mockResolvedValue(
      reading(
        note({
          state: 'differs',
          lines: [
            {
              kind: 'register_differs',
              field: 'legalName',
              read: 'Santerre Participation SAS',
              register: 'Santerre Participations SAS',
            },
          ],
        }),
        { legalName: 'Santerre Participation SAS' },
      ),
    )
    render()
    await drop('kbis.pdf')
    expect(helpOf('Dénomination')).toBe(
      'Lu sur l’extraitAu registre : Santerre Participations SAS · Reprendre la valeur du registre',
    )
    expect(text(document.querySelector('.par-kbis--warning'))).toBe(
      'Ne concorde pas avec le registre national des entreprises sur la dénomination : « Santerre Participation SAS » lu sur l’extrait, « Santerre Participations SAS » au registre. Vérifiez la lecture sur la pièce ; si l’extrait dit bien autre chose, enregistrez : la conformité de 1vest verra l’écart.',
    )
    expect(text(document.body)).not.toContain('Concorde avec le registre')
    expect(button('Enregistrer et revenir').getAttribute('aria-disabled')).not.toBe('true')
    actions.checkCompanyExtract.mockResolvedValueOnce(MATCH)
    act(() => button('Reprendre la valeur du registre').click())
    await settle()
    expect(field('Dénomination').value).toBe('Santerre Participations SAS')
    expect(actions.checkCompanyExtract).toHaveBeenCalledWith({
      companyId: 'h',
      values: {
        legalName: 'Santerre Participations SAS',
        registrationNumber: '000000081',
        president: 'Olivier Santerre',
      },
    })
    expect(helpOf('Dénomination')).toBe('Saisi par vous, d’après le registre')
    expect(document.querySelector('.par-kbis')).toBe(null)
  })

  it('shows a new president before and after, as the file takes it (2)', async () => {
    actions.dropCompanyExtract.mockResolvedValue(
      reading(
        note({
          state: 'differs',
          register: { legalName: 'Santerre Participations SAS', president: 'Anne Santerre' },
          lines: [
            {
              kind: 'file_differs',
              field: 'president',
              read: 'Anne Santerre',
              file: 'Olivier Santerre',
              since: '2023-10-02',
            },
          ],
        }),
        { president: 'Anne Santerre' },
      ),
    )
    render()
    await drop('kbis.pdf')
    expect(helpOf('Président')).toBe('Lu sur l’extrait · concorde avec le registre')
    expect(text(document.querySelector('.par-kbis--neutral'))).toBe(
      'Diffère du dossier sur le président : l’extrait et le registre concordent entre eux.',
    )
    const sides = [...document.querySelectorAll('.iv-compare > div')].map(text)
    expect(sides).toEqual([
      'Au dossier, depuis le 02/10/2023Président : Olivier Santerre',
      'Sur l’extrait du 01/12/2026, et au registrePrésident : Anne Santerre',
    ])
    expect(text(document.querySelector('.iv-compare mark'))).toBe('Anne Santerre')
    expect(text(document.querySelector('.par-kbis__foot'))).toBe(
      'En enregistrant, le dossier prend la valeur de l’extrait. Le nouveau représentant légal se renseigne ensuite à l’étape « Personnes » : pièce, réponses, pouvoirs de signataire.',
    )
  })

  it('holds the save on another company’s SIREN, with its reason (1 b)', async () => {
    actions.dropCompanyExtract.mockResolvedValue(
      reading(
        note({
          state: 'blocked',
          register: null,
          lines: [
            {
              kind: 'other_company',
              read: '000 000 092',
              company: 'Morvelane SCI',
              file: '000 000 081',
            },
          ],
        }),
        { legalName: 'Morvelane SCI', registrationNumber: '000 000 092' },
      ),
    )
    render()
    await drop('kbis.pdf')
    const siren = field('SIREN')
    expect(siren.getAttribute('aria-invalid')).toBe('true')
    expect(text(siren.closest('.iv-field')?.querySelector('.iv-field__error'))).toBe(
      'Ce SIREN est celui d’une autre société que Santerre Participations SAS (000 000 081).',
    )
    expect(text(document.querySelector('.par-kbis--error'))).toBe(
      'Cet extrait est celui d’une autre société. Le registre rattache le SIREN 000 000 092 à Morvelane SCI, pas à Santerre Participations SAS. Déposez l’extrait de Santerre Participations SAS.',
    )
    const save = button('Enregistrer et revenir')
    const reason = document.getElementById(save.getAttribute('aria-describedby') ?? '')
    expect(save.getAttribute('aria-disabled') === 'true' || save.disabled).toBe(true)
    expect(text(reason)).toBe(
      'Déposez l’extrait Kbis de Santerre Participations SAS pour enregistrer.',
    )
    // Neither « Entrée » in a field nor the question on leaving sends it.
    act(() => {
      document
        .querySelector('form')
        ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    await settle()
    expect(actions.saveCompanyExtract).not.toHaveBeenCalled()
    act(() => button('Annuler').click())
    const dialog = document.querySelector('[role="alertdialog"]')
    expect([...(dialog?.querySelectorAll('button') ?? [])].map(text)).not.toContain('Enregistrer')
    act(() => (dialog?.querySelector('button.iv-button--secondary') as HTMLButtonElement)?.click())
    // Only misread: corrected, compared again, the hold lifts.
    actions.checkCompanyExtract.mockResolvedValueOnce(MATCH)
    type(siren, '000 000 081')
    act(() => siren.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    await settle()
    expect(document.querySelector('.par-kbis')).toBe(null)
    expect(button('Enregistrer et revenir').getAttribute('aria-describedby')).toBe(null)
  })

  it('drops a note it could not compare again, and asks at the next blur', async () => {
    actions.dropCompanyExtract.mockResolvedValue(
      reading(
        note({
          state: 'blocked',
          register: null,
          lines: [
            {
              kind: 'other_company',
              read: '000 000 092',
              company: 'Morvelane SCI',
              file: '000 000 081',
            },
          ],
        }),
        { registrationNumber: '000 000 092' },
      ),
    )
    render()
    await drop('kbis.pdf')
    const siren = field('SIREN')
    actions.checkCompanyExtract.mockResolvedValueOnce(null)
    type(siren, '000 000 081')
    act(() => siren.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    await settle()
    // The stale « autre société » is gone: the save is `core`'s to refuse if it still is.
    expect(document.querySelector('.par-kbis--error')).toBe(null)
    expect(button('Enregistrer et revenir').disabled).toBe(false)
    actions.checkCompanyExtract.mockResolvedValueOnce(MATCH)
    act(() => siren.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    await settle()
    expect(actions.checkCompanyExtract).toHaveBeenCalledTimes(2)
  })

  it('says an unknown number with the file’s, and a register that does not answer (3)', async () => {
    actions.dropCompanyExtract.mockResolvedValue(
      reading(
        note({
          state: 'differs',
          register: null,
          lines: [{ kind: 'register_unknown', read: '000 000 018', file: '000 000 081' }],
        }),
        { registrationNumber: '000 000 018' },
      ),
    )
    render()
    await drop('kbis.pdf')
    expect(helpOf('SIREN')).toBe('Lu sur l’extraitInconnu du registre national des entreprises')
    expect(text(document.querySelector('.par-kbis--warning'))).toBe(
      'Le registre national des entreprises ne connaît pas le SIREN 000 000 018. Vérifiez la lecture sur la pièce : le dossier indique 000 000 081. Si le numéro de l’extrait est bien celui-ci, enregistrez : la conformité de 1vest le vérifiera.',
    )
    act(() => root?.unmount())
    document.body.innerHTML = ''
    actions.dropCompanyExtract.mockResolvedValue(
      reading(
        note({
          state: 'differs',
          register: null,
          lines: [
            { kind: 'register_unavailable' },
            {
              kind: 'file_differs',
              field: 'president',
              read: 'Anne Santerre',
              file: 'Olivier Santerre',
              since: null,
            },
          ],
        }),
        { president: 'Anne Santerre' },
      ),
    )
    render()
    await drop('kbis.pdf')
    // The file's sentence first, then the register's (D2 v218 `PAR-26-kbis-suite` 6).
    expect(text(document.querySelector('.par-kbis--neutral'))).toBe(
      'Diffère du dossier sur le président.Le registre national des entreprises ne répond pas : l’extrait lui sera comparé dès qu’il répondra, et un écart vous serait signalé ici et par notification.',
    )
    // The register silent, nothing is said to agree with it.
    expect(helpOf('Président')).toBe('Lu sur l’extrait')
    expect([...document.querySelectorAll('.iv-compare > div')].map(text)).toEqual([
      'Au dossierPrésident : Olivier Santerre',
      'Sur l’extrait du 01/12/2026Président : Anne Santerre',
    ])
    expect(button('Enregistrer et revenir').getAttribute('aria-describedby')).toBe(null)
  })

  it('says the register alone, with nothing differing from the file (3)', async () => {
    actions.dropCompanyExtract.mockResolvedValue(
      reading(
        note({ state: 'differs', register: null, lines: [{ kind: 'register_unavailable' }] }),
      ),
    )
    render()
    await drop('kbis.pdf')
    expect(text(document.querySelector('.par-kbis--neutral'))).toBe(
      'Le registre national des entreprises ne répond pas. L’extrait est lu et enregistré ; il sera comparé au registre dès qu’il répondra, et un écart vous serait signalé ici et par notification.',
    )
  })

  it('says an unknown number that is the file’s own as such (v218 8)', async () => {
    actions.dropCompanyExtract.mockResolvedValue(
      reading(
        note({
          state: 'differs',
          register: null,
          lines: [{ kind: 'register_unknown', read: '000 000 081', file: '000 000 081' }],
        }),
      ),
    )
    render()
    await drop('kbis.pdf')
    expect(text(document.querySelector('.par-kbis--warning'))).toBe(
      'Le registre national des entreprises ne connaît pas le SIREN 000 000 081. C’est aussi le numéro du dossier : vérifiez la lecture sur la pièce. Si le numéro est bien celui-ci, enregistrez : la conformité de 1vest le vérifiera.',
    )
  })

  it('says a name and a president that differ in the fields’ order, each with its day (v218 7)', async () => {
    actions.dropCompanyExtract.mockResolvedValue(
      reading(
        note({
          state: 'differs',
          register: { legalName: 'Santerre Holding SAS', president: 'Anne Santerre' },
          lines: [
            {
              kind: 'file_differs',
              field: 'legalName',
              read: 'Santerre Holding SAS',
              file: 'Santerre Participations SAS',
              since: '2022-03-14',
            },
            {
              kind: 'file_differs',
              field: 'president',
              read: 'Anne Santerre',
              file: 'Olivier Santerre',
              since: '2023-10-02',
            },
          ],
        }),
        { legalName: 'Santerre Holding SAS', president: 'Anne Santerre' },
      ),
    )
    render()
    await drop('kbis.pdf')
    expect(text(document.querySelector('.par-kbis--neutral'))).toBe(
      'Diffère du dossier sur la dénomination et le président : l’extrait et le registre concordent entre eux.',
    )
    expect([...document.querySelectorAll('.iv-compare > div')].map(text)).toEqual([
      'Au dossierDénomination : Santerre Participations SAS, depuis le 14/03/2022Président : Olivier Santerre, depuis le 02/10/2023',
      'Sur l’extrait du 01/12/2026, et au registreDénomination : Santerre Holding SASPrésident : Anne Santerre',
    ])
  })

  it('asks before leaving with the extract not saved, and withdraws it if not kept', async () => {
    actions.dropCompanyExtract.mockResolvedValue(reading(MATCH))
    render()
    act(() => button('Annuler').click())
    expect(push).toHaveBeenCalledWith(BACK)
    push.mockClear()
    await drop('kbis.pdf')
    act(() => button('Annuler').click())
    expect(push).not.toHaveBeenCalled()
    const dialog = document.querySelector('[role="alertdialog"]')
    expect(text(dialog)).toContain(
      'Vous avez déposé un nouvel extrait Kbis pour Santerre Participations SAS.',
    )
    act(() => button('Ne pas enregistrer').click())
    expect(actions.withdrawCompanyExtract).toHaveBeenCalledWith({ documentId: DOC })
    expect(push).toHaveBeenCalledWith(BACK)
  })
})

describe('the draft reopened (20 b)', () => {
  const saved: ExtractState = {
    piece: { documentId: DOC, name: 'kbis.pdf', read: true },
    source: 'email',
    receivedOn: '02/12/2026',
    fields: {
      date: '01/12/2026',
      legalName: 'Santerre Participations SAS',
      registrationNumber: '000 000 081 (fictif)',
      president: 'Olivier Santerre',
    },
    read: {
      date: '2026-12-01',
      legalName: 'Santerre Participations SAS',
      registrationNumber: '000 000 081',
      president: 'Olivier Santerre',
    },
    note: null,
  }

  it('leaves at once while nothing changed, asks once a field did, and keeps the draft’s piece', () => {
    render(saved)
    expect(field('Date de l’extrait').value).toBe('01/12/2026')
    act(() => button('Annuler').click())
    expect(push).toHaveBeenCalledWith(BACK)
    push.mockClear()
    type(field('Date de réception'), '03/12/2026')
    act(() => button('Annuler').click())
    expect(push).not.toHaveBeenCalled()
    act(() => button('Ne pas enregistrer').click())
    expect(push).toHaveBeenCalledWith(BACK)
    expect(actions.withdrawCompanyExtract).not.toHaveBeenCalled()
  })
})
