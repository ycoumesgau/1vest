import { describe, expect, it } from 'vitest'
import { demoAlias, inboxOf, plainAddress, shownAddress } from './mailbox'

const MAILBOX = 'demo.mailbox@example.test'

describe('an inbox (issue #160)', () => {
  it('drops the tag on every domain, and the dots on gmail.com only', () => {
    const cases = [
      ['Jane.Doe+news@Example.org', 'jane.doe@example.org'],
      ['jane.doe@example.org', 'jane.doe@example.org'],
      ['J.a.n.e+x@gmail.com', 'jane@gmail.com'],
      ['jane@googlemail.com', 'jane@gmail.com'],
      ['ja.ne+a+b@GoogleMail.com', 'jane@gmail.com'],
      ['j.ane@outlook.com', 'j.ane@outlook.com'],
    ] as const
    expect(cases.map(([address]) => inboxOf(address))).toEqual(cases.map(([, inbox]) => inbox))
  })
})

describe('an address outside the demo mailbox', () => {
  it('is one plain address, or nothing is written to it', () => {
    const cases = [
      ['jane.doe@example.org', true],
      ['jane+tag@mail.example.org', true],
      ['jane+a+b@gmail.com', true],
      ['jane@localhost', true],
      ['x>,<y@x.com', false],
      ['a,b@x.com', false],
      ['"jane"@example.org', false],
      ['jane doe@example.org', false],
      ['jane@exa_mple.org', false],
      ['Kim@example.org', false],
      [`${'a'.repeat(250)}@x.org`, false],
    ] as const
    expect(cases.map(([address]) => plainAddress(address))).toEqual(cases.map(([, ok]) => ok))
  })

  it('shows nothing before its « @ » in the back office; the demo mailbox stays in clear', () => {
    expect(shownAddress('jane.doe@example.org', MAILBOX)).toBe('•••@example.org')
    expect(shownAddress('demo.mailbox+client1@example.test', MAILBOX)).toBe(
      'demo.mailbox+client1@example.test',
    )
    expect(shownAddress('demo.mailbox+client1@example.test', undefined)).toBe('•••@example.test')
    expect(shownAddress('nothing', MAILBOX)).toBe('•••')
  })
})

describe("a person's alias in the demo mailbox (D1 (suite) v54 1 b)", () => {
  it('is the initial, a dot and the rest of the name, in ASCII, inside the mailbox', () => {
    const cases = [
      ['Aurélie Montclar', 'demo.mailbox+a.montclar@example.test'],
      ['Jean-Pierre de La Tour', 'demo.mailbox+j.de-la-tour@example.test'],
      ['Zoë', 'demo.mailbox+zoe@example.test'],
      ['  ', null],
    ] as const
    expect(cases.map(([name]) => demoAlias(name, MAILBOX))).toEqual(cases.map(([, a]) => a))
    expect(demoAlias('Aurélie Montclar', '')).toBeNull()
  })
})
