import { Button, Icon } from '@1vest/ui'
import type { EndedAccess } from '@/lib/group'
import { oneLine } from '@/lib/invitation'
import type { Texts } from '@/lib/text'
import './group-ended.css'

/**
 * « Vous n'avez plus accès au Groupe Montclar » (D1 v257 `GroupeSansEntite`, v260
 * `GroupeSansEntiteRetrait`, #647): after sign-in and on any page of the space, for a person
 * whose access to a client group ended, in a space with no navigation. When it ended and who set
 * or withdrew it, whom to ask, « Se déconnecter »; the sentences D1 v263 confirmed (#688), with
 * no word agreed on a person (« qui gère l'équipe », v275, #756) and names held on one line.
 */
export function GroupEnded({ ended, x }: { ended: EndedAccess; x: Texts }) {
  const admins = ended.admins.map(oneLine)
  const named = ended.revoked ? ended.revokedBy : ended.setBy
  const by = named === null ? null : oneLine(named)
  // Named as one who manages the team in the first sentence: not again in the last (v260).
  const namedAdmin = ended.revoked && by !== null && admins.includes(by)
  const first = ended.revoked
    ? by === null
      ? x.say('inv.ended.revoked.unknown', { date: x.day(ended.endedAt) })
      : x.say(namedAdmin ? 'inv.ended.revoked.admin' : 'inv.ended.revoked', {
          name: by,
          date: x.day(ended.endedAt),
        })
    : by === null
      ? x.say('inv.ended.end.unknown', { date: x.day(ended.endedAt) })
      : x.say('inv.ended.end', { name: by, date: x.day(ended.endedAt) })
  const planned =
    ended.revoked && ended.endsAt ? x.say('inv.ended.planned', { date: x.day(ended.endsAt) }) : ''
  const group = ended.group.name
  // « au Groupe Montclar », « à Famille Duroc »; « du », « de » likewise.
  const groupNoun = /^Groupe\s/.test(group)
  const list = (names: string[]) =>
    `${names.slice(0, -1).join(x.say('inv.ended.and'))}${x.say('inv.ended.or')}${names.at(-1)}`
  const ask =
    admins.length === 0
      ? x.say(groupNoun ? 'inv.ended.ask.team.group' : 'inv.ended.ask.team', { group })
      : namedAdmin && admins.length === 1
        ? x.say('inv.ended.ask', { name: admins[0] as string })
        : admins.length === 1
          ? x.say('inv.ended.ask.admin', { name: admins[0] as string })
          : admins.length === 2
            ? x.say('inv.ended.ask.admins', {
                first: admins[0] as string,
                second: admins[1] as string,
              })
            : x.say('inv.ended.ask.many', { names: list(admins) })
  return (
    <div className="inv-ended">
      <div className="iv-empty iv-box">
        <span className="iv-empty__icon">
          <Icon name="entity" size="lg" />
        </span>
        <h1 className="iv-t-title-3">
          {x.say(groupNoun ? 'inv.ended.title.group' : 'inv.ended.title', {
            group,
          })}
        </h1>
        <p className="iv-t-body">
          {[first, planned, x.say('inv.ended.closed'), ask].filter(Boolean).join(' ')}
        </p>
        <div className="iv-hstack inv-ended__actions">
          {/* « Écrire à 1vest » waits for « Aide et contact » (INV-105, #396): D1 v263 hides it. */}
          <form method="post" action="/auth/deconnexion">
            <Button type="submit" variant="tertiary">
              {x.say('portal.account.signout')}
            </Button>
          </form>
        </div>
      </div>
      <p className="iv-t-footnote iv-muted inv-ended__kept">{x.say('inv.ended.kept')}</p>
    </div>
  )
}
