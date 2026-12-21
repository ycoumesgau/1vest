import type {
  appUser,
  distributionAgreement,
  firmMembership,
  organisation,
  parameter,
} from '../db/schema'
import { SPOT_CHECK_DEFAULT, SPOT_CHECK_PARAMETER } from '../remuneration/spot-checks'
import { TASK_DELAYS_DEFAULT, TASK_DELAYS_PARAMETER } from '../work/delays'
import { shareClassId } from './funds'
import { seedId } from './ids'
import {
  ADVISER_FIRM,
  aliasAddress,
  FIRST_AGREEMENT_FIRM,
  type mailbox,
  OTHER_FIRM,
  THIRD_FIRM,
} from './personas'

type Insert<T extends { $inferInsert: unknown }> = T['$inferInsert']

/**
 * « Être mis en relation » (issue #253; D3 v97 to v100, BO-25-relation and BO-50): the partner
 * firms' distribution agreements, the third firm and its adviser, the firm without an agreement
 * (`FIRST_AGREEMENT_FIRM`) and its head, and BO-94's delays of the work queue. Invented, as D3 draws them: Lormel's and the third firm's agreements open VYO part A1;
 * Hélianthe's opens QFC and VFO 3, every class of each its listing showed as retail (VFO 3's
 * D and D2 too: the agreement pays on holdings, and neither takes an order here), and not VYO,
 * so that sales chooses between the two others. D2 v137 (PAR-40) opens it VCE 3 part A, VFC 3 part A,
 * Momentum Europe 2026 part A and VYC part A1: the four funds open for subscription its
 * advisers sell.
 */
const VYO = 'vyo-onevest-yield-opportunities'
const HELIANTHE_FUNDS: Record<string, string[]> = {
  'onevest-capital-europe-3': ['A'],
  'qorval-founders-club': ['A'],
  'onevest-flexible-opportunities-3': ['A', 'C', 'D', 'D2', 'E'],
  'onevest-founders-club-3': ['A'],
  'onevest-momentum-europe-2026': ['A'],
  'vyc-onevest-yield-credit': ['A1'],
}
/**
 * Hélianthe's yearly retrocessions, in basis points (D2 v130 `helianthe-positions.md`: 0,81 %
 * VCE 3, 0,80 % QFC, 0,90 % VFO 3, part A); every other class of its agreement sets none.
 */
export const HELIANTHE_RATES: Record<string, number> = {
  'onevest-capital-europe-3:A': 81,
  'qorval-founders-club:A': 80,
  'onevest-flexible-opportunities-3:A': 90,
}

const orgId = (key: string) => seedId('organisation', key)

export function introductionRows(box: ReturnType<typeof mailbox>) {
  const organisations: Insert<typeof organisation>[] = [
    {
      id: orgId(THIRD_FIRM.key),
      kind: 'adviser_firm',
      legalName: THIRD_FIRM.legalName,
      legalForm: THIRD_FIRM.legalForm,
      jurisdiction: 'FR',
      address: THIRD_FIRM.address,
      // Its « Contact 1vest » (BO-51): the only sales user of the demo, as for every firm.
      ownerUserId: seedId('user', 'staff-sales'),
    },
    {
      id: orgId(FIRST_AGREEMENT_FIRM.key),
      kind: 'adviser_firm',
      legalName: FIRST_AGREEMENT_FIRM.legalName,
      legalForm: FIRST_AGREEMENT_FIRM.legalForm,
      jurisdiction: 'FR',
      address: FIRST_AGREEMENT_FIRM.address,
      regulatoryNumber: FIRST_AGREEMENT_FIRM.regulatoryNumber,
      ownerUserId: seedId('user', 'staff-sales'),
    },
  ]
  const head = FIRST_AGREEMENT_FIRM.head
  const p = THIRD_FIRM.adviser
  const users: Insert<typeof appUser>[] = [
    {
      id: seedId('user', p.key),
      email: aliasAddress(p.alias, box),
      personId: null,
      audience: 'partner',
      displayName: `${p.firstNames} ${p.lastName}`,
    },
    {
      id: seedId('user', head.key),
      email: aliasAddress(head.alias, box),
      personId: null,
      audience: 'partner',
      displayName: `${head.firstNames} ${head.lastName}`,
    },
  ]
  const memberships: Insert<typeof firmMembership>[] = [
    {
      id: seedId('firm_membership', p.key),
      userId: seedId('user', p.key),
      adviserFirmId: orgId(THIRD_FIRM.key),
      role: 'adviser',
    },
    {
      id: seedId('firm_membership', head.key),
      userId: seedId('user', head.key),
      adviserFirmId: orgId(FIRST_AGREEMENT_FIRM.key),
      role: 'firm_admin',
    },
  ]
  const agreement = (firm: string, fund: string, code: string, startsOn: string) => ({
    id: seedId('distribution_agreement', `${firm}:${fund}:${code}`),
    adviserFirmId: orgId(firm),
    shareClassId: shareClassId(fund, code),
    startsOn,
  })
  const agreements: Insert<typeof distributionAgreement>[] = [
    agreement(OTHER_FIRM.key, VYO, 'A1', '2025-02-03'),
    agreement(THIRD_FIRM.key, VYO, 'A1', '2024-09-12'),
    ...Object.entries(HELIANTHE_FUNDS).flatMap(([fund, codes]) =>
      codes.map((code) => ({
        ...agreement(ADVISER_FIRM.key, fund, code, '2026-01-15'),
        // Three years, as D2 v144 PAR-60 draws it: « Valable jusqu'au 14/01/2029 ».
        endsOn: '2029-01-14',
        retrocessionBp: HELIANTHE_RATES[`${fund}:${code}`] ?? null,
      })),
    ),
  ]
  const parameters: Insert<typeof parameter>[] = [
    { key: TASK_DELAYS_PARAMETER, value: TASK_DELAYS_DEFAULT },
    // BO-94 « Rémunération », « Contrôle par sondage » (D3 v202): 3 households, 14 and 60 days.
    { key: SPOT_CHECK_PARAMETER, value: SPOT_CHECK_DEFAULT },
  ]
  return { organisations, users, memberships, agreements, parameters }
}

/**
 * The civility of the demo's partner users, for the gender of « Conseiller » or « Conseillère »
 * (D3 v100): their accounts have no person.
 */
export const ADVISER_CIVILITY: ReadonlyMap<string, 'M.' | 'Mme'> = new Map(
  [ADVISER_FIRM.admin, ADVISER_FIRM.adviser, OTHER_FIRM.adviser, THIRD_FIRM.adviser].map((a) => [
    seedId('user', a.key),
    a.civility,
  ]),
)
