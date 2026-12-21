// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HolderChoice, LibraryAudience, LibraryProposal } from '../../../lib/library'

// BO-70 « Déposer un document » (D3 v160 `BO-70-depot-generique`, `-depot-personnel`; its states,
// `BO-70-documents-etats` 2, 3, 5 and 6): the file first, its reading in the fields, « Qui verra
// ce document » from `core`, and « Publier le document » once the class, the category and the
// attachment are filled. The actions are stood in for; the words are the catalogue's French.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}))
const actions = vi.hoisted(() => ({
  prepareDocument: vi.fn(),
  readDocument: vi.fn(),
  audienceOf: vi.fn(),
  publishDocument: vi.fn(),
}))
vi.mock('./actions', () => actions)
// `hold`: the upload runs until « Annuler l'envoi » (D3 v203 state 2), at 62 %.
const upload = vi.hoisted(() => ({
  answer: null as null | { error: string },
  hold: false,
  calls: 0,
  onAbort: () => {},
}))
vi.mock('@1vest/portal/upload', () => ({
  sendToCore: async (
    file: File,
    _place: null,
    _prepare: unknown,
    _sent: unknown,
    on: { progress: (n: number) => void; signal?: AbortSignal },
  ) => {
    upload.calls += 1
    if (upload.hold) {
      on.progress(62)
      return new Promise((done) =>
        on.signal?.addEventListener('abort', () => {
          upload.onAbort()
          done({ error: 'cancelled' })
        }),
      )
    }
    return upload.answer ?? { key: 'library/k1', mimeType: file.type, title: file.name }
  },
}))

const { DropPanel, Who } = await import('./drop')
const { formatsOf } = await import('../../../lib/formats')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const VCE = 'f0000000-0000-4000-8000-000000000001'
const VCE_A = 'c0000000-0000-4000-8000-000000000001'
const funds = [
  { id: VCE, name: '1vest Capital Europe 3', classes: [{ id: VCE_A, code: 'A' }] },
  { id: 'f2', name: '1vest Founders Club 3', classes: [] },
]
const BERTILLE = 'h0000000-0000-4000-8000-000000000001'
const holders: HolderChoice[] = [
  {
    id: BERTILLE,
    name: 'Bertille Jaouen',
    subscriptions: [{ id: 's34', reference: 'SOUS-2026-00034', fund: 'VCE 3', shareClass: 'A' }],
  },
]
const at = <T>(value: T, page: number | null = 1) => ({
  value,
  page,
  confidence: 'clear' as const,
})
const nothing: LibraryProposal = {
  class: null,
  category: null,
  title: null,
  fundId: null,
  shareClassId: null,
  holderId: null,
  subscriptionId: null,
  periodEnd: null,
  language: null,
  holderPartial: null,
  pageCount: 38,
  holder: null,
}
const report: LibraryProposal = {
  ...nothing,
  class: at('generic' as const),
  category: at('annual_report' as const),
  title: at('Rapport annuel 2025'),
  fundId: at(VCE),
  periodEnd: at('2025-12-31'),
  language: at('fr' as const),
}
const notice: LibraryProposal = {
  ...nothing,
  class: at('personal' as const),
  category: at('transaction_confirmation' as const),
  title: at('Avis d’opéré'),
  holderId: at(BERTILLE),
  subscriptionId: at('s34'),
  periodEnd: at('2026-11-17'),
  language: at('fr' as const),
  pageCount: 2,
  holder: holders[0] as HolderChoice,
}
const reportAudience: LibraryAudience = {
  kind: 'report',
  fund: '1vest Capital Europe 3',
  shareClass: null,
  holders: 31,
  advisers: 16,
  notified: 47,
}
const personalAudience: LibraryAudience = {
  kind: 'personal',
  holder: 'Bertille Jaouen',
  civility: 'Mme',
  firm: 'Hélianthe Patrimoine',
  advisers: 2,
  notified: 3,
}

let root: Root
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  document.body.innerHTML = '<div class="iv-app"><div id="app"></div></div>'
  root = createRoot(document.getElementById('app') as HTMLElement)
  for (const f of Object.values(actions)) f.mockReset()
  upload.answer = null
  upload.hold = false
  upload.calls = 0
  upload.onAbort = () => {}
  actions.readDocument.mockResolvedValue(report)
  actions.audienceOf.mockResolvedValue({ audience: reportAudience })
  actions.publishDocument.mockResolvedValue(undefined)
})
afterEach(async () => {
  await act(async () => root.unmount())
  vi.useRealTimers()
})

async function open(fundId?: string) {
  await act(async () => {
    root.render(h(DropPanel, { close: '/documents', funds, holders, fundId, locale: 'fr' }))
  })
  await act(async () => {})
}
const panel = () => document.querySelector('.iv-sidepanel') as HTMLElement
const flat = (s: string | null | undefined) => (s ?? '').replace(/[   ]/g, ' ')
const text = () => flat(panel().textContent)
const button = (label: string) =>
  [...panel().querySelectorAll('button')].find((b) => b.textContent === label) as HTMLButtonElement
const input = (id: string) => panel().querySelector(`#${id}`) as HTMLInputElement
const describedBy = (field: HTMLElement) =>
  flat(
    (field.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => (id ? document.getElementById(id)?.textContent : ''))
      .join(' '),
  )
const select = (name: string) =>
  panel().querySelector(`select[name="${name}"]`) as HTMLSelectElement
async function choose(name: string, value: string) {
  const field = select(name)
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(field, value)
    field.dispatchEvent(new Event('change', { bubbles: true }))
  })
}
async function settle() {
  await act(async () => {
    vi.advanceTimersByTime(300)
  })
  await act(async () => {})
}
async function drop(
  file = new File(['%PDF-1.7'], 'VCE3_rapport_annuel_2025.pdf', { type: 'application/pdf' }),
) {
  const field = panel().querySelector('input[type="file"]') as HTMLInputElement
  Object.defineProperty(field, 'files', { value: [file], configurable: true })
  await act(async () => {
    field.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await act(async () => {})
  await act(async () => {})
  await settle()
}
async function type(field: HTMLInputElement, value: string) {
  await act(async () => {
    field.focus()
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const publish = () => button('Publier le document')
async function submit() {
  await act(async () => publish().click())
  await act(async () => {})
}

describe('BO-70 « Déposer un document »', () => {
  it('asks for the file first: the fields wait, « Publier » stays shut (state 2)', async () => {
    await open()
    expect(text()).toContain('Glissez le fichier ici')
    expect(text()).toContain('PDF, 20 Mo au plus, sans mot de passe.')
    expect(text()).toContain('Les champs s’ouvrent une fois le fichier envoyé.')
    expect(text()).toContain('Le nombre se calcule quand le document est rattaché.')
    expect(publish().getAttribute('aria-disabled')).toBe('true')
    // The sentence of the foot is the foot's, never the end of the body that scrolls (state 12).
    const foot = panel().querySelector('.iv-sidepanel__foot') as HTMLElement
    expect(flat(foot.textContent)).toContain('Rien n’est visible avant « Publier ».')
    const body = panel().querySelector('.iv-sidepanel__body') as HTMLElement
    expect(flat(body.textContent).includes('Rien n’est visible avant')).toBe(false)
    await submit()
    expect(actions.publishDocument).not.toHaveBeenCalled()
    expect(actions.audienceOf).not.toHaveBeenCalled()
  })

  it('fills a fund’s report from its reading, says who will see it, and publishes it', async () => {
    await open()
    await drop()
    expect(actions.readDocument).toHaveBeenCalledWith('library/k1')
    expect(text()).toContain('PDF, 38 pages, déposé par vous')
    expect(text()).toContain('Lecture automatique : 6 champs remplis')
    expect(text()).toContain(
      'Classe, catégorie, fonds, titre, période et langue viennent de la page 1. La part n’y figure pas',
    )
    expect(select('category').value).toBe('annual_report')
    expect(select('fundId').value).toBe(VCE)
    expect(input('bo70d-title').value).toBe('Rapport annuel 2025')
    expect(input('bo70d-per').value).toBe('Exercice 2025')
    expect(describedBy(input('bo70d-title'))).toContain('Lu page 1.')
    expect(describedBy(input('bo70d-per'))).toContain('Lu page 1. Facultatif.')
    // « Qui verra ce document », as `core` counts it for the fund.
    expect(actions.audienceOf).toHaveBeenLastCalledWith({
      category: 'annual_report',
      fundId: VCE,
      shareClassId: null,
      holderId: null,
      subscriptionId: null,
    })
    expect(text()).toContain('31 porteurs de 1vest Capital Europe 3, toutes parts')
    expect(text()).toContain('Les conseillers de leurs cabinets, 16 utilisateurs')
    expect(text()).toContain('à chacun des 47 utilisateurs')
    expect(publish().getAttribute('aria-disabled')).toBe(null)
    await submit()
    expect(actions.publishDocument).toHaveBeenCalledWith({
      key: 'library/k1',
      fileName: 'VCE3_rapport_annuel_2025.pdf',
      category: 'annual_report',
      title: 'Rapport annuel 2025',
      fundId: VCE,
      shareClassId: null,
      holderId: null,
      subscriptionId: null,
      periodEnd: '2025-12-31',
      language: 'fr',
    })
  })

  it('fills a holder’s notice, her firm and its advisers, and sends the holder’s attachment only', async () => {
    // The notice names its fund too: a holder's document is sent without it.
    actions.readDocument.mockResolvedValue({ ...notice, fundId: at(VCE) })
    actions.audienceOf.mockResolvedValue({ audience: personalAudience })
    await open()
    await drop(new File(['%PDF'], 'avis_SOUS-2026-00034.pdf', { type: 'application/pdf' }))
    expect(text()).toContain('La souscription est reconnue à sa référence.')
    expect(select('subscriptionId').value).toBe('s34')
    expect(text()).toContain('SOUS-2026-00034, VCE 3, part A')
    expect(input('bo70d-per').value).toBe('17/11/2026')
    expect(text()).toContain(
      'Hélianthe Patrimoine, en lecture seule : les 2 conseillers qui la suivent',
    )
    expect(text()).toContain('à Bertille Jaouen et à ses 2 conseillers')
    expect(text()).toContain('Les droits suivent le porteur')
    await submit()
    expect(actions.publishDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'transaction_confirmation',
        fundId: null,
        shareClassId: null,
        holderId: BERTILLE,
        subscriptionId: 's34',
        periodEnd: '2026-11-17',
      }),
    )
  })

  it('opens the fields while reading, and never writes over what was typed (state 3)', async () => {
    let answer: (p: LibraryProposal) => void = () => {}
    actions.readDocument.mockReturnValue(new Promise((done) => (answer = done)))
    await open()
    await drop()
    expect(text()).toContain('Lecture automatique en cours')
    expect(text()).toContain('Vous pouvez les saisir sans attendre.')
    await type(input('bo70d-title'), 'Rapport annuel 2025, version corrigée')
    await act(async () => answer(report))
    await settle()
    expect(input('bo70d-title').value).toBe('Rapport annuel 2025, version corrigée')
    expect(describedBy(input('bo70d-title'))).not.toContain('Lu page')
    expect(select('fundId').value).toBe(VCE)
  })

  it('opens on the fund chosen before (« Publier un rapport »), which the reading keeps', async () => {
    await open('f2')
    await drop()
    // The report reads VCE 3: the fund chosen before stays, as typed.
    expect(select('fundId').value).toBe('f2')
    expect(input('bo70d-title').value).toBe('Rapport annuel 2025')
  })

  it('says nothing was read, and opens « Publier » once the category and the fund are chosen', async () => {
    actions.readDocument.mockResolvedValue(nothing)
    actions.audienceOf.mockResolvedValue({
      audience: { kind: 'catalogue', fund: '1vest Capital Europe 3', shareClass: 'A' },
    })
    await open()
    await drop()
    expect(text()).toContain('Lecture automatique : rien de lu')
    expect(publish().getAttribute('aria-disabled')).toBe('true')
    await choose('category', 'kid')
    // The title takes the category's name while none is typed; the class follows the category.
    expect(input('bo70d-title').value).toBe('Document d’informations clés')
    expect(publish().getAttribute('aria-disabled')).toBe('true')
    await choose('fundId', VCE)
    await choose('shareClassId', VCE_A)
    await settle()
    expect(publish().getAttribute('aria-disabled')).toBe(null)
    expect(text()).toContain(
      'Toute personne qui peut voir 1vest Capital Europe 3, part A : investisseurs',
    )
    expect(text()).toContain('Aucune : un document du catalogue se lit sur la page du fonds')
    expect(text()).not.toContain('Un nouveau document est disponible')
  })

  it('counts a report on one class for that class’s holders alone (#868)', async () => {
    actions.readDocument.mockResolvedValue(nothing)
    actions.audienceOf.mockResolvedValue({
      audience: { ...reportAudience, shareClass: 'A', holders: 3 },
    })
    await open()
    await drop()
    await choose('category', 'annual_report')
    await choose('fundId', VCE)
    await choose('shareClassId', VCE_A)
    await settle()
    expect(text()).toContain('3 porteurs de 1vest Capital Europe 3, part A seulement')
    expect(text()).not.toContain('toutes parts')
  })

  it('refuses a period it cannot read, and says the refusal of `core` under its field', async () => {
    actions.readDocument.mockResolvedValue(notice)
    actions.audienceOf.mockResolvedValue({ audience: personalAudience })
    await open()
    await drop()
    await type(input('bo70d-per'), 'fin novembre')
    await submit()
    expect(actions.publishDocument).not.toHaveBeenCalled()
    expect(describedBy(input('bo70d-per'))).toContain('Une date (JJ/MM/AAAA)')
    expect(document.activeElement).toBe(input('bo70d-per'))
    await type(input('bo70d-per'), '11/2026')
    actions.publishDocument.mockResolvedValue({
      fields: { subscriptionId: 'not_the_holders' },
      error: null,
    })
    await submit()
    expect(actions.publishDocument).toHaveBeenCalledWith(
      expect.objectContaining({ periodEnd: '2026-11-30' }),
    )
    expect(text()).toContain(
      'Cette souscription n’est pas celle de Bertille Jaouen. Choisissez une de ses souscriptions.',
    )
    // Not one of v203's three causes: said under its field only, as #880 did.
    expect(panel().querySelector('.bo70d-refusal')).toBe(null)
    // A period `core` refuses: said under « Période », which takes the focus.
    actions.publishDocument.mockResolvedValue({ fields: { periodEnd: 'invalid' }, error: null })
    await submit()
    await act(async () => {
      vi.advanceTimersByTime(10)
    })
    expect(document.activeElement).toBe(input('bo70d-per'))
    // A refusal no field can mend (published already): « Publier » waits for a new file.
    actions.publishDocument.mockResolvedValue({ fields: {}, error: 'published' })
    await submit()
    expect(flat(panel().querySelector('.bo70d-refusal')?.textContent)).toBe(
      'Ce document est déjà publié.',
    )
    expect(publish().getAttribute('aria-disabled')).toBe('true')
    await drop()
    expect(publish().getAttribute('aria-disabled')).toBe(null)
    // `failed` keeps « Publier » open: a new try may go through.
    actions.publishDocument.mockResolvedValue({ fields: {}, error: 'failed' })
    await submit()
    expect(publish().getAttribute('aria-disabled')).toBe(null)
  })

  it('refuses a file at the drop under the zone, which stays; a new file clears it (state 1)', async () => {
    await open()
    await drop(new File(['x'], 'contrat_cadre.docx', { type: 'application/msword' }))
    const said = () => flat(panel().querySelector('#bo70d-file-error')?.textContent)
    expect(said()).toBe('Ce fichier n’est pas un PDF. Déposez le document en PDF.')
    expect(panel().querySelector('.iv-drop')).not.toBe(null)
    const chooser = panel().querySelector('.iv-drop button') as HTMLButtonElement
    expect(chooser.getAttribute('aria-describedby')).toContain('bo70d-file-error')
    const big = new File(['%PDF'], 'VCE3_scan.pdf', { type: 'application/pdf' })
    Object.defineProperty(big, 'size', { value: 34 * 1024 * 1024 })
    await drop(big)
    expect(said()).toBe(
      'Ce fichier fait 34 Mo : 20 Mo au plus. Réduisez-le, ou déposez-le en plusieurs parties.',
    )
    // Rounded up: 20.3 Mo is « 21 Mo », never « 20 Mo : 20 Mo au plus ».
    const over = new File(['%PDF'], 'VCE3_scan.pdf', { type: 'application/pdf' })
    Object.defineProperty(over, 'size', { value: Math.round(20.3 * 1024 * 1024) })
    await drop(over)
    expect(said()).toContain('Ce fichier fait 21 Mo : 20 Mo au plus.')
    await drop(new File(['%PDF-1.7 /Encrypt 5 0 R'], 'releve.pdf', { type: 'application/pdf' }))
    expect(said()).toBe(
      'Ce PDF est protégé par un mot de passe. Déposez-le sans mot de passe : la lecture automatique et les lecteurs du document en ont besoin.',
    )
    expect(upload.calls).toBe(0)
    // The password seen by `core` at the reading: refused the same way, nothing kept.
    actions.readDocument.mockResolvedValue({ error: 'locked' })
    await drop()
    expect(said()).toContain('Ce PDF est protégé par un mot de passe.')
    actions.readDocument.mockResolvedValue(report)
    await drop()
    expect(panel().querySelector('#bo70d-file-error')).toBe(null)
    expect(text()).toContain('PDF, 38 pages, déposé par vous')
  })

  it('shows the upload on its line, « Annuler l’envoi » back to the zone (state 2)', async () => {
    upload.hold = true
    await open()
    await drop()
    expect(text()).toContain('En cours, 62 %')
    const bar = panel().querySelector('[role="progressbar"]') as HTMLElement
    expect(bar.getAttribute('aria-label')).toBe('Envoi de VCE3_rapport_annuel_2025.pdf')
    await act(async () => button('Annuler l’envoi').click())
    await act(async () => {})
    expect(panel().querySelector('.iv-drop')).not.toBe(null)
    expect(panel().querySelector('[role="alert"]')).toBe(null)
    expect(actions.readDocument).not.toHaveBeenCalled()
    // « Annuler » of the foot closes the panel and stops the upload too.
    await drop()
    let stopped = false
    const field = panel().querySelector('[role="progressbar"]') as HTMLElement
    expect(field).not.toBe(null)
    upload.onAbort = () => {
      stopped = true
    }
    await act(async () => button('Annuler').click())
    await act(async () => {})
    expect(stopped).toBe(true)
  })

  it('says a failed upload on its line, with « Réessayer » the same file (state 3)', async () => {
    upload.answer = { error: 'unavailable' }
    await open()
    await drop()
    expect(text()).toContain('L’envoi n’a pas abouti.')
    expect(button('Choisir un autre fichier')).toBeTruthy()
    upload.answer = null
    // A double click is one new upload: each counts in the day's cap.
    await act(async () => {
      button('Réessayer').click()
      button('Réessayer').click()
    })
    await settle()
    expect(upload.calls).toBe(2)
    expect(actions.readDocument).toHaveBeenCalledTimes(1)
    expect(text()).toContain('PDF, 38 pages, déposé par vous')
  })

  it('says the day’s cap of the uploads above the zone, closable, never red (state 4)', async () => {
    upload.answer = { error: 'daily_cap' }
    await open()
    await drop()
    const banner = panel().querySelector('.iv-banner') as HTMLElement
    expect(banner.className).toBe('iv-banner iv-wide')
    expect(flat(banner.textContent)).toBe(
      'Limite du jour atteinte. La démonstration permet 20 dépôts de documents par jour et par compte. Ce fichier n’a pas été envoyé : déposez-le de nouveau demain.',
    )
    expect(panel().querySelector('.iv-drop')).not.toBe(null)
    await act(async () => (banner.querySelector('button') as HTMLButtonElement).click())
    expect(panel().querySelector('.iv-banner')).toBe(null)
  })

  it('says the reading does not answer; « Relire » fills only the fields still empty (state 5)', async () => {
    actions.readDocument.mockResolvedValue({ error: 'unavailable' })
    await open()
    await drop()
    expect(text()).toContain('La lecture automatique ne répond pas.')
    expect(input('bo70d-title').value).toBe('')
    expect(describedBy(input('bo70d-title')).includes('Lu page')).toBe(false)
    // The category chosen gives the title its name: filled, though not typed, it stays.
    await choose('category', 'annual_report')
    expect(input('bo70d-title').value).toBe('Rapport annuel')
    actions.readDocument.mockResolvedValue(report)
    await act(async () => button('Relire le fichier').click())
    await settle()
    expect(input('bo70d-title').value).toBe('Rapport annuel')
    expect(select('fundId').value).toBe(VCE)
    expect(text().includes('La lecture automatique ne répond pas.')).toBe(false)
  })

  it('says the day’s cap of the readings, without « Relire » (state 6)', async () => {
    actions.readDocument.mockResolvedValue({ error: 'daily_cap' })
    await open()
    await drop()
    expect(text()).toContain(
      'Limite du jour atteinte. La démonstration permet 30 lectures automatiques par jour et par compte. Ce fichier n’a pas été lu : remplissez les champs à la main. La lecture reprend demain.',
    )
    expect(button('Relire le fichier')).toBe(undefined)
    expect(input('bo70d-title').value).toBe('')
  })

  it('says a refusal of « Publier » above the form, focused, and under its field (state 7)', async () => {
    const drafted = [{ ...funds[0], classes: [{ id: VCE_A, code: 'A2' }] }, funds[1]]
    await act(async () => {
      root.render(
        h(DropPanel, { close: '/documents', funds: drafted as never, holders, locale: 'fr' }),
      )
    })
    await act(async () => {})
    await drop()
    await choose('shareClassId', VCE_A)
    await settle()
    actions.publishDocument.mockResolvedValue({ fields: { shareClassId: 'draft' }, error: null })
    await submit()
    const box = panel().querySelector('.bo70d-refusal') as HTMLElement
    expect(document.activeElement).toBe(box)
    expect(flat(box.textContent)).toBe(
      'Le document n’a pas été publié. La part A2 de 1vest Capital Europe 3 est encore en brouillon. Publiez la part dans « Fonds », puis ce document. Rien n’est visible. Ouvrir la part',
    )
    expect(box.querySelector('a')?.getAttribute('href')).toBe(`/fonds/${VCE}?part=A2`)
    expect(text()).toContain('est encore en brouillon')
    // A KID with no class: the banner's sentence, and the field's shorter one.
    await choose('shareClassId', '')
    await settle()
    actions.publishDocument.mockResolvedValue({ fields: { shareClassId: 'required' }, error: null })
    await submit()
    expect(flat(panel().querySelector('.bo70d-refusal')?.textContent)).toContain(
      'Un document d’informations clés vaut pour une seule part : choisissez la part au champ « Part ».',
    )
    expect(text()).toContain(
      'Un document d’informations clés vaut pour une seule part : choisissez-la.',
    )
  })

  it('says a holder out of the account’s rights by the holder’s name (state 7)', async () => {
    actions.readDocument.mockResolvedValue(notice)
    actions.audienceOf.mockResolvedValue({ audience: personalAudience })
    await open()
    await drop()
    actions.publishDocument.mockResolvedValue({ fields: { holderId: 'not_allowed' }, error: null })
    await submit()
    expect(flat(panel().querySelector('.bo70d-refusal')?.textContent)).toContain(
      'Votre compte ne peut pas agir pour Bertille Jaouen. Choisissez un autre porteur, ou demandez l’accès à un administrateur.',
    )
    // The holder no longer asked (a fund's report now): « Publier » opens again, nothing stale.
    actions.audienceOf.mockResolvedValue({ audience: reportAudience })
    await act(async () => button('Générique').click())
    await choose('category', 'annual_report')
    await choose('fundId', VCE)
    await settle()
    expect(publish().getAttribute('aria-disabled')).toBe(null)
  })

  it('counts a personal document with the result’s words, the holder known at once (8 bis)', async () => {
    actions.readDocument.mockResolvedValue(notice)
    actions.audienceOf.mockReturnValue(new Promise(() => undefined))
    await open()
    await drop()
    const rows = [...panel().querySelectorAll('.iv-kv dt')].map((dt) => [
      flat(dt.textContent),
      flat(dt.nextElementSibling?.textContent),
    ])
    expect(rows).toEqual([
      ['Porteur', 'Bertille Jaouen'],
      ['Son cabinet', 'Calcul en cours'],
      ['Équipes de 1vest', 'Le back-office'],
      ['Notification', ''],
    ])
    expect(panel().querySelectorAll('.iv-kv .iv-spinner').length).toBe(1)
    expect(panel().querySelectorAll('.iv-kv .iv-skeleton').length).toBe(1)
    expect(publish().getAttribute('aria-disabled')).toBe(null)
  })

  it('counts « Qui verra » with « Publier » open, says a field refused, a count failed (8-10)', async () => {
    actions.audienceOf.mockReturnValue(new Promise(() => undefined))
    await open()
    await drop()
    expect(text()).toContain('Calcul en cours')
    expect(panel().querySelectorAll('.iv-skeleton').length).toBe(2)
    expect(flat(panel().querySelector('.iv-kv dt')?.nextElementSibling?.textContent)).toBe(
      'Calcul en cours',
    )
    expect(publish().getAttribute('aria-disabled')).toBe(null)
    // Failed: the warning, « Réessayer » asks again, « Publier » stays open.
    actions.audienceOf.mockResolvedValue(null)
    await choose('shareClassId', VCE_A)
    await settle()
    expect(text()).toContain('Le nombre n’a pas pu être calculé.')
    expect(publish().getAttribute('aria-disabled')).toBe(null)
    const asked = actions.audienceOf.mock.calls.length
    actions.audienceOf.mockResolvedValue({ audience: reportAudience })
    await act(async () => button('Réessayer').click())
    await settle()
    expect(actions.audienceOf.mock.calls.length).toBe(asked + 1)
    expect(text()).toContain('à chacun des 47 utilisateurs')
    // Refused: under the field, section 3 points to it, « Publier » waits.
    actions.audienceOf.mockResolvedValue({ fields: { shareClassId: 'not_the_funds' } })
    await choose('shareClassId', '')
    await settle()
    expect(text()).toContain('Cette part n’est pas une part du fonds.')
    expect(text()).toContain(
      'Le nombre attend un rattachement valable : corrigez le champ « Part ».',
    )
    expect(publish().getAttribute('aria-disabled')).toBe('true')
    actions.audienceOf.mockResolvedValue({ fields: { shareClassId: 'required' } })
    await choose('shareClassId', VCE_A)
    await settle()
    expect(text()).toContain('Le nombre attend la part.')
  })

  it('says a firm no adviser follows today, rather than « les 0 conseillers »', async () => {
    await act(async () => {
      root.render(
        h(Who, {
          audience: { ...personalAudience, advisers: 0, notified: 1 },
          alone: true,
          w: { ...formatsOf('fr'), me: null } as never,
        }),
      )
    })
    const said = flat(document.getElementById('app')?.textContent)
    expect(said).toContain('en lecture seule : aucun conseiller rattaché aujourd’hui')
    expect(said).not.toContain('les 0 conseillers')
  })
})
