'use client'

import type { Locale } from '@1vest/i18n'
import {
  Button,
  fill,
  Icon,
  KeyValue,
  Note,
  OtpField,
  Resolution,
  StatusBanner,
  TextButton,
  type VoteChoice,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useState, useTransition } from 'react'
import { askVoteCode, castVote, recordedVote, type VoteRefusal } from '@/lib/vote-actions'

/** The page's texts, as templates: `{{name}}` is filled here. */
export type VoteTexts = Record<string, string>

const say = (texts: VoteTexts, key: string, values?: Record<string, string | number>) => {
  const text = texts[key] ?? ''
  return values ? fill(text, values) : text
}

export type VoteResolution = {
  id: string
  rank: number
  title: string
  /** The summary and « Lire le texte de la résolution », drawn by the page. */
  text: ReactNode
  /** Once closed: the shares in %, and the outcome. */
  tally: { for: number; against: number; abstain: number; novote: number; adopted: boolean } | null
}

export type VoteVoter = {
  holderId: string
  name: string
  /** Its weight, in %. */
  weight: number
  /** The session can confirm its vote now. */
  canVote: boolean
  /** Its vote, once cast: each resolution's choice, who cast it, the day and the time. */
  cast: { choices: Record<string, VoteChoice>; by: string; date: string; time: string } | null
}

/** What the code's answer means on the screen (D1 v250 `RachatCodeEtats`, INV-54's states). */
type CodeState = { to: string; wrong: number; refused?: 'attempts' | 'expired' }
type Trouble = 'hour' | 'failed' | { race: { by: string; time: string } }

/**
 * INV-28 « Consultation » (D1 v269 `Consultation`; (suite) v57 `ConsultationEtats` 8 to 11): the
 * resolutions with one line per entity, a choice for each entity the session may vote for, and
 * one « Confirmer le vote » box per such entity, each with its own code. Nothing is chosen in
 * advance; the code is asked only once every resolution has a choice, and a change of choice
 * asks for a new one. `core` decides: a vote another signatory confirmed meanwhile, a close in
 * between, or a code refused is said in the box, and nothing is recorded.
 */
export function ConsultationVote({
  consultationId,
  resolutions,
  voters,
  closed,
  rule,
  titled,
  texts,
  locale,
}: {
  consultationId: string
  resolutions: VoteResolution[]
  voters: VoteVoter[]
  closed: boolean
  /** Once closed: the majority rule, under the resolutions (`ConsultationEtats` 11). */
  rule?: string
  /** The session signs for several entities: each box names its entity (8 a, 8 b). */
  titled: boolean
  texts: VoteTexts
  locale: Locale
}) {
  const [choices, setChoices] = useState<Record<string, Record<string, VoteChoice>>>({})
  const [steps, setSteps] = useState<Record<string, CodeState | null>>({})
  const pick = (holderId: string, resolutionId: string, choice: VoteChoice) => {
    setChoices((all) => ({ ...all, [holderId]: { ...all[holderId], [resolutionId]: choice } }))
    // The code is sealed for these very choices: a change asks for a new one.
    setSteps((all) => ({ ...all, [holderId]: null }))
  }
  const word = (choice: VoteChoice) => say(texts, `ui.res.${choice}`)
  return (
    <div className="inv-stack inv-gap24">
      {resolutions.map((r) => (
        <Resolution
          key={r.id}
          id={`r-${r.rank}`}
          number={r.rank}
          of={resolutions.length}
          title={r.title}
          text={r.text}
          level={2}
          votes={voters.map((v) => {
            const cast = v.cast?.choices[r.id]
            return {
              key: v.holderId,
              entity: v.name,
              weight: v.weight,
              canVote: v.canVote && !closed,
              choice: choices[v.holderId]?.[r.id],
              cast:
                v.cast && cast
                  ? { choice: cast, by: v.cast.by, date: v.cast.date, time: v.cast.time }
                  : undefined,
            }
          })}
          onVote={(holderId, choice) => pick(holderId, r.id, choice)}
          tally={r.tally ?? undefined}
          locale={locale}
        />
      ))}
      {rule && <Note>{rule}</Note>}
      {!closed &&
        voters
          .filter((v) => v.canVote && !v.cast)
          .map((v) => (
            <ConfirmBox
              key={v.holderId}
              consultationId={consultationId}
              voter={v}
              resolutions={resolutions}
              chosen={choices[v.holderId] ?? {}}
              step={steps[v.holderId] ?? null}
              setStep={(step) => setSteps((all) => ({ ...all, [v.holderId]: step }))}
              titled={titled}
              word={word}
              texts={texts}
              locale={locale}
            />
          ))}
    </div>
  )
}

const clock = (at: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(at))

/**
 * One entity's « Confirmer le vote » (D1 v269; (suite) v57 9, 10 b): the recap, « Une fois
 * confirmé… », then the code by e-mail and its states, or why the vote cannot be confirmed yet.
 */
function ConfirmBox({
  consultationId,
  voter,
  resolutions,
  chosen,
  step,
  setStep,
  titled,
  word,
  texts,
  locale,
}: {
  consultationId: string
  voter: VoteVoter
  resolutions: VoteResolution[]
  chosen: Record<string, VoteChoice>
  step: CodeState | null
  setStep: (step: CodeState | null) => void
  titled: boolean
  word: (choice: VoteChoice) => string
  texts: VoteTexts
  locale: Locale
}) {
  const router = useRouter()
  const [code, setCode] = useState('')
  const [trouble, setTrouble] = useState<Trouble | null>(null)
  const [pending, start] = useTransition()
  const id = `conf-${voter.holderId}`
  const missing = resolutions.filter((r) => !chosen[r.id])
  const ready = missing.length === 0

  const refused = (done: VoteRefusal) => {
    if (done.status === 429) {
      setStep(null)
      setTrouble('hour')
    } else if (done.status === 409 && done.current === 'voted') {
      setStep(null)
      // Who voted meanwhile, as `core` reads it now (10 b); unread, the page as it now is (10 a).
      recordedVote(consultationId, voter.holderId).then((vote) =>
        vote
          ? setTrouble({ race: { by: vote.by, time: clock(vote.at, locale) } })
          : router.refresh(),
      )
    } else if (done.status === 409 || done.status === 404) {
      // Closed or cancelled meanwhile: the page as it now is (D1 (suite) v57 11), never a state
      // of its own.
      setStep(null)
      router.refresh()
    } else setTrouble('failed')
  }

  const sendCode = () =>
    start(async () => {
      if (!ready) return
      setTrouble(null)
      const done = await askVoteCode(consultationId, voter.holderId, chosen)
      if (done.ok) {
        setStep({ to: done.to, wrong: 0 })
        setCode('')
      } else refused(done)
    })

  const confirm = () =>
    start(async () => {
      if (!ready) return
      if (!step || step.refused) return sendCode()
      if (code.length !== 6) return
      setTrouble(null)
      const done = await castVote(consultationId, voter.holderId, chosen, code)
      if (done.ok) {
        router.refresh()
        return
      }
      const field = done.status === 400 ? done.fields?.code : undefined
      if (field === 'attempts' || field === 'expired') setStep({ ...step, refused: field })
      else if (field === 'invalid') {
        const wrong = step.wrong + 1
        setStep(wrong >= 3 ? { ...step, wrong, refused: 'attempts' } : { ...step, wrong })
      } else refused(done)
      setCode('')
    })

  const race = typeof trouble === 'object' && trouble !== null ? trouble.race : undefined
  const ended = race !== undefined
  const remaining = step ? 3 - step.wrong : 3

  return (
    <section className="iv-box inv-vote__confirm" aria-labelledby={`h-${id}`}>
      <h2 className="iv-t-headline" id={`h-${id}`}>
        {titled
          ? say(texts, 'inv.cons.confirm.of', { entity: voter.name })
          : say(texts, 'inv.cons.confirm')}
      </h2>
      <KeyValue
        items={resolutions.map((r) => ({
          key: r.id,
          label: say(texts, 'inv.cons.confirm.res', { n: r.rank }),
          value: chosen[r.id] ? (
            word(chosen[r.id] as VoteChoice)
          ) : (
            <span className="iv-muted">{say(texts, 'inv.cons.confirm.none')}</span>
          ),
        }))}
      />
      <p className="iv-t-subhead">{say(texts, 'inv.cons.confirm.final', { entity: voter.name })}</p>
      {race !== undefined ? (
        <StatusBanner tone="error" title={say(texts, 'inv.cons.race.title')} wide locale={locale}>
          {say(texts, 'inv.cons.race.body', {
            name: race.by,
            entity: voter.name,
            time: race.time,
          })}
        </StatusBanner>
      ) : trouble === 'hour' ? (
        <StatusBanner
          tone="warning"
          title={say(texts, 'inv.cons.code.hour.title')}
          wide
          locale={locale}
        >
          {say(texts, 'inv.cons.code.hour')}
        </StatusBanner>
      ) : trouble === 'failed' ? (
        <StatusBanner tone="error" wide locale={locale}>
          {say(texts, 'inv.cons.failed')}
        </StatusBanner>
      ) : null}
      {step && !ended && trouble !== 'hour' && (
        <div className="inv-rach-code">
          {step.refused ? (
            <>
              <span className="iv-field__label">{say(texts, 'inv.cons.code.label')}</span>
              <StatusBanner
                tone={step.refused === 'attempts' ? 'warning' : 'info'}
                icon={step.refused === 'attempts' ? undefined : 'clock'}
                title={say(
                  texts,
                  step.refused === 'attempts'
                    ? 'inv.cons.code.attempts.title'
                    : 'inv.cons.code.expired.title',
                )}
                actions={
                  <Button variant="secondary" size="sm" onClick={sendCode} disabled={pending}>
                    {say(texts, 'inv.cons.code.again')}
                  </Button>
                }
                wide
                locale={locale}
              >
                {say(
                  texts,
                  step.refused === 'attempts' ? 'inv.cons.code.attempts' : 'inv.cons.code.expired',
                )}
              </StatusBanner>
            </>
          ) : (
            <>
              <OtpField
                label={say(texts, 'inv.cons.code.label')}
                value={code}
                onChange={setCode}
                error={
                  step.wrong > 0
                    ? remaining === 1
                      ? say(texts, 'inv.cons.code.wrong.one')
                      : say(texts, 'inv.cons.code.wrong.other', { n: remaining })
                    : undefined
                }
                locale={locale}
              />
              <p className="iv-t-footnote iv-muted">
                {say(texts, 'inv.cons.code.sent', { to: step.to })}{' '}
                <TextButton onClick={sendCode} disabled={pending}>
                  {say(texts, 'inv.cons.code.resend')}
                </TextButton>
              </p>
            </>
          )}
        </div>
      )}
      {!ready && !ended && (
        <p className="iv-t-footnote inv-vote__why" id={`why-${id}`}>
          <Icon name="info" size="sm" />
          <span>
            {say(
              texts,
              missing.length === 1
                ? 'inv.cons.confirm.missing.before'
                : 'inv.cons.confirm.missing.before.many',
            )}
            {missing.map((r, i) => (
              <span key={r.id}>
                {i > 0 && (i === missing.length - 1 ? say(texts, 'inv.cons.and') : ', ')}
                <a className="iv-link" href={`#r-${r.rank}`}>
                  {i === 0
                    ? say(
                        texts,
                        missing.length === 1
                          ? 'inv.cons.confirm.missing.link'
                          : 'inv.cons.confirm.missing.links',
                        { n: r.rank, list: r.rank },
                      )
                    : r.rank}
                </a>
              </span>
            ))}
            {say(texts, 'inv.cons.confirm.missing.after')}
          </span>
        </p>
      )}
      <p>
        {ended ? (
          <Button variant="secondary" icon="refresh" onClick={() => router.refresh()}>
            {say(texts, 'inv.cons.race.see')}
          </Button>
        ) : (
          <Button
            variant="primary"
            onClick={confirm}
            disabled={!ready || pending || trouble === 'hour'}
            busy={pending}
            aria-describedby={ready ? undefined : `why-${id}`}
          >
            {say(texts, 'inv.cons.confirm')}
          </Button>
        )}
      </p>
    </section>
  )
}
