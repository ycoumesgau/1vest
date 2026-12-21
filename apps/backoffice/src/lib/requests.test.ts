import { describe, expect, it } from 'vitest'
import {
  addresseeOf,
  answerOf,
  askOf,
  authorOf,
  badgeOf,
  board,
  endedKey,
  endOf,
  itemsOf,
  layoutOf,
  type People,
  type PieceItem,
  pieceLinks,
  piecesMissing,
  piecesOf,
  piecesToDecide,
  type RequestThreadRead,
  refusable,
  refusalWords,
  requestsTab,
  senderOf,
} from './requests'

const request = (over: Partial<RequestThreadRead> = {}): RequestThreadRead => ({
  id: 'r1',
  subscriptionId: 's1',
  investorFileId: null,
  subject: 'Précision sur l’origine des fonds',
  addresseeUserId: 'u-holder',
  addresseeRole: 'investor',
  status: 'open',
  dueOn: null,
  createdAt: '2026-11-12T08:31:00Z',
  createdBy: 'u-staff',
  messages: [],
  closedAt: null,
  cause: null,
  ...over,
})

const message = (id: string, author: string) => ({
  id,
  authorUserId: author,
  authorName: author,
  onBehalfOfHolderId: null,
  body: id,
  documentIds: [],
  createdAt: '2026-11-12T08:31:00Z',
})

describe('the requests of BO-21 « Demandes » (D3 v120)', () => {
  it('lists those waiting newest first, then those ended, the latest ended first', () => {
    const { open, ended } = board([
      request({ id: 'old-open', createdAt: '2026-11-11T16:05:00Z' }),
      request({ id: 'answered', status: 'answered', closedAt: '2026-11-10T15:48:00Z' }),
      request({ id: 'new-open', createdAt: '2026-11-12T08:31:00Z' }),
      request({ id: 'cancelled', status: 'cancelled', closedAt: '2026-11-30T15:12:00Z' }),
    ])
    expect([open.map((r) => r.id), ended.map((r) => r.id)]).toEqual([
      ['new-open', 'old-open'],
      ['cancelled', 'answered'],
    ])
  })

  it('badges a request waiting amber, answered green, closed otherwise grey', () => {
    expect(
      ['open', 'answered', 'cancelled', 'closed'].map((status) => badgeOf({ status })),
    ).toEqual([
      { tone: 'warning', key: 'bo.req.state.open' },
      { tone: 'success', key: 'bo.req.state.answered' },
      { tone: 'plain', key: 'bo.req.state.closed' },
      { tone: 'plain', key: 'bo.req.state.closed' },
    ])
  })

  it('ends a request with what closed it, undated when core knows no time, nothing while it waits', () => {
    const at = '2026-11-30T15:12:00Z'
    expect([
      endOf({ status: 'open', cause: null, closedAt: null }),
      endOf({ status: 'answered', cause: 'answered', closedAt: at }),
      endOf({ status: 'cancelled', cause: 'signature_recorded', closedAt: at }),
      endOf({ status: 'cancelled', cause: 'filing_voided', closedAt: at }),
      endOf({ status: 'cancelled', cause: 'order_moved', closedAt: at }),
      endOf({ status: 'cancelled', cause: null, closedAt: at }),
      endOf({ status: 'cancelled', cause: 'something_new', closedAt: at }),
      endOf({ status: 'cancelled', cause: 'order_moved', closedAt: null }),
      // The order moved again since: its status now is not the one it moved to.
      endOf({ status: 'cancelled', cause: 'order_moved', closedAt: at }, '2026-12-02T10:00:00Z'),
      endOf({ status: 'cancelled', cause: 'order_moved', closedAt: at }, at),
    ]).toEqual([
      null,
      'bo.req.end.answered',
      'bo.req.end.signature_recorded',
      'bo.req.end.filing_voided',
      'bo.req.end.order_moved',
      'bo.req.end.other',
      'bo.req.end.other',
      'bo.req.end.undated',
      'bo.req.end.order_moved_since',
      'bo.req.end.order_moved',
    ])
    expect([
      endedKey({ status: 'answered', closedAt: at }),
      endedKey({ status: 'cancelled', closedAt: at }),
      endedKey({ status: 'cancelled', closedAt: null }),
    ]).toEqual(['bo.req.ended.answered', 'bo.req.ended.closed', 'bo.req.ended.undated'])
  })

  it('tells the ask, its opener’s first message, from the answer, the last one', () => {
    const asked = [message('ask', 'u-staff'), message('reply', 'u-holder')]
    const r = request({ status: 'answered', messages: asked })
    expect([askOf(r)?.id, answerOf(r)?.id]).toEqual(['ask', 'reply'])
    // Answered by the one who asked, for the holder: still the last message.
    const own = [message('ask', 'u-staff'), message('for', 'u-staff')]
    expect(answerOf(request({ status: 'answered', messages: own }))?.id).toBe('for')
    // Opened with no message (core allows it): the only message is the answer, not an ask.
    const bare = request({ status: 'answered', messages: [message('reply', 'u-holder')] })
    expect([askOf(bare), answerOf(bare)?.id]).toEqual([null, 'reply'])
    expect(answerOf(request({ status: 'cancelled', messages: asked }))).toBeNull()
    expect(answerOf(request({ status: 'answered', messages: asked.slice(0, 1) }))).toBeNull()
  })

  it('counts on the tab « Demandes » alone the requests still waiting, and nothing once none does', () => {
    const say = (key: string, { n }: { n: number }) => `${key}:${n}`
    const open = { status: 'open' }
    const ended = [{ status: 'answered' }, { status: 'cancelled' }]
    expect([
      requestsTab('demandes', [open, ...ended], say),
      requestsTab('demandes', [open, open, ...ended], say),
      requestsTab('demandes', ended, say),
      requestsTab('paiement', [open], say),
      requestsTab('demandes', [open, ...ended], say, 1),
      requestsTab('demandes', ended, say, 2),
      requestsTab('demandes', [open, open], say, 2),
      requestsTab('paiement', ended, say, 1),
    ]).toEqual([
      { count: 1, todo: true, said: 'bo.req.tab.said.one:1' },
      { count: 2, todo: true, said: 'bo.req.tab.said:2' },
      {},
      {},
      { count: 2, todo: true, said: 'bo.req.tab.said.one:1bo.req.tab.pieces.and.one:1' },
      { count: 2, todo: true, said: 'bo.req.tab.pieces:2' },
      { count: 4, todo: true, said: 'bo.req.tab.said:2bo.req.tab.pieces.and:2' },
      {},
    ])
  })

  describe('lays the tab out', () => {
    const open = request({ id: 'open' })
    const answered = request({
      id: 'answered',
      status: 'answered',
      closedAt: '2026-11-10T15:48:00Z',
    })
    const moved = request({
      id: 'moved',
      status: 'cancelled',
      cause: 'order_moved',
      closedAt: '2026-11-30T15:12:00Z',
    })
    const shape = (l: ReturnType<typeof layoutOf>) => ({
      open: l.open.map((r) => r.id),
      ended: l.ended.map((r) => r.id),
      folded: l.folded,
      missing: l.missing,
      none: l.none,
      frame: l.frame && {
        kind: l.frame.kind,
        ...(l.frame.kind === 'paper' ? { cause: l.frame.cause, of: l.frame.request?.id } : {}),
      },
    })

    it('folds the ended ones while one waits, with the ordinary frame', () => {
      expect(shape(layoutOf([open, answered], [open, answered], null))).toEqual({
        open: ['open'],
        ended: ['answered'],
        folded: true,
        missing: null,
        none: false,
        frame: { kind: 'ordinary' },
      })
    })

    it('says the paper form will close a request opened while it waits, not one opened before', () => {
      expect(shape(layoutOf([open], [open], '2026-11-01T00:00:00Z')).frame).toEqual({
        kind: 'waiting',
      })
      expect(shape(layoutOf([open], [open], '2026-11-20T00:00:00Z')).frame).toEqual({
        kind: 'ordinary',
      })
    })

    it('keeps the frame of the requests still waiting over one its order closed', () => {
      const both = [open, moved]
      expect(shape(layoutOf(both, both, null)).frame).toEqual({ kind: 'ordinary' })
      expect(shape(layoutOf(both, both, '2026-11-01T00:00:00Z')).frame).toEqual({ kind: 'waiting' })
    })

    it('shows the ended ones open once none waits, with the frame of the one its order closed', () => {
      expect(shape(layoutOf([answered, moved], [answered, moved], null))).toEqual({
        open: [],
        ended: ['moved', 'answered'],
        folded: false,
        missing: null,
        none: false,
        frame: { kind: 'paper', cause: 'order_moved', of: 'moved' },
      })
      // An answer after it does not hide the request the order closed.
      const later = request({ id: 'later', status: 'answered', closedAt: '2026-12-01T09:00:00Z' })
      expect(shape(layoutOf([later, moved], [later, moved], null)).frame).toEqual({
        kind: 'paper',
        cause: 'order_moved',
        of: 'moved',
      })
      // Answered during a review after a recorded paper form: nothing closed it by itself.
      expect(shape(layoutOf([answered], [answered], null)).frame).toEqual({ kind: 'ordinary' })
    })

    it('says what could not be read, and keeps the ended ones folded while the list says one waits', () => {
      expect(shape(layoutOf(null, [], null))).toMatchObject({
        missing: 'all',
        none: false,
        frame: null,
      })
      expect(shape(layoutOf([open, answered], [null, answered], null))).toMatchObject({
        open: [],
        folded: true,
        missing: 'some',
      })
      expect(shape(layoutOf([open], [null], null))).toMatchObject({ missing: 'all', frame: null })
      expect(shape(layoutOf([], [], null))).toMatchObject({
        missing: null,
        none: true,
        frame: null,
      })
    })
  })

  describe('names the people of a thread', () => {
    const say = (key: string, v?: Record<string, string | number>) =>
      v ? `${key}(${Object.values(v).join('|')})` : `<${key}>`
    const people: People = {
      me: { id: 'u-me', name: 'Camille Rochebrune' },
      holder: 'Jeanne Laborderie',
      adviser: { id: 'u-adv', name: 'Benoît Lormel', firm: 'Cabinet Lormel Conseil' },
      advisers: new Map([['u-other', { name: 'Lucie Montagnac', firm: 'Ardéval Patrimoine' }]]),
      staff: new Map([['u-sarah', { name: 'Sarah Benali' }]]),
    }
    const m = (author: string, name: string, over = {}) => ({
      ...message('x', author),
      authorName: name,
      ...over,
    })

    it('says « (vous) », a colleague’s ask shortened, the order’s adviser with their firm, and for whom', () => {
      expect([
        authorOf(m('u-me', 'Camille Rochebrune'), people, say),
        authorOf(m('u-sarah', 'Sarah Benali'), people, say, true),
        authorOf(m('u-sarah', 'Sarah Benali'), people, say),
        authorOf(m('u-adv', 'Benoît Lormel'), people, say),
        authorOf(m('u-adv', 'Benoît Lormel', { onBehalfOfHolderId: 'h1' }), people, say),
      ]).toEqual([
        'bo.req.me(Camille R.)',
        'Sarah B.',
        'Sarah Benali',
        'bo.req.with.firm(Benoît Lormel|Cabinet Lormel Conseil)',
        'bo.req.for(bo.req.with.firm(Benoît Lormel|Cabinet Lormel Conseil)|Jeanne Laborderie)',
      ])
    })

    it('says who sent a request with no ask by its opener’s name', () => {
      const asked = request({ messages: [message('ask', 'u-staff')] })
      expect([
        senderOf(
          { ...asked, messages: [m('u-sarah', 'Sarah Benali')], createdBy: 'u-sarah' },
          people,
          say,
        ),
        senderOf(request({ createdBy: 'u-me' }), people, say),
        senderOf(request({ createdBy: 'u-sarah' }), people, say),
        senderOf(request({ createdBy: 'u-gone' }), people, say),
      ]).toEqual(['Sarah B.', 'bo.req.me(Camille R.)', 'Sarah B.', '<bo.req.unknown>'])
    })

    it('says to whom: the holder, the order’s adviser or another with their firm, else the role', () => {
      expect([
        addresseeOf({ addresseeRole: 'investor', addresseeUserId: 'u-h' }, people, say).line,
        addresseeOf({ addresseeRole: 'adviser', addresseeUserId: 'u-adv' }, people, say).line,
        addresseeOf({ addresseeRole: 'adviser', addresseeUserId: 'u-other' }, people, say).line,
        addresseeOf({ addresseeRole: 'adviser', addresseeUserId: 'u-unknown' }, people, say).them,
        addresseeOf({ addresseeRole: 'lp_preparer', addresseeUserId: null }, people, say).to,
      ]).toEqual([
        'bo.req.to(Jeanne Laborderie)',
        'bo.req.to(bo.req.with.firm(Benoît Lormel|Cabinet Lormel Conseil))',
        'bo.req.to(bo.req.with.firm(Lucie Montagnac|Ardéval Patrimoine))',
        '<bo.req.to.mid.adviser>',
        '<bo.req.to.lp_preparer>',
      ])
    })
  })
})

describe('the pieces of a message (D3 v121)', () => {
  const say = (key: string, v?: Record<string, string | number>) =>
    v ? `${key}(${Object.values(v).join('|')})` : `<${key}>`
  const people: People = {
    me: { id: 'u-me', name: 'Sarah Benali' },
    holder: 'Jeanne Laborderie',
    adviser: { id: null, name: null, firm: null },
    advisers: new Map(),
    staff: new Map([['u-isa', { name: 'Isabelle Kervran' }]]),
  }
  const docs = [
    { id: 'd1', title: 'justificatif-domicile.pdf' },
    { id: 'd2', title: 'releve.pdf' },
    { id: 'd3', title: 'avis.pdf' },
    { id: 'd4', title: 'libre.pdf' },
  ]
  const item = (id: string, documentId: string, over: Partial<PieceItem> = {}): PieceItem => ({
    id,
    status: 'received',
    documentId,
    decidedAt: null,
    rejectionReason: null,
    investorFileId: 'f1',
    ...over,
  })
  const at = (iso: string) => `@${iso}`

  it('says each piece’s verdict and by whom, offers to decide one that waits, and leaves out one unread', () => {
    const items = [
      item('i1', 'd1', { status: 'accepted', decidedAt: 'T1', decidedBy: 'u-me' }),
      item('i2', 'd2', {
        status: 'rejected',
        decidedAt: 'T2',
        decidedBy: 'u-isa',
        rejectionReason: 'Illisible',
      }),
      item('i3', 'd3'),
    ]
    const m = { documentIds: ['d1', 'd2', 'd3', 'd4', 'gone'] }
    expect(piecesOf(m, docs, items, people, say, at, ['compliance'])).toEqual([
      {
        id: 'd1',
        name: 'justificatif-domicile.pdf',
        href: '/piece/d1',
        verdict: { refused: false, time: 'bo.req.piece.when.by(@T1|bo.req.me(Sarah B.))' },
      },
      {
        id: 'd2',
        name: 'releve.pdf',
        href: '/piece/d2',
        verdict: {
          refused: true,
          reason: 'Illisible',
          time: 'bo.req.piece.when.by(@T2|Isabelle K.)',
        },
      },
      { id: 'd3', name: 'avis.pdf', href: '/piece/d3', decide: 'i3' },
      { id: 'd4', name: 'libre.pdf', href: '/piece/d4' },
    ])
  })

  it('gives no verdict without its time, nor a decision once the item is waived', () => {
    const items = [
      item('i1', 'd1', { status: 'accepted', decidedAt: 'T1' }),
      item('i2', 'd2', { status: 'accepted', decidedAt: null }),
      item('i3', 'd3', { status: 'waived' }),
    ]
    const pieces = piecesOf({ documentIds: ['d1', 'd2', 'd3'] }, docs, items, people, say, at, [
      'compliance',
    ])
    expect(pieces.map((p) => [p.verdict?.time ?? null, p.decide ?? null])).toEqual([
      ['@T1', null],
      [null, null],
      [null, null],
    ])
  })

  it('offers the decision only to the role core lets decide it', () => {
    const items = [
      item('i1', 'd1', { status: 'in_review' }),
      item('i2', 'd2', { investorFileId: null }),
    ]
    const m = { documentIds: ['d1', 'd2'] }
    const offered = (roles: string[]) =>
      piecesOf(m, docs, items, people, say, at, roles).map((p) => p.decide ?? null)
    expect([
      offered(['compliance']),
      offered(['middle_office']),
      offered(['admin', 'sales']),
    ]).toEqual([
      ['i1', null],
      [null, 'i2'],
      [null, null],
    ])
  })

  it('gives the time alone when the decider is not among the staff', () => {
    const items = [item('i1', 'd1', { status: 'accepted', decidedAt: 'T1', decidedBy: 'u-gone' })]
    const [piece] = piecesOf({ documentIds: ['d1'] }, docs, items, people, say, at, ['compliance'])
    expect(piece?.verdict?.time).toBe('@T1')
  })

  it('opens the refusal panel only on an item still to decide by the viewer', () => {
    const items = [
      item('i1', 'd1', { status: 'in_review' }),
      item('i2', 'd2', { status: 'accepted', decidedAt: 'T2' }),
      item('i3', 'd3', { investorFileId: null }),
    ]
    const opens = (id: string | undefined, roles: string[]) =>
      refusable(items, id, roles)?.id ?? null
    expect([
      opens('i1', ['compliance']),
      opens('i2', ['compliance']),
      opens('i3', ['compliance']),
      opens('i3', ['middle_office']),
      opens('other', ['compliance']),
      opens(undefined, ['compliance']),
    ]).toEqual(['i1', null, null, 'i3', null, null])
  })

  it('leads back to the tab, and to the refusal panel, from the ids alone', () => {
    expect(pieceLinks('s 1', 'i/2')).toEqual({
      back: '/souscriptions/s%201?onglet=demandes',
      refuse: '/souscriptions/s%201?onglet=demandes&refuser-piece=i%2F2',
    })
  })

  it('tells someone who cannot decide a waiting piece who decides it, and where', () => {
    const items = [
      item('i1', 'd1', { status: 'in_review' }),
      item('i2', 'd2', { investorFileId: null }),
    ]
    const waits = (roles: string[], fileBy?: string) =>
      piecesOf({ documentIds: ['d1', 'd2'] }, docs, items, people, say, at, roles, fileBy).map(
        (p) => p.wait ?? null,
      )
    expect(waits(['middle_office'], 'u-isa')).toEqual([
      {
        label: '<bo.req.piece.wait.compliance>',
        detail: 'bo.req.piece.wait.file(Isabelle K.)',
      },
      null,
    ])
    expect(waits(['admin'])).toEqual([
      {
        label: '<bo.req.piece.wait.compliance>',
        detail: '<bo.req.piece.wait.file.anyone>',
      },
      {
        label: '<bo.req.piece.wait.middle_office>',
        detail: '<bo.req.piece.wait.order>',
      },
    ])
    expect(waits(['compliance'])).toEqual([
      null,
      { label: '<bo.req.piece.wait.middle_office>', detail: '<bo.req.piece.wait.order>' },
    ])
  })

  it('counts the pieces sent in the requests that the viewer has to decide', () => {
    const items = [
      item('i1', 'd1', { status: 'in_review' }),
      item('i2', 'd2', { investorFileId: null }),
      item('i3', 'd3', { status: 'accepted', decidedAt: 'T3' }),
      item('i4', 'd4'),
    ]
    const reads = [
      { messages: [{ documentIds: ['d1'] }, { documentIds: ['d2', 'd3'] }] },
      null,
    ] as Pick<RequestThreadRead, 'messages'>[]
    const ids = (roles: string[]) => piecesToDecide(reads, items, roles).map((i) => i.id)
    expect([ids(['compliance']), ids(['middle_office']), ids(['admin'])]).toEqual([
      ['i1'],
      ['i2'],
      [],
    ])
    // A piece sent again in a later message of the same thread is one piece to decide.
    const twice = [{ messages: [{ documentIds: ['d1'] }, { documentIds: ['d1'] }] }] as Pick<
      RequestThreadRead,
      'messages'
    >[]
    expect(piecesToDecide(twice, items, ['compliance']).length).toBe(1)
  })

  it('reads the items of the file and of the order together, or says one is missing', () => {
    const file = { requirements: [item('i1', 'd1')] }
    const order = [item('i2', 'd2', { investorFileId: null })]
    const ids = (r: PieceItem[] | null) => r?.map((i) => i.id) ?? null
    expect([
      ids(itemsOf(file, true, order)),
      ids(itemsOf(null, false, order)),
      ids(itemsOf(null, true, order)),
      ids(itemsOf(file, true, null)),
    ]).toEqual([['i1', 'i2'], ['i2'], null, null])
    const sent = [{ messages: [{ documentIds: ['d1'] }] }] as Pick<RequestThreadRead, 'messages'>[]
    const none = [{ messages: [{ documentIds: [] as string[] }] }, null] as (Pick<
      RequestThreadRead,
      'messages'
    > | null)[]
    expect([
      piecesMissing(sent, docs, order),
      piecesMissing(sent, null, order),
      piecesMissing(sent, docs, null),
      piecesMissing(none, null, null),
    ]).toEqual([false, true, true, false])
  })

  it('names the refused piece, who sent it last and when, and writes to the client or the adviser', () => {
    const reads = [
      {
        messages: [
          {
            authorUserId: 'u-jeanne',
            authorName: 'Jeanne L.',
            createdAt: 'T7',
            documentIds: ['d1'],
          },
          {
            authorUserId: 'u-lucie',
            authorName: 'Lucie Montagnac',
            createdAt: 'T9',
            documentIds: ['d1'],
          },
          {
            authorUserId: 'u-jeanne',
            authorName: 'Jeanne L.',
            createdAt: 'T8',
            documentIds: ['d2'],
          },
        ],
      },
      null,
    ] as Pick<RequestThreadRead, 'messages'>[]
    const words = (documentId: string, adviser: string | null = 'u-lucie') =>
      refusalWords({ documentId, kind: 'proof_of_address' }, reads, docs, say, at, adviser)
    expect([words('d1'), words('d2'), words('d1', null), words('d9')]).toEqual([
      {
        sub: 'bo.req.refuse.sub(justificatif-domicile.pdf|Lucie Montagnac|@T9)',
        to: 'bo.req.refuse.to(Lucie Montagnac)',
      },
      { sub: 'bo.req.refuse.sub(releve.pdf|Jeanne L.|@T8)', to: '<bo.req.refuse.to.client>' },
      {
        sub: 'bo.req.refuse.sub(justificatif-domicile.pdf|Lucie Montagnac|@T9)',
        to: '<bo.req.refuse.to.client>',
      },
      {
        sub: 'bo.req.refuse.sub.name(<bo.req.kind.proof_of_address>)',
        to: '<bo.req.refuse.to.client>',
      },
    ])
  })
})

describe('a piece of INV-66’s section « à revoir » in BO-22', () => {
  it('opens no refusal on it while its review is withdrawn (v46 2)', () => {
    const item: PieceItem = {
      id: 'held',
      status: 'in_review',
      documentId: 'd',
      decidedAt: null,
      rejectionReason: null,
      investorFileId: 'f',
    }
    expect(refusable([item], 'held', ['compliance'])?.id).toBe('held')
    expect(refusable([{ ...item, held: 'section_to_review' }], 'held', ['compliance'])).toBe(
      undefined,
    )
  })
})
