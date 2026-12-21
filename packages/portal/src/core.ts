/**
 * The portals' client of `core` (issue #135): every call a portal makes, from its server, with
 * the caller's session. Three portals use it: the second consumer that makes a package (AGENTS.md
 * section 4). It never runs in a browser: the session token and the portals' key stay on the
 * portal's server, and the browser only holds the portal's own HttpOnly cookie.
 *
 * `core` believes the visitor's address (`x-client-ip`, for its per-IP limit) only with the
 * portals' key, `PORTAL_KEY`; the demo profiles answer only that key (auth ADR).
 */
export type Audience = 'investor' | 'partner' | 'backoffice'
export const AUDIENCES: readonly Audience[] = ['investor', 'partner', 'backoffice']

type Env = Record<string, string | undefined>

/** Where each portal answers: the e-mail's link and the demo profiles of another portal. */
export function portalUrls(env: Env = process.env): Record<Audience, string> {
  return {
    investor: env.INVESTOR_URL ?? '',
    partner: env.PARTNER_URL ?? '',
    backoffice: env.BACKOFFICE_URL ?? '',
  }
}

/**
 * The demonstration's home: `1vest.app` when the portals are its subdomains, else the investor
 * portal itself (a `vercel.app` address, a preview), which serves the home under `/demo`.
 */
export function homeOrigin(investor = portalUrls().investor) {
  try {
    const at = new URL(investor)
    return at.hostname.endsWith('.1vest.app') ? 'https://1vest.app' : at.origin
  } catch {
    return 'https://1vest.app'
  }
}

export type Caller = {
  /** The session's token, from the portal's cookie; none for the anonymous routes. */
  token?: string | null
  /** The visitor's address, forwarded for the per-IP limit of the code. */
  ip?: string | null
  /** The visitor's browser, which `core` writes on the session it opens. */
  userAgent?: string | null
  /** The browser's visitor mark, its journey run and its switch (guided journeys ADR). */
  visitor?: string | null
  run?: string | null
  others?: boolean
}

export type CallOptions = Caller & {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  /** A JSON value, or a binary body with its own `contentType` (a dictated phrase). */
  body?: unknown
  contentType?: string
  query?: Record<string, string>
  /** Gives up on `core` (a dictated phrase waits no longer than its page does). */
  signal?: AbortSignal
  /** A header of the call's own: the calendar feed's token, never in the path (calendar feed ADR). */
  headers?: Record<string, string>
}

/**
 * One call to `core`, under `/v1/`: the path as the domain API names it (`investor/me`,
 * `auth/partner/code`). The Response comes back as `core` sent it.
 */
/** The headers `callCore` alone sets. */
const RESERVED = new Set([
  'accept',
  'authorization',
  'content-type',
  'cookie',
  'user-agent',
  'x-client-ip',
  'x-journey-run',
  'x-portal-key',
  'x-visitor',
  'x-visitor-others',
])

export async function callCore(path: string, options: CallOptions = {}, env: Env = process.env) {
  const base = (env.CORE_URL ?? '').replace(/\/$/, '')
  if (!base) throw new Error('CORE_URL is not set')
  // A call's own headers never name the portal's key, the session (nor a cookie), the address
  // or the body's type, even when the call has none of them to set.
  const headers: Record<string, string> = {}
  for (const [name, value] of Object.entries(options.headers ?? {})) {
    const lower = name.toLowerCase()
    if (!RESERVED.has(lower)) headers[lower] = value
  }
  headers.accept = 'application/json'
  if (env.PORTAL_KEY) headers['x-portal-key'] = env.PORTAL_KEY
  if (options.token) headers.authorization = `Bearer ${options.token}`
  if (options.ip) headers['x-client-ip'] = options.ip
  if (options.userAgent) headers['user-agent'] = options.userAgent
  // `core` believes them with the portals' key only, as the address (guided journeys ADR).
  if (options.visitor) {
    headers['x-visitor'] = options.visitor
    if (options.run) headers['x-journey-run'] = options.run
    if (options.others) headers['x-visitor-others'] = '1'
  }
  let body: BodyInit | undefined
  if (options.body !== undefined) {
    const binary =
      options.body instanceof ArrayBuffer ||
      ArrayBuffer.isView(options.body) ||
      options.body instanceof Blob ||
      options.body instanceof ReadableStream
    headers['content-type'] = options.contentType ?? 'application/json'
    body = binary ? (options.body as BodyInit) : JSON.stringify(options.body)
  }
  const query = options.query ? `?${new URLSearchParams(options.query)}` : ''
  return fetch(`${base}/v1/${path}${query}`, {
    method: options.method ?? (body ? 'POST' : 'GET'),
    headers,
    body,
    cache: 'no-store',
    signal: options.signal,
    redirect: 'manual',
    // A stream is sent as it comes (Node asks for the half-duplex mode).
    ...(body instanceof ReadableStream ? { duplex: 'half' } : {}),
  } as RequestInit)
}

export type Answer<T> = { status: number; body: T }

async function json<T>(path: string, options: CallOptions = {}): Promise<Answer<T>> {
  const response = await callCore(path, options)
  const text = await response.text()
  let body: unknown = {}
  try {
    body = text ? JSON.parse(text) : {}
  } catch {
    body = {}
  }
  return { status: response.status, body: body as T }
}

export type Me = {
  user: {
    id: string
    displayName: string
    locale: 'fr' | 'en'
    /** INV-103 « Apparence », when `core` gives it with the session. */
    appearance?: 'light' | 'dark' | 'auto'
    audience: Audience
    /** INV-04: when the notice was accepted, once; null before. */
    noticeAcceptedAt?: string | null
  }
  grants: { scope: 'client_group' | 'holder' | 'subscription'; targetId: string; role: string }[]
  firms: {
    adviserFirmId: string
    role: 'adviser' | 'firm_admin'
    name: string | null
    /** PAR-61: the logo's fingerprint, when the firm has one; the shell asks for it by this. */
    logo?: string | null
    /** The firm's legal line in the partner footer, under R8 (PAR-60). */
    legal?: {
      regulatoryStatus: string | null
      regulatoryNumber: string | null
      professionalAssociation: string | null
    }
  }[]
  staffRoles: ('sales' | 'middle_office' | 'compliance' | 'admin')[]
  /** An account a real person created by sign-up: the soft reset keeps it (D0 v159). */
  kept?: boolean
  /** MOB-04, INV-103: the app's device of the investor's session; null in a browser (#391). */
  deviceId?: string | null
  /** Whether Face ID is on for that device; null in a browser. */
  deviceBiometrics?: boolean | null
  /** Face ID confirms an act from this device: its secret was given (#393). */
  deviceSigning?: boolean | null
}

export type ProfileRole =
  | 'investor_advised'
  | 'lp_representative'
  | 'lp_team_admin'
  | 'adviser'
  | 'firm_admin'
  | 'sales'
  | 'middle_office'
  | 'compliance'
  | 'compliance_second'
  | 'middle_office_second'
  | 'admin'

export type DemoProfile = {
  key: string
  userId: string
  name: string
  civility: 'M.' | 'Mme'
  audience: Audience
  role: ProfileRole
  place: string | null
}

export type Level = 'block' | 'todo' | 'info' | 'unread'
export type SectionCount = Record<Level, number> & { kinds: Record<string, number> }
export type Counts = { sections: Record<string, SectionCount>; unread: number }

export type CoreNotification = {
  id: string
  code: string
  category: string
  /** What it is about (`redemption_request`, …): its text may depend on it (#561). */
  subjectType?: string | null
  target: string | null
  params: Record<string, string>
  /** An adviser's or staff's line: the client `core` names (PAR-11), when still reached. */
  client?: string | null
  readAt: string | null
  createdAt: string
}

export type Opened = { token: string; expiresAt: string }
/** INV-03's landing (`core`'s `GET /v1/invitations/{token}`). */
export type Landing = {
  kind: 'client_by_adviser' | 'lp_by_sales' | 'colleague_by_team_admin'
  state: 'open' | 'taken' | 'expired' | 'revoked' | 'closed'
  /** The invited address, masked (« e•••@exemple.fr »). */
  email: string
  name: string | null
  message: string | null
  invitedBy: string | null
  byHouse: boolean
  expiresAt: string
  civility: string | null
  firm: { name: string; city: string | null } | null
  /** An LP's start link (E3), while open: the position its sales contact gave. */
  position?: string | null
  /** An LP's start link, while open: the group's and the fund's names. */
  subscription?: { group: string; fund: string } | null
  /** An LP's start link, while open: the team's administrators, `you` for the invited person. */
  administrators?: { name: string; civility: string | null; you: boolean }[] | null
  /**
   * E4 to the legal representative the entity's tax form is sent to (#1152, D1 (suite) v51 4):
   * the entity while open, and once taken whether her signature came since; null otherwise.
   */
  signature?: { entity: string | null; signed: boolean | null } | null
}
/** INV-03's answer on an LP's start link: « Je m'en occupe », or « Je passe la main » to whom. */
export type InvitationAnswer = {
  choice: 'take' | 'hand_over'
  name: string
  position: string
  handover?: {
    email: string
    name: string
    outside?: boolean
    endsOn?: string | null
    message?: string | null
  }
}
/** What a code request carries beside the address (`core`'s `auth/{audience}/code`). */
export type CodeRequest = {
  signUp?: { firstNames: string; lastName: string; phone: string; consent: true }
  invitation?: string
}
export type SessionError =
  | { error: 'invalid_code'; attemptsLeft: number }
  | { error: 'code_expired' | 'link_invalid' | 'invalid_request' | 'unknown_profile' }

/** The domain API's calls a portal makes, typed. */
export const core = {
  /**
   * E1. With `signUp`, the investor's direct sign-up (INV-05), its account born at the code; with
   * `invitation`, the invited address of INV-03 gets its account and a code.
   */
  requestCode: (
    audience: Audience,
    email: string | null,
    caller: Caller,
    with_: CodeRequest = {},
  ) =>
    json<{ status?: 'sent'; error?: string }>(`auth/${audience}/code`, {
      ...caller,
      // INV-03: the invitation's token alone names the address, which the portal never holds.
      body: email === null ? with_ : { email, ...with_ },
    }),
  openSession: (
    audience: Audience,
    proof:
      | { email: string; code: string }
      | { invitation: string; code: string }
      | { token: string },
    caller: Caller,
  ) => json<Opened | SessionError>(`auth/${audience}/session`, { ...caller, body: proof }),
  /** INV-03's read, anonymous: who invites, to what, the state of the link, the address masked. */
  invitation: (token: string) => json<Landing>(`invitations/${encodeURIComponent(token)}`, {}),
  /** INV-03: the invited person, signed in with the code, takes the invitation. */
  acceptInvitation: (
    audience: Audience,
    token: string,
    caller: Caller,
    answer?: InvitationAnswer,
  ) =>
    json<{
      invitationId?: string
      /** An LP start link: the subscription just taken or handed over. */
      subscriptionId?: string | null
      /** The page it leads to once taken: the entity's tax form to sign (#1152); else none. */
      next?: string | null
      error?: string
      fields?: Record<string, string>
    }>(
      `${audience}/invitations/accept`,
      // `core` alone judges the answer: the session's address, the fields, the demo mailbox.
      { ...caller, body: answer ? { ...answer, token } : { token } },
    ),
  closeSession: (audience: Audience, caller: Caller) =>
    json<object>(`auth/${audience}/session`, { ...caller, method: 'DELETE' }),
  profiles: (audience: Audience) =>
    json<{ items?: DemoProfile[] }>(`auth/${audience}/profiles`, {}),
  openProfile: (audience: Audience, profile: string, caller: Caller) =>
    json<Opened | SessionError>(`auth/${audience}/profiles`, { ...caller, body: { profile } }),
  me: (audience: Audience, caller: Caller) => json<Me>(`${audience}/me`, caller),
  counts: (audience: Audience, caller: Caller) => json<Counts>(`${audience}/counts`, caller),
  notifications: (audience: Audience, caller: Caller, limit = 20) =>
    json<{ items?: CoreNotification[] }>(`${audience}/notifications`, {
      ...caller,
      query: { limit: String(limit) },
    }),
  /** Whether the dictation is offered, and for how long (dictation ADR). */
  dictation: (audience: Audience, caller: Caller) =>
    json<{ offered?: boolean; longestSeconds?: number }>(`${audience}/dictation`, caller),
  /**
   * « Écrire à 1vest » of « Aide à la connexion » (#1242), anonymous: the message goes to the
   * demo mailbox alone, under its caps.
   */
  signInHelp: (audience: Audience, body: { email: string; message: string }, caller: Caller) =>
    json<{ status?: 'sent'; error?: string; fields?: Record<string, string> }>(
      `auth/${audience}/help`,
      { ...caller, body },
    ),
  markRead: (audience: Audience, ids: string[], caller: Caller) =>
    json<object>(`${audience}/notifications/read`, { ...caller, body: { ids } }),
  /** BO-11 « Recherche »: what the session finds for the text, by kind. */
  search: (audience: Audience, q: string, caller: Caller) =>
    json<object>(`${audience}/search`, { ...caller, query: { q } }),
}
