import { Badge, ButtonLink } from '@1vest/ui'
import Link from 'next/link'
import type { CategoryTeam, FileCategory, MifidClass, SizeKey } from '../../../../../lib/core'
import type { Words } from '../../../../../lib/say'
import { Region } from '../../../_parts/region'

const SIZES: readonly SizeKey[] = ['balanceSheet', 'turnover', 'equity']

/**
 * BO-42 « 5. Catégorie d'investisseur », what the team sent on INV-62 (D3 v219
 * `BO-42-categorie-etats`, #1078 part 2), read in place of v186's « Catégorie demandée »,
 * « Catégorie proposée », « Entité régulée » and « Cotée »: who sent the answers, or the request to
 * be treated as professional (state 3); a « Oui » to « Entité régulée » no status backs, read as the
 * team's answer and « À vérifier », never as « Non » (state 2); the proposal and its reason; then
 * the thresholds the team ticked (state 1). A status the organisation declares keeps v186's line.
 */
export function TeamRows({
  category,
  team,
  fileId,
  editable,
  w,
}: {
  category: FileCategory
  team: CategoryTeam
  fileId: string
  /** The file in review: « Demander un élément » is offered (BO-24). */
  editable: boolean
  w: Words
}) {
  const { say } = w
  const cls = (c: MifidClass) => say(`bo.cat.class.${c}`)
  const date = w.date(team.sentAt)
  const status = category.regulatedStatus
  // A « Oui » with no status of the organisation behind it (state 2).
  const unbacked = !status && team.regulated === 'yes'
  return (
    <>
      {team.request ? (
        <>
          <dt>{say('bo.cat.team.request')}</dt>
          <dd>
            {cls('elective_professional')}
            <span className="bo-sub">
              {team.sentBy
                ? say('bo.cat.team.request.by', { name: team.sentBy, date })
                : say('bo.cat.team.request.anonymous', { date })}
            </span>
          </dd>
          <dt>{say('bo.cat.team.request.reason')}</dt>
          <dd>{say('bo.cat.team.request.quoted', { text: team.request.text })}</dd>
          <dt>{say('bo.cat.team.request.pieces')}</dt>
          <dd>
            {team.request.documents.length === 0
              ? say('bo.cat.documents.none')
              : team.request.documents.map((d, i) => (
                  <span key={d.id}>
                    {i > 0 && say('bo.cat.sep')}
                    <a aria-haspopup="dialog" className="iv-link" href={`/piece/${d.id}`}>
                      {d.title}
                    </a>
                  </span>
                ))}
          </dd>
        </>
      ) : (
        <>
          <dt>{say('bo.cat.team.sent')}</dt>
          <dd>
            {team.sentBy
              ? say('bo.cat.team.sent.by', { name: team.sentBy, date })
              : say('bo.cat.team.sent.anonymous', { date })}
          </dd>
        </>
      )}
      {unbacked && (
        <>
          <dt>{say('bo.cat.team.organisation')}</dt>
          <dd>
            {team.kind === 'regulated'
              ? say('bo.cat.team.organisation.regulated')
              : team.kind
                ? say('bo.cat.team.organisation.value', {
                    kind: say(`bo.cat.team.kind.${team.kind}`),
                  })
                : say('bo.cat.team.organisation.none')}
          </dd>
        </>
      )}
      <dt>{say('bo.cat.regulated')}</dt>
      <dd>
        {status ? (
          say('bo.cat.regulated.declared', {
            status: say(`bo.cat.status.${status.value}`) || status.value,
          })
        ) : unbacked ? (
          <>
            {say('bo.cat.team.regulated.yes')}
            {team.regulator && team.authorisation && (
              <span className="bo-sub">
                {say('bo.cat.team.regulated.who', {
                  regulator: team.regulator,
                  number: team.authorisation,
                })}
              </span>
            )}
            <span className="bo-row" style={{ marginTop: 4 }}>
              <Badge tone="warning">{say('bo.cat.team.check')}</Badge>
            </span>
            <span className="bo-sub">{say('bo.cat.team.check.text')}</span>
            {editable && (
              <span className="bo-row" style={{ marginTop: 4 }}>
                <ButtonLink
                  as={Link}
                  variant="secondary"
                  size="sm"
                  href={`/conformite/dossiers/${fileId}/demande`}
                >
                  {say('bo.cat.team.check.ask')}
                </ButtonLink>
              </span>
            )}
          </>
        ) : (
          say('bo.cat.no')
        )}
      </dd>
      <dt>{say('bo.cat.listed')}</dt>
      <dd>
        {team.listed === 'yes' ? (
          <>
            {say('bo.cat.yes')}
            {team.market && team.ticker && (
              <span className="bo-sub">
                {say('bo.cat.team.listed.where', { market: team.market, ticker: team.ticker })}
              </span>
            )}
          </>
        ) : (
          say('bo.cat.no')
        )}
      </dd>
      <dt>{say('bo.cat.proposed')}</dt>
      <dd>
        <Proposed category={category} team={team} w={w} />
      </dd>
    </>
  )
}

/** « Catégorie proposée » and its reason (states 1 to 3). */
function Proposed({ category, team, w }: { category: FileCategory; team: CategoryTeam; w: Words }) {
  const { say } = w
  const cls = (c: MifidClass) => say(`bo.cat.class.${c}`)
  const p = team.proposal
  if (!p || p.basis === 'regulated') {
    if (p?.category === 'to_check')
      return (
        <>
          {say('bo.cat.team.proposed.check')}
          <span className="bo-sub">{say('bo.cat.team.proposed.check.why')}</span>
        </>
      )
    // A status the rules read, or answers still incomplete: v186's line.
    return <>{say('bo.cat.proposed.value', { value: cls(category.proposed) })}</>
  }
  if (p.category === 'per_se_professional')
    return (
      <>
        {cls('per_se_professional')}
        <span className="bo-sub">{say('bo.cat.team.proposed.size', { n: team.reached })}</span>
      </>
    )
  const small = say(`bo.cat.team.proposed.small${team.reached > 1 ? '.many' : ''}`, {
    n: team.reached,
  })
  return (
    <>
      {cls('retail')}
      <span className="bo-sub">
        {team.request ? `${small} ${say('bo.cat.team.proposed.request')}` : small}
      </span>
    </>
  )
}

/** « Seuils de taille cochés par l'équipe » (state 1): MiFID II annex II, I.2. */
export function TeamSizes({ team, w }: { team: CategoryTeam; w: Words }) {
  const { say } = w
  return (
    <div style={{ marginTop: 12 }}>
      <Region cls="iv-datatable-wrap" by="bo42-sizes">
        <table className="iv-datatable iv-datatable--compact iv-datatable--dense">
          <caption id="bo42-sizes">
            {say('bo.cat.team.sizes')}
            <small>{say('bo.cat.team.sizes.rule', { n: team.reached })}</small>
          </caption>
          <thead>
            <tr>
              <th scope="col">{say('bo.cat.team.sizes.threshold')}</th>
              <th scope="col" style={{ width: 140 }}>
                {say('bo.cat.team.sizes.answer')}
              </th>
            </tr>
          </thead>
          <tbody>
            {SIZES.map((k) => (
              <tr key={k}>
                <td>{say(`bo.cat.team.size.${k}`)}</td>
                <td>
                  {team.sizes[k] === null
                    ? say('bo.cat.team.size.none')
                    : say(team.sizes[k] === 'above' ? 'bo.cat.yes' : 'bo.cat.no')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Region>
    </div>
  )
}
