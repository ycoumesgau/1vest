// @vitest-environment happy-dom
// « Signaler cette réponse » (#1106, D1 suite v40): the foot of an answer, its dialog, the
// reason asked, the failure kept, « Réponse signalée » and the thanks once `core` holds it.

import { t } from '@1vest/i18n'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { answerHash, answerWords } from './report'
import { ReportAnswer } from './report-answer'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const say = (key: Parameters<typeof t>[0]) => t(key, 'fr')

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

const mount = (node: React.ReactNode) => {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
  return host
}
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)

describe('« Signaler cette réponse »', () => {
  it('names the button in full, asks a reason, keeps the choices on a failure, thanks once held', async () => {
    const asked: [string, string][] = []
    let succeed = false
    mount(
      <ReportAnswer
        reported={false}
        excerpt="Les frais de gestion sont de 1,80 % par an."
        onReport={async (reason, details) => {
          asked.push([reason, details])
          return succeed
        }}
        locale="fr"
      />,
    )
    const open = button(`${say('assistant.report.button')}${say('assistant.report.button.rest')}`)
    expect(open?.querySelector('.iv-sr')?.textContent).toBe(say('assistant.report.button.rest'))
    act(() => open?.click())
    expect(document.body.textContent?.includes('Les frais de gestion')).toBe(true)
    // « Envoyer » with no reason: the group in error, focus on it, nothing sent.
    await act(async () => button(say('assistant.report.send'))?.click())
    const group = document.querySelector('.iv-radiocards')
    expect(group?.classList.contains('iv-radiocards--error')).toBe(true)
    expect(group?.textContent?.includes(say('assistant.report.reason.missing'))).toBe(true)
    expect(document.activeElement?.getAttribute('type')).toBe('radio')
    expect(asked.length).toBe(0)
    const radios = [...document.querySelectorAll<HTMLInputElement>('input[type="radio"]')]
    expect(radios.length).toBe(3)
    act(() => radios[1]?.click())
    const area = document.querySelector('textarea') as HTMLTextAreaElement
    act(() => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
      set?.call(area, 'Le DIC dit 2 %.')
      area.dispatchEvent(new Event('input', { bubbles: true }))
    })
    // A failure: the banner, the dialog and the choices kept.
    await act(async () => button(say('assistant.report.send'))?.click())
    expect(asked).toEqual([['wrong', 'Le DIC dit 2 %.']])
    expect(document.body.textContent?.includes(say('assistant.report.failed.title'))).toBe(true)
    expect(radios[1]?.checked).toBe(true)
    expect((document.querySelector('textarea') as HTMLTextAreaElement).value).toBe(
      'Le DIC dit 2 %.',
    )
    // « Envoyer » again, held: the dialog closes, the thanks.
    succeed = true
    await act(async () => button(say('assistant.report.send'))?.click())
    expect(asked.length).toBe(2)
    expect(document.querySelector('.iv-dialog') === null).toBe(true)
    expect(document.body.textContent?.includes(say('assistant.report.sent'))).toBe(true)
  })

  it('says « Réponse signalée » with no button once reported', () => {
    const host = mount(
      <ReportAnswer reported excerpt="x" onReport={async () => true} locale="fr" />,
    )
    expect(host.textContent).toBe(say('assistant.report.done'))
    expect(host.querySelector('button') === null).toBe(true)
  })

  it('hashes the words as core does: text parts only, spacing collapsed', async () => {
    const parts = [
      { type: 'step-start' },
      { type: 'text', text: 'La valeur liquidative est publiée' },
      { type: 'tool-explain_term', toolCallId: 'x' },
      { type: 'text', text: 'chaque trimestre.' },
    ]
    expect(answerWords(parts)).toBe('La valeur liquidative est publiée\n\nchaque trimestre.')
    // The same digest as `core`'s answerHash of these words (reports.db.test.ts asserts it too).
    expect(await answerHash(parts)).toBe(
      'eb773e9e920764b5453d1ce06d8dbcead28a10b67e7b1b97472cecb1ee4a2837',
    )
  })
})
