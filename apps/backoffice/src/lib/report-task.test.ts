import { describe, expect, it } from 'vitest'
import type { RegistryReport } from './core'
import { formatsOf } from './formats'
import { registerReports, reportTaskLine } from './report-task'

const w = formatsOf('fr')
const by = (name: string) => ({ id: name, name, role: 'preparer' })
const line = (l: string, name = 'Paul Estève', state = 'open'): RegistryReport =>
  ({ id: l, lines: [l], text: '', by: by(name), at: '', state, request: null }) as never
const card = (person: string, name = 'Paul Estève'): RegistryReport =>
  ({
    id: person,
    lines: [],
    person: { id: person, name: person, info: 'identity', field: null },
    text: '',
    by: by(name),
    at: '',
    state: 'open',
    request: null,
  }) as never

describe('the work queue’s line of a file’s reports (D3 v225 9)', () => {
  it('names the register’s lines first, then the cards, the participle agreeing', () => {
    expect(reportTaskLine([line('share_capital')], w)).toBe('Capital, signalé par Paul Estève')
    expect(reportTaskLine([card('Hugues Montclar')], w)).toBe(
      'Fiche de Hugues Montclar, signalée par Paul Estève',
    )
    expect(reportTaskLine([card('Hugues Montclar'), line('share_capital')], w)).toBe(
      'Capital et fiche de Hugues Montclar, signalés par Paul Estève',
    )
    expect(
      reportTaskLine([card('Hugues Montclar'), card('Aurélie Montclar', 'Inès Varlin')], w),
    ).toBe(
      'Fiches de Hugues Montclar et d’Aurélie Montclar, signalées par Paul Estève et Inès Varlin',
    )
  })

  it('lowers a line after the first, and counts a card with no name', () => {
    expect(reportTaskLine([line('share_capital'), line('legal_form')], w)).toMatch(
      /^Capital et forme juridique, signalés par Paul Estève$/,
    )
    const unnamed = {
      ...card('x'),
      person: { id: 'x', name: null, info: 'identity', field: null },
    } as never
    expect(reportTaskLine([unnamed], w)).toBe('1 signalement, par Paul Estève')
    // A link of block 1 has no line and no card (D3 v232 2): counted, never an empty sentence.
    const link = { ...line('x'), lines: [], link: { id: 'l', inexact: ['percent'], page: null } }
    expect(reportTaskLine([link as never], w)).toBe('1 signalement, par Paul Estève')
    expect(reportTaskLine([link as never, line('share_capital')], w)).toBe(
      '2 signalements, par Paul Estève',
    )
  })

  it('counts beyond three, and reads no closed report', () => {
    expect(
      reportTaskLine(
        [line('share_capital'), line('officers'), card('A'), card('B', 'Inès Varlin')],
        w,
      ),
    ).toBe('4 signalements, par Paul Estève et Inès Varlin')
    expect(reportTaskLine([line('share_capital', 'Paul Estève', 'corrected')], w)).toBeNull()
    expect(
      reportTaskLine([line('officers', 'Inès Varlin', 'corrected'), card('Hugues Montclar')], w),
    ).toBe('Fiche de Hugues Montclar, signalée par Paul Estève')
  })
})

describe('the reports block 3 answers (D3 v219, v232 2)', () => {
  it('keeps the register’s lines and the cards, never a report on a link', () => {
    const onLink = {
      ...line('x'),
      id: 'on-link',
      lines: [],
      link: { id: 'l', inexact: ['percent'], page: null },
    } as never
    expect(
      registerReports([line('share_capital'), card('Hugues Montclar'), onLink]).map((r) => r.id),
    ).toEqual(['share_capital', 'Hugues Montclar'])
    expect(registerReports(undefined)).toEqual([])
  })
})
