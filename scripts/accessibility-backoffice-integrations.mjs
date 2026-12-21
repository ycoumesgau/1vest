/**
 * BO-93 « Intégrations » for the accessibility test (lot 6): what the stand-in of `core` answers
 * for `GET integrations`, every link and a few exchanges, so the audit sees the page full. Its
 * shape is the domain API's (`apps/backoffice/src/lib/core.ts`, `Integrations`). And for
 * `GET api-description`, BO-93's « Documentation de l'API », a few routes in three families
 * (`ApiDescription`).
 */
const none = { requested: null, capped: false }

export const INTEGRATION_READS = {
  integrations: {
    at: '2026-12-14T09:42:00.000Z',
    links: [
      { key: 'salesforce', state: 'connected', lastAt: '2026-12-14T09:41:00.000Z', lastSuccessAt: '2026-12-14T09:41:00.000Z', detail: { items: 2 }, resync: true, ...none },
      { key: 'screening', state: 'failed', lastAt: '2026-12-14T03:00:00.000Z', lastSuccessAt: '2026-12-13T03:00:00.000Z', detail: { provider: 'OpenSanctions', listsAsOf: '2026-12-13' }, resync: true, ...none },
      { key: 'register', state: 'connected', lastAt: '2026-12-14T08:02:00.000Z', lastSuccessAt: '2026-12-14T08:02:00.000Z', detail: {}, resync: true, ...none },
      { key: 'payments', state: 'simulated', lastAt: '2026-12-14T09:10:00.000Z', lastSuccessAt: '2026-12-14T09:10:00.000Z', detail: { received: 3 }, resync: false, ...none },
      { key: 'push', state: 'connected', lastAt: '2026-12-14T09:30:00.000Z', lastSuccessAt: '2026-12-14T09:30:00.000Z', detail: { sent: 4, failed: 0 }, resync: true, ...none },
    ],
    exchanges: [
      { at: '2026-12-14T09:41:00.000Z', link: 'salesforce', what: 'salesforce_read', ok: true, by: null, n: 2 },
      { at: '2026-12-14T09:30:00.000Z', link: 'push', what: 'push_sent', ok: true, by: null, n: null },
      { at: '2026-12-14T03:00:00.000Z', link: 'screening', what: 'screening_failed', ok: false, by: null, n: null },
    ],
  },
  'api-description': {
    version: 'v1',
    total: 5,
    generatedAt: '2026-12-14T09:00:00.000Z',
    families: [
      {
        key: 'subscriptions',
        routes: [
          { method: 'GET', path: '/v1/{audience}/subscriptions', what: 'The subscriptions the caller may read, a page at a time.' },
          { method: 'POST', path: '/v1/{audience}/subscriptions', what: 'Starts a subscription.' },
          { method: 'GET', path: '/v1/{audience}/subscriptions/{id}/payments', what: 'The payments of a subscription, newest first.' },
        ],
      },
      { key: 'settings', routes: [{ method: 'GET', path: '/v1/{audience}/api-description', what: 'Every route of the domain API, the administrator’s only.' }] },
      { key: 'access', routes: [{ method: 'GET', path: '/v1/health', what: 'Answers `{ status: "ok" }` while the service is up.' }] },
    ],
  },
}
