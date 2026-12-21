'use client'

import type { Locale } from '@1vest/i18n'
import { PageHead } from '@1vest/portal/client'
import {
  Badge,
  Button,
  ButtonLink,
  Dialog,
  fill,
  formatDate,
  Icon,
  KeyValue,
  Note,
  OtpField,
  Outcome,
  StatusBanner,
  TextButton,
  Toast,
  Toasts,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useId, useState, useTransition } from 'react'
import {
  askEntityUpdateCode,
  confirmEntityCard,
  editEntityCard,
  sendEntityUpdate,
  type UpdateRefusal,
} from '@/app/(espace)/entites/actions'
import { SentToast } from '@/components/file/sent-toast'
import type { UpdateCardKey } from '@/lib/entities'

/**
 * INV-71 « Mettre à jour le dossier de … » (D1 v249 `EntitesMiseAJour`; D1 suite v52
 * `EntitesEtats` 12 a-c, `MEntites` 13 c-e): each card confirmed as it stands (« C'est toujours
 * exact »), the count of what is left beside « Envoyer à 1vest », locked until every card is
 * confirmed or changed; the click sends the code and « Envoyer la mise à jour » takes the bar's
 * place, with the code's states of `EquipeActions` 4; once sent, the kit's Outcome, then « Revoir
 * les accès » for who manages the team, or the sentence that names who does. « Modifier », and
 * « Fournir » in a card's banner, open the card's change and its section outside any order (D1
 * (suite) v61 4): saved, the card is « Modifié » under the section's toast (4 d); left unsaved,
 * « Modification en cours » with « Annuler la modification », asked first (4 f), and « Reprendre »
 * (4 e), and the send waits for it.
 */

export type ShownCard = {
  key: UpdateCardKey
  title: string
  state: 'to_confirm' | 'confirmed' | 'changed' | 'in_progress'
  items: { label: string; value: string }[]
  /** The card's section outside any order, back to the update; null where none is drawn. */
  href: string | null
  /** « Commencée le …, pas encore enregistrée. » while its change is open (v61 4 e). */
  started: string | null
  /** What the card still owes, in its banner: it cannot be confirmed before. */
  owed: { title: string; body: string } | null
  /** « Confirmé par vous le … », « Nouvelle pièce … déposée le … », « Modifié par vous le … ». */
  done: string | null
}

type Code = {
  to: string
  typed: string
  wrong: number
  resentAt?: string
  refused?: 'attempts' | 'expired' | 'too_many'
}

type Stage =
  | { kind: 'cards' }
  | { kind: 'code'; code: Code }
  | { kind: 'changed' }
  | { kind: 'sent'; at: string }

const TONE = {
  to_confirm: 'warning',
  confirmed: 'success',
  changed: 'info',
  in_progress: 'warning',
} as const

export function EntityUpdateScreen({
  holderId,
  name,
  mayAct,
  cards,
  manages,
  managers,
  saved,
  texts,
  locale,
}: {
  holderId: string
  name: string
  mayAct: boolean
  cards: ShownCard[]
  /** The card « Enregistrer » just saved from its section, for its toast (v61 4 d). */
  saved: UpdateCardKey | null
  manages: boolean
  managers: string[]
  texts: Record<string, string>
  locale: Locale
}) {
  const say = (key: string, values?: Record<string, string | number>) =>
    values ? fill(texts[key] ?? key, values) : (texts[key] ?? key)
  const router = useRouter()
  const [busy, start] = useTransition()
  const [stage, setStage] = useState<Stage>({ kind: 'cards' })
  const [confirming, setConfirming] = useState<UpdateCardKey | null>(null)
  const [failedCard, setFailedCard] = useState<UpdateCardKey | null>(null)
  const [failed, setFailed] = useState(false)
  // The card whose change opens, or whose cancel is asked (4 f), and the one that failed.
  const [opening, setOpening] = useState<UpdateCardKey | null>(null)
  const [cancelling, setCancelling] = useState<UpdateCardKey | null>(null)
  // A « Modifier » that did not open (v67 5 a), a cancel that did not go through (5 c).
  const [openFailed, setOpenFailed] = useState<UpdateCardKey | null>(null)
  const [cancelFailed, setCancelFailed] = useState(false)
  const leftId = useId()
  const left = cards.filter((c) => c.state === 'to_confirm').length
  // A change left open holds the send, its card named (4 e): « Encore 1 carte à finir : … »; with
  // cards still to confirm, both counted and named (v67 4 a).
  const unfinished = cards.filter((c) => c.state === 'to_confirm' || c.state === 'in_progress')
  const finishing = cards.filter((c) => c.state === 'in_progress')
  const toConfirm = cards.filter((c) => c.state === 'to_confirm')
  const holds = finishing.length > 0
  const names = (list: ShownCard[]) => list.map((c) => c.title).join(', ')
  const holdSay =
    toConfirm.length === 0
      ? say(
          finishing.length === 1
            ? 'inv.entities.u.unfinished.one'
            : 'inv.entities.u.unfinished.many',
          {
            n: finishing.length,
            names: names(finishing),
          },
        )
      : say('inv.entities.u.mixed', {
          n: unfinished.length,
          finish: say(
            finishing.length === 1
              ? 'inv.entities.u.mixed.finish.one'
              : 'inv.entities.u.mixed.finish.many',
            { n: finishing.length, names: names(finishing) },
          ),
          confirm: say(
            toConfirm.length === 1
              ? 'inv.entities.u.mixed.confirm.one'
              : 'inv.entities.u.mixed.confirm.many',
            { n: toConfirm.length, names: names(toConfirm) },
          ),
        })
  const hour = (at: string) =>
    new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
      timeZone: 'Europe/Paris',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(at))

  const confirm = (key: UpdateCardKey) =>
    start(async () => {
      setConfirming(key)
      setFailedCard(null)
      const done = await confirmEntityCard(holderId, key)
      setConfirming(null)
      if (done.ok) router.refresh()
      else setFailedCard(key)
    })

  // « Modifier », « Fournir »: the card's change opens (`core` keeps what the card was), then its
  // section, back to the update.
  const edit = (card: ShownCard) =>
    start(async () => {
      if (!card.href) return
      setOpening(card.key)
      setOpenFailed(null)
      const done = await editEntityCard(holderId, card.key, 'start')
      if (done.ok) router.push(card.href)
      else {
        setOpening(null)
        setOpenFailed(card.key)
      }
    })

  const cancel = (key: UpdateCardKey) =>
    start(async () => {
      setCancelFailed(false)
      const done = await editEntityCard(holderId, key, 'cancel')
      // Failed, the dialog stays with its banner and both buttons (v67 5 c).
      if (done.ok) {
        setCancelling(null)
        router.refresh()
      } else setCancelFailed(true)
    })

  const refused = (refusal: UpdateRefusal, code?: Code) => {
    if (refusal.kind === 'changed') return setStage({ kind: 'changed' })
    if (refusal.kind === 'too_many')
      return setStage({
        kind: 'code',
        code: { ...(code ?? { to: '', typed: '', wrong: 0 }), refused: 'too_many' },
      })
    if (refusal.kind === 'code' && code) {
      if (refusal.reason === 'invalid')
        return setStage({ kind: 'code', code: { ...code, typed: '', wrong: code.wrong + 1 } })
      return setStage({ kind: 'code', code: { ...code, typed: '', refused: refusal.reason } })
    }
    setFailed(true)
  }

  const askCode = (resend?: Code) =>
    start(async () => {
      setFailed(false)
      const answer = await askEntityUpdateCode(holderId)
      if (answer.ok)
        setStage({
          kind: 'code',
          code: {
            to: answer.to,
            typed: '',
            wrong: 0,
            ...(resend ? { resentAt: answer.at } : {}),
          },
        })
      else refused(answer.refusal, resend)
    })

  const send = (code: Code) =>
    start(async () => {
      setFailed(false)
      const answer = await sendEntityUpdate(holderId, code.typed)
      if (answer.ok) setStage({ kind: 'sent', at: answer.sentAt })
      else refused(answer.refusal, code)
    })

  const title = say('inv.entities.u.title', { name })
  const head = (
    <PageHead title={title} back={{ href: '/entites', label: say('inv.entities.u.back') }} />
  )

  if (stage.kind === 'sent')
    return (
      <div className="inv-page inv-entity-update">
        {head}
        <Outcome state="resolved" title={say('inv.entities.u.done.title')}>
          {say('inv.entities.u.done.body', { name, date: formatDate(stage.at, locale) })}
        </Outcome>
        <p>
          <ButtonLink href="/entites" variant="secondary" size="sm">
            {say('inv.entities.u.back')}
          </ButtonLink>
        </p>
        {manages ? (
          <section className="iv-box inv-entity-update__access" aria-labelledby="h-access">
            <div className="inv-entity-update__access-text">
              <h2 className="iv-t-headline" id="h-access">
                {say('inv.entities.u.access.title')}
              </h2>
              <p className="iv-t-footnote">{say('inv.entities.u.access.body', { name })}</p>
            </div>
            <ButtonLink href="/equipe">{say('inv.entities.u.access.go')}</ButtonLink>
          </section>
        ) : (
          managers.length > 0 && (
            <Note icon="info">
              {say(
                managers.length === 1
                  ? 'inv.entities.u.access.other.one'
                  : 'inv.entities.u.access.other.many',
                { names: managers.join(say('inv.entities.u.and')) },
              )}
            </Note>
          )
        )}
      </div>
    )

  return (
    <div className="inv-page inv-entity-update">
      {head}
      <p className="iv-t-subhead">{say('inv.entities.u.lead', { name })}</p>
      {cards.map((card) => {
        const id = `c-${card.key}`
        const owedId = `o-${card.key}`
        return (
          <section
            key={card.key}
            className="iv-box iv-confirm inv-entity-card"
            aria-labelledby={id}
          >
            <div className="iv-box__head">
              <h2 className="iv-box__title" id={id}>
                {card.title}
              </h2>
              <Badge tone={TONE[card.state]}>{say(`inv.entities.u.state.${card.state}`)}</Badge>
            </div>
            {card.owed && card.state === 'to_confirm' && (
              <div id={owedId}>
                <StatusBanner
                  tone="warning"
                  wide
                  title={card.owed.title}
                  locale={locale}
                  actions={
                    card.href &&
                    mayAct &&
                    stage.kind === 'cards' && (
                      <Button
                        size="sm"
                        busy={busy && opening === card.key}
                        disabled={busy && opening !== card.key}
                        onClick={() => edit(card)}
                      >
                        {say('inv.entities.u.provide')}
                      </Button>
                    )
                  }
                >
                  {card.owed.body}
                </StatusBanner>
              </div>
            )}
            {/* A confirmed card folds to its head and its line (v52 12 a); a changed one, or one
                being changed, shows what it holds (v61 4 d, 4 e). */}
            {card.state !== 'confirmed' && (
              <KeyValue items={card.items.map((i, n) => ({ ...i, key: String(n) }))} stacked />
            )}
            {failedCard === card.key && (
              <p className="iv-field__error" role="alert">
                {say('inv.entities.u.confirm.failed')}
              </p>
            )}
            {card.state === 'in_progress' ? (
              <div className="iv-box__foot inv-entity-card__foot">
                <p className="iv-t-footnote iv-muted inv-entity-card__started">{card.started}</p>
                {mayAct && stage.kind === 'cards' && (
                  <>
                    <Button
                      variant="tertiary"
                      size="sm"
                      disabled={busy}
                      onClick={() => setCancelling(card.key)}
                    >
                      {say('inv.entities.u.cancel')}
                    </Button>
                    {card.href && (
                      <ButtonLink href={card.href} variant="secondary" size="sm">
                        {say('inv.entities.u.resume')}
                      </ButtonLink>
                    )}
                  </>
                )}
              </div>
            ) : card.state !== 'to_confirm' && card.done ? (
              <div className="iv-box__foot">
                <p className="iv-confirm__done" style={{ flex: 1 }}>
                  <Icon name={card.state === 'changed' ? 'edit' : 'check-circle'} />
                  {card.done}
                </p>
              </div>
            ) : (
              card.state === 'to_confirm' &&
              mayAct &&
              stage.kind === 'cards' && (
                <div className="iv-box__foot inv-entity-card__foot">
                  {card.href && (
                    <Button
                      variant="tertiary"
                      size="sm"
                      busy={busy && opening === card.key}
                      disabled={busy && opening !== card.key}
                      onClick={() => edit(card)}
                    >
                      {say('inv.entities.u.edit')}
                    </Button>
                  )}
                  {card.owed ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon="lock"
                      className="is-locked"
                      disabled
                      aria-describedby={owedId}
                    >
                      {say('inv.entities.u.exact')}
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon="check"
                      busy={busy && confirming === card.key}
                      disabled={busy && confirming !== card.key}
                      onClick={() => confirm(card.key)}
                    >
                      {say('inv.entities.u.exact')}
                    </Button>
                  )}
                </div>
              )
            )}
          </section>
        )
      })}

      {mayAct && stage.kind === 'cards' && (
        <div className="iv-hstack inv-entity-update__bar">
          <p className="iv-t-footnote iv-muted" id={leftId}>
            {holds
              ? holdSay
              : left === 0
                ? say('inv.entities.u.all')
                : say(left === 1 ? 'inv.entities.u.left.one' : 'inv.entities.u.left.many', {
                    n: left,
                  })}
          </p>
          <Button
            icon={unfinished.length > 0 ? 'lock' : undefined}
            className={unfinished.length > 0 ? 'is-locked' : undefined}
            disabled={unfinished.length > 0}
            aria-describedby={unfinished.length > 0 ? leftId : undefined}
            busy={busy}
            onClick={() => askCode()}
          >
            {say('inv.entities.u.send')}
          </Button>
        </div>
      )}

      {stage.kind === 'changed' && (
        <StatusBanner
          tone="warning"
          wide
          title={say('inv.entities.u.changed.title')}
          locale={locale}
          actions={
            <TextButton
              onClick={() => {
                setStage({ kind: 'cards' })
                router.refresh()
              }}
            >
              {say('inv.entities.u.reload')}
            </TextButton>
          }
        >
          {say('inv.entities.u.changed.body')}
        </StatusBanner>
      )}

      {stage.kind === 'code' && (
        <section className="iv-box inv-entity-update__code" aria-labelledby="h-send">
          <h2 className="iv-t-headline" id="h-send">
            {say('inv.entities.u.code.title')}
          </h2>
          <p className="iv-t-footnote iv-muted">
            <b>{say('inv.entities.u.code.lead.strong')}</b>{' '}
            {say('inv.entities.u.code.lead', { name })}
          </p>
          <CodeBox
            code={stage.code}
            say={say}
            hour={hour}
            busy={busy}
            locale={locale}
            onType={(typed) => setStage({ kind: 'code', code: { ...stage.code, typed } })}
            onResend={() => askCode(stage.code)}
          />
          {!stage.code.refused && (
            <div>
              <Button
                busy={busy}
                disabled={stage.code.typed.length < 6}
                onClick={() => send(stage.code)}
              >
                {say('inv.entities.u.send')}
              </Button>
            </div>
          )}
        </section>
      )}

      {failed && (
        <p className="iv-field__error" role="alert">
          {say('inv.entities.u.failed')}
        </p>
      )}

      {/* « Annuler la modification » asked first (v61 4 f): the card goes back as it was. */}
      <Dialog
        open={cancelling !== null}
        onClose={() => {
          setCancelling(null)
          setCancelFailed(false)
        }}
        role="alertdialog"
        wide
        title={cancelling ? say(`inv.entities.u.cancel.title.${cancelling}`) : ''}
        actions={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                setCancelling(null)
                setCancelFailed(false)
              }}
            >
              {say('inv.entities.u.cancel.keep')}
            </Button>
            <Button variant="danger" busy={busy} onClick={() => cancelling && cancel(cancelling)}>
              {say('inv.entities.u.cancel')}
            </Button>
          </>
        }
        locale={locale}
      >
        {cancelFailed && (
          <StatusBanner tone="error" title={say('inv.entities.u.cancel.failed')} locale={locale}>
            {say('inv.entities.u.cancel.failed.body')}
          </StatusBanner>
        )}
        {cancelling && <p>{say(`inv.entities.u.cancel.body.${cancelling}`)}</p>}
      </Dialog>

      {openFailed && (
        // The kit's error toast, « Réessayer » repeating « Modifier » (v67 5 a, v43's rule).
        <Toasts>
          <Toast
            icon="error"
            urgent
            action={{
              label: say('inv.entities.u.retry'),
              onClick: () => {
                const card = cards.find((c) => c.key === openFailed)
                if (card) edit(card)
              },
            }}
            onClose={() => setOpenFailed(null)}
            locale={locale}
          >
            {say('inv.entities.u.edit.failed')}
          </Toast>
        </Toasts>
      )}
      {saved && (
        <SentToast
          text={say(`inv.entities.u.saved.${saved}`)}
          page={`/entites/${holderId}/mise-a-jour`}
          locale={locale}
        />
      )}
    </div>
  )
}

/** The code's states (`EquipeActions` 4 a-f): sent, wrong, three wrong, expired, resent, too many. */
function CodeBox({
  code,
  say,
  hour,
  busy,
  locale,
  onType,
  onResend,
}: {
  code: Code
  say: (key: string, values?: Record<string, string | number>) => string
  hour: (at: string) => string
  busy: boolean
  locale: Locale
  onType: (typed: string) => void
  onResend: () => void
}) {
  if (code.refused === 'too_many')
    return (
      <StatusBanner
        tone="warning"
        icon="clock"
        wide
        title={say('inv.entities.u.code.many.title')}
        locale={locale}
      >
        {say('inv.entities.u.code.many.body')}
      </StatusBanner>
    )
  if (code.refused)
    return (
      <StatusBanner
        tone="warning"
        icon={code.refused === 'expired' ? 'clock' : undefined}
        wide
        title={say(
          code.refused === 'expired'
            ? 'inv.entities.u.code.expired.title'
            : 'inv.entities.u.code.attempts.title',
        )}
        locale={locale}
        actions={
          <TextButton onClick={onResend} disabled={busy}>
            {say('inv.entities.u.code.new')}
          </TextButton>
        }
      >
        {say(
          code.refused === 'expired'
            ? 'inv.entities.u.code.expired.body'
            : 'inv.entities.u.code.attempts.body',
        )}
      </StatusBanner>
    )
  const left = Math.max(0, 3 - code.wrong)
  return (
    <div className="iv-sign__code">
      <OtpField
        label={say('inv.entities.u.code.label')}
        value={code.typed}
        onChange={onType}
        error={
          code.wrong > 0
            ? left === 1
              ? say('inv.entities.u.code.wrong.one')
              : say('inv.entities.u.code.wrong.many', { n: left })
            : undefined
        }
        locale={locale}
      />
      <p className="iv-sign__hint">
        {say('inv.entities.u.code.sent', { to: code.to })}{' '}
        <TextButton onClick={onResend} disabled={busy}>
          {say('inv.entities.u.code.resend')}
        </TextButton>
      </p>
      {code.resentAt && (
        <p className="iv-t-footnote" role="status">
          {say('inv.entities.u.code.resent', { time: hour(code.resentAt) })}
        </p>
      )}
    </div>
  )
}
