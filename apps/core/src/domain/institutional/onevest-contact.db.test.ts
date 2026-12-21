import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { getHolder } from '../reads'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, user, value } from '../test-kit'
import { getGroup } from './group'
import { groupHistory } from './group-history'
import { getGroupRecord } from './group-record'
import { correctContact, readContact, resetContact } from './onevest-contact'

/**
 * BO-32 « Corriger » the « Contact 1vest » (D3 v226 `BO-32-groupe-etats` 3 and 5) on the
 * seed's Groupe Montclar: who may correct it, what is refused under each field, what the
 * client's card then names, and the Salesforce values taken back.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const GROUP = seedId('organisation', 'montclar-group')
const OTHER = seedId('organisation', 'lp2-group')
const SC = seedId('holder', 'montclar-sc')
const HUGUES = user('montclar-hugues')
const CORRECTED = {
  name: 'Grégoire Aubertin-Lesueur',
  position: 'Relations investisseurs',
  email: 'g.aubertin-lesueur@example.test',
  phone: '01 00 00 00 17',
}
// The team's administrator reads the group, so his refusal is a 403, never its correction.
const as = (who: string) => kit.as(who, 'backoffice')

describe('the contact 1vest of a client group', () => {
  it('is corrected by sales, the middle office and the administrator, never compliance', async () => {
    expect(
      refusal(await correctContact(kit.db, await as(PEOPLE.compliance), GROUP, CORRECTED)),
    ).toMatchObject({ status: 403 })
    expect(
      refusal(await correctContact(kit.db, await kit.as(HUGUES, 'investor'), GROUP, CORRECTED)),
    ).toMatchObject({ status: 403 })
    // Who does not read the group is told nothing of it: the refusal of an unknown group.
    for (const stranger of [
      await kit.as(user('lp2-signatory-1'), 'investor'),
      await kit.as(PEOPLE.adviser, 'partner'),
    ]) {
      expect(refusal(await correctContact(kit.db, stranger, GROUP, CORRECTED))).toMatchObject({
        status: 404,
      })
      expect(refusal(await resetContact(kit.db, stranger, GROUP))).toMatchObject({ status: 404 })
    }
    for (const who of [PEOPLE.sales, PEOPLE.middle, PEOPLE.admin]) {
      expect(refusal(await correctContact(kit.db, await as(who), OTHER, CORRECTED))).toBe('ok')
    }
    // The record says who may: « Corriger » is shown to them alone.
    const mayCorrect = async (who: string) =>
      value(await getGroupRecord(kit.db, await kit.rights(who, 'backoffice'), GROUP)).mayCorrect
    expect([
      await mayCorrect(PEOPLE.sales),
      await mayCorrect(PEOPLE.middle),
      await mayCorrect(PEOPLE.admin),
      await mayCorrect(PEOPLE.compliance),
    ]).toEqual([true, true, true, false])
  })

  it('refuses each field under itself, as the frame draws', async () => {
    const w = await as(PEOPLE.middle)
    expect(
      refusal(
        await correctContact(kit.db, w, GROUP, {
          name: ' ',
          email: 'g.aubertin-lesueur@exemple',
          phone: '01 00 00',
        }),
      ),
    ).toMatchObject({
      status: 400,
      fields: { name: 'required', email: 'invalid', phone: 'invalid' },
    })
    // The card dials a French number as +33 and its nine digits: nothing else is taken.
    for (const phone of ['+33 1 00 00 00 17', '01 00 00 00 17 00', '00 00 00 00 17'])
      expect(
        refusal(await correctContact(kit.db, w, GROUP, { ...CORRECTED, phone })),
      ).toMatchObject({ fields: { phone: 'invalid' } })
    for (const phone of ['0100000017', '01.00.00.00.17'])
      expect(refusal(await correctContact(kit.db, w, GROUP, { ...CORRECTED, phone }))).toBe('ok')
    expect(refusal(await correctContact(kit.db, w, GROUP, { ...CORRECTED, phone: '' }))).toBe('ok')
  })

  it('is what the client reads, with its function, and what the history keeps', async () => {
    const w = await as(PEOPLE.sales)
    value(await correctContact(kit.db, w, GROUP, CORRECTED))
    const read = await readContact(kit.db, GROUP)
    expect(read?.contact).toMatchObject({
      ...CORRECTED,
      source: 'corrected',
      by: expect.any(String),
      at: expect.any(Date),
      // No account: « Corrigé le … par … » alone.
      syncedAt: null,
    })
    const card = { ...CORRECTED, role: 'investor_relations' }
    const hugues = await kit.rights(HUGUES, 'investor')
    expect(value(await getGroup(kit.db, hugues, GROUP)).contact).toEqual(card)
    expect(
      (value(await getHolder(kit.db, hugues, SC)) as { onevestContact?: unknown }).onevestContact,
    ).toEqual(card)
    const history = value(
      await groupHistory(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), GROUP),
    )
    expect(
      history.items.some(
        (i) => i.action === 'client_group.contact_corrected' && i.family === 'salesforce',
      ),
    ).toBe(true)
  })

  it('takes Salesforce values back only on a group with an account, and says when', async () => {
    const w = await as(PEOPLE.middle)
    value(await correctContact(kit.db, w, GROUP, CORRECTED))
    // A group made in 1vest has no account: nothing to take back.
    expect(refusal(await resetContact(kit.db, w, GROUP))).toMatchObject({
      status: 400,
      fields: { contact: 'no_salesforce_account' },
    })
    await kit.db
      .update(t.organisation)
      .set({ salesforceId: '001TEST0000MONT' })
      .where(eq(t.organisation.id, GROUP))
    try {
      const corrected = await readContact(kit.db, GROUP)
      // The correction hides the account owner's values, which the confirmation lists.
      expect(corrected?.salesforce?.name).toBeTruthy()
      expect(corrected?.contact?.source).toBe('corrected')
      expect(refusal(await resetContact(kit.db, await as(PEOPLE.compliance), GROUP))).toMatchObject(
        { status: 403 },
      )
      const back = value(await resetContact(kit.db, w, GROUP)).contact
      expect(back).toMatchObject({
        ...corrected?.salesforce,
        source: 'salesforce',
        at: expect.any(Date),
        syncedAt: expect.any(Date),
      })
      expect(refusal(await resetContact(kit.db, w, GROUP))).toMatchObject({
        fields: { contact: 'not_corrected' },
      })
      // Taken back, nothing is left to take back: the record offers no « Reprendre ».
      expect((await readContact(kit.db, GROUP))?.salesforce).toBeNull()
      const rows = await kit.db
        .select({
          action: t.timelineEvent.action,
          before: t.timelineEvent.before,
          after: t.timelineEvent.after,
          visible: t.timelineEvent.visibleToClient,
        })
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.subjectId, GROUP),
            inArray(t.timelineEvent.action, [
              'client_group.contact_corrected',
              'client_group.contact_reset',
            ]),
          ),
        )
      // The timeline keeps who the contact was, never an address (demo guards), staff only.
      const reset = rows.find((r) => r.action === 'client_group.contact_reset')
      expect(reset?.before).toEqual({ name: CORRECTED.name, position: CORRECTED.position })
      for (const row of rows) {
        expect(row.visible).toBe('no')
        expect(/@|\d{2}[ .]?\d{2}[ .]?\d{2}/.test(JSON.stringify(row))).toBe(false)
      }
    } finally {
      await kit.db
        .update(t.organisation)
        .set({ salesforceId: null })
        .where(eq(t.organisation.id, GROUP))
    }
  })
})
