/**
 * The categories of INV-103's table, in its order (D1 v219, `SecuritePreferences`), and the
 * categories of the notices each one governs (`NOTICES`, `write/index.ts`). « Rachats » governs
 * N19, a redemption centralised or executed (#561).
 * Security is always on.
 */
export const PREFERENCE_CATEGORIES = {
  team_requests: ['request', 'file'],
  subscriptions: ['subscription', 'payment'],
  documents: ['document'],
  calendar: ['calendar'],
  redemptions: ['redemption'],
  reminders: ['reminder'],
  security: ['security'],
} as const satisfies Record<string, readonly string[]>

export type PreferenceCategory = keyof typeof PREFERENCE_CATEGORIES
export const CATEGORIES = Object.keys(PREFERENCE_CATEGORIES) as PreferenceCategory[]

/** The preference that governs a notice's category; null for a category no switch governs. */
export function preferenceOf(noticeCategory: string): PreferenceCategory | null {
  return (
    CATEGORIES.find((c) =>
      (PREFERENCE_CATEGORIES[c] as readonly string[]).includes(noticeCategory),
    ) ?? null
  )
}

/**
 * PAR-80's categories for an adviser (D2 v144, « Notifications »), in its order, and the notice
 * codes each one governs. An adviser's switches go by notice code, not by the notice's category:
 * « Paiements et parts émises » takes the funds received and the units issued, which the
 * investor's table counts as subscriptions. Security is always on.
 */
export const PARTNER_CATEGORIES = {
  client_subscriptions: ['N1', 'N5', 'N13', 'N16', 'OWNER', 'PROGRESS'],
  // D2 v214 state 5: « Messages de clients », a client wrote from her space (#1258).
  client_messages: ['CLIENT_MESSAGE'],
  // BO-84: a refused account or invoice asks the firm for another one; a paid statement is a
  // payment the firm receives.
  onevest_requests: [
    'N2',
    'N3',
    'N12',
    'INTRO_PROPOSED',
    'BILLING_ACCOUNT_REFUSED',
    'RETRO_INVOICE_REFUSED',
    'SPOT_CHECK',
  ],
  // N19: units leaving are the other side of units issued (#561).
  payments_units: ['N6', 'N7', 'N8', 'N9', 'N18', 'N19', 'RETRO_STATEMENT_PAID'],
  client_files: [
    'N4',
    'N11',
    'N14',
    'COMPANY_FILE_REPORTED',
    'COMPANY_FILE_TO_CONFIRM',
    'COMPANY_FILE_CORRECTED',
    'COMPANY_FILE_ANSWERED',
    'INTRO_INVITED',
    'INTRO_ANSWERED',
    'CONTACT_ASKED',
    'DIRECT_ORDERS_SHOWN',
    'DIRECT_ORDERS_HIDDEN',
    'REGISTRY_GAP',
  ],
  fund_documents: ['N10', 'N17', 'N20'],
  security: ['N15'],
} as const satisfies Record<string, readonly string[]>

export type PartnerCategory = keyof typeof PARTNER_CATEGORIES
export const PARTNER_CATEGORY_LIST = Object.keys(PARTNER_CATEGORIES) as PartnerCategory[]

/** The adviser's category of a notice code; null for a code no switch governs (TASK, LINK_CORRECTED). */
export function partnerCategoryOf(code: string): PartnerCategory | null {
  return (
    PARTNER_CATEGORY_LIST.find((c) =>
      (PARTNER_CATEGORIES[c] as readonly string[]).includes(code),
    ) ?? null
  )
}

/** The hours PAR-80 offers for the daily summary e-mail, Paris time. */
export const SUMMARY_HOURS = [7, 8, 12, 18] as const

/**
 * BO-10 « Sécurité et préférences » (D3 v238, #1244): a staff member's five categories, in the
 * page's order, and the notice codes each one governs. Security is always on.
 */
export const STAFF_CATEGORIES = {
  // E5: a task given to the member (assigned, taken over).
  tasks: ['TASK'],
  // E9: a task past its due date.
  reminders: ['TASK_LATE'],
  // A client or a firm answered: the contact details changed, a piece asked for arrived, an
  // entity's team corrected a link compliance refused (INV-63).
  responses: ['STAFF_CONTACT_CHANGED', 'STAFF_PIECE_RECEIVED', 'LINK_CORRECTED'],
  // A payment received, a centralisation executed, a document published.
  operations: ['STAFF_PAYMENT_RECEIVED', 'STAFF_CENTRALISED', 'STAFF_DOCUMENT_PUBLISHED'],
  security: ['N15'],
} as const satisfies Record<string, readonly string[]>

export type StaffCategory = keyof typeof STAFF_CATEGORIES
export const STAFF_CATEGORY_LIST = Object.keys(STAFF_CATEGORIES) as StaffCategory[]

/**
 * The categories whose e-mail is off until the member switches it on (D3 v238 draws them so):
 * a payment or an answer is frequent, and the space already shows it.
 */
export const STAFF_EMAIL_OFF: readonly StaffCategory[] = ['responses', 'operations']

/** A staff member's category of a notice code; null for a code no switch governs. */
export function staffCategoryOf(code: string): StaffCategory | null {
  return (
    STAFF_CATEGORY_LIST.find((c) => (STAFF_CATEGORIES[c] as readonly string[]).includes(code)) ??
    null
  )
}
