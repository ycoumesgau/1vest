/**
 * A stand-in for `core` during the accessibility test (`scripts/accessibility.mjs`): the
 * portals' signed-in pages call `core` from their server (issue #135), and the test runs with no
 * database. It answers the reads a portal's shell makes, the investor screens' reads
 * (`accessibility-investor.mjs`), the partner screens' (`accessibility-partner.mjs`) and the back
 * office's (`accessibility-backoffice.mjs`), with fixed invented data (names the seed does not
 * use), to a portal that sends its key and one of the three session tokens it knows (`TOKEN`,
 * `FILE_TOKEN` for a client whose file is still to make, and `UPDATE_TOKEN` for a client whose
 * update is open). Every other call is
 * refused: no page of the audit signs in or writes.
 *
 * The data is chosen to draw what the shell can show: every level of the menu's counts (late,
 * to do, information, unread), the institutional entries, every role of the back office's menu,
 * a firm in the partners' bar, read and unread notifications.
 */
import { createServer } from 'node:http'
import { backofficeRead } from './accessibility-backoffice.mjs'
import {
  AUDIT_PDF,
  DOCUMENTS,
  filePath,
  investorFeed,
  INVESTOR_IDS,
  INVITATION_LANDING,
  investorRead,
} from './accessibility-investor.mjs'
import { partnerRead } from './accessibility-partner.mjs'

export const TOKEN = 'audit-session-token'
/** The guided journey's run audited (`/portefeuille?parcours=X1`): X1 at its second step. */
export const AUDIT_RUN = 'a0d17000-0000-4000-8000-000000000001'
const entry = (id, professions, profile, app) => ({ id, professions, profile, app })
const explore = (id, minutes, spaces, professions, entries, steps, extra = {}) => ({
  id,
  kind: 'explore',
  minutes,
  spaces,
  professions,
  entries,
  steps,
  availability: 'open',
  ended: false,
  endedEntries: [],
  progress: { state: 'new' },
  ...extra,
})
/** The catalogue (`GET /v1/demo/journeys`): three explorations, one in progress, one done. */
const AUDIT_CATALOGUE = [
  explore('X1', 5, ['investor'], ['retail'], [entry('client', ['retail'], 'client-1', 'investor')], 6, {
    progress: { state: 'doing', run: AUDIT_RUN, step: 2, steps: 6 },
  }),
  explore(
    'X2',
    5,
    ['investor', 'partner', 'backoffice'],
    ['retail', 'institutional', 'adviser', 'head', 'middle', 'compliance', 'sales'],
    [
      entry('client', ['retail', 'institutional'], 'client-1', 'investor'),
      entry('adviser', ['adviser', 'head'], 'adviser', 'partner'),
      entry('backoffice', ['middle', 'compliance', 'sales'], 'staff-compliance', 'backoffice'),
    ],
    3,
  ),
  explore('X4', 6, ['partner'], ['adviser'], [entry('adviser', ['adviser'], 'adviser', 'partner')], 5, {
    ended: true,
    endedEntries: ['adviser'],
    progress: { state: 'done' },
  }),
]
const X1_STEPS = [
  ['/', '^/$'],
  ['/', '^/portefeuille$'],
  ['/portefeuille', '^/portefeuille/(?!(?:transparence|calendrier|operations|nouveau)(?:/|$))[^/]+$'],
  ['/portefeuille', '^/portefeuille/transparence$'],
  ['/documents', '^/documents/(?!(?:nouveau)(?:/|$))[^/]+$'],
  ['/portefeuille', '^/portefeuille/calendrier$'],
].map(([at, reach]) => ({ app: 'investor', profile: 'client-1', at, reach }))

/** The guide layer's reads, as `core` answers a browser's mark. */
function demoRead(path) {
  if (path === '/v1/demo/journeys') return { status: 200, body: { journeys: AUDIT_CATALOGUE } }
  if (path === '/v1/demo/progress') return { status: 200, body: { done: ['X4'], videoSeen: false } }
  if (path === '/v1/demo/runs') return { status: 200, body: { items: [] } }
  if (path === '/v1/demo/mailbox') return { status: 200, body: { items: [] } }
  if (path === `/v1/demo/runs/${AUDIT_RUN}`)
    return {
      status: 200,
      body: {
        run: {
          id: AUDIT_RUN,
          journey: 'X1',
          entry: 'client',
          state: 'started',
          step: 2,
          mine: true,
          startedAt: '2026-12-07T10:00:00.000Z',
          endedAt: null,
        },
        steps: X1_STEPS,
      },
    }
  return null
}
/**
 * The session of a client whose file is still to make (the file on its own, `/dossier`, D1
 * v201): its holder is the direct order's, with a draft file; every other read is the same.
 */
export const FILE_TOKEN = 'audit-session-token-file'
/** The session of an approved client whose update is open (INV-106, D1 v228 `MiseAJour`). */
export const UPDATE_TOKEN = 'audit-session-token-update'
/** The back office's sales session: BO-23 « Inviter un investisseur institutionnel » is theirs. */
export const SALES_TOKEN = 'audit-session-token-sales'

const profile = (key, name, civility, audience, role, place = null) => ({
  key,
  userId: `user-${key}`,
  name,
  civility,
  audience,
  role,
  place,
})
const CLIENT = profile('client-1', 'Mathilde Garnier-Rouvière', 'Mme', 'investor', 'investor_advised')
const LP = profile('lp2-admin', 'Hugo Castagné', 'M.', 'investor', 'lp_team_admin', 'Groupe Quercine')
const ADVISER = profile('adviser', 'Lucie Montagnac', 'Mme', 'partner', 'adviser', 'Ardéval Patrimoine')
const FIRM_ADMIN = profile('adviser-admin', 'Antoine Bréval', 'M.', 'partner', 'firm_admin', 'Ardéval Patrimoine')
const STAFF = [
  profile('staff-middle-office', 'Sarah Benali', 'Mme', 'backoffice', 'middle_office'),
  profile('staff-sales', 'Grégoire Aubertin-Lesueur', 'M.', 'backoffice', 'sales'),
  profile('staff-compliance', 'Isabelle Kerjean', 'Mme', 'backoffice', 'compliance'),
  profile('staff-compliance-second', 'Thomas Lemaire-Dutour', 'M.', 'backoffice', 'compliance_second'),
  profile('staff-admin', 'Camille Rochebrune', 'Mme', 'backoffice', 'admin'),
]
const ADMIN = STAFF[4]
const SALES = STAFF[1]

/** The demo profiles each portal lists, in core's order (`apps/core/src/domain/auth/demo.ts`). */
export const PROFILES = {
  investor: [CLIENT, LP, ADVISER, STAFF[0]],
  partner: [ADVISER, FIRM_ADMIN, CLIENT, LP, STAFF[0]],
  backoffice: STAFF,
}

/** Who the session is, per portal: the profile whose menu holds the most entries. */
export const ME = {
  investor: {
    user: { id: LP.userId, displayName: LP.name, locale: 'fr', audience: 'investor' },
    // The group draws the institutional menu; the holder, the investor screens' reads (#137).
    grants: [
      { scope: 'client_group', targetId: 'group-quercine', role: 'lp_team_admin' },
      { scope: 'holder', targetId: INVESTOR_IDS.holder, role: 'signatory' },
    ],
    firms: [],
    staffRoles: [],
  },
  partner: {
    user: { id: FIRM_ADMIN.userId, displayName: FIRM_ADMIN.name, locale: 'fr', audience: 'partner' },
    grants: [],
    firms: [{ adviserFirmId: 'firm-ardeval', role: 'firm_admin', name: 'Ardéval Patrimoine' }],
    staffRoles: [],
  },
  backoffice: {
    user: { id: ADMIN.userId, displayName: ADMIN.name, locale: 'fr', audience: 'backoffice' },
    grants: [],
    firms: [],
    staffRoles: ['admin'],
  },
}

/** The back office's session of `SALES_TOKEN`: the sales side, BO-23's only users. */
export const ME_SALES = {
  user: { id: SALES.userId, displayName: SALES.name, locale: 'fr', audience: 'backoffice' },
  grants: [],
  firms: [],
  staffRoles: ['sales'],
}

/** The investor session of `FILE_TOKEN`: holders of one client, a file to make or just sent. */
export const ME_FILE = {
  user: {
    id: 'user-audit-new',
    displayName: 'Élise Morvan',
    locale: 'fr',
    audience: 'investor',
    noticeAcceptedAt: '2026-11-20T09:30:00.000Z',
  },
  // The file on its own is the first holder's; the direct order the second's; the order held
  // with the team (D1 v215) the third's.
  grants: [
    { scope: 'holder', targetId: INVESTOR_IDS.newHolder, role: 'signatory' },
    { scope: 'holder', targetId: INVESTOR_IDS.directHolder, role: 'signatory' },
    { scope: 'holder', targetId: INVESTOR_IDS.heldHolder, role: 'signatory' },
  ],
  firms: [],
  staffRoles: [],
}

/** The investor session of `UPDATE_TOKEN`: one holder, her update open. */
export const ME_UPDATE = {
  ...ME_FILE,
  user: { ...ME_FILE.user, id: 'user-audit-update' },
  grants: [{ scope: 'holder', targetId: INVESTOR_IDS.updateHolder, role: 'signatory' }],
}

const section = (block, todo, info, unread) => ({ block, todo, info, unread, kinds: {} })
export const COUNTS = {
  investor: {
    sections: {
      portfolio: section(0, 1, 0, 0),
      // INV-29's tab counts the consultation to vote (`ASSEMBLIES`).
      commitments: { ...section(1, 0, 0, 0), kinds: { 'consultation.to_vote': 1 } },
      documents: section(0, 0, 2, 3),
    },
    unread: 2,
  },
  partner: {
    sections: {
      clients: section(1, 0, 0, 0),
      subscriptions: section(0, 3, 1, 0),
      documents: section(0, 0, 0, 4),
      firm: section(0, 1, 0, 0),
    },
    // The partner's notifications below hold two unread lines.
    unread: 2,
  },
  backoffice: {
    sections: {
      queue: section(2, 5, 0, 0),
      subscriptions: section(0, 4, 0, 0),
      investors: section(1, 0, 0, 0),
      compliance: section(0, 2, 0, 0),
      partners: section(0, 0, 1, 0),
      operations: section(1, 1, 0, 0),
      // One e-mail not delivered: BO-92's tab count and BO-90's « À regarder ».
      admin: { ...section(1, 0, 0, 0), kinds: { 'outbox.failed': 1 } },
    },
    unread: 3,
  },
}

const AT = '2026-11-20T09:30:00.000Z'
export const NOTIFICATIONS = {
  items: [
    { id: 'n-1', code: 'N1', category: 'action', target: '/', params: {}, readAt: null, createdAt: AT },
    { id: 'n-2', code: 'N3', category: 'action', target: null, params: {}, readAt: null, createdAt: AT },
    { id: 'n-3', code: 'N18', category: 'info', target: '/', params: {}, readAt: AT, createdAt: AT },
  ],
}

/**
 * What the stand-in answers: a status and a body, or null for a refused call. `key` is the
 * portals' key it was started with.
 */
export function answer(method, path, headers, key) {
  if (headers['x-portal-key'] !== key) return null
  const filing = headers.authorization === `Bearer ${FILE_TOKEN}`
  const updating = headers.authorization === `Bearer ${UPDATE_TOKEN}`
  const selling = headers.authorization === `Bearer ${SALES_TOKEN}`
  const signedIn = headers.authorization === `Bearer ${TOKEN}` || filing || updating || selling
  // « Ajouter à mon agenda » (#541): the window's three calls, two of them writes, and no other.
  const feed = /^\/v1\/investor\/(calendar\/feed(?:\/preview|\/links)?)$/.exec(path)
  if (feed) {
    const reply = investorFeed(method, feed[1])
    if (!reply) return null
    return signedIn ? reply : { status: 401, body: { error: 'unauthenticated' } }
  }
  if (method !== 'GET') return null
  // INV-03's landing, anonymous: the audit's invitation, and none other.
  const invited = /^\/v1\/invitations\/([^/]+)$/.exec(path)
  if (invited) {
    return invited[1] === INVESTOR_IDS.invitation
      ? { status: 200, body: INVITATION_LANDING }
      : { status: 404, body: { error: 'not_found' } }
  }
  // MOB-06's phone page, anonymous: the audit's capture link, and none other.
  const captured = /^\/v1\/capture\/([^/]+)$/.exec(path)
  if (captured) {
    return captured[1] === INVESTOR_IDS.capture
      ? {
          status: 200,
          body: {
            category: 'identity_document',
            step: null,
            photos: 0,
            expiresAt: '2026-11-15T10:10:00.000Z',
          },
        }
      : { status: 404, body: { error: 'not_found' } }
  }
  // The guide layer (PRD 50, G2 and G3), to the browser's mark only: the catalogue on every page's
  // banner and on the home, and X1's run on the page audited in a journey.
  if (path.startsWith('/v1/demo/')) return headers['x-visitor'] ? demoRead(path) : null
  // The app's store links (#1107), both set: `/application` is audited with its choices and its
  // QR code (state 1 at 1280 px, 4 b at 390 px), Chromium's agent reading as no phone.
  if (path === '/v1/app-links') {
    return {
      status: 200,
      body: {
        ios: 'https://testflight.apple.com/join/AbCd1234',
        android: 'https://play.google.com/apps/testing/app.onevest.demo',
      },
    }
  }
  let m = /^\/v1\/auth\/(investor|partner|backoffice)\/profiles$/.exec(path)
  if (m) return { status: 200, body: { items: PROFILES[m[1]] } }
  // Claire's conversations (#436): the assistant's page lists them at its start, none here.
  if (signedIn && /^\/v1\/(investor|partner|backoffice)\/assistant\/conversations$/.test(path)) {
    return { status: 200, body: [] }
  }
  // The views pinned from Claire's answers (#447): the investor's and the adviser's homes read
  // them, none here, so INV-10 and PAR-10 are audited without the section.
  if (signedIn && /^\/v1\/(investor|partner)\/assistant\/pins$/.test(path)) {
    return { status: 200, body: { items: [] } }
  }
  m = /^\/v1\/(investor|partner|backoffice)\/(me|counts|notifications|dictation)$/.exec(path)
  // The investor screens' reads (issue #137), with the data of `accessibility-investor.mjs`.
  if (!m && path.startsWith('/v1/investor/')) {
    const read = investorRead(path.slice('/v1/investor/'.length), `http://${headers.host}`)
    if (!read) return null
    return signedIn ? read : { status: 401, body: { error: 'unauthenticated' } }
  }
  // The lexicon is open to advisers too (PAR-80-aide, #1241): the same entries as the investor's.
  if (path === '/v1/partner/glossary') {
    if (!signedIn) return { status: 401, body: { error: 'unauthenticated' } }
    return investorRead('glossary', `http://${headers.host}`)
  }
  // The partner screens' reads (issue #136), with the data of `accessibility-partner.mjs`.
  if (!m && path.startsWith('/v1/partner/')) {
    if (!signedIn) return { status: 401, body: { error: 'unauthenticated' } }
    return partnerRead(path)
  }
  // The back office's screens' reads (issue #138), with the data of `accessibility-backoffice.mjs`.
  if (!m && path.startsWith('/v1/backoffice/')) {
    if (!signedIn) return { status: 401, body: { error: 'unauthenticated' } }
    return backofficeRead(path)
  }
  if (!m) return null
  if (!signedIn) return { status: 401, body: { error: 'unauthenticated' } }
  const [, audience, read] = m
  if (read === 'me')
    return {
      status: 200,
      body:
        audience === 'backoffice' && selling
          ? ME_SALES
          : audience !== 'investor'
            ? ME[audience]
            : filing
            ? ME_FILE
            : updating
              ? ME_UPDATE
              : ME[audience],
    }
  if (read === 'counts') return { status: 200, body: COUNTS[audience] }
  // The dictation offered, so that its microphone is audited in every long text field.
  if (read === 'dictation') return { status: 200, body: { offered: true, longestSeconds: 120 } }
  // PAR-11: an adviser's lines name their category, the client and the fund.
  if (audience === 'partner') return { status: 200, body: PARTNER_NOTIFICATIONS }
  return { status: 200, body: NOTIFICATIONS }
}

const PARTNER_LABELS = [
  { group: 'client_subscriptions', client: 'Client Audit', fund: null },
  { group: 'onevest_requests', client: 'Client Audit', fund: null },
  { group: 'payments_units', client: 'Client Audit', fund: null },
]
export const PARTNER_NOTIFICATIONS = {
  items: NOTIFICATIONS.items.map((n, i) => ({ ...n, ...PARTNER_LABELS[i] })),
  next: null,
}

/**
 * Whether a call is a screen's read the stand-in did not answer, refused or not 200: a partner
 * screen's (`TOKEN`, under `/v1/partner/`), or one of the file's steps or INV-106's (`FILE_TOKEN`
 * or `UPDATE_TOKEN`, under `/v1/investor/`, whose client reads `[]` or null for a 404 and would
 * draw a piece with no name). A page that makes one is audited with less than it draws, so the
 * audit fails it.
 */
export function unanswered(method, path, headers, key, reply) {
  if (headers['x-portal-key'] !== key) return false
  const partner = headers.authorization === `Bearer ${TOKEN}` && path.startsWith('/v1/partner/')
  const filing =
    (headers.authorization === `Bearer ${FILE_TOKEN}` ||
      headers.authorization === `Bearer ${UPDATE_TOKEN}`) &&
    path.startsWith('/v1/investor/')
  if (!partner && !filing) return false
  // A write is answered only by the window's calls (`investorFeed`), as `core` does: 200, or 201
  // for a QR code's link.
  return !(reply?.status === 200 || (method !== 'GET' && reply?.status === 201))
}

/**
 * Starts the stand-in on a port of the system; resolves to the server. `server.unanswered`
 * lists the screens' reads it could not answer (`unanswered`), in order.
 */
export function startCore(key) {
  const missed = []
  const server = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname
    // A document's file, at the address its download read gave (as storage serves a signed one);
    // the journey order's form, to the portal's key and session only, as core serves it.
    const form =
      path === `/v1/investor/subscriptions/${INVESTOR_IDS.journey}/form` &&
      req.headers['x-portal-key'] === key &&
      req.headers.authorization === `Bearer ${TOKEN}`
    if (req.method === 'GET' && (form || DOCUMENTS.some((id) => path === filePath(id)))) {
      res.writeHead(200, { 'content-type': 'application/pdf' })
      res.end(AUDIT_PDF)
      return
    }
    const reply = answer(req.method, path, req.headers, key)
    if (unanswered(req.method, path, req.headers, key, reply)) missed.push(`${req.method} ${path}`)
    res.writeHead(reply?.status ?? 404, { 'content-type': 'application/json' })
    res.end(JSON.stringify(reply?.body ?? { error: 'not_found' }))
  })
  server.unanswered = missed
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)))
}
