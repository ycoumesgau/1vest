'use client'

import type { Locale } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import {
  Badge,
  Button,
  Check,
  DocumentRow,
  Icon,
  type JourneyStep,
  List,
  StatusBanner,
  TextArea,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import { type ReactNode, useRef, useState, useTransition } from 'react'
import { Journey, type JourneyTexts } from './journey'

type Done = { ok: true } | { ok: false; status: number }

/** One group of INV-53, its texts already in the session's language. */
export type DeclarationGroup = {
  key: string
  title: string
  summary: string
  /** The statements in full, behind « Voir le détail ». */
  statements: string[]
  accepted: boolean
  /** « Accepté le 25/11/2026 à 09:49 », and what the group records with it. */
  acceptedNote?: string
  /** What stops the tick, with the way back to it (the key information document not opened). */
  blocked?: { text: string; href: string; label: string }
  /**
   * The answers the adviser filled for the client, sent to confirm (D1 `DeclarationsConseiller`):
   * « Votre conseiller, … a rempli ces réponses pour vous le … ». The group then reads « À
   * confirmer », and its tick says the client checked them.
   */
  filledBy?: string
  /** The pieces the adviser filed with them: « Déposée par votre conseiller le … · PDF ». */
  pieces?: { id: string; title: string; type: string; meta: string }[]
  /** A line under the tick (the tax caption, the threshold of the evidence). */
  note?: string
  caption?: string
}

export type DeclarationAnswers = {
  sourceOfFunds: string[]
  sourceOfFundsDetail: string
  solicited: boolean | null
}

export type DeclarationTexts = {
  title: string
  intro: string
  risk: string
  progress: { one: string; other: string }
  progressLabel: string
  state: { accepted: string; next: string; todo: string; confirm: string }
  accept: string
  /** The tick of a group the adviser filled: « J'ai vérifié ces réponses, … ». */
  acceptFilled: string
  more: string
  less: string
  failed: string
  continueFailed: string
  sof: {
    question: string
    options: { code: string; label: string }[]
    detail: string
    pick: string
  }
  /** The advised channel's question; none in the direct channel. */
  solicited?: { question: string; yes: string; no: string; answer: string }
}

/**
 * INV-53 « Déclarations » (D1 `Declarations`): six groups, each read and ticked by the client
 * alone (`core` refuses a tick on behalf); the origin of the funds and the solicitation are the
 * client's own answers, saved as they are given. « Continuer » is locked while a group is left,
 * and leads to it; on an order still to complete, it completes it first.
 */
export function Declarations({
  steps,
  saved,
  groups,
  answers: given,
  next,
  accept,
  save,
  complete,
  texts,
  journey,
  locale,
}: {
  steps: JourneyStep[]
  saved?: string
  groups: DeclarationGroup[]
  answers: DeclarationAnswers
  next: string
  accept: (groups: string[]) => Promise<Done>
  save: (answers: Record<string, unknown>) => Promise<Done & { accepted?: string[] }>
  /** On an order still with the client: `core`'s « complete » before the next step. */
  complete?: () => Promise<Done>
  texts: DeclarationTexts
  journey: JourneyTexts
  locale: Locale
}) {
  const router = useRouter()
  const [accepted, setAccepted] = useState(
    () => new Set(groups.filter((g) => g.accepted).map((g) => g.key)),
  )
  const [answers, setAnswers] = useState(given)
  const [open, setOpen] = useState<Set<string>>(() => new Set())
  const [failed, setFailed] = useState<string | null>(null)
  // The refused write's status: its class picks the text (#897 lot E).
  const [refusal, setRefusal] = useState(0)
  const [missing, setMissing] = useState<string | null>(null)
  const [stopped, setStopped] = useState<number | false>(false)
  const [time, setTime] = useState(saved)
  const [busy, start] = useTransition()
  // The order of saves and ticks: an answer of `core` never undoes a tick made after it was asked.
  const clock = useRef(0)
  const ticked = useRef(new Map<string, number>())

  const stamp = () =>
    setTime(
      new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
        timeZone: 'Europe/Paris',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date()),
    )

  const remember = (change: Partial<DeclarationAnswers>, key: string) => {
    const before = answers
    setAnswers({ ...answers, ...change })
    const asked = ++clock.current
    start(async () => {
      const result = await save(change)
      if (result.ok) {
        setFailed(null)
        stamp()
        // A changed answer withdraws its group's acceptance in `core`: the box follows it.
        const kept = result.accepted
        if (kept)
          setAccepted((now) => withdrawn(now, kept, (k) => (ticked.current.get(k) ?? 0) > asked))
      } else {
        setAnswers(before)
        setRefusal(result.status)
        setFailed(key)
      }
    })
  }

  const why = (key: string) => {
    if (key === 'source_of_funds' && answers.sourceOfFunds.length === 0) return texts.sof.pick
    if (key === 'advice' && texts.solicited && answers.solicited === null)
      return texts.solicited.answer
    return null
  }

  const tick = (key: string) => {
    if (accepted.has(key)) return
    const reason = why(key)
    setMissing(reason ? key : null)
    if (reason) return
    ticked.current.set(key, ++clock.current)
    setAccepted((now) => new Set([...now, key]))
    start(async () => {
      const result = await accept([key])
      if (result.ok) {
        setFailed(null)
        stamp()
        router.refresh()
      } else {
        setAccepted((now) => new Set([...now].filter((k) => k !== key)))
        setRefusal(result.status)
        setFailed(key)
      }
    })
  }

  const left = groups.filter((g) => !accepted.has(g.key))
  const first = left[0]
  const count = groups.length - left.length

  const go = () => {
    if (!complete) return router.push(next)
    start(async () => {
      const result = await complete()
      if (result.ok) router.push(next)
      else setStopped(result.status)
    })
  }

  return (
    <Journey
      fields="required"
      steps={steps}
      title={texts.title}
      saved={time}
      next={{ href: next, onClick: go, busy }}
      left={{
        left: left.length,
        nature: 'groups',
        next: first && { name: first.title.replace(/^\d+\.\s*/, ''), href: `#decl-${first.key}` },
      }}
      texts={journey}
      locale={locale}
    >
      <div className="inv-journey-body inv-measure820 inv-gap16">
        {stopped !== false && (
          <StatusBanner tone="error" wide locale={locale}>
            {failedText(stopped, texts.continueFailed, locale)}
          </StatusBanner>
        )}
        <div className="inv-stack inv-gap8">
          <p className="iv-t-subhead inv-flat">{texts.intro}</p>
          <span className="iv-t-footnote iv-muted">
            {(count === 1 ? texts.progress.one : texts.progress.other).replace(
              '{{n}}',
              String(count),
            )}
          </span>
          <span
            className="iv-progress inv-progress-full"
            role="progressbar"
            aria-label={texts.progressLabel}
            aria-valuenow={count}
            aria-valuemin={0}
            aria-valuemax={groups.length}
          >
            <span style={{ width: `${Math.round((100 * count) / groups.length)}%` }} />
          </span>
        </div>

        {groups.map((group) => {
          const done = accepted.has(group.key)
          const isNext = group.key === first?.key
          const toConfirm = Boolean(group.filledBy)
          const shown = open.has(group.key)
          const toggle = () => {
            const now = new Set(open)
            if (shown) now.delete(group.key)
            else now.add(group.key)
            setOpen(now)
          }
          let body: ReactNode = <p className="iv-t-subhead inv-flat">{group.summary}</p>
          if (group.key === 'source_of_funds')
            body = (
              <>
                <fieldset className="inv-fieldset">
                  <legend className="iv-field__label">{texts.sof.question}</legend>
                  <div className="inv-grid2">
                    {texts.sof.options.map((option) => (
                      <Check
                        key={option.code}
                        name={`sof-${option.code}`}
                        label={option.label}
                        checked={answers.sourceOfFunds.includes(option.code)}
                        onChange={(event) =>
                          remember(
                            {
                              sourceOfFunds: event.currentTarget.checked
                                ? [...answers.sourceOfFunds, option.code]
                                : answers.sourceOfFunds.filter((c) => c !== option.code),
                            },
                            group.key,
                          )
                        }
                      />
                    ))}
                  </div>
                </fieldset>
                <TextArea
                  label={texts.sof.detail}
                  optional
                  rows={2}
                  defaultValue={answers.sourceOfFundsDetail}
                  onBlur={(event) => {
                    const text = event.currentTarget.value
                    if (text !== answers.sourceOfFundsDetail)
                      remember({ sourceOfFundsDetail: text }, group.key)
                  }}
                  locale={locale}
                />
                <p className="iv-t-subhead inv-flat">{group.summary}</p>
              </>
            )
          if (group.key === 'advice' && texts.solicited)
            body = (
              <>
                <p className="iv-t-subhead inv-flat">{group.summary}</p>
                <fieldset className="inv-fieldset">
                  <legend className="iv-field__label">{texts.solicited.question}</legend>
                  <div className="iv-hstack inv-choices">
                    <Check
                      type="radio"
                      name="solicited"
                      value="yes"
                      label={texts.solicited.yes}
                      checked={answers.solicited === true}
                      onChange={() => remember({ solicited: true }, group.key)}
                    />
                    <Check
                      type="radio"
                      name="solicited"
                      value="no"
                      label={texts.solicited.no}
                      checked={answers.solicited === false}
                      onChange={() => remember({ solicited: false }, group.key)}
                    />
                  </div>
                </fieldset>
              </>
            )
          return (
            <section
              key={group.key}
              id={`decl-${group.key}`}
              className={isNext ? 'iv-box inv-decl inv-decl--next' : 'iv-box inv-decl'}
              aria-labelledby={`decl-${group.key}-h`}
            >
              <div className="iv-box__head">
                <h2 className="iv-box__title" id={`decl-${group.key}-h`}>
                  {group.title}
                </h2>
                <Badge tone={done ? 'success' : isNext || toConfirm ? 'warning' : 'plain'}>
                  {done
                    ? texts.state.accepted
                    : toConfirm
                      ? texts.state.confirm
                      : isNext
                        ? texts.state.next
                        : texts.state.todo}
                </Badge>
              </div>
              {toConfirm && !done && (
                <p className="iv-confirm__by inv-flat" id={`decl-${group.key}-by`}>
                  <Icon name="person" />
                  <span>{group.filledBy}</span>
                </p>
              )}
              {toConfirm && !done && group.pieces && group.pieces.length > 0 && (
                <List>
                  {group.pieces.map((piece) => (
                    <DocumentRow
                      key={piece.id}
                      title={piece.title}
                      type={piece.type}
                      meta={piece.meta}
                      href={`/documents/${piece.id}`}
                      linkAs={NextLink}
                    />
                  ))}
                </List>
              )}
              {body}
              {shown && (
                <ul className="iv-t-footnote inv-statements">
                  {group.statements.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              )}
              {group.blocked && !done ? (
                <p className="iv-note">
                  <Icon name="info" />
                  <span>
                    {group.blocked.text}{' '}
                    <NextLink className="iv-link" href={group.blocked.href}>
                      {group.blocked.label}
                    </NextLink>
                  </span>
                </p>
              ) : (
                <Check
                  name={`accept-${group.key}`}
                  label={toConfirm && !done ? texts.acceptFilled : texts.accept}
                  description={done ? group.acceptedNote : undefined}
                  checked={done}
                  onChange={() => tick(group.key)}
                  aria-describedby={
                    [
                      toConfirm && !done && `decl-${group.key}-by`,
                      missing === group.key && `decl-${group.key}-why`,
                    ]
                      .filter(Boolean)
                      .join(' ') || undefined
                  }
                />
              )}
              {missing === group.key && why(group.key) && (
                <p className="iv-field__error" id={`decl-${group.key}-why`}>
                  {why(group.key)}
                </p>
              )}
              {failed === group.key && (
                <StatusBanner tone="error" wide locale={locale}>
                  {failedText(refusal, texts.failed, locale)}
                </StatusBanner>
              )}
              {group.caption && <p className="iv-t-caption iv-muted inv-flat">{group.caption}</p>}
              {group.note && (
                <p className="iv-note">
                  <Icon name="info" />
                  <span>{group.note}</span>
                </p>
              )}
              <div>
                <Button
                  variant="tertiary"
                  size="sm"
                  icon={shown ? 'chevron-up' : 'chevron-down'}
                  aria-expanded={shown}
                  onClick={toggle}
                >
                  {shown ? texts.less : texts.more}
                </Button>
              </div>
            </section>
          )
        })}
        <p className="iv-t-caption iv-muted inv-flat">{texts.risk}</p>
      </div>
    </Journey>
  )
}

/**
 * The boxes once `core` answered a save: a group stays ticked when `core` still holds it, or when
 * the client ticked it after the save was asked (its acceptance is on its way); the others were
 * withdrawn by the changed answer.
 */
export function withdrawn(
  now: Set<string>,
  kept: string[],
  tickedSince: (key: string) => boolean,
): Set<string> {
  return new Set([...now].filter((k) => kept.includes(k) || tickedSince(k)))
}
