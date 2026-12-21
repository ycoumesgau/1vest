// The push notifications of the mobile app (foundations 12.1, investor PRD 11.2 rule 4), sent by
// `core` from the outbox. The body of a single notice is its in-app line (`portal.notif.*`),
// which names no amount, fund or document; these are the push's own texts.
export const pushFr = {
  'push.title': '1vest Démo',
  'push.grouped': '{{count}} actions vous attendent.',
} as const

export const pushEn: Record<keyof typeof pushFr, string> = {
  'push.title': '1vest Demo',
  'push.grouped': '{{count}} actions are waiting for you.',
}
