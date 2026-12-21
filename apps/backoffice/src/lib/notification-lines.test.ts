import { describe, expect, it } from 'vitest'
import type { StaffNotification } from './account'
import { formatsOf } from './formats'
import {
  byPeriod,
  filtered,
  notificationLine,
  notificationText,
  notificationWhen,
} from './notification-lines'

const { say } = formatsOf('fr')
const NOW = new Date('2026-11-12T09:40:00+01:00')

const line = (over: Partial<StaffNotification>): StaffNotification => ({
  id: 'n',
  code: 'STAFF_PAYMENT_RECEIVED',
  subjectType: 'subscription',
  target: null,
  params: {},
  readAt: null,
  createdAt: '2026-11-12T09:31:00+01:00',
  group: 'operations',
  client: null,
  fund: null,
  ...over,
})

describe('a staff notification’s line (BO-10, D3 v238)', () => {
  it('says what happened with the names `core` gave, as the canvas writes it', () => {
    expect(
      [
        line({ client: 'Lucien Bardoux', params: { case: 'payer' } }),
        line({ client: 'Agathe Périssol', params: { case: 'short' } }),
        line({ code: 'STAFF_CENTRALISED', params: { cutOffDate: '2026-10-29' } }),
        line({
          code: 'STAFF_CONTACT_CHANGED',
          group: 'responses',
          client: 'Camille Vasseur',
          params: { firm: 'Hélianthe Patrimoine' },
        }),
        line({ code: 'TASK_LATE', group: 'reminders', params: { kind: 'payment_mismatch' } }),
        line({ code: 'STAFF_DOCUMENT_PUBLISHED', params: { count: '3' } }),
      ].map((n) => notificationText(n, say, 'fr')),
    ).toEqual([
      'Paiement reçu pour Lucien Bardoux : le payeur n’est pas le porteur',
      'Paiement reçu pour Agathe Périssol, inférieur au montant attendu',
      'Centralisation du 29/10/2026 exécutée',
      'Hélianthe Patrimoine a modifié les coordonnées de Camille Vasseur',
      'Rapprocher un paiement : la tâche dépasse son délai',
      '3 documents publiés',
    ])
  })

  it('falls back on the bell’s sentence when a name it needs is missing', () => {
    expect(
      [
        line({ params: { case: 'payer' } }),
        line({ client: 'Lucien Bardoux', params: { case: 'unknown' } }),
        line({ code: 'TASK', group: 'tasks' }),
        line({ code: 'STAFF_DOCUMENT_PUBLISHED', params: { count: 'x' } }),
      ].map((n) => notificationText(n, say, 'fr')),
    ).toEqual([
      'Un paiement a été reçu.',
      'Un paiement a été reçu.',
      'Une tâche vous a été confiée.',
      'Des documents ont été publiés.',
    ])
  })

  it('says when: the time today, « Hier à » the day before, then the date', () => {
    expect(
      ['2026-11-12T09:31:00+01:00', '2026-11-11T17:48:00+01:00', '2026-11-08T10:00:00+01:00'].map(
        (at) => notificationWhen(at, say, 'fr', NOW),
      ),
    ).toEqual(['09:31', 'Hier à 17:48', 'Le 08/11/2026'])
    expect(notificationLine(line({}), say, 'fr', NOW)).toBe('Suivi des opérations · 09:31')
  })

  it('groups by day in Paris and filters by unread and category', () => {
    const items = [
      line({ id: 'a' }),
      line({ id: 'b', createdAt: '2026-11-08T10:00:00+01:00', readAt: '2026-11-09T10:00:00Z' }),
      line({ id: 'c', createdAt: '2026-11-02T10:00:00+01:00', group: 'reminders' }),
    ]
    expect(byPeriod(items, NOW).map((p) => [p.period, p.items.map((i) => i.id)])).toEqual([
      ['today', ['a']],
      ['week', ['b']],
      ['earlier', ['c']],
    ])
    expect(filtered(items, { unread: true, category: null }).map((i) => i.id)).toEqual(['a', 'c'])
    expect(filtered(items, { unread: false, category: 'reminders' }).map((i) => i.id)).toEqual([
      'c',
    ])
  })
})
