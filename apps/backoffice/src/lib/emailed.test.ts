import { describe, expect, it } from 'vitest'
import { readRequestDue, requestDueChanges } from './delays'
import {
  closedHref,
  dueFieldError,
  emailedState,
  emailedTaskHref,
  genderOf,
  gestureHref,
  gestureOn,
  originOf,
  parisToday,
  scheduleOf,
  sentKey,
  withOrigin,
} from './emailed'

// #972 (D3 v209): a piece said sent by e-mail, the middle office's gestures, BO-94's delay.
describe('a request said sent by e-mail', () => {
  const open = {
    status: 'open',
    addresseeRole: 'investor',
    sentByEmailAt: null,
    emailNotFoundAt: null,
  }

  it('is said sent while open on the holder’s side, then not found once the office says so', () => {
    expect(emailedState({ ...open, sentByEmailAt: '2026-11-13T07:12:00Z' })).toBe('emailed')
    expect(emailedState({ ...open, emailNotFoundAt: '2026-11-13T09:25:00Z' })).toBe('not_found')
    // Said again after it was not found: sent once more.
    expect(
      emailedState({
        ...open,
        sentByEmailAt: '2026-11-14T07:00:00Z',
        emailNotFoundAt: '2026-11-13T09:25:00Z',
      }),
    ).toBe('emailed')
    expect(emailedState(open)).toBe(null)
  })

  it('is neither once answered, nor on a request to the adviser', () => {
    const sent = { ...open, sentByEmailAt: '2026-11-13T07:12:00Z' }
    expect(emailedState({ ...sent, status: 'answered' })).toBe(null)
    expect(emailedState({ ...sent, addresseeRole: 'adviser' })).toBe(null)
    expect(emailedState({ ...sent, addresseeRole: 'lp_preparer' })).toBe('emailed')
  })

  it('names the holder as a client by her civility', () => {
    expect(genderOf('Mme')).toBe('f')
    expect(genderOf('M.')).toBe('m')
    expect(genderOf(null)).toBe('m')
  })
})

describe('the gestures under a request', () => {
  const tab = '/souscriptions/s1?onglet=demandes&fait=request.answer'

  it('opens one gesture at a time, at the request’s thread, without the last outcome', () => {
    const href = gestureHref(tab, 'attach', 'r1')
    expect(href).toBe('/souscriptions/s1?onglet=demandes&joindre=r1#bo21q-r1')
    const other = gestureHref(href, 'notFound', 'r2')
    expect(other).toBe('/souscriptions/s1?onglet=demandes&introuvable=r2#bo21q-r2')
  })

  it('reads the gesture the address opens on this request only', () => {
    expect(gestureOn({ joindre: 'r1' }, 'r1')).toBe('attach')
    expect(gestureOn({ repondre: 'r1' }, 'r1')).toBe('reply')
    expect(gestureOn({ introuvable: 'r1' }, 'r1')).toBe('notFound')
    expect(gestureOn({ joindre: 'r1' }, 'r2')).toBe(null)
  })

  it('closes back to the tab', () => {
    expect(closedHref('/souscriptions/s1?onglet=demandes&repondre=r1', 'r1')).toBe(
      '/souscriptions/s1?onglet=demandes#bo21q-r1',
    )
    expect(closedHref('/conformite/dossiers/f1?onglet=demandes&joindre=r1')).toBe(
      '/conformite/dossiers/f1?onglet=demandes',
    )
  })

  it('opens the task on the request, in its order’s or its file’s tab', () => {
    expect(emailedTaskHref({ requestId: 'r1', subscriptionId: 's1', investorFileId: 'f1' })).toBe(
      '/souscriptions/s1?onglet=demandes#bo21q-r1',
    )
    expect(emailedTaskHref({ requestId: 'r1', subscriptionId: null, investorFileId: 'f1' })).toBe(
      '/conformite/dossiers/f1?onglet=demandes#bo21q-r1',
    )
  })

  it('says the reminders’ schedule, with the adviser only when one is told', () => {
    expect(scheduleOf({ reminders: null })).toBe(null)
    expect(
      scheduleOf({
        reminders: { remindOn: '2026-11-19', adviserOn: '2026-11-26', officeOn: '2026-12-03' },
      })?.key,
    ).toBe('bo.req.schedule')
    expect(
      scheduleOf({ reminders: { remindOn: '2026-11-19', adviserOn: null, officeOn: '2026-12-03' } })
        ?.key,
    ).toBe('bo.req.schedule.direct')
  })
})

describe('BO-94 « Délai par défaut d’une demande »', () => {
  it('takes a whole number of days from 1 to 365, and says why not', () => {
    expect(readRequestDue(' 10 ')).toEqual({ value: 10 })
    expect(readRequestDue('365')).toEqual({ value: 365 })
    expect(readRequestDue('')).toEqual({ error: 'request_due.empty' })
    expect(readRequestDue('0')).toEqual({ error: 'request_due.range' })
    expect(readRequestDue('366')).toEqual({ error: 'request_due.range' })
    expect(readRequestDue('-3')).toEqual({ error: 'request_due.range' })
    expect(readRequestDue('7,5')).toEqual({ error: 'request_due.whole' })
  })

  it('lists its changes newest first', () => {
    const by = { id: 'u', name: 'Camille R.' }
    expect(
      requestDueChanges([
        { before: null, after: 10, by, at: '2026-11-12T10:00:00Z' },
        { before: 10, after: 14, by, at: '2026-11-13T10:00:00Z' },
      ]).map((c) => [c.before, c.after]),
    ).toEqual([
      [10, 14],
      [null, 10],
    ])
  })
})

describe('the words #972 adds to a thread and to BO-24', () => {
  const w = {
    say: (key: string, v?: Record<string, string | number>) =>
      v ? `${key} ${JSON.stringify(v)}` : key,
    date: (at: string | null | undefined) => at ?? '',
  }

  it('says « par défaut » beside a due date the parameter gave, not a typed one', () => {
    expect(sentKey({ dueOn: null })).toBe('bo.req.sent')
    expect(sentKey({ dueOn: '2026-11-19', dueByDefault: false })).toBe('bo.req.sent.due')
    expect(sentKey({ dueOn: '2026-11-19', dueByDefault: true })).toBe('bo.req.sent.due.default')
  })

  it('gives a piece attached from an e-mail its origin, and no other', () => {
    const doc = { source: 'email', publishedAt: '2026-11-13T09:20:00Z', addedAt: undefined }
    expect(originOf(doc, w)).toBe('bo.req.emailed.origin {"date":"2026-11-13T09:20:00Z"}')
    expect(originOf({ ...doc, source: 'in_app' }, w)).toBe(null)
    expect(originOf(undefined, w)).toBe(null)
    expect(withOrigin([{ id: 'd1', ...doc }], 'd2', w)).toEqual({})
    expect(Object.keys(withOrigin([{ id: 'd1', ...doc }], 'd1', w))).toEqual(['origin'])
  })

  it('says a refused due date under its field, dated by Paris’s day', () => {
    // 23:30 UTC on 11 November is already the 12th in Paris.
    const now = new Date('2026-11-11T23:30:00Z')
    expect(parisToday(now)).toBe('2026-11-12')
    expect(dueFieldError('invalid.dueOn.past', w, now)).toBe(
      'bo.compose.due.error.past {"date":"2026-11-12"}',
    )
    expect(dueFieldError('invalid.dueOn.too_far', w, now)).toBe(
      'bo.compose.due.error.too_far {"date":"2027-11-12"}',
    )
    expect(dueFieldError('invalid.dueOn.invalid', w, now)).toBe('bo.compose.due.error.invalid')
    // Any other refusal stays the page's.
    expect(dueFieldError('invalid.subject.required', w, now)).toBe(null)
    expect(dueFieldError(undefined, w, now)).toBe(null)
  })
})
