import { describe, expect, it } from 'vitest'
import {
  caseSub,
  caseWords,
  clientKey,
  contactClosed,
  contactEventDetail,
  contactLines,
  contactSubject,
  handledBy,
  phoneShown,
  phoneWords,
  requestOf,
} from './contacts'
import type { ContactTask } from './core'
import { formatsOf } from './formats'

const { say } = formatsOf('fr')
const task: ContactTask = {
  id: 't',
  kind: 'assisted_contact',
  status: 'open',
  holderId: 'h',
  createdAt: '2026-11-30T09:12:00.000Z',
  doneAt: null,
  doneBy: null,
  note: null,
  request: {
    lineId: 'l',
    case: 'joint',
    channel: 'phone',
    message: null,
    requestedAt: '2026-11-30T09:10:00.000Z',
    phone: '•••42',
  },
  told: { kind: 'none' },
}

describe('BO-26 « Demande de contact » (D3 v108, core #294)', () => {
  it('is closed once core says done, open before', () => {
    expect(contactClosed(task)).toBe(false)
    expect(contactClosed({ status: 'done', doneAt: null })).toBe(true)
    expect(contactClosed({ status: 'open', doneAt: '2026-11-30T10:00:00.000Z' })).toBe(true)
  })
  it('says her history newest first: « contactée » above her ask', () => {
    expect(contactLines(task).map((l) => l.kind)).toEqual(['asked'])
    const done = { ...task, status: 'done', doneAt: '2026-11-30T10:00:00.000Z' }
    expect(contactLines(done).map((l) => l.kind)).toEqual(['done', 'asked'])
    expect(contactLines(done)[1]?.at).toBe('2026-11-30T09:10:00.000Z')
  })
  it('reads a task older than her line from its opening only, with no case or channel', () => {
    const old = { ...task, request: null }
    expect(requestOf(old).requestedAt).toBe(task.createdAt)
    expect(requestOf(old).channel).toBe(null)
    // D3 v113 `BO-26-contact-ancienne`: the queue's line keeps the firm alone.
    expect(contactSubject(old, 'Conseillée, Hélianthe Patrimoine', say)).toBe(
      'Conseillée, Hélianthe Patrimoine',
    )
    expect(caseWords(say, null)).toBe('Demande de contact')
  })
  it('names her case, and the request when the case is unknown', () => {
    expect(caseWords(say, 'joint')).toBe('Souscription à deux')
    expect(caseWords(say, 'nope')).toBe('Demande de contact')
  })
  it('speaks of « la cliente » for a woman only', () => {
    expect(clientKey({ person: { civility: 'Mme' } } as never)).toBe('.f')
    expect(clientKey(null)).toBe('.m')
  })
  it('reads her line in BO-10 as D3 v108 draws it', () => {
    expect(contactSubject(task, 'Conseillé, Hélianthe Patrimoine', say)).toBe(
      'Souscription à deux · Par téléphone · Conseillé, Hélianthe Patrimoine',
    )
  })
  it('writes a persona’s number as the frames do, and keeps a masked one as served', () => {
    expect(phoneWords('+33 6 39 98 00 01')).toBe('06 39 98 00 01')
    expect(phoneWords('+33639980001')).toBe('06 39 98 00 01')
    expect(phoneWords('06.00.00.00.34')).toBe('06 00 00 00 34')
    expect(phoneWords('•••42')).toBe('•••42')
    expect(phoneShown('+33 6 39 98 00 01')).toBe(true)
    expect(phoneShown('•••42')).toBe(false)
  })
  it('leaves the call to her adviser, her firm, or nobody (D3 v113)', () => {
    expect(handledBy(task, true)).toBe('direct')
    expect(handledBy({ told: { kind: 'firm', firm: { id: 'f', name: 'H' } } }, false)).toBe('firm')
    expect(handledBy({ told: null }, false)).toBe('adviser')
  })
  it('says who handles the case: an adviser told, 1vest, or before the case was kept', () => {
    expect(caseSub(task)).toBe('bo.contact.case.sub.onevest')
    expect(caseSub({ ...task, told: { kind: 'firm', firm: { id: 'f', name: 'H' } } })).toBe(
      'bo.contact.case.sub',
    )
    expect(caseSub({ ...task, request: null })).toBe('bo.contact.case.sub.before')
  })
  it('details her history’s contact rows: her ask, and the note it was closed with', () => {
    const asked = { action: 'holder.contact_requested', after: { case: 'joint', channel: 'phone' } }
    expect(contactEventDetail(asked, say)).toBe('Souscription à deux, par téléphone')
    const done = { action: 'task.done', reason: 'Appelée à 10 h.' }
    expect(contactEventDetail(done, say)).toBe('Note : Appelée à 10 h.')
    expect(contactEventDetail({ action: 'task.done', reason: null }, say)).toBe('Sans note')
    expect(contactEventDetail({ action: 'file.approved' }, say)).toBe(null)
  })
})
