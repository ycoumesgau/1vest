// @vitest-environment happy-dom
// PAR-71 « Dossier de rendez-vous » (D2 v153, v163 `PAR-71-regenerer`, v164 `PAR-71-etats`,
// `PAR-71-etats-suite`): prepared from a client's file, assembled, read and edited, ticked, then
// exported or shared; « Régénérer » keeps the adviser's texts.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Pack, PackSection } from '../../../lib/meeting-pack-shape'

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/rendez-vous/p-1',
}))
const actions = vi.hoisted(() => ({
  preparePack: vi.fn(),
  changeMeeting: vi.fn(),
  changeMeetingDate: vi.fn(),
  editPack: vi.fn(),
  assemblePack: vi.fn(),
  reviewPack: vi.fn(),
  sharePack: vi.fn(),
}))
vi.mock('./actions', () => actions)
const reviews = vi.hoisted(() => ({
  prepareReviewDocument: vi.fn(),
  recordHouseholdReview: vi.fn(),
  sendToCore: vi.fn(),
}))
vi.mock('../clients/foyers/actions', () => ({
  prepareReviewDocument: reviews.prepareReviewDocument,
  recordHouseholdReview: reviews.recordHouseholdReview,
}))
vi.mock('../../../components/send-to-core', () => ({ sendToCore: reviews.sendToCore }))
const { PackScreen } = await import('./pack-screen')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  for (const f of [...Object.values(actions), ...Object.values(router), ...Object.values(reviews)])
    f.mockReset()
  vi.unstubAllGlobals()
})
function show(node: ReactNode) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
  return host
}
/** French texts carry no-break spaces before « : », « ? » and inside « »: compared as spaces. */
const plain = (s: string | null | undefined) => (s ?? '').replace(/[\u00a0\u202f]/g, ' ')
const text = () => plain(document.body.textContent)
const button = (name: string | RegExp) => {
  const found = [...document.querySelectorAll('button, a')].find((b) => {
    const label = b.getAttribute('aria-label') ?? b.textContent?.trim() ?? ''
    return typeof name === 'string' ? label === name : name.test(label)
  })
  if (!found) throw new Error(`no button « ${name} »`)
  return found as HTMLButtonElement
}
const click = async (name: string | RegExp) => {
  await act(async () => button(name).click())
}
const check = (label: string) => {
  const found = [...document.querySelectorAll('label')].find((l) => l.textContent?.trim() === label)
  const input = found?.querySelector('input')
  if (!input) throw new Error(`no check « ${label} »`)
  return input
}
/** The Select posts through its hidden `<select>`, whose `change` it forwards. */
function choose(label: string, value: string) {
  const field = [...document.querySelectorAll('.iv-field')].find((f) =>
    f.textContent?.startsWith(label),
  )
  const select = field?.querySelector('select')
  if (!select) throw new Error(`no Select « ${label} »`)
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(select, value)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
}
function typeIn(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
  act(() => {
    const proto =
      field instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const target = {
  kind: 'client' as const,
  id: '399f1abb-bedd-505b-945c-34c6b6477136',
  name: 'Camille Vasseur',
  href: '/clients/399f1abb-bedd-505b-945c-34c6b6477136',
  female: true,
}
const VCE = '11111111-1111-4111-8111-111111111111'
const VFC = '22222222-2222-4222-8222-222222222222'
const PACK = 'a1b2c3d4-0000-4000-8000-000000000001'
const HOUSEHOLD = '33333333-3333-4333-8333-333333333333'
const PERSON = '44444444-4444-4444-8444-444444444444'
const funds = [
  { shareClassId: VCE, name: '1vest Capital Europe 3', shortName: 'VCE 3' },
  { shareClassId: VFC, name: '1vest Founders Club 3' },
]
const section = (over: Partial<PackSection> & Pick<PackSection, 'key' | 'kind'>): PackSection => ({
  shareClassId: null,
  kept: true,
  text: null,
  textByHand: false,
  textFactsOn: null,
  factsChanged: false,
  figures: [],
  ...over,
})
const pack = (over: Partial<Pack> = {}): Pack => ({
  id: PACK,
  for: { kind: 'client', id: target.id, name: 'Camille Vasseur' },
  purpose: 'annual_review',
  purposeText: null,
  language: 'fr',
  funds: [
    {
      shareClassId: VCE,
      fundId: 'f-1',
      fund: '1vest Capital Europe 3',
      shortName: 'VCE 3',
    },
  ],
  sections: [
    section({
      key: 'portfolio',
      kind: 'portfolio',
      text: 'Votre portefeuille compte six fonds.',
      figures: [
        {
          kind: 'figures',
          items: [{ label: 'Valeur de vos parts', value: '184 300,26 €', note: '6 fonds' }],
        },
        {
          kind: 'table',
          columns: [
            { label: 'Fonds', width: 426 },
            { label: 'Parts', width: 100, align: 'right' },
          ],
          rows: [[{ text: '1vest Capital Europe 3' }, { text: '331' }]],
        },
      ],
    }),
    section({ key: 'look_through', kind: 'look_through', text: 'Une estimation par entreprise.' }),
    section({ key: 'fund_life', kind: 'fund_life', text: 'Deux rapports publiés.' }),
    section({
      key: `fund_presented:${VCE}`,
      kind: 'fund_presented',
      shareClassId: VCE,
      figures: [{ kind: 'text', runs: [{ text: 'Part A, code ISIN FR1V63091634.' }] }],
    }),
    section({ key: 'file', kind: 'file', kept: false, text: 'Votre dossier est à jour.' }),
    section({ key: 'next_steps', kind: 'next_steps', text: 'Votre souscription attend.' }),
  ],
  note: 'Madame, voici le point préparé.',
  noteByHand: false,
  assembly: 'done',
  assembledAt: '2026-12-01T09:15:00.000Z',
  assembledBy: { id: 'u-1', name: 'Julien Abadie' },
  assemblyFailedAt: null,
  regenerated: false,
  meetingChangedAt: null,
  needsRegeneration: false,
  holdersChanged: false,
  validatedAt: null,
  validatedBy: null,
  createdBy: { id: 'u-1', name: 'Julien Abadie' },
  shared: null,
  share: { members: [] },
  version: 'v-1',
  cover: {
    firm: 'Hélianthe Patrimoine',
    firmColor: null,
    kicker: 'Point annuel · 03/12/2026',
    title: 'Dossier de rendez-vous',
    forLine: 'Préparé pour Camille Vasseur',
    adviserLabel: 'Votre conseiller',
    adviser: [
      'Nadia Ferrand',
      'Conseiller, Hélianthe Patrimoine',
      'nadia.ferrand@example.test',
      '1 rue de la Démonstration, 69000 Lyon',
    ],
    statusLabel: 'Statut réglementaire du cabinet',
    status: [
      'Conseiller en investissements financiers (CIF)',
      'Immatriculé à l’ORIAS n° 00 000 000',
    ],
    risk: 'Investir dans le capital-investissement présente des risques de perte en capital.',
    footer: [
      'Document préparé par votre conseiller.',
      'Démonstration. Données fictives, aucune opération réelle.',
    ],
  },
  head: {
    title: 'Dossier de rendez-vous de Camille Vasseur',
    by: 'Préparé par Nadia Ferrand, le 03/12/2026',
  },
  ...over,
})
const screen = (p: Pack | null) =>
  show(<PackScreen target={target} funds={funds} pack={p} locale="fr" />)

describe('PAR-71 before the first assembly (v164 states 1, 4, 6)', () => {
  it('holds « Préparer le dossier » until a purpose, then creates and opens the pack', async () => {
    screen(null)
    expect(text()).toContain('Le contenu et l’aperçu du dossier s’afficheront ici.')
    const prepare = button('Préparer le dossier')
    expect(prepare.getAttribute('aria-disabled')).toBe('true')
    await click('Préparer le dossier')
    expect(actions.preparePack).not.toHaveBeenCalled()
    // No native list: the kit's Selects (D0 v98), the funds as checkboxes (state 5).
    expect(document.querySelectorAll('[role="combobox"]').length).toBe(2)
    act(() => check('1vest Founders Club 3').click())
    act(() => check('1vest Capital Europe 3').click())
    choose('Objet du rendez-vous', 'annual_review')
    expect(button('Préparer le dossier').getAttribute('aria-disabled')).toBe(null)
    actions.preparePack.mockResolvedValue({ ok: true, value: { id: 'p-new' } })
    await click('Préparer le dossier')
    // The funds in the list's order, whatever the order they were ticked in.
    expect(actions.preparePack).toHaveBeenCalledWith({
      holderId: target.id,
      purpose: 'annual_review',
      fundIds: [VCE, VFC],
    })
    expect(router.replace).toHaveBeenCalledWith('/rendez-vous/p-new')
  })

  it('asks the words of « Autre », 120 characters at most, before preparing', async () => {
    screen(null)
    choose('Objet du rendez-vous', 'other')
    const field = [...document.querySelectorAll('input')].find(
      (i) => i.maxLength === 120,
    ) as HTMLInputElement
    expect(field).toBeTruthy()
    expect(button('Préparer le dossier').getAttribute('aria-disabled')).toBe('true')
    typeIn(field, 'Préparer la transmission')
    expect(text()).toContain('24 caractères sur 120.')
    actions.preparePack.mockResolvedValue({ ok: true, value: { id: 'p-new' } })
    await click('Préparer le dossier')
    expect(actions.preparePack).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: 'other', purposeText: 'Préparer la transmission' }),
    )
  })

  it('says the day’s cap, the assistant away, or a failure with « Réessayer » (state 6)', async () => {
    screen(null)
    choose('Objet du rendez-vous', 'annual_review')
    actions.preparePack.mockResolvedValue({
      ok: false,
      refusal: { status: 503, error: 'assistant_unavailable' },
    })
    await click('Préparer le dossier')
    expect(text()).toContain('L’assistante n’est pas disponible pour le moment.')
    expect(button('Préparer le dossier').getAttribute('aria-disabled')).toBe('true')
    act(() => root?.unmount())
    screen(null)
    choose('Objet du rendez-vous', 'annual_review')
    actions.preparePack.mockResolvedValue({
      ok: false,
      refusal: { status: 429, error: 'daily_cap', feature: 'meeting_packs' },
    })
    await click('Préparer le dossier')
    expect(text()).toContain('Vous avez préparé 10 dossiers aujourd’hui')
    act(() => root?.unmount())
    screen(null)
    choose('Objet du rendez-vous', 'annual_review')
    actions.preparePack.mockResolvedValue({ ok: false, refusal: { status: 500 } })
    await click('Préparer le dossier')
    expect(text()).toContain('Le dossier n’a pas pu être assemblé.')
    expect(button('Réessayer')).toBeTruthy()
  })
})

describe('PAR-71, the pack assembled (v153, v164 states 2 and 8)', () => {
  it('lists the sections, locks whom it is for, and previews the cover then each section', async () => {
    screen(pack())
    expect(text()).toContain('Assemblé le 01/12/2026 à 10:15')
    expect(text()).toContain('Fixé par l’assemblage.')
    const labels = [...document.querySelectorAll('.iv-section .iv-check span')].map((s) =>
      plain(s.textContent),
    )
    expect(labels).toEqual([
      'Votre portefeuille',
      'Ce que vous détenez à travers vos fonds',
      'Vie de vos fonds',
      'Fonds présenté : VCE 3',
      'Votre dossier',
      'Prochaines étapes',
    ])
    expect(text()).toContain('Page 1 sur 6')
    // The cover's lines are read, and never cut at a phone's width: a page as tall as they need.
    const cover = document.querySelector('[role="group"].iv-pagepreview')
    expect(cover?.getAttribute('aria-label')).toBe('Aperçu de la page 1')
    // The cover as the PDF prints it: the adviser who read it, their details, the firm's status,
    // R1 and the demo's line (D2 v153 « Couverture du PDF »).
    for (const line of [
      'Préparé pour Camille Vasseur',
      'Nadia Ferrand',
      'nadia.ferrand@example.test',
      'Immatriculé à l’ORIAS n° 00 000 000',
      'Démonstration. Données fictives, aucune opération réelle.',
    ]) {
      expect([line, cover?.textContent?.includes(line)]).toEqual([line, true])
    }
    await click('Page suivante')
    // A page that holds controls is a group, not an image (D2 v164 state 2).
    const page = document.querySelector('[role="group"].iv-pagepreview')
    expect(page?.getAttribute('aria-label')).toBe('Aperçu de la page 2')
    expect(page?.textContent).toContain('Dossier de rendez-vous de Camille Vasseur')
    expect(page?.textContent).toContain('Préparé par Nadia Ferrand, le 03/12/2026')
    expect(page?.textContent).toContain('184 300,26 €')
    expect(page?.querySelector('table')?.textContent).toContain('1vest Capital Europe 3')
    // Under 600 px its rows stack with their labels, never a figure cut at the page's edge.
    expect(page?.querySelector('table')?.classList.contains('iv-datatable--stack')).toBe(true)
    expect(page?.textContent).toContain('Commentaire rédigé avec l’assistante')
  })

  it('edits one text in place, with its figures kept, and clears another', async () => {
    screen(pack())
    await click('Page suivante')
    await click('Modifier le texte')
    const field = document.querySelector('textarea[maxlength="2000"]:not([rows="4"])')
    const label = document.querySelector(`label[for="${field?.id}"]`)
    expect(plain(label?.textContent)).toBe('Texte de « Votre portefeuille »')
    expect(text()).toContain('Les chiffres de la section restent ceux des données.')
    typeIn(field as HTMLTextAreaElement, 'Mon texte.')
    actions.editPack.mockResolvedValue({ ok: true, value: { id: 'p' } })
    await click('Enregistrer')
    const sent = actions.editPack.mock.calls[0]?.[1] as {
      sections: { key: string; kept: boolean; text?: string }[]
    }
    expect(sent.sections.find((s) => s.key === 'portfolio')).toEqual({
      key: 'portfolio',
      kept: true,
      text: 'Mon texte.',
    })
    expect(sent.sections.filter((s) => s.text !== undefined).length).toBe(1)
    await click('Page suivante')
    await click('Modifier le texte')
    await click('Effacer le texte')
    const cleared = actions.editPack.mock.calls[1]?.[1] as typeof sent
    expect(cleared.sections.find((s) => s.key === 'look_through')?.text).toBe('')
  })

  it('reads a text as the adviser’s, as cleared, or as the assistant’s (state 2 bis)', async () => {
    const p = pack()
    p.sections[0] = { ...(p.sections[0] as PackSection), textByHand: true }
    p.sections[1] = { ...(p.sections[1] as PackSection), text: null }
    screen(p)
    await click('Page suivante')
    expect(text()).toContain('Commentaire de votre conseiller.')
    await click('Page suivante')
    expect(text()).toContain('Aucun texte : la section ne montre que ses chiffres.')
    await click('Page suivante')
    expect(text()).toContain('Commentaire rédigé avec l’assistante, relu par votre conseiller.')
  })

  it('folds « Le rendez-vous » into one line that opens on a phone, once assembled (v164 state 9)', () => {
    const phone = (matches: boolean) =>
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: matches && query.includes('599.98px'),
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }))
    phone(true)
    screen(pack())
    const fold = document.querySelector('details.iv-disclosure')
    expect(plain(fold?.querySelector('summary')?.textContent)).toBe(
      'Le rendez-vous · Camille Vasseur · Point annuel · VCE 3',
    )
    act(() => root?.unmount())
    // Its day once there is one, after the purpose (D2 v182 14 c).
    screen(pack({ meetingOn: '2026-11-25' }))
    expect(plain(document.querySelector('details.iv-disclosure summary')?.textContent)).toBe(
      'Le rendez-vous · Camille Vasseur · Point annuel · 25/11/2026 · VCE 3',
    )
    expect(fold?.hasAttribute('open')).toBe(false)
    expect(fold?.querySelector('.iv-fieldgrid') !== null).toBe(true)
    act(() => root?.unmount())
    // Before the first assembly, « Le rendez-vous » is the form itself: never folded.
    screen(null)
    expect(document.querySelector('details.iv-disclosure')).toBe(null)
    act(() => root?.unmount())
    phone(false)
    screen(pack())
    expect(document.querySelector('details.iv-disclosure')).toBe(null)
  })

  it('tints the rule above the adviser with the firm’s colour, ink without one (v165 item 12)', () => {
    const base = pack()
    screen(pack({ cover: { ...base.cover, firmColor: '#0b6e4f' } }))
    const contact = document.querySelector('.par-pack__contact') as HTMLElement | null
    expect(contact?.style.getPropertyValue('--par-firm')).toBe('#0b6e4f')
    act(() => root?.unmount())
    screen(base)
    const plainContact = document.querySelector('.par-pack__contact') as HTMLElement | null
    expect(plainContact?.style.getPropertyValue('--par-firm')).toBe('')
  })

  it('prints the document in the pack’s language, its controls in the adviser’s', async () => {
    screen(pack({ language: 'en' }))
    await click('Page suivante')
    await click('Page suivante')
    const page = document.querySelector('[role="group"].iv-pagepreview')
    expect(page?.querySelector('h5')?.textContent).toBe('What you hold through your funds')
    expect(button('Modifier le texte').textContent).toContain('Modifier le texte')
  })

  it('offers no text to write on a fund presented, whose lines are the fund’s (D2 v163)', async () => {
    screen(pack())
    for (let n = 1; n < 5; n += 1) await click('Page suivante')
    const page = document.querySelector('[role="group"].iv-pagepreview')
    expect(plain(page?.querySelector('h5')?.textContent)).toBe('Fonds présenté : VCE 3')
    expect(page?.textContent?.includes('Modifier le texte')).toBe(false)
  })

  it('keeps export and sharing closed on a read pack that waits for « Régénérer »', () => {
    screen(pack({ validatedAt: '2026-12-02T08:00:00.000Z', needsRegeneration: true }))
    expect(button(/Exporter en PDF/).getAttribute('aria-disabled')).toBe('true')
    expect(button('Partager dans l’espace du client').getAttribute('aria-disabled')).toBe('true')
  })

  it('ticks « J’ai relu » on the version shown, and only then exports and shares', async () => {
    screen(pack())
    const share = button('Partager dans l’espace du client')
    expect(share.getAttribute('aria-disabled')).toBe('true')
    expect(text()).toContain('Nécessaire avant l’export ou le partage.')
    actions.reviewPack.mockResolvedValue({ ok: true, value: {} })
    await act(async () => check('J’ai relu ce document').click())
    expect(actions.reviewPack).toHaveBeenCalledWith(pack().id, true, 'v-1')
    // Read: the foot no longer says what reading is for (v167 11, v164 state 3).
    expect(text()).not.toContain('Nécessaire avant')
    expect(button('Partager dans l’espace du client').getAttribute('aria-disabled')).toBe(null)
    expect(button(/Exporter en PDF/).getAttribute('aria-disabled')).toBe(null)
  })

  it('shares a client’s pack and says where it went (state 4), and can reopen it', async () => {
    screen(pack({ validatedAt: '2026-12-01T10:00:00.000Z' }))
    actions.sharePack.mockResolvedValue({
      ok: true,
      value: { documents: [{ holderId: target.id, name: 'Camille Vasseur', documentId: 'd' }] },
    })
    await click('Partager dans l’espace du client')
    expect(text()).toContain('Dossier partagé avec Camille Vasseur')
    expect(text()).toContain('elle est prévenue qu’un nouveau document l’attend')
    expect(button('Retour à la fiche client').getAttribute('href')).toBe(target.href)
    await click('Rouvrir le dossier')
    expect(text()).toContain('Contenu')
  })

  it('offers a « Point annuel » shared as the annual review, the pack as its report (rule 6)', async () => {
    // At « Date du rendez-vous », not the day it was read (D2 v182 14 d).
    screen(pack({ validatedAt: '2026-12-01T10:00:00.000Z', meetingOn: '2026-11-27' }))
    const review = { householdId: HOUSEHOLD, personIds: [PERSON] }
    actions.sharePack.mockResolvedValue({
      ok: true,
      value: {
        documents: [{ holderId: target.id, name: 'Camille Vasseur', documentId: 'd' }],
        review,
      },
    })
    const pdf = vi.fn(
      async () =>
        new Response(new Uint8Array([37, 80, 68, 70]), {
          headers: {
            'content-type': 'application/pdf',
            'content-disposition': 'inline; filename="Dossier Camille Vasseur.pdf"',
          },
        }),
    )
    vi.stubGlobal('fetch', pdf)
    const report = { key: 'k', mimeType: 'application/pdf', title: 'Dossier Camille Vasseur.pdf' }
    reviews.sendToCore.mockResolvedValue(report)
    reviews.recordHouseholdReview.mockResolvedValue({ ok: true, recorded: 1 })
    await click('Partager dans l’espace du client')
    expect(text()).toContain('Dossier validé')
    expect(text()).toContain('Partagé avec Camille Vasseur')
    expect(text()).toContain(
      'Le rendez-vous du 27/11/2026 peut compter comme la revue annuelle de Camille Vasseur.',
    )
    expect(text()).toContain(
      'Résultat « Revue faite », canal « Rendez-vous », à la date du rendez-vous, le dossier joint comme compte rendu. Pour une autre date, changez « Date du rendez-vous » plus haut.',
    )
    await click('Enregistrer comme revue annuelle')
    expect(pdf).toHaveBeenCalledWith(`/rendez-vous/${PACK}/pdf`)
    const [file, place] = reviews.sendToCore.mock.calls[0] ?? []
    expect([(file as File).name, (file as File).type, place]).toEqual([
      'Dossier Camille Vasseur.pdf',
      'application/pdf',
      HOUSEHOLD,
    ])
    expect(reviews.recordHouseholdReview).toHaveBeenCalledWith({
      householdId: HOUSEHOLD,
      personIds: [PERSON],
      reviewedOn: '2026-11-27',
      outcome: 'done',
      channel: 'meeting',
      report,
      // From the pack: the review follows a later change of its date (D2 v182 14 e).
      meetingPackId: PACK,
      paths: [],
    })
    expect(text()).toContain('La revue est enregistrée.')
    expect(text()).not.toContain('Enregistrer comme revue annuelle')
  })

  it('records nothing when the pack’s PDF cannot be had, and says so; « Pas maintenant » puts it away', async () => {
    screen(pack({ validatedAt: '2026-12-01T10:00:00.000Z' }))
    actions.sharePack.mockResolvedValue({
      ok: true,
      value: {
        documents: [{ holderId: target.id, name: 'Camille Vasseur', documentId: 'd' }],
        review: { householdId: HOUSEHOLD, personIds: [PERSON] },
      },
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>', { headers: { 'content-type': 'text/html' } })),
    )
    await click('Partager dans l’espace du client')
    await click('Enregistrer comme revue annuelle')
    expect(reviews.sendToCore).not.toHaveBeenCalled()
    expect(reviews.recordHouseholdReview).not.toHaveBeenCalled()
    expect(text()).toContain('La revue n’a pas pu être enregistrée.')
    await click('Pas maintenant')
    expect(text()).not.toContain('Dossier validé')
    expect(text()).toContain('Dossier partagé avec Camille Vasseur')
  })

  it('records nothing when the report cannot be sent, and sends it once across retries', async () => {
    screen(pack({ validatedAt: '2026-12-01T10:00:00.000Z' }))
    actions.sharePack.mockResolvedValue({
      ok: true,
      value: {
        documents: [{ holderId: target.id, name: 'Camille Vasseur', documentId: 'd' }],
        review: { householdId: HOUSEHOLD, personIds: [PERSON] },
      },
    })
    const pdf = vi.fn(
      async () =>
        new Response(new Uint8Array([37, 80, 68, 70]), {
          headers: { 'content-type': 'application/pdf' },
        }),
    )
    vi.stubGlobal('fetch', pdf)
    reviews.sendToCore.mockResolvedValueOnce({ error: 'daily_cap' })
    await click('Partager dans l’espace du client')
    await click('Enregistrer comme revue annuelle')
    expect(reviews.recordHouseholdReview).not.toHaveBeenCalled()
    expect(text()).toContain('La revue n’a pas pu être enregistrée.')
    // Sent, then the record refused: « Réessayer » files the same report, with no new export.
    const report = { key: 'k', mimeType: 'application/pdf', title: 'Dossier de rendez-vous.pdf' }
    reviews.sendToCore.mockResolvedValueOnce(report)
    reviews.recordHouseholdReview.mockResolvedValueOnce({ ok: false, error: 'failed' })
    await click('Enregistrer comme revue annuelle')
    reviews.recordHouseholdReview.mockResolvedValueOnce({ ok: true, recorded: 1 })
    await click('Enregistrer comme revue annuelle')
    expect([pdf.mock.calls.length, reviews.sendToCore.mock.calls.length]).toEqual([2, 2])
    expect(reviews.recordHouseholdReview.mock.calls.map(([x]) => x.report)).toEqual([
      report,
      report,
    ])
    expect(text()).toContain('La revue est enregistrée.')
  })

  it('offers no review for a pack that is not a « Point annuel »', async () => {
    screen(pack({ validatedAt: '2026-12-01T10:00:00.000Z' }))
    actions.sharePack.mockResolvedValue({
      ok: true,
      value: {
        documents: [{ holderId: target.id, name: 'Camille Vasseur', documentId: 'd' }],
        review: null,
      },
    })
    await click('Partager dans l’espace du client')
    expect(text()).toContain('Dossier partagé avec Camille Vasseur')
    expect(text()).not.toContain('Enregistrer comme revue annuelle')
  })

  it('says a sharing that failed as such, never as the assistant away', async () => {
    screen(pack({ validatedAt: '2026-12-01T10:00:00.000Z' }))
    actions.sharePack.mockResolvedValue({ ok: false, refusal: { status: 503, error: 'storage' } })
    await click('Partager dans l’espace du client')
    expect(text()).toContain('Le dossier n’a pas pu être partagé.')
    expect(text()).not.toContain('L’assistante n’est pas disponible')
  })

  it('shows the assembly running in place of the content (v164 `PAR-71-etats` state 1)', () => {
    screen(pack({ assembly: 'running' }))
    expect(text()).toContain('Assemblage du dossier…')
    expect(text()).toContain('L’assistante rassemble les positions de Camille Vasseur')
    expect(document.querySelector('.iv-docbuild')).toBe(null)
  })
})

describe('PAR-71, « Le rendez-vous » changed and « Régénérer » (v163, v164 state 3)', () => {
  it('saves a new purpose and asks for a regeneration', async () => {
    actions.changeMeeting.mockResolvedValue({ ok: true, value: { id: 'p' } })
    screen(pack())
    choose('Objet du rendez-vous', 'fund_presentation')
    await act(async () => undefined)
    expect(actions.changeMeeting).toHaveBeenCalledWith(pack().id, {
      purpose: 'fund_presentation',
      purposeText: null,
      fundIds: [VCE],
    })
    act(() => root?.unmount())
    screen(pack({ needsRegeneration: true, meetingChangedAt: '2026-12-01T11:00:00.000Z' }))
    expect(text()).toContain('Le rendez-vous a changé depuis l’assemblage.')
    expect(button('Régénérer').getAttribute('aria-haspopup')).toBe('dialog')
  })

  it('says a client’s holdings changed in one banner atop the page, and sends no reading (v168 13 d, 13 b)', async () => {
    screen(pack({ needsRegeneration: true, holdersChanged: true }))
    const banner = document.querySelector('.par-pack > div > .iv-banner')
    expect(plain(banner?.textContent)).toContain('Le dossier doit être régénéré.')
    expect(plain(banner?.textContent)).toContain(
      'Depuis son assemblage, les positions du client ont changé ou ont pu changer : un souscripteur changé',
    )
    // Above « Le rendez-vous », as drawn.
    const meeting = document.querySelector('section[aria-label="Le rendez-vous"]')
    expect(Boolean(banner && meeting && banner.compareDocumentPosition(meeting) & 4)).toBe(true)
    // The check closed and the foot described by the banner (the kit's `blockedBy`).
    const reading = check('J’ai relu ce document')
    const by = banner?.parentElement?.id ?? 'none'
    expect([reading.disabled, reading.getAttribute('aria-describedby')]).toEqual([true, by])
    expect(button('Exporter en PDF').getAttribute('aria-describedby')).toBe(by)
    await act(async () => reading.click())
    expect(actions.reviewPack).not.toHaveBeenCalled()
    expect(button('Exporter en PDF').getAttribute('aria-disabled')).toBe('true')
    const again = [...(banner?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent === 'Régénérer',
    )
    await act(async () => again?.click())
    expect(document.querySelector('[role="dialog"]') !== null).toBe(true)
    act(() => root?.unmount())
    // With the meeting changed too: one banner, which says both.
    screen(
      pack({
        needsRegeneration: true,
        holdersChanged: true,
        meetingChangedAt: '2026-12-01T11:00:00.000Z',
      }),
    )
    expect(text()).toContain(
      'Le rendez-vous a changé depuis l’assemblage, et les positions du client ont changé ou ont pu changer',
    )
    expect(text()).not.toContain('Le rendez-vous a changé depuis l’assemblage.')
    expect(document.querySelectorAll('.iv-banner').length).toBe(1)
  })

  it('says a household changed in its own words, and keeps its sharing closed (v168 13 a)', () => {
    show(
      <PackScreen
        target={{ ...target, kind: 'household', name: 'Foyer Vasseur', href: '/clients/foyers/h' }}
        funds={funds}
        pack={pack({ needsRegeneration: true, holdersChanged: true, validatedAt: null })}
        locale="fr"
      />,
    )
    expect(text()).toContain(
      'Depuis son assemblage, le foyer a changé ou a pu changer : un membre entré ou sorti',
    )
    expect(button('Partager dans l’espace du client').getAttribute('aria-disabled')).toBe('true')
  })

  it('reads the pack again when sharing meets a regeneration to do (a race, v168)', async () => {
    screen(pack({ validatedAt: '2026-12-01T10:00:00.000Z' }))
    actions.sharePack.mockResolvedValue({
      ok: false,
      refusal: { status: 409, gate: 'needs_regeneration' },
    })
    await click('Partager dans l’espace du client')
    expect(router.refresh).toHaveBeenCalled()
    expect(text()).not.toContain('Le dossier n’a pas pu être partagé.')
  })

  it('counts the texts kept and the ones proposed again before regenerating', async () => {
    const p = pack({ noteByHand: true })
    p.sections[0] = { ...(p.sections[0] as PackSection), textByHand: true }
    screen(p)
    await click('Régénérer avec les données du jour')
    const dialog = document.querySelector('[role="dialog"]')
    expect(plain(dialog?.textContent)).toContain('Régénérer le dossier avec les données du jour ?')
    expect(plain(dialog?.textContent)).toContain(
      'vos 2 textes, écrits ou modifiés par vous (« Mot du conseiller », commentaire de « Votre portefeuille »).',
    )
    // Look-through, fund life and next steps; a fund presented has no text, « Votre dossier » is off.
    expect(plain(dialog?.textContent)).toContain('les 3 textes que vous n’avez pas modifiés.')
    expect(plain(dialog?.textContent)).toContain(
      'Un dossier déjà partagé avec Camille Vasseur reste tel qu’elle l’a reçu.',
    )
    actions.assemblePack.mockResolvedValue({ ok: true, value: {} })
    await act(async () => {
      const go = [...(dialog?.querySelectorAll('button') ?? [])].find(
        (b) => b.textContent === 'Régénérer',
      )
      go?.click()
    })
    expect(actions.assemblePack).toHaveBeenCalledWith(p.id)
    expect(router.refresh).toHaveBeenCalled()
  })

  it('marks each section after a regeneration, and a kept text whose figures changed', async () => {
    const p = pack({ regenerated: true })
    p.sections[0] = {
      ...(p.sections[0] as PackSection),
      textByHand: true,
      factsChanged: true,
      textFactsOn: '2026-11-25',
    }
    screen(p)
    const badges = [...document.querySelectorAll('.iv-section .iv-badge')].map((b) =>
      b.textContent?.trim(),
    )
    expect(badges).toEqual([
      'Votre texte gardé, à relire',
      'IA Proposé à nouveau',
      'IA Proposé à nouveau',
      'Chiffres relus',
      'Non retenue',
      'IA Proposé à nouveau',
    ])
    await click('Page suivante')
    expect(text()).toContain('Votre texte a été écrit avec les chiffres du 25/11/2026.')
  })

  it('says a regeneration that failed left the pack as it was (v163 state 4)', () => {
    screen(pack({ assembly: 'failed', assemblyFailedAt: '2026-12-02T08:00:00.000Z' }))
    expect(text()).toContain('Le dossier n’a pas pu être régénéré.')
    expect(text()).toContain('Il est resté tel qu’il était, assemblé le 01/12/2026 à 10:15.')
    expect(button('Réessayer')).toBeTruthy()
  })
})

const ANTOINE = '55555555-5555-4555-8555-555555555555'
const CORENTIN = '66666666-6666-4666-8666-666666666666'
const member = (first: string, holderId: string | null, over = {}) => ({
  personId: `p-${first}`,
  name: `${first} Mercadier`,
  firstNames: first,
  lastName: 'Mercadier',
  civility: 'M.',
  holderId,
  companies: [] as string[],
  ...over,
})
const mercadier = (over: Partial<Pack> = {}, name = 'Foyer Mercadier') =>
  show(
    <PackScreen
      target={{
        ...target,
        kind: 'household',
        id: HOUSEHOLD,
        name,
        href: `/clients/foyers/${HOUSEHOLD}`,
        female: false,
      }}
      funds={funds}
      pack={pack({
        for: { kind: 'household', id: HOUSEHOLD, name: 'Foyer Mercadier' },
        validatedAt: '2026-12-01T10:00:00.000Z',
        share: { members: [member('Antoine', ANTOINE), member('Corentin', CORENTIN)] },
        ...over,
      })}
      locale="fr"
    />,
  )
const dialog = () => document.querySelector('[role="dialog"]') as HTMLElement
const inDialog = () => plain(dialog()?.textContent)
const tick = async (label: string) => {
  const input = [...dialog().querySelectorAll('label')]
    .find((l) => l.querySelector('.iv-radiocard__title')?.textContent === label)
    ?.querySelector('input')
  if (!input) throw new Error(`no member « ${label} »`)
  await act(async () => input.click())
  return input
}

describe('PAR-71, a household’s pack shared with the members chosen (v167 11, v169 13 e)', () => {
  it('opens the choice with no one ticked, and shares nothing until someone is (11 a)', async () => {
    mercadier()
    expect(button('Partager dans l’espace du client').getAttribute('aria-haspopup')).toBe('dialog')
    await click('Partager dans l’espace du client')
    expect(inDialog()).toContain('Partager le dossier du foyer Mercadier')
    expect(inDialog()).toContain('Rien n’est partagé tant que vous ne choisissez personne.')
    // The warning changes at each member ticked: a note, not a live status (#764).
    expect(dialog().querySelector('.iv-banner')?.getAttribute('role')).toBe('note')
    expect(inDialog()).toContain('Chaque membre choisi verra tout le dossier,')
    expect(inDialog()).toContain('Cochez au moins un membre pour partager.')
    const inputs = [...dialog().querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
    expect(inputs.map((i) => i.checked)).toEqual([false, false])
    expect(button('Partager').getAttribute('aria-disabled')).toBe('true')
    const why = document.getElementById(button('Partager').getAttribute('aria-describedby') ?? '')
    expect(plain(why?.textContent)).toBe('Cochez au moins un membre pour partager.')
    await click('Partager')
    expect(actions.sharePack).not.toHaveBeenCalled()
  })

  it('names the members chosen and their count, then shares with them only (11 b, state 5)', async () => {
    mercadier()
    actions.sharePack.mockResolvedValue({
      ok: true,
      value: {
        documents: [
          { holderId: ANTOINE, name: 'Antoine Mercadier', documentId: 'd1' },
          { holderId: CORENTIN, name: 'Corentin Mercadier', documentId: 'd2' },
        ],
        review: null,
      },
    })
    await click('Partager dans l’espace du client')
    await tick('Antoine Mercadier')
    expect(inDialog()).toContain('Antoine Mercadier verra tout le dossier,')
    expect(button('Partager avec 1 membre')).toBeTruthy()
    await tick('Corentin Mercadier')
    expect(inDialog()).toContain(
      'Antoine et Corentin Mercadier verront chacun tout le dossier, y compris les parts et les montants de l’autre.',
    )
    await click('Partager avec 2 membres')
    expect(actions.sharePack).toHaveBeenCalledWith(PACK, [ANTOINE, CORENTIN])
    expect(document.querySelector('[role="dialog"]')).toBe(null)
    expect(text()).toContain(
      'Dossier du foyer Mercadier partagé avec Antoine et Corentin Mercadier',
    )
    expect(text()).toContain('Il est rangé dans les documents de chacun, et chacun est prévenu.')
    expect(text()).toContain('Chacun y voit tout le dossier, y compris les chiffres de l’autre.')
    const rows = [...document.querySelectorAll('.iv-kv dt')].map(
      (dt) => `${dt.textContent} | ${plain(dt.nextElementSibling?.textContent)}`,
    )
    expect(rows).toEqual([
      'Pour | Foyer Mercadier : Antoine et Corentin Mercadier',
      'Partagé avec | Antoine Mercadier, Corentin Mercadier',
      'Portefeuille | Par client : Antoine Mercadier en nom propre, Corentin Mercadier en nom propre',
    ])
    expect(button('Retour à la fiche du foyer').getAttribute('href')).toBe(
      `/clients/foyers/${HOUSEHOLD}`,
    )
  })

  it('lists a member who is a client through a company only, never choosable, with why (11 c)', async () => {
    mercadier(
      {
        for: { kind: 'household', id: HOUSEHOLD, name: 'Foyer Santerre' },
        share: {
          members: [
            member('Olivier', ANTOINE, { name: 'Olivier Santerre', lastName: 'Santerre' }),
            member('Anne', null, {
              name: 'Anne Santerre',
              lastName: 'Santerre',
              civility: 'Mme',
              companies: ['Alcyon Invest SAS'],
            }),
          ],
        },
      },
      'Foyer Santerre',
    )
    await click('Partager dans l’espace du client')
    expect(inDialog()).toContain('Partager le dossier du foyer Santerre')
    expect(inDialog()).toContain(
      'Cliente par Alcyon Invest SAS seulement : un dossier de foyer ne va jamais dans les documents d’une société.',
    )
    const anne = await tick('Anne Santerre')
    expect(anne.disabled).toBe(true)
    expect(anne.checked).toBe(false)
    await tick('Olivier Santerre')
    expect(inDialog()).toContain(
      'Olivier Santerre verra tout le dossier, y compris les parts et les montants des autres membres du foyer et de leurs sociétés.',
    )
    expect(button('Partager avec 1 membre').getAttribute('aria-disabled')).toBe(null)
  })

  it('says in the dialog that nothing was shared when the household changed meanwhile (13 e)', async () => {
    mercadier()
    actions.sharePack.mockResolvedValue({
      ok: false,
      refusal: { status: 409, gate: 'needs_regeneration' },
    })
    await click('Partager dans l’espace du client')
    await tick('Antoine Mercadier')
    await click('Partager avec 1 membre')
    expect(router.refresh).toHaveBeenCalled()
    expect(inDialog()).toContain('Rien n’a été partagé.')
    expect(dialog().querySelector('.iv-banner')?.getAttribute('role')).toBe('alert')
    expect(inDialog()).toContain('Vous choisirez ensuite parmi les membres du foyer d’aujourd’hui.')
    // The list and the warning described the household as it was: gone.
    expect(dialog().querySelector('input[type="checkbox"]')).toBe(null)
    expect(inDialog()).not.toContain('verra tout le dossier')
    await click('Régénérer')
    expect(inDialog()).toContain('Régénérer le dossier')
  })

  it('names one member in the feminine when the pack went to her alone', async () => {
    mercadier({
      share: {
        members: [
          member('Lise', ANTOINE, { name: 'Lise Mercadier', civility: 'Mme' }),
          member('Corentin', CORENTIN),
        ],
      },
    })
    actions.sharePack.mockResolvedValue({
      ok: true,
      value: {
        documents: [{ holderId: ANTOINE, name: 'Lise Mercadier', documentId: 'd1' }],
        review: null,
      },
    })
    await click('Partager dans l’espace du client')
    await tick('Lise Mercadier')
    await click('Partager avec 1 membre')
    expect(text()).toContain('Dossier du foyer Mercadier partagé avec Lise Mercadier')
    expect(text()).toContain(
      'Il est rangé dans ses documents, et elle est prévenue. Elle y voit tout le dossier, y compris les chiffres des autres membres du foyer.',
    )
  })

  const THIRD = '77777777-7777-4777-8777-777777777777'
  const three = () =>
    mercadier({
      share: {
        members: [
          member('Antoine', ANTOINE),
          member('Corentin', CORENTIN),
          member('Inès', THIRD, { name: 'Inès Mercadier', civility: 'Mme' }),
        ],
      },
    })
  const sharedOk = () =>
    actions.sharePack.mockResolvedValue({ ok: true, value: { documents: [], review: null } })

  it('says two of three members read the third’s figures too, before and after sharing', async () => {
    three()
    sharedOk()
    await click('Partager dans l’espace du client')
    await tick('Antoine Mercadier')
    await tick('Corentin Mercadier')
    expect(inDialog()).toContain(
      'Antoine et Corentin Mercadier verront chacun tout le dossier, y compris les parts et les montants des autres membres du foyer.',
    )
    await click('Partager avec 2 membres')
    expect(text()).toContain(
      'Chacun y voit tout le dossier, y compris les chiffres des autres membres du foyer.',
    )
    expect(text()).not.toContain('de l’autre')
  })

  it('says each of three members chosen reads the others’ figures', async () => {
    three()
    sharedOk()
    await click('Partager dans l’espace du client')
    for (const name of ['Antoine Mercadier', 'Corentin Mercadier', 'Inès Mercadier'])
      await tick(name)
    expect(inDialog()).toContain('y compris les parts et les montants des autres.')
    await click('Partager avec 3 membres')
    expect(text()).toContain('Chacun y voit tout le dossier, y compris les chiffres des autres.')
  })

  it('names the companies of a member who also holds in their own name', async () => {
    mercadier({
      share: {
        members: [
          member('Antoine', ANTOINE, { companies: ['Morvelane SCI', 'Alcyon Invest SAS'] }),
          member('Corentin', CORENTIN),
        ],
      },
    })
    sharedOk()
    await click('Partager dans l’espace du client')
    // D2 v182 15 d: choosable, its row naming its companies.
    expect(inDialog()).toContain(
      'Antoine MercadierParts à son nom et par Morvelane SCI et Alcyon Invest SAS · le reçoit dans son espace',
    )
    expect(inDialog()).toContain('Corentin MercadierParts à son nom · le reçoit dans son espace')
    await tick('Antoine Mercadier')
    await tick('Corentin Mercadier')
    expect(inDialog()).toContain('des autres membres du foyer et de leurs sociétés.')
    await click('Partager avec 2 membres')
    expect(text()).toContain('des autres membres du foyer et de leurs sociétés.')
    expect(plain(document.querySelector('.iv-kv')?.textContent)).toContain(
      'Antoine Mercadier en nom propre et par Morvelane SCI et Alcyon Invest SAS, Corentin Mercadier en nom propre',
    )
  })

  it('names a household with no name as its reference member’s, « d’ » before a vowel (15 e)', async () => {
    mercadier({}, 'Antoine Mercadier')
    sharedOk()
    await click('Partager dans l’espace du client')
    expect(inDialog()).toContain('Partager le dossier du foyer d’Antoine Mercadier')
    await tick('Antoine Mercadier')
    await click('Partager avec 1 membre')
    expect(text()).toContain('Dossier du foyer d’Antoine Mercadier partagé avec Antoine Mercadier')
    act(() => root?.unmount())
    mercadier({}, 'Thibault Lescure')
    await click('Partager dans l’espace du client')
    expect(inDialog()).toContain('Partager le dossier du foyer de Thibault Lescure')
  })

  it('closes the sharing alone, with why, when no member holds in their own name (15 f)', async () => {
    mercadier(
      {
        share: {
          members: [
            member('Étienne', null, {
              name: 'Étienne Rouvière',
              lastName: 'Rouvière',
              companies: ['Rouvière Participations SAS'],
            }),
          ],
        },
      },
      'Étienne Rouvière',
    )
    const share = button('Partager dans l’espace du client')
    expect(share.getAttribute('aria-disabled')).toBe('true')
    expect(share.hasAttribute('aria-haspopup')).toBe(false)
    const why = document.getElementById(share.getAttribute('aria-describedby') ?? '')
    expect(plain(why?.textContent)).toBe(
      'Personne à qui le partager : aucun membre du foyer ne détient de parts à son nom, et un dossier de foyer ne va jamais dans les documents d’une société. Exportez-le en PDF pour le remettre en rendez-vous.',
    )
    // A no-break space before the colon, as every French text.
    expect(why?.textContent?.includes('partager\u00a0:')).toBe(true)
    await click('Partager dans l’espace du client')
    expect(document.querySelector('[role="dialog"]')).toBe(null)
    expect(actions.sharePack).not.toHaveBeenCalled()
    // « Exporter en PDF » stays.
    expect(button('Exporter en PDF').getAttribute('aria-disabled')).toBe(null)
    act(() => root?.unmount())
    // A member who holds in their own name: no reason, the dialog opens.
    mercadier()
    expect(text()).not.toContain('Personne à qui le partager')
    await click('Partager dans l’espace du client')
    expect(document.querySelector('[role="dialog"]') !== null).toBe(true)
  })

  it('shares a household of one as a client’s pack: no dialog, the client’s words (15 a)', async () => {
    const margaux = member('Margaux', ANTOINE, {
      name: 'Margaux Delorme',
      lastName: 'Delorme',
      civility: 'Mme',
    })
    mercadier({ share: { members: [margaux] } }, 'Margaux Delorme')
    actions.sharePack.mockResolvedValue({
      ok: true,
      value: {
        documents: [{ holderId: ANTOINE, name: 'Margaux Delorme', documentId: 'd1' }],
        review: null,
      },
    })
    expect(button('Partager dans l’espace du client').hasAttribute('aria-haspopup')).toBe(false)
    await click('Partager dans l’espace du client')
    expect(document.querySelector('[role="dialog"]')).toBe(null)
    expect(actions.sharePack).toHaveBeenCalledWith(PACK, [ANTOINE])
    expect(text()).toContain('Dossier partagé avec Margaux Delorme')
    expect(text()).toContain(
      'Il est rangé dans ses documents, et elle est prévenue qu’un nouveau document l’attend. Le partage est inscrit dans son historique, à votre nom.',
    )
    const rows = [...document.querySelectorAll('.iv-kv dt')].map(
      (dt) => `${dt.textContent} | ${plain(dt.nextElementSibling?.textContent)}`,
    )
    expect(rows).toEqual([
      'Pour | Margaux Delorme',
      'Partagé avec | Margaux Delorme',
      'Portefeuille | Margaux Delorme en nom propre',
    ])
    expect(button('Retour à la fiche client').getAttribute('href')).toBe(
      `/clients/foyers/${HOUSEHOLD}`,
    )
    act(() => root?.unmount())
    // Holding through a household company too: the same words, the company in its portfolio.
    mercadier(
      { share: { members: [{ ...margaux, companies: ['Morvelane SCI'] }] } },
      'Margaux Delorme',
    )
    await click('Partager dans l’espace du client')
    expect(document.querySelector('[role="dialog"]')).toBe(null)
    expect(text()).toContain('elle est prévenue qu’un nouveau document l’attend.')
    expect(text()).not.toContain('autres membres')
    expect(plain(document.querySelector('.iv-kv')?.textContent)).toContain(
      'Margaux Delorme en nom propre et par Morvelane SCI',
    )
    act(() => root?.unmount())
  })

  it('confirms the sharing of a household of one with a company she left, naming it (15 h, 15 i)', async () => {
    const margaux = member('Margaux', ANTOINE, {
      name: 'Margaux Delorme',
      lastName: 'Delorme',
      civility: 'Mme',
    })
    mercadier({ share: { members: [margaux], companies: ['Morvelane SCI'] } }, 'Margaux Delorme')
    actions.sharePack.mockResolvedValue({
      ok: true,
      value: {
        documents: [{ holderId: ANTOINE, name: 'Margaux Delorme', documentId: 'd1' }],
        review: null,
      },
    })
    expect(button('Partager dans l’espace du client').getAttribute('aria-haspopup')).toBe('dialog')
    await click('Partager dans l’espace du client')
    expect(actions.sharePack).not.toHaveBeenCalled()
    expect(inDialog()).toContain('Partager le dossier de Margaux Delorme')
    expect(inDialog()).toContain(
      'Le dossier va dans son espace, et elle est prévenue qu’un nouveau document l’attend.',
    )
    expect(inDialog()).toContain(
      'Margaux Delorme verra tout le dossier, y compris les parts et les montants de Morvelane SCI, à laquelle elle n’est plus liée.',
    )
    expect(inDialog()).not.toContain('autres membres')
    expect(dialog().querySelector('input[type="checkbox"]')).toBe(null)
    expect(dialog().querySelector('.iv-banner')?.getAttribute('role')).toBe('note')
    await click('Partager avec Margaux Delorme')
    expect(actions.sharePack).toHaveBeenCalledWith(PACK, [ANTOINE])
    expect(text()).toContain('Dossier partagé avec Margaux Delorme')
    expect(text()).toContain(
      'Il est rangé dans ses documents, et elle est prévenue. Elle y voit tout le dossier, y compris les chiffres de Morvelane SCI. Le partage est inscrit dans son historique, à votre nom.',
    )
    const rows = [...document.querySelectorAll('.iv-kv dt')].map(
      (dt) => `${dt.textContent} | ${plain(dt.nextElementSibling?.textContent)}`,
    )
    expect(rows).toEqual([
      'Pour | Margaux Delorme',
      'Partagé avec | Margaux Delorme',
      'Portefeuille | Margaux Delorme en nom propre, et Morvelane SCI, société du foyer',
    ])
    expect(button('Retour à la fiche client')).toBeTruthy()
    act(() => root?.unmount())
    // Two companies, one of them before a vowel; a man.
    mercadier(
      {
        share: {
          members: [member('Antoine', ANTOINE)],
          companies: ['Morvelane SCI', 'Alcyon Invest SAS'],
        },
      },
      'Antoine Mercadier',
    )
    await click('Partager dans l’espace du client')
    expect(inDialog()).toContain('Partager le dossier d’Antoine Mercadier')
    expect(inDialog()).toContain(
      'y compris les parts et les montants de Morvelane SCI et d’Alcyon Invest SAS, auxquelles il n’est plus lié.',
    )
    await click('Partager avec Antoine Mercadier')
    expect(plain(document.querySelectorAll('.iv-kv dd')[2]?.textContent)).toBe(
      'Antoine Mercadier en nom propre, et Morvelane SCI et Alcyon Invest SAS, sociétés du foyer',
    )
    act(() => root?.unmount())
    // The household changed meanwhile (13 e): nothing was shared, said in the dialog.
    mercadier({ share: { members: [margaux], companies: ['Morvelane SCI'] } }, 'Margaux Delorme')
    actions.sharePack.mockResolvedValue({
      ok: false,
      refusal: { status: 409, gate: 'needs_regeneration' },
    })
    await click('Partager dans l’espace du client')
    await click('Partager avec Margaux Delorme')
    expect(inDialog()).toContain('Rien n’a été partagé.')
    expect(dialog().querySelector('.iv-banner')?.getAttribute('role')).toBe('alert')
    expect(inDialog()).not.toContain('verra tout le dossier')
  })

  it('names the companies the pack reads even when no member is linked to them', async () => {
    mercadier({
      share: {
        members: [member('Antoine', ANTOINE), member('Corentin', CORENTIN)],
        companies: ['Morvelane SCI'],
      },
    })
    sharedOk()
    await click('Partager dans l’espace du client')
    await tick('Antoine Mercadier')
    await tick('Corentin Mercadier')
    expect(inDialog()).toContain('des autres membres du foyer et de leurs sociétés.')
    await click('Partager avec 2 membres')
    expect(text()).toContain('des autres membres du foyer et de leurs sociétés.')
  })

  it('opens again with no one ticked after a sharing that failed, and shows the sharing running', async () => {
    mercadier()
    let answer: (value: unknown) => void = () => undefined
    actions.sharePack.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    await click('Partager dans l’espace du client')
    await tick('Antoine Mercadier')
    await click('Partager avec 1 membre')
    expect(button('Partager avec 1 membre').getAttribute('aria-busy')).toBe('true')
    await act(async () => answer({ ok: false, refusal: { status: 500 } }))
    expect(document.querySelector('[role="dialog"]')).toBe(null)
    await click('Partager dans l’espace du client')
    const inputs = [...dialog().querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
    expect(inputs.map((i) => i.checked)).toEqual([false, false])
  })
})

describe('« Date du rendez-vous » (D2 v182 `PAR-71-date-partage`, 14 a, 14 b, 14 e)', () => {
  const dateInput = () => {
    const field = [...document.querySelectorAll('.iv-field')].find((f) =>
      plain(f.textContent).startsWith('Date du rendez-vous (facultatif)'),
    )
    const input = field?.querySelector('input')
    if (!field || !input) throw new Error('no « Date du rendez-vous »')
    return { field, input }
  }
  const leave = async (input: HTMLInputElement) => {
    await act(async () => {
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
  }

  it('is empty before the review, says what it will be, and is saved alone when left', async () => {
    screen(pack())
    const { field, input } = dateInput()
    expect(input.value).toBe('')
    expect(plain(field.textContent)).toContain(
      'Laissée vide, ce sera le jour où vous cochez « J’ai relu ce document ». Elle date la revue annuelle et la couverture du dossier.',
    )
    // Under « Objet du rendez-vous », before « Fonds à présenter ».
    const labels = [...document.querySelectorAll('.iv-field__label')].map((l) =>
      plain(l.textContent),
    )
    const at = (start: string) => labels.findIndex((l) => l.startsWith(start))
    expect(at('Objet du rendez-vous') < at('Date du rendez-vous')).toBe(true)
    expect(at('Date du rendez-vous') < at('Fonds à présenter')).toBe(true)
    // Left empty: nothing to save.
    await leave(input)
    expect(actions.changeMeetingDate).not.toHaveBeenCalled()
    actions.changeMeetingDate.mockResolvedValue({ ok: true, value: { id: PACK, reviewOn: null } })
    typeIn(input, '20/11/2026')
    await leave(input)
    expect(actions.changeMeetingDate).toHaveBeenCalledWith(PACK, '2026-11-20')
    // No regeneration asked, no other write.
    expect(actions.changeMeeting).not.toHaveBeenCalled()
    expect(actions.editPack).not.toHaveBeenCalled()
    expect(router.refresh).toHaveBeenCalled()
  })

  it('refuses a day after today under the field, and what is not a day before asking', async () => {
    screen(pack({ validatedAt: '2026-12-01T10:00:00.000Z', meetingOn: '2026-12-01' }))
    const { input } = dateInput()
    expect(input.value).toBe('01/12/2026')
    typeIn(input, '31/11/2026')
    await leave(input)
    expect(actions.changeMeetingDate).not.toHaveBeenCalled()
    expect(plain(dateInput().field.textContent)).toContain(
      'Saisissez une date au format JJ/MM/AAAA.',
    )
    actions.changeMeetingDate.mockResolvedValue({
      ok: false,
      refusal: { status: 400, error: 'invalid', fields: { meetingOn: 'future' } },
    })
    typeIn(input, '05/01/2027')
    await leave(input)
    expect(actions.changeMeetingDate).toHaveBeenCalledWith(PACK, '2027-01-05')
    expect(plain(dateInput().field.textContent)).toContain(
      'Le rendez-vous ne peut pas être daté après aujourd’hui. Revenez changer la date une fois le rendez-vous passé.',
    )
    expect(dateInput().field.classList.contains('iv-field--error')).toBe(true)
  })

  it('says the day of the review once read, then whether the annual review follows it', async () => {
    screen(pack({ validatedAt: '2026-11-25T10:00:00.000Z', meetingOn: '2026-11-25' }))
    expect(plain(dateInput().field.textContent)).toContain(
      'Le jour de votre relecture. Changez-la si le rendez-vous a lieu un autre jour.',
    )
    act(() => root?.unmount())
    screen(
      pack({
        validatedAt: '2026-11-25T10:00:00.000Z',
        meetingOn: '2026-11-27',
        review: { on: '2026-11-27', follows: true },
      }),
    )
    expect(plain(dateInput().field.textContent)).toContain(
      'Le rendez-vous a eu lieu le 27/11/2026. La revue annuelle de Camille Vasseur suit cette date.',
    )
    act(() => root?.unmount())
    screen(
      pack({
        validatedAt: '2026-11-25T10:00:00.000Z',
        meetingOn: '2026-11-27',
        review: { on: '2026-12-01', follows: false },
      }),
    )
    expect(plain(dateInput().field.textContent)).toContain(
      'La revue annuelle de Camille Vasseur a sa propre date, modifiée dans sa fiche.',
    )
  })

  it('says the date of a read pack dated another day, with no review yet (D2 v190 14 h)', async () => {
    screen(pack({ validatedAt: '2026-11-25T10:00:00.000Z', meetingOn: '2026-11-20' }))
    expect(plain(dateInput().field.textContent)).toContain(
      'Le rendez-vous a eu lieu le 20/11/2026. La revue annuelle, si vous l’enregistrez, et la couverture du dossier prendront cette date.',
    )
  })

  it('keeps a day of another year under the field while the review follows (D2 v190 14 g)', async () => {
    screen(
      pack({
        validatedAt: '2026-12-02T10:00:00.000Z',
        meetingOn: '2026-12-02',
        review: { on: '2026-12-02', follows: true },
      }),
    )
    actions.changeMeetingDate.mockResolvedValue({
      ok: false,
      refusal: { status: 409, error: 'review_other_year' },
    })
    const { input } = dateInput()
    typeIn(input, '05/01/2027')
    await leave(input)
    expect(actions.changeMeetingDate).toHaveBeenCalledWith(PACK, '2027-01-05')
    expect(dateInput().input.value).toBe('05/01/2027')
    expect(plain(dateInput().field.textContent)).toContain(
      'La revue annuelle 2026 de Camille Vasseur suit cette date et reste en 2026. Choisissez un jour de 2026, ou modifiez d’abord la revue dans sa fiche.',
    )
    expect(dateInput().field.classList.contains('iv-field--error')).toBe(true)
    const link = dateInput().field.querySelector('a')
    expect(link?.textContent).toBe('sa fiche')
    expect(link?.getAttribute('href')).toBe('/clients/399f1abb-bedd-505b-945c-34c6b6477136')
    expect(text().includes('n’a pas pu être enregistrée')).toBe(false)
  })

  it('says where the annual review moved when the date changes (14 e)', async () => {
    screen(
      pack({
        validatedAt: '2026-11-25T10:00:00.000Z',
        meetingOn: '2026-11-25',
        review: { on: '2026-11-25', follows: true },
      }),
    )
    actions.changeMeetingDate.mockResolvedValue({
      ok: true,
      value: { id: PACK, reviewOn: '2026-11-27' },
    })
    const { input } = dateInput()
    typeIn(input, '27/11/2026')
    await leave(input)
    expect(text()).toContain(
      'Date changée. La revue annuelle de Camille Vasseur est au 27/11/2026.',
    )
    expect(document.querySelector('.iv-toast') !== null).toBe(true)
  })
})
