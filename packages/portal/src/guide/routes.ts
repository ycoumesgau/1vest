import { t } from '@1vest/i18n'
import { NextResponse } from 'next/server'
import { core } from '../core'
import { fromForm } from '../routes'
import { callerOf, cookieOptions } from '../session'
import { OTHERS_COOKIE, VISITOR_MAX_AGE } from '../visitor'
import { guideApi } from './api'
import { entryJourneysOf, entryProgressOf } from './entry'

/**
 * The guide layer's routes of a portal (PRD 50, DL-10, DL-12, DL-13): each app's `route.ts`
 * under `/parcours/` exports what `guideRoutes()` returns. They answer the page's script in JSON
 * and call `core` with the browser's mark only: no session is needed, and none is used. A POST
 * from another site's page is refused, as the sign-in's forms are (`fromForm`).
 */
export const GUIDE_PATHS = {
  mailbox: '/parcours/boite',
  catalogue: '/parcours/catalogue',
  others: '/parcours/autres',
  video: '/parcours/video',
} as const

const noStore = { 'cache-control': 'no-store' }
const answer = (status: number, body: unknown) =>
  NextResponse.json(body, { status, headers: noStore })

/** A subject as the reader's language says it, the way BO-92 reads its key. */
function subjectOf(key: string | null, locale: 'fr' | 'en') {
  if (!key) return ''
  try {
    return t(key as Parameters<typeof t>[0], locale) ?? ''
  } catch {
    return ''
  }
}

/** An e-mail that carries a code (a sign-in, a signature) or links: the line above the message. */
const howOf = (template: string) =>
  template.startsWith('sign-in.') || template === 'signature-code' ? 'code' : 'link'

export function guideRoutes() {
  return {
    /** DL-10: the visitor's mailbox, newest first; polled while the window is open. */
    async mailbox(request: Request) {
      const locale = new URL(request.url).searchParams.get('lang') === 'en' ? 'en' : 'fr'
      const lines = await guideApi.mailbox(callerOf(request))
      if (lines === null) return answer(404, { error: 'not_found' })
      return answer(200, {
        items: lines.map((l) => ({
          id: l.id,
          // An address of the mailbox is never shown: a recipient with no account is named by its
          // role, the file's client in a journey, a client invited in a free visit.
          to: l.toName ?? t(l.runId ? 'ui.guide.mail.client' : 'ui.guide.mail.invited', locale),
          subject: subjectOf(l.subjectKey, locale),
          at: l.at,
          run: l.runId,
          how: howOf(l.template),
        })),
      })
    },
    /**
     * D0 v138: the guided journeys of the banner's panel, as the entry shows them, with this
     * browser's progress. It reads only: no session is opened or needed.
     */
    async catalogue(request: Request) {
      const locale = new URL(request.url).searchParams.get('lang') === 'en' ? 'en' : 'fr'
      const [catalogue, profiles] = await Promise.all([
        guideApi.journeys(callerOf(request)),
        core.profiles('investor'),
      ])
      const { begun, total } = entryProgressOf(catalogue)
      return answer(200, {
        journeys: entryJourneysOf(catalogue, profiles.body.items ?? [], locale),
        // « 2 sur 13 » counts the journeys begun, done or under way (D0 v138: 1 Fait, 1 En cours).
        progress: { done: begun, total },
      })
    },
    /** DL-10: one e-mail, rendered as its reader sees it: its subject and its document. */
    async message(request: Request, context: { params: Promise<{ id: string }> }) {
      const { id } = await context.params
      const read = await guideApi.message(callerOf(request), id)
      if (read.status !== 200 || !read.body) return answer(404, { error: 'not_found' })
      // Its address stays in `core`: the list names the recipient.
      const { subject, html } = read.body
      return answer(200, { subject, html })
    },
    /**
     * DL-13 « Afficher les dossiers des autres visiteurs »: a cookie of this browser on this
     * application, forwarded to `core` (`x-visitor-others`). `{ on }`.
     */
    async others(request: Request) {
      if (!fromForm(request)) return answer(403, { error: 'forbidden' })
      let on = false
      try {
        on = ((await request.json()) as { on?: unknown }).on === true
      } catch {
        on = false
      }
      const response = answer(200, { on })
      // Host-only, as every cookie but the mark (auth-and-access ADR): it holds on this application.
      if (on) response.cookies.set(OTHERS_COOKIE, '1', cookieOptions(VISITOR_MAX_AGE))
      else response.cookies.set(OTHERS_COOKIE, '', cookieOptions(0))
      return response
    },
    /** PRD 4.3: the presentation video was watched to its end; the home then offers it discreetly. */
    async video(request: Request) {
      if (!fromForm(request)) return answer(403, { error: 'forbidden' })
      const read = await guideApi.videoSeen(callerOf(request))
      return answer(read.status === 200 ? 200 : 404, read.body ?? { error: 'not_found' })
    },
  }
}
