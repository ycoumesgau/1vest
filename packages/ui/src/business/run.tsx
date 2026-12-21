import { type ElementType, type ReactNode, useId } from 'react'
import { Button } from '../app/actions'
import { cx, fill, Icon, tx, type WithLocale } from '../core'

// A run of the middle office (D0 v47): choose, look at the preview, run. Server-safe: the
// screen passes its handlers through the buttons it renders, or `onEdit` and `onRun` from a
// client component.

export type RunStepState = 'done' | 'current' | 'ready' | 'todo'

export type RunStep = {
  key: string
  /** « Choisir », « Aperçu », « Exécuter »: the third is the verb of its button. */
  title: string
  state: RunStepState
  /** Folded, a done step says what it holds in one line. */
  summary?: ReactNode
  /** « Modifier le choix », on the first step once it is done. */
  onEdit?: () => void
  /** Open, the step's body: RunFields, RunFacts, RunAnomalies, a DataTable, RunGo, RunProgress. */
  children?: ReactNode
}

const stateKey = {
  done: 'ui.run.done',
  current: 'ui.run.current',
  ready: 'ui.run.ready',
  todo: 'ui.run.todo',
} as const

/**
 * RunLayout (D0 v47): a run that writes operations for several files at once and cannot be
 * undone (BO-81 centralisation, BO-82 a call or a distribution, BO-83 redemptions, BO-84 the
 * retrocessions of a quarter). Three steps on one page, an ordered list named by `label`: each
 * head has its number (a tick once done) and its `h3`, read « Étape 2 : Aperçu, en cours »; the
 * current step carries `aria-current="step"`; `ready` is the last step when its button can serve.
 * The preview is the confirmation: no dialog in its place, no « Annuler le lancement » after.
 * A step may hold its own fields and `RunGo` (redemptions: « Centraliser » at the second step); a
 * step to come may say what it waits for in `summary`. A DataTable that ends a step, with
 * `wrap="iv-run__table"`, runs to the card's edge (D0 v49).
 */
export function RunLayout({
  label,
  steps,
  level = 3,
  locale,
}: {
  /** « Lancement d'une centralisation ». */
  label: string
  steps: RunStep[]
  /** The steps' level: 2 where the run is the page's own content (RGAA 9.1). */
  level?: 2 | 3
} & WithLocale) {
  const Title = level === 2 ? 'h2' : 'h3'
  return (
    <ol className="iv-run" aria-label={label}>
      {steps.map((step, i) => (
        <li
          key={step.key}
          className={`iv-run__step is-${step.state}`}
          aria-current={step.state === 'current' ? 'step' : undefined}
        >
          <div className="iv-run__head">
            <span className="iv-run__num" aria-hidden="true">
              {step.state === 'done' ? <Icon name="check" /> : i + 1}
            </span>
            <Title>
              <span className="iv-sr">{fill(tx('ui.run.step', locale), { n: i + 1 })}</span>
              {step.title}
              <span className="iv-sr">{tx(stateKey[step.state], locale)}</span>
            </Title>
            {step.onEdit && (
              <Button variant="tertiary" size="sm" onClick={step.onEdit}>
                {tx('ui.run.edit', locale)}
                <span className="iv-sr">{tx('ui.run.edit.what', locale)}</span>
              </Button>
            )}
            {step.summary && <p className="iv-run__summary">{step.summary}</p>}
          </div>
          {step.children && <div className="iv-run__body">{step.children}</div>}
        </li>
      ))}
    </ol>
  )
}

/** The fields of the choice (fund, unit, date or period); they wrap on their own at 720 px. */
export function RunFields({ children }: { children: ReactNode }) {
  return <div className="iv-run__fields">{children}</div>
}

/**
 * The key figures of the preview, in a row. A figure not computed is « — » with its words. A
 * figure may carry a precision under it (D0 v49): who entered the value, the date of an estimate.
 */
export function RunFacts({
  facts,
}: {
  facts: { label: string; value: ReactNode; detail?: ReactNode }[]
}) {
  return (
    <dl className="iv-run__facts">
      {facts.map((fact) => (
        <div key={fact.label}>
          <dt>{fact.label}</dt>
          <dd>
            {fact.value}
            {fact.detail && <small>{fact.detail}</small>}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export type RunAnomaly = {
  key: string
  /** What is wrong, first: « La valeur de la part du 03/12/2026 n'est pas saisie ». */
  title: string
  /** What the run does with it: it stops it, leaves a line out, holds a payment, applies a rule. */
  detail: string
  /** It stops the run: an error ground, and the line starts with « Bloquant : ». */
  blocking?: boolean
  /** Where it is cleared. */
  href: string
  /** « Voir », « Saisir la valeur », « Attribuer »: named in full by the anomaly. */
  action: string
}

/**
 * The anomalies of the preview (D0 v47), one line each, read without the colour: its text says
 * what is wrong, and « Bloquant » when it is; its link leads where it is cleared.
 */
export function RunAnomalies({
  anomalies,
  linkAs: As = 'a',
  locale,
}: {
  anomalies: RunAnomaly[]
  linkAs?: ElementType
} & WithLocale) {
  return (
    <ul className="iv-run__anomalies" aria-label={tx('ui.run.anomalies', locale)}>
      {anomalies.map((anomaly) => (
        <li key={anomaly.key} className={anomaly.blocking ? 'is-blocking' : undefined}>
          <Icon name={anomaly.blocking ? 'block' : 'warning'} />
          <span>
            <b>{anomaly.title}</b>
            <small>
              {anomaly.blocking && tx('ui.run.blocking', locale)}
              {anomaly.detail}
            </small>
          </span>
          <As className="iv-link iv-link--alone" href={anomaly.href}>
            {anomaly.action}
            <span className="iv-sr">
              {fill(tx('ui.run.about', locale), { what: anomaly.title })}
            </span>
          </As>
        </li>
      ))}
    </ul>
  )
}

/**
 * The last step's button and its warning, read before it (D0 v47): « Un lancement ne s'annule
 * pas dans l'application. » then what the run does, in one sentence (`note`). `locked`, while a
 * blocking anomaly remains: the button is closed (`is-locked`, a padlock, `aria-disabled`) and
 * the sentence beside it, which describes it, says why.
 */
export function RunGo({
  note,
  action,
  onRun,
  locked,
  locale,
}: {
  note?: ReactNode
  /** « Exécuter la centralisation », « Émettre les relevés ». */
  action: string
  onRun?: () => void
  locked?: boolean
} & WithLocale) {
  const id = useId()
  return (
    <div className="iv-run__go">
      <p id={id}>
        <Icon name="info" />
        <span>
          {locked ? (
            tx('ui.run.locked', locale)
          ) : (
            <>
              {tx('ui.run.warning', locale)}
              {note && <> {note}</>}
            </>
          )}
        </span>
      </p>
      <Button
        icon={locked ? 'lock' : undefined}
        className={cx(locked && 'is-locked')}
        disabled={locked}
        aria-describedby={locked ? id : undefined}
        onClick={onRun}
      >
        {action}
      </Button>
    </div>
  )
}

/**
 * The run under way (D0 v47): « Exécution en cours : 2 souscriptions sur 3. Gardez cette page
 * ouverte. » and its bar. Once it ends the step shows a StatusBanner of success (the date, the
 * author, the totals) in its place.
 */
export function RunProgress({
  count,
  done,
  total,
  locale,
}: {
  /** « 2 souscriptions sur 3 ». */
  count: string
  done: number
  total: number
} & WithLocale) {
  // Done stays between none and all: the bar never draws more than the run, nor a full bar for
  // a run with nothing to do.
  const now = Math.min(Math.max(done, 0), Math.max(total, 0))
  return (
    <div className="iv-run__progress" role="status">
      <span>{fill(tx('ui.run.progress', locale), { count })}</span>
      <div
        className="iv-progress"
        role="progressbar"
        aria-label={tx('ui.run.progress.label', locale)}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={now}
      >
        <span style={{ width: `${total > 0 ? Math.floor((now / total) * 100) : 0}%` }} />
      </div>
    </div>
  )
}
