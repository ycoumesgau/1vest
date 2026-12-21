// INV-44 in a DOM (happy-dom): the country proposed from the address and saved by « Continuer »,
// the help's « Je ne suis toujours pas sûre », the two blocks saved apart (D1 `ResidenceFiscale`);
// more countries, a country without a number, the helps opened by their links, the « Oui » on the
// United States and the details of a function (D1 v202).

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { JourneyTexts } from '../journey'
import { bothViews, TaxStatus, type TaxTexts } from './tax-status'
import { SAVE_DELAY, type Save } from './use-block'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }))

let root: Root | undefined
beforeEach(() => {
  push.mockClear()
  vi.useFakeTimers()
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.useRealTimers()
})

const JOURNEY: JourneyTexts = {
  railTitle: 'Votre dossier',
  railLabel: 'Étapes du parcours',
  later: 'Reprendre plus tard',
  mobile: 'Continuer sur mobile',
  next: 'Continuer',
  handoverTitle: 'Sur votre téléphone',
  handoverBody: 'Scannez ce code.',
  close: 'Fermer',
}
const TEXTS: TaxTexts = {
  title: 'Résidence fiscale et statut',
  lead: 'Où vous payez vos impôts.',
  residence: 'Votre résidence fiscale',
  country: 'Dans quel pays payez-vous vos impôts sur le revenu ?',
  proposed: 'Proposé à partir de votre adresse fiscale.',
  unsure: 'Je ne suis pas sûre de ma résidence fiscale',
  tin: 'Votre numéro fiscal',
  tinIn: 'Votre numéro fiscal {in}',
  tinFrance: '13 chiffres, pour la France.',
  tinWhere: 'Où le trouver ?',
  tinNone: 'Je n’ai pas de numéro',
  tinHas: 'J’ai un numéro',
  notIn: 'Pourquoi n’avez-vous pas de numéro fiscal {in} ?',
  notInAny: 'Pourquoi n’avez-vous pas de numéro fiscal ?',
  reasons: [
    { value: 'not_issued', label: 'Ce pays ne délivre pas de numéro fiscal' },
    { value: 'not_yet_received', label: 'Je ne l’ai pas encore reçu' },
    { value: 'other', label: 'Autre raison' },
  ],
  reasonDetail: 'Précisez la raison',
  add: 'Ajouter un autre pays',
  addHelp: 'Jusqu’à 5 pays.',
  nth: ['Deuxième pays', 'Troisième pays', 'Quatrième pays', 'Cinquième pays'],
  nthCountry: 'Pays',
  remove: 'Retirer ce pays',
  removed: 'Pays retiré',
  undo: 'Annuler',
  why: 'Pourquoi cette question ?',
  usYes: 'Cette situation est prévue',
  usYesText: 'Elle est traitée avec votre conseiller ou avec notre équipe.',
  us: 'Êtes-vous citoyen américain ou résident fiscal des États-Unis ?',
  yes: 'Oui',
  no: 'Non',
  pepTitle: 'Fonction publique importante',
  pepSelf: 'Exercez-vous une fonction publique importante ?',
  pepSelfHelp: 'Par exemple : ambassadeur.',
  pepClose: 'Est-ce le cas d’un proche ?',
  pep: {
    close: 'Précisions sur ce proche',
    self: 'Précisions sur votre fonction',
    name: 'Prénom et nom',
    link: 'Votre lien avec cette personne',
    links: [{ value: 'parent', label: 'Père ou mère' }],
    function: 'Fonction',
    country: 'Pays',
    started: 'Début de la fonction',
    ended: 'Fin de la fonction',
    ongoing: 'Toujours en fonction',
    note: 'Ces précisions sont lues uniquement par l’équipe conformité.',
    dateHelp: 'JJ/MM/AAAA',
    dateError: 'Au format JJ/MM/AAAA.',
  },
  certTitle: 'Votre certification',
  cert: 'Je certifie ces informations',
  certText: 'Cette déclaration couvre…',
  help: {
    title: 'Aide : résidence fiscale',
    unsure: 'En droit français…',
    home: 'votre foyer…',
    work: 'votre activité…',
    interests: 'vos intérêts…',
    treaty: 'Une convention…',
    answered: 'J’ai ma réponse',
    still: 'Je ne suis toujours pas sûre',
    stillNote: 'Si vous n’êtes toujours pas sûre…',
    note: 'Cette aide vous informe.',
    tin: {
      title: 'Aide : numéro fiscal',
      where: 'Où trouver votre numéro fiscal ?',
      france: 'En France…',
      notice: 'sur votre avis…',
      taxReturn: 'sur votre déclaration…',
      online: 'impots.gouv.fr',
      other: 'Pour un autre pays',
      otherText: 'Chaque pays…',
      none: 'Vous ne le trouvez pas ?',
      noneText: 'Choisissez « Je n’ai pas de numéro ».',
    },
    us: {
      title: 'Aide : États-Unis',
      why: 'Les États-Unis imposent…',
      who: 'Êtes-vous concernée ?',
      whoText: 'Oui, en général…',
      items: ['vous avez la nationalité américaine…'],
    },
    pep: {
      title: 'Aide : fonction publique importante',
      why: 'La loi contre le blanchiment…',
      functions: 'Les fonctions concernées',
      items: ['chef d’État…'],
      close: 'Un proche, un associé proche',
      closeText: 'Un proche : …',
    },
  },
}

const saved = () => vi.fn<Save>(async () => ({ ok: true as const, at: '2026-11-30T09:56:00.000Z' }))

function mount(
  tax: Save,
  pep: Save,
  proposed: boolean,
  given: {
    tax?: Record<string, unknown>
    pep?: Record<string, unknown>
    contact?: Parameters<typeof TaxStatus>[0]['contact']
  } = {},
) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() =>
    root?.render(
      <TaxStatus
        steps={[{ label: 'Résidence fiscale et statut', state: 'current' }]}
        next="/dossier/banque"
        tax={{
          initial: given.tax ?? (proposed ? { residences: [{ country: 'FR' }] } : {}),
          savedAt: null,
          save: tax,
          proposed,
        }}
        pep={{ initial: given.pep ?? {}, savedAt: null, save: pep }}
        countries={[
          { value: 'FR', label: 'France' },
          { value: 'BE', label: 'Belgique' },
          { value: 'PT', label: 'Portugal' },
          { value: 'LU', label: 'Luxembourg' },
          { value: 'MT', label: 'Malte' },
        ]}
        texts={TEXTS}
        journey={JOURNEY}
        contact={given.contact}
        locale="fr"
      />,
    ),
  )
}

const button = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === text) as HTMLElement
const radio = (name: string, text: string) =>
  [...document.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)].find(
    (r) => r.closest('label')?.textContent === text,
  ) as HTMLInputElement

describe('INV-44 Résidence fiscale et statut (D1 `ResidenceFiscale`)', () => {
  it('proposes the country of the address, and « Continuer » saves it', async () => {
    const tax = saved()
    const pep = saved()
    mount(tax, pep, true)
    expect((document.getElementById('inv-tax-country-0') as HTMLInputElement).value).toBe('France')
    expect(document.body.textContent?.includes('Proposé à partir de votre adresse fiscale.')).toBe(
      true,
    )
    await act(async () => button('Continuer').click())
    expect(tax).toHaveBeenCalledWith({ residences: [{ country: 'FR' }] })
    expect(pep).not.toHaveBeenCalled()
    expect(push).toHaveBeenCalledWith('/dossier/banque')
  })

  it('records « Je ne suis toujours pas sûre » from the help, and the client goes on', async () => {
    const tax = saved()
    mount(tax, saved(), false)
    act(() => button('Je ne suis pas sûre de ma résidence fiscale').click())
    expect(document.querySelector('.iv-help__foot')?.textContent).toBe('Cette aide vous informe.')
    act(() => button('Je ne suis toujours pas sûre').click())
    expect(document.querySelector('.iv-help')).toBeNull()
    await act(async () => {
      vi.advanceTimersByTime(SAVE_DELAY)
    })
    expect(tax).toHaveBeenLastCalledWith({ uncertain: true })
  })

  it('saves the status apart from the residence, each block whole', async () => {
    const tax = saved()
    const pep = saved()
    mount(tax, pep, false)
    act(() => radio('inv-tax-pep-self', 'Non').click())
    act(() => radio('inv-tax-pep-close', 'Non').click())
    act(() => radio('inv-tax-us', 'Non').click())
    await act(async () => {
      vi.advanceTimersByTime(SAVE_DELAY)
    })
    expect(pep).toHaveBeenLastCalledWith({ isPep: false, closeToPep: false })
    expect(tax).toHaveBeenLastCalledWith({ usPerson: false })
  })
})

const wait = async () => {
  await act(async () => {
    vi.advanceTimersByTime(SAVE_DELAY)
  })
}
const text = () => document.body.textContent ?? ''
const type = (id: string, value: string) =>
  act(() => {
    const input = document.getElementById(id) as HTMLInputElement
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setter?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })

describe('INV-44 more countries, no number (D1 `ResidenceFiscalePays`)', () => {
  const two = {
    residences: [
      { country: 'FR', tin: '0000000000042' },
      { country: 'BE', noTinReason: 'other', noTinOther: 'Document perdu' },
    ],
  }

  it('names each country, and asks why a country has no number', async () => {
    const tax = saved()
    mount(tax, saved(), false, { tax: two })
    const labels = [...document.querySelectorAll('label')].map((l) => l.textContent)
    expect(labels.includes('Votre numéro fiscal en France')).toBe(true)
    expect(text().includes('Deuxième pays')).toBe(true)
    expect(text().includes('Pourquoi n’avez-vous pas de numéro fiscal en Belgique ?')).toBe(true)
    expect(
      radio(
        document
          .querySelector('input[type="radio"][name^="inv-tax-reason-"]')
          ?.getAttribute('name') ?? '',
        'Autre raison',
      ).checked,
    ).toBe(true)
    act(() => button('J’ai un numéro').click())
    expect(text().includes('Pourquoi n’avez-vous pas de numéro fiscal')).toBe(false)
    await wait()
    expect(tax).toHaveBeenLastCalledWith({
      residences: [{ country: 'FR', tin: '0000000000042' }, { country: 'BE' }],
    })
  })

  it('« Je n’ai pas de numéro » drops the number for the reasons', async () => {
    const tax = saved()
    mount(tax, saved(), false, { tax: { residences: [{ country: 'FR', tin: '123' }] } })
    act(() => button('Je n’ai pas de numéro').click())
    expect(text().includes('Pourquoi n’avez-vous pas de numéro fiscal en France ?')).toBe(true)
    act(() =>
      radio(
        document
          .querySelector('input[type="radio"][name^="inv-tax-reason-"]')
          ?.getAttribute('name') ?? '',
        'Je ne l’ai pas encore reçu',
      ).click(),
    )
    await wait()
    expect(tax).toHaveBeenLastCalledWith({
      residences: [{ country: 'FR', noTinReason: 'not_yet_received' }],
    })
  })

  it('removes a country at once, and « Annuler » puts it back in its place', async () => {
    const tax = saved()
    const three = { residences: [...two.residences, { country: 'PT', tin: 'PT-1' }] }
    mount(tax, saved(), false, { tax: three })
    act(() => button('Retirer ce pays').click())
    expect(text().includes('Troisième pays')).toBe(false)
    expect(document.querySelector('.iv-toast')?.textContent?.includes('Pays retiré')).toBe(true)
    expect(document.activeElement?.id).toBe('inv-tax-add')
    await wait()
    expect(tax).toHaveBeenLastCalledWith({
      residences: [
        { country: 'FR', tin: '0000000000042' },
        { country: 'PT', tin: 'PT-1' },
      ],
    })
    act(() => button('Annuler').click())
    expect(document.querySelector('.iv-toast')).toBeNull()
    await wait()
    expect(tax).toHaveBeenLastCalledWith(three)
  })

  it('offers a second country inline in the first one’s help, then on its own row (D1 v199, v202)', () => {
    mount(saved(), saved(), false, { tax: { residences: [{ country: 'FR' }] } })
    const inline = () =>
      document.querySelector('#inv-tax-add')?.closest('.iv-field__help') !== null &&
      document.querySelector('#inv-tax-add')?.closest('.iv-field__help') !== undefined
    expect(inline()).toBe(true)
    expect(text().includes('Jusqu’à 5 pays.')).toBe(false)
    act(() => button('Ajouter un autre pays').click())
    expect(inline()).toBe(false)
    expect(text().includes('Jusqu’à 5 pays.')).toBe(true)
  })

  it('adds up to five countries, then the button goes', async () => {
    const tax = saved()
    mount(tax, saved(), false, { tax: { residences: [{ country: 'FR' }] } })
    for (let n = 0; n < 4; n++) act(() => button('Ajouter un autre pays').click())
    expect(text().includes('Cinquième pays')).toBe(true)
    expect(button('Ajouter un autre pays')).toBeUndefined()
    expect(document.activeElement?.id.startsWith('inv-tax-country-')).toBe(true)
    await wait()
    expect(tax).toHaveBeenLastCalledWith({ residences: [{ country: 'FR' }, {}, {}, {}, {}] })
  })
})

describe('INV-44 the helps, the United States, a function (D1 v202)', () => {
  it('opens the help its link answers, each with its own title', () => {
    mount(saved(), saved(), false)
    act(() => button('Où le trouver ?').click())
    expect(document.querySelector('.iv-help__title')?.textContent).toBe('Aide : numéro fiscal')
    expect(document.querySelector('.iv-help .is-target h4')?.textContent).toBe(
      'Où trouver votre numéro fiscal ?',
    )
    expect(document.querySelector('.iv-help__foot')).toBeNull()
    const whys = [...document.querySelectorAll('button')].filter(
      (b) => b.textContent === 'Pourquoi cette question ?',
    )
    act(() => whys[0]?.click())
    expect(document.querySelector('.iv-help__title')?.textContent).toBe('Aide : États-Unis')
    expect(document.querySelector('.iv-help__foot')?.textContent).toBe('Cette aide vous informe.')
    act(() => whys[1]?.click())
    expect(document.querySelector('.iv-help__title')?.textContent).toBe(
      'Aide : fonction publique importante',
    )
    expect(whys[1]?.getAttribute('aria-expanded')).toBe('true')
  })

  it('« Oui » on the United States says the situation is provided for', () => {
    mount(saved(), saved(), false)
    expect(text().includes('Cette situation est prévue')).toBe(false)
    act(() => radio('inv-tax-us', 'Oui').click())
    expect(
      document.querySelector('.iv-outcome')?.textContent?.includes('Cette situation est prévue'),
    ).toBe(true)
  })

  // D1 v212 `ResidenceFiscaleEtatsUnisContact`: the Outcome's button opens the box in the step.
  const CONTACT = {
    email: 'i•••••@exemple.fr',
    phone: '+33 6 •• •• •• 42',
    texts: {
      title: 'Être contactée',
      message: 'Votre message (facultatif)',
      placeholder: 'Précisez votre situation',
      how: 'Comment souhaitez-vous être contactée ?',
      email: 'Par e-mail',
      phone: 'Par téléphone',
      ask: 'Demander à être contactée',
      caption: 'Votre demande est transmise à nos équipes.',
      kept: 'Votre dossier reste enregistré : rien n’est perdu.',
      sent: 'Votre demande est envoyée',
      open: 'Votre demande est en cours',
      when: 'Envoyée le {{date}} à {{time}}.',
      reaches: 'Un conseiller vous contacte',
      willReach: 'Vous serez contactée',
      by: { email: 'par e-mail', phone: 'par téléphone' },
      to: { email: ', à {{to}}.', phone: ', au {{to}}.' },
      again: 'Une nouvelle demande sera possible une fois celle-ci traitée.',
      failed: 'Échec.',
      noPhone: 'Pas de téléphone.',
    },
  }

  it('« Demander à être contactée » opens the box under the Outcome, which loses its button', async () => {
    const ask = vi.fn(async () => ({ ok: true as const, at: '2026-11-25T10:20:00.000Z' }))
    mount(saved(), saved(), false, { contact: { ...CONTACT, open: null, ask } })
    act(() => radio('inv-tax-us', 'Oui').click())
    expect(document.querySelector('h3')).toBeNull()
    act(() => button('Demander à être contactée').click())
    expect(document.querySelector('h3')?.textContent).toBe('Être contactée')
    // One button left: the box's own, and the message has the focus.
    expect(
      [...document.querySelectorAll('button')].filter(
        (b) => b.textContent === 'Demander à être contactée',
      ).length,
    ).toBe(1)
    expect(document.activeElement?.id).toBe('inv-contact-message')
    await act(async () => button('Demander à être contactée').click())
    expect(ask).toHaveBeenCalledWith({ channel: 'email', message: '' })
    expect(text().includes('Votre demande est envoyée')).toBe(true)
  })

  it('a request still open shows in the box at once, with no button', () => {
    mount(saved(), saved(), false, {
      tax: { usPerson: true },
      contact: {
        ...CONTACT,
        open: { requestedAt: '2026-11-25T10:20:00.000Z', channel: 'phone' },
        ask: vi.fn(),
      },
    })
    expect(text().includes('Votre demande est en cours')).toBe(true)
    expect(text().includes('par téléphone, au +33 6 •• •• •• 42.')).toBe(true)
    expect(button('Demander à être contactée')).toBeUndefined()
  })

  it('asks the details of a relative’s function, and drops them with the « Oui »', async () => {
    const pep = saved()
    mount(saved(), pep, false)
    act(() => radio('inv-tax-pep-close', 'Oui').click())
    expect(text().includes('Précisions sur ce proche')).toBe(true)
    expect(document.getElementById('inv-tax-pep-function')).toBeNull()
    type('inv-tax-rel-name', 'Bernard Kervella')
    type('inv-tax-rel-function', 'Ambassadeur')
    type('inv-tax-rel-started', '01/09/2021')
    type('inv-tax-rel-ended', '31/02/2024')
    act(() =>
      (document.getElementById('inv-tax-rel-ended') as HTMLInputElement).dispatchEvent(
        new FocusEvent('focusout', { bubbles: true }),
      ),
    )
    expect(text().includes('Au format JJ/MM/AAAA.')).toBe(true)
    await wait()
    expect(pep).toHaveBeenLastCalledWith({
      closeToPep: true,
      relative: { name: 'Bernard Kervella', function: 'Ambassadeur', startedOn: '2021-09-01' },
    })
    act(() => radio('inv-tax-pep-close', 'Non').click())
    expect(document.getElementById('inv-tax-rel-name')).toBeNull()
    await wait()
    expect(pep).toHaveBeenLastCalledWith({ closeToPep: false })
  })

  it('asks both functions at once when both answers are « Oui », each in its block', async () => {
    const pep = saved()
    mount(saved(), pep, false)
    act(() => radio('inv-tax-pep-self', 'Oui').click())
    act(() => radio('inv-tax-pep-close', 'Oui').click())
    expect(text().includes('Précisions sur votre fonction')).toBe(true)
    expect(text().includes('Précisions sur ce proche')).toBe(true)
    type('inv-tax-pep-function', 'Maire')
    type('inv-tax-rel-name', 'Bernard Kervella')
    type('inv-tax-rel-function', 'Ambassadeur')
    await wait()
    expect(pep).toHaveBeenLastCalledWith({
      isPep: true,
      closeToPep: true,
      details: { function: 'Maire' },
      relative: { name: 'Bernard Kervella', function: 'Ambassadeur' },
    })
    act(() => radio('inv-tax-pep-self', 'Non').click())
    expect(document.getElementById('inv-tax-pep-function')).toBeNull()
    expect(document.getElementById('inv-tax-rel-function') !== null).toBe(true)
    await wait()
    expect(pep).toHaveBeenLastCalledWith({
      isPep: false,
      closeToPep: true,
      relative: { name: 'Bernard Kervella', function: 'Ambassadeur' },
    })
  })

  it('« Toujours en fonction » turns the end date off and drops it', async () => {
    const pep = saved()
    mount(saved(), pep, false, {
      pep: {
        isPep: true,
        details: { function: 'Maire', startedOn: '2020-03-01', endedOn: '2026-03-01' },
      },
    })
    const end = () => document.getElementById('inv-tax-pep-ended') as HTMLInputElement
    expect(end().value).toBe('01/03/2026')
    const ongoing = [...document.querySelectorAll('label.iv-check')]
      .find((l) => l.textContent === 'Toujours en fonction')
      ?.querySelector('input') as HTMLInputElement
    act(() => ongoing.click())
    expect(end().disabled).toBe(true)
    await wait()
    expect(pep).toHaveBeenLastCalledWith({
      isPep: true,
      details: { function: 'Maire', startedOn: '2020-03-01' },
    })
  })
})

describe('the head of two blocks saved apart', () => {
  const v = (state: 'saving' | 'saved' | 'error', at: string | null) => ({ state, at, fields: {} })
  it('says the failure first, then a save under way, else the later time', () => {
    expect(bothViews(v('saved', 'a'), v('error', 'b')).state).toBe('error')
    expect(bothViews(v('saving', 'a'), v('saved', 'b')).state).toBe('saving')
    expect(
      bothViews(v('saved', '2026-11-30T09:00:00Z'), v('saved', '2026-11-30T10:00:00Z')).at,
    ).toBe('2026-11-30T10:00:00Z')
  })
})

describe('#954 INV-106 opened from « Résidence fiscale et statut » (D1 suite v12 `MiseAJourFiscalite`)', () => {
  const EDIT = {
    move: {
      text: 'Vous partez vivre dans un autre pays ?',
      label: 'Je m’installe',
      href: '/profil?coordonnees=1',
    },
    review: 'Ce changement est revu par l’équipe conformité de 1vest.',
    left: 'Vous avez quitté cette fonction il y a moins d’un an ?',
  }
  const editMount = (pep: Save, initial: Record<string, unknown>) => {
    document.body.innerHTML = '<div></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
    act(() =>
      root?.render(
        <TaxStatus
          inline
          tax={{
            initial: { residences: [{ country: 'FR' }] },
            savedAt: null,
            save: saved(),
            proposed: false,
          }}
          pep={{ initial, savedAt: null, save: pep }}
          countries={[{ value: 'FR', label: 'France' }]}
          texts={TEXTS}
          edit={EDIT}
          locale="fr"
        />,
      ),
    )
  }
  const says = (t: string) => document.body.textContent?.includes(t) ?? false

  it('in place: the PEP questions saved apart, and the way to a move abroad', async () => {
    const pep = saved()
    editMount(pep, { isPep: false, closeToPep: false })
    const move = [...document.querySelectorAll('a')].find((a) => a.textContent === 'Je m’installe')
    expect(move?.getAttribute('href')).toBe('/profil?coordonnees=1')
    expect(says('Fonction publique importante')).toBe(true)
    // Nothing changed: no word of a review.
    expect([says(EDIT.review), says(EDIT.left)]).toEqual([false, false])
    act(() => radio('inv-tax-pep-close', 'Oui').click())
    await act(async () => {
      vi.advanceTimersByTime(SAVE_DELAY)
    })
    expect(pep).toHaveBeenLastCalledWith({ isPep: false, closeToPep: true })
    // Becoming exposed by a relative: compliance reviews it.
    expect(says(EDIT.review)).toBe(true)
  })

  it('no longer exposed: the year after the function’s end is said, not the review', () => {
    editMount(saved(), { isPep: true, closeToPep: false, details: { function: 'Maire' } })
    expect(says(EDIT.left)).toBe(false)
    act(() => radio('inv-tax-pep-self', 'Non').click())
    expect([says(EDIT.left), says(EDIT.review)]).toEqual([true, false])
  })

  it('inline without `edit` (a move declared): no PEP questions, as before', () => {
    document.body.innerHTML = '<div></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
    act(() =>
      root?.render(
        <TaxStatus
          inline
          tax={{ initial: {}, savedAt: null, save: saved(), proposed: false }}
          countries={[{ value: 'FR', label: 'France' }]}
          texts={TEXTS}
          locale="fr"
        />,
      ),
    )
    expect(document.getElementById('inv-tax-pep')).toBe(null)
    expect(says(EDIT.move.text)).toBe(false)
  })
})
