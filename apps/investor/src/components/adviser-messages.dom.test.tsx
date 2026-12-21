import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { AdviserMessage } from '@/lib/core'

vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const { AdviserMessages } = await import('./adviser-messages')
const { texts } = await import('@/lib/text')

const x = texts('fr')
const nb = /[  ]/g
const message = (over: Partial<AdviserMessage> = {}): AdviserMessage => ({
  id: 'm1',
  reference: 'DEM-2026-00021',
  createdAt: '2026-12-15T15:05:00Z',
  subject: 'subscription',
  message: 'Pouvez-vous m’appeler ?',
  attachment: { name: 'courrier-onevest.pdf', mimeType: 'application/pdf', sizeBytes: 3 },
  firm: { id: 'f1', name: 'Hélianthe Patrimoine' },
  to: ['Julien Abadie'],
  subscription: { id: 's1', fund: '1vest Capital Europe 3', shareClass: 'A' },
  mine: true,
  ...over,
})
const html = (node: ReturnType<typeof AdviserMessages>) =>
  renderToStaticMarkup(node).replace(nb, ' ')

describe('« Vos messages à … » (D1 suite v66 2 b, #1258)', () => {
  it('does not exist without a message', () => {
    expect(html(AdviserMessages({ messages: [], adviser: { name: 'J', firm: 'F' }, x }))).toBe('')
  })

  it('folds each message, the newest open, with the sent summary of 2 a', () => {
    const out = html(
      AdviserMessages({
        messages: [
          message(),
          message({
            id: 'm2',
            reference: 'DEM-2026-00016',
            createdAt: '2026-12-02T08:31:00Z',
            subject: 'investor_file',
            subscription: null,
            attachment: null,
          }),
        ],
        adviser: { name: 'Julien Abadie', firm: 'Hélianthe Patrimoine' },
        x,
      }),
    )
    expect(out.includes('Vos messages à Julien Abadie')).toBe(true)
    expect(out.includes('href="/profil/conseiller/ecrire">Écrire un message</a>')).toBe(true)
    expect(
      out.includes(
        '1vest Capital Europe 3 · envoyé le 15/12/2026 à 16:05 · DEM-2026-00021 (fictif)',
      ),
    ).toBe(true)
    expect(
      out.includes('Sans souscription · envoyé le 02/12/2026 à 09:31 · DEM-2026-00016 (fictif)'),
    ).toBe(true)
    expect((out.match(/<details[^>]*open/g) ?? []).length).toBe(1)
    expect(out.includes('<dd>Julien Abadie, Hélianthe Patrimoine</dd>')).toBe(true)
    expect(out.includes('<dd>1vest Capital Europe 3, part A</dd>')).toBe(true)
    expect(out.includes('<dd>courrier-onevest.pdf</dd>')).toBe(true)
    expect(out.includes('ses réponses ne s’affichent pas ici')).toBe(true)
  })

  it('keeps her past messages readable, with no way to write (4 a)', () => {
    const out = html(AdviserMessages({ messages: [message()], adviser: null, x }))
    expect(out.includes('Vos anciens messages')).toBe(true)
    expect(out.includes('Écrire un message')).toBe(false)
    // « À » is whom it was addressed to then, never the adviser of today.
    expect(out.includes('<dd>Julien Abadie, Hélianthe Patrimoine</dd>')).toBe(true)
    const none = html(AdviserMessages({ messages: [message({ to: [] })], adviser: null, x }))
    expect(none.includes('<dd>Hélianthe Patrimoine</dd>')).toBe(true)
  })
})

describe('a message filed with its entity (D1 suite v69, #1307)', () => {
  const MONTCLAR = { holderId: 'h-ma', name: 'Montclar Aubrelle SAS' }
  it('lists the team’s, each « Pour » its entity and « de » who wrote it (state 2)', () => {
    const out = html(
      AdviserMessages({
        messages: [
          message({ for: MONTCLAR, author: 'Paul Estève', mine: false, attachment: null }),
          message({
            id: 'm2',
            createdAt: '2026-12-14T10:02:00Z',
            reference: 'DEM-2026-00019',
            for: { holderId: 'h-cp', name: 'Corbélie Participations SAS' },
            author: 'Aurélie Montclar',
            mine: false,
          }),
          message({
            id: 'm3',
            createdAt: '2026-12-09T07:47:00Z',
            reference: 'DEM-2026-00017',
            for: { holderId: 'h-sc', name: 'SC Montclar Patrimoine' },
            author: 'Hugues Montclar',
            mine: true,
          }),
        ],
        adviser: { name: 'Julien Abadie', firm: 'Hélianthe Patrimoine' },
        team: true,
        write: '/profil/conseiller/ecrire?entite=h-ma',
        x,
      }),
    )
    expect(out.includes('Messages de l’équipe à Julien Abadie')).toBe(true)
    expect(out.includes('href="/profil/conseiller/ecrire?entite=h-ma">Écrire un message')).toBe(
      true,
    )
    expect(
      out.includes(
        'Pour Montclar Aubrelle SAS · de Paul Estève · envoyé le 15/12/2026 à 16:05 · DEM-2026-00021 (fictif)',
      ),
    ).toBe(true)
    expect(
      out.includes(
        'Pour Corbélie Participations SAS · d’Aurélie Montclar · envoyé le 14/12/2026 à 11:02',
      ),
    ).toBe(true)
    expect(
      out.includes('Pour SC Montclar Patrimoine · de vous · envoyé le 09/12/2026 à 08:47'),
    ).toBe(true)
    // Open: « De », « Au nom de », the message, the attachment (« Aucune »).
    expect(out.includes('<dt>De</dt><dd>Paul Estève</dd>')).toBe(true)
    expect(out.includes('<dt>Au nom de</dt><dd>Montclar Aubrelle SAS</dd>')).toBe(true)
    expect(out.includes('<dt>Pièce jointe</dt><dd>Aucune</dd>')).toBe(true)
    expect(out.includes('<dt>De</dt><dd>Vous</dd>')).toBe(true)
    expect(out.includes('Chaque message reste rangé avec l’entité')).toBe(true)
  })

  it('marks a representative’s company messages « Pour » it, without « de » (3 c)', () => {
    const out = html(
      AdviserMessages({
        messages: [
          message({
            for: { holderId: 'h-rp', name: 'Rouvière Participations SAS' },
            author: 'Étienne Rouvière',
          }),
          message({ id: 'm2', createdAt: '2026-12-02T08:31:00Z', reference: 'DEM-2026-00016' }),
        ],
        adviser: { name: 'Julien Abadie', firm: 'Hélianthe Patrimoine' },
        x,
      }),
    )
    expect(out.includes('Vos messages à Julien Abadie')).toBe(true)
    expect(
      out.includes(
        'Pour Rouvière Participations SAS · envoyé le 15/12/2026 à 16:05 · DEM-2026-00021 (fictif)',
      ),
    ).toBe(true)
    expect(out.includes('Étienne Rouvière')).toBe(false)
    expect(out.includes('<dt>Au nom de</dt><dd>Rouvière Participations SAS</dd>')).toBe(true)
    expect(out.includes('<dt>De</dt>')).toBe(false)
    expect(
      out.includes('1vest Capital Europe 3 · envoyé le 02/12/2026 à 09:31 · DEM-2026-00016'),
    ).toBe(true)
  })
})
