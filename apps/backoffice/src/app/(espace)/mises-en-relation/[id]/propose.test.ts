// @vitest-environment happy-dom
import { FILL_BLOCK_EVENT } from '@1vest/ui'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../actions', () => ({ proposeRelation: () => undefined }))
vi.mock('next/link', () => ({ default: (props: object) => createElement('a', props) }))

const { ProposeForm } = await import('./propose')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const FIRMS = [
  {
    id: 'firm-a',
    title: 'Cabinet A',
    desc: '',
    who: '',
    adviserHelp: '',
    meta: '',
    advisers: [{ id: 'adviser-a', name: 'Conseiller A' }],
  },
  {
    id: 'firm-b',
    title: 'Cabinet B',
    desc: '',
    who: '',
    adviserHelp: '',
    meta: '',
    disabled: true,
    advisers: [{ id: 'adviser-b', name: 'Conseiller B' }],
  },
]
const WORDS = Object.fromEntries(
  [
    'title',
    'firm',
    'firmHelp',
    'adviser',
    'adviserChoose',
    'message',
    'messageHelp',
    'messageWait',
    'submit',
    'cancel',
    'missingFirm',
    'missingAdviser',
    'missingMessage',
    'prepare',
  ].map((k) => [k, k]),
) as Parameters<typeof ProposeForm>[0]['words']

const render = async () => {
  const host = document.createElement('div')
  document.body.append(host)
  await act(async () =>
    createRoot(host).render(
      createElement(ProposeForm, {
        request: 'req-1',
        firms: FIRMS,
        messages: { 'firm-a': { 'adviser-a': 'Bonjour.' } },
        words: WORDS,
        locale: 'fr',
      }),
    ),
  )
  return host
}
const fill = (data: Record<string, string>, kind = 'introduction') =>
  act(async () => {
    window.dispatchEvent(new CustomEvent(FILL_BLOCK_EVENT, { detail: { kind, data } }))
  })
const posted = (host: HTMLElement) =>
  Object.fromEntries(
    [...new FormData(host.querySelector('form') as HTMLFormElement).entries()].map(([k, v]) => [
      k,
      String(v),
    ]),
  )

describe('BO-25-relation, « Remplir avec un exemple » (J4)', () => {
  it('takes the firm and its adviser at once, and the message follows', async () => {
    const host = await render()
    await fill({ firm: 'firm-a', adviser: 'adviser-a' })
    expect(posted(host)).toMatchObject({
      firm: 'firm-a',
      adviser: 'adviser-a',
      message: 'Bonjour.',
    })
  })

  it('takes neither a firm she declined, nor another kind of example', async () => {
    const host = await render()
    await fill({ firm: 'firm-b', adviser: 'adviser-b' })
    await fill({ firm: 'firm-a', adviser: 'adviser-a' }, 'identity')
    expect(posted(host).firm).toBe(undefined)
  })
})
