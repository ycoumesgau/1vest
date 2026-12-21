import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  aliasAddress,
  contactRequestsApex,
  contactRequestsReadBack,
  KNOWN_TITLES,
  lpClasses,
  salesUser,
  seedRows,
  shareClassFieldXml,
  toCsv,
} from './lib.mjs'
import { seedSources } from './seed-sources.mjs'

const { seedId, personas, funds } = await seedSources()

test('the share classes are those an LP entity may take in open funds, with the seed ids', () => {
  const classes = lpClasses(funds, seedId)
  assert.ok(classes.length > 0)
  for (const c of classes) assert.match(c.id, /^[0-9a-f-]{36}$/)
  // VCE 3 A, a retail class an LP subscribes through its entity (#573), is named.
  const vce3A = seedId('share_class', 'onevest-capital-europe-3:A')
  assert.equal(
    classes.some((c) => c.id === vce3A),
    true,
  )
  const closed = funds
    .filter((f) => !f.openForSubscription)
    .flatMap((f) => f.shareClasses.map((s) => seedId('share_class', `${f.code}:${s.code}`)))
  assert.equal(
    classes.some((c) => closed.includes(c.id)),
    false,
  )
})

test('a closed fund and a class no entity may take never reach the picklist (synthetic funds)', () => {
  // The seed holds no closed fund, nor a class of another listing: this fixture does.
  const share = (code, eligibility) => ({ code, eligibility, name: code })
  const fixture = [
    {
      code: 'OPEN',
      name: 'Open',
      openForSubscription: true,
      shareClasses: [
        share('I', ['institutional']),
        share('R', ['retail']),
        share('X', ['employees']),
      ],
    },
    {
      code: 'SHUT',
      name: 'Shut',
      openForSubscription: false,
      shareClasses: [share('I', ['institutional'])],
    },
  ]
  const ids = lpClasses(fixture, seedId).map((c) => c.id)
  assert.deepEqual(
    ids.sort(),
    [seedId('share_class', 'OPEN:I'), seedId('share_class', 'OPEN:R')].sort(),
  )
})

test('the picklist escapes labels and keeps one value per class', () => {
  const xml = shareClassFieldXml([{ id: 'a', label: "L'été & co" }])
  assert.equal(xml.includes('<label>L&apos;été &amp; co</label>'), true)
  assert.equal(xml.match(/<value>/g).length, 1)
})

test('addresses are aliases of the demo mailbox, and nothing else', () => {
  assert.equal(aliasAddress('demo@ex.test', 'bo-sales'), 'demo+bo-sales@ex.test')
  assert.throws(() => aliasAddress(undefined, 'x'))
  assert.throws(() => aliasAddress('demo+x@ex.test', 'y'))
})

test('the seed rows are the invented groups and contacts, linked by the platform ids', () => {
  const { accounts, contacts } = seedRows(personas, seedId, 'demo@ex.test')
  assert.deepEqual(
    accounts.map((a) => a.Name),
    [personas.LP_1.groupName, personas.LP_2.groupName, personas.LP_3.groupName],
  )
  assert.equal(accounts[0].Core_Id__c, seedId('organisation', 'montclar-group'))
  for (const c of contacts) {
    assert.equal(c.Email.endsWith('@ex.test') && c.Email.startsWith('demo+'), true)
    assert.equal(
      accounts.some((a) => a.Core_Id__c === c['Account.Core_Id__c']),
      true,
    )
  }
})

test('the sales user is the seed persona, at the demo mailbox, with a fictitious number', () => {
  const u = salesUser(personas.STAFF, 'demo@ex.test')
  assert.equal(`${u.FirstName} ${u.LastName}`, 'Grégoire Aubertin-Lesueur')
  assert.equal(u.Email, 'demo+bo-sales@ex.test')
  assert.equal(u.Username.endsWith('.invalid'), true)
  assert.equal(u.Phone, '+33 1 00 00 00 17')
})

test('a CSV quotes every value', () => {
  assert.equal(toCsv([{ a: 'x"y', b: null }]), '"a","b"\n"x""y",""\n')
  assert.equal(toCsv([]), '')
})

test('a CLI message never carries a sign-in URL or a session token', async () => {
  const { redact } = await import('./sf.mjs')
  const out = redact(
    'Unexpected argument\n--sfdx-url-stdin "force://Id::secret@host.my.salesforce.com x" 00D000000000001!AQ0Abc.def',
  )
  assert.equal(out.includes('secret'), false)
  assert.equal(out.includes('AQ0Abc'), false)
  assert.equal(out.includes('force://[redacted]'), true)
})

test("a contact's function is the platform's own, never invented", async () => {
  const { readFileSync } = await import('node:fs')
  const montclar = readFileSync(
    new URL('../../../apps/core/src/domain/demo/montclar.ts', import.meta.url),
    'utf8',
  )
  assert.equal(montclar.includes(`position: '${KNOWN_TITLES['lp1-contact']}'`), true)
  const { contacts } = seedRows(personas, seedId, 'demo@example.test')
  const lp1 = seedId('person', 'lp1-contact')
  assert.equal(contacts.find((c) => c.Core_Id__c === lp1)?.Title, KNOWN_TITLES['lp1-contact'])
  assert.equal(contacts.filter((c) => c.Core_Id__c !== lp1 && c.Title).length, 0)
})

test('the switch of the contact requests sets what it is asked, and nothing else', () => {
  assert.match(contactRequestsApex('on'), /Read_Contact_Requests__c = true;/)
  assert.match(contactRequestsApex('off'), /Read_Contact_Requests__c = false;/)
  assert.throws(() => contactRequestsApex('true'))
})

test('the switch is read back from the org default, a user row aside', () => {
  const user = { SetupOwnerId: '005000000000001AAA', Read_Contact_Requests__c: true }
  const org = (on) => ({ SetupOwnerId: '00D000000000001AAA', Read_Contact_Requests__c: on })
  assert.equal(contactRequestsReadBack([user, org(false)]), 'off')
  assert.equal(contactRequestsReadBack([org(true)]), 'on')
  assert.equal(contactRequestsReadBack([user]), 'off')
})
