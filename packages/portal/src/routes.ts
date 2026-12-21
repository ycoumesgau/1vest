import { NextResponse } from 'next/server'
import {
  AUDIENCES,
  type Audience,
  callCore,
  core,
  homeOrigin,
  type InvitationAnswer,
  type Opened,
  portalUrls,
  type SessionError,
} from './core'
import { relayPhrase } from './dictation/relay'
import { guideApi, RUN_CLIENT } from './guide/api'
import {
  APPEARANCE_COOKIE,
  callerOf,
  cookieOptions,
  INVITATION_COOKIE,
  LOCALE_COOKIE,
  SESSION_COOKIE,
  SIGNIN_COOKIE,
  SIGNUP_COOKIE,
} from './session'
import { RUN_COOKIE } from './visitor'

/**
 * The portals' sign-in routes (issue #135), one set per portal: each app's `route.ts` files
 * export what `authRoutes(audience)` returns. Every step is a form posted to the portal's
 * server, which calls `core` and answers with a redirection (303): the address, the code and the
 * token never reach an address bar, a log or a Referer, and the pages work before any script.
 *
 * The paths a portal serves, with the screens of D1: `/connexion` (INV-01), `/connexion/code`
 * (INV-02), `/auth/link` (the e-mail's link, `core`'s `LINK_PATH`), and these routes under
 * `/auth/`.
 */
/** Where a page posts a dictated phrase: the portal's own route, never `core`. */
export const DICTATION_PATH = '/auth/dictee'
/** How long the portal waits for `core` on a phrase: no longer than the page (25 s). */
export const DICTATION_TIMEOUT_MS = 25_000

export const PATHS = {
  signIn: '/connexion',
  code: '/connexion/code',
  home: '/',
  /** INV-03 (investor): the invitation's landing, its code, and INV-04 after it. */
  invitation: '/invitation',
  invitationCode: '/invitation/code',
  /** The landing when the portal no longer holds the invitation (D1 v197). */
  invitationAgain: '/invitation?reprendre=1',
  welcome: '/bienvenue',
  /** INV-04 after a good code whose invitation could not be taken (D1 v197). */
  welcomeUntaken: '/bienvenue?invitation=echec',
  /** INV-03 after an LP's answer (D1 v252 `InvitationEtats`). */
  invitationAnswered: '/invitation/reponse',
} as const
/**
 * INV-03's answer on an LP's start link, waiting beside the token for the code: its fields
 * only, never the token, and never longer than the token's cookie.
 */
export const INVITATION_ANSWER_COOKIE = 'iv_invitation_answer'
/** What a cookie safely holds once encoded; a longer answer goes back to its form, never cut. */
const ANSWER_MAX = 3000
/** An invitation's token as `core` issues it; anything else is never sent on. */
const INVITATION_TOKEN = /^[A-Za-z0-9_-]{20,100}$/

const CODE_MINUTES = 10
/**
 * How long INV-03's token waits in its cookie: an hour, beyond its first code, so that a code
 * asked again later still names the invitation (core keeps it open far longer).
 */
const INVITATION_MINUTES = 60
const see = (request: Request, path: string) =>
  NextResponse.redirect(new URL(path, request.url), 303)
const originOf = (url: string) => {
  try {
    return new URL(url).origin
  } catch {
    return null
  }
}

/**
 * A form of this portal, or, for a demo profile, of one of the three portals or of the
 * demonstration's home (whose « Commencer » opens a journey's first profile): a browser always
 * sends `Origin` on a POST from another site, so a page elsewhere cannot sign a visitor in or
 * out. A request with no `Origin` is not from a browser's form, and is taken as such.
 */
export function fromForm(request: Request, others = false) {
  const origin = request.headers.get('origin')
  if (!origin || origin === 'null') return origin === null
  const own = originOf(request.url)
  const allowed = new Set([own])
  if (others) {
    for (const url of Object.values(portalUrls())) allowed.add(originOf(url))
    allowed.add(homeOrigin())
  }
  return allowed.has(origin)
}

async function form(request: Request): Promise<FormData | null> {
  try {
    return await request.formData()
  } catch {
    return null
  }
}
const field = (data: FormData | null, name: string) => {
  const value = data?.get(name)
  return typeof value === 'string' ? value.trim() : ''
}
const cookieOf = (request: Request, name: string) => {
  const header = request.headers.get('cookie') ?? ''
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key !== name) continue
    try {
      return decodeURIComponent(rest.join('='))
    } catch {
      return null
    }
  }
  return null
}

/**
 * The LP's answer from INV-03's form (`choix`, then the person's and the colleague's fields), or
 * null when the form carries none (a retail client's landing). The form's checks only: `core`
 * judges the answer.
 */
function answerOf(data: FormData | null): InvitationAnswer | null {
  const choice = field(data, 'choix')
  if (choice !== 'take' && choice !== 'hand_over') return null
  const answer: InvitationAnswer = {
    choice,
    name: field(data, 'nom'),
    position: field(data, 'fonction'),
  }
  if (choice === 'hand_over') {
    const outside = field(data, 'externe') === '1'
    answer.handover = {
      name: field(data, 'invite_nom'),
      email: field(data, 'invite_email'),
      outside,
      endsOn: outside ? dayOf(field(data, 'invite_fin')) : null,
      message: field(data, 'message') || null,
    }
  }
  return answer
}

/**
 * « Dernier jour de l'accès » as typed (JJ/MM/AAAA, D1 v270 `InvitationConseilExterne`), as `core`
 * reads a day (AAAA-MM-DD); anything else is kept as typed, for `core` to refuse and the form to
 * show again; empty is none.
 */
export function dayOf(typed: string): string | null {
  const value = typed.trim()
  if (!value) return null
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value)
  if (!m) return value
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const at = new Date(Date.UTC(y, mo - 1, d))
  if (at.getUTCFullYear() !== y || at.getUTCMonth() !== mo - 1 || at.getUTCDate() !== d)
    return value
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/**
 * `core`'s refused fields, as INV-03's address carries them back (`champs=name:required,…`), each
 * field with its reason, so that the form says each under its field (D1 v270 `InvitationRefus`).
 */
export function refusedQuery(fields: Record<string, string> | undefined): string {
  const pairs = Object.entries(fields ?? {}).filter(
    ([f, c]) => /^[A-Za-z.]{1,40}$/.test(f) && /^[a-z_]{1,40}$/.test(c),
  )
  const list = pairs.length > 0 ? pairs : [['choice', 'required']]
  return list.map(([f, c]) => `${f}:${c}`).join(',')
}

/** The answer of its cookie, or null for none or anything else than an answer. */
function storedAnswer(request: Request): InvitationAnswer | null {
  const raw = cookieOf(request, INVITATION_ANSWER_COOKIE)
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as InvitationAnswer
    if (value?.choice !== 'take' && value?.choice !== 'hand_over') return null
    if (typeof value.name !== 'string' || typeof value.position !== 'string') return null
    return value
  } catch {
    return null
  }
}

/** The answer as its cookie holds it, or null when it would not fit. */
function answerCookie(answer: InvitationAnswer): string | null {
  const json = JSON.stringify(answer)
  return encodeURIComponent(json).length > ANSWER_MAX ? null : json
}

/**
 * A path of this portal, or null: resolved against the portal's own address, it must stay on
 * it, and its path must not start with two slashes (`//evil.test`, `/\evil.test`, a tab inside
 * the slashes and `/.//evil.test` all leave).
 */
export function localPath(value: string, base = 'https://portal.invalid') {
  if (!value.startsWith('/')) return null
  try {
    const url = new URL(value, base)
    // `/.//evil.test` resolves to the path `//evil.test`, which a redirect reads as another host.
    if (url.origin !== new URL(base).origin || url.pathname.startsWith('//')) return null
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return null
  }
}

/**
 * INV-03 after the session opened (by the code, or the e-mail's link): the invitation is taken
 * with the new session, then INV-04. Not taken, or core not answering: INV-04 says so, and the
 * token stays for the landing to try again (D1 v197 `BienvenueInvitationEchec`).
 */
async function taking(request: Request, opened: Opened, invitation: string) {
  // An LP's answer travels only beside the token it was given with (its cookie is set with it).
  const answer = storedAnswer(request)
  const taken = await core
    .acceptInvitation('investor', invitation, callerOf(request, opened.token), answer ?? undefined)
    .catch(() => null)
  if (answer && taken?.status === 400) {
    // A refused field: back to the form, both cookies kept, the session open.
    return signedIn(
      request,
      opened,
      `${PATHS.invitation}?erreur=reponse&champs=${encodeURIComponent(refusedQuery(taken.body.fields))}`,
    )
  }
  if (taken?.status !== 200 && taken?.status !== 201) {
    const response = signedIn(request, opened, PATHS.welcomeUntaken)
    // No answer outlives a failure: the token goes with it (a retail client's stays to retry).
    if (answer) forgetInvitation(response)
    return response
  }
  // A signatory invited with the tax form goes straight to it (#1152, D1 (suite) v51 4 b),
  // through « Bienvenue » first, which a new account owes and an old one passes (`suite`).
  const next = typeof taken.body.next === 'string' ? localPath(taken.body.next) : null
  const response = signedIn(
    request,
    opened,
    answer
      ? answered(answer, taken.body)
      : next
        ? `${PATHS.welcome}?${new URLSearchParams({ suite: next })}`
        : PATHS.welcome,
  )
  forgetInvitation(response)
  return response
}

/** INV-03 after the answer: what was chosen, the subscription, and to whom it was handed. */
function answered(answer: InvitationAnswer, body: { subscriptionId?: string | null }) {
  const query = new URLSearchParams({ choix: answer.choice })
  if (body.subscriptionId) query.set('souscription', body.subscriptionId)
  if (answer.choice === 'hand_over' && answer.handover?.name) query.set('a', answer.handover.name)
  return `${PATHS.invitationAnswered}?${query}`
}

/** The invitation's token and its answer, together: neither waits without the other. */
function forgetInvitation(response: NextResponse) {
  response.cookies.delete(INVITATION_COOKIE)
  response.cookies.delete(INVITATION_ANSWER_COOKIE)
}

/**
 * PAR-60: an adviser invited by their firm head, signed in at the address invited, joins the firm.
 * Whatever the answer, the token is spent on this browser: a link already taken or ended leaves
 * a session with no firm, which the space says as it says any.
 */
async function joining(request: Request, opened: Opened, invitation: string) {
  await core
    .acceptInvitation('partner', invitation, callerOf(request, opened.token))
    .catch(() => null)
  const response = signedIn(request, opened, PATHS.home)
  forgetInvitation(response)
  return response
}

/**
 * The choices a person keeps on this browser (INV-103 « Langue », « Apparence »): « Se
 * déconnecter » clears them, so the next person starts from their own account. A session
 * opened clears the theme only: a visitor's language, chosen on the sign-in page, stays hers.
 */
export const PERSONAL_COOKIES = [APPEARANCE_COOKIE, LOCALE_COOKIE] as const

/** The guide's run on this host, forgotten (as « Quitter le parcours » does): the run itself stays. */
function forgetRun(response: NextResponse) {
  response.cookies.set(RUN_COOKIE, '', cookieOptions(0))
  return response
}

/** Whether this browser's run, if any, waits for its client to sign in on this application. */
async function clientAwaited(request: Request, audience: Audience) {
  const caller = callerOf(request)
  if (!caller.run) return true
  const held = await guideApi.run(caller, caller.run).catch(() => null)
  const step = held?.run.state === 'started' ? held.steps[held.run.step - 1] : undefined
  return step?.app === audience && step.profile === RUN_CLIENT
}

/** The session opened: its cookie until `core`'s end of session, then the home. */
function signedIn(request: Request, opened: Opened, path: string = PATHS.home) {
  return withSession(see(request, path), opened)
}

/** A response that opens the session `core` gave: its cookie, nothing of a sign-in left over. */
export function withSession(response: NextResponse, opened: Opened) {
  const seconds = Math.max(60, Math.floor((Date.parse(opened.expiresAt) - Date.now()) / 1000))
  response.cookies.set(SESSION_COOKIE, opened.token, cookieOptions(seconds))
  response.cookies.delete(SIGNIN_COOKIE)
  response.cookies.delete(SIGNUP_COOKIE)
  // The theme is the account's (INV-103): another person's choice on this browser does not follow.
  response.cookies.delete(APPEARANCE_COOKIE)
  return response
}

/** Where a refused code or link sends the visitor back, with what to show; never the address. */
function refused(request: Request, error: SessionError, link: boolean) {
  if (link || error.error === 'link_invalid') return see(request, `${PATHS.signIn}?erreur=lien`)
  if (error.error === 'invalid_code') {
    return see(
      request,
      error.attemptsLeft > 0
        ? `${PATHS.code}?erreur=code&essais=${error.attemptsLeft}`
        : `${PATHS.code}?erreur=essais`,
    )
  }
  return see(request, `${PATHS.code}?erreur=expire`)
}

export function authRoutes(audience: Audience) {
  return {
    /** INV-01's « Continuer », and INV-02's « Renvoyer le code » (the address from its cookie). */
    async code(request: Request) {
      if (!fromForm(request)) return new Response(null, { status: 403 })
      const data = await form(request)
      const email =
        field(data, 'email') || (data?.get('resend') ? cookieOf(request, SIGNIN_COOKIE) : '')
      if (!email) return see(request, `${PATHS.signIn}?erreur=email`)
      // PAR-60: an adviser opened from their firm's invitation asks with its token, so that their
      // account is born at this code (invitations ADR).
      const invited = audience === 'partner' ? cookieOf(request, INVITATION_COOKIE) : undefined
      const answer = await core.requestCode(
        audience,
        email,
        callerOf(request),
        invited && INVITATION_TOKEN.test(invited) ? { invitation: invited } : {},
      )
      // Past the hour's limit of codes (auth ADR), refused address, or core not answering: each
      // says its own words on the sign-in, never « Trois codes incorrects ».
      if (answer.status === 429) return see(request, `${PATHS.signIn}?erreur=codes`)
      if (answer.status === 400) return see(request, `${PATHS.signIn}?erreur=email`)
      if (answer.status !== 202) return see(request, `${PATHS.signIn}?erreur=indisponible`)
      const response = see(request, data?.get('resend') ? `${PATHS.code}?envoye=1` : PATHS.code)
      response.cookies.set(SIGNIN_COOKIE, email, cookieOptions(CODE_MINUTES * 60))
      // A sign-up's new code keeps it a sign-up: its session still opens on INV-04.
      if (data?.get('resend') && cookieOf(request, SIGNUP_COOKIE))
        response.cookies.set(SIGNUP_COOKIE, '1', cookieOptions(CODE_MINUTES * 60))
      return response
    },

    /** INV-02's « Continuer » with the code, or the e-mail's link with its token. */
    async session(request: Request) {
      if (!fromForm(request)) return new Response(null, { status: 403 })
      const data = await form(request)
      const token = field(data, 'token')
      const email = cookieOf(request, SIGNIN_COOKIE)
      if (!token && !email) return see(request, PATHS.signIn)
      const proof = token ? { token } : { email: email as string, code: field(data, 'code') }
      const answer = await core.openSession(audience, proof, callerOf(request))
      if (answer.status !== 201)
        return refused(request, answer.body as SessionError, Boolean(token))
      const opened = answer.body as Opened
      // A guided journey goes on only where its step waits for the client to sign in here (the
      // file's client by the mailbox, J3's sign-up); any other sign-in explores freely.
      const kept = await clientAwaited(request, audience)
      const done = (response: NextResponse) => (kept ? response : forgetRun(response))
      // The code's e-mail also holds a link: opened from an invitation, it takes it as the code does.
      const invitation = cookieOf(request, INVITATION_COOKIE)
      if (audience === 'investor' && invitation && INVITATION_TOKEN.test(invitation))
        return done(await taking(request, opened, invitation))
      // PAR-60: the adviser joins the firm with this first session, then its home.
      if (audience === 'partner' && invitation && INVITATION_TOKEN.test(invitation))
        return done(await joining(request, opened, invitation))
      // A direct sign-up's first session opens on INV-04, by its code or its link.
      const first = audience === 'investor' && cookieOf(request, SIGNUP_COOKIE)
      return done(signedIn(request, opened, first ? PATHS.welcome : PATHS.home))
    },

    /**
     * INV-03's « C'est bien moi, recevoir mon code », and « Renvoyer le code » after it: the
     * invitation's token alone, which `core` reads the invited address from (file-confirmation
     * ADR). The token waits in its own cookie for the code; the address never reaches the portal.
     */
    async invitationCode(request: Request) {
      if (!fromForm(request)) return new Response(null, { status: 403 })
      const data = await form(request)
      const resend = Boolean(data?.get('resend'))
      const token = resend ? cookieOf(request, INVITATION_COOKIE) : field(data, 'token')
      // A resend past the cookie's hour: the person opens the e-mail's link again (D1 v197).
      if (resend && !token) return see(request, PATHS.invitationAgain)
      if (!token || !INVITATION_TOKEN.test(token)) return see(request, PATHS.invitation)
      // INV-03 on an LP's link: the answer waits beside the token for the code; a resend keeps
      // the one already given, for as long as the token.
      const lp = resend ? storedAnswer(request) : answerOf(data)
      const stored = lp ? answerCookie(lp) : null
      const keep = (response: NextResponse) => {
        const life = cookieOptions(INVITATION_MINUTES * 60)
        response.cookies.set(INVITATION_COOKIE, token, life)
        if (stored) response.cookies.set(INVITATION_ANSWER_COOKIE, stored, life)
        else response.cookies.delete(INVITATION_ANSWER_COOKIE)
        return response
      }
      if (lp && !stored)
        return keep(
          see(
            request,
            `${PATHS.invitation}?erreur=reponse&champs=${encodeURIComponent('handover.message:carry')}`,
          ),
        )
      const answer = await core
        .requestCode(audience, null, callerOf(request), { invitation: token })
        .catch(() => ({ status: 503, body: {} as { error?: string } }))
      const back = (error: string) => keep(see(request, `${PATHS.invitation}?erreur=${error}`))
      // An invitation's code is a sign-in's: never held by the day's cap (file-confirmation ADR).
      if (answer.status === 429) return back('codes')
      if (answer.status !== 202) return back('indisponible')
      return keep(see(request, resend ? `${PATHS.invitationCode}?envoye=1` : PATHS.invitationCode))
    },

    /**
     * INV-03's code: the session opens on the invitation's token and the code, then the person
     * takes the invitation (E2: their signatory grant), and INV-04 welcomes them. A taking that
     * fails, or that core does not answer, leaves them signed in, on INV-04 that says so.
     */
    async invitationSession(request: Request) {
      if (!fromForm(request)) return new Response(null, { status: 403 })
      const data = await form(request)
      const invitation = cookieOf(request, INVITATION_COOKIE)
      if (!invitation) return see(request, PATHS.invitationAgain)
      if (!INVITATION_TOKEN.test(invitation)) return see(request, PATHS.invitation)
      const answer = await core.openSession(
        audience,
        { invitation, code: field(data, 'code') },
        callerOf(request),
      )
      if (answer.status !== 201) {
        const error = answer.body as SessionError
        const path =
          error.error === 'invalid_code'
            ? error.attemptsLeft > 0
              ? `${PATHS.invitationCode}?erreur=code&essais=${error.attemptsLeft}`
              : `${PATHS.invitationCode}?erreur=essais`
            : `${PATHS.invitationCode}?erreur=expire`
        return see(request, path)
      }
      return taking(request, answer.body as Opened, invitation)
    },

    /**
     * PAR-60: the link of an adviser's invitation (E4 of the partner portal). Its token waits in
     * its cookie for the code that the sign-in PAR-01 asks for the address typed; the link itself
     * opens no session (invitations ADR).
     */
    async invitation(request: Request) {
      const token = new URL(request.url).searchParams.get('token') ?? ''
      const response = see(request, PATHS.signIn)
      if (audience === 'partner' && INVITATION_TOKEN.test(token))
        response.cookies.set(INVITATION_COOKIE, token, cookieOptions(INVITATION_MINUTES * 60))
      return response
    },

    /**
     * A demo profile of this portal (owner's choice of 29 November 2026: it opens without a
     * code, as D1 draws it). Another portal's picker posts here for this portal's profiles.
     */
    async profile(request: Request) {
      if (!fromForm(request, true)) return new Response(null, { status: 403 })
      const data = await form(request)
      const answer = await core.openProfile(audience, field(data, 'profile'), callerOf(request))
      if (answer.status === 429) return see(request, `${PATHS.signIn}?erreur=limite`)
      if (answer.status !== 201) return see(request, `${PATHS.signIn}?erreur=profil`)
      // « Changer de profil »: the session it replaces ends in `core` too, not only in the browser.
      const previous = cookieOf(request, SESSION_COOKIE)
      if (previous) await core.closeSession(audience, callerOf(request, previous))
      // A person chosen in a picker explores freely (owner's test of 14 December 2026): a run this
      // browser played here waits, resumed from the home, and its guide shows no more.
      return forgetRun(signedIn(request, answer.body as Opened))
    },

    /** « Se déconnecter »: the session ends in `core`, then the cookie. */
    async signOut(request: Request) {
      if (!fromForm(request)) return new Response(null, { status: 403 })
      const token = cookieOf(request, SESSION_COOKIE)
      if (token) await core.closeSession(audience, callerOf(request, token))
      const response = see(request, PATHS.signIn)
      response.cookies.delete(SESSION_COOKIE)
      // Nothing of this person's invitation or sign-up waits for the next one on this browser.
      forgetInvitation(response)
      response.cookies.delete(SIGNUP_COOKIE)
      for (const name of PERSONAL_COOKIES) response.cookies.delete(name)
      return forgetRun(response)
    },

    /**
     * INV-103 « Supprimer définitivement » (#1105, D1 suite v39): `core` erases the account; once
     * it has, this browser forgets it as « Se déconnecter » does, and the page goes to the
     * sign-in page with its banner. A refusal or a failure answers the dialog, which stays.
     */
    async accountErase(request: Request) {
      if (audience !== 'investor' || !fromForm(request)) return new Response(null, { status: 403 })
      const token = cookieOf(request, SESSION_COOKIE)
      if (!token) return NextResponse.json({ ok: false }, { status: 401 })
      const answer = await callCore('investor/me/erase', {
        ...callerOf(request, token),
        method: 'POST',
        body: {},
      }).catch(() => null)
      if (answer?.status !== 200) return NextResponse.json({ ok: false }, { status: 502 })
      const response = NextResponse.json({ ok: true, next: `${PATHS.signIn}?supprime=1` })
      response.cookies.delete(SESSION_COOKIE)
      forgetInvitation(response)
      response.cookies.delete(SIGNUP_COOKIE)
      for (const name of PERSONAL_COOKIES) response.cookies.delete(name)
      return forgetRun(response)
    },

    /**
     * A dictated phrase from a TextArea of this portal (dictation ADR): relayed to `core` with
     * the session, which the page never holds; only the words, or an error code, come back.
     */
    async dictation(request: Request) {
      const token = cookieOf(request, SESSION_COOKIE)
      return relayPhrase(request, async (audio) =>
        token
          ? callCore(`${audience}/dictation`, {
              ...callerOf(request, token),
              method: 'POST',
              body: audio,
              contentType: 'audio/wav',
              signal: AbortSignal.timeout(DICTATION_TIMEOUT_MS),
            })
          : null,
      )
    },

    /**
     * « Envoyer le message » of « Aide à la connexion » (D0 v163, #1242): signed out, a form of
     * this portal only; `core` judges the fields and the caps. Answers what the page shows:
     * `sent`, the refused `fields`, `capped`, or `down`.
     */
    async signInHelp(request: Request) {
      if (!fromForm(request)) return new Response(null, { status: 403 })
      let input: { email?: unknown; message?: unknown } = {}
      try {
        input = (await request.json()) as typeof input
      } catch {
        return Response.json({ result: 'down' }, { status: 400 })
      }
      if (typeof input.email !== 'string' || typeof input.message !== 'string')
        return Response.json({ result: 'down' }, { status: 400 })
      const answer = await core
        .signInHelp(
          audience,
          { email: input.email.trim().slice(0, 254), message: input.message.slice(0, 4000) },
          callerOf(request),
        )
        .catch(() => null)
      if (answer?.status === 202) return Response.json({ result: 'sent' })
      if (answer?.status === 400 && answer.body.fields)
        return Response.json({ result: 'fields', fields: answer.body.fields })
      if (answer?.status === 429 && answer.body.error === 'daily_cap')
        return Response.json({ result: 'capped' })
      return Response.json({ result: 'down' })
    },

    /** « Tout marquer comme lu »: the ids the panel shows. */
    async markRead(request: Request) {
      if (!fromForm(request)) return new Response(null, { status: 403 })
      const token = cookieOf(request, SESSION_COOKIE)
      if (!token) return new Response(null, { status: 401 })
      let ids: string[] = []
      try {
        const body = (await request.json()) as { ids?: unknown }
        if (Array.isArray(body.ids)) ids = body.ids.filter((id) => typeof id === 'string')
      } catch {
        return new Response(null, { status: 400 })
      }
      const answer = await core.markRead(audience, ids.slice(0, 100), callerOf(request, token))
      return new Response(null, { status: answer.status === 200 ? 204 : answer.status })
    },

    /**
     * A notification opened from the bell (#132: « a notification is read once opened »): it is
     * marked read, then the visitor goes to the screen it leads to. A link, so that it works from
     * the panel and the notifications screen alike; marking one's own notification read is all
     * it does.
     */
    async openNotification(request: Request, context: { params: Promise<{ id: string }> }) {
      const token = cookieOf(request, SESSION_COOKIE)
      if (!token) return see(request, PATHS.signIn)
      const { id } = await context.params
      const who = callerOf(request, token)
      const list = await core.notifications(audience, who, 100)
      const found = (list.body.items ?? []).find((n) => n.id === id)
      if (!found) return see(request, '/notifications')
      if (!found.readAt) await core.markRead(audience, [id], who)
      return see(request, (found.target && localPath(found.target)) || '/notifications')
    },

    /**
     * BO-11 « Recherche »: the field asks it as it is typed; `core` answers with what the
     * session may read. The back office's alone; nothing is cached.
     */
    async search(request: Request) {
      if (audience !== 'backoffice') return new Response(null, { status: 404 })
      const token = cookieOf(request, SESSION_COOKIE)
      if (!token) return new Response(null, { status: 401 })
      const q = (new URL(request.url).searchParams.get('q') ?? '').slice(0, 100)
      const answer = await core.search(audience, q, callerOf(request, token))
      return Response.json(answer.body, {
        status: answer.status,
        headers: { 'cache-control': 'no-store' },
      })
    },

    /** INV-01's language selector. */
    async language(request: Request) {
      if (!fromForm(request)) return new Response(null, { status: 403 })
      const data = await form(request)
      const chosen = field(data, 'locale') === 'en' ? 'en' : 'fr'
      const response = see(request, localPath(field(data, 'back'), request.url) ?? '/')
      response.cookies.set(LOCALE_COOKIE, chosen, {
        ...cookieOptions(365 * 86_400),
        httpOnly: false,
      })
      return response
    },
  }
}

/** Where each portal posts a demo profile: its own `/auth/profil`. */
export function portalsOf(): Record<Audience, string> {
  const urls = portalUrls()
  return Object.fromEntries(
    AUDIENCES.map((a) => [
      a,
      urls[a] ? `${urls[a].replace(/\/$/, '')}/auth/profil` : '/auth/profil',
    ]),
  ) as Record<Audience, string>
}
