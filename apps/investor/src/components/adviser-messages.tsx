import type { MessageKey } from '@1vest/i18n'
import { Icon, KeyValue } from '@1vest/ui'
import Link from 'next/link'
import type { AdviserMessage } from '@/lib/core'
import type { Texts } from '@/lib/text'

/**
 * « Vos messages à Julien Abadie » (D1 suite v66 2 b, 5 e; #1258) under the adviser's card of
 * INV-102: her messages to the firm that follows her now, newest first, folded (the subject, the
 * fund or « Sans souscription », the day and the hour, the reference), open the sent summary of
 * 2 a; « Écrire un message ». `adviser` null: « Vos anciens messages », all of them once no adviser
 * follows her (D1 v66 4 a). One way: no answer, no read mark. No message, no section. A message
 * written for an entity says « Pour » it (D1 suite v69, #1307); an LP team's list is the team's,
 * each line naming who wrote it, « de vous » for hers (state 2).
 */
export function AdviserMessages({
  messages,
  adviser,
  team = false,
  write = '/profil/conseiller/ecrire',
  x,
}: {
  messages: AdviserMessage[]
  /** The adviser who follows her now; null for her past messages, with no adviser (4 a). */
  adviser: { name: string; firm: string } | null
  /** D1 suite v69 state 2: « Messages de l'équipe à … », every writer named. */
  team?: boolean
  /** « Écrire un message »: the form, for the entity she reads as (`?entite=`). */
  write?: string
  x: Texts
}) {
  if (messages.length === 0) return null
  const id = adviser ? 'h-msgs' : 'h-msgs-former'
  const subjectOf = (m: AdviserMessage) =>
    x.say(`adviser_message.subject.${m.subject}` as MessageKey)
  const fundOf = (m: AdviserMessage) =>
    m.subscription?.fund
      ? m.subscription.shareClass
        ? x.say('inv.adv.msg.about.entry', {
            fund: m.subscription.fund,
            code: m.subscription.shareClass,
          })
        : m.subscription.fund
      : null
  // « Pour {entité} · de {nom} · envoyé le … » (state 2); « Pour {entité} · envoyé le … » for a
  // representative's own list (3 c); « {fonds} · envoyé le … » for her own name (v66).
  const lineOf = (m: AdviserMessage, when: { date: string; time: string }) => {
    const reference = m.reference
    if (!m.for)
      return x.say('inv.adv.msgs.line', {
        about: m.subscription?.fund ?? x.say('inv.adv.msgs.no_subscription'),
        ...when,
        reference,
      })
    const entity = m.for.name
    // 3 c: her company's, hers, without « de »; another person's for it names them, as in 2.
    if (!team && m.mine) return x.say('inv.em.line.for', { entity, ...when, reference })
    if (m.mine) return x.say('inv.em.line.team.you', { entity, ...when, reference })
    const author = m.author ?? ''
    return x.say(
      /^[aeiouyhàâäéèêëîïôöûüù]/i.test(author) ? 'inv.em.line.team.vowel' : 'inv.em.line.team',
      { entity, author, ...when, reference },
    )
  }
  return (
    <section className="inv-stack inv-gap12" aria-labelledby={id}>
      <div className="iv-hstack inv-msgs__head">
        <h2 className="iv-t-title-3 inv-flush" id={id}>
          {adviser
            ? x.say(team ? 'inv.em.team.title' : 'inv.adv.msgs.title', { name: adviser.name })
            : x.say('inv.adv.msgs.former')}
        </h2>
        {adviser && (
          <Link className="iv-link iv-link--alone" href={write}>
            {x.say('inv.adv.msgs.write')}
          </Link>
        )}
      </div>
      <ul className="iv-foldcards" aria-label={x.say('inv.adv.msgs.list')}>
        {messages.map((m, i) => {
          const when = { date: x.day(m.createdAt), time: x.hour(m.createdAt) }
          return (
            <li key={m.id}>
              <details className="iv-foldcard inv-msgs__card" open={i === 0}>
                <summary>
                  <span className="iv-foldcard__id">
                    <span className="iv-foldcard__title">{subjectOf(m)}</span>
                    <span className="iv-foldcard__meta">{lineOf(m, when)}</span>
                  </span>
                  <Icon name="chevron-down" className="iv-foldcard__chev" />
                </summary>
                <div className="iv-foldcard__body">
                  <KeyValue
                    items={
                      m.for
                        ? // D1 suite v69 2, 3 c: who wrote it (a team's), for which entity.
                          [
                            ...(team || !m.mine
                              ? [
                                  {
                                    label: x.say('inv.em.from'),
                                    value: m.mine ? x.say('inv.em.from.you') : (m.author ?? ''),
                                  },
                                ]
                              : []),
                            { label: x.say('inv.help.on_behalf'), value: m.for.name },
                            { label: x.say('inv.help.message'), value: m.message },
                            {
                              label: x.say('inv.help.attachment.sent'),
                              value: m.attachment?.name ?? x.say('inv.em.attachment.none'),
                            },
                          ]
                        : [
                            {
                              label: x.say('inv.help.sent.reference'),
                              value: `${m.reference} ${x.say('inv.help.sent.fictive')}`,
                            },
                            {
                              label: x.say('inv.adv.msg.sent.on'),
                              value: x.say('inv.help.sent.at', when),
                            },
                            {
                              label: x.say('inv.adv.msg.to'),
                              // Whom it was sent to, as addressed then (2 a), with the firm.
                              value: m.to?.length
                                ? `${m.to.join(', ')}, ${m.firm.name}`
                                : m.firm.name,
                            },
                            { label: x.say('inv.adv.msg.subject'), value: subjectOf(m) },
                            ...(fundOf(m)
                              ? [{ label: x.say('inv.adv.msg.about'), value: fundOf(m) }]
                              : []),
                            { label: x.say('inv.help.message'), value: m.message },
                            ...(m.attachment
                              ? [
                                  {
                                    label: x.say('inv.help.attachment.sent'),
                                    value: m.attachment.name,
                                  },
                                ]
                              : []),
                          ]
                    }
                  />
                </div>
              </details>
            </li>
          )
        })}
      </ul>
      <p className="iv-t-footnote iv-muted inv-flush">
        {adviser
          ? x.say(team ? 'inv.em.team.foot' : 'inv.adv.msgs.foot', { name: adviser.name })
          : x.say('inv.adv.msgs.foot.former')}
      </p>
    </section>
  )
}
