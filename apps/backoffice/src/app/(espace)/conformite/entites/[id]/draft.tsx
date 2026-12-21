import { Badge, EmptyState, StatusBanner } from '@1vest/ui'
import type { draftOf, Ownership } from '../../../../../lib/ownership'
import type { Words } from '../../../../../lib/say'

type Draft = NonNullable<ReturnType<typeof draftOf>>

/**
 * BO-42's banner on a draft (D3 v236 `BO-42-brouillon-sections-etats`, #1238): which section the
 * team sent, what compliance decides already, what waits. Nothing sent: today's banner, a lock,
 * its sentence changed (state 3); a section sent: information (states 1, 2 bis and 2).
 */
export function DraftBanner({
  draft,
  ownership,
  w,
}: {
  draft: Draft
  ownership: Pick<Ownership, 'draftSections'>
  w: Words
}) {
  const { say, locale } = w
  const sent = draft === 'ownership' || draft === 'people' ? ownership.draftSections?.[draft] : null
  return (
    <StatusBanner
      tone="info"
      {...(draft === 'none' ? { icon: 'lock' as const } : {})}
      wide
      locale={locale}
    >
      <b>{say('bo.own.closed.draft')}</b>{' '}
      {sent
        ? sent.by
          ? say(`bo.own.draft.${draft}`, { date: w.date(sent.at), name: sent.by })
          : say(`bo.own.draft.${draft}.noby`, { date: w.date(sent.at) })
        : say(`bo.own.draft.${draft}`)}
    </StatusBanner>
  )
}

/**
 * A block whose section the team has not sent yet, on a draft (D3 v236 states 1, 2 and 2 bis): its
 * title, « Chez le client », and why nothing shows. No gesture, no line: the team may still change
 * what it has not sent. At 390 px a short card, one sentence and no icon (v236 `…-390`).
 */
export function NotSentBlock({
  id,
  title,
  section,
  w,
}: {
  id: string
  title: string
  section: 'ownership' | 'people'
  w: Words
}) {
  const { say } = w
  return (
    <section className="iv-box" aria-labelledby={id}>
      <div className="iv-box__head">
        <h2 className="iv-box__title" id={id}>
          {title}
        </h2>
        <Badge tone="info">{say('bo.own.draft.client')}</Badge>
      </div>
      <div className="bo-wide-only">
        <EmptyState icon="hourglass" title={say(`bo.own.draft.empty.${section}`)} headingLevel="h3">
          {say(`bo.own.draft.empty.${section}.body`)}
        </EmptyState>
      </div>
      <p className="bo-sub bo-narrow-only bo-flush">{say(`bo.own.draft.short.${section}`)}</p>
    </section>
  )
}

/**
 * A block that opens later, on a draft (D3 v236): its title, a badge, and one sentence. Block 2
 * waits for block 1's section (« Chez le client »); block 5 for the file (« À l'envoi du dossier »).
 */
export function WaitingBlock({
  id,
  title,
  kind,
  w,
}: {
  id: string
  title: string
  kind: 'owners' | 'category'
  w: Words
}) {
  const { say } = w
  return (
    <section className="iv-box" aria-labelledby={id}>
      <div className="iv-box__head">
        <h2 className="iv-box__title" id={id}>
          {title}
        </h2>
        {kind === 'owners' ? (
          <Badge tone="info">{say('bo.own.draft.client')}</Badge>
        ) : (
          <span className="iv-badge iv-badge--plain">{say('bo.own.draft.screening')}</span>
        )}
      </div>
      <p className="bo-sub bo-flush">
        {say(kind === 'owners' ? 'bo.own.draft.empty.owners' : 'bo.own.draft.category')}
      </p>
    </section>
  )
}
