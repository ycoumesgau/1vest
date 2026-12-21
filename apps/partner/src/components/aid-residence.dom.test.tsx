// @vitest-environment happy-dom
// « Aider le client » on a declared tax residence (D2 v184 `PAR-26-aide` 19 a to 19 d): the proof
// dropped, read and checked against her declaration; « Rappeler à … de signer » joins it with the
// reminder; within 48 hours of a reminder, « Joindre le justificatif » alone, or nothing without a
// proof; « Enregistrer vos modifications ? » before another client or a closing (18 f).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AidResidenceState } from '../lib/aid-residence'

const identity = vi.hoisted(() => ({
  withdrawAidPieces: vi.fn(async (_input: unknown) => undefined),
}))
const actions = vi.hoisted(() => ({
  dropResidenceProof: vi.fn(),
  saveAidResidenceDraft: vi.fn(async (_input: unknown) => true),
  remindWithResidence: vi.fn(async (_input: unknown) => ({ ok: true, sent: true }) as unknown),
}))
vi.mock('../app/(espace)/clients/mises-a-jour/aid-identity-actions', () => identity)
vi.mock('../app/(espace)/clients/mises-a-jour/aid-residence-actions', () => actions)
vi.mock('../lib/upload-actions', () => ({ prepareFileDocument: vi.fn() }))
const send = vi.hoisted(() => vi.fn())
vi.mock('./send-to-core', () => ({ sendToCore: send }))
const push = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const { AidResidence } = await import('./aid-residence')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const PROOF = '00000000-0000-4000-8000-00000000c001'
const OTHER = '00000000-0000-4000-8000-00000000c002'
const HOLDER = '00000000-0000-4000-8000-000000000004'
const FILE = '00000000-0000-4000-8000-0000000000f4'
const DONE = `/clients/mises-a-jour?rappel=${HOLDER}`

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
const button = (label: string) =>
  [...document.querySelectorAll('button')].find(
    (b) => text(b) === label || b.getAttribute('aria-label') === label,
  ) as HTMLButtonElement
const labelled = (label: string) =>
  [...document.querySelectorAll('.iv-field__label')].find((x) => text(x) === label)
const field = (label: string) => {
  const l = labelled(label)
  if (!l) return null as unknown as HTMLInputElement
  const id = l.getAttribute('for')
  return (
    id ? document.getElementById(id) : l.closest('.iv-field')?.querySelector('[role="combobox"]')
  ) as HTMLInputElement
}
const helpOf = (label: string) =>
  text(labelled(label)?.closest('.iv-field')?.querySelector('.iv-field__help'))
function type(input: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
function choose(label: string, option: string) {
  const input = field(label)
  act(() => {
    input.focus()
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  })
  const o = [...document.querySelectorAll('[role="option"]')].find((x) => text(x) === option)
  act(() => (o as HTMLElement | undefined)?.click())
}
async function drop(name: string) {
  const input = document.querySelector('.iv-drop input[type="file"]') as
    | HTMLInputElement
    | undefined
  expect(input != null).toBe(true)
  const file = new File([new Uint8Array(64)], name, { type: 'application/pdf' })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input?.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await settle()
  await settle()
}
const banners = () => [...document.querySelectorAll('.iv-banner')].map(text)
const dialog = () => document.querySelector('[role="alertdialog"]')
const footNote = () => text(document.getElementById(`updates-aid-send-note`))

const reading = (over: Record<string, unknown> = {}) => ({
  documentId: PROOF,
  type: 'residence_certificate',
  country: 'BE',
  name: 'Albane Ravier',
  date: '2026-11-14',
  read: 4,
  ...over,
})

function open(
  options: {
    initial?: AidResidenceState | null
    held?: { until: string; last: string | null } | null
  } = {},
) {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() =>
    root?.render(
      <AidResidence
        panel={{
          id: 'updates-aid',
          row: 'f-4',
          close: '/clients/mises-a-jour',
          title: 'Aider Albane Ravier',
          sub: 'Résidence fiscale, échéance le 19/12/2026',
          position: 'Client 3 sur 6',
          nav: 'Résidence fiscale · Client 3 sur 6',
          previous: {
            label: 'Client précédent : Thibault Lescure',
            href: '/clients/mises-a-jour?aider=p',
          },
          next: {
            label: 'Client suivant : Olivier Santerre',
            href: '/clients/mises-a-jour?aider=n',
          },
          keysLabel: 'changer de client',
          cancel: 'Annuler',
          locale: 'fr',
        }}
        holderId={HOLDER}
        fileId={FILE}
        name="Albane Ravier"
        female
        initial={options.initial ?? null}
        declared={{ country: 'BE', on: '2026-11-19' }}
        countries={[
          { value: 'BE', label: 'Belgique' },
          { value: 'CH', label: 'Suisse' },
          { value: 'FR', label: 'France' },
        ]}
        held={options.held ?? null}
        doneHref={DONE}
      />,
    ),
  )
}

describe('« Aider le client » on a declared tax residence (D2 v184 `PAR-26-aide`)', () => {
  it('shows her declaration, reads the proof, marks each field, and joins it with the reminder (19 a, 19 c)', async () => {
    let finish: (v: unknown) => void = () => undefined
    actions.dropResidenceProof.mockImplementationOnce(() => new Promise((r) => (finish = r)))
    open()
    expect(banners()).toContain(
      'Seule Albane Ravier peut signer sa nouvelle auto-certification fiscale. Vous pouvez joindre le justificatif de sa nouvelle résidence et lui rappeler de signer.',
    )
    expect([...document.querySelectorAll('.iv-confirm dt, .iv-confirm dd')].map(text)).toEqual([
      'Changement déclaré',
      'Résidence fiscale en Belgique, déclarée le 19/11/2026 dans son espace',
      'Reste à faire',
      'Signer la nouvelle auto-certification',
    ])
    expect(text(document.querySelector('.iv-drop__title'))).toBe(
      'Déposez un justificatif de la nouvelle résidence',
    )
    // Before a proof, the drop zone and its origin straight under her declaration (PAR-26-suite 4).
    expect(document.querySelector('.iv-box h3')).toBe(null)
    expect(field('Origine de la pièce') != null).toBe(true)
    await drop('attestation-residence-ravier.pdf')
    expect(text(document.querySelector('.iv-box h3'))).toBe('Justificatif de la nouvelle résidence')
    expect(text(document.querySelector('.iv-file'))).toContain('Lecture du justificatif…')
    act(() => button('Rappeler à Albane Ravier de signer').click())
    expect(banners()).toContain('La lecture du justificatif n’est pas terminée.')
    expect(actions.remindWithResidence).not.toHaveBeenCalled()
    await act(async () => finish({ ok: true, documentId: PROOF, pages: 1, reading: reading() }))
    await settle()
    expect(actions.dropResidenceProof).toHaveBeenCalledWith(
      expect.objectContaining({ fileId: FILE, holderId: HOLDER }),
    )
    expect(text(document.querySelector('.iv-file'))).toContain('1 page · lu automatiquement')
    expect(field('Au nom de').value).toBe('Albane Ravier')
    expect(field('Date du justificatif').value).toBe('14/11/2026')
    expect(helpOf('Au nom de')).toBe('Lu sur le justificatif')
    expect(helpOf('Type de justificatif')).toBe('Lu sur le justificatif')
    expect(text(document.querySelector('.iv-note'))).toBe(
      'Concorde avec ce qu’elle a déclaré : la Belgique.',
    )
    // One field corrected: « Corrigé par vous », with what was read.
    type(field('Au nom de'), 'Albane M. Ravier')
    expect(helpOf('Au nom de')).toBe('Corrigé par vous. Lu sur le justificatif : « Albane Ravier »')
    // Its origin and its day missing: marked, nothing sent.
    act(() => button('Rappeler à Albane Ravier de signer').click())
    expect(banners()).toContain(
      'Complétez les informations signalées avant de joindre le justificatif.',
    )
    expect(actions.remindWithResidence).not.toHaveBeenCalled()
    choose('Origine de la pièce', 'Reçue par e-mail')
    type(field('Date de réception'), '02/12/2026')
    await act(async () => button('Rappeler à Albane Ravier de signer').click())
    await settle()
    const call = actions.remindWithResidence.mock.calls[0]?.[0] as {
      holderId: string
      state: AidResidenceState
    }
    expect(call.holderId).toBe(HOLDER)
    expect(call.state.proof?.documentId).toBe(PROOF)
    expect(call.state.fields.name).toBe('Albane M. Ravier')
    expect(push).toHaveBeenCalledWith(DONE, { scroll: false })
    // Joined: the proof is hers now, never withdrawn as the drawer goes.
    act(() => root?.unmount())
    root = undefined
    expect(identity.withdrawAidPieces).not.toHaveBeenCalled()
  })

  it('says a country that differs from her declaration, without blocking (19 b)', async () => {
    actions.dropResidenceProof.mockResolvedValueOnce({
      ok: true,
      documentId: PROOF,
      reading: reading({ country: 'CH' }),
    })
    open()
    await drop('attestation-residence-ravier.pdf')
    expect(banners()).toContain(
      'Le justificatif indique la Suisse ; Albane Ravier a déclaré la Belgique. Vérifiez la pièce. Si c’est bien la sienne, vous pouvez la joindre : la conformité de 1vest la verra à côté de sa déclaration. C’est sa signature qui fixe sa résidence.',
    )
    expect(document.querySelector('.iv-note')).toBe(null)
    choose('Origine de la pièce', 'Reçue par e-mail')
    type(field('Date de réception'), '02/12/2026')
    await act(async () => button('Rappeler à Albane Ravier de signer').click())
    await settle()
    expect(actions.remindWithResidence).toHaveBeenCalledTimes(1)
  })

  it('reminds without a proof, or waits for the 48 hours (19 d)', async () => {
    open()
    await act(async () => button('Rappeler à Albane Ravier de signer').click())
    await settle()
    const call = actions.remindWithResidence.mock.calls[0]?.[0] as { state: AidResidenceState }
    expect(call.state.proof).toBe(null)
    expect(push).toHaveBeenCalledWith(DONE, { scroll: false })
    act(() => root?.unmount())
    vi.clearAllMocks()
    // A reminder sent meanwhile elsewhere: nothing went; the button waits as in 19 d, until
    // `core`'s day, and says from when.
    open()
    actions.remindWithResidence.mockResolvedValueOnce({
      ok: false,
      error: 'later',
      nextAt: '2026-12-09T09:00:00.000Z',
    })
    const before = banners()
    await act(async () => button('Rappeler à Albane Ravier de signer').click())
    await settle()
    expect(banners()).toEqual(before)
    expect(push).not.toHaveBeenCalled()
    expect(button('Rappeler à Albane Ravier de signer').getAttribute('aria-disabled')).toBe('true')
    expect(footNote()).toBe(
      'Possible à partir du 09/12/2026, 10:00 : un rappel est parti le 07/12/2026.',
    )
    act(() => root?.unmount())
    vi.clearAllMocks()
    // A reminder went on 02/12 at 14:05: nothing to send without a proof until 04/12 at 14:05.
    open({ held: { until: '2026-12-04T13:05:00.000Z', last: '2026-12-02T13:05:00.000Z' } })
    const remind = button('Rappeler à Albane Ravier de signer')
    expect(remind.getAttribute('aria-disabled')).toBe('true')
    expect(remind.getAttribute('aria-describedby')).toBe('updates-aid-send-note')
    expect(footNote()).toBe(
      'Possible à partir du 04/12/2026, 14:05 : un rappel est parti le 02/12/2026.',
    )
    act(() => remind.click())
    await settle()
    expect(actions.remindWithResidence).not.toHaveBeenCalled()
  })

  it('joins the proof alone within 48 hours of a reminder (19 d)', async () => {
    actions.dropResidenceProof.mockResolvedValueOnce({
      ok: true,
      documentId: PROOF,
      reading: reading(),
    })
    open({ held: { until: '2026-12-04T13:05:00.000Z', last: '2026-12-02T13:05:00.000Z' } })
    await drop('attestation-residence-ravier.pdf')
    const join = button('Joindre le justificatif')
    expect(join.getAttribute('aria-disabled')).toBe(null)
    expect(footNote()).toBe(
      'Rappel déjà envoyé le 02/12/2026 ; le prochain est possible à partir du 04/12/2026, 14:05.',
    )
    type(field('Date de réception'), '03/12/2026')
    choose('Origine de la pièce', 'Reçue par courrier')
    actions.remindWithResidence.mockResolvedValueOnce({ ok: false, error: 'closed' })
    await act(async () => button('Joindre le justificatif').click())
    await settle()
    expect(banners()).toContain('Cette mise à jour ne peut plus être faite ici. Rechargez la page.')
    // A failure says what was attempted: the proof alone, no reminder.
    actions.remindWithResidence.mockResolvedValueOnce({ ok: false, error: 'failed' })
    await act(async () => button('Joindre le justificatif').click())
    await settle()
    expect(banners()).toContain('Le justificatif n’a pas pu être joint. Réessayez.')
    expect(push).not.toHaveBeenCalled()
  })

  it('deletes an unreadable file with its origin, and keeps a proof nothing was read on (18 c, 18 d)', async () => {
    actions.dropResidenceProof
      .mockResolvedValueOnce({ ok: false, error: 'unreadable' })
      .mockResolvedValueOnce({
        ok: true,
        documentId: PROOF,
        reading: null,
        unread: 'unavailable',
      })
    open()
    choose('Origine de la pièce', 'Reçue par e-mail')
    type(field('Date de réception'), '02/12/2026')
    await drop('attestation-protegee.pdf')
    expect(banners()).toContain(
      'Ce fichier n’a pas pu être lu. Il est peut-être protégé par un mot de passe, ou endommagé. Il a été supprimé.',
    )
    // Gone with its origin and its date (18 c).
    expect(field('Origine de la pièce').value).not.toBe('Reçue par e-mail')
    expect(field('Date de réception').value).toBe('')
    await drop('attestation-residence-ravier.pdf')
    expect(text(document.querySelector('.iv-file'))).toContain('Gardé, informations non relevées')
    expect(banners()).toContain(
      'La lecture automatique n’est pas disponible pour le moment. Saisissez les informations en lisant la pièce.',
    )
    expect(helpOf('Au nom de')).toBe('Non trouvé sur le justificatif ; saisissez-le')
    type(field('Au nom de'), 'Albane Ravier')
    expect(helpOf('Au nom de')).toBe('Saisi par vous')
  })

  it('says why core refused, never « Réessayez » (#897)', async () => {
    const limit = 'Cette action a atteint la limite fixée par la démonstration.'
    const closed = 'Cette mise à jour ne peut plus être faite ici. Rechargez la page.'
    const again = () => {
      act(() => root?.unmount())
      open()
    }
    // The reminder: `core`'s cap.
    open()
    actions.remindWithResidence.mockResolvedValueOnce({ ok: false, error: 'limit' })
    await act(async () => button('Rappeler à Albane Ravier de signer').click())
    await settle()
    expect(banners().some((b) => b.startsWith(limit))).toBe(true)
    expect(push).not.toHaveBeenCalled()
    // A proof refused when its upload is asked, or filed then refused by the cap.
    again()
    send.mockResolvedValueOnce({ error: 'closed' })
    await drop('avis-imposition-ravier.pdf')
    expect(banners()).toContain(closed)
    again()
    send.mockResolvedValueOnce({ error: 'limit' })
    await drop('avis-imposition-ravier.pdf')
    expect(text(document.querySelector('.iv-file--error')).includes(limit)).toBe(true)
    again()
    actions.dropResidenceProof.mockResolvedValueOnce({ ok: false, error: 'limit' })
    await drop('avis-imposition-ravier.pdf')
    expect(text(document.querySelector('.iv-file--error')).includes(limit)).toBe(true)
    // « Enregistrer » refused: the file no longer open, said so, nothing pushed.
    actions.dropResidenceProof.mockResolvedValueOnce({
      ok: true,
      documentId: OTHER,
      reading: reading(),
    })
    actions.saveAidResidenceDraft.mockResolvedValueOnce('closed' as never)
    again()
    await drop('avis-imposition-ravier.pdf')
    act(() => button('Client suivant : Olivier Santerre').click())
    const save = [...(dialog()?.querySelectorAll('button') ?? [])].find(
      (b) => text(b) === 'Enregistrer',
    )
    await act(async () => save?.click())
    await settle()
    expect(banners()).toContain(closed)
    expect(push).not.toHaveBeenCalled()
  })

  it('asks before closing what it holds, saves it as a draft, and withdraws a proof replaced (18 f)', async () => {
    actions.dropResidenceProof.mockResolvedValue({
      ok: true,
      documentId: OTHER,
      reading: reading(),
    })
    open({
      initial: {
        proof: { documentId: PROOF, name: 'avis-imposition-ravier.pdf', read: true },
        source: 'email',
        receivedOn: '02/12/2026',
        fields: { type: 'tax_notice', country: 'BE', name: 'Albane Ravier', date: '14/11/2026' },
        read: { type: 'tax_notice', country: 'BE', name: 'Albane Ravier', date: '2026-11-14' },
      },
    })
    // The draft reopens as it was saved; nothing new, « Annuler » closes at once.
    expect(text(document.querySelector('.iv-file'))).toContain('avis-imposition-ravier.pdf')
    act(() => button('Annuler').click())
    expect(dialog()).toBe(null)
    expect(push).toHaveBeenCalledWith('/clients/mises-a-jour', { scroll: false })
    push.mockClear()
    // Replaced: the draft's proof is not withdrawn yet.
    act(() => button('Retirer avis-imposition-ravier.pdf').click())
    expect(identity.withdrawAidPieces).not.toHaveBeenCalled()
    await drop('attestation-residence-ravier.pdf')
    act(() => button('Client suivant : Olivier Santerre').click())
    expect(text(dialog())).toContain(
      'Vous avez déposé un justificatif pour Albane Ravier sans le joindre. Enregistré, il vous attend ici ; elle ne le voit pas encore.',
    )
    const save = [...(dialog()?.querySelectorAll('button') ?? [])].find(
      (b) => text(b) === 'Enregistrer',
    )
    await act(async () => save?.click())
    await settle()
    const saved = actions.saveAidResidenceDraft.mock.calls[0]?.[0] as {
      fileId: string
      state: AidResidenceState
    }
    expect(saved.fileId).toBe(FILE)
    expect(saved.state.proof?.documentId).toBe(OTHER)
    // Saved without it, the draft's proof goes.
    expect(identity.withdrawAidPieces).toHaveBeenCalledWith({ documentIds: [PROOF] })
    expect(push).toHaveBeenCalledWith('/clients/mises-a-jour?aider=n', { scroll: false })
  })
})
