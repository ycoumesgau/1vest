import type { MessageKey } from '@1vest/i18n'
import { type Landing, PATHS } from '@1vest/portal/server'
import {
  Button,
  ButtonLink,
  Icon,
  IllustrationSlot,
  KeyValue,
  PageColumns,
  StatusBanner,
} from '@1vest/ui'
import type { Texts } from '@/lib/text'
import './lp.css'
import './signature.css'

/**
 * INV-03 for the legal representative invited with the entity's tax form (#1152, D1 (suite) v51
 * `FiscaliteInvitation` 4 a): who asks, the form and the entity, three steps, and « Recevoir mon
 * code » to the invitation's address, masked. No address field, no name to correct, no choice;
 * beside it, what is signed, with no amount and no answer.
 */
export function SignatureLanding({
  token,
  landing,
  error,
  x,
}: {
  token: string
  landing: Landing
  /** The code could not be asked (`codes`, `indisponible`). */
  error?: MessageKey
  x: Texts
}) {
  const { say, l: locale } = x
  const inviter = landing.invitedBy ?? ''
  const entity = landing.signature?.entity ?? ''
  const main = (
    <form
      className="inv-stack inv-gap24"
      method="post"
      action="/auth/invitation/code"
      aria-labelledby="inv-sig-title"
    >
      <input type="hidden" name="token" value={token} />
      <div className="iv-illuhead inv-invite-head">
        <IllustrationSlot size="md" />
        <h1 className="iv-t-title-1" id="inv-sig-title">
          {say('inv.sig.title')}
        </h1>
        <p>{say('inv.sig.lead', { inviter, entity })}</p>
      </div>
      {error && (
        <StatusBanner tone="error" wide locale={locale}>
          {say(error)}
        </StatusBanner>
      )}
      <section className="iv-box inv-stack inv-gap16" aria-labelledby="inv-sig-steps">
        <h2 className="iv-t-headline" id="inv-sig-steps">
          {say('inv.sig.steps')}
        </h2>
        <ol className="iv-t-subhead inv-sig-steps">
          <li>{say('inv.sig.step.code')}</li>
          <li>{say('inv.sig.step.read')}</li>
          <li>{say('inv.sig.step.sign')}</li>
        </ol>
        <div className="inv-stack inv-gap8">
          <div className="iv-hstack">
            <Button type="submit">{say('inv.sig.go')}</Button>
          </div>
          <p className="iv-t-caption iv-muted">
            {say('inv.sig.go.note', { email: landing.email, date: x.day(landing.expiresAt) })}
          </p>
        </div>
      </section>
      <p className="iv-t-caption iv-muted">{say('inv.r12')}</p>
    </form>
  )
  const side = (
    <section className="iv-box inv-stack inv-gap12" aria-labelledby="inv-sig-side">
      <h2 className="iv-t-headline" id="inv-sig-side">
        {say('inv.sig.side.title')}
      </h2>
      <KeyValue
        stacked
        items={[
          { key: 'doc', label: say('inv.sig.side.document'), value: say('inv.et.form.name') },
          { key: 'entity', label: say('inv.sig.side.entity'), value: entity },
          {
            key: 'by',
            label: say('inv.sig.side.by'),
            value: say('inv.sig.side.by.value', { inviter }),
          },
        ]}
      />
      <p className="iv-t-footnote iv-muted">{say('inv.sig.side.note')}</p>
    </section>
  )
  return (
    <div className="inv-invite">
      <PageColumns main={main} side={side} stay />
    </div>
  )
}

/**
 * The link no longer opens anything (v51 4 c, 4 c', 4 d): taken, before or after the signature,
 * or expired and withdrawn as one page. Neither the entity, the document nor anyone is named.
 */
export function SignatureSpent({ x, state }: { x: Texts; state: 'taken' | 'signed' | 'ended' }) {
  const { say } = x
  return (
    <div className="inv-invite-ended inv-lp-ended">
      <section className="iv-box inv-stack inv-gap16" aria-labelledby="inv-sig-spent">
        <div className="iv-illuhead">
          <span className="iv-empty__icon">
            <Icon name="link" />
          </span>
          <h1 className="iv-t-title-2" id="inv-sig-spent">
            {say(`inv.sig.${state}.title`)}
          </h1>
          <p>{say(`inv.sig.${state}.body`)}</p>
        </div>
        <div className="inv-stack inv-gap8">
          <div className="iv-hstack">
            <ButtonLink href={PATHS.signIn} variant={state === 'taken' ? 'primary' : 'secondary'}>
              {say('inv.sig.signin')}
            </ButtonLink>
          </div>
          <p className="iv-t-caption iv-muted">{say('inv.sig.account')}</p>
        </div>
      </section>
    </div>
  )
}
