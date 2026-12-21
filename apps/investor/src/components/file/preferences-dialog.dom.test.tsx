// #1110 « Modifier mes préférences » (D1 (suite) v37 `DurabiliteSuite`, B2 to B4): the dialog
// prefilled from her preferences, « Non » hiding the criteria, the error of an empty 13 bis with
// the focus on it, and what is sent once the answers hold.

import { t } from '@1vest/i18n'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PreferenceAnswers } from '@/app/(espace)/profil/dossier/actions'
import { PreferencesDialog, type PreferencesTexts } from './preferences-dialog'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const say = (key: Parameters<typeof t>[0]) => t(key, 'fr')
const TEXTS: PreferencesTexts = {
  title: say('inv.test.sustainability.title'),
  S1: say('inv.prefs.S1'),
  S1help: say('inv.test.S1.help'),
  no: say('inv.test.S1.no'),
  yes: say('inv.test.S1.yes'),
  yesDesc: say('inv.prefs.S1.yes.desc'),
  S2: say('inv.prefs.S2'),
  S2help: say('inv.test.S2.help'),
  criteria: {
    taxonomy: { label: 'Taxinomie', description: '' },
    sfdr: { label: 'SFDR', description: '' },
    pai: { label: 'PAI', description: '' },
  },
  share: 'Part',
  shareValue: '{{n}} %',
  choose: 'Choisir',
  topics: 'Thèmes',
  topic: { climate: 'Climat', social: 'Social', anti_corruption: 'Corruption' },
  note: say('inv.prefs.note'),
  cancel: 'Annuler',
  save: say('inv.prefs.save'),
  errors: { none: say('inv.prefs.error.none'), share: 'Part ?', topic: 'Thème ?' },
  failed: say('inv.prefs.failed'),
}

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

type Save = (a: PreferenceAnswers) => Promise<{ ok: true } | { ok: false }>
const mount = (current: Parameters<typeof PreferencesDialog>[0]['current'], save: Save) => {
  const onSaved = vi.fn()
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <PreferencesDialog
        open
        current={current}
        texts={TEXTS}
        onClose={() => {}}
        onSaved={onSaved}
        save={save}
        locale="fr"
      />,
    ),
  )
  return { onSaved }
}
const input = (label: string) =>
  [...document.querySelectorAll('label')]
    .find((l) => l.textContent?.startsWith(label))
    ?.querySelector('input') ?? undefined
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)
const click = async (el: HTMLElement | undefined) => {
  await act(async () => {
    el?.click()
  })
}
const frame = () => act(() => new Promise((r) => requestAnimationFrame(() => r(undefined))))

describe('« Modifier mes préférences »', () => {
  it('opens on her preferences: « Oui », the SFDR criterion and its share', () => {
    mount({ sfdr: 10 }, vi.fn())
    expect(input(TEXTS.yes)?.checked).toBe(true)
    expect(input('SFDR')?.checked).toBe(true)
    expect(input('Taxinomie')?.checked).toBe(false)
    expect(document.body.textContent?.includes(TEXTS.note)).toBe(true)
  })

  it('opens on « Non » with no preference, and hides the criteria', () => {
    mount(null, vi.fn())
    expect(input(TEXTS.no)?.checked).toBe(true)
    expect(input('SFDR') === undefined).toBe(true)
  })

  it('refuses « Oui » with no criterion, says so and puts the focus on the first criterion', async () => {
    const save = vi.fn()
    mount({ pai: ['climate'] }, save)
    await click(input('PAI'))
    expect(input('PAI')?.checked).toBe(false)
    await click(button(TEXTS.save))
    await frame()
    expect(document.body.textContent?.includes(TEXTS.errors.none)).toBe(true)
    expect(document.activeElement === input('Taxinomie')).toBe(true)
    expect(save).not.toHaveBeenCalled()
  })

  it('puts the focus on the share she owes, not on the first criterion', async () => {
    const save = vi.fn()
    mount({ pai: ['climate'] }, save)
    await click(input('SFDR'))
    await click(button(TEXTS.save))
    await frame()
    const owed = document.querySelector('.inv-prefs-fault')
    expect(Boolean(owed?.contains(document.activeElement))).toBe(true)
    expect(save).not.toHaveBeenCalled()
  })

  it('sends « Non » alone, without the criteria she had, then closes', async () => {
    const save = vi.fn(async () => ({ ok: true as const }))
    const { onSaved } = mount({ sfdr: 10, pai: ['social'] }, save)
    await click(input(TEXTS.no))
    await click(button(TEXTS.save))
    expect(save).toHaveBeenCalledWith({ S1: 'no' })
    expect(onSaved).toHaveBeenCalledTimes(1)
  })

  it('sends a criterion with its detail and drops the detail of one taken off', async () => {
    const save = vi.fn(async () => ({ ok: true as const }))
    mount({ sfdr: 10, pai: ['social'] }, save)
    await click(input('SFDR'))
    await click(button(TEXTS.save))
    expect(save).toHaveBeenCalledWith({ S1: 'yes', S2: ['pai'], S2_pai: ['social'] })
  })

  it('keeps the dialog open with its banner when the save fails', async () => {
    const save = vi.fn(async () => ({ ok: false as const }))
    const { onSaved } = mount({ sfdr: 10 }, save)
    await click(button(TEXTS.save))
    expect(document.body.textContent?.includes(TEXTS.failed)).toBe(true)
    expect(onSaved).not.toHaveBeenCalled()
  })
})
