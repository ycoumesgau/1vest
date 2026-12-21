import type { nav } from '../db/schema'
import { dayPlus, type Seeded } from './events'
import { shareClassId } from './funds'
import { seedId } from './ids'

type Insert<T extends { $inferInsert: unknown }> = T['$inferInsert']

const EPD8 = 'onevest-direct-lending-viii'

/** Days from one `YYYY-MM-DD` to another. */
const daysFrom = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)

/**
 * The quarter end a fund has last communicated on a day: the last one at least 60 days before
 * it. D1 v236 draws it so: on 16/12/2026, « la dernière valeur communiquée par chaque fonds,
 * datée du 30/09/2026 ». It moves with the day the seed runs, as the seed's events do
 * (foundations 14 [D]: dates relative to the reset), so that the figures D1 draws hold whatever
 * that day.
 */
export function lastQuarterEnd(today: string): string {
  const latest = dayPlus(today, -60)
  const y = Number(latest.slice(0, 4))
  const ends = [`${y - 1}-12-31`, `${y}-03-31`, `${y}-06-30`, `${y}-09-30`, `${y}-12-31`]
  return ends.filter((d) => d <= latest).at(-1) as string
}

/** The quarter end `n` quarters before another (n ≥ 0). */
function quarterBefore(end: string, n: number): string {
  const [y, m] = end.split('-').map(Number) as [number, number]
  const index = y * 4 + Math.floor((m - 1) / 3) - n
  const year = Math.floor(index / 4)
  const q = index - year * 4
  return [`${year}-03-31`, `${year}-06-30`, `${year}-09-30`, `${year}-12-31`][q] as string
}

/**
 * The NAVs of Direct Lending VIII's class I, one per quarter end, the last one first. Institutional
 * funds are simulated on real names (foundations 14; #573: « the seed's institutional funds are
 * simulated »), and `data/funds.json` marks VDL VIII `simulated`: no value of it is published,
 * so these are the seed's, put to the owner on 2 December 2026. Each tranche of D1 `Engagements`
 * buys at the NAV of the quarter before it (100 % of 600 000 € at 99,545541, 450 000 € at 101,5,
 * 300 000 € at 104,9), so that the SC's 13 320,755 units are worth 1 412 000,00 € at the last NAV,
 * as D1 `Groupe` and `Engagements` draw it.
 */
export const SIMULATED_NAVS = [
  '105.999998',
  '104.900000',
  '102.800000',
  '101.500000',
  '100.600000',
  '99.545541',
  '99.000000',
] as const

export const SIMULATED_NAV_SOURCE = 'simulated'

export function simulatedNavRows(today: string): Insert<typeof nav>[] {
  const last = lastQuarterEnd(today)
  return SIMULATED_NAVS.map((value, n) => {
    const date = quarterBefore(last, n)
    return {
      // By its rank, not its day: a later run of the seed keeps the rows it finds, as it keeps
      // its events, whose days were counted from the same run.
      id: seedId('nav', `${EPD8}:I:quarter-${n}`),
      shareClassId: shareClassId(EPD8, 'I'),
      date,
      value,
      source: SIMULATED_NAV_SOURCE,
    }
  })
}

/**
 * Direct Lending VIII's past as D1 `Engagements` draws it for Groupe Montclar's SC (« Passées en
 * 2025 », « Passées en 2026 »), each day counted from the last NAV as D1 counts it from
 * 30/09/2026: tranche 1 (20 %) paid on 10/07/2025, tranche 2 (15 %) on 16/02/2026, tranche 3
 * (10 %) on 15/07/2026, a distribution received on 15/09/2026 (27 000,00 € to the SC's units).
 * The annual assembly held on 18/06/2026 (D1 `AssembleesVotes`). Then, counted from the day the
 * seed runs as every coming event, from D1's day (16/12/2026): tranche 4 (10 %), confirmed by its
 * notice of 25/11/2026 and due on 18/12/2026 (D1 `EcheanceAppel`, D3 v162 BO-82), the next
 * assembly (21/01/2027) and a distribution announced without its amount (29/01/2027). Each
 * commitment's called amount includes the tranches paid (`people.ts`).
 */
export function institutionalEvents(today: string): Seeded[] {
  const fromNav = (days: number) => daysFrom(today, lastQuarterEnd(today)) + days
  const paidCall = (key: string, paidOn: number, bp: number): Seeded => ({
    key,
    fund: EPD8,
    kind: 'capital_call',
    announced: fromNav(paidOn - 30),
    due: fromNav(paidOn),
    commitmentShareBp: bp,
    confirmed: fromNav(paidOn - 20),
    closed: fromNav(paidOn),
  })
  return [
    paidCall('epd8-call-t1', -447, 2_000),
    paidCall('epd8-call-t2', -226, 1_500),
    // D3 BO-82 draws it at 12 %, paid on 15/09/2026: #573's design request.
    paidCall('epd8-call-paid', -77, 1_000),
    {
      key: 'epd8-distribution-paid',
      fund: EPD8,
      shareClass: 'I',
      kind: 'distribution',
      announced: fromNav(-45),
      due: fromNav(-15),
      // 27 000,00 € to the SC's 13 320,755 units.
      perUnit: '2.026912',
      confirmed: fromNav(-30),
      closed: fromNav(-15),
    },
    // D1 `AssembleesVotes`: the annual assembly held on 18/06/2026, and the next one, 21/01/2027.
    {
      key: 'epd8-assembly-held',
      fund: EPD8,
      kind: 'assembly',
      announced: fromNav(-134),
      due: fromNav(-104),
      closed: fromNav(-104),
      papers: { convocation: true, minutes: true },
      assemblyType: 'annual',
    },
    // Tranche 4 (D1 `EcheanceAppel`, D3 v162 BO-82: 10 %, due on 18/12/2026, its notice of
    // 25/11/2026 confirming it, announced on 13/10/2026), not yet paid.
    {
      key: 'epd8-call',
      fund: EPD8,
      kind: 'capital_call',
      announced: -64,
      due: 2,
      commitmentShareBp: 1_000,
      confirmed: -21,
    },
    {
      key: 'epd8-assembly',
      fund: EPD8,
      kind: 'assembly',
      announced: -10,
      due: 36,
      papers: { convocation: true },
      assemblyType: 'annual',
    },
    // « Une distribution est annoncée pour le 29/01/2027 : son montant n'est pas encore confirmé ».
    {
      key: 'epd8-distribution',
      fund: EPD8,
      shareClass: 'I',
      kind: 'distribution',
      announced: -8,
      due: 44,
    },
  ]
}
