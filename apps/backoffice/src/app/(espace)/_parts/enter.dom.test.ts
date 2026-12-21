// @vitest-environment happy-dom
import { type MessageKey, t } from '@1vest/i18n'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}))

const actions = vi.hoisted(() => ({
  enterAction: vi.fn(),
  fileReceived: vi.fn(),
  prepareReceived: vi.fn(),
  readReceived: vi.fn(),
  removeReceived: vi.fn(),
}))
vi.mock('../enter-actions', () => actions)
const upload = vi.hoisted(() => ({
  // The signal of each upload, for a test that stops one on its way.
  signals: [] as AbortSignal[],
  hold: null as null | Promise<unknown>,
}))
vi.mock('@1vest/portal/upload', () => ({
  sendToCore: async (file: File, ...rest: unknown[]) => {
    const opts = rest[3] as { signal?: AbortSignal } | undefined
    if (opts?.signal) upload.signals.push(opts.signal)
    if (upload.hold) {
      await upload.hold
      return { error: 'cancelled' }
    }
    return { key: 'k1', mimeType: file.type, title: file.name }
  },
}))

const { EnterDialog } = await import('./enter')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const pair = (a: string, b: string) => ({ email: a, post: b })
/** The catalogue's French, its values filled; the others' braces kept for the dialog. */
const fr = (key: string, values: Record<string, string> = {}) =>
  t(key as MessageKey, 'fr').replace(/\{\{(\w+)\}\}/g, (all, k: string) => values[k] ?? all)
const name = { name: 'Mathilde Aubrac' }
const PROOFS = [
  'energy_bill',
  'water_bill',
  'internet_or_landline_bill',
  'tax_notice',
  'home_insurance',
] as const
const by = <T extends string>(key: string, of: readonly T[]) =>
  Object.fromEntries(of.map((k) => [k, fr(`${key}.${k}`)])) as Record<T, string>
const NOUNS = ['bill', 'notice', 'certificate'] as const
const words = {
  tax: {
    ranks: ['Premier pays', 'Deuxième pays', 'Troisième pays', 'Quatrième pays', 'Cinquième pays'],
    remove: 'Retirer ce pays',
    country: 'Pays',
    tin: 'Numéro fiscal',
    has: 'Avec un numéro',
    none: 'Sans numéro',
    tinIn: 'Numéro fiscal {{in}}',
    tinFrance: '13-CHIFFRES',
    reason: 'Raison',
    reasons: { not_issued: 'NON-DELIVRE', not_yet_received: 'PAS-RECU', other: 'AUTRE-RAISON' },
    detail: 'Précisez la raison',
    add: 'Ajouter un autre pays',
    count: '{{count}} sur 5.',
    elsewhere: '{{country}} n’est pas le pays de son adresse fiscale',
    elsewherePlural: '{{country}} ne sont pas le pays de son adresse fiscale',
    elsewhereText: 'Son adresse fiscale est {{here}}; {{there}}.',
  },
  identity: {
    type: 'Type de pièce',
    types: {
      identity_card: 'Carte d’identité',
      passport: 'Passeport',
      residence_permit: 'Titre de séjour',
    },
    number: 'Numéro',
    issuingCountry: 'Pays de délivrance',
    issuedOn: 'Délivrée le',
    expiresOn: 'Valable jusqu’au',
    dayPlaceholder: 'jj/mm/aaaa',
    civility: 'Civilité',
    civilities: { Mme: 'Madame', 'M.': 'Monsieur' },
    lastName: 'Nom',
    birthName: 'Nom de naissance',
    firstNames: 'Prénoms',
    firstNamesHelp: 'Dans l’ordre.',
    birthDate: 'Date de naissance',
    nationality: 'Nationalité',
    other: 'A-t-elle une autre nationalité ?',
    yes: 'Oui',
    no: 'Non',
    nationality2: 'Deuxième nationalité',
  },
  bank: { iban: 'IBAN', bic: 'BIC', accountHolder: 'Titulaire', joint: 'Compte joint' },
  filedSides: { one: 'PAGE-DEPOSEE', two: 'RECTO-VERSO-DEPOSE' },
  phone: 'Téléphone mobile',
  profession: 'Profession',
  sector: 'Secteur',
  company: 'Entreprise',
  other: 'Précisez',
  title: 'Saisir pour le compte de',
  lead: 'Souscription SOUS-1, Jeanne Laborderie.',
  what: 'Ce que vous saisissez',
  whatHelp: 'Tout le dossier.',
  source: 'Source',
  sources: { email: 'E-mail', post: 'Courrier', phone: 'Téléphone' },
  callee: 'Au téléphone avec',
  callees: { client: 'Jeanne Laborderie', adviser: 'Benoît Lormel, son conseiller' },
  calledOn: 'Appel du',
  calledAt: 'À',
  calledAtPlaceholder: 'hh:mm',
  call: 'SANS-PIECE',
  drop: pair('Déposez l’e-mail reçu ici', 'Déposez le courrier reçu ici'),
  over: 'Déposez',
  hint: pair('PDF', 'PDF'),
  read: {
    both: 'LU-DEUX',
    address: 'LU-ADRESSE',
    date: 'LU-DATE',
    ...by('bo.enter.file.read', ['both.proof', 'address.proof', 'date.proof', 'proof'] as const),
  },
  contents: {
    many: fr('bo.enter.file.contents'),
    one: fr('bo.enter.file.contents.one'),
    none: fr('bo.enter.file.contents.none'),
  },
  parts: by('bo.enter.file.part', [
    'letter',
    'invoice',
    'tax_notice',
    'identity',
    'rib',
    'other',
  ] as const),
  proof: {
    legend: fr('bo.enter.proof.legend'),
    type: fr('bo.enter.proof.type'),
    types: PROOFS.map((value) => ({ value, label: fr(`inv.file.contact.proof.${value}`) })),
    typeChoose: fr('bo.enter.proof.type.choose'),
    typeHelp: fr('bo.enter.proof.type.help', { months: '3' }),
    date: fr('bo.enter.proof.date'),
    datePlaceholder: 'jj/mm/aaaa',
    ages: {
      fresh: fr('bo.enter.proof.date.valid'),
      old: fr('bo.enter.proof.date.old'),
      any: fr('bo.enter.proof.date.any'),
    },
    old: fr('bo.enter.proof.old.control', name),
    notes: {
      matches: fr('bo.enter.proof.matches'),
      none: fr('bo.enter.proof.none'),
      'name.false': fr('bo.enter.proof.name.false.f'),
      'address.false': fr('bo.enter.proof.address.false'),
      'name.only': fr('bo.enter.proof.name.only.f'),
      'address.only': fr('bo.enter.proof.address.only'),
      'name.unknown': fr('bo.enter.proof.name.unknown'),
      'address.unknown': fr('bo.enter.proof.address.unknown'),
      nameRead: fr('bo.enter.proof.name.false.read.f'),
      addressRead: fr('bo.enter.proof.address.false.read'),
    },
    of: by('bo.enter.proof.of', NOUNS),
    on: by('bo.enter.proof.on', NOUNS),
    read: {
      sentence: fr('bo.enter.read.proof'),
      types: by('bo.enter.read.proof', PROOFS),
      on: fr('bo.enter.read.proof.on'),
      name: fr('bo.enter.read.proof.name', name),
      nameRead: fr('bo.enter.read.proof.name'),
      nameOther: fr('bo.enter.read.proof.name.other'),
      here: fr('bo.enter.read.proof.here'),
      hereRead: fr('bo.enter.read.proof.here.read'),
      hereOther: fr('bo.enter.read.proof.here.other'),
    },
    months: { bills: 3, homeInsurance: 12 },
    today: '2026-11-30',
  },
  filed: 'DEPOSE-PAR-VOUS',
  filing: 'DEPOT-EN-COURS',
  view: 'Voir',
  fileError: { daily_cap: 'CAP', content: 'CONTENU', failed: 'ECHEC', removed: 'RETRAIT' },
  readTitle: {
    ...pair('Lu dans l’e-mail', 'Lu dans le courrier'),
    piece: 'Lu sur la pièce',
    front: 'Lu sur le recto',
    back: 'Lu sur le verso',
    rib: 'Lu sur le RIB',
    notice: 'Lu sur l’avis d’imposition',
  },
  readN: { one: '1 information lue', many: '{{n}} informations lues' },
  readSides: '{{sides}}, {{read}}',
  sides: {
    one: 'Page d’identité',
    two: 'Recto et verso',
    front: 'Recto seulement',
    back: 'Verso seulement',
  },
  side: {
    missing: {
      'back.identity_card': 'Le verso de la carte manque',
      'front.identity_card': 'Le recto de la carte manque',
    },
    text: { 'back.identity_card': 'Déposez le verso, ou demandez-le à Mathilde Aubrac' },
    ask: { href: '/souscriptions/s1/demande', label: 'Ouvrir une demande' },
    colon: ' : ',
    stop: '.',
    drop: { front: 'Déposez le recto ici', back: 'Déposez le verso ici' },
    hint: 'Il rejoint la même pièce.',
    pending: { front: 'Au recto, pas encore reçu.', back: 'Au verso, pas encore reçu.' },
    why: { 'back.identity_card': 'Il manque le verso de la carte.' },
    face: { front: 'Recto', back: 'Verso' },
    filed: { front: 'Recto. Déposé par vous', back: 'Verso. Déposé par vous' },
    unread: {
      front: { number: 'Au recto : saisissez-le.', issuedOn: 'Au recto : saisissez-la.' },
      back: { number: 'Au verso : saisissez-le.', issuedOn: 'Au verso : saisissez-la.' },
    },
    again: {
      front: 'Ce fichier montre encore le verso : déposez le recto.',
      back: 'Ce fichier montre encore le recto : déposez le verso.',
    },
  },
  reads: {
    means: {
      incomeBand: 'revenus du foyer {{band}}',
      netWealthBand: 'patrimoine net {{band}}',
      financialAssetsBand: 'dont placements financiers {{band}}',
      debtServiceBand: 'remboursements d’emprunts {{band}}',
    },
    debtNone: 'aucun emprunt',
    quote: '« {{quote}} »',
    tax: 'résidence fiscale {{in}}, numéro fiscal {{tin}}',
    taxNoTin: 'résidence fiscale {{in}}',
    taxNotice: 'Avis de {{notice}} sur les revenus de {{income}}.',
    idPiece: '{{type}} n° {{number}}',
    idIssued: { f: 'délivrée par {{by}}', m: 'délivré par {{by}}' },
    idOn: 'le {{date}}',
    idIssuedOn: { f: 'délivrée le {{date}}', m: 'délivré le {{date}}' },
    idExpires: 'valable jusqu’au {{date}}',
    idOther: {
      front: {
        number: 'Numéro : au recto',
        issuedOn: 'Date de délivrance : au recto',
        expiresOn: 'Date d’expiration : au recto',
      },
      back: {
        number: 'Numéro : au verso',
        issuedOn: 'Date de délivrance : au verso',
        expiresOn: 'Date d’expiration : au verso',
      },
    },
    idBorn: { f: 'née le {{date}}', m: 'né le {{date}}' },
    idAt: 'à {{place}}',
    idNationality: 'de nationalité {{nationality}}',
    iban: 'IBAN {{iban}}',
    bic: 'BIC {{bic}}',
    holder: 'au nom de {{holder}}',
    sent: 'Envoyé le {{date}}.',
    sentAt: 'Envoyé le {{date}} à {{time}}.',
    dated: 'Daté du {{date}}.',
  },
  readAddress: 'Nouvelle adresse : {{address}}.',
  readSent: pair('Envoyé le {{date}}.', 'Daté du {{date}}.'),
  readSource: 'Repris ci-dessous.',
  empty: 'RIEN-LU',
  emptyText: 'Le document est gardé.',
  unavailable: 'INDISPONIBLE',
  unavailableText: 'Le document est gardé.',
  line1: 'Adresse',
  line1Placeholder: 'Numéro et voie',
  line2: 'Complément d’adresse',
  line2Placeholder: 'Bâtiment',
  postalCode: 'Code postal',
  city: 'Ville',
  country: 'Pays',
  help: { drop: 'AIDE-DEPOT', reading: 'AIDE-LECTURE', hand: 'AIDE-MAIN', call: 'AIDE-APPEL' },
  received: 'Reçu le',
  receivedPlaceholder: 'jj/mm/aaaa',
  reason: 'Motif',
  reasonHelp: 'Obligatoire.',
  why: 'POURQUOI-BLOQUE',
  whyPiece: 'PIECE-OBLIGATOIRE',
  submit: 'Enregistrer la saisie',
  close: 'Fermer',
}
const blank = { start: {}, origins: [] as string[] }
const entries = [
  {
    ...blank,
    key: 'residence',
    form: 'address' as const,
    label: 'Adresse de résidence',
    legend: 'Nouvelle adresse de résidence',
    today: 'Adresse du dossier aujourd’hui : 21 quai Pierre Scize, 69009 Lyon, France.',
    read: true,
    note: 'NOTE-RESIDENCE',
    proof: {
      today: fr('bo.enter.proof.today', { line1: '21 quai Pierre Scize' }),
      note: 'NOTE-RESIDENCE-JUSTIFICATIF',
    },
  },
  {
    ...blank,
    key: 'tax_address',
    form: 'address' as const,
    label: 'Adresse fiscale',
    legend: 'Nouvelle adresse fiscale',
    today: 'Adresse fiscale : la même.',
    read: false,
    note: 'NOTE-FISCALE',
  },
  {
    ...blank,
    key: 'phone',
    form: 'phone' as const,
    label: 'Téléphone mobile',
    legend: 'Téléphone mobile',
    today: 'AUJOURDHUI-MOBILE',
    read: false,
    note: 'NOTE-MOBILE',
    hint: 'INDICE-MOBILE',
  },
  {
    key: 'work',
    form: 'work' as const,
    label: 'Situation professionnelle',
    legend: 'Situation professionnelle',
    today: 'AUJOURDHUI-SITUATION',
    read: true,
    note: 'NOTE-SITUATION',
    start: { professionalStatus: 'employee', profession: 'Pharmacienne', sector: 'naf_q' },
    origins: [],
    hint: 'INDICE-SITUATION',
  },
  {
    key: 'means',
    form: 'means' as const,
    label: 'Revenus et patrimoine',
    legend: 'Revenus et patrimoine',
    today: '',
    read: true,
    note: 'NOTE-REVENUS',
    // The income band as the file holds it; the wealth band already changed from it.
    start: { incomeBand: '100k_to_150k', netWealthBand: '300k_to_1m' },
    origins: [],
    bandsToday: {
      incomeBand: { code: '100k_to_150k', other: 'AUJOURDHUI-AUTRE', same: 'AUJOURDHUI-INCHANGE' },
      netWealthBand: { code: '1m_to_3m', other: 'AUJOURDHUI-AVANT', same: 'AUJOURDHUI-PAREIL' },
    },
  },
  {
    ...blank,
    key: 'tax',
    form: 'tax' as const,
    label: 'Résidence fiscale et numéro fiscal',
    legend: 'Résidence fiscale',
    today: 'AUJOURDHUI-FISCAL',
    read: true,
    note: 'NOTE-FISCAL',
    hint: 'INDICE-FISCAL',
    residences: [
      { country: 'FR', mode: 'none' as const, tin: '', reason: 'not_yet_received', other: '' },
      { country: 'BE', mode: 'none' as const, tin: '', reason: 'other', other: 'Égaré.' },
    ],
    taxCountry: 'FR',
  },
  {
    key: 'origin',
    form: 'origin' as const,
    label: 'Origine du patrimoine',
    legend: 'D’où vient son patrimoine ?',
    today: 'AUJOURDHUI-ORIGINE',
    read: true,
    note: 'NOTE-ORIGINE',
    start: {},
    origins: ['savings'],
  },
  {
    ...blank,
    key: 'identity',
    form: 'identity' as const,
    label: 'Identité et pièce d’identité',
    legend: 'Nouvelle pièce d’identité',
    today: 'AUJOURDHUI-PIECE',
    read: true,
    note: 'NOTE-IDENTITE',
    identity: {
      type: '',
      number: '',
      issuingCountry: '',
      issuedOn: '',
      expiresOn: '',
      civility: 'Mme',
      lastName: 'Laborderie',
      birthName: 'Laborderie',
      firstNames: 'Jeanne',
      birthDate: '03/06/1981',
      birthCountry: 'FR',
      birthCommune: '69123',
      birthPlace: 'Lyon',
      nationality: 'FR',
      other: 'yes',
      nationality2: 'BE',
    },
    person: { same: 'PERSONNE-INCHANGEE', other: 'PERSONNE-AVANT' },
    third: 'TROISIEME-GARDEE',
  },
  {
    ...blank,
    key: 'bank',
    form: 'bank' as const,
    label: 'Coordonnées bancaires',
    legend: 'Nouveau compte',
    today: 'AUJOURDHUI-COMPTE',
    read: true,
    note: 'NOTE-BANQUE',
    hint: 'INDICE-BANQUE',
  },
  {
    ...blank,
    key: 'piece',
    form: 'none' as const,
    label: 'Une pièce reçue, sans champ',
    legend: '',
    today: '',
    read: false,
    note: fr('bo.enter.note.piece.f'),
    hint: fr('bo.enter.piece.hint.f', name),
    piece: {
      names: ['Mathilde Aubrac', 'Aubrac', 'Mathilde'],
      label: fr('bo.enter.piece.title'),
      help: fr('bo.enter.piece.title.help.f'),
      titled: fr('bo.enter.piece.titled'),
      submit: fr('bo.enter.piece.submit'),
      filed: { one: fr('bo.enter.piece.filed.one'), many: fr('bo.enter.piece.filed.many') },
    },
  },
]
const option = (value: string) => ({ value, label: value.toUpperCase() })
const choices = {
  statuses: ['employee', 'executive', 'retired', 'student'].map(option),
  sectors: ['naf_q', 'naf_k'].map(option),
  bands: [
    { field: 'incomeBand', label: 'Revenus', options: ['50k_to_100k', '100k_to_150k'].map(option) },
    {
      field: 'netWealthBand',
      label: 'Patrimoine',
      options: ['300k_to_1m', '1m_to_3m'].map(option),
    },
  ],
  origins: ['savings', 'inheritance_or_gift', 'other'].map(option),
  noSector: ['not_working', 'student'],
}
const address = {
  line1: '8 rue des Tanneurs',
  line2: null,
  postalCode: '69005',
  city: 'Lyon',
  country: 'FR',
}
const reading = { documentId: 'd1', receivedAt: null, sentOn: '2026-11-12', address, read: 5 }

let root: ReturnType<typeof createRoot> | null = null
beforeEach(() => {
  for (const f of Object.values(actions)) f.mockReset()
  upload.signals.length = 0
  upload.hold = null
  actions.fileReceived.mockResolvedValue({ documentId: 'd1' })
  actions.removeReceived.mockResolvedValue({ ok: true })
  // Every entry but the mobile is read (D3 v137); a test that reads something says what.
  actions.readReceived.mockResolvedValue({ state: 'empty' })
})
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

async function open(over: Partial<typeof words> = {}, locale: 'fr' | 'en' = 'fr') {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => {
    root?.render(
      h(EnterDialog, {
        subscription: 's1',
        close: '/souscriptions/s1?onglet=controle',
        entries,
        first: 'residence',
        countries: [
          { value: 'FR', label: 'France' },
          { value: 'BE', label: 'Belgique' },
          { value: 'PT', label: 'Portugal' },
        ],
        nationalities: [
          { value: 'FR', label: 'Française' },
          { value: 'BE', label: 'Belge' },
        ],
        choices,
        words: { ...words, ...over },
        max: 1000,
        locale,
      }),
    )
  })
  await act(async () => {})
}

const field = (name: string) =>
  document.querySelector(`#bo21-saisir [name="${name}"]`) as HTMLInputElement
const submit = () =>
  [...document.querySelectorAll('button')].find(
    (b) => b.textContent === 'Enregistrer la saisie',
  ) as HTMLButtonElement
const text = () => document.body.textContent ?? ''
/** The proof's kind, picked in the kit's list as a person does. */
async function proofKind(label: string) {
  const box = field('proofType').closest('.iv-field') ?? field('proofType').parentElement
  await act(async () => box?.querySelector<HTMLElement>('[role="combobox"]')?.click())
  const option = [...document.querySelectorAll('#bo21-saisir [role="option"]')].find(
    (o) => o.textContent === label,
  ) as HTMLElement
  await act(async () => option.click())
}
const proofBox = () =>
  [...document.querySelectorAll('#bo21-saisir fieldset')].find(
    (f) => f.querySelector('legend')?.textContent === 'Justificatif de domicile',
  )

async function drop() {
  const input = document.querySelector('#bo21-saisir input[type="file"]') as HTMLInputElement
  const file = new File(['%PDF'], 'email.pdf', { type: 'application/pdf' })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await act(async () => {})
}

/** Chooses an entry in « Ce que vous saisissez ». */
async function choose(key: string) {
  const select = document.querySelector('#bo21-saisir select[name="entry"]') as HTMLSelectElement
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(select, key)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

/** The piece's type, a combobox: typed, then its option pressed, as a person does. */
async function pickType(label: string) {
  const input = field('id.type').parentElement?.querySelector(
    '[role="combobox"]',
  ) as HTMLInputElement
  await type(input, label)
  const option = [...document.querySelectorAll('#bo21-saisir [role="option"]')].find(
    (o) => o.textContent === label,
  )
  await act(async () => {
    option?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
  })
}

/** Types in a controlled field as a person does: React reads the native value setter. */
async function type(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = Object.getPrototypeOf(element)
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('« Saisir pour le compte de » (D3 v127)', () => {
  it('holds the save until the piece is filed, then fills the empty fields from its reading', async () => {
    actions.readReceived.mockResolvedValue({ state: 'read', reading })
    await open()
    expect(submit().getAttribute('aria-disabled')).toBe('true')
    expect(text().includes('POURQUOI-BLOQUE')).toBe(true)
    expect(text().includes('AIDE-DEPOT')).toBe(true)
    await drop()
    expect(actions.fileReceived).toHaveBeenCalledWith('s1', {
      key: 'k1',
      mimeType: 'application/pdf',
      title: 'email.pdf',
      source: 'email',
    })
    expect(actions.readReceived).toHaveBeenCalledWith('s1', 'd1')
    expect(submit().getAttribute('aria-disabled')).toBe(null)
    expect(text().includes('POURQUOI-BLOQUE')).toBe(false)
    expect(field('documentId').value).toBe('d1')
    expect([field('line1').value, field('postalCode').value, field('city').value]).toEqual([
      '8 rue des Tanneurs',
      '69005',
      'Lyon',
    ])
    expect(field('country').value).toBe('FR')
    expect(field('received').value).toBe('12/11/2026')
    expect(text().includes('LU-DEUX')).toBe(true)
    expect(
      text().includes(
        'Nouvelle adresse : 8 rue des Tanneurs, 69005 Lyon, France. Envoyé le 12/11/2026.',
      ),
    ).toBe(true)
  })

  it('keeps what was typed while the reading ran, and lets the entry be saved meanwhile', async () => {
    let answer: (value: unknown) => void = () => {}
    actions.readReceived.mockReturnValue(new Promise((done) => (answer = done)))
    await open()
    await drop()
    // Filed, read: the save is offered while the reading runs.
    expect(text().includes('AIDE-LECTURE')).toBe(true)
    expect(submit().getAttribute('aria-disabled')).toBe(null)
    await type(field('city'), 'Villeurbanne')
    await act(async () => answer({ state: 'read', reading }))
    await act(async () => {})
    expect([field('line1').value, field('city').value]).toEqual([
      '8 rue des Tanneurs',
      'Villeurbanne',
    ])
  })

  it('fills only the entry the piece was read for, if the person changed it meanwhile', async () => {
    let answer: (value: unknown) => void = () => {}
    actions.readReceived.mockReturnValue(new Promise((done) => (answer = done)))
    await open()
    await drop()
    const select = document.querySelector('#bo21-saisir select[name="entry"]') as HTMLSelectElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(
        select,
        'tax_address',
      )
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(async () => answer({ state: 'read', reading }))
    await act(async () => {})
    expect([field('line1').value, text().includes('Lu dans l’e-mail')]).toEqual(['', false])
    // The note is the entry's: a tax address asks no proof of address (D3 v130).
    expect([text().includes('NOTE-FISCALE'), text().includes('NOTE-RESIDENCE')]).toEqual([
      true,
      false,
    ])
  })

  it('says a reading that read nothing, or none, and the fields are typed by hand', async () => {
    actions.readReceived.mockResolvedValue({ state: 'empty' })
    await open()
    await drop()
    expect([text().includes('RIEN-LU'), text().includes('AIDE-MAIN')]).toEqual([true, true])
    expect(text().includes('DEPOSE-PAR-VOUS')).toBe(true)
    act(() => root?.unmount())
    document.body.innerHTML = ''
    actions.readReceived.mockResolvedValue({ state: 'unavailable' })
    await open()
    await drop()
    expect([text().includes('INDISPONIBLE'), text().includes('RIEN-LU')]).toEqual([true, false])
  })

  it('takes the piece off, and the save is held again', async () => {
    actions.readReceived.mockResolvedValue({ state: 'read', reading })
    await open()
    await drop()
    const remove = document.querySelector(
      'button[aria-label="Retirer le document"]',
    ) as HTMLButtonElement
    await act(async () => remove.click())
    await act(async () => {})
    expect(actions.removeReceived).toHaveBeenCalledWith('s1', 'd1')
    expect(submit().getAttribute('aria-disabled')).toBe('true')
    // What the reading filled stays, for the next piece.
    expect(field('line1').value).toBe('8 rue des Tanneurs')
  })

  it('says a piece core would not remove, and keeps it', async () => {
    actions.readReceived.mockResolvedValue({ state: 'empty' })
    actions.removeReceived.mockResolvedValue({ ok: false })
    await open()
    await drop()
    // Filed and not read: no tick, « Voir » opens it, and the source stays the piece's.
    const row = document.querySelector('.iv-file') as HTMLElement
    expect([
      row.classList.contains('iv-file--ok'),
      row.querySelector('a')?.getAttribute('href'),
      document.querySelector('.iv-segmented')?.getAttribute('aria-disabled'),
    ]).toEqual([false, '/piece/d1', 'true'])
    const remove = document.querySelector(
      'button[aria-label="Retirer le document"]',
    ) as HTMLButtonElement
    await act(async () => remove.click())
    await act(async () => {})
    expect([text().includes('RETRAIT'), field('documentId').value]).toEqual([true, 'd1'])
  })

  it('opens each set of answers on the file’s, and posts the entry’s fields', async () => {
    actions.readReceived.mockResolvedValue({ state: 'empty' })
    actions.enterAction.mockResolvedValue({ error: 'invalid', message: 'REFUS' })
    await open()
    await choose('work')
    const radio = (value: string) =>
      document.querySelector(
        `#bo21-saisir input[name="professionalStatus"][value="${value}"]`,
      ) as HTMLInputElement
    expect([radio('employee').checked, field('profession').value, field('sector').value]).toEqual([
      true,
      'Pharmacienne',
      'naf_q',
    ])
    expect([text().includes('AUJOURDHUI-SITUATION'), text().includes('INDICE-SITUATION')]).toEqual([
      true,
      true,
    ])
    // A director names the company; a student has no sector.
    await act(async () => radio('executive').click())
    expect(!!field('company')).toBe(true)
    await act(async () => radio('student').click())
    expect([!!field('company'), !!field('sector')]).toEqual([false, false])
    // A band says « inchangé » while the file's answer stays, and the file's when it changes.
    await choose('means')
    expect(
      ['AUJOURDHUI-INCHANGE', 'AUJOURDHUI-AUTRE', 'AUJOURDHUI-AVANT', 'AUJOURDHUI-PAREIL'].map(
        (t) => text().includes(t),
      ),
    ).toEqual([true, false, true, false])
    // The origins: the file's ticked, « Autre » opens its field.
    await choose('origin')
    const box = (value: string) =>
      document.querySelector(
        `#bo21-saisir input[name="sourceOfFunds"][value="${value}"]`,
      ) as HTMLInputElement
    expect([box('savings').checked, box('other').checked, !!field('sourceOfFundsDetail')]).toEqual([
      true,
      false,
      false,
    ])
    await act(async () => box('other').click())
    expect(!!field('sourceOfFundsDetail')).toBe(true)
    await drop()
    const form = document.getElementById('bo21-saisir') as HTMLFormElement
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    const sent = actions.enterAction.mock.calls[0]?.[1] as FormData
    expect([sent.get('entry'), sent.getAll('sourceOfFunds'), sent.get('profession')]).toEqual([
      'origin',
      ['savings', 'other'],
      null,
    ])
  })

  it('takes every country of tax residence, each with its number or why there is none', async () => {
    actions.enterAction.mockResolvedValue({ error: 'invalid', message: 'REFUS' })
    await open()
    await choose('tax')
    const boxes = () => [...document.querySelectorAll('#bo21-saisir fieldset.bo-repeat')]
    const button = (label: string) =>
      [...document.querySelectorAll('#bo21-saisir button')].find((b) => b.textContent === label) as
        | HTMLButtonElement
        | undefined
    // The file's two countries, « Retirer ce pays » on the second only; the second's reason told.
    expect(boxes().map((b) => b.getAttribute('aria-label'))).toEqual([
      'Premier pays',
      'Deuxième pays',
    ])
    expect(boxes().map((b) => b.textContent?.includes('Retirer ce pays'))).toEqual([false, true])
    expect([field('residence.1.other').value, text().includes('2 sur 5.')]).toEqual([
      'Égaré.',
      true,
    ])
    // Belgium is not the tax address's country (rule 8): said, with where each is.
    expect(text().includes('La Belgique n’est pas le pays de son adresse fiscale')).toBe(true)
    expect(text().includes('Son adresse fiscale est en France; en Belgique.')).toBe(true)
    // « Avec un numéro » opens the number, named for its country, with France's format.
    const mode = (i: number, value: string) =>
      document.querySelector(
        `#bo21-saisir input[name="residence.${i}.mode"][value="${value}"]`,
      ) as HTMLInputElement
    await act(async () => mode(0, 'tin').click())
    expect([!!field('residence.0.tin'), !!field('residence.0.reason')]).toEqual([true, false])
    expect([text().includes('Numéro fiscal en France'), text().includes('13-CHIFFRES')]).toEqual([
      true,
      true,
    ])
    await type(field('residence.0.tin'), '1 23 45 678 901 23')
    // Up to five countries: the button goes at five.
    for (let n = 0; n < 3; n++) await act(async () => button('Ajouter un autre pays')?.click())
    expect([
      boxes().length,
      !!button('Ajouter un autre pays'),
      text().includes('5 sur 5.'),
    ]).toEqual([5, false, true])
    // A country removed, the second of five: that one goes, the others keep what was typed.
    const removes = () =>
      [...document.querySelectorAll('#bo21-saisir button')].filter(
        (b) => b.textContent === 'Retirer ce pays',
      ) as HTMLButtonElement[]
    await act(async () => removes()[0]?.click())
    expect([boxes().length, field('residence.1.country').value]).toEqual([4, ''])
    for (const b of removes().slice(1).reverse()) await act(async () => b.click())
    expect(boxes().length).toBe(2)
    expect(text().includes('La Belgique n’est pas le pays')).toBe(false)
    await drop()
    const form = document.getElementById('bo21-saisir') as HTMLFormElement
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    const sent = actions.enterAction.mock.calls[0]?.[1] as FormData
    expect(
      [
        'residence.0.country',
        'residence.0.mode',
        'residence.0.tin',
        'residence.1.country',
        'residence.1.mode',
      ].map((k) => sent.get(k)),
    ).toEqual(['FR', 'tin', '1 23 45 678 901 23', '', 'tin'])
  })

  it('takes a call without a piece: whom, the day and the hour', async () => {
    actions.enterAction.mockResolvedValue({ error: 'invalid', message: 'REFUS' })
    await open()
    const radio = (label: string) =>
      [...document.querySelectorAll('#bo21-saisir [role="radio"]')].find(
        (b) => b.textContent === label,
      ) as HTMLButtonElement
    await act(async () => radio('Téléphone').click())
    // No piece to drop, the save open; whom, « Appel du » and « À » instead of « Reçu le ».
    expect([
      !!document.querySelector('#bo21-saisir input[type="file"]'),
      submit().getAttribute('aria-disabled'),
      text().includes('SANS-PIECE'),
      text().includes('AIDE-APPEL'),
      text().includes('Reçu le'),
    ]).toEqual([false, null, true, true, false])
    await act(async () => radio('Benoît Lormel, son conseiller').click())
    await type(field('received'), '30/11/2026')
    await type(field('calledAt'), '09:40')
    const form = document.getElementById('bo21-saisir') as HTMLFormElement
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    const sent = actions.enterAction.mock.calls[0]?.[1] as FormData
    expect(
      ['source', 'callee', 'received', 'calledAt', 'documentId'].map((k) => sent.get(k)),
    ).toEqual(['phone', 'adviser', '30/11/2026', '09:40', ''])
  })

  it('says whom the call was with when the holder alone can have been called', async () => {
    actions.enterAction.mockResolvedValue({ error: 'invalid', message: 'REFUS' })
    await open({ callees: { client: 'Jeanne Laborderie' } as typeof words.callees })
    const radio = (label: string) =>
      [...document.querySelectorAll('#bo21-saisir [role="radio"]')].find(
        (b) => b.textContent === label,
      ) as HTMLButtonElement | undefined
    await act(async () => radio('Téléphone')?.click())
    // D3: one person is said in plain text, under « Au téléphone avec », not chosen.
    expect([
      !!radio('Jeanne Laborderie'),
      text().includes('Au téléphone avecJeanne Laborderie'),
    ]).toEqual([false, true])
    await type(field('received'), '30/11/2026')
    await type(field('calledAt'), '09:40')
    const form = document.getElementById('bo21-saisir') as HTMLFormElement
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    const sent = actions.enterAction.mock.calls[0]?.[1] as FormData
    expect(sent.get('callee')).toBe('client')
  })

  it('takes a new identity piece by e-mail or post only, the person as the file holds her', async () => {
    actions.enterAction.mockResolvedValue({ error: 'invalid', message: 'REFUS' })
    await open()
    const radio = (label: string) =>
      [...document.querySelectorAll('#bo21-saisir [role="radio"]')].find(
        (b) => b.textContent === label,
      ) as HTMLButtonElement | undefined
    // A call chosen first: the identity takes no call (D3 v133), the source goes back to e-mail.
    await act(async () => radio('Téléphone')?.click())
    await choose('identity')
    expect([
      !!radio('Téléphone'),
      radio('E-mail')?.getAttribute('aria-checked'),
      !!document.querySelector('#bo21-saisir input[type="file"]'),
    ]).toEqual([false, 'true', true])
    expect(
      ['AUJOURDHUI-PIECE', 'NOTE-IDENTITE', 'PERSONNE-INCHANGEE', 'TROISIEME-GARDEE'].map((t) =>
        text().includes(t),
      ),
    ).toEqual([true, true, true, true])
    // The save held for the piece, without naming sources the entry has no other of (D3 v135).
    expect([text().includes('PIECE-OBLIGATOIRE'), text().includes('POURQUOI-BLOQUE')]).toEqual([
      true,
      false,
    ])
    // « Autre nationalité » under the question, the third as its help.
    const second = field('id.nationality2').closest('.iv-field')
    expect(second?.textContent?.includes('TROISIEME-GARDEE')).toBe(true)
    expect([
      field('id.lastName').value,
      field('id.birthDate').value,
      field('id.birthCommune').value,
      field('id.nationality').value,
      field('id.nationality2').value,
      field('id.number').value,
    ]).toEqual(['Laborderie', '03/06/1981', '69123', 'FR', 'BE', ''])
    // A field of the person changed: the line says what the file holds.
    await type(field('id.lastName'), 'Martin')
    expect([text().includes('PERSONNE-AVANT'), text().includes('PERSONNE-INCHANGEE')]).toEqual([
      true,
      false,
    ])
    // No second nationality: its field and the third's line go.
    const other = (value: string) =>
      document.querySelector(
        `#bo21-saisir input[name="id.other"][value="${value}"]`,
      ) as HTMLInputElement
    await act(async () => other('no').click())
    expect([!!field('id.nationality2'), text().includes('TROISIEME-GARDEE')]).toEqual([
      false,
      false,
    ])
    await type(field('id.number'), 'X4RT7HQ29')
    await type(field('id.issuedOn'), '21/10/2026')
    await drop()
    expect(text().includes('DEPOSE-PAR-VOUS')).toBe(true)
    const form = document.getElementById('bo21-saisir') as HTMLFormElement
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    const sent = actions.enterAction.mock.calls[0]?.[1] as FormData
    expect(
      [
        'entry',
        'source',
        'documentId',
        'id.number',
        'id.issuedOn',
        'id.lastName',
        'id.civility',
        'id.other',
        'id.birthCountry',
      ].map((k) => sent.get(k)),
    ).toEqual(['identity', 'email', 'd1', 'X4RT7HQ29', '21/10/2026', 'Martin', 'Mme', 'no', 'FR'])
  })

  it('says both sides of a card filed, one page of a passport', async () => {
    await open()
    await choose('identity')
    await drop()
    // The type is a combobox: typed, then its option pressed, as a person does.
    const pick = async (label: string) => {
      const input = field('id.type').parentElement?.querySelector(
        '[role="combobox"]',
      ) as HTMLInputElement
      await type(input, label)
      const option = [...document.querySelectorAll('#bo21-saisir [role="option"]')].find(
        (o) => o.textContent === label,
      )
      await act(async () => {
        option?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
      })
    }
    expect(field('id.type').value).toBe('')
    await pick('Passeport')
    expect(field('id.type').value).toBe('passport')
    const sides = () => ['PAGE-DEPOSEE', 'RECTO-VERSO-DEPOSE'].map((t) => text().includes(t))
    expect(sides()).toEqual([true, false])
    await pick('Carte d’identité')
    expect(sides()).toEqual([false, true])
  })

  it('asks the side of a card not received, and saves with both (D3 v137 `-identite-recto`)', async () => {
    const none = {
      type: null,
      number: null,
      issuedOn: null,
      expiresOn: null,
      issuingCountry: null,
      civility: null,
      lastName: null,
      firstNames: null,
      birthDate: null,
      birthPlace: null,
      birthCountry: null,
      nationality: null,
    }
    const front = {
      ...none,
      type: 'identity_card',
      number: 'X4RT7HQ29',
      issuingCountry: 'FR',
      expiresOn: '2036-10-20',
      sides: 'front',
    }
    actions.readReceived.mockResolvedValueOnce({
      state: 'read',
      reading: { documentId: 'd1', sentOn: null, address: null, read: 4, identity: front },
    })
    await open()
    await choose('identity')
    await drop()
    // Read on the front: the row has no check, the back is asked, the save waits for it.
    expect(text()).toContain('Recto seulement, 4 informations lues')
    expect(document.querySelectorAll('#bo21-saisir .iv-file--ok').length).toBe(0)
    expect(text()).toContain('Lu sur le recto')
    expect(text()).toContain('Date de délivrance : au verso.')
    expect(text()).toContain('Le verso de la carte manque')
    expect(text()).toContain(
      'Déposez le verso, ou demandez-le à Mathilde Aubrac : Ouvrir une demande.',
    )
    expect(
      (document.querySelector('a[href="/souscriptions/s1/demande"]') as HTMLAnchorElement)
        ?.textContent,
    ).toBe('Ouvrir une demande')
    expect(text()).toContain('Déposez le verso ici')
    expect(field('id.issuedOn').closest('.iv-field')?.textContent).toContain(
      'Au verso, pas encore reçu.',
    )
    // Typed by the person, the field no longer waits on the back; emptied, it says it again.
    await type(field('id.issuedOn'), '21/10/2026')
    expect(
      field('id.issuedOn').closest('.iv-field')?.textContent?.includes('pas encore reçu'),
    ).toBe(false)
    await type(field('id.issuedOn'), '')
    expect(
      field('id.issuedOn').closest('.iv-field')?.textContent?.includes('pas encore reçu'),
    ).toBe(true)
    expect(field('id.number').closest('.iv-field')?.textContent?.includes('pas encore reçu')).toBe(
      false,
    )
    expect(submit().getAttribute('aria-disabled')).toBe('true')
    expect(submit().getAttribute('aria-describedby')).toBe('bo21-saisir-why')
    expect(text()).toContain('Il manque le verso de la carte.')
    expect(field('otherDocumentId')).toBe(null)
    // The back, its own piece by the same channel, read and added where the front gave nothing.
    actions.fileReceived.mockResolvedValueOnce({ documentId: 'd2' })
    actions.readReceived.mockResolvedValueOnce({
      state: 'read',
      reading: {
        documentId: 'd2',
        sentOn: null,
        address: null,
        read: 1,
        identity: { ...none, type: 'identity_card', issuedOn: '2026-10-21', sides: 'back' },
      },
    })
    await drop()
    expect(actions.fileReceived).toHaveBeenLastCalledWith(
      's1',
      expect.objectContaining({ source: 'email' }),
    )
    expect(actions.readReceived).toHaveBeenLastCalledWith('s1', 'd2')
    expect(field('id.issuedOn').value).toBe('21/10/2026')
    expect(field('id.number').value).toBe('X4RT7HQ29')
    // Each row says what its file holds (frames.md 1): the front's count, then the back's.
    expect(text()).toContain('Recto, 4 informations lues')
    expect(text()).toContain('Verso, 1 information lue')
    expect(document.querySelectorAll('#bo21-saisir .iv-file--ok').length).toBe(2)
    expect(text()).toContain('Lu sur la pièce')
    expect(
      ['Le verso de la carte manque', 'Recto seulement', 'au verso', 'Il manque le verso'].some(
        (t) => text().includes(t),
      ),
    ).toBe(false)
    expect(submit().getAttribute('aria-disabled')).toBe(null)
    expect([field('otherDocumentId').value, field('otherSide').value]).toEqual(['d2', 'back'])
    expect(field('readingOf')?.value).toBe('d1')
  })

  it('takes the other side off with the piece it joined', async () => {
    actions.readReceived.mockResolvedValueOnce({
      state: 'read',
      reading: {
        documentId: 'd1',
        sentOn: null,
        address: null,
        read: 1,
        identity: { type: 'identity_card', number: 'X4RT7HQ29', sides: 'front' },
      },
    })
    await open()
    await choose('identity')
    await drop()
    // Sent by the keyboard while a side is missing: nothing leaves.
    const form = document.getElementById('bo21-saisir') as HTMLFormElement
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(actions.enterAction).not.toHaveBeenCalled()
    // The other side filed but not read: it is there all the same, the save no longer waits.
    actions.fileReceived.mockResolvedValueOnce({ documentId: 'd2' })
    actions.readReceived.mockResolvedValueOnce({ state: 'unavailable' })
    await drop()
    expect(field('otherDocumentId').value).toBe('d2')
    expect([
      text().includes('Le verso de la carte manque'),
      submit().getAttribute('aria-disabled'),
    ]).toEqual([false, null])
    const remove = [...document.querySelectorAll('button')].find((b) =>
      /Retirer|Remove/.test(b.getAttribute('aria-label') ?? b.textContent ?? ''),
    ) as HTMLButtonElement
    await act(async () => remove.click())
    await act(async () => {})
    expect(actions.removeReceived.mock.calls.map((c) => c[1])).toEqual(['d1', 'd2'])
    expect(field('otherDocumentId')).toBe(null)
  })

  describe('the other side, filed (D3 frames.md `-identite-recto` 1 to 3)', () => {
    const none = {
      type: null,
      number: null,
      issuedOn: null,
      expiresOn: null,
      issuingCountry: null,
      civility: null,
      lastName: null,
      firstNames: null,
      birthDate: null,
      birthPlace: null,
      birthCountry: null,
      nationality: null,
    }
    const reading = (documentId: string, identity: Record<string, unknown>) => ({
      state: 'read',
      reading: {
        documentId,
        sentOn: null,
        address: null,
        read: 1,
        identity: { ...none, ...identity },
      },
    })
    const front = {
      type: 'identity_card',
      number: 'X4RT7HQ29',
      issuingCountry: 'FR',
      sides: 'front',
    }
    const backSide = { type: 'identity_card', issuedOn: '2026-10-21', sides: 'back' }
    /** The front read, then a back dropped and read as `second` answers. */
    async function frontThen(second: unknown) {
      actions.readReceived.mockResolvedValueOnce(reading('d1', front))
      await open()
      await choose('identity')
      await drop()
      actions.fileReceived.mockResolvedValueOnce({ documentId: 'd2' })
      actions.readReceived.mockResolvedValueOnce(second)
      await drop()
    }
    const removers = () =>
      [...document.querySelectorAll('#bo21-saisir button')].filter((b) =>
        /Retirer|Remove/.test(b.getAttribute('aria-label') ?? b.textContent ?? ''),
      ) as HTMLButtonElement[]
    const help = (name: string) => field(name).closest('.iv-field')?.textContent ?? ''

    it('takes the back off alone: the banner, the drop zone and the held save come back', async () => {
      actions.readReceived.mockResolvedValueOnce(reading('d1', front))
      await open()
      await choose('identity')
      await drop()
      const birth = field('id.birthDate').value
      actions.fileReceived.mockResolvedValueOnce({ documentId: 'd2' })
      actions.readReceived.mockResolvedValueOnce(
        reading('d2', { ...backSide, birthDate: '1931-02-03' }),
      )
      await drop()
      expect([field('id.issuedOn').value, field('id.birthDate').value]).toEqual([
        '21/10/2026',
        '03/02/1931',
      ])
      // A value the back filled, then corrected by the person, stays as the person typed it.
      await type(field('id.issuedOn'), '22/10/2026')
      expect(removers().length).toBe(2)
      await act(async () => removers()[1]?.click())
      await act(async () => {})
      expect(actions.removeReceived.mock.calls.map((c) => c[1])).toEqual(['d2'])
      expect([
        text().includes('Le verso de la carte manque'),
        text().includes('Déposez le verso ici'),
        text().includes('Lu sur le recto'),
        submit().getAttribute('aria-disabled'),
        field('id.issuedOn').value,
        field('id.number').value,
        field('id.birthDate').value === birth,
        field('otherDocumentId'),
      ]).toEqual([true, true, true, 'true', '22/10/2026', 'X4RT7HQ29', true, null])
    })

    it('keeps a back not read, says so, and lets the person type what it carries', async () => {
      await frontThen({ state: 'unavailable' })
      expect([
        text().includes('Verso. Déposé par vous'),
        text().includes('INDISPONIBLE'),
        text().includes('Lu sur le recto'),
        help('id.issuedOn').includes('Au verso : saisissez-la.'),
        help('id.number').includes('Au verso'),
        document.querySelectorAll('#bo21-saisir .iv-file--ok').length,
        submit().getAttribute('aria-disabled'),
        field('otherDocumentId').value,
      ]).toEqual([true, true, true, true, false, 1, null, 'd2'])
    })

    it('takes off a file showing the same side again, and still asks the back', async () => {
      await frontThen(reading('d2', { ...front, number: null, sides: 'front' }))
      expect(actions.removeReceived.mock.calls.map((c) => c[1])).toEqual(['d2'])
      expect([
        text().includes('Ce fichier montre encore le recto : déposez le verso.'),
        text().includes('Déposez le verso ici'),
        text().includes('Recto et verso'),
        submit().getAttribute('aria-disabled'),
        field('otherDocumentId'),
      ]).toEqual([true, true, false, 'true', null])
    })

    it('drops a back filed after its piece was removed, never joined to the next card', async () => {
      actions.readReceived.mockResolvedValueOnce(reading('d1', front))
      await open()
      await choose('identity')
      await drop()
      let filed: (v: unknown) => void = () => {}
      actions.fileReceived.mockReturnValueOnce(new Promise((r) => (filed = r)))
      await drop()
      await act(async () => removers()[0]?.click())
      await act(async () => filed({ documentId: 'd2' }))
      await act(async () => {})
      expect(actions.removeReceived.mock.calls.map((c) => c[1])).toEqual(['d1', 'd2'])
      // Removed as soon as it is filed: never read for a piece that is gone.
      expect(actions.readReceived.mock.calls.map((c) => c[1]).includes('d2')).toBe(false)
      // The next card, read on its front, asks its own back.
      actions.fileReceived.mockResolvedValueOnce({ documentId: 'd3' })
      actions.readReceived.mockResolvedValueOnce(reading('d3', front))
      await drop()
      expect([
        text().includes('Le verso de la carte manque'),
        submit().getAttribute('aria-disabled'),
        field('otherDocumentId'),
      ]).toEqual([true, 'true', null])
    })

    it('stops a back still on its way when its piece is removed', async () => {
      actions.readReceived.mockResolvedValueOnce(reading('d1', front))
      await open()
      await choose('identity')
      await drop()
      let arrive: (v?: unknown) => void = () => {}
      upload.hold = new Promise((r) => (arrive = r))
      await drop()
      await act(async () => removers()[0]?.click())
      expect(upload.signals.at(-1)?.aborted).toBe(true)
      await act(async () => arrive())
      expect(actions.fileReceived.mock.calls.length).toBe(1)
    })

    it('drops a back read after its piece was removed, and fills nothing from it', async () => {
      actions.readReceived.mockResolvedValueOnce(reading('d1', front))
      await open()
      await choose('identity')
      await drop()
      let read: (v: unknown) => void = () => {}
      actions.fileReceived.mockResolvedValueOnce({ documentId: 'd2' })
      actions.readReceived.mockReturnValueOnce(new Promise((r) => (read = r)))
      await drop()
      await act(async () => removers()[0]?.click())
      await act(async () => read(reading('d2', backSide)))
      await act(async () => {})
      expect(actions.removeReceived.mock.calls.map((c) => c[1])).toEqual(['d1', 'd2'])
      expect(field('id.issuedOn').value).toBe('')
    })

    it('names the back in the save of the identity only', async () => {
      await frontThen(reading('d2', backSide))
      expect(field('otherDocumentId').value).toBe('d2')
      // A passport takes no other side: the save names none.
      await pickType('Passeport')
      expect(field('otherDocumentId')).toBe(null)
      await pickType('Carte d’identité')
      expect(field('otherDocumentId').value).toBe('d2')
      await choose('residence')
      expect(field('otherDocumentId')).toBe(null)
    })

    it('fills no identity field from a back whose reading ends on another entry', async () => {
      let read: (v: unknown) => void = () => {}
      actions.readReceived.mockResolvedValueOnce(reading('d1', front))
      await open()
      await choose('identity')
      await drop()
      actions.fileReceived.mockResolvedValueOnce({ documentId: 'd4' })
      actions.readReceived.mockReturnValueOnce(new Promise((r) => (read = r)))
      await drop()
      await choose('residence')
      await act(async () => read(reading('d4', backSide)))
      await act(async () => {})
      await choose('identity')
      // Kept, not joined, and not said unavailable: it was read, on another entry.
      expect([
        field('id.issuedOn').value,
        text().includes('Verso. Déposé par vous'),
        text().includes('INDISPONIBLE'),
        text().includes('RIEN-LU'),
        help('id.issuedOn').includes('Au verso : saisissez-la.'),
      ]).toEqual(['', true, false, false, true])
    })

    it('says a back that read nothing as such, not as unavailable', async () => {
      await frontThen(reading('d2', { sides: 'back' }))
      await act(async () => {})
      expect([
        text().includes('Verso. Déposé par vous'),
        text().includes('RIEN-LU'),
        text().includes('INDISPONIBLE'),
      ]).toEqual([true, true, false])
    })

    it('fills only what the back added: a field the person cleared stays clear', async () => {
      actions.readReceived.mockResolvedValueOnce(reading('d1', front))
      await open()
      await choose('identity')
      await drop()
      await type(field('id.number'), '')
      actions.fileReceived.mockResolvedValueOnce({ documentId: 'd2' })
      actions.readReceived.mockResolvedValueOnce(
        reading('d2', { ...backSide, number: 'X4RT7HQ29' }),
      )
      await drop()
      expect([field('id.number').value, field('id.issuedOn').value]).toEqual(['', '21/10/2026'])
      expect(text()).toContain('Verso, 1 information lue')
    })

    it('takes a back showing both sides, a scan of the whole card', async () => {
      await frontThen(reading('d2', { ...backSide, sides: 'both' }))
      expect([field('otherDocumentId').value, field('id.issuedOn').value]).toEqual([
        'd2',
        '21/10/2026',
      ])
    })

    it('says a back core would not remove, and keeps it', async () => {
      await frontThen(reading('d2', backSide))
      actions.removeReceived.mockResolvedValueOnce({ ok: false })
      await act(async () => removers()[1]?.click())
      await act(async () => {})
      expect([
        text().includes('RETRAIT'),
        text().includes('Verso, 1 information lue'),
        field('otherDocumentId')?.value,
      ]).toEqual([true, true, 'd2'])
    })

    it('says a same-side file core would not remove', async () => {
      actions.removeReceived.mockResolvedValueOnce({ ok: false })
      await frontThen(reading('d2', { ...front, number: null, sides: 'front' }))
      expect([text().includes('RETRAIT'), text().includes('montre encore')]).toEqual([true, false])
    })

    it('asks the back of a card read while another entry was chosen', async () => {
      actions.readReceived.mockResolvedValueOnce({
        state: 'read',
        reading: {
          documentId: 'd1',
          sentOn: null,
          address: {
            line1: '8 rue des Tanneurs',
            line2: null,
            postalCode: '69005',
            city: 'Lyon',
            country: 'FR',
          },
          read: 2,
          identity: { ...none, ...front },
        },
      })
      await open()
      await choose('residence')
      await drop()
      await choose('identity')
      expect([
        text().includes('Le verso de la carte manque'),
        submit().getAttribute('aria-disabled'),
      ]).toEqual([true, 'true'])
    })

    it('asks no other side once the person says it is a passport, and keeps core’s sides', async () => {
      actions.readReceived.mockResolvedValueOnce(reading('d1', front))
      await open()
      await choose('identity')
      await drop()
      expect(text()).toContain('Le verso de la carte manque')
      await pickType('Passeport')
      expect([
        text().includes('Le verso de la carte manque'),
        submit().getAttribute('aria-disabled'),
        text().includes('Page d’identité, 3 informations lues'),
      ]).toEqual([false, null, true])
    })

    it('says both sides as core read them, whatever the type typed', async () => {
      actions.readReceived.mockResolvedValueOnce(
        reading('d1', { ...front, issuedOn: '2026-10-21', sides: 'both' }),
      )
      await open()
      await choose('identity')
      await drop()
      expect(text()).toContain('Recto et verso, 4 informations lues')
      await pickType('Passeport')
      expect(text()).toContain('Recto et verso, ')
    })
  })

  it('takes the proof of address the letter carries, read and checked (D3 v137 `-justificatif`)', async () => {
    const letter = {
      documentId: 'd1',
      sentOn: null,
      address: {
        line1: '8 rue des Tanneurs',
        line2: null,
        postalCode: '69005',
        city: 'Lyon',
        country: 'FR',
      },
      proof: { type: 'energy_bill', date: '2026-11-05', nameMatches: true, addressMatches: true },
      contents: { pageCount: 2, parts: ['letter', 'invoice'] },
      read: 3,
    }
    actions.readReceived.mockResolvedValueOnce({ state: 'read', reading: letter })
    await open()
    await act(async () =>
      (
        [...document.querySelectorAll('#bo21-saisir [role="radio"]')].find(
          (b) => b.textContent === 'Courrier',
        ) as HTMLButtonElement
      ).click(),
    )
    await drop()
    await type(field('received'), '12/11/2026')
    expect(text()).toContain(
      '2 pages\u00a0: une lettre et une facture. 1 adresse et 1 justificatif de domicile lus, repris ci-dessous',
    )
    expect(text()).toContain(
      'Nouvelle adresse : 8 rue des Tanneurs, 69005 Lyon, France. Justificatif de domicile\u00a0: facture d’électricité ou de gaz du 05/11/2026, au nom de Mathilde Aubrac, à cette adresse.',
    )
    const box = (legend: string) =>
      [...document.querySelectorAll('#bo21-saisir fieldset')].find(
        (f) => f.querySelector('legend')?.textContent === legend,
      )?.textContent ?? ''
    expect(box('Justificatif de domicile')).toContain(
      'Justificatif du dossier aujourd’hui\u00a0: à l’ancienne adresse, 21 quai Pierre Scize.',
    )
    expect(box('Justificatif de domicile')).toContain('Facture d’électricité ou de gaz')
    expect(box('Justificatif de domicile')).toContain('De moins de 3 mois : valable.')
    expect([field('proofType').value, field('proofDate').value]).toEqual([
      'energy_bill',
      '05/11/2026',
    ])
    expect(text()).toContain('Le nom et l’adresse de la facture sont ceux saisis ci-dessus.')
    expect(text()).toContain('NOTE-RESIDENCE-JUSTIFICATIF')
    expect(field('readingOf')?.value).toBe('d1')
    // The address corrected: core's check no longer holds, the window says it could not compare.
    await type(field('line1'), '10 rue des Tanneurs')
    expect(text()).toContain(
      'Le nom de la facture est celui de la cliente. L’adresse n’a pas pu être comparée : vérifiez-la sur la pièce.',
    )
    expect(text().includes('à cette adresse')).toBe(false)
    await type(field('line1'), '8 rue des Tanneurs')
    // Its age is counted to the day received, not today's: a bill of 20/08 came in time.
    await type(field('proofDate'), '20/08/2026')
    expect([
      text().includes('De moins de 3 mois : valable.'),
      text().includes('NOTE-RESIDENCE-JUSTIFICATIF'),
    ]).toEqual([true, true])
    // Older than three months when received: signalled, saved as without a proof (v138, 2).
    await type(field('proofDate'), '02/07/2026')
    expect(text()).toContain('Du 02/07/2026 : plus de 3 mois à sa réception.')
    expect(text()).toContain(
      'Ce justificatif ne prouve plus l’adresse. Il reste dans ses documents, mais Mathilde Aubrac en déposera un récent',
    )
    expect([
      text().includes('ceux saisis ci-dessus'),
      text().includes('NOTE-RESIDENCE-JUSTIFICATIF'),
      text().includes('NOTE-RESIDENCE'),
      field('readingOf'),
    ]).toEqual([false, false, true, null])
  })

  it('takes no reading for a proof read too old, saved as none', async () => {
    actions.readReceived.mockResolvedValueOnce({
      state: 'read',
      reading: {
        documentId: 'd1',
        sentOn: null,
        address: null,
        proof: { type: 'energy_bill', date: '2026-07-02', nameMatches: true, addressMatches: null },
        read: 1,
      },
    })
    await open()
    await drop()
    expect(text()).toContain('Du 02/07/2026 : plus de 3 mois à sa réception.')
    expect(field('readingOf')).toBe(null)
  })

  it('says a name or an address that differs, and a tax notice at any age (D3 v138 `-etats`)', async () => {
    const letter = {
      documentId: 'd1',
      sentOn: null,
      address: null,
      proof: {
        type: 'tax_notice',
        date: '2025-08-28',
        nameMatches: false,
        addressMatches: null,
        name: 'Paul Aubrac',
        line1: '6 rue des Tanneurs',
        postalCode: '69005',
        city: 'Lyon',
      },
      contents: { pageCount: 1, parts: ['tax_notice'] },
      read: 1,
    }
    actions.readReceived.mockResolvedValueOnce({ state: 'read', reading: letter })
    await open()
    await drop()
    expect(text()).toContain(
      '1 page\u00a0: un avis d’imposition. 1 justificatif de domicile lu, repris ci-dessous',
    )
    expect(text()).toContain('Le dernier avis reçu : valable quelle que soit sa date.')
    expect(text()).toContain(
      'Le nom lu sur l’avis, « Paul Aubrac », n’est pas celui de la cliente. Vérifiez sur la pièce.',
    )
    // The address typed is compared with the one the notice bears, as core does.
    await type(field('line1'), '6, Rue des Tanneurs')
    await type(field('postalCode'), '69005')
    expect(text()).toContain('au nom de Paul Aubrac, à cette adresse.')
    await type(field('line1'), '8 rue des Tanneurs')
    expect(text()).toContain(
      'L’adresse lue sur l’avis, « 6 rue des Tanneurs, 69005 Lyon », diffère de celle saisie ci-dessus.',
    )
    expect(text()).toContain('au nom de Paul Aubrac, au 6 rue des Tanneurs, 69005 Lyon.')
    // The kind corrected to a bill: its age now counts, the notice's « any » no longer holds.
    await proofKind('Facture d’électricité ou de gaz')
    expect(field('proofType').value).toBe('energy_bill')
    expect([
      text().includes('Du 28/08/2025 : plus de 3 mois à sa réception.'),
      text().includes('Ce justificatif ne prouve plus l’adresse.'),
      text().includes('valable quelle que soit sa date'),
      text().includes('NOTE-RESIDENCE-JUSTIFICATIF'),
    ]).toEqual([true, true, false, false])
  })

  it('keeps the proof with its piece: shown while read, gone with it (D3 v138 `-etats`)', async () => {
    let done: (v: unknown) => void = () => {}
    actions.readReceived.mockReturnValueOnce(new Promise((r) => (done = r)))
    await open()
    await drop()
    // Filed and still read: the block is there, and nothing said of a check not yet made.
    await proofKind('Facture d’eau')
    expect([!!proofBox(), text().includes('La lecture n’a pas pu comparer')]).toEqual([true, false])
    await act(async () =>
      done({
        state: 'read',
        reading: {
          documentId: 'd1',
          sentOn: null,
          address: null,
          proof: {
            type: 'energy_bill',
            date: '2026-11-05',
            nameMatches: true,
            addressMatches: null,
          },
          read: 1,
        },
      }),
    )
    await type(field('proofType'), 'energy_bill')
    await type(field('proofDate'), '05/11/2026')
    expect(text()).toContain('NOTE-RESIDENCE-JUSTIFICATIF')
    // The piece removed: its proof goes with it, and the note is the entry's again.
    await act(async () =>
      (
        document.querySelector('button[aria-label="Retirer le document"]') as HTMLButtonElement
      ).click(),
    )
    expect([
      !!proofBox(),
      text().includes('NOTE-RESIDENCE-JUSTIFICATIF'),
      text().includes('NOTE-RESIDENCE'),
    ]).toEqual([false, false, true])
    actions.readReceived.mockResolvedValueOnce({ state: 'unavailable' })
    await drop()
    expect([field('proofType').value, field('proofDate').value]).toEqual(['', ''])
  })

  it('takes a proof by hand when the reading gives none, none before a piece (D3 v138 `-etats` 6)', async () => {
    actions.readReceived.mockResolvedValueOnce({ state: 'unavailable' })
    await open()
    // No piece yet, as by phone, which brings none: no proof.
    expect(proofBox()).toBe(undefined)
    await drop()
    expect(proofBox()?.textContent).toContain(
      'Justificatif du dossier aujourd’hui\u00a0: à l’ancienne adresse, 21 quai Pierre Scize.',
    )
    expect([field('proofType').value, field('proofDate').value]).toEqual(['', ''])
    // Nothing chosen: nothing said of a check, and the note is the entry's.
    expect([
      text().includes('La lecture n’a pas pu comparer'),
      text().includes('NOTE-RESIDENCE-JUSTIFICATIF'),
    ]).toEqual([false, false])
    await proofKind('Facture d’eau')
    await type(field('received'), '12/11/2026')
    await type(field('proofDate'), '20/08/2026')
    expect(text()).toContain(
      'La lecture n’a pas pu comparer le nom et l’adresse de la facture à ceux saisis ci-dessus : vérifiez-les sur la pièce.',
    )
    expect([
      text().includes('De moins de 3 mois : valable.'),
      text().includes('NOTE-RESIDENCE-JUSTIFICATIF'),
    ]).toEqual([true, true])
    // Dated after the day it came, or no day: no age, and never said to go with the address.
    for (const date of ['20/11/2026', '']) {
      await type(field('proofDate'), date)
      expect([
        text().includes('NOTE-RESIDENCE-JUSTIFICATIF'),
        text().includes('NOTE-RESIDENCE'),
      ]).toEqual([false, true])
    }
    // A refusal of its date is said under « Date du justificatif », not atop (D3 v139).
    actions.enterAction.mockResolvedValueOnce({
      error: 'invalid.proof.date.received',
      message: 'APRES-RECEPTION',
    })
    const form = document.getElementById('bo21-saisir') as HTMLFormElement
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    const under = field('proofDate').closest('.iv-field')?.textContent ?? ''
    expect([under.includes('APRES-RECEPTION'), text().split('APRES-RECEPTION').length]).toEqual([
      true,
      2,
    ])
  })

  it('takes the account read on the RIB, by e-mail or post only', async () => {
    actions.enterAction.mockResolvedValue({ error: 'invalid', message: 'REFUS' })
    await open()
    await choose('bank')
    const radio = (label: string) =>
      [...document.querySelectorAll('#bo21-saisir [role="radio"]')].find(
        (b) => b.textContent === label,
      ) as HTMLButtonElement | undefined
    expect([
      !!radio('Téléphone'),
      text().includes('AUJOURDHUI-COMPTE'),
      text().includes('INDICE-BANQUE'),
      field('bank.iban').value,
    ]).toEqual([false, true, true, ''])
    // A change of account is sensitive: its note has D3's lock, the others the « i ».
    const noteIcon = (t: string) =>
      [...document.querySelectorAll('#bo21-saisir .iv-note')]
        .find((n) => n.textContent?.includes(t))
        ?.querySelector('.iv-i')
        ?.getAttribute('style')
    expect([noteIcon('INDICE-BANQUE'), noteIcon('NOTE-BANQUE')]).toEqual([
      '--i: var(--iv-icon-lock);',
      '--i: var(--iv-icon-info);',
    ])
    await type(field('bank.iban'), 'FR76 3000 6000 0112 3456 7890 189')
    await type(field('bank.bic'), 'AGRIFRPPXXX')
    await type(field('bank.accountHolder'), 'Jeanne Laborderie')
    const joint = field('bank.joint')
    await act(async () => joint.click())
    await drop()
    const form = document.getElementById('bo21-saisir') as HTMLFormElement
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    const sent = actions.enterAction.mock.calls[0]?.[1] as FormData
    expect(
      ['entry', 'bank.iban', 'bank.bic', 'bank.accountHolder', 'bank.joint'].map((k) =>
        sent.get(k),
      ),
    ).toEqual([
      'bank',
      'FR76 3000 6000 0112 3456 7890 189',
      'AGRIFRPPXXX',
      'Jeanne Laborderie',
      'on',
    ])
  })

  it('takes a mobile number, the file’s under it', async () => {
    await open()
    await choose('phone')
    expect([field('phone').value, text().includes('AUJOURDHUI-MOBILE')]).toEqual(['', true])
    expect([
      text().includes('NOTE-MOBILE'),
      text().includes('INDICE-MOBILE'),
      !!field('line1'),
    ]).toEqual([true, true, false])
    const hint = [...document.querySelectorAll('#bo21-saisir .iv-note')].find((n) =>
      n.textContent?.includes('INDICE-MOBILE'),
    )
    expect(hint?.querySelector('.iv-i')?.getAttribute('style')).toBe('--i: var(--iv-icon-info);')
  })

  it('writes the mobile with the kit’s PhoneField and posts « + » and the digits', async () => {
    await open()
    await choose('phone')
    const tel = document.querySelector('#bo21-saisir input[type="tel"]') as HTMLInputElement
    expect(tel.getAttribute('autocomplete')).toBe('off')
    await type(tel, '06 00 00 00 42')
    expect(field('phone').value).toBe('+33600000042')
    await type(tel, '+32 475 12 34 56')
    expect([field('phone').value, tel.value]).toEqual(['+32475123456', '475 12 34 56'])
  })

  it('keeps what was typed after a refusal, and says why atop the dialog', async () => {
    actions.readReceived.mockResolvedValue({ state: 'read', reading })
    actions.enterAction.mockResolvedValue({ error: 'invalid.reason_required', message: 'REFUS' })
    await open()
    await drop()
    const reason = document.querySelector('#bo21-saisir textarea') as HTMLTextAreaElement
    await type(reason, 'Changement d’adresse.')
    const form = document.getElementById('bo21-saisir') as HTMLFormElement
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    await act(async () => {})
    expect(actions.enterAction).toHaveBeenCalledTimes(1)
    const sent = actions.enterAction.mock.calls[0]?.[1] as FormData
    expect(
      ['entry', 'source', 'documentId', 'line1', 'country', 'received', 'reason'].map((k) =>
        sent.get(k),
      ),
    ).toEqual([
      'residence',
      'email',
      'd1',
      '8 rue des Tanneurs',
      'FR',
      '12/11/2026',
      'Changement d’adresse.',
    ])
    expect(text().includes('REFUS')).toBe(true)
    expect([reason.value, field('city').value]).toEqual(['Changement d’adresse.', 'Lyon'])
  })

  it('fills the account from the RIB read and says it; a field typed makes the save hers (D3 v137)', async () => {
    actions.enterAction.mockResolvedValue({ error: 'invalid', message: 'REFUS' })
    actions.readReceived.mockResolvedValue({
      state: 'read',
      reading: {
        ...reading,
        address: null,
        sentOn: null,
        rib: { iban: 'FR5100000000000000000000741', bic: 'DEMOFRPPXXX', accountHolder: null },
        read: 2,
      },
    })
    await open()
    await choose('bank')
    // Typed before the reading ends, and not read: kept; the save is then hers, not the reading's
    // (ADR file update: « as a reading proposed them »).
    await type(field('bank.accountHolder'), 'Mme Jeanne Laborderie')
    await drop()
    expect([
      field('bank.iban').value,
      field('bank.bic').value,
      field('bank.accountHolder').value,
      text().includes('Lu sur le RIB'),
      text().includes('IBAN FR51 0000 0000 0000 0000 0000 741, BIC DEMOFRPPXXX.'),
      text().includes('2 informations lues'),
      text().includes('RIEN-LU'),
    ]).toEqual([
      'FR51 0000 0000 0000 0000 0000 741',
      'DEMOFRPPXXX',
      'Mme Jeanne Laborderie',
      true,
      true,
      true,
      false,
    ])
    const form = document.getElementById('bo21-saisir') as HTMLFormElement
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    const sent = actions.enterAction.mock.calls[0]?.[1] as FormData
    expect([sent.get('documentId'), sent.get('readingOf')]).toEqual(['d1', null])
  })

  it('replaces the file’s bands with those read, and says them (D3 v137 `-revenus`)', async () => {
    const situation = {
      professionalStatus: null,
      profession: null,
      sector: null,
      company: null,
      incomeBand: '50k_to_100k',
      netWealthBand: null,
      financialAssetsBand: null,
      debtServiceBand: 'none',
      sourceOfFunds: [],
      sourceOfFundsDetail: null,
    }
    actions.readReceived.mockResolvedValue({
      state: 'read',
      reading: { ...reading, address: null, sentOn: '2026-11-08', situation, read: 2 },
    })
    await open()
    await choose('means')
    await drop()
    expect([
      field('incomeBand').value,
      text().includes('Revenus du foyer 50K_TO_100K, aucun emprunt. Envoyé le 08/11/2026.'),
      text().includes('2 informations lues'),
    ]).toEqual(['50k_to_100k', true, true])
  })

  const ribRead = () => {
    actions.enterAction.mockResolvedValue({ error: 'invalid', message: 'REFUS' })
    const rib = {
      iban: 'FR5100000000000000000000741',
      bic: 'DEMOFRPPXXX',
      accountHolder: 'Mme Jeanne Laborderie',
    }
    actions.readReceived.mockResolvedValue({
      state: 'read',
      reading: { ...reading, address: null, sentOn: null, rib, read: 3 },
    })
  }
  const submitted = async () => {
    const form = document.getElementById('bo21-saisir') as HTMLFormElement
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    return ((actions.enterAction.mock.lastCall ?? [])[1] as FormData).get('readingOf')
  }

  it('posts the reading while its values stay as read, and no longer once one changes (ADR file update)', async () => {
    ribRead()
    await open()
    await choose('bank')
    await drop()
    // The holder without the civility the RIB writes (D3 v137 `-banque`).
    expect(field('bank.accountHolder').value).toBe('Jeanne Laborderie')
    expect(await submitted()).toBe('d1')
    await type(field('bank.accountHolder'), 'Jeanne Laborderie-Roy')
    expect(await submitted()).toBe(null)
  })

  it('fills nothing, and posts no reading, for a reading that ended on another entry', async () => {
    ribRead()
    const later = actions.readReceived.getMockImplementation()
    let end = () => {}
    actions.readReceived.mockImplementation(
      (...args: unknown[]) =>
        new Promise((done) => {
          end = () => done((later as (...a: unknown[]) => unknown)(...args))
        }),
    )
    await open()
    await choose('bank')
    await drop()
    // The person goes to another entry while the RIB is read, then comes back.
    await choose('identity')
    await act(async () => end())
    await act(async () => {})
    await choose('bank')
    expect([field('bank.iban').value, text().includes('Lu sur le RIB')]).toEqual(['', false])
    expect(await submitted()).toBe(null)
  })

  it('posts no reading when a value typed before it differs from the one read', async () => {
    ribRead()
    await open()
    await choose('bank')
    // Typed before, and read otherwise: kept, so the save is hers, not the reading's.
    await type(field('bank.bic'), 'AGRIFRPP')
    await drop()
    expect([field('bank.bic').value, text().includes('2 informations lues')]).toEqual([
      'AGRIFRPP',
      true,
    ])
    expect(await submitted()).toBe(null)
  })

  it('shows no « Lu … » box with nothing to say: a letter read with no date and no quote', async () => {
    const situation = {
      professionalStatus: 'retired',
      profession: null,
      sector: null,
      company: null,
      incomeBand: null,
      netWealthBand: null,
      financialAssetsBand: null,
      debtServiceBand: null,
      sourceOfFunds: [],
      sourceOfFundsDetail: null,
    }
    actions.readReceived.mockResolvedValue({
      state: 'read',
      reading: { ...reading, address: null, sentOn: null, situation, read: 1 },
    })
    await open()
    await choose('work')
    await act(async () =>
      (
        [...document.querySelectorAll('#bo21-saisir [role="radio"]')].find(
          (b) => b.textContent === 'Courrier',
        ) as HTMLButtonElement
      ).click(),
    )
    await drop()
    expect([
      text().includes('1 information lue'),
      text().includes('Lu dans le courrier'),
      text().includes('RIEN-LU'),
    ]).toEqual([true, false, false])
  })

  it('says the day alone when the hour sent is not an instant', async () => {
    const situation = {
      professionalStatus: 'retired',
      profession: null,
      sector: null,
      company: null,
      incomeBand: null,
      netWealthBand: null,
      financialAssetsBand: null,
      debtServiceBand: null,
      sourceOfFunds: [],
      sourceOfFundsDetail: null,
    }
    actions.readReceived.mockResolvedValue({
      state: 'read',
      reading: {
        ...reading,
        address: null,
        sentOn: '2026-11-08',
        sentAt: 'EST',
        situation,
        read: 1,
      },
    })
    await open()
    await choose('work')
    await drop()
    expect(text().includes('Envoyé le 08/11/2026.')).toBe(true)
  })

  it('fills « Reçu le » from an e-mail whose day only is read, and says nothing is missing', async () => {
    actions.enterAction.mockResolvedValue({ error: 'invalid', message: 'REFUS' })
    actions.readReceived.mockResolvedValue({
      state: 'read',
      reading: { ...reading, address: null, sentOn: '2026-11-08', read: 1 },
    })
    await open()
    await choose('work')
    await drop()
    expect([field('received').value, text().includes('RIEN-LU')]).toEqual(['08/11/2026', false])
    // Nothing of the block was read: the save is hers.
    expect(await submitted()).toBe(null)
  })

  it('says a reading with nothing for the entry chosen, and the save takes no reading', async () => {
    actions.enterAction.mockResolvedValue({ error: 'invalid', message: 'REFUS' })
    // The address only is read: nothing for the account, and no day to say.
    actions.readReceived.mockResolvedValue({ state: 'read', reading: { ...reading, sentOn: null } })
    await open()
    await choose('bank')
    await drop()
    expect([text().includes('RIEN-LU'), text().includes('Lu sur le RIB')]).toEqual([true, false])
    const form = document.getElementById('bo21-saisir') as HTMLFormElement
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    const sent = actions.enterAction.mock.calls[0]?.[1] as FormData
    expect(sent.get('readingOf')).toBe(null)
  })
})

describe('« Une pièce reçue, sans champ » (D3 v136 `BO-21-saisir-piece`)', () => {
  /** A letter dropped, its name as D3 draws it. */
  const letter = async (fileName = 'lettre-aubrac-10-11-2026.pdf') => {
    const input = document.querySelector('#bo21-saisir input[type="file"]') as HTMLInputElement
    const file = new File(['%PDF'], fileName, { type: 'application/pdf' })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(async () => {})
  }
  const title = () => field('title') as HTMLInputElement | null
  const buttons = () => [...document.querySelectorAll('button')].map((b) => b.textContent)
  const removers = () =>
    [...document.querySelectorAll('#bo21-saisir button')].filter(
      (b) => b.getAttribute('aria-label') === 'Retirer le document',
    ) as HTMLButtonElement[]

  it('files the letter unread, proposes its title, and classes it', async () => {
    await open()
    await choose('piece')
    // By e-mail or post only (D3 v133), the title waiting on the piece.
    expect(
      [...document.querySelectorAll('#bo21-saisir [role="radio"]')].map((b) => b.textContent),
    ).toEqual(['E-mail', 'Courrier'])
    expect(title()?.value).toBe('')
    await letter()
    expect(actions.readReceived).not.toHaveBeenCalled()
    expect([
      title()?.value,
      // No page counted by core: « Déposé par vous » alone.
      text().includes('DEPOSE-PAR-VOUS'),
      text().includes(fr('bo.enter.piece.title.help.f')),
      text().includes(fr('bo.enter.piece.hint.f', name)),
      text().includes(fr('bo.enter.note.piece.f')),
      buttons().includes('Classer la pièce'),
      buttons().includes('Enregistrer la saisie'),
    ]).toEqual(['Lettre du 10/11/2026', true, true, true, true, true, false])
    // The text D3 v136 draws, word for word.
    expect([
      fr('bo.enter.piece.title'),
      fr('bo.enter.piece.title.help.f'),
      fr('bo.enter.piece.hint.f', name),
      fr('bo.enter.note.piece.f'),
      fr('bo.enter.piece.submit'),
      fr('bo.error.invalid.title.required'),
      fr('bo.error.conflict.piece.published'),
      fr('bo.enter.done.text.piece.none.f', name),
    ]).toEqual([
      'Titre dans ses documents',
      'Ce qu’elle lit dans son espace. Proposé d’après le nom du fichier, à corriger s’il le faut. Catégorie : « Correspondance ».',
      'La pièce rejoint ses documents dès que vous la classez : Mathilde Aubrac la voit dans son espace et en est avertie. Rien n’est à confirmer, aucun champ du dossier ne change.',
      'L’ordre est déjà envoyé : la souscription garde son statut. La cliente voit la pièce et son titre, jamais le motif.',
      'Classer la pièce',
      // The texts D3 wrote for v136 in frames.md (1 to 3).
      'Saisissez le titre de la pièce dans ses documents.',
      'Cette pièce est déjà classée dans ses documents. Vous la retrouvez dans l’onglet « Documents » de sa fiche.',
      'La pièce rejoint les documents de Mathilde Aubrac, qui en est avertie.',
    ])
  })

  it('keeps the title the person typed, even emptied, over the next file’s', async () => {
    await open()
    await choose('piece')
    await letter()
    await act(async () => {
      const input = title() as HTMLInputElement
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(title()?.value).toBe('')
    await act(async () => removers()[0]?.click())
    actions.fileReceived.mockResolvedValueOnce({ documentId: 'd2' })
    await letter('courrier-aubrac-12-11-2026.pdf')
    expect(title()?.value).toBe('')
  })

  it('says an emptied title under its field, another refusal atop (D3 frames.md, v136)', async () => {
    const send = async () => {
      const form = document.getElementById('bo21-saisir') as HTMLFormElement
      await act(async () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      })
      await act(async () => {})
    }
    const under = () => title()?.closest('.iv-field')?.querySelector('.iv-field__error')
    actions.enterAction.mockResolvedValueOnce({
      error: 'invalid.title.required',
      message: 'TITRE-REQUIS',
    })
    await open()
    await choose('piece')
    await letter()
    await send()
    const sent = actions.enterAction.mock.calls[0]?.[1] as FormData
    expect([sent.get('entry'), sent.get('title')]).toEqual(['piece', 'Lettre du 10/11/2026'])
    expect([under()?.textContent, document.querySelectorAll('.iv-banner--error').length]).toEqual([
      'TITRE-REQUIS',
      0,
    ])
    actions.enterAction.mockResolvedValueOnce({
      error: 'conflict.piece.published',
      message: 'DEJA-CLASSEE',
    })
    await send()
    expect([under() ?? null, text().includes('DEJA-CLASSEE')]).toEqual([null, true])
    // A title too long for core (#385), said under its field too.
    actions.enterAction.mockResolvedValueOnce({
      error: 'invalid.title.too_long',
      message: 'TITRE-TROP-LONG',
    })
    await send()
    expect([under()?.textContent, document.querySelectorAll('.iv-banner--error').length]).toEqual([
      'TITRE-TROP-LONG',
      0,
    ])
  })

  it('says the pages core counted beside « Déposé par vous » (D3 v136 `-piece`)', async () => {
    const meta = () => document.querySelector('#bo21-saisir .iv-file__meta')?.textContent ?? ''
    await open()
    await choose('piece')
    actions.fileReceived.mockResolvedValueOnce({ documentId: 'd1', pages: 1 })
    await letter()
    const one = meta()
    await act(async () => removers()[0]?.click())
    actions.fileReceived.mockResolvedValueOnce({ documentId: 'd2', pages: 7 })
    await letter()
    const seven = meta()
    await act(async () => removers()[0]?.click())
    actions.fileReceived.mockResolvedValueOnce({ documentId: 'd3', pages: null })
    await letter()
    expect([one, seven, meta()]).toEqual([
      '1 page. Déposé par vous',
      '7 pages. Déposé par vous',
      'DEPOSE-PAR-VOUS',
    ])
    // Filed under an entry that reads it, then classed alone: the count goes with the piece.
    await act(async () => removers()[0]?.click())
    await choose('residence')
    actions.fileReceived.mockResolvedValueOnce({ documentId: 'd4', pages: 2000 })
    await letter()
    // The count is the piece alone's (D3 v136 `-piece`): another entry keeps its row.
    expect(meta().includes('pages. Déposé par vous')).toBe(false)
    await choose('piece')
    expect(meta()).toBe('2\u202f000 pages. Déposé par vous')
    expect([fr('bo.enter.piece.filed.one'), fr('bo.enter.piece.filed.many')]).toEqual([
      '1 page. Déposé par vous',
      '{{n}} pages. Déposé par vous',
    ])
  })

  it('writes the count in the interface’s language: « 2,000 » in English', async () => {
    await open({}, 'en')
    await choose('piece')
    actions.fileReceived.mockResolvedValueOnce({ documentId: 'd1', pages: 2000 })
    await letter()
    // The words are the fixture's (French); the number is the English interface's.
    expect(
      document
        .querySelector('#bo21-saisir .iv-file__meta')
        ?.textContent?.startsWith('2,000 pages.'),
    ).toBe(true)
  })

  it('follows the file while the title is untouched, and names no title on another entry', async () => {
    await open()
    await choose('piece')
    await letter()
    await act(async () => removers()[0]?.click())
    expect(title()?.value).toBe('')
    actions.fileReceived.mockResolvedValueOnce({ documentId: 'd2' })
    await letter('scan-0042.pdf')
    expect(title()?.value).toBe('Scan 0042')
    await choose('residence')
    expect([title(), buttons().includes('Classer la pièce'), !!submit()]).toEqual([
      null,
      false,
      true,
    ])
  })
})
