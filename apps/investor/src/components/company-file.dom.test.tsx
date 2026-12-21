// #1247 « Dossier de … » in a DOM (happy-dom): the blocks of D1 (suite) v64 `SocieteDossier`, a
// block confirmed, « Signaler une erreur » and its window (2 b), « Signer pour la société » locked
// while a block is left (2 a) or a report waits (2 c), open once all is confirmed (2 e); the
// update's box held before its code (5 b).

import { keys, t } from '@1vest/i18n'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BlockView } from '@/lib/company-file'
import type { CompanyBar } from './company-file'

const actions = vi.hoisted(() => ({
  askCompanyCode: vi.fn(),
  confirmCompanySection: vi.fn(),
  fileReportPiece: vi.fn(),
  prepareReportPiece: vi.fn(),
  reportCompanySection: vi.fn(),
  signCompanyFile: vi.fn(),
}))
vi.mock('@/app/(espace)/profil/societes/actions', () => actions)
const refresh = vi.hoisted(() => vi.fn())
const push = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh }),
}))
const { CompanyFileScreen } = await import('./company-file')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  for (const f of Object.values(actions)) f.mockReset()
  refresh.mockReset()
  push.mockReset()
  document.body.innerHTML = ''
})

const TEXTS = Object.fromEntries(
  keys.filter((k) => k.startsWith('inv.cf.')).map((k) => [k, t(k, 'fr')]),
)
const say = (k: string) => TEXTS[k] ?? k

const block = (over: Partial<BlockView> & Pick<BlockView, 'key'>): BlockView => ({
  title: over.key,
  state: 'to_confirm',
  badge: { tone: 'warning', label: say('inv.cf.badge.to_confirm') },
  rows: [
    {
      key: 'origin',
      label: 'Origine des fonds',
      value: 'Cession d’actif',
      mark: { icon: 'person', text: 'Saisi par Julien Abadie le 28/11/2026' },
    },
  ],
  compare: null,
  note: null,
  footnote: null,
  pieces: [],
  ownFile: false,
  graph: null,
  opens: [],
  report: null,
  answer: null,
  transmitted: null,
  warning: null,
  confirmedOn: null,
  fields: [{ value: 'origin', label: 'Origine des fonds' }],
  ...over,
})

function mount(
  blocks: BlockView[],
  bar: CompanyBar,
  mode: 'review' | 'update' = 'review',
  updateSigns = false,
) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <CompanyFileScreen
        holderId="h-1"
        fileId="f-1"
        company="Rouvière Participations SAS"
        adviser="Julien Abadie"
        mode={mode}
        blocks={blocks}
        bar={bar}
        confirmedDays={{}}
        signHref="/profil/societes/h-1/signer"
        updateSigns={updateSigns}
        updateBox="Je confirme ce changement au nom de Rouvière Participations SAS, au titre de sa présidence."
        doneHref="/profil/societes/h-1?confirmee=1"
        laterHref={mode === 'update' ? '/' : '/profil'}
        texts={TEXTS}
        locale="fr"
      />,
    ),
  )
  return host
}

const buttons = (host: HTMLElement, name: string) =>
  [...host.querySelectorAll('button')].filter((b) => b.textContent?.trim() === name)
const flush = () => act(async () => await Promise.resolve())

describe('the blocks to confirm (2 a, 2 e)', () => {
  it('shows each value with its mark, and confirms a block with « Confirmer »', async () => {
    actions.confirmCompanySection.mockResolvedValue({ ok: true })
    const host = mount(
      [block({ key: 'funds_and_account', title: 'Origine des fonds et compte' })],
      {
        left: 1,
        held: 0,
        status: 'Encore 1 bloc à confirmer',
        next: { key: 'funds_and_account', say: 'Origine des fonds et compte' },
      },
    )
    expect(host.textContent?.includes('Saisi par Julien Abadie le 28/11/2026')).toBe(true)
    const [confirm] = buttons(host, t('ui.confirm.confirm', 'fr'))
    expect(confirm).toBeDefined()
    await act(async () => confirm?.click())
    await flush()
    expect(actions.confirmCompanySection).toHaveBeenCalledWith('h-1', 'funds_and_account')
    expect(refresh).toHaveBeenCalled()
  })

  it('keeps « Signer pour la société » locked while a block is left, open once all is done', () => {
    const locked = mount([block({ key: 'identity' })], {
      left: 1,
      held: 0,
      status: 'Encore 1 bloc à confirmer',
      next: { key: 'identity', say: 'Identité de la société' },
    })
    const [sign] = buttons(locked, say('inv.cf.sign.action'))
    expect(sign?.getAttribute('aria-disabled')).toBe('true')
    // The kit says « Suivant : » once, before the block's title (2 a).
    const next = locked.querySelector('.iv-actionbar__next')
    expect(next?.textContent?.replace(/\s+/g, ' ')).toBe('Suivant : Identité de la société')
    // « Reprendre plus tard » leaves for the profile, at the bar's start (2 a).
    const later = [...locked.querySelectorAll('a')].find(
      (a) => a.textContent === say('inv.cf.later'),
    )
    expect(later?.getAttribute('href')).toBe('/profil')
    act(() => sign?.click())
    expect(push).not.toHaveBeenCalled()
    act(() => root?.unmount())
    document.body.innerHTML = ''

    const open = mount(
      [
        block({
          key: 'identity',
          state: 'confirmed',
          badge: { tone: 'success', label: say('inv.cf.badge.confirmed') },
        }),
      ],
      { left: 0, held: 0, status: 'Les 1 blocs sont confirmés', next: null },
    )
    const [go] = buttons(open, say('inv.cf.sign.action'))
    expect(go?.getAttribute('aria-disabled')).toBe(null)
    act(() => go?.click())
    expect(push).toHaveBeenCalledWith('/profil/societes/h-1/signer')
  })

  it('holds the signature while a report waits on the adviser, though no block is left (2 c)', () => {
    const host = mount(
      [
        block({
          key: 'funds_and_account',
          state: 'reported',
          badge: { tone: 'warning', label: say('inv.cf.badge.reported') },
          report: {
            title: 'Votre signalement du 15/12/2026',
            quote: 'Origine des fonds : « Aussi la trésorerie »',
            status: 'En attente de Julien Abadie',
          },
        }),
      ],
      {
        left: 0,
        held: 1,
        status: 'Aucun bloc à confirmer · 1 erreur signalée, en attente de Julien Abadie',
        next: null,
      },
    )
    const [sign] = buttons(host, say('inv.cf.sign.action'))
    expect(sign?.getAttribute('aria-disabled')).toBe('true')
    expect(host.textContent?.includes('Aussi la trésorerie')).toBe(true)
    // The report in a grey box; where it stands at the block's foot (2 c).
    expect(
      host.querySelector('.iv-confirm .iv-box')?.textContent?.includes('Votre signalement'),
    ).toBe(true)
    expect(host.querySelector('.iv-box__foot')?.textContent).toBe('En attente de Julien Abadie')
    // A block that waits on the adviser is neither confirmed nor reported again.
    expect(buttons(host, say('inv.cf.report'))).toHaveLength(0)
    expect(buttons(host, t('ui.confirm.confirm', 'fr'))).toHaveLength(0)
  })
})

describe('a block sent back (2 d) and the register’s word (2 a)', () => {
  it('keeps « Confirmer » on « Corrigé, à confirmer »', () => {
    const host = mount(
      [
        block({
          key: 'funds_and_account',
          state: 'corrected',
          badge: { tone: 'info', label: say('inv.cf.badge.corrected') },
        }),
      ],
      { left: 1, held: 0, status: 'Encore 1 bloc à confirmer', next: null },
    )
    expect(buttons(host, t('ui.confirm.confirm', 'fr'))).toHaveLength(1)
  })

  it('says the register’s word with its bold title, and the tax block’s footnote', () => {
    const host = mount(
      [
        block({
          key: 'ownership',
          note: { title: 'Conforme au registre', text: 'Consulté par 1vest le 28/11/2026.' },
          pieces: [
            {
              key: 'extract',
              label: 'Extrait du registre',
              value: 'Du 21/11/2026, moins de trois mois',
              mark: null,
            },
          ],
        }),
        block({ key: 'tax', footnote: 'Vous la certifiez en signant pour la société.' }),
      ],
      { left: 2, held: 0, status: 'Encore 2 blocs à confirmer', next: null },
    )
    expect(host.querySelector('.iv-note b')?.textContent).toBe('Conforme au registre')
    expect(host.textContent?.includes('Du 21/11/2026, moins de trois mois')).toBe(true)
    expect(
      [...host.querySelectorAll('.iv-t-footnote')].some(
        (p) => p.textContent === 'Vous la certifiez en signant pour la société.',
      ),
    ).toBe(true)
  })
})

describe('« Signaler une erreur » (2 b)', () => {
  it('asks which value and what is exact, then sends to the adviser', async () => {
    actions.reportCompanySection.mockResolvedValue({ ok: true })
    const host = mount([block({ key: 'funds_and_account' })], {
      left: 1,
      held: 0,
      status: 'Encore 1 bloc à confirmer',
      next: { key: 'funds_and_account', say: 'Suivant' },
    })
    const [report] = buttons(host, say('inv.cf.report'))
    act(() => report?.click())
    const send = buttons(document.body, 'Envoyer à Julien Abadie')[0]
    await act(async () => send?.click())
    expect(actions.reportCompanySection).not.toHaveBeenCalled()
    expect(document.body.textContent?.includes(say('inv.cf.report.required.which'))).toBe(true)

    // The values as radio cards, in a wide dialog (2 b).
    expect(document.querySelector('.iv-dialog--wide .iv-radiocards')).not.toBeNull()
    const radio = document.querySelector<HTMLInputElement>('.iv-radiocard input[type="radio"]')
    act(() => radio?.click())
    const area = document.querySelector('textarea') as HTMLTextAreaElement
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
    act(() => {
      setter?.call(area, 'Aussi la trésorerie de la société')
      area.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => buttons(document.body, 'Envoyer à Julien Abadie')[0]?.click())
    await flush()
    expect(actions.reportCompanySection).toHaveBeenCalledWith('h-1', {
      section: 'funds_and_account',
      field: 'origin',
      text: 'Aussi la trésorerie de la société',
      documentId: null,
    })
    expect(document.body.textContent?.includes('Signalement envoyé à Julien Abadie.')).toBe(true)
  })
})

describe('the update (5 b)', () => {
  it('asks the box before the code, says why, then sends the code with the box', async () => {
    actions.askCompanyCode.mockResolvedValue({ ok: true, to: 'o•••••@exemple.fr' })
    actions.signCompanyFile.mockResolvedValue({ ok: true })
    const host = mount(
      [
        block({
          key: 'identity',
          state: 'changed',
          badge: { tone: 'info', label: say('inv.cf.badge.changed') },
        }),
      ],
      { left: 0, held: 0, status: '', next: null },
      'update',
    )
    // No « Confirmer » on the block: the box confirms the change.
    expect(buttons(host, t('ui.confirm.confirm', 'fr'))).toHaveLength(0)
    const box = host.querySelector<HTMLInputElement>('#cf-update-box input[type="checkbox"]')
    expect(box).not.toBeNull()
    // Unticked: the button is locked, the reason under the count, no error, no code asked.
    const [held] = buttons(host, say('inv.cf.update.action'))
    expect(held?.getAttribute('aria-disabled')).toBe('true')
    expect(host.querySelector('.iv-actionbar__count')?.textContent).toContain(
      say('inv.cf.update.why.box'),
    )
    await act(async () => held?.click())
    expect(actions.askCompanyCode).not.toHaveBeenCalled()
    expect(host.querySelector('.iv-field__error')).toBeNull()
    act(() => box?.click())
    expect(host.textContent?.includes(say('inv.cf.update.why.box'))).toBe(false)
    const [go] = buttons(host, say('inv.cf.update.action'))
    expect(go?.getAttribute('aria-disabled')).toBe(null)
    await act(async () => go?.click())
    await flush()
    expect(actions.askCompanyCode).toHaveBeenCalledWith('h-1')
    expect(document.body.textContent?.includes(say('inv.cf.update.code.label'))).toBe(true)
    act(() => {
      const first = document.querySelector('.iv-otp input') as HTMLInputElement
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
        first,
        '123456',
      )
      first.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => buttons(document.body, say('inv.cf.update.code.confirm'))[0]?.click())
    await flush()
    // The box's state goes with the code: `core` refuses a confirmation without it.
    expect(actions.signCompanyFile).toHaveBeenCalledWith('h-1', '123456', true)
    expect(push).toHaveBeenCalledWith('/profil/societes/h-1?confirmee=1')
  })

  it('leads to the signature when the update changes a document', () => {
    const host = mount(
      [block({ key: 'tax', state: 'changed', badge: { tone: 'info', label: 'Modifié' } })],
      { left: 0, held: 0, status: '', next: null },
      'update',
      true,
    )
    expect(host.querySelector('#cf-update-box')).toBeNull()
    act(() => buttons(host, say('inv.cf.sign.action'))[0]?.click())
    expect(push).toHaveBeenCalledWith('/profil/societes/h-1/signer')
  })
})
