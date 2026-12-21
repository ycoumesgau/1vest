/**
 * How long a conversation is kept after its last question (#454): twelve months for investors and
 * advisers (D1 `Assistant`, « conservées douze mois », PRD 10 9.6), ninety days for the staff (D3
 * `BO-47-copilote`, « restent 90 jours »). The daily run purges what has passed it.
 */
export const RETENTION = { investor: 12, partner: 12 } as const

/** The end of a conversation's retention, from `now`, for the user's audience. */
export function retentionEnd(audience: 'investor' | 'partner' | 'backoffice', now: Date): Date {
  if (audience === 'backoffice') return new Date(now.getTime() + 90 * 86_400_000)
  const end = new Date(now)
  end.setUTCMonth(end.getUTCMonth() + RETENTION[audience])
  return end
}
