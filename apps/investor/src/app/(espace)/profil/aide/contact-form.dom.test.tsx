// INV-105's form in a DOM (happy-dom): v239's drawn states, sending, sent, the error with its
// message kept, an attachment too heavy, an LP's « Au nom de »; v280's (#803): the errors before
// sending, a message over 2 000 characters, a chosen file, the day's limit, an LP's request sent,
// a reader of one entity.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { texts } from '@/lib/text'
import type { SendAnswer } from './actions'
import { ContactForm, type ContactTexts } from './contact-form'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const x = texts('fr')
const T: ContactTexts = {
  title: x.say('inv.help.write.title'),
  lead: x.say('inv.help.write.lead'),
  onBehalf: x.say('inv.help.on_behalf'),
  groupDesc: x.say('inv.help.group.desc'),
  subject: x.say('inv.help.subject'),
  subjects: [
    { key: 'portfolio_documents', label: x.say('inv.help.subject.portfolio_documents') },
    { key: 'other', label: x.say('inv.help.subject.other') },
  ],
  message: x.say('inv.help.message'),
  placeholder: x.say('inv.help.message.placeholder'),
  attachment: x.say('inv.help.attachment'),
  attachmentSent: x.say('inv.help.attachment.sent'),
  none: x.say('inv.help.sent.none'),
  dropTitle: x.say('inv.help.drop.title'),
  dropHint: x.say('inv.help.drop.hint'),
  tooHeavy: x.say('inv.help.drop.too_heavy'),
  refused: x.say('inv.help.drop.refused'),
  nameTooLong: x.say('inv.help.drop.name_too_long'),
  chooseAnother: x.say('ui.file.choose_another'),
  size: x.say('inv.help.size'),
  progress: x.say('inv.help.drop.progress'),
  replace: x.say('inv.help.file.replace'),
  remove: x.say('inv.help.file.remove'),
  note: x.say('inv.help.note'),
  send: x.say('inv.help.send'),
  sending: x.say('inv.help.sending'),
  retry: x.say('inv.help.retry'),
  sentTitle: x.say('inv.help.sent.title'),
  sentBody: x.say('inv.help.sent.body'),
  reference: x.say('inv.help.sent.reference'),
  fictive: x.say('inv.help.sent.fictive'),
  sentOn: x.say('inv.help.sent.on'),
  sentAt: x.say('inv.help.sent.at'),
  again: x.say('inv.help.again'),
  downTitle: x.say('inv.help.down.title'),
  downBody: x.say('inv.help.down.body'),
  cappedBody: x.say('inv.help.capped.body'),
  errorSubject: x.say('inv.help.error.subject'),
  errorMessage: x.say('inv.help.error.message'),
  errorOnBehalf: x.say('inv.help.error.on_behalf'),
  tooLong: x.say('inv.help.error.too_long'),
  counter: x.say('inv.help.counter'),
}
const flat = (t: string) => t.replace(/[\u00a0\u202f]/g, ' ')

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

const SENT: SendAnswer = {
  ok: true,
  sent: {
    reference: 'DEM-2026-00017',
    createdAt: '2026-12-01T09:42:00.000Z',
    subject: 'portfolio_documents',
    message: 'Bonjour, quand la valeur ?',
    attachment: null,
  },
}

type Prepared =
  | { ok: true; key: string; url: string }
  | { ok: false; capped?: boolean; refused?: boolean }

function mount(
  send: (input: unknown) => Promise<SendAnswer>,
  onBehalf?: { id: string; name: string; group?: boolean }[],
  texts: ContactTexts = T,
  prepared: Prepared = { ok: false },
) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  const prepare = vi.fn(async (): Promise<Prepared> => prepared)
  act(() =>
    root?.render(
      <ContactForm
        texts={texts}
        onBehalf={onBehalf}
        prepare={prepare}
        send={send as never}
        locale="fr"
      />,
    ),
  )
  return { prepare }
}

const text = () => (document.body.textContent ?? '').replace(/[\u00a0\u202f]/g, ' ')
const radio = (label: string) =>
  [...document.querySelectorAll('label.iv-radiocard')]
    .find((l) => l.querySelector('.iv-radiocard__title')?.textContent === label)
    ?.querySelector('input') as HTMLInputElement
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) =>
    b.textContent?.includes(label),
  ) as HTMLButtonElement
async function type(value: string) {
  const area = document.querySelector('textarea') as HTMLTextAreaElement
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
  await act(async () => {
    setter?.call(area, value)
    area.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function click(el: HTMLElement) {
  await act(async () => {
    el.click()
  })
}
async function choose(name: string, size = 1.2 * 1024 * 1024) {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  const file = new File([new Uint8Array(1)], name, { type: 'application/pdf' })
  Object.defineProperty(file, 'size', { value: size })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}
/** v281: « Choisir un autre fichier » described by the error under the zone (#721 point 14). */
const described = () => {
  const error = document.querySelector('.iv-field--error > .iv-field__error')
  const by = document.querySelector('.iv-drop button')?.getAttribute('aria-describedby')
  return Boolean(error?.id) && by === error?.id
}
const frame = () =>
  act(async () => {
    await new Promise((r) => requestAnimationFrame(r))
  })
/** The bucket's upload, answered at once with `status` (happy-dom sends nothing). */
function bucket(status = 200) {
  class Upload {
    status = 0
    upload: { onprogress?: (e: unknown) => void } = {}
    onload?: () => void
    onerror?: () => void
    open() {}
    setRequestHeader() {}
    send() {
      this.status = status
      queueMicrotask(() => this.onload?.())
    }
  }
  vi.stubGlobal('XMLHttpRequest', Upload)
}

describe('the retail form', () => {
  it('asks a subject and a message before anything is sent', async () => {
    const send = vi.fn(async () => SENT)
    mount(send)
    expect(document.querySelectorAll('fieldset').length).toBe(1)
    await click(button(T.send))
    expect(send).not.toHaveBeenCalled()
    expect(text().includes(T.errorSubject)).toBe(true)
    expect(text().includes(T.errorMessage)).toBe(true)
    // « Envoyer » stays enabled; the focus is on the first field in error.
    expect(button(T.send).getAttribute('aria-disabled')).toBe(null)
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(r))
    })
    expect(document.activeElement === document.querySelector('input[name="sujet"]')).toBe(true)
    // Spaces alone are empty; each error leaves once its field is filled.
    await type('   ')
    await click(button(T.send))
    expect(text().includes(T.errorMessage)).toBe(true)
    await click(radio(x.say('inv.help.subject.other')))
    await type('Bonjour')
    expect(text().includes(T.errorSubject)).toBe(false)
    expect(text().includes(T.errorMessage)).toBe(false)
  })

  it('never cuts a message over 2 000 characters: it says by how much, with its count', async () => {
    const send = vi.fn(async () => SENT)
    mount(send)
    await click(radio(x.say('inv.help.subject.other')))
    await type('x'.repeat(2140))
    expect(text().includes('caractères sur')).toBe(false)
    await click(button(T.send))
    expect(send).not.toHaveBeenCalled()
    expect(document.querySelector('textarea')?.value.length).toBe(2140)
    expect(
      text().includes(
        'Votre message dépasse 2 000 caractères. Raccourcissez-le de 140 caractères.',
      ),
    ).toBe(true)
    expect(text().includes('2 140 caractères sur 2 000')).toBe(true)
    await type('x'.repeat(2001))
    expect(text().includes('2 001 caractères sur 2 000')).toBe(true)
    await type('x'.repeat(2000))
    expect(text().includes('caractères sur')).toBe(false)
    // Gone under the limit, it comes back only at the next « Envoyer ».
    await type('x'.repeat(2100))
    expect(text().includes('caractères sur')).toBe(false)
    await type('x'.repeat(2000))
    await click(button(T.send))
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('shows a chosen file with « Remplacer » and « Retirer », which gives the zone back', async () => {
    const send = vi.fn(async () => SENT)
    mount(send)
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    const pdf = new File([new Uint8Array(1)], 'releve-titres.pdf', { type: 'application/pdf' })
    Object.defineProperty(pdf, 'size', { value: 1.2 * 1024 * 1024 })
    Object.defineProperty(input, 'files', { value: [pdf], configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(document.querySelector('.iv-file__name')?.textContent).toBe('releve-titres.pdf')
    expect(flat(document.querySelector('.iv-file__meta')?.textContent ?? '')).toBe('1,2 Mo')
    expect(document.querySelector('.iv-drop')).toBe(null)
    expect(Boolean(button(T.replace))).toBe(true)
    const remove = document.querySelector(
      'button[aria-label="Retirer releve-titres.pdf"]',
    ) as HTMLButtonElement
    await click(remove)
    expect(document.querySelector('.iv-file')).toBe(null)
    expect(document.querySelector('.iv-drop') !== null).toBe(true)
  })

  it('at the day’s limit, says so atop the form, keeps the message, and disables « Envoyer »', async () => {
    const send = vi.fn(async (): Promise<SendAnswer> => ({ ok: false, error: 'capped' }))
    mount(send)
    await click(radio(x.say('inv.help.subject.other')))
    await type('Mon message')
    await click(button(T.send))
    expect(document.querySelector('.iv-banner--error b')?.textContent).toBe(T.downTitle)
    expect(document.querySelector('.iv-banner--error')?.classList.contains('iv-wide')).toBe(true)
    expect(text().includes(flat(T.cappedBody))).toBe(true)
    expect(text().includes(flat(T.downBody))).toBe(false)
    expect(document.querySelector('textarea')?.value).toBe('Mon message')
    expect(button(T.send).getAttribute('aria-disabled')).toBe('true')
    await click(button(T.send))
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('sends, then shows the reference (fictif), the date in Paris and the subject', async () => {
    const send = vi.fn(async () => SENT)
    mount(send)
    await click(radio(x.say('inv.help.subject.portfolio_documents')))
    await type('Bonjour, quand la valeur ?')
    await click(button(T.send))
    expect(send).toHaveBeenCalledWith({
      subject: 'portfolio_documents',
      message: 'Bonjour, quand la valeur ?',
      onBehalfOf: null,
      attachment: null,
    })
    expect(document.querySelector('.iv-banner--success b')?.textContent).toBe(T.sentTitle)
    // Across the box, as the frame sets it (`max-width: none`), not the kit's 560 px.
    expect(document.querySelector('.iv-banner--success')?.classList.contains('iv-wide')).toBe(true)
    const kv = [...document.querySelectorAll('.iv-kv dd')].map((d) =>
      d.textContent?.replace(/ /g, ' '),
    )
    expect(kv).toEqual([
      'DEM-2026-00017 (fictif)',
      '01/12/2026 à 10:42',
      x.say('inv.help.subject.portfolio_documents'),
      'Bonjour, quand la valeur ?',
      T.none,
    ])
    await click(button(T.again))
    expect(document.querySelector('textarea')?.value).toBe('')
  })

  it('keeps the message after a failure, says so, and offers « Réessayer »', async () => {
    const send = vi.fn(async (): Promise<SendAnswer> => ({ ok: false, error: 'down' }))
    mount(send)
    await click(radio(x.say('inv.help.subject.other')))
    await type('Mon message')
    await click(button(T.send))
    expect(document.querySelector('.iv-banner--error b')?.textContent).toBe(T.downTitle)
    expect(document.querySelector('.iv-banner--error')?.classList.contains('iv-wide')).toBe(true)
    expect(text().includes(T.downBody.replace(/ /g, ' '))).toBe(true)
    expect(document.querySelector('textarea')?.value).toBe('Mon message')
    expect(Boolean(button(T.retry))).toBe(true)
  })

  it('refuses a file over 20 Mo with its name and size, and sends nothing for it', async () => {
    const send = vi.fn(async () => SENT)
    const { prepare } = mount(send)
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    const big = new File([new Uint8Array(1)], 'releve-annuel.pdf', { type: 'application/pdf' })
    Object.defineProperty(big, 'size', { value: 24 * 1024 * 1024 })
    Object.defineProperty(input, 'files', { value: [big], configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(
      text().includes(
        'releve-annuel.pdf pèse 24 Mo : 20 Mo au plus. Choisissez un autre fichier, ou envoyez sans pièce jointe.',
      ),
    ).toBe(true)
    expect(document.querySelector('.iv-field--error .iv-drop') !== null).toBe(true)
    expect(prepare).not.toHaveBeenCalled()
    // v280: « Choisir un autre fichier » after a refusal; the zone without its icon (v239).
    expect(document.querySelector('.iv-drop button')?.textContent).toBe(T.chooseAnother)
    expect(described()).toBe(true)
    expect(document.querySelector('.iv-drop__icon')).toBe(null)
  })

  it('refuses a name over 200 characters at its choice (v281)', async () => {
    const send = vi.fn(async () => SENT)
    const { prepare } = mount(send)
    expect(document.querySelector('.iv-drop button')?.textContent).toBe('Choisir un fichier')
    expect(document.querySelector('.iv-drop button')?.hasAttribute('aria-describedby')).toBe(false)
    await choose(`${'r'.repeat(197)}.pdf`)
    expect(document.querySelector('.iv-file')).toBe(null)
    expect(
      flat(document.querySelector('.iv-field--error .iv-field__error')?.textContent ?? ''),
    ).toBe(flat(T.nameTooLong))
    expect(document.querySelector('.iv-drop button')?.textContent).toBe(T.chooseAnother)
    expect(described()).toBe(true)
    // 200 exactly is taken.
    await choose(`${'r'.repeat(196)}.pdf`)
    expect(document.querySelector('.iv-file') !== null).toBe(true)
    expect(document.querySelector('.iv-field--error')).toBe(null)
    expect(prepare).not.toHaveBeenCalled()
  })

  it('a file the upload refuses (an empty one) after « Envoyer »: the refused state, not an outage', async () => {
    const send = vi.fn(async () => SENT)
    const { prepare } = mount(send, undefined, T, { ok: false, refused: true })
    await click(radio('Autre chose'))
    await type('Bonjour')
    await choose('vide.pdf', 0)
    expect(document.querySelector('.iv-field--error')).toBe(null)
    await click(button(T.send))
    await frame()
    expect(prepare).toHaveBeenCalledTimes(1)
    expect(send).not.toHaveBeenCalled()
    expect(document.querySelector('.iv-file')).toBe(null)
    expect(
      flat(document.querySelector('.iv-field--error .iv-field__error')?.textContent ?? ''),
    ).toBe(flat(T.refused.replace('{{name}}', 'vide.pdf')))
    expect(document.querySelector('.iv-banner--error')).toBe(null)
    expect(document.querySelector('.iv-drop button')?.textContent).toBe(T.chooseAnother)
    expect(described()).toBe(true)
    expect(
      document.activeElement === document.querySelector('.iv-field--error > .iv-field__error'),
    ).toBe(true)
    expect((document.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Bonjour')
  })

  it('a file core refuses after « Envoyer »: removed, the zone says why, the rest kept (v281)', async () => {
    bucket()
    const send = vi
      .fn<(input: unknown) => Promise<SendAnswer>>()
      .mockResolvedValueOnce({ ok: false, error: 'fields', fields: { attachment: 'content' } })
      .mockResolvedValueOnce(SENT)
    mount(send, undefined, T, { ok: true, key: 'contact-requests/u/k', url: 'https://bucket/k' })
    await click(radio('Autre chose'))
    await type('Bonjour')
    await choose('releve-titres.pdf')
    await click(button(T.send))
    await frame()
    expect(send).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.iv-file')).toBe(null)
    expect(
      flat(document.querySelector('.iv-field--error .iv-field__error')?.textContent ?? ''),
    ).toBe(flat(T.refused.replace('{{name}}', 'releve-titres.pdf')))
    // No banner, no « Réessayer »; « Choisir un autre fichier »; the focus on the error.
    expect(document.querySelector('.iv-banner--error')).toBe(null)
    expect(button(T.send).textContent?.includes(T.retry)).toBe(false)
    expect(document.querySelector('.iv-drop button')?.textContent).toBe(T.chooseAnother)
    expect(described()).toBe(true)
    expect(
      document.activeElement === document.querySelector('.iv-field--error > .iv-field__error'),
    ).toBe(true)
    expect(radio('Autre chose').checked).toBe(true)
    expect((document.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Bonjour')
    // Sent again, it goes without the file.
    await click(button(T.send))
    expect((send.mock.calls[1]?.[0] as { attachment?: unknown } | undefined)?.attachment).toBe(null)
    vi.unstubAllGlobals()
  })

  it('a name or a type core refuses after « Envoyer » says its rule', async () => {
    for (const [fields, said] of [
      [{ 'attachment.name': 'invalid' }, T.nameTooLong],
      [
        { 'attachment.mimeType': 'not_accepted' },
        T.refused.replace('{{name}}', 'releve-titres.pdf'),
      ],
    ] as const) {
      bucket()
      const send = vi.fn(async (): Promise<SendAnswer> => ({ ok: false, error: 'fields', fields }))
      mount(send, undefined, T, { ok: true, key: 'contact-requests/u/k', url: 'https://bucket/k' })
      await click(radio('Autre chose'))
      await type('Bonjour')
      await choose('releve-titres.pdf')
      await click(button(T.send))
      expect(
        flat(document.querySelector('.iv-field--error .iv-field__error')?.textContent ?? ''),
      ).toBe(flat(said))
      act(() => root?.unmount())
      vi.unstubAllGlobals()
    }
  })

  it('a key core no longer takes, or no bucket: the outage banner, the file uploaded again on « Réessayer »', async () => {
    for (const fields of [{ 'attachment.key': 'used' }, { attachment: 'unavailable' }] as Record<
      string,
      string
    >[]) {
      bucket()
      const send = vi.fn(async (): Promise<SendAnswer> => ({ ok: false, error: 'fields', fields }))
      const { prepare } = mount(send, undefined, T, {
        ok: true,
        key: 'contact-requests/u/k',
        url: 'https://bucket/k',
      })
      await click(radio('Autre chose'))
      await type('Bonjour')
      await choose('releve-titres.pdf')
      await click(button(T.send))
      expect(document.querySelector('.iv-banner--error b')?.textContent).toBe(T.downTitle)
      expect(document.querySelector('.iv-field--error')).toBe(null)
      expect(text().includes('releve-titres.pdf')).toBe(true)
      await click(button(T.retry))
      expect(prepare).toHaveBeenCalledTimes(2)
      act(() => root?.unmount())
      vi.unstubAllGlobals()
    }
  })
})

describe('an LP’s form', () => {
  it('writes « Au nom de » the group first, or the entity chosen, and names it once sent', async () => {
    const send = vi.fn(async () => SENT)
    const lpTexts = {
      ...T,
      sentBody: x.say('inv.help.sent.body.lp', { name: 'Grégoire Aubertin-Lesueur' }),
    }
    mount(
      send,
      [
        { id: 'g', name: 'Groupe Montclar', group: true },
        { id: 'sc', name: 'SC Montclar Patrimoine' },
      ],
      lpTexts,
    )
    const legends = [...document.querySelectorAll('legend')].map((l) => l.textContent)
    expect(legends).toEqual([T.onBehalf, T.subject])
    expect(radio('Groupe Montclar').checked).toBe(true)
    expect(
      radio('Groupe Montclar').closest('label')?.querySelector('.iv-radiocard__desc')?.textContent,
    ).toBe(T.groupDesc)
    await click(radio('SC Montclar Patrimoine'))
    await click(radio(x.say('inv.help.subject.other')))
    await type('Statuts')
    await click(button(T.send))
    expect(send).toHaveBeenCalledWith({
      subject: 'other',
      message: 'Statuts',
      onBehalfOf: 'sc',
      attachment: null,
    })
    expect(text().includes(flat(lpTexts.sentBody))).toBe(true)
    const kv = [...document.querySelectorAll('.iv-kv dt')].map((d) => d.textContent)
    expect(kv.includes(T.onBehalf)).toBe(true)
    expect(
      [...document.querySelectorAll('.iv-kv dd')].some(
        (d) => d.textContent === 'SC Montclar Patrimoine',
      ),
    ).toBe(true)
  })

  it('for a reader of one entity, offers no choice and sends for it', async () => {
    const send = vi.fn(async () => SENT)
    mount(send, [{ id: 'sc', name: 'SC Montclar Patrimoine' }])
    const legends = [...document.querySelectorAll('legend')].map((l) => l.textContent)
    expect(legends).toEqual([T.subject])
    await click(radio(x.say('inv.help.subject.other')))
    await type('Statuts')
    await click(button(T.send))
    expect(send).toHaveBeenCalledWith({
      subject: 'other',
      message: 'Statuts',
      onBehalfOf: 'sc',
      attachment: null,
    })
    expect(
      [...document.querySelectorAll('.iv-kv dd')].some(
        (d) => d.textContent === 'SC Montclar Patrimoine',
      ),
    ).toBe(true)
  })

  it('with entities and no group, asks on whose behalf before sending', async () => {
    const send = vi.fn(async () => SENT)
    mount(send, [
      { id: 'sc', name: 'SC Montclar Patrimoine' },
      { id: 'sas', name: 'Corbélie Participations SAS' },
    ])
    expect(radio('SC Montclar Patrimoine').checked).toBe(false)
    await click(radio(x.say('inv.help.subject.other')))
    await type('Statuts')
    await click(button(T.send))
    expect(send).not.toHaveBeenCalled()
    expect(text().includes(T.errorOnBehalf)).toBe(true)
  })
})
