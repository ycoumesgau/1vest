'use client'

import type { Locale } from '@1vest/i18n'
import {
  Check,
  FILL_BLOCK_EVENT,
  type JourneyStep,
  KeyFacts,
  ListItem,
  Note,
  Questionnaire,
  QuizQuestion,
  RadioCard,
  Select,
  StatusBanner,
  StatusTimeline,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import { Fragment, useEffect, useRef, useState, useTransition } from 'react'
import {
  CRITERIA,
  DETAIL,
  type Part,
  type Point,
  positionOf,
  type Question,
  SHARES,
  s2Errors,
  shownOf,
  type TestView,
  TOPICS,
} from '../../lib/test'
import type { Asked } from '../contact-actions'
import { ContactRequest, type ContactTexts, type OpenRequest } from '../contact-request'
import { Journey, type JourneyTexts } from '../journey'
import { hourOf } from './step-head'

export type { Point }
export type Fact = { label: string; value: string; sub?: string }

export type TestTexts = {
  title: string
  resultTitle: string
  retryTitle: string
  parts: Record<Part, string>
  /** « {{n}} réponses sur {{total}} », one and many; « {{n}} questions », one and many. */
  answers: { one: string; other: string }
  questions: { one: string; other: string }
  why: { title: string; law: string; advice: string }
  partsTitle: string
  situation: { title: string; lead: string; edit: string }
  /** The reminder above O1 (D1 v209 `TestReponsesSuite`). */
  objectives: { title: string; body: string; edit: string }
  see: string
  failed: string
  /** The result's banner, its title and its sentence, by view. */
  banner: { title: string; body: string }
  /** The headings of the result's sections, as the view has them. */
  pointsTitle: string
  means: { title: string; lines: string[] }
  declare: { title: string; label: string; help: string }
  /** An ELTIF not suitable: her consent (D1 v209 `TestEltifAccord`). */
  consent: { title: string; label: string; help: string }
  second: { title: string; body: string; go: string }
  why2: { title: string; body: string }
  statement: { title: string; name: string; body: string }
  /** #35, S2's details, its note and errors (D1 (suite) v35, states 2 and 3). */
  s2: {
    share: string
    shareValue: string
    choose: string
    topics: string
    topic: Record<(typeof TOPICS)[number], string>
    note: string
    errors: { none: string; share: string; topic: string }
  }
  /** #35, the result with a gap (states 4 a, 4 b). */
  sustainability: {
    title: string
    gap: string
    lead: string
    adapt: string
    locked: string
    /** « Ce que ce résultat veut dire », its first line while the box is unticked (#1110). */
    wait: string
  }
  reread: string
  funds: string
  home: string
  next: string
  risk: string
}

/**
 * INV-46 and INV-47, the test of a direct order (D1 v199 and v203): the questions one by one
 * beside why they are asked, the three parts and the financial situation already declared
 * (`Test`); then the result `core` gives: appropriate (`TestResultat`), a warning the holder
 * acknowledges before going on (`TestAvertissement`), an ELTIF not suitable with its reasons and her
 * consent (v209 `TestEltifAccord`), the page before a second attempt with the
 * questions to review (`TestSecondEssai`), the refusal after the last one (`TestBloque`), an
 * ELTIF refused by the house rule with its statement (`TestEltifRefuse`). No answer is marked right
 * or wrong and no score is shown.
 */
export function Test({
  view,
  questions,
  retryQuestions,
  kept,
  situation,
  situationHref,
  facts,
  points,
  review,
  statement,
  acknowledged,
  contact,
  saved,
  draft,
  keep,
  fundHref,
  next,
  take,
  acknowledge,
  gap,
  fundsHref,
  fundsLabel,
  steps,
  texts,
  journey,
  locale,
}: {
  view: TestView
  questions: Question[]
  /** The knowledge questions, asked again in a second attempt. */
  retryQuestions: Question[]
  /** The answers kept for a second attempt: experience and objectives (D1 `TestSecondEssai`). */
  kept: Record<string, string | string[]>
  situation: { label: string; value: string }[]
  situationHref: string
  facts: Fact[]
  points: Point[]
  review: Point[]
  statement?: { href: string; meta: string }
  acknowledged: boolean
  /** Under a refusal: « Demander à être contactée », her e-mail and phone masked. */
  contact?: {
    email: string
    phone: string | null
    /** Her request still open, as `core` reads it on her holder. */
    open?: OpenRequest | null
    ask: (input: { channel: 'email' | 'phone'; message: string }) => Promise<Asked>
    texts: ContactTexts
  }
  /** « Enregistré à 11:12 » (D1 v203 `Test`, v211 `ContactEtats`): the order's last record. */
  saved?: string
  /** The answers kept from her last visit, before an attempt (`core`'s draft). */
  draft?: Record<string, string | string[]>
  /** Each answer kept as it is chosen, `null` dropping one; `core` gives the time back. */
  keep?: (
    answers: Record<string, string | string[] | null>,
  ) => Promise<{ ok: boolean; savedAt?: string }>
  fundHref: string
  /** The step after the test: the summary of the file. */
  next: string
  take: (answers: Record<string, string | string[]>) => Promise<{ ok: boolean; closed?: boolean }>
  acknowledge: (sustainability: boolean) => Promise<{ ok: boolean }>
  /**
   * #35: the fund does not meet her sustainability preferences: why, in words, and whether she
   * already adapted them for this order.
   */
  gap?: { body: string; adapted: boolean }
  /** « Revenir aux fonds » (D1 (suite) v35, state 4 a). */
  fundsHref?: string
  fundsLabel?: string
  steps: JourneyStep[]
  texts: TestTexts
  journey: JourneyTexts
  locale: Locale
}) {
  const router = useRouter()
  const [retrying, setRetrying] = useState(false)
  const asking = view === 'questions' || retrying
  const [answers, setAnswers] = useState<Record<string, string | string[]>>(draft ?? {})
  const [time, setTime] = useState(saved)
  // Only the answer to the last choice sets the time: an earlier one may come back after it.
  const clock = useRef(0)
  // E3 only follows an E2 that is not « Aucun »: dropped from the list, and from what is sent.
  const list = shownOf(retrying ? retryQuestions : questions, answers)
  const [at, setAt] = useState(0)
  const [unanswered, setUnanswered] = useState(false)
  const [declared, setDeclared] = useState(acknowledged)
  const [adapted, setAdapted] = useState(Boolean(gap?.adapted))
  // S2's errors once « Voir le résultat » was pressed (D1 (suite) v35, state 3).
  const [s2Shown, setS2Shown] = useState(false)
  const [failed, setFailed] = useState(false)
  const [pending, start] = useTransition()

  const question = list[at]
  const answered = (q: Question | undefined) => {
    const v = q ? answers[q.code] : undefined
    return Array.isArray(v) ? v.length > 0 : Boolean(v)
  }
  const all = list.every(answered)
  const send = () =>
    start(async () => {
      const asked = new Set<string>(list.map((q) => q.code))
      // S2's details go with it (#35); `core` drops a criterion's detail left unticked.
      if (asked.has('S2')) for (const c of CRITERIA) asked.add(DETAIL[c])
      const given = Object.fromEntries(Object.entries(answers).filter(([code]) => asked.has(code)))
      const result = await take({ ...(retrying ? kept : {}), ...given })
      setFailed(!result.ok && !result.closed)
      if (result.ok || result.closed) {
        setRetrying(false)
        setAnswers({})
        setAt(0)
        router.refresh()
      }
    })
  const s2Faults = question?.code === 'S2' ? s2Errors(answers) : {}
  const forward = () => {
    if (question?.code === 'S2' && Object.keys(s2Faults).length > 0) {
      setS2Shown(true)
      // The first field in error takes the focus (D1 (suite) v35, state 3).
      const first = Object.keys(s2Faults)[0] as string
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(
            first === 'S2'
              ? '#inv-s2 input'
              : `#inv-${first} input, #inv-${first} [role="combobox"]`,
          )
          ?.focus(),
      )
      return
    }
    if (!answered(question)) {
      setUnanswered(true)
      return
    }
    setUnanswered(false)
    if (at < list.length - 1) setAt(at + 1)
    else if (all) send()
  }
  const choose = (q: Question, value: string, on: boolean) => {
    setUnanswered(false)
    let next: string | string[] = value
    if (q.multiple) {
      const was = Array.isArray(answers[q.code]) ? (answers[q.code] as string[]) : []
      // « Aucun » stands alone: ticking it clears the others, and another clears it.
      const others = was.filter((v) => v !== value && (value === 'none' ? false : v !== 'none'))
      next = on ? [...others, value] : others
    }
    setAnswers((now) => ({ ...now, [q.code]: next }))
    keepNow({ [q.code]: Array.isArray(next) && next.length === 0 ? null : next })
  }
  /** S2's details: a criterion's share, a topic of the adverse impacts (#35). */
  const detail = (field: string, value: string | string[]) => {
    setAnswers((now) => ({ ...now, [field]: value }))
    keepNow({ [field]: Array.isArray(value) && value.length === 0 ? null : value })
  }
  const keepNow = (given: Record<string, string | string[] | null>) => {
    if (!keep) return
    const mine = ++clock.current
    keep(given)
      .then((kept) => {
        if (kept.ok && kept.savedAt && mine === clock.current) setTime(hourOf(kept.savedAt, locale))
      })
      .catch(() => {})
  }
  // « Remplir avec un exemple » (DL-08): the guide's answers (J3's, `steps.ts`), taken as her
  // own choices and kept as the draft.
  useEffect(() => {
    if (!asking) return
    const take = (event: Event) => {
      const given = (event as CustomEvent<{ kind?: unknown; data?: unknown }>).detail
      if (given?.kind !== 'suitability_test' || typeof given.data !== 'object' || !given.data)
        return
      const chosen = Object.fromEntries(
        Object.entries(given.data as Record<string, unknown>).filter(
          ([, v]) =>
            typeof v === 'string' || (Array.isArray(v) && v.every((x) => typeof x === 'string')),
        ),
      ) as Record<string, string | string[]>
      setAnswers((now) => ({ ...now, ...chosen }))
      keep?.(chosen).catch(() => {})
    }
    window.addEventListener(FILL_BLOCK_EVENT, take)
    return () => window.removeEventListener(FILL_BLOCK_EVENT, take)
  }, [asking, keep])
  const declare = () =>
    start(async () => {
      if (acknowledged && (!gap || gap.adapted)) {
        router.push(next)
        return
      }
      const result = await acknowledge(Boolean(gap && !gap.adapted))
      setFailed(!result.ok)
      if (result.ok) router.push(next)
    })

  // French takes the singular for 0 too (« 0 réponse »), English the plural.
  const rule = new Intl.PluralRules(locale === 'en' ? 'en-GB' : 'fr-FR')
  const plural = (forms: { one: string; other: string }, n: number, total?: number) =>
    (rule.select(n) === 'one' ? forms.one : forms.other)
      .replace('{{n}}', String(n))
      .replace('{{total}}', String(total ?? n))
  // S2 is S1's second screen: the part counts one question (D1 (suite) v35).
  const partsOf = (['knowledge', 'experience', 'objectives', 'sustainability'] as Part[])
    .map((part) => ({ part, qs: list.filter((q) => q.part === part && q.code !== 'S2') }))
    .filter((p) => p.qs.length > 0)
  const currentPart = question?.part

  const failure = failed && (
    <StatusBanner tone="error" wide locale={locale}>
      {texts.failed}
    </StatusBanner>
  )
  const links = (
    <div className="iv-hstack inv-gap-links">
      <NextLink className="iv-link iv-t-subhead" href={fundHref}>
        {texts.reread}
      </NextLink>
    </div>
  )
  const risk = <p className="iv-t-caption iv-muted inv-flat">{texts.risk}</p>

  if (asking && question)
    return (
      <Journey
        fields="required"
        steps={steps}
        title={texts.title}
        saved={time}
        next={{ href: '#', label: texts.see, blocked: !all, busy: pending, onClick: send }}
        texts={journey}
        locale={locale}
      >
        <div className="iv-pagecols inv-side330">
          <div className="iv-pagecols__main inv-stack inv-gap16">
            {failure}
            {question.code === 'O1' && (
              <section className="iv-box inv-stack inv-gap8" aria-labelledby="h-obj">
                <h2 className="iv-t-headline" id="h-obj">
                  {texts.objectives.title}
                </h2>
                <p className="iv-t-footnote inv-flat">
                  {texts.objectives.body}{' '}
                  <NextLink className="iv-link" href={situationHref}>
                    {texts.objectives.edit}
                  </NextLink>
                </p>
              </section>
            )}
            <Questionnaire
              fill
              label={texts.title}
              part={texts.parts[question.part]}
              position={positionOf(list, at)}
              multiple={question.multiple}
              onPrevious={at > 0 ? () => setAt(at - 1) : undefined}
              onNext={forward}
              // « Oui » at S1 opens S2: it steps on as the others do (D1 (suite) v35, state 1).
              next={at === list.length - 1 && question.code !== 'S1' ? 'result' : 'next'}
              locale={locale}
            >
              {question.code === 'S2' ? (
                <QuizQuestion
                  key="S2"
                  legend={question.legend}
                  help={question.help}
                  multiple
                  locale={locale}
                >
                  {s2Shown && s2Faults.S2 && (
                    <div className="iv-field iv-field--error">
                      <p className="iv-field__error" id="inv-S2-e" role="alert">
                        {texts.s2.errors.none}
                      </p>
                    </div>
                  )}
                  <fieldset
                    className="inv-stack inv-gap16 inv-test-s2"
                    id="inv-s2"
                    // The criteria, a group the error describes, as the topics' fieldset is.
                    aria-describedby={s2Shown && s2Faults.S2 ? 'inv-S2-e' : undefined}
                  >
                    {question.options.map((option) => {
                      const chosen = Array.isArray(answers.S2) ? answers.S2 : []
                      const on = chosen.includes(option.value)
                      const field = DETAIL[option.value as keyof typeof DETAIL]
                      const fault = s2Shown ? s2Faults[field] : undefined
                      const topics = Array.isArray(answers.S2_pai) ? answers.S2_pai : []
                      return (
                        <Fragment key={option.value}>
                          <Check
                            label={option.label}
                            description={option.description}
                            checked={on}
                            onChange={(event) =>
                              choose(question, option.value, event.currentTarget.checked)
                            }
                          />
                          {on && option.value !== 'pai' && (
                            <div className="inv-test-s2-more" id={`inv-${field}`}>
                              <Select
                                label={texts.s2.share}
                                placeholder={texts.s2.choose}
                                options={SHARES.map((n) => ({
                                  value: n,
                                  label: texts.s2.shareValue.replace('{{n}}', n),
                                }))}
                                value={(answers[field] as string | undefined) ?? ''}
                                error={fault ? texts.s2.errors.share : undefined}
                                onChange={(event) => detail(field, event.currentTarget.value)}
                                locale={locale}
                              />
                            </div>
                          )}
                          {on && option.value === 'pai' && (
                            <fieldset
                              className="inv-test-s2-topics"
                              id={`inv-${field}`}
                              aria-describedby={fault ? `inv-${field}-e` : undefined}
                            >
                              <legend className="iv-field__label">{texts.s2.topics}</legend>
                              {TOPICS.map((topic) => (
                                <Check
                                  key={topic}
                                  label={texts.s2.topic[topic]}
                                  checked={topics.includes(topic)}
                                  onChange={(event) =>
                                    detail(
                                      field,
                                      event.currentTarget.checked
                                        ? [...topics.filter((t) => t !== topic), topic]
                                        : topics.filter((t) => t !== topic),
                                    )
                                  }
                                />
                              ))}
                              {fault && (
                                <p className="iv-field__error" id={`inv-${field}-e`} role="alert">
                                  {texts.s2.errors.topic}
                                </p>
                              )}
                            </fieldset>
                          )}
                        </Fragment>
                      )
                    })}
                  </fieldset>
                </QuizQuestion>
              ) : (
                <QuizQuestion
                  key={question.code}
                  legend={question.legend}
                  help={question.help}
                  multiple={question.multiple}
                  unanswered={unanswered}
                  locale={locale}
                >
                  {question.options.map((option) => {
                    const value = answers[question.code]
                    const checked = Array.isArray(value)
                      ? value.includes(option.value)
                      : value === option.value
                    return (
                      <RadioCard
                        key={option.value}
                        name={question.code}
                        value={option.value}
                        multiple={question.multiple}
                        label={option.label}
                        description={option.description}
                        checked={checked}
                        onChange={(event) =>
                          choose(question, option.value, event.currentTarget.checked)
                        }
                      />
                    )
                  })}
                </QuizQuestion>
              )}
            </Questionnaire>
            {question.code === 'S2' && <Note icon="info">{texts.s2.note}</Note>}
          </div>
          <aside className="iv-pagecols__side inv-stack inv-gap16">
            <section className="iv-box inv-stack inv-gap8" aria-labelledby="h-but">
              <h2 className="iv-t-headline" id="h-but">
                {texts.why.title}
              </h2>
              <p className="iv-t-footnote inv-flat">{texts.why.law}</p>
              <p className="iv-t-footnote inv-flat">{texts.why.advice}</p>
            </section>
            <section className="iv-box inv-stack inv-gap8 inv-test-desk" aria-labelledby="h-parts">
              <h2 className="iv-t-headline" id="h-parts">
                {texts.partsTitle}
              </h2>
              <StatusTimeline
                flat
                steps={partsOf.map(({ part, qs }) => {
                  const order = partsOf.findIndex((p) => p.part === currentPart)
                  const mine = partsOf.findIndex((p) => p.part === part)
                  const state = mine < order ? 'done' : mine === order ? 'current' : 'todo'
                  return {
                    id: part,
                    label: texts.parts[part],
                    state,
                    meta:
                      state === 'current'
                        ? plural(texts.answers, qs.filter(answered).length, qs.length)
                        : plural(texts.questions, qs.length),
                  }
                })}
                locale={locale}
              />
            </section>
            {situation.length > 0 && (
              <section className="iv-box inv-stack inv-gap8 inv-test-desk" aria-labelledby="h-sit">
                <h2 className="iv-t-headline" id="h-sit">
                  {texts.situation.title}
                </h2>
                <p className="iv-t-footnote iv-muted inv-flat">{texts.situation.lead}</p>
                <dl className="iv-kv iv-kv--stacked">
                  {situation.map((row) => (
                    <Fragment key={row.label}>
                      <dt>{row.label}</dt>
                      <dd>{row.value}</dd>
                    </Fragment>
                  ))}
                </dl>
                <p className="inv-flat">
                  <NextLink className="iv-link iv-t-footnote" href={situationHref}>
                    {texts.situation.edit}
                  </NextLink>
                </p>
              </section>
            )}
          </aside>
        </div>
      </Journey>
    )

  // The results.
  // D1 v203 `TestBloque`, `TestEltifRefuse`: a refusal is a warning, as a warning is, not an error.
  const tone = view === 'appropriate' ? ('success' as const) : ('warning' as const)
  // #35: the fund does not meet her preferences; « Continuer » waits for her adaptation (and
  // for her consent, a result not suitable), then records both (D1 (suite) v35, state 4 a).
  const owed = Boolean(gap && !gap.adapted) && (view === 'appropriate' || view === 'consent')
  const after =
    view === 'appropriate' && owed
      ? { href: next, label: texts.next, busy: pending, onClick: declare }
      : view === 'appropriate'
        ? { href: next, label: texts.next }
        : view === 'warning' || view === 'consent'
          ? {
              href: next,
              label: texts.next,
              held: !declared,
              waitsFor: view === 'consent' ? 'inv-test-consent' : 'inv-test-declare',
              busy: pending,
              onClick: declare,
            }
          : view === 'retry'
            ? { href: '#', label: texts.second.go, onClick: () => setRetrying(true) }
            : { href: '/', label: texts.home, variant: 'secondary' as const }
  const list2 = (items: Point[], id: string, title: string) => (
    <section className="inv-stack" aria-labelledby={id}>
      <h2 className="iv-t-headline" id={id}>
        {title}
      </h2>
      <ul className="iv-list">
        {items.map((item) => (
          <ListItem key={item.title} icon="info" title={item.title} meta={item.body} />
        ))}
      </ul>
    </section>
  )
  return (
    <Journey
      fields={view === 'retry' ? 'required' : undefined}
      steps={steps}
      title={view === 'retry' ? texts.retryTitle : texts.resultTitle}
      saved={time}
      next={after}
      // D1 v209: a stop keeps « Revenir à l'accueil » alone; the second try, « Reprendre plus tard ».
      foot={
        view === 'retry' || owed
          ? 'later'
          : view === 'blocked' || view === 'refused'
            ? 'none'
            : 'all'
      }
      // « Revenir aux fonds » in place of « Reprendre plus tard » while she decides (state 4 a).
      {...(owed && fundsHref && fundsLabel ? { laterHref: fundsHref, laterLabel: fundsLabel } : {})}
      left={
        owed
          ? {
              left: adapted ? 0 : 1,
              nature: 'fields',
              say: texts.sustainability.locked,
              next: { name: texts.sustainability.title, href: '#inv-test-sustainability' },
            }
          : undefined
      }
      texts={journey}
      locale={locale}
    >
      <div className="inv-stack inv-gap24 inv-result">
        {failure}
        <StatusBanner tone={tone} title={texts.banner.title} wide locale={locale}>
          {texts.banner.body}
        </StatusBanner>
        {facts.length > 0 && <KeyFacts facts={facts} />}
        {gap && (view === 'appropriate' || view === 'consent') && (
          <section className="iv-box inv-stack inv-gap12" aria-labelledby="h-durab">
            <h2 className="iv-t-headline" id="h-durab">
              {texts.sustainability.title}
            </h2>
            <StatusBanner tone="warning" title={texts.sustainability.gap} wide locale={locale}>
              {gap.body}
            </StatusBanner>
            <p className="iv-t-subhead inv-flat">{texts.sustainability.lead}</p>
            <Check
              id="inv-test-sustainability"
              label={texts.sustainability.adapt}
              checked={adapted}
              disabled={gap.adapted}
              onChange={(event) => setAdapted(event.currentTarget.checked)}
            />
          </section>
        )}
        {/* An ELTIF found suitable: what to keep in mind (art. 30(2)), before its statement (v214). */}
        {view === 'appropriate' &&
          points.length > 0 &&
          list2(points, 'h-retenir', texts.pointsTitle)}
        {(view === 'warning' || view === 'refused' || view === 'consent') &&
          points.length > 0 &&
          list2(points, 'h-points', texts.pointsTitle)}
        {view === 'retry' && list2(review, 'h-manq', texts.pointsTitle)}
        {view === 'blocked' && (
          <section className="inv-stack" aria-labelledby="h-pourquoi">
            <h2 className="iv-t-headline" id="h-pourquoi">
              {texts.why2.title}
            </h2>
            <p className="iv-t-subhead inv-flat">{texts.why2.body}</p>
          </section>
        )}
        {(view === 'refused' || view === 'consent' || view === 'appropriate') && statement && (
          <section className="inv-stack" aria-labelledby="h-decla">
            <h2 className="iv-t-headline" id="h-decla">
              {texts.statement.title}
            </h2>
            <ul className="iv-list">
              <ListItem
                icon="document"
                title={texts.statement.name}
                meta={statement.meta}
                href={statement.href}
                linkAs={NextLink}
              />
            </ul>
            <p className="iv-t-footnote iv-muted inv-flat">{texts.statement.body}</p>
          </section>
        )}
        {view === 'appropriate' && (
          <section className="iv-box inv-stack inv-gap8" aria-labelledby="h-sens">
            <h2 className="iv-t-headline" id="h-sens">
              {texts.means.title}
            </h2>
            {/* Never « Vous pouvez continuer » above a locked « Continuer » (D1 (suite) v37, A1). */}
            {(owed && !adapted
              ? [texts.sustainability.wait, ...texts.means.lines.slice(1)]
              : texts.means.lines
            ).map((line) => (
              <p key={line} className="iv-t-subhead inv-flat">
                {line}
              </p>
            ))}
          </section>
        )}
        {view === 'warning' && (
          <section className="iv-box inv-stack" aria-labelledby="h-decl">
            <h2 className="iv-t-headline" id="h-decl">
              {texts.declare.title}
            </h2>
            <Check
              id="inv-test-declare"
              label={texts.declare.label}
              checked={declared}
              disabled={acknowledged}
              onChange={(event) => setDeclared(event.currentTarget.checked)}
            />
            <p className="iv-t-caption iv-muted inv-flat">{texts.declare.help}</p>
          </section>
        )}
        {view === 'consent' && (
          <section className="iv-box inv-stack" aria-labelledby="h-accord">
            <h2 className="iv-t-headline" id="h-accord">
              {texts.consent.title}
            </h2>
            <Check
              id="inv-test-consent"
              label={texts.consent.label}
              checked={declared}
              disabled={acknowledged}
              onChange={(event) => setDeclared(event.currentTarget.checked)}
            />
            <p className="iv-t-caption iv-muted inv-flat">{texts.consent.help}</p>
          </section>
        )}
        {view === 'retry' && (
          <section className="iv-box inv-stack inv-gap8" aria-labelledby="h-essai">
            <h2 className="iv-t-headline" id="h-essai">
              {texts.second.title}
            </h2>
            <p className="iv-t-subhead inv-flat">{texts.second.body}</p>
          </section>
        )}
        {(view === 'warning' || view === 'retry' || view === 'consent') && links}
        {(view === 'blocked' || view === 'refused') && contact && (
          <ContactRequest
            email={contact.email}
            phone={contact.phone}
            open={contact.open}
            ask={contact.ask}
            texts={contact.texts}
            locale={locale}
          />
        )}
        {(view === 'blocked' || view === 'refused') && (
          <p className="inv-flat">
            <NextLink className="iv-link iv-t-subhead" href="/souscrire">
              {texts.funds}
            </NextLink>
          </p>
        )}
        {risk}
      </div>
    </Journey>
  )
}
