import { type MessageKey, t } from '@1vest/i18n'
import type { JourneyStep } from '@1vest/ui'
import { ofName } from '@1vest/ui'
import { redirect } from 'next/navigation'
import { FillForm } from '../../../../../components/fill-form'
import { JourneyBanner } from '../../../../../components/journey-banner'
import { partner } from '../../../../../lib/core'
import {
  confirmedOn,
  evidenceAsked,
  FILE_CONFIRMED,
  fillState,
  mayFillForClient,
  originKey,
} from '../../../../../lib/fill'
import { clock, day, money, say } from '../../../../../lib/format'
import { classLine } from '../../../../../lib/lines'
import { orderOf } from '../../../../../lib/order'
import { session } from '../../../../../lib/session'
import { dropEvidence, fillForClient, sendForConfirmation, withdrawEvidence } from './actions'

/**
 * D2 PAR-33-remplir (v121): « Remplir pour le client », from PAR-33's « Autres actions ». The
 * client's journey on the rail, theirs but for the group « Origine des fonds » the adviser
 * prepares; the order waits for the client, and the client accepts the group alone.
 */
export default async function FillForClient({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { me, locale } = await session()
  const { sub, holder, file, name, female, index, party } = await orderOf(id)
  if (!mayFillForClient(sub)) redirect(`/souscriptions/${id}`)
  const f = female ? '.f' : ''
  const [lines, documents, holderLines] = await Promise.all([
    partner.timeline(id),
    partner.holderDocuments(holder.id),
    partner.holderTimeline(holder.id),
  ])
  const answers = sub.answers as { sourceOfFunds?: string[]; sourceOfFundsDetail?: string }
  const { filled, reading, sent, evidence, origin, canSend } = fillState(
    sub,
    lines,
    documents,
    me.user.id,
  )
  const confirmed = file ? confirmedOn(holderLines, file.id) : undefined
  // « d'après l'attestation de vente reçue par e-mail » when the reading named the document
  // (state 9), its file's name otherwise; the origin agrees with the kind in French.
  const kind = reading ? reading.kind : undefined
  const named = evidence && origin && kind !== undefined
  const by = filled
    ? say(
        named
          ? 'partner.fill.by.kind.origin'
          : evidence && origin
            ? 'partner.fill.by.document.origin'
            : 'partner.fill.by',
        locale,
        {
          date: day(filled.occurredAt, locale),
          document: evidence?.title ?? '',
          kind: t(
            (kind ? `partner.evidence.kind.${kind}` : 'partner.evidence.kind.none') as MessageKey,
            locale,
          ),
          origin: origin
            ? t(originKey(origin, named ? kind : undefined, female) as MessageKey, locale)
            : '',
          name,
        },
      )
    : null
  const reserved = t(`partner.fill.reserved${f}` as MessageKey, locale)
  const steps: JourneyStep[] = [
    {
      label: t('partner.fill.step.file', locale),
      // Done once the client confirmed it, « Confirmé le … » from the holder's timeline.
      ...(file && FILE_CONFIRMED.includes(file.status)
        ? {
            state: 'done' as const,
            ...(confirmed
              ? {
                  meta: say('partner.fill.step.file.done', locale, {
                    date: day(confirmed, locale),
                  }),
                }
              : {}),
          }
        : { state: 'todo' as const, meta: reserved }),
    },
    { label: t('partner.fill.step.kid', locale), state: 'todo', meta: reserved },
    { label: t('partner.fill.step.amount', locale), state: 'todo', meta: reserved },
    {
      label: t('partner.fill.step.declarations', locale),
      state: 'current',
      meta: t('partner.fill.step.declarations.meta', locale),
    },
    { label: t('partner.fill.step.signature', locale), state: 'todo', meta: reserved },
  ]
  const amount = sub.amount ?? 0
  // Under enhanced vigilance the evidence is asked below the threshold too (core's reading).
  const { asked, threshold } = evidenceAsked(sub)
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())
  return (
    <>
      <h1 className="iv-sr">
        {say('partner.journey.title', locale, { name, of: ofName(name, locale) })}
      </h1>
      <JourneyBanner
        holder={holder}
        file={file}
        party={party}
        referent={null}
        order={{
          line: [
            classLine(sub.fundId, sub.shareClassId, index, locale),
            sub.amount === null ? null : money(sub.amount, locale, 0, sub.currency),
          ]
            .filter(Boolean)
            .join(' · '),
          status: t(`partner.fill.waiting${f}` as MessageKey, locale),
          since: say('partner.fill.since', locale, { date: day(sub.statusChangedAt, locale) }),
        }}
        locale={locale}
      />
      <FillForm
        saveId={filled?.id ?? null}
        action={fillForClient}
        send={sendForConfirmation}
        drop={dropEvidence}
        withdraw={withdrawEvidence}
        steps={steps}
        railTitle={say('partner.fill.rail', locale, { name, of: ofName(name, locale) })}
        id={id}
        holderId={holder.id}
        name={name}
        female={female}
        initial={{
          // As the client's page (INV-53): the origin given in the file, until the order holds one.
          sources:
            answers.sourceOfFunds ??
            (file?.blocks?.find((b) => b.kind === 'wealth_and_source_of_funds')?.data
              ?.sourceOfFunds as string[] | undefined) ??
            [],
          detail: answers.sourceOfFundsDetail ?? '',
        }}
        saved={by ? { by } : null}
        read={reading}
        canSend={canSend}
        sentLine={
          sent
            ? say('partner.fill.sent', locale, {
                name,
                date: day(sent.occurredAt, locale),
                time: clock(sent.occurredAt, locale),
              })
            : undefined
        }
        footnote={say(
          asked ? 'partner.fill.footnote.over' : 'partner.fill.footnote.under',
          locale,
          {
            name,
            threshold: money(threshold, locale, 0, sub.currency),
            amount: money(amount, locale, 0, sub.currency),
          },
        )}
        savedAt={filled ? clock(filled.occurredAt, locale) : undefined}
        today={today}
        locale={locale}
      />
    </>
  )
}
