import { ContactCard, PageColumns } from '@1vest/ui'
import { CalendarContact } from '@/components/calendar-contact'
import { api, holderId } from '@/lib/core'
import { sayer } from '@/lib/text'
import { prepareAttachment, sendRequest } from './actions'
import { ContactForm } from './contact-form'
import { LexiconButton } from './lexicon-button'
import { onBehalfOf } from './on-behalf'
import { demoOf, subjectOf, textsOf } from './texts'

/**
 * INV-105 « Aide et contact » (D1 v239 `AideContact`, `AideContactEtats`, `AideContactInstit`,
 * `MAideContact`; #396), from INV-100 « Profil »: « Écrire à 1vest », the request the platform
 * keeps with its reference, and the Salesforce case that follows (#721, point 11). Beside: her
 * adviser, or for a team its 1vest contact, and the lexicon.
 */
export default async function HelpPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const x = await sayer()
  const { options, contact } = await onBehalfOf()
  const lp = options.length > 0
  const only = options.length === 1 && !options[0]?.group ? (options[0]?.name ?? null) : null
  const holder = lp ? null : await holderId()
  const owner = holder ? await api.holder(holder) : null
  const adviser = Boolean(owner?.referent && owner?.adviserFirm)
  // Unknown (core unreachable): the common case, an account whose request reaches 1vest.
  const forwarded = (await api.contactChannel())?.forwarded !== false
  const demo = demoOf(x, forwarded)

  const who = lp ? (
    contact ? (
      <section className="inv-stack inv-gap8">
        <ContactCard
          contact={{
            name: contact.name,
            role: contact.position || x.say('inv.group.contact.role'),
            email: contact.email,
            phone: contact.phone ?? '',
            tel: contact.phone ? `+33${contact.phone.replace(/\D/g, '').slice(1)}` : '',
          }}
          locale={x.l}
        />
        {forwarded && (
          <p className="iv-t-footnote iv-muted inv-flush">{x.say('inv.help.contact.forwarded')}</p>
        )}
      </section>
    ) : (
      <CalendarContact owner={null} x={x} />
    )
  ) : (
    <section className="inv-stack inv-gap8">
      <CalendarContact owner={owner} x={x} />
      {adviser && (
        <p className="iv-t-footnote iv-muted inv-flush">{x.say('inv.help.adviser.note')}</p>
      )}
    </section>
  )

  return (
    <PageColumns
      sideWidth="360px"
      stay
      main={
        <>
          <ContactForm
            texts={textsOf(x, lp, only, contact?.name ?? null, forwarded)}
            onBehalf={lp ? options : undefined}
            subject={subjectOf((await searchParams).sujet, lp)}
            prepare={prepareAttachment}
            send={sendRequest}
            locale={x.l}
          />
          {demo && <p className="iv-t-caption iv-muted">{demo}</p>}
        </>
      }
      side={
        <>
          {who}
          <section className="iv-box inv-stack inv-gap8" aria-labelledby="h-lex">
            <h2 className="iv-t-headline" id="h-lex">
              {x.say('inv.help.lexicon.title')}
            </h2>
            <p className="iv-t-subhead iv-muted">{x.say('inv.help.lexicon.lead')}</p>
            <p className="inv-flush">
              <LexiconButton label={x.say('ui.term.lexicon')} />
            </p>
          </section>
        </>
      }
    />
  )
}
