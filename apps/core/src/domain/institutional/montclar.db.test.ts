import { asc, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { listPositions } from '../reads/positions'
import { dayPlus } from '../seed/events'
import { seedId } from '../seed/ids'
import { lastQuarterEnd } from '../seed/institutional'
import { type Kit, openKit, refusal, value } from '../test-kit'

/**
 * Groupe Montclar as D1 v236 draws it before S-C (`Groupe`, `Engagements`): SC Montclar
 * Patrimoine's commitment to Direct Lending VIII, read by its team, at the figures D1 prints.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const SC = seedId('holder', 'montclar-sc')
const SC_ORG = seedId('organisation', 'montclar-sc')
const GROUP = seedId('organisation', 'montclar-group')
const LP3 = seedId('holder', 'lp3-entity')
const HUGUES = seedId('user', 'montclar-hugues')
const NADEGE = seedId('user', 'montclar-nadege')

describe("Groupe Montclar's SC", () => {
  it('has the figures of D1 `Engagements`, at the last NAV', async () => {
    const today = parisDay(new Date())
    const last = lastQuarterEnd(today)
    const read = value(await listPositions(kit.db, await kit.rights(HUGUES, 'investor'), SC))
    const [epd8] = read.positions
    expect(read.positions).toHaveLength(1)
    // « Chiffres par entité et par fonds, au 30/09/2026 »: Engagé 3 000 000 €, Appelé
    // 1 350 000 €, Distribué 27 000 €, Valeur restante 1 412 000 €, DPI 0,02x, RVPI 1,05x, TVPI
    // 1,07x, TRI net 8,3 %.
    expect(epd8).toMatchObject({
      unitsScaled: 13_320_755,
      figuresAt: last,
      paidIn: 135_000_000,
      distributed: 2_700_000,
      value: 141_200_000,
      dpi: 0.02,
      rvpi: 1.05,
      multiple: 1.07,
    })
    expect(Math.round((epd8?.yearlyReturnBp ?? 0) / 10)).toBe(83)
    // « Passées en 2025 », « Passées en 2026 »: 10/07/2025, 16/02/2026, 15/07/2026 and 15/09/2026
    // when the last NAV is of 30/09/2026.
    expect(epd8?.operations.map((o) => [o.type, o.valueDate, o.amount])).toEqual([
      ['capital_call', dayPlus(last, -447), 60_000_000],
      ['capital_call', dayPlus(last, -226), 45_000_000],
      ['capital_call', dayPlus(last, -77), 30_000_000],
      ['distribution', dayPlus(last, -15), 2_700_000],
    ])
    expect(read.commitments).toEqual([
      expect.objectContaining({ committedAmount: 300_000_000, calledAmount: 135_000_000 }),
    ])
  })

  it('has the grants D1 `Equipe` draws, and no wider', async () => {
    // « Administrateur de l'équipe, Groupe Montclar, depuis le 12/06/2025 »; « Lecteur, SC
    // Montclar Patrimoine, depuis le 01/09/2025, accordé par Hugues Montclar ».
    const grants = await kit.db
      .select({
        userId: t.accessGrant.userId,
        scope: t.accessGrant.scope,
        clientGroupId: t.accessGrant.clientGroupId,
        holderId: t.accessGrant.holderId,
        role: t.accessGrant.role,
        grantedBy: t.accessGrant.grantedBy,
      })
      .from(t.accessGrant)
      .where(inArray(t.accessGrant.userId, [HUGUES, NADEGE]))
      .orderBy(asc(t.accessGrant.startsAt), asc(t.accessGrant.role))
    // He prepares too (the owner, 7 December 2026): he may start a subscription himself.
    expect(grants).toEqual([
      {
        userId: HUGUES,
        scope: 'client_group',
        clientGroupId: GROUP,
        holderId: null,
        role: 'preparer',
        grantedBy: null,
      },
      // D1 `Consultation`: « Vous êtes signataire de cette entité », on the SC alone (INV-28).
      {
        userId: HUGUES,
        scope: 'holder',
        clientGroupId: null,
        holderId: SC,
        role: 'signatory',
        grantedBy: null,
      },
      {
        userId: HUGUES,
        scope: 'client_group',
        clientGroupId: GROUP,
        holderId: null,
        role: 'team_admin',
        grantedBy: null,
      },
      {
        userId: NADEGE,
        scope: 'holder',
        clientGroupId: null,
        holderId: SC,
        role: 'viewer',
        grantedBy: HUGUES,
      },
    ])
  })

  it('has a SIREN no company holds: it fails its check digit (rule 9)', async () => {
    const [org] = await kit.db
      .select({ number: t.organisation.registrationNumber })
      .from(t.organisation)
      .where(eq(t.organisation.id, SC_ORG))
    const digits = (org?.number ?? '').replace(/\s/g, '')
    expect(digits).toMatch(/^\d{9}$/)
    // Luhn, as the SIREN's key: every second digit from the right doubled.
    const sum = [...digits]
      .reverse()
      .map((d, i) => (i % 2 ? Number(d) * 2 : Number(d)))
      .reduce((a, n) => a + (n > 9 ? n - 9 : n), 0)
    expect(sum % 10 === 0).toBe(false)
  })

  it('is read by its accountant, and the group by none of another LP', async () => {
    const nadege = await kit.rights(NADEGE, 'investor')
    expect(value(await listPositions(kit.db, nadege, SC)).positions).toHaveLength(1)
    expect(refusal(await listPositions(kit.db, nadege, LP3))).toMatchObject({ status: 404 })
    const hugues = await kit.rights(HUGUES, 'investor')
    expect(refusal(await listPositions(kit.db, hugues, LP3))).toMatchObject({ status: 404 })
  })
})
