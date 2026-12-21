// INV-46 and INV-47 in a DOM (happy-dom), as D1 v209 draws them: a question's own help, « Aucun
// de ces placements » alone, E3 only after an E2 that is not « Aucun », the reminder of her
// situation above O1, the answers sent once; an ELTIF not suitable held until she consents.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { JourneyTexts } from '../journey'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const push = vi.fn()
const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }))
vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const { Test } = await import('./test')
const { questionsOf, KNOWLEDGE } = await import('../../lib/test')
const { texts } = await import('../../lib/text')

let root: Root | undefined
beforeEach(() => {
  push.mockClear()
  refresh.mockClear()
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

const x = texts('fr')
const JOURNEY: JourneyTexts = {
  railTitle: 'Votre souscription',
  railLabel: 'Étapes du parcours',
  later: 'Reprendre plus tard',
  mobile: 'Continuer sur mobile',
  next: 'Continuer',
  handoverTitle: 'Sur votre téléphone',
  handoverBody: 'Scannez ce code.',
  close: 'Fermer',
}
const TEXTS = {
  title: 'Test du caractère approprié',
  resultTitle: 'Résultat du test',
  retryTitle: 'Avant votre second essai',
  parts: {
    knowledge: 'Connaissances',
    experience: 'Expérience',
    objectives: 'Objectifs',
    sustainability: 'Durabilité',
  },
  answers: { one: '{{n}} réponse sur {{total}}', other: '{{n}} réponses sur {{total}}' },
  questions: { one: '{{n}} question', other: '{{n}} questions' },
  why: { title: 'À quoi sert ce questionnaire', law: 'La loi.', advice: 'Pas de conseil.' },
  partsTitle: 'Les trois parties',
  situation: {
    title: 'Votre situation financière',
    lead: 'Reprise.',
    edit: 'Modifier ma situation',
  },
  objectives: {
    title: 'Avant les questions sur vos objectifs',
    body: 'Rappel de votre situation financière.',
    edit: 'Modifier',
  },
  see: 'Voir le résultat',
  failed: 'Vos réponses n’ont pas été enregistrées.',
  banner: { title: 'Résultat : non adapté', body: 'Vous pouvez tout de même continuer.' },
  pointsTitle: 'Les motifs',
  means: {
    title: 'Ce que ce résultat veut dire',
    lines: ['Vous pouvez continuer votre souscription.', 'Si votre situation change.'],
  },
  declare: { title: 'Votre déclaration', label: 'J’ai compris.', help: 'Enregistrée.' },
  consent: {
    title: 'Votre accord',
    label: 'J’ai compris que ce fonds n’est pas considéré comme adapté à ma situation.',
    help: 'Cet accord est enregistré avec sa date et son heure.',
  },
  second: { title: 'Votre second essai', body: 'Seules les cinq questions.', go: 'Répondre' },
  why2: { title: 'Pourquoi', body: 'Après vos deux essais.' },
  statement: {
    title: 'Votre déclaration d’adéquation',
    name: 'Déclaration',
    body: 'Elle reprend.',
  },
  s2: {
    share: 'Part minimale du fonds',
    shareValue: 'Au moins {{n}} %',
    choose: 'Choisir',
    topics: 'Sur quels sujets ?',
    topic: {
      climate: 'Climat et environnement',
      social: 'Questions sociales et de personnel, droits humains',
      anti_corruption: 'Lutte contre la corruption',
    },
    note: 'Ces préférences sont gardées dans votre dossier.',
    errors: {
      none: 'Choisissez au moins un critère, ou revenez à la question précédente pour répondre « Non ».',
      share: 'Choisissez la part minimale.',
      topic: 'Choisissez au moins un sujet.',
    },
  },
  sustainability: {
    title: 'Vos préférences en matière de durabilité',
    gap: 'Ce fonds ne correspond pas à vos préférences en matière de durabilité',
    lead: 'Pour souscrire, vous pouvez adapter vos préférences pour cette seule souscription.',
    adapt: 'J’adapte mes préférences en matière de durabilité pour cette souscription.',
    locked: 'Cochez la case sur la durabilité pour continuer',
    wait: 'Vous pourrez continuer votre souscription une fois la case sur la durabilité cochée, plus haut.',
  },
  reread: 'Relire la fiche du fonds',
  funds: 'Les fiches des fonds restent consultables',
  home: 'Revenir à l’accueil',
  next: 'Continuer',
  risk: 'Investir présente des risques.',
}

function mount(props: Partial<Parameters<typeof Test>[0]>) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  const take = vi.fn(async () => ({ ok: true }))
  const acknowledge = vi.fn(async () => ({ ok: true }))
  act(() =>
    root?.render(
      <Test
        view="questions"
        questions={questionsOf(['E1', 'E2', 'E3', 'E4', 'O1'], 'evergreen', 8, 'f', x)}
        retryQuestions={questionsOf(KNOWLEDGE, 'evergreen', 8, 'f', x)}
        kept={{}}
        situation={[]}
        situationHref="/souscrire/s1/situation"
        facts={[]}
        points={[]}
        review={[]}
        acknowledged={false}
        fundHref="/souscrire/fonds/f1"
        next="/souscrire/s1/recapitulatif"
        take={take}
        acknowledge={acknowledge}
        steps={[]}
        texts={TEXTS}
        journey={JOURNEY}
        locale="fr"
        {...props}
      />,
    ),
  )
  return { take, acknowledge }
}

const plain = (text: string | null | undefined) => (text ?? '').replace(/[  ]/g, ' ')
const legend = () => plain(document.querySelector('.iv-quiz__q > legend')?.textContent)
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)
const answer = (label: string) =>
  [...document.querySelectorAll<HTMLInputElement>('.iv-quiz__q input')].find(
    (input) => plain(input.closest('label')?.textContent).trim() === label,
  )
const pick = (label: string) => {
  const input = answer(label)
  if (!input) throw new Error(`no answer « ${label} »`)
  act(() => input.click())
}
const go = async (label = 'Suivant') => {
  const b = button(label)
  if (!b) throw new Error(`no button « ${label} »`)
  await act(async () => b.click())
}

describe('Test, the questions', () => {
  it('walks E1 to O1, leaves E3 out after « Aucun », and sends the answers once', async () => {
    const { take } = mount({})
    expect(legend().includes('Quels placements avez-vous détenus')).toBe(true)
    // French takes the singular for none.
    expect(document.body.textContent?.includes('0 réponse sur')).toBe(true)
    expect(document.body.textContent?.includes('0 réponses')).toBe(false)
    expect(plain(document.querySelector('.iv-quiz__q .iv-field__help')?.textContent)).toBe(
      'Plusieurs réponses possibles. « Aucun de ces placements » décoche les autres.',
    )
    pick('Actions')
    pick('Obligations')
    pick('Aucun de ces placements')
    expect(answer('Actions')?.checked).toBe(false)
    expect(answer('Aucun de ces placements')?.checked).toBe(true)
    pick('Actions')
    expect(answer('Aucun de ces placements')?.checked).toBe(false)
    await go()
    expect(legend().includes('Combien d’investissements non cotés')).toBe(true)
    pick('Aucun')
    await go()
    expect(legend().includes('travaillé au moins un an dans la finance')).toBe(true)
    expect(document.body.textContent?.includes('Avant les questions sur vos objectifs')).toBe(false)
    pick('Non')
    await go()
    expect(legend().includes('au moins 8 ans')).toBe(true)
    expect(document.body.textContent?.includes('Avant les questions sur vos objectifs')).toBe(true)
    pick('Je ne suis pas sûre')
    expect(take).not.toHaveBeenCalled()
    await go('Voir le résultat')
    expect(take).toHaveBeenCalledTimes(1)
    expect(take).toHaveBeenCalledWith({ E1: ['shares'], E2: '0', E4: 'no', O1: 'not_sure' })
  })

  it('a 409 (an ELTIF the house refused) reads the step again, and says no failure', async () => {
    const take = vi.fn(async () => ({ ok: false, closed: true }))
    mount({ take, questions: questionsOf(['O1'], 'evergreen', 8, 'f', x) })
    pick('Je ne suis pas sûre')
    await go('Voir le résultat')
    expect(take).toHaveBeenCalledTimes(1)
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(document.body.textContent?.includes(TEXTS.failed)).toBe(false)
  })

  it('keeps each answer as it is chosen, and shows the time core gives back', async () => {
    const keep = vi.fn(async (_: Record<string, unknown>) => ({
      ok: true,
      savedAt: '2026-11-30T10:12:00.000Z',
    }))
    mount({ keep, saved: '10:00' })
    const time = () => plain(document.querySelector('.iv-save')?.textContent)
    expect(time().includes('10:00')).toBe(true)
    await act(async () => answer('Actions')?.click())
    expect(keep).toHaveBeenLastCalledWith({ E1: ['shares'] })
    expect(time().includes('11:12')).toBe(true)
    // Unticked to nothing: the answer is dropped, not kept as an empty list.
    await act(async () => answer('Actions')?.click())
    expect(keep).toHaveBeenLastCalledWith({ E1: null })
  })

  it('an earlier answer coming back late does not set the time', async () => {
    const late: ((v: { ok: boolean; savedAt?: string }) => void)[] = []
    const keep = vi.fn(
      () => new Promise<{ ok: boolean; savedAt?: string }>((resolve) => late.push(resolve)),
    )
    mount({ keep, saved: '10:00' })
    const time = () => plain(document.querySelector('.iv-save')?.textContent)
    pick('Actions')
    pick('Obligations')
    await act(async () => late[1]?.({ ok: true, savedAt: '2026-11-30T10:13:00.000Z' }))
    await act(async () => late[0]?.({ ok: true, savedAt: '2026-11-30T10:12:00.000Z' }))
    expect(time().includes('11:13')).toBe(true)
    // A failure (the route not served yet) leaves the time as it was.
    pick('Fonds (OPCVM, ETF)')
    await act(async () => late[2]?.({ ok: false }))
    expect(time().includes('11:13')).toBe(true)
  })

  it('opens on the answers kept from her last visit', async () => {
    const { take } = mount({
      questions: questionsOf(['E4', 'O1'], 'evergreen', 8, 'f', x),
      draft: { E4: 'no' },
    })
    expect(answer('Non')?.checked).toBe(true)
    await go()
    pick('Oui')
    await go('Voir le résultat')
    expect(take).toHaveBeenCalledWith({ E4: 'no', O1: 'yes' })
  })

  it('asks E3 after an E2 that is not « Aucun », and drops it if E2 turns to « Aucun »', async () => {
    const { take } = mount({})
    pick('Actions')
    await go()
    pick('1 ou 2')
    await go()
    expect(legend().includes('Pour quel montant habituel')).toBe(true)
    pick('De 5 000 à 20 000 €')
    await go('Précédent')
    pick('Aucun')
    await go()
    expect(legend().includes('travaillé au moins un an dans la finance')).toBe(true)
    pick('Oui')
    await go()
    pick('Oui')
    await go('Voir le résultat')
    expect(take).toHaveBeenCalledWith({ E1: ['shares'], E2: '0', E4: 'yes', O1: 'yes' })
  })
})

describe('Test, an ELTIF found suitable (D1 v214 `TestEltifAdapte`)', () => {
  it('shows what to keep in mind, then its statement, then what the result means', () => {
    mount({
      view: 'appropriate',
      points: [{ title: 'La durée de ce fonds', body: 'Pas de date de fin.' }],
      statement: { href: '/documents/d1', meta: 'Établie le 25/11/2026 · PDF' },
    })
    const heads = [...document.querySelectorAll('h2')].map((h) => h.textContent)
    const at = (title: string) => heads.indexOf(title)
    expect(at(TEXTS.pointsTitle) >= 0).toBe(true)
    expect(at(TEXTS.pointsTitle) < at(TEXTS.statement.title)).toBe(true)
    expect(at(TEXTS.statement.title) < at(TEXTS.means.title)).toBe(true)
    expect(document.querySelector('a[href="/documents/d1"]')).not.toBeNull()
    // Nothing to agree to: « Continuer » goes on.
    expect(document.querySelector('#inv-test-consent')).toBeNull()
  })
})

describe('Test, an ELTIF not suitable', () => {
  const consent = {
    view: 'consent' as const,
    points: [{ title: 'Vos connaissances', body: 'Plusieurs réponses.' }],
    statement: { href: '/documents/d1', meta: 'Établie le 25/11/2026 · PDF' },
  }

  it('shows the motives and the statement, and holds « Continuer » until she consents', async () => {
    const { acknowledge } = mount(consent)
    expect(document.body.textContent?.includes('Les motifs')).toBe(true)
    expect(document.querySelector('a[href="/documents/d1"]') !== null).toBe(true)
    const next = button('Continuer')
    expect(next?.getAttribute('aria-disabled')).toBe('true')
    await act(async () => next?.click())
    expect(acknowledge).not.toHaveBeenCalled()
    const box = document.getElementById('inv-test-consent') as HTMLInputElement
    act(() => box.click())
    expect(button('Continuer')?.getAttribute('aria-disabled')).toBe(null)
    await act(async () => button('Continuer')?.click())
    expect(acknowledge).toHaveBeenCalledTimes(1)
    expect(push).toHaveBeenCalledWith('/souscrire/s1/recapitulatif')
  })

  it('goes on without asking again once she has consented', async () => {
    const { acknowledge } = mount({ ...consent, acknowledged: true })
    expect((document.getElementById('inv-test-consent') as HTMLInputElement).checked).toBe(true)
    await act(async () => button('Continuer')?.click())
    expect(acknowledge).not.toHaveBeenCalled()
    expect(push).toHaveBeenCalledWith('/souscrire/s1/recapitulatif')
  })
})

describe('Test, the foot of a result (D1 v209)', () => {
  const foot = () =>
    [...document.querySelectorAll('.iv-journey__foot button, .iv-journey__foot a')].map(
      (b) => b.textContent,
    )
  it('a stop keeps « Revenir à l’accueil » alone, secondary, at the start of the foot', () => {
    for (const view of ['blocked', 'refused'] as const) {
      mount({ view })
      expect(foot()).toEqual(['Revenir à l’accueil'])
      const out = document.querySelector('.iv-journey__foot .iv-button')
      expect([
        out?.classList.contains('iv-button--secondary'),
        out?.classList.contains('iv-journey__next'),
      ]).toEqual([true, false])
      act(() => root?.unmount())
      root = undefined
    }
  })

  it('the second try keeps « Reprendre plus tard », and no « Continuer sur mobile »', () => {
    mount({ view: 'retry' })
    expect(foot().includes('Reprendre plus tard')).toBe(true)
    expect(foot().includes('Continuer sur mobile')).toBe(false)
  })

  it('a result to go on with keeps both', () => {
    mount({ view: 'appropriate' })
    expect(foot().includes('Reprendre plus tard')).toBe(true)
    expect(foot().includes('Continuer sur mobile')).toBe(true)
    expect(
      document.querySelector('.iv-journey__next')?.classList.contains('iv-button--primary'),
    ).toBe(true)
  })
})

describe('Test, « Remplir avec un exemple » (DL-08)', () => {
  it('takes the guide’s answers as her own choices and keeps them as the draft', async () => {
    const keep = vi.fn(async () => ({ ok: true }))
    mount({ keep })
    act(() => {
      window.dispatchEvent(
        new CustomEvent('ez:fill-block', {
          detail: {
            kind: 'suitability_test',
            data: { E1: ['shares', 'funds'], E2: '1_2', E4: 'no', K1: 7 },
          },
        }),
      )
    })
    expect(answer('Actions')?.checked).toBe(true)
    // Only answers: a value that is no code's string is dropped.
    expect(keep).toHaveBeenCalledWith({ E1: ['shares', 'funds'], E2: '1_2', E4: 'no' })
    await go()
    expect(legend().includes('Combien d’investissements non cotés')).toBe(true)
    expect(document.querySelector<HTMLInputElement>('.iv-quiz__q input:checked')).toBeTruthy()
  })

  it('takes nothing of another block', () => {
    const keep = vi.fn(async () => ({ ok: true }))
    mount({ keep })
    act(() => {
      window.dispatchEvent(
        new CustomEvent('ez:fill-block', {
          detail: { kind: 'identity', data: { E1: ['shares'] } },
        }),
      )
    })
    expect(answer('Actions')?.checked).toBe(false)
    expect(keep).not.toHaveBeenCalled()
  })
})

/** #35, D1 (suite) v35: question 13 « Durabilité » and its second screen, an ELTIF's alone. */
describe('Test, sustainability preferences', () => {
  const box = (start: string) =>
    [...document.querySelectorAll<HTMLInputElement>('.iv-quiz__q input')].find((input) =>
      plain(input.closest('label')?.textContent).startsWith(start),
    )
  const tick = (start: string) => {
    const input = box(start)
    if (!input) throw new Error(`no box « ${start} »`)
    act(() => input.click())
  }
  const choose = (value: string) => {
    const select = document.querySelector('select') as HTMLSelectElement
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(
        select,
        value,
      )
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
  }
  const count = () => plain(document.querySelector('.iv-quiz__count')?.textContent)
  const errors = () =>
    [...document.querySelectorAll('.iv-field__error')].map((e) => plain(e.textContent))

  it('« Non » sends the result; S2 is never asked', async () => {
    const { take } = mount({ questions: questionsOf(['S1', 'S2'], 'evergreen', 8, 'f', x) })
    expect(legend().includes('respecte des préférences en matière de durabilité')).toBe(true)
    expect(count()).toBe('Question 1 sur 1')
    expect(document.body.textContent?.includes('Vous les choisissez à la question suivante.')).toBe(
      true,
    )
    // « Suivant », not « Voir le résultat »: « Oui » opens another screen.
    expect(Boolean(button('Suivant'))).toBe(true)
    pick('Non, je n’ai pas de préférence en matière de durabilité')
    await go()
    expect(take).toHaveBeenCalledWith({ S1: 'no' })
  })

  it('« Oui » opens 13 bis: a criterion’s detail under its box, each error by its field', async () => {
    const { take } = mount({ questions: questionsOf(['S1', 'S2'], 'evergreen', 8, 'f', x) })
    tick('Oui, je souhaite choisir un ou plusieurs critères')
    await go()
    expect(legend().includes('Quels critères ce placement doit-il respecter')).toBe(true)
    expect(count()).toBe('Question 1 sur 1, suite')
    expect(document.body.textContent?.includes('Ces préférences sont gardées')).toBe(true)
    // Their change from the profile is not built yet: the note does not promise it.
    expect(document.body.textContent?.includes('depuis votre profil')).toBe(false)
    // Nothing chosen.
    await go('Voir le résultat')
    expect(errors()).toEqual([
      'Choisissez au moins un critère, ou revenez à la question précédente pour répondre « Non ».',
    ])
    expect(document.getElementById('inv-s2')?.getAttribute('aria-describedby') === 'inv-S2-e').toBe(
      true,
    )
    expect(take).not.toHaveBeenCalled()
    // A share and the topics are asked of the criteria ticked.
    tick('Une part minimale d’investissements durables')
    tick('La prise en compte des principales incidences négatives')
    expect(document.querySelector('select')).toBeTruthy()
    await go('Voir le résultat')
    expect(errors()).toEqual(['Choisissez la part minimale.', 'Choisissez au moins un sujet.'])
    choose('10')
    tick('Climat et environnement')
    // A criterion unticked drops its detail from what is sent.
    tick('Une part minimale d’activités durables')
    tick('Une part minimale d’activités durables')
    await go('Voir le résultat')
    expect(errors()).toEqual([])
    expect(take).toHaveBeenCalledWith({
      S1: 'yes',
      S2: ['sfdr', 'pai'],
      S2_sfdr: '10',
      S2_pai: ['climate'],
    })
  })

  it('a gap keeps « Continuer » locked until she adapts her preferences, then sends it', async () => {
    const { acknowledge } = mount({
      view: 'appropriate',
      gap: { body: 'Vous souhaitez au moins 10 % d’investissements durables.', adapted: false },
      fundsHref: '/souscrire',
      fundsLabel: 'Revenir aux fonds',
    })
    expect(
      document.body.textContent?.includes('Cochez la case sur la durabilité pour continuer'),
    ).toBe(true)
    expect(Boolean(button('Revenir aux fonds'))).toBe(true)
    // Never « Vous pouvez continuer » above a locked « Continuer » (D1 (suite) v37, A1, A2).
    const means = () => document.getElementById('h-sens')?.parentElement?.textContent ?? ''
    expect(means().includes(TEXTS.sustainability.wait)).toBe(true)
    expect(means().includes('Vous pouvez continuer')).toBe(false)
    const next = button('Continuer')
    expect(next?.getAttribute('aria-disabled')).toBe('true')
    await act(async () => next?.click())
    expect(acknowledge).not.toHaveBeenCalled()
    const adapt = document.getElementById('inv-test-sustainability') as HTMLInputElement
    act(() => adapt.click())
    expect(means().includes('Vous pouvez continuer')).toBe(true)
    expect(means().includes(TEXTS.sustainability.wait)).toBe(false)
    await go('Continuer')
    expect(acknowledge).toHaveBeenCalledWith(true)
  })

  it('a result not suitable with a gap asks both boxes, sent at once', async () => {
    const { acknowledge } = mount({
      view: 'consent',
      gap: { body: 'Vous souhaitez au moins 10 % d’investissements durables.', adapted: false },
    })
    const consent = document.getElementById('inv-test-consent') as HTMLInputElement
    act(() => consent.click())
    expect(button('Continuer')?.getAttribute('aria-disabled')).toBe('true')
    act(() => (document.getElementById('inv-test-sustainability') as HTMLInputElement).click())
    await go('Continuer')
    expect(acknowledge).toHaveBeenCalledWith(true)
  })
})
