import { describe, expect, it } from 'vitest'
import { formatsOf } from './formats'
import {
  heldNow,
  heldShown,
  logView,
  type MailLine,
  noneSent,
  one,
  ordinal,
  parisMidnight,
  periodStart,
  readAll,
  reasonKey,
  recipientSub,
  stateOf,
  typedDay,
  typedRange,
} from './mails'

const { say } = formatsOf('fr')
const en = formatsOf('en').say

const line = (over: Partial<MailLine> = {}): MailLine => ({
  id: 'm1',
  template: 'notice.E6',
  subjectKey: 'email.notice.E6.subject',
  recipientAddress: 'demo.mailbox+client1@example.test',
  recipient: null,
  status: 'sent',
  lastError: null,
  retry: null,
  sentAt: null,
  createdAt: '2026-11-12T08:31:00Z',
  ...over,
})

describe('the periods of BO-92, in Paris time (D3 v116)', () => {
  it('starts a Paris day at its midnight, winter and summer', () => {
    expect([
      parisMidnight('2026-11-12').toISOString(),
      parisMidnight('2026-07-14').toISOString(),
    ]).toEqual(['2026-11-11T23:00:00.000Z', '2026-07-13T22:00:00.000Z'])
  })

  it('reads « Depuis hier », « 7 derniers jours » and « 30 derniers jours » from today', () => {
    // 12/11/2026 at 00:30 in Paris is still the 11th in UTC.
    const now = new Date('2026-11-11T23:30:00Z')
    expect([
      periodStart('hier', now).toISOString(),
      periodStart('7-jours', now).toISOString(),
      periodStart('30-jours', now).toISOString(),
    ]).toEqual(['2026-11-10T23:00:00.000Z', '2026-11-05T23:00:00.000Z', '2026-10-13T22:00:00.000Z'])
  })

  it('keeps a typed day only when it is one', () => {
    expect([
      typedDay('02/11/2026'),
      typedDay('31/02/2026'),
      typedDay('2026-11-02'),
      typedDay(''),
    ]).toEqual(['2026-11-02', null, null, null])
  })

  it('keeps a typed day only in the years `core` reads, at their edges', () => {
    expect([
      typedDay('01/01/1900'),
      typedDay('31/12/1899'),
      typedDay('31/12/9998'),
      typedDay('01/01/9999'),
    ]).toEqual(['1900-01-01', null, '9998-12-31', null])
    // The end's next day stays a day: the period never throws.
    expect(typedRange('', '31/12/9998').until?.toISOString()).toBe('9998-12-31T23:00:00.000Z')
    expect(typedRange('01/11/1026', '31/12/9999').errors).toEqual({ from: 'format', to: 'format' })
  })

  it('runs « Autre période » from « Du » to the end of « Au », each end open when empty', () => {
    const both = typedRange('02/11/2026', '06/11/2026')
    expect([both.since?.toISOString(), both.until?.toISOString(), both.errors]).toEqual([
      '2026-11-01T23:00:00.000Z',
      '2026-11-06T23:00:00.000Z',
      { from: null, to: null },
    ])
    const from = typedRange('02/11/2026', '')
    expect([from.since?.toISOString(), from.until]).toEqual(['2026-11-01T23:00:00.000Z', null])
  })

  it('keeps no date when « Au » precedes « Du » or a date is not one', () => {
    const order = typedRange('06/11/2026', '02/11/2026')
    const format = typedRange('6/11/2026', '')
    expect([order.since, order.until, order.errors.to, format.since, format.errors.from]).toEqual([
      null,
      null,
      'order',
      null,
      'format',
    ])
  })
})

describe('the lines of BO-92 (D3 v92, v116)', () => {
  it('says who the recipient is, as the canvas does', () => {
    expect([
      recipientSub(
        { name: 'Camille Vasseur', audience: 'investor', civility: 'Mme', firm: null, roles: [] },
        say,
      ),
      recipientSub(
        { name: 'Fabien Roussillon', audience: 'investor', civility: 'M.', firm: null, roles: [] },
        say,
      ),
      recipientSub(
        {
          name: 'Julien Abadie',
          audience: 'partner',
          civility: null,
          firm: 'Hélianthe Patrimoine',
          roles: [],
        },
        say,
      ),
      recipientSub(
        {
          name: 'Sarah B.',
          audience: 'backoffice',
          civility: null,
          firm: null,
          roles: ['middle_office'],
        },
        say,
      ),
      recipientSub(null, say),
    ]).toEqual(['Cliente', 'Client', 'Conseiller, Hélianthe Patrimoine', 'Middle office', ''])
  })

  it('names the client of a journey file, and only theirs (D3 v199 `BO-92-emails-garde`)', () => {
    const lucile = {
      name: 'Lucile Marsande',
      audience: 'investor' as const,
      civility: 'Mme',
      firm: null,
      roles: [],
    }
    expect([
      recipientSub(lucile, say, { journey: 'J1', file: true, client: true }),
      recipientSub(lucile, say, { journey: 'J8', file: false, client: false }),
      stateOf('garde-pour-la-demo'),
    ]).toEqual(['Cliente, dossier du parcours J1', 'Cliente', 'kept'])
  })

  it('explains a known delivery code, and any other in general words', () => {
    expect([
      say(reasonKey('smtp_rejected')),
      say(reasonKey('thrown:TypeError')),
      say(reasonKey(null)),
    ]).toEqual([
      'Adresse refusée par le serveur du destinataire.',
      'L’envoi a échoué.',
      'L’envoi a échoué.',
    ])
  })

  it('reads the state filter, and only its four values', () => {
    expect([
      stateOf('en-attente'),
      stateOf('retenu'),
      stateOf('non-distribue'),
      stateOf('x'),
    ]).toEqual(['pending', 'held', 'failed', null])
  })

  it('says the e-mails are held only when the newest one was', () => {
    expect([
      heldNow([line({ status: 'held' }), line({ status: 'sent' })]),
      heldNow([line({ status: 'sent' }), line({ status: 'held' })]),
      heldNow([]),
    ]).toEqual([true, false, false])
  })

  it('numbers the try, « 2e » raised in French, « 2nd » in English', () => {
    expect([
      ordinal(2, 'fr', say),
      ordinal(1, 'fr', say),
      ordinal(2, 'en', en),
      ordinal(3, 'en', en),
      ordinal(11, 'en', en),
    ]).toEqual([
      { n: 2, end: 'e', raised: true },
      { n: 1, end: 'er', raised: true },
      { n: 2, end: 'nd', raised: false },
      { n: 3, end: 'rd', raised: false },
      { n: 11, end: 'th', raised: false },
    ])
  })

  it('counts in the singular 0 and 1 in French, 1 alone in English', () => {
    expect([one(0, 'fr'), one(1, 'fr'), one(2, 'fr'), one(0, 'en'), one(1, 'en')]).toEqual([
      true,
      true,
      false,
      false,
      true,
    ])
  })

  it('shows the banner of held e-mails from the whole period, never from one name', () => {
    const all = [line({ status: 'held' }), line({ status: 'sent' })]
    expect([heldShown(all, ''), heldShown(all, 'Vasseur')]).toEqual([true, false])
  })

  it('says « aucun envoyé » of the whole period, whatever the state chosen', () => {
    expect([
      noneSent([line({ status: 'held' }), line({ status: 'held' })]),
      noneSent([line({ status: 'held' }), line({ status: 'sent' })]),
    ]).toEqual([true, false])
  })

  it('shows the lines of the state chosen, the banner and « aucun envoyé » of the whole period', () => {
    const all = [line({ status: 'held' }), line({ status: 'sent' }), line({ status: 'held' })]
    const held = logView(all, { etat: 'retenu', destinataire: '' })
    expect([held.lines.length, held.held, held.none]).toEqual([2, true, false])
    const named = logView(all, { etat: '', destinataire: 'Vasseur' })
    expect([named.lines.length, named.held, named.none]).toEqual([3, false, false])
    const none = logView([line({ status: 'held' })], { etat: 'envoye', destinataire: '' })
    expect([none.lines.length, none.held, none.none]).toEqual([0, true, true])
  })
})

describe('the reading of the log, page by page', () => {
  const pages = (answers: ({ n: number; next: string | null } | null)[]) => {
    const asked: Record<string, string>[] = []
    let i = 0
    const read = async (query: Record<string, string>) => {
      asked.push(query)
      const a = answers[i++]
      return a ? { items: Array.from({ length: a.n }, () => line()), next: a.next } : null
    }
    return { read, asked }
  }

  it('follows the cursor until the last page, and says whether more were left unread', async () => {
    const all = pages([
      { n: 2, next: 'c1' },
      { n: 1, next: null },
    ])
    const done = await readAll(all.read, { since: 's' }, 5)
    expect([done?.items.length, done?.more]).toEqual([3, false])
    expect(all.asked).toEqual([{ since: 's' }, { since: 's', cursor: 'c1' }])
    const cut = await readAll(pages([{ n: 2, next: 'c1' }]).read, {}, 1)
    expect([cut?.items.length, cut?.more]).toEqual([2, true])
  })

  it('is unavailable when any page fails, not a part of the log counted as the whole', async () => {
    expect(await readAll(pages([{ n: 2, next: 'c1' }, null]).read, {}, 5)).toBeNull()
    expect(await readAll(pages([null]).read, {}, 5)).toBeNull()
  })
})
