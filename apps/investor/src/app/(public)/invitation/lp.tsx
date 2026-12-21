import type { MessageKey } from '@1vest/i18n'
import { type InvitationAnswer, type Landing, PATHS } from '@1vest/portal/server'
import {
  Button,
  ButtonLink,
  DateField,
  FieldsNote,
  Icon,
  type IconName,
  IllustrationSlot,
  PageColumns,
  StatusBanner,
  TextArea,
  TextField,
} from '@1vest/ui'
import {
  adminsSentence,
  lpChoiceKeys,
  lpFieldErrors,
  MESSAGE_LIMIT,
  typedDay,
} from '@/lib/invitation'
import type { Texts } from '@/lib/text'
import './lp.css'

/** « pour le Groupe Montclar », « pour Ormelune »: the article before a group named « Groupe … ». */
const groupOf = (name: string, x: Texts) =>
  /^groupe\s/i.test(name) ? x.say('inv.lp.group.named', { group: name }) : name

/**
 * INV-03 on an LP's start link (D1 v252 `Invitation`): the group and the fund the order is for,
 * the person as the invitation names them, and who completes the file. « Je m'en occupe », or
 * « Je passe la main » to a colleague with a message. The answer is posted with the token for
 * the code: it waits in its own cookie until the session opens, then `core` judges it.
 */
export function LpLanding({
  token,
  landing,
  given,
  refused,
  error,
  x,
}: {
  token: string
  landing: Landing
  /** The answer already given, back from a refusal (its cookie). */
  given: InvitationAnswer | null
  /** `core` refused the answer, or it was too long to carry: each field it named, its reason. */
  refused: Record<string, string> | null
  /** The code could not be asked (`codes`, `indisponible`). */
  error?: MessageKey
  x: Texts
}) {
  const { say, l: locale } = x
  const group = landing.subscription?.group ?? ''
  const fund = landing.subscription?.fund ?? ''
  const choice = given?.choice
  const outside = given?.handover?.outside === true
  const invitee = given?.handover?.name?.trim() ?? ''
  // D1 v270 `InvitationRefus`: the banner, then each refusal under its field.
  const errors = refused ? lpFieldErrors(refused, given, say, locale) : {}
  const count = Object.keys(errors).length
  const message = given?.handover?.message ?? ''
  const needs: [IconName, string][] = [
    ['entity', 'inv.lp.needs.entity'],
    ['folder', 'inv.lp.needs.documents'],
    ['group', 'inv.lp.needs.people'],
    ['signature', 'inv.lp.needs.signatures'],
  ]
  const keys = lpChoiceKeys(landing.administrators)
  const takeHelp = say(keys.take, {
    admins: adminsSentence(landing.administrators ?? [], x.say),
  })
  const handHelp = say(keys.hand)
  const r12 = <p className="iv-t-caption iv-muted">{say('inv.r12')}</p>
  const needsBox = (id: string) => (
    <section className="iv-box inv-stack inv-gap12" aria-labelledby={id}>
      <h2 className="iv-t-headline" id={id}>
        {say('inv.lp.needs')}
      </h2>
      <ul className="inv-invite-needs">
        {needs.map(([icon, key]) => (
          <li key={key} className="iv-hstack">
            <Icon name={icon} />
            <span className="iv-t-subhead">
              <b>{say(key as MessageKey)}</b>
              {say(`${key}.text` as MessageKey)}
            </span>
          </li>
        ))}
      </ul>
      <p className="iv-t-footnote iv-muted">{say('inv.lp.needs.time')}</p>
    </section>
  )
  const main = (
    <form
      className="inv-stack inv-gap24 inv-lp-form"
      method="post"
      action="/auth/invitation/code"
      aria-labelledby="inv-lp-title"
    >
      <input type="hidden" name="token" value={token} />
      <div className="iv-illuhead inv-invite-head">
        <IllustrationSlot size="md" />
        <h1 className="iv-t-title-1" id="inv-lp-title">
          {say('inv.lp.title')}
        </h1>
        <p>{say('inv.lp.lead', { group: groupOf(group, x), fund })}</p>
      </div>
      {error ? (
        <StatusBanner tone="error" wide locale={locale}>
          {say(error)}
        </StatusBanner>
      ) : refused ? (
        <StatusBanner tone="error" wide title={say('inv.lp.refused.title')} locale={locale}>
          {count > 1
            ? say('inv.lp.refused.many', { count: String(count) })
            : say('inv.lp.refused.one')}
        </StatusBanner>
      ) : null}
      {/* On a phone, « Ce que demande le dossier » after the introduction and any banner (v270
          `MInvitation`, `MInvitationRefus`). */}
      <div className="inv-invite-r12--narrow">{needsBox('inv-lp-needs-narrow')}</div>
      <section className="iv-box inv-stack inv-gap16" aria-labelledby="inv-lp-you">
        <h2 className="iv-t-headline" id="inv-lp-you">
          {say('inv.lp.you')}
        </h2>
        <FieldsNote locale={locale} />
        <div className="inv-lp-pair">
          <TextField
            label={say('inv.lp.name')}
            name="nom"
            defaultValue={given?.name ?? landing.name ?? ''}
            autoComplete="name"
            help={say('inv.lp.name.help')}
            error={errors.name}
            required
            locale={locale}
          />
          <TextField
            label={say('inv.lp.position')}
            name="fonction"
            defaultValue={given?.position ?? landing.position ?? ''}
            error={errors.position}
            required
            locale={locale}
          />
        </div>
      </section>
      <section className="iv-box inv-stack inv-gap16" aria-labelledby="inv-lp-who">
        <fieldset
          className={errors.choice ? 'inv-lp-choice iv-field--error' : 'inv-lp-choice'}
          aria-describedby={errors.choice ? 'inv-lp-choice-error' : undefined}
        >
          <legend className="iv-t-headline" id="inv-lp-who">
            {say('inv.lp.who')}
          </legend>
          <label className="iv-check">
            <input
              type="radio"
              name="choix"
              value="take"
              defaultChecked={choice === 'take'}
              aria-invalid={errors.choice ? true : undefined}
              required
            />
            <span>
              {say('inv.lp.take')}
              <small>{takeHelp}</small>
            </span>
          </label>
          <label className="iv-check">
            <input
              type="radio"
              name="choix"
              value="hand_over"
              defaultChecked={choice === 'hand_over'}
              aria-invalid={errors.choice ? true : undefined}
            />
            <span>
              {say('inv.lp.hand')}
              <small>{handHelp}</small>
            </span>
          </label>
          {errors.choice && (
            <p className="iv-field__error" id="inv-lp-choice-error" role="alert">
              {errors.choice}
            </p>
          )}
        </fieldset>
        {/* Shown while « Je passe la main » is chosen (`:has`, with no script). */}
        <fieldset className="inv-lp-invitee">
          <legend className="iv-field__label">{say('inv.lp.invitee')}</legend>
          <div className="inv-lp-pair">
            <TextField
              label={say('inv.lp.invitee.name')}
              name="invite_nom"
              defaultValue={given?.handover?.name ?? ''}
              error={errors.inviteeName}
              locale={locale}
            />
            <TextField
              label={say('inv.lp.invitee.email')}
              name="invite_email"
              type="email"
              defaultValue={given?.handover?.email ?? ''}
              help={say('inv.lp.invitee.email.help')}
              error={errors.email}
              locale={locale}
            />
          </div>
          {/* « Un collaborateur du groupe » or « Un conseil externe » (D1 v270
              `InvitationConseilExterne`): the last day and the note for an outside adviser only. */}
          <div
            className="iv-hstack inv-lp-kind"
            role="radiogroup"
            aria-label={say('inv.lp.invitee.kind')}
          >
            <label className="iv-check">
              <input type="radio" name="externe" value="0" defaultChecked={!outside} />
              <span>{say('inv.lp.invitee.inside')}</span>
            </label>
            <label className="iv-check">
              <input type="radio" name="externe" value="1" defaultChecked={outside} />
              <span>{say('inv.lp.invitee.outside')}</span>
            </label>
          </div>
          <div className="inv-stack inv-gap16 inv-lp-outside">
            <DateField
              label={say('inv.lp.ends')}
              name="invite_fin"
              defaultValue={typedDay(given?.handover?.endsOn)}
              help={
                invitee
                  ? say('inv.lp.ends.help', { name: invitee })
                  : say('inv.lp.ends.help.unnamed')
              }
              error={errors.endsOn}
              className="inv-lp-ends"
              locale={locale}
            />
            <p className="iv-note">
              <Icon name="lock" />
              <span>{say('inv.lp.outside.note')}</span>
            </p>
          </div>
          <TextArea
            label={say('inv.lp.message')}
            name="message"
            optional
            rows={errors.message ? 4 : 3}
            defaultValue={message}
            help={
              errors.message && message.length > MESSAGE_LIMIT
                ? say('inv.lp.refused.message.count', {
                    count: message.length.toLocaleString(locale === 'fr' ? 'fr-FR' : 'en-GB'),
                  })
                : say('inv.lp.message.help')
            }
            error={errors.message}
            keepHelp={Boolean(errors.message)}
            locale={locale}
          />
        </fieldset>
      </section>
      {/* « Prendre le dossier » while « Je m'en occupe » is chosen (v270 `InvitationMoi`), else
          « Envoyer l'invitation »: one shown at a time (`:has`, with no script). */}
      <div className="iv-hstack inv-invite-go inv-lp-go--hand">
        <Button type="submit" size="lg">
          {say('inv.lp.send')}
        </Button>
        <span className="iv-t-footnote iv-muted">{say('inv.lp.send.note')}</span>
      </div>
      <div className="iv-hstack inv-invite-go inv-lp-go--take">
        <Button type="submit" size="lg">
          {say('inv.lp.take.go')}
        </Button>
        <span className="iv-t-footnote iv-muted">{say(keys.note)}</span>
      </div>
      <div className="inv-invite-r12--wide">{r12}</div>
    </form>
  )
  const side = (
    <>
      <div className="inv-invite-r12--wide">{needsBox('inv-lp-needs')}</div>
      <div className="inv-invite-r12--narrow">{r12}</div>
      <p className="iv-t-caption iv-muted">{say('inv.risk')}</p>
    </>
  )
  return (
    <div className="inv-invite">
      <PageColumns main={main} side={side} stay />
    </div>
  )
}

/**
 * INV-03 once the LP's link no longer works (D1 v252 `InvitationEtats`, « Ce lien ne fonctionne
 * plus »): the same page whoever took the file, or the order closed; it never says who. Expired
 * or withdrawn by 1vest (`ended`, D1 v271): « Ce lien n'est plus valable », naming neither the
 * fund nor the person.
 */
export function LpSpent({ x, ended = false }: { x: Texts; ended?: boolean }) {
  const { say } = x
  return (
    <div className="inv-invite-ended inv-lp-ended">
      <section className="iv-box inv-stack inv-gap16" aria-labelledby="inv-lp-spent">
        <div className="iv-illuhead">
          <span className="iv-empty__icon">
            <Icon name="link" />
          </span>
          <h1 className="iv-t-title-2" id="inv-lp-spent">
            {say(ended ? 'inv.lp.ended.title' : 'inv.lp.spent.title')}
          </h1>
          <p>{say(ended ? 'inv.lp.ended.body' : 'inv.lp.spent.body')}</p>
        </div>
        <div className="inv-stack inv-gap8">
          <div className="iv-hstack">
            <ButtonLink href={PATHS.signIn} variant="secondary">
              {say('inv.lp.spent.go')}
            </ButtonLink>
          </div>
          <p className="iv-t-caption iv-muted">{say('inv.lp.spent.note')}</p>
        </div>
      </section>
    </div>
  )
}
