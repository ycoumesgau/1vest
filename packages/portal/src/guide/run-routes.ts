import { type Locale, t } from '@1vest/i18n'
import { NextResponse } from 'next/server'
import { type Audience, type Caller, core, type Opened, portalUrls } from '../core'
import { fromForm, withSession } from '../routes'
import { callerOf, cookieOptions, LOCALE_COOKIE, SESSION_COOKIE } from '../session'
import { RUN_COOKIE } from '../visitor'
import { guideApi, guideRuns, RUN_CLIENT } from './api'
import { CORNER_COOKIE, isCorner } from './corner'

/**
 * The guide's routes of a portal (PRD 50, DL-01, DL-04 to DL-07, DL-09, DL-11; step G3): « Commencer »,
 * « Reprendre » (which a relay from another application also uses), a step done, the end, « Quitter ».
 * Each app's `route.ts` under `/parcours/` exports what `journeyRoutes(audience)` returns.
 *
 * A step is played in its application with its demo profile: « Reprendre » opens that profile's
 * session, as « Changer de profil » does, unless the session already is that profile, then marks the
 * run this browser plays on this application (a host-only cookie, as every cookie but the mark) and
 * opens the step's page. Like every sign-in step (portal sign-in ADR), a route that may open a
 * session is a form posted to the portal's server and refused by its `Origin`: never a GET. A
 * step on another application sends the browser to that application's « Reprendre » by a page
 * that posts the form there from this one (`handOver`): its `Origin` is this page's, one of the
 * four the routes take. A 307 would not do: a browser sends `Origin: null` on a POST redirected
 * to another origin, which the route refuses (8 December 2026: « Reprendre » from the home led
 * to the application's home, the journey not resumed).
 */
export const RUN_PATHS = {
  start: '/parcours/commencer',
  resume: '/parcours/reprendre',
  step: '/parcours/etape',
  replay: '/parcours/rejouer',
  piece: '/parcours/piece',
} as const

/** The run's cookie lasts a day: a journey is played in a sitting, and resumed from the home. */
const RUN_MAX_AGE = 24 * 3600
const noStore = { 'cache-control': 'no-store' }
const answer = (status: number, body: unknown) =>
  NextResponse.json(body, { status, headers: noStore })
const see = (request: Request, path: string) =>
  NextResponse.redirect(new URL(path, request.url), 303)
const HOME_HOSTNAME = '1vest.app'
const JOURNEY = /^[XJ][0-9]{1,2}$/
const ENTRY = /^[a-z]{2,20}$/

function cookieOf(request: Request, name: string) {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return rest.join('=')
  }
  return null
}

/** A posted form's fields (a form of the guide, or one a 307 posted again); none when unreadable. */
async function fieldsOf(request: Request): Promise<Record<string, string>> {
  try {
    const data = await request.formData()
    const fields: Record<string, string> = {}
    for (const [key, value] of data.entries()) if (typeof value === 'string') fields[key] = value
    return fields
  } catch {
    return {}
  }
}

/** An application's address, or '' when its variable is unset (then nothing is sent there). */
const baseOf = (app: Audience) => portalUrls()[app].replace(/\/$/, '')

/** Where the guide sends the browser for a run: this application's « Reprendre », or another's. */
export function resumeHref(app: Audience | undefined, run: string) {
  const base = app ? baseOf(app) : ''
  return `${base}${RUN_PATHS.resume}?run=${encodeURIComponent(run)}`
}

const html = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  )

/**
 * The page that hands the run over to another application: a form posted there at once by its
 * script (« Ouverture du parcours… » for the blink it shows), its button without a script. The
 * POST leaves from this page, so it carries this origin, which the other application takes.
 */
export function handOver(request: Request, action: string) {
  const chosen = cookieOf(request, LOCALE_COOKIE)
  const locale: Locale = chosen === 'en' ? 'en' : 'fr'
  const page = `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>${html(t('ui.guide.handover', locale))}</title></head><body><form method="post" action="${html(action)}"><p>${html(t('ui.guide.handover', locale))}</p><noscript><button type="submit">${html(t('ui.guide.handover.go', locale))}</button></noscript></form><script>document.forms[0].submit()</script></body></html>`
  return new NextResponse(page, {
    status: 200,
    headers: { ...noStore, 'content-type': 'text/html; charset=utf-8' },
  })
}

async function started(caller: Caller, journey: string, entry: string) {
  const run = await guideApi.start(caller, journey, entry)
  // DL-16: the day's starts that make a file are spent; said apart from a journey not offered.
  if (run.status === 429) return 'capped' as const
  if (run.status !== 201 || !run.body) return null
  const held = await guideApi.run(caller, run.body.id)
  return held ? { id: run.body.id, app: held.steps[held.run.step - 1]?.app } : null
}

export function journeyRoutes(audience: Audience) {
  /**
   * The run's current step, played: in another application (or from the home's host, which plays
   * no step itself), the form posted there from a page of this one (`handOver`); here, the
   * step's profile and its page.
   */
  async function play(request: Request, caller: Caller, id: string, corner = '') {
    const held = id ? await guideApi.run(caller, id) : null
    if (held?.run.state !== 'started') return see(request, '/')
    const step = held.steps[held.run.step - 1]
    if (!step) return see(request, '/')
    if (step.app !== audience || new URL(request.url).hostname === HOME_HOSTNAME) {
      const base = baseOf(step.app)
      if (!base) return see(request, '/')
      // The guide's corner goes with it (D0 v137): that application sets its own cookie.
      const at = isCorner(corner) ? `&corner=${corner}` : ''
      return handOver(
        request,
        `${base}${RUN_PATHS.resume}?run=${encodeURIComponent(held.run.id)}${at}`,
      )
    }
    // The session already is the step's profile: it goes on, nothing is opened.
    const token = cookieOf(request, SESSION_COOKIE)
    const playing = (response: NextResponse) => {
      response.cookies.set(RUN_COOKIE, held.run.id, cookieOptions(RUN_MAX_AGE))
      return response
    }
    if (step.profile === RUN_CLIENT) {
      // The file's client: their own session goes on; any other ends, and the visitor enters as
      // them by the mailbox, its e-mail's link and the code it sends (PRD 50, section 5).
      const client = held.file?.userId
      if (token && client) {
        const me = await core.me(audience, callerOf(request, token))
        if (me.status === 200 && me.body.user.id === client) return playing(see(request, step.at))
      }
      if (token) await core.closeSession(audience, callerOf(request, token))
      // A client still to create (J3, INV-05) starts on the step's page, the sign-up.
      const response = playing(see(request, held.file ? '/connexion' : step.at))
      response.cookies.delete(SESSION_COOKIE)
      return response
    }
    const profiles = (await core.profiles(audience)).body.items ?? []
    const profile = profiles.find((p) => p.key === step.profile && p.audience === audience)
    if (!profile) return see(request, '/')
    if (token) {
      const me = await core.me(audience, callerOf(request, token))
      if (me.status === 200 && me.body.user.id === profile.userId)
        return playing(see(request, step.at))
    }
    const open = await core.openProfile(audience, profile.key, caller)
    if (open.status === 429) return see(request, '/connexion?erreur=limite')
    if (open.status !== 201) return see(request, '/connexion?erreur=profil')
    // The session it replaces ends in `core` too, as « Changer de profil » does.
    if (token) await core.closeSession(audience, callerOf(request, token))
    return playing(withSession(see(request, step.at), open.body as Opened))
  }

  return {
    /**
     * « Commencer » (DL-01, DL-03, DL-11): `{ journey, entry }` in JSON from the catalogue, a
     * profile of the picker or a follow-up of the end, answered with the « Reprendre » its script
     * posts a form to (`{ href }`). Nothing is opened here.
     */
    async start(request: Request) {
      if (!fromForm(request)) return answer(403, { error: 'forbidden' })
      let input: { journey?: unknown; entry?: unknown } = {}
      try {
        input = (await request.json()) as typeof input
      } catch {
        input = {}
      }
      const journey = typeof input.journey === 'string' ? input.journey : ''
      const entry = typeof input.entry === 'string' ? input.entry : ''
      if (!JOURNEY.test(journey) || !ENTRY.test(entry)) return answer(404, { error: 'not_offered' })
      const run = await started(callerOf(request), journey, entry)
      if (run === 'capped') return answer(429, { error: 'daily_cap' })
      if (!run) return answer(404, { error: 'not_offered' })
      return answer(201, { run: run.id, href: resumeHref(run.app, run.id) })
    },

    /**
     * « Reprendre » (DL-05, DL-09): a form posted with `?run=` (a start, a relay, a 307 of another
     * application) or `journey` (the catalogue's « Reprendre », « Ce que j'ai vu »), from a page of
     * one of the three portals. The step's application, its profile, its page.
     */
    async resume(request: Request) {
      if (!fromForm(request, true)) return see(request, '/')
      const caller = callerOf(request)
      const fields = await fieldsOf(request)
      let id = new URL(request.url).searchParams.get('run') ?? fields.run ?? ''
      const journey = fields.journey
      if (!id && journey && JOURNEY.test(journey))
        id =
          (await guideRuns(caller)).find((r) => r.journey === journey && r.state === 'started')
            ?.id ?? ''
      // A relay from another application brings the guide's corner (D0 v137), kept here for the
      // run, host-only and read by the page's script too.
      const url = new URL(request.url)
      const corner = url.searchParams.get('corner') ?? fields.corner ?? ''
      const response = await play(request, caller, id, corner)
      if (id && isCorner(corner))
        response.cookies.set(CORNER_COOKIE, `${id}.${corner}`, {
          httpOnly: false,
          secure: true,
          sameSite: 'lax',
          path: '/',
        })
      return response
    },

    /**
     * The guide's moves (DL-06, DL-09, DL-11), from its script: `{ step }` (« Étape suivante », a
     * relay accepted), `{ end: true }` (« Terminer le parcours »), `{ leave: true }` (« Quitter le
     * parcours »: the run stays, resumed from the home). The run is the one this browser plays here.
     */
    async step(request: Request) {
      if (!fromForm(request)) return answer(403, { error: 'forbidden' })
      const caller = callerOf(request)
      if (!caller.run) return answer(404, { error: 'not_found' })
      let input: { step?: unknown; end?: unknown; leave?: unknown; check?: unknown } = {}
      try {
        input = (await request.json()) as typeof input
      } catch {
        input = {}
      }
      const forget = (response: NextResponse) => {
        response.cookies.set(RUN_COOKIE, '', cookieOptions(0))
        return response
      }
      if (input.leave === true) return forget(answer(200, { left: true }))
      const held = await guideApi.run(caller, caller.run)
      if (held?.run.state !== 'started') return forget(answer(404, { error: 'not_found' }))
      // A step done on its file (PRD 4.1, rule 3): read again while the guide waits for it.
      if (input.check === true)
        return answer(200, {
          step: held.run.step,
          validated: held.validated ?? null,
          ahead: held.ahead ?? held.run.step,
        })
      if (input.end === true) {
        // The last step only: the guide ends a journey the visitor has played through.
        if (held.run.step !== held.steps.length) return answer(422, { error: 'invalid' })
        const ended = await guideApi.move(caller, held.run.id, { state: 'ended' })
        return ended.status === 200 ? forget(answer(200, { ended: true })) : answer(422, {})
      }
      const to = input.step
      // One step forward, or as far as the file already went without a relay (`ahead`: the
      // visitor went on in the page and the guide follows), within the journey's steps.
      const furthest = Math.max(held.run.step + 1, held.ahead ?? 0)
      if (
        typeof to !== 'number' ||
        !Number.isInteger(to) ||
        to <= held.run.step ||
        to > furthest ||
        to > held.steps.length
      )
        return answer(422, { error: 'invalid' })
      const moved = await guideApi.move(caller, held.run.id, { step: to })
      if (moved.status !== 200) return answer(422, { error: 'invalid' })
      const next = held.steps[to - 1]
      return answer(200, {
        step: to,
        // Another application, or another profile here: the relay goes through « Reprendre ».
        href: next ? resumeHref(next.app === audience ? undefined : next.app, held.run.id) : null,
      })
    },

    /**
     * « Déposer l'exemple » (D0 v120): `{ kind }` from the guide's script, answered with the sample
     * piece made for the run's client, which the script puts in the page's file field as the
     * visitor would. Nothing is filed here.
     */
    async piece(request: Request) {
      if (!fromForm(request)) return answer(403, { error: 'forbidden' })
      const caller = callerOf(request)
      if (!caller.run) return answer(404, { error: 'not_found' })
      let kind = ''
      try {
        const input = (await request.json()) as { kind?: unknown }
        kind = typeof input.kind === 'string' ? input.kind : ''
      } catch {
        kind = ''
      }
      const bytes = await guideApi.piece(caller, caller.run, kind)
      if (!bytes) return answer(404, { error: 'not_found' })
      return new NextResponse(bytes, {
        status: 200,
        headers: { ...noStore, 'content-type': 'application/pdf' },
      })
    },

    /** « Rejouer » (« Ce que j'ai vu »): a form posted with `journey`, played from its first entry. */
    async replay(request: Request) {
      if (!fromForm(request)) return see(request, '/')
      const journey = (await fieldsOf(request)).journey ?? ''
      if (!JOURNEY.test(journey)) return see(request, '/')
      const caller = callerOf(request)
      const first = (await guideApi.journeys(caller)).find((j) => j.id === journey)?.entries[0]?.id
      const run = first ? await started(caller, journey, first) : null
      return run && run !== 'capped' ? play(request, caller, run.id) : see(request, '/')
    },
  }
}
