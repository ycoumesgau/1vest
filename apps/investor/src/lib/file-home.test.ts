// INV-10 while the file is not yet approved (D1 v206): the step a draft picks up at, how many of
// the seven are done, and the file sent.

import { describe, expect, it } from 'vitest'
import type { Block } from './core'
import { fileHome, sentBodyKey } from './file-home'

const block = (kind: string, missing: string[] = []) =>
  ({ id: kind, kind, data: {}, missing }) as unknown as Block & { missing: string[] }
const file = (status: string, blocks: ReturnType<typeof block>[] = []) => ({
  id: 'f',
  status,
  approvedAt: null,
  nextReviewAt: null,
  blocks,
  requirements: [],
  requests: [],
})

describe('fileHome', () => {
  it('starts a file with nothing written at « Avant de commencer », none done of seven', () => {
    expect(fileHome(file('draft'))).toEqual({
      state: 'todo',
      at: 'avant-de-commencer',
      done: 0,
      total: 7,
    })
  })

  it('counts « Avant de commencer » and each step whose blocks are whole (D1: 2 of 7)', () => {
    expect(fileHome(file('draft', [block('identity')]))).toEqual({
      state: 'todo',
      at: 'coordonnees',
      done: 2,
      total: 7,
    })
  })

  it('leaves a step that lacks a field undone, and picks up there', () => {
    const home = fileHome(
      file('draft', [block('identity'), block('contact', ['phone']), block('bank_details')]),
    )
    expect(home).toEqual({ state: 'todo', at: 'coordonnees', done: 3, total: 7 })
  })

  it('needs both the tax residence and the PEP block for « Résidence fiscale et statut »', () => {
    const blocks = ['identity', 'contact', 'wealth_and_source_of_funds', 'tax_residence']
    expect(
      fileHome(
        file(
          'draft',
          blocks.map((k) => block(k)),
        ),
      )?.state === 'todo',
    ).toBe(true)
    expect(
      fileHome(
        file(
          'draft',
          blocks.map((k) => block(k)),
        ),
      ),
    ).toMatchObject({
      at: 'residence-fiscale',
      done: 4,
    })
  })

  it('leads a file whose blocks are all whole to the summary, never done while a draft', () => {
    const all = [
      'identity',
      'contact',
      'wealth_and_source_of_funds',
      'tax_residence',
      'pep_status',
      'bank_details',
    ]
    expect(
      fileHome(
        file(
          'draft',
          all.map((k) => block(k)),
        ),
      ),
    ).toEqual({
      state: 'todo',
      at: 'recapitulatif',
      done: 6,
      total: 7,
    })
  })

  it('reads a file sent or in review as sent, and leaves the home alone otherwise', () => {
    expect(fileHome(file('submitted'))).toEqual({ state: 'sent' })
    expect(fileHome(file('in_review'))).toEqual({ state: 'sent' })
    for (const status of ['approved', 'info_requested', 'update_due', 'restricted', 'rejected'])
      expect([status, fileHome(file(status))]).toEqual([status, null])
    expect(fileHome(null)).toBe(null)
  })

  it('keeps the home of an approved file whose update is sent (D1 v228 `AccueilRevue`)', () => {
    const sent = {
      ...file('submitted'),
      update: {
        since: '2026-11-25T10:00:00Z',
        change: null,
        answerBy: null,
        sentAt: '2026-11-30T10:00:00Z',
      },
    }
    expect(fileHome(sent)).toBe(null)
    expect(fileHome(file('submitted'))).toEqual({ state: 'sent' })
  })
})

describe('the words of a file sent (#709)', () => {
  it('never says « rien à faire » while something of hers waits', () => {
    expect(sentBodyKey(1, true, 'f')).toBe('inv.home.file.sent.waiting')
    expect(sentBodyKey(2, false, 'm')).toBe('inv.home.file.sent.waiting')
    expect(sentBodyKey(0, true, 'f')).toBe('inv.home.file.sent.adviser.f')
    expect(sentBodyKey(0, false, 'm')).toBe('inv.home.file.sent.body.m')
  })
})
