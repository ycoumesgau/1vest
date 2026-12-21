'use client'

import type { ReactNode } from 'react'
import { Badge } from '../app/feedback'
import { SegmentedControl } from '../app/inputs'
import { fill, formatPercent, Icon, tx, type WithLocale } from '../core'

export type VoteChoice = 'for' | 'against' | 'abstain'

export type ResolutionVote = {
  /** The entity's key, given back by `onVote`. */
  key: string
  entity: string
  /** The entity's share of the commitments of all the fund's holders, in % (1.25). */
  weight: number
  /** The person in session may sign for the entity; otherwise the entity cannot vote here. */
  canVote: boolean
  /** Chosen, not sent yet (the screen sends every vote at once, ActionBar). */
  choice?: VoteChoice
  /** Sent: the vote, who cast it and when; it is not changed on the screen. */
  cast?: { choice: VoteChoice; by: string; date: string; time: string }
}

const choices: VoteChoice[] = ['for', 'against', 'abstain']

/**
 * Resolution (D0 v47 and v49; D1 (suite) v57: « En cours » for whom signs for none, « Vote à
 * donner par un signataire », and at the close « Sans vote » with « Aucun signataire n'a voté avant
 * la clôture »): one resolution of a consultation of a fund's holders (INV-28, designed
 * now, built last; read in BO-82). Its number and title, its text, the vote of each entity of
 * the group by a person who may sign for it, under its name its weight, then « Vote ouvert
 * jusqu'au… » while it is open, or the weighted result once closed (`tally`). The state comes
 * from the data: « À voter » while an entity that may vote has not sent its vote, « Voté » once
 * all have (at least one vote sent), « Close » with a result. No choice is made in advance; nobody votes for all the
 * entities in one gesture; the others' votes and the result are not shown before the close.
 * The result never rests on colour: the bar has its full text, the legend writes the three
 * percentages, and the outcome is a word (« Rejetée » neutral, not an error). Since v49: the title
 * is an `h2` or an `h3` (`level`); who voted and when takes a second line under the weight;
 * « Vote ouvert jusqu'au… » is left out when the screen says the close once (`closes`); when
 * holders did not vote, the bar's track shows through, the legend gains « Sans vote » and the
 * bar's text says it too.
 */
export function Resolution({
  id,
  number,
  of,
  title,
  text,
  votes,
  onVote,
  closes,
  tally,
  level = 3,
  locale,
}: {
  id: string
  number: number
  of: number
  title: string
  text: ReactNode
  votes: ResolutionVote[]
  onVote?: (entity: string, choice: VoteChoice) => void
  /** While open: « 15/12/2026 à 18 h ». */
  closes?: string
  /** Once closed: the shares of the commitments, in %, the outcome and the fund's majority rule. */
  tally?: {
    for: number
    against: number
    abstain: number
    /** The share of the holders who did not vote, as the domain counts it (D0 v49): the four make 100. */
    novote?: number
    adopted: boolean
    /** As the fund's rules give it: « Majorité requise : plus de 50 % des engagements exprimés. » */
    rule?: string
  }
  /** The title's level (D0 v49): `h2` when the resolutions are the page's sections. */
  level?: 2 | 3
} & WithLocale) {
  const Title = level === 2 ? 'h2' : 'h3'
  const pct = (value: number, decimals = 1) => formatPercent(value, { locale, decimals })
  // What the holders who did not vote weigh (D0 v49), given by the screen: the kit does not take
  // it from the three rounded shares, whose remainder is a rounding, not a share.
  const novote = tally?.novote ?? 0
  const word = (choice: VoteChoice) => tx(`ui.res.${choice}`, locale)
  // « Voté » once a vote was sent and every entity that may vote has sent its own: an entity
  // with no signer never makes a resolution read as voted.
  const voted = votes.some((vote) => vote.cast) && votes.every((vote) => !vote.canVote || vote.cast)
  // « En cours » for whom signs for none of the entities (D1 (suite) v57 `ConsultationEtats` 7 a).
  const todo = votes.some((vote) => vote.canVote && !vote.cast)
  const state = tally
    ? { tone: 'neutral' as const, key: 'ui.res.closed' as const }
    : voted
      ? { tone: 'success' as const, key: 'ui.res.voted' as const }
      : todo
        ? { tone: 'warning' as const, key: 'ui.res.todo' as const }
        : { tone: 'neutral' as const, key: 'ui.res.ongoing' as const }
  return (
    <article className="iv-resolution" aria-labelledby={id}>
      <div className="iv-resolution__head">
        <div>
          <span className="iv-resolution__num">
            {fill(tx('ui.res.num', locale), { n: number, of })}
          </span>
          <Title className="iv-resolution__title" id={id}>
            {title}
          </Title>
        </div>
        <Badge tone={state.tone}>{tx(state.key, locale)}</Badge>
      </div>
      <p className="iv-resolution__text">{text}</p>
      <ul
        className="iv-resolution__votes"
        aria-label={tx(votes.length === 1 ? 'ui.res.votes.one' : 'ui.res.votes', locale)}
      >
        {votes.map((vote) => (
          <li key={vote.key} className="iv-vote">
            <span className="iv-vote__who">
              <span className="iv-vote__entity">{vote.entity}</span>
              <span className="iv-vote__meta">
                {fill(tx('ui.res.weight', locale), { weight: pct(vote.weight, 2) })}
              </span>
              {!vote.cast && tally && (
                <span className="iv-vote__meta">{tx('ui.res.none.meta', locale)}</span>
              )}
              {vote.cast && (
                <span className="iv-vote__meta">
                  {fill(tx('ui.res.by', locale), {
                    name: vote.cast.by,
                    date: vote.cast.date,
                    time: vote.cast.time,
                  })}
                </span>
              )}
            </span>
            {vote.cast ? (
              <span className="iv-vote__cast">
                <Icon name="check" />
                {word(vote.cast.choice)}
              </span>
            ) : !vote.canVote && !tally ? (
              <span className="iv-vote__none">{tx('ui.res.signer', locale)}</span>
            ) : tally ? (
              <span className="iv-vote__none">{tx('ui.res.none', locale)}</span>
            ) : (
              <SegmentedControl
                label={fill(tx('ui.res.vote', locale), { entity: vote.entity })}
                options={choices.map((choice) => ({ value: choice, label: word(choice) }))}
                value={vote.choice}
                onChange={(choice) => onVote?.(vote.key, choice)}
              />
            )}
          </li>
        ))}
      </ul>
      {tally ? (
        <div className="iv-tally">
          <div className="iv-tally__head">
            <span>{tx('ui.res.result', locale)}</span>
            <Badge tone={tally.adopted ? 'success' : 'neutral'}>
              {tx(tally.adopted ? 'ui.res.adopted' : 'ui.res.rejected', locale)}
            </Badge>
          </div>
          <div
            className="iv-tally__bar"
            role="img"
            aria-label={fill(tx(novote > 0 ? 'ui.res.bar.novote' : 'ui.res.bar', locale), {
              for: pct(tally.for),
              against: pct(tally.against),
              abstain: pct(tally.abstain),
              novote: pct(novote),
            })}
          >
            <span className="iv-tally__for" style={{ width: `${tally.for}%` }} />
            <span className="iv-tally__against" style={{ width: `${tally.against}%` }} />
            <span className="iv-tally__abstain" style={{ width: `${tally.abstain}%` }} />
          </div>
          <dl className="iv-tally__legend">
            {choices.map((choice) => (
              <div
                key={choice}
                className={
                  choice === 'for' ? 'is-for' : choice === 'against' ? 'is-against' : undefined
                }
              >
                <dt>{word(choice)}</dt>
                <dd>{pct(tally[choice])}</dd>
              </div>
            ))}
            {novote > 0 && (
              <div className="is-novote">
                <dt>{tx('ui.res.novote', locale)}</dt>
                <dd>{pct(novote)}</dd>
              </div>
            )}
          </dl>
          <p className="iv-tally__note">
            {tx('ui.res.note', locale)}
            {tally.rule && ` ${tally.rule}`}
          </p>
        </div>
      ) : (
        closes && (
          <p className="iv-resolution__later">
            {fill(tx('ui.res.later', locale), { date: closes })}
          </p>
        )
      )}
    </article>
  )
}
