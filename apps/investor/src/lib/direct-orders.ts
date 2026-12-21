import { api } from './core'

/**
 * Whether she subscribed on her own (`direct`), whatever became of those orders: the switch that
 * shows them to her firm (INV-03, INV-102; D1 v189). Every order she reads, not only those she
 * holds now: a signed one goes to the middle office's review, and the switch was gone (J4, the
 * replay of 8 December).
 */
export async function subscribedAlone(): Promise<boolean> {
  return (await api.subscriptions()).some((s) => s.channel === 'direct')
}
