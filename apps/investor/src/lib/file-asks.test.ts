// What 1vest asks of her on her file (D1 suite v11 `DossierDemande`, #934): the asks read from
// the file, their home line and their INV-101 banner.

import { describe, expect, it, vi } from 'vitest'
import type { InvestorFile, Request, Requirement } from './core'
import type { FileAsk } from './file-asks'

vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const { askBanner, askLine, askMeta, askPage, fileAsks } = await import('./file-asks')
const { texts } = await import('./text')

const x = texts('fr')
const flat = (s: string) => s.replace(/ /g, ' ')

const piece = (over: Partial<Requirement> = {}): Requirement => ({
  id: 'p-1',
  investorFileId: 'file-1',
  subscriptionId: null,
  kind: 'proof_of_address',
  addresseeRole: 'investor',
  status: 'requested',
  rejectionReason: null,
  expiresOn: null,
  documentId: null,
  createdAt: '2026-12-02T09:00:00Z',
  updatedAt: '2026-12-02T09:00:00Z',
  ...over,
})
const request = (over: Partial<Request> = {}): Request => ({
  id: 'r-1',
  subscriptionId: null,
  requirementId: null,
  investorFileId: 'file-1',
  templateKey: null,
  subject: 'Précisez l’origine de votre dernier versement',
  addresseeUserId: 'u-1',
  addresseeRole: 'investor',
  dueOn: '2026-12-09',
  status: 'open',
  answeredAt: null,
  createdAt: '2026-12-02T10:12:00Z',
  ...over,
})
const file = (
  over: Partial<Omit<InvestorFile, 'blocks'>> & {
    blocks?: { kind: string; data: Record<string, unknown> }[]
  } = {},
) => ({
  id: 'file-1',
  status: 'info_requested',
  requests: [] as Request[],
  requirements: [] as Requirement[],
  ...over,
})

describe('#934 fileAsks', () => {
  it('a question on the file: an answer, on no block, its due date', () => {
    expect(fileAsks(file({ requests: [request()] }), x, 'u-1')).toEqual([
      {
        id: 'r-1',
        kind: 'answer',
        title: 'Précisez l’origine de votre dernier versement',
        on: '2026-12-02T10:12:00Z',
        dueOn: '2026-12-09',
        reason: null,
        piece: null,
        card: null,
        g: 'm',
        idName: null,
        href: '/profil/dossier/demandes/r-1',
        emailedOn: null,
        notFound: false,
      },
    ])
  })

  it('what is asked of another member of the holder is not hers', () => {
    const other = request({ id: 'r-2', addresseeUserId: 'u-2' })
    expect(fileAsks(file({ requests: [request(), other] }), x, 'u-1').map((a) => a.id)).toEqual([
      'r-1',
    ])
    // Its piece is not asked of her either.
    const onPiece = request({ id: 'r-3', addresseeUserId: 'u-2', requirementId: 'p-1' })
    expect(fileAsks(file({ requests: [onPiece], requirements: [piece()] }), x, 'u-1')).toEqual([])
  })

  it('a refused identity piece is named as her identity block holds it', () => {
    const refused = piece({ kind: 'identity_document', status: 'rejected' })
    const holding = (type: string) => [{ kind: 'identity', data: { idDocument: { type } } }]
    const [card] = fileAsks(
      file({ status: 'approved', requirements: [refused], blocks: holding('identity_card') }),
      x,
      'u-1',
    )
    expect([card?.title, card?.g, card?.idName]).toEqual([
      'Carte nationale d’identité',
      'f',
      'carte nationale d’identité',
    ])
    const [passport] = fileAsks(
      file({ status: 'approved', requirements: [refused], blocks: holding('passport') }),
      x,
      'u-1',
    )
    expect([passport?.title, passport?.g]).toEqual(['Passeport', 'm'])
    expect(flat(askMeta(passport as FileAsk, x))).toBe('Passeport · refusé le 02/12/2026')
  })

  it('a request on a piece names the piece and its block, once', () => {
    const asks = fileAsks(
      file({ requests: [request({ requirementId: 'p-1' })], requirements: [piece()] }),
      x,
      'u-1',
    )
    expect(asks.map((a) => [a.id, a.kind, a.title, a.card])).toEqual([
      ['r-1', 'answer', 'Justificatif de domicile de moins de trois mois', 'c-contact'],
    ])
    // A piece the screen does not name: « Un document », never its code nor the subject.
    const unnamed = fileAsks(
      file({
        requests: [request({ requirementId: 'p-1', subject: 'tax_notice' })],
        requirements: [piece({ kind: 'tax_notice' })],
      }),
      x,
      'u-1',
    )
    expect(unnamed.map((a) => a.title)).toEqual([x.say('inv.asks.piece')])
  })

  it('a piece refused: replaced, by its request (N3) or alone, with its reason and its day', () => {
    const refused = piece({
      kind: 'identity_document',
      status: 'rejected',
      rejectionReason: 'la photo est illisible',
      updatedAt: '2026-12-03T08:00:00Z',
    })
    const byRequest = fileAsks(
      file({ requests: [request({ requirementId: 'p-1' })], requirements: [refused] }),
      x,
      'u-1',
    )
    expect(byRequest.map((a) => [a.id, a.kind, a.on, a.reason, a.card, a.g])).toEqual([
      ['r-1', 'replace', '2026-12-03T08:00:00Z', 'la photo est illisible', 'c-identity', 'f'],
    ])
    const alone = fileAsks(file({ status: 'approved', requirements: [refused] }), x, 'u-1')
    expect(alone.map((a) => [a.id, a.kind, a.href])).toEqual([
      ['p-1', 'replace', '/profil/dossier/demandes/p-1'],
    ])
  })

  it('a piece added to an approved file: provided, with no request', () => {
    const asks = fileAsks(
      file({ status: 'approved', requirements: [piece({ kind: 'wealth_origin_evidence' })] }),
      x,
      'u-1',
    )
    expect(asks.map((a) => [a.kind, a.title, a.card, a.g])).toEqual([
      ['provide', 'Justificatif de l’origine des fonds', 'c-situation', 'm'],
    ])
    // A kind the screens do not name: « Une pièce pour votre dossier », on no block.
    const other = fileAsks(
      file({ status: 'approved', requirements: [piece({ kind: 'kbis' })] }),
      x,
      'u-1',
    )
    expect(other.map((a) => [a.title, a.card, a.g])).toEqual([
      ['Une pièce pour votre dossier', null, 'f'],
    ])
  })

  it('leaves out what is not hers to do here', () => {
    const done = [
      piece({ id: 'a', status: 'accepted' }),
      piece({ id: 'b', status: 'received' }),
      piece({ id: 'c', addresseeRole: 'adviser' }),
      piece({ id: 'd', investorFileId: null, subscriptionId: 's-1' }),
    ]
    const closed = [
      request({ id: 'r-a', status: 'answered' }),
      request({ id: 'r-b', addresseeRole: 'adviser' }),
      request({ id: 'r-c', investorFileId: null, subscriptionId: 's-1' }),
    ]
    expect(fileAsks(file({ requests: closed, requirements: done }), x, 'u-1')).toEqual([])
    // A draft asks its pieces in its steps, an update in INV-106, a refused file nothing.
    for (const status of ['draft', 'update_due', 'restricted', 'rejected'])
      expect(
        fileAsks(file({ status, requests: [request()], requirements: [piece()] }), x, 'u-1'),
      ).toEqual([])
  })

  it('the oldest first', () => {
    const asks = fileAsks(
      file({
        requests: [request({ id: 'r-late', createdAt: '2026-12-05T10:00:00Z' })],
        requirements: [piece({ id: 'p-early', createdAt: '2026-12-01T10:00:00Z' })],
      }),
      x,
      'u-1',
    )
    expect(asks.map((a) => a.id)).toEqual(['p-early', 'r-late'])
  })
})

describe('#934 the home’s line and INV-101’s banner', () => {
  const [answer] = fileAsks(file({ requests: [request()] }), x, 'u-1')
  const [provide] = fileAsks(file({ status: 'approved', requirements: [piece()] }), x, 'u-1')
  const [replace] = fileAsks(
    file({
      status: 'approved',
      requirements: [
        piece({
          kind: 'identity_document',
          status: 'rejected',
          rejectionReason: 'la photo est illisible',
        }),
      ],
    }),
    x,
    'u-1',
  )
  if (!answer || !provide || !replace) throw new Error('no ask')

  it('says each line as the frame does, and opens the answer page', () => {
    expect(flat(askLine(answer, x).title)).toBe('Répondre à une demande sur votre dossier')
    expect(flat(askMeta(answer, x))).toBe(
      'Précisez l’origine de votre dernier versement · demandé par 1vest le 02/12/2026, avant le 09/12/2026',
    )
    expect(askLine(answer, x).go).toEqual({ href: askPage('r-1'), label: 'Répondre' })
    expect(flat(askMeta(provide, x))).toBe(
      'Justificatif de domicile de moins de trois mois · demandé par 1vest le 02/12/2026',
    )
    expect(askLine(provide, x).go.label).toBe('Fournir')
    expect(flat(askMeta(replace, x))).toBe(
      'Pièce d’identité en cours de validité · refusée le 02/12/2026 : la photo est illisible',
    )
    expect(askLine(replace, x).go.label).toBe('Remplacer')
    expect([answer, provide, replace].map((a) => askLine(a, x).icon)).toEqual([
      'mail',
      'upload',
      'id-card',
    ])
  })

  it('INV-101: what is asked, and where it is answered', () => {
    const a = askBanner(answer, true, x)
    expect([a.icon, a.title, flat(a.body), a.go?.label]).toEqual([
      'mail',
      'Un élément vous est demandé',
      'Précisez l’origine de votre dernier versement, demandé par 1vest le 02/12/2026, réponse attendue avant le 09/12/2026. Le reste de votre dossier ne se modifie pas pendant la revue.',
      'Répondre',
    ])
    // Not held (an update of hers open): nothing says the file is locked.
    expect(flat(askBanner(answer, false, x).body)).toBe(
      'Précisez l’origine de votre dernier versement, demandé par 1vest le 02/12/2026, réponse attendue avant le 09/12/2026.',
    )
    expect(flat(askBanner({ ...answer, dueOn: null }, false, x).body)).toBe(
      'Précisez l’origine de votre dernier versement, demandé par 1vest le 02/12/2026.',
    )
    const p = askBanner(provide, false, x)
    expect([p.icon, p.title, flat(p.body), p.go?.label]).toEqual([
      'upload',
      'Une pièce est à fournir',
      'Justificatif de domicile de moins de trois mois, demandé par 1vest le 02/12/2026. Il complète votre dossier, qui reste valable : vos autres informations se modifient comme d’habitude.',
      'Fournir la pièce',
    ])
    // Held by 1vest, the rest of the file is not modified meanwhile.
    expect(
      flat(askBanner(provide, true, x).body).endsWith('ne se modifie pas pendant la revue.'),
    ).toBe(true)
    const r = askBanner(replace, false, x, true)
    expect([r.icon, r.title, flat(r.body), r.go]).toEqual([
      'id-card',
      'Une pièce est à remplacer',
      // An identity piece: a new photo, both sides (v11).
      'Votre pièce d’identité a été refusée le 02/12/2026 : la photo est illisible. Envoyez-en une nouvelle photo, recto et verso.',
      // Its button is in its card.
      null,
    ])
    // Not the one its card carries: the banner keeps its button.
    expect(askBanner(replace, false, x).go?.href).toBe(replace.href)
    expect(
      flat(
        askBanner({ ...replace, piece: 'proof_of_address', g: 'm', idName: null }, false, x).body,
      ).endsWith('Envoyez-en un nouveau.'),
    ).toBe(true)
  })
})

describe('#985 said sent by e-mail, and « Pièce introuvable »', () => {
  it('reads both from the request: the date she said it, else core’s mark', () => {
    const [emailed] = fileAsks(
      file({ requests: [request({ sentByEmailAt: '2026-12-04T08:00:00Z' })] }),
      x,
      'u-1',
    )
    expect([emailed?.emailedOn, emailed?.notFound]).toEqual(['2026-12-04T08:00:00Z', false])
    const [missing] = fileAsks(
      file({ requests: [request({ emailNotFoundAt: '2026-12-05T08:00:00Z' })] }),
      x,
      'u-1',
    )
    expect([missing?.emailedOn, missing?.notFound]).toEqual([null, true])
  })

  const [answer] = fileAsks(file({ requests: [request()] }), x, 'u-1')
  if (!answer) throw new Error('no ask')
  const emailed: FileAsk = { ...answer, emailedOn: '2026-12-04T08:00:00Z' }
  const missing: FileAsk = { ...answer, notFound: true }

  it('INV-101, said sent: neutral, nothing owed, « Voir la demande » second', () => {
    const b = askBanner(emailed, true, x)
    expect([b.icon, b.tone, b.title, flat(b.body), b.go]).toEqual([
      'mail',
      'info',
      'Vous avez envoyé le document par e-mail',
      'Précisez l’origine de votre dernier versement, que vous avez envoyé le 04/12/2026. Nos équipes le joignent à votre dossier, puis reprennent la revue. Le reste de votre dossier ne se modifie pas pendant la revue.',
      { href: askPage('r-1'), label: 'Voir la demande', variant: 'secondary' },
    ])
    expect(flat(askBanner(emailed, false, x).body)).toBe(
      'Précisez l’origine de votre dernier versement, que vous avez envoyé le 04/12/2026. Nos équipes le joignent à votre dossier.',
    )
  })

  it('« Pièce introuvable »: the fixed sentence, a warning, « Répondre » first', () => {
    const b = askBanner(missing, false, x)
    expect([b.tone, b.title, flat(b.body), b.go?.variant, b.go?.label]).toEqual([
      'warning',
      'Un élément vous est demandé',
      'Précisez l’origine de votre dernier versement. Nous n’avons pas retrouvé le document envoyé par e-mail. Merci de le déposer dans votre espace.',
      'primary',
      'Répondre',
    ])
    expect(flat(askMeta(missing, x))).toBe(
      'Précisez l’origine de votre dernier versement · nous n’avons pas retrouvé votre e-mail',
    )
    // The other asks stay warnings with their button first.
    expect([askBanner(answer, false, x).tone, askBanner(answer, false, x).go?.variant]).toEqual([
      'warning',
      'primary',
    ])
  })
})
