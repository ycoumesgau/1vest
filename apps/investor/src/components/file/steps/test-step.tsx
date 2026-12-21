import type { MessageKey } from '@1vest/i18n'
import { notFound, redirect } from 'next/navigation'
import { requestContact } from '@/components/contact-actions'
import type { ContactTexts } from '@/components/contact-request'
import { type Fact, type Point, Test } from '@/components/file/test'
import { acknowledgeTest, saveTestDraft, takeTest } from '@/components/file/test-actions'
import { contactTexts } from '@/lib/contact'
import { api } from '@/lib/core'
import { bandLabel } from '@/lib/file-step'
import { journeySteps, journeyTexts, nextOf, savedAt } from '@/lib/journey'
import { masked, maskedPhone } from '@/lib/mask'
import { loadOrder } from '@/lib/order'
import {
  eltifMotives,
  gapText,
  KNOWLEDGE,
  keepOf,
  questionsOf,
  statementOf,
  suitableOf,
  topicsOf,
  viewOf,
  warningPoints,
} from '@/lib/test'
import { sayer } from '@/lib/text'

/**
 * INV-46 and INV-47 on the direct rail (D1 v199, v203; step 8 of 12): the order's test as `core`
 * reads it, its questions in the fund's version, its result in words. Only a direct order whose
 * holder's file is still to make walks it.
 */
export async function TestStep({ id }: { id: string }) {
  const x = await sayer()
  const order = await loadOrder(id, { journey: true })
  // The test belongs to a direct order: the rail of its file, or of a client known or waiting.
  const flow = order.flow
  if (flow !== 'direct' && flow !== 'connu' && flow !== 'envoye')
    redirect(`/souscrire/${id}/informations`)
  const fund = order.fund
  // `core` reads the test of her order (#291); a 404 is an order that is not hers.
  const state = await api.appropriateness(id)
  if (!state) notFound()
  const view = viewOf(state)
  const latest = state.latest
  const years = fund?.horizonYears ?? null
  const g = order.owner?.person?.civility === 'Mme' ? 'f' : 'm'
  const questions = questionsOf(state.ask, state.profile, years, g, x)
  const knowledge = questionsOf(KNOWLEDGE, state.profile, years, g, x)
  const missed = latest?.missed ?? []
  const labelOf = (code: string) => {
    const value = latest?.answers[code]
    return knowledge.find((q) => q.code === code)?.options.find((o) => o.value === value)?.label
  }
  const say = (key: string, values?: Record<string, string | number>) =>
    x.say(key as MessageKey, values)

  // What the holder already declared at « Situation » (D1 v203 `Test`, the side column).
  const wealth = order.file?.blocks.find((b) => b.kind === 'wealth_and_source_of_funds')?.data
  const band = (v: unknown) => (typeof v === 'string' ? bandLabel(v, x.l) : '')
  const situation = [
    { label: say('inv.recap.situation.income'), value: band(wealth?.incomeBand) },
    { label: say('inv.recap.situation.assets'), value: band(wealth?.financialAssetsBand) },
  ].filter((row) => row.value)

  const kind = fund?.isEltif
    ? say('inv.test.result.kind.eltif')
    : say(`inv.test.result.kind.${state.profile}`)
  // An ELTIF found suitable (D1 v214 `TestEltifAdapte`): « adapté », the fund and the day, what to
  // keep in mind, and its statement, as in every case of an ELTIF.
  const suitable = suitableOf(state, view)
  const statement = statementOf(state, view)
  const facts: Fact[] =
    latest && view === 'appropriate' && !suitable
      ? [
          { label: say('inv.test.result.kind'), value: kind, sub: fund?.name },
          { label: say('inv.test.result.date'), value: x.day(latest.doneAt) },
          ...(latest.validUntil
            ? [
                {
                  label: say('inv.test.result.until'),
                  value: x.day(latest.validUntil),
                  sub: say('inv.test.result.until.value', { date: '' }).trim(),
                },
              ]
            : []),
        ]
      : latest && (view === 'refused' || view === 'consent' || suitable)
        ? [
            { label: say('inv.test.result.fund'), value: fund?.name ?? '', sub: kind },
            { label: say('inv.test.result.date'), value: x.day(latest.doneAt) },
          ]
        : []
  const points: Point[] = !latest
    ? []
    : suitable
      ? latest.reasons.includes('life_over_ten_years')
        ? [
            {
              title: say('inv.test.motive.life'),
              body: say(`inv.test.motive.life.${state.profile}`),
            },
          ]
        : []
      : view === 'warning'
        ? warningPoints(latest, state.profile, years, g, x)
        : view === 'refused' || view === 'consent'
          ? eltifMotives(latest, state.profile, x)
          : []
  const review: Point[] = KNOWLEDGE.filter((k) => missed.includes(k)).map((k) => {
    const keep = keepOf(k, state.profile, years, x)
    const answer = labelOf(k)
    return {
      title: knowledge.find((q) => q.code === k)?.legend ?? '',
      body: [
        answer ? x.say('ui.quiz.answer', { answer }) : '',
        keep ? say('inv.test.retry.keep', { text: keep }) : '',
      ]
        .filter(Boolean)
        .join(' '),
    }
  })
  const kept = Object.fromEntries(
    Object.entries(latest?.answers ?? {}).filter(([k]) => !k.startsWith('K')),
  )
  // « Un conseiller peut vous accompagner » under a refusal (D1 v203 `TestBloque`, `TestEltifRefuse`).
  const owner = order.owner
  const phone =
    (order.file?.blocks.find((b) => b.kind === 'contact')?.data?.phone as string | undefined) ??
    owner?.person?.phone ??
    null
  const contact =
    owner && (view === 'blocked' || view === 'refused')
      ? {
          email: owner.person?.email ? masked(owner.person.email) : '',
          phone: phone ? maskedPhone(phone) || null : null,
          open: owner.contactRequest ?? null,
          ask: requestContact.bind(null, owner.id, 'not_suitable'),
          texts: {
            ...contactTexts(x, g),
            title: say('inv.contact.test.title'),
            lead: say('inv.contact.test.lead'),
            placeholder: say(`inv.contact.test.placeholder.${g}`),
            caption: say('inv.contact.test.caption'),
          } satisfies ContactTexts,
        }
      : undefined
  // #35: the fund does not meet her sustainability preferences (D1 (suite) v35, state 4 a).
  const s = latest?.sustainability
  const gap =
    s && s.gaps.length > 0 && (suitable || view === 'consent')
      ? {
          body: [gapText(s, x), suitable ? say('inv.test.sustainability.rest') : '']
            .filter(Boolean)
            .join(' '),
          adapted: Boolean(s.adaptedAt),
        }
      : undefined
  const eltif = state.regime === 'eltif_suitability'
  const banner = {
    appropriate: suitable
      ? ['inv.test.suitable', gap ? 'inv.test.suitable.body.gap' : 'inv.test.suitable.body']
      : ['inv.test.result.appropriate', 'inv.test.result.appropriate.body'],
    warning: ['inv.test.warning', 'inv.test.warning.body'],
    retry: ['inv.test.retry.banner', 'inv.test.retry.banner.body'],
    blocked: ['inv.test.blocked', 'inv.test.blocked.body'],
    refused: ['inv.test.refused', 'inv.test.refused.body'],
    consent: ['inv.test.refused', 'inv.test.consent.body'],
    questions: ['inv.test.title', 'inv.test.title'],
  }[view]

  return (
    <Test
      view={view}
      questions={questions}
      retryQuestions={knowledge}
      kept={kept}
      situation={situation}
      situationHref={`/souscrire/${id}/situation`}
      facts={facts}
      points={points}
      review={review}
      statement={
        statement && latest
          ? {
              href: `/documents/${statement}`,
              meta: say('inv.test.statement.meta', { date: x.day(latest.doneAt) }),
            }
          : undefined
      }
      acknowledged={Boolean(latest?.warningAcknowledgedAt)}
      contact={contact}
      saved={savedAt(
        {
          ...order.sub,
          // The attempt, or an answer kept since, is the order's last record when it came after.
          updatedAt: [order.sub.updatedAt, latest?.doneAt, state.draft?.savedAt]
            .filter((t): t is string => Boolean(t))
            .sort()
            .at(-1) as string,
        },
        x,
      )}
      draft={state.draft?.answers}
      keep={saveTestDraft.bind(null, id)}
      fundHref={fund ? `/souscrire/fonds/${fund.id}` : '/souscrire'}
      next={nextOf(id, 'test', flow)}
      take={takeTest.bind(null, id)}
      acknowledge={acknowledgeTest.bind(null, id)}
      gap={gap}
      fundsHref="/souscrire"
      fundsLabel={say('inv.test.funds.back')}
      steps={journeySteps(id, 'test', x, flow)}
      texts={{
        title: say('inv.test.title'),
        resultTitle: say('inv.test.result.title'),
        retryTitle: say('inv.test.retry.title'),
        parts: {
          knowledge: say('inv.test.part.knowledge'),
          experience: say('inv.test.part.experience'),
          objectives: say('inv.test.part.objectives'),
          sustainability: say('inv.test.part.sustainability'),
        },
        answers: {
          one: say('inv.test.parts.answers.one'),
          other: say('inv.test.parts.answers.other'),
        },
        questions: {
          one: say('inv.test.parts.questions.one'),
          other: say('inv.test.parts.questions.other'),
        },
        // An ELTIF's test reads its five criteria, sustainability among them (#35).
        why: {
          title: say('inv.test.why.title'),
          law: say(eltif ? 'inv.test.why.law.eltif' : 'inv.test.why.law'),
          advice: say(eltif ? 'inv.test.why.advice.eltif' : 'inv.test.why.advice'),
        },
        partsTitle: say(
          eltif && questions.some((q) => q.part === 'sustainability')
            ? 'inv.test.parts.title.eltif'
            : 'inv.test.parts.title',
        ),
        situation: {
          title: say('inv.test.situation.title'),
          lead: say('inv.test.situation.lead'),
          edit: say('inv.test.situation.edit'),
        },
        see: say('inv.test.see'),
        failed: say('inv.test.failed'),
        banner: { title: say(banner[0] as string), body: say(banner[1] as string) },
        pointsTitle: say(
          suitable
            ? 'inv.test.suitable.keep'
            : view === 'retry'
              ? 'inv.test.retry.review'
              : view === 'refused' || view === 'consent'
                ? 'inv.test.refused.reasons'
                : 'inv.test.warning.points',
        ),
        means: {
          title: say('inv.test.result.means'),
          lines: [
            say(suitable ? 'inv.test.suitable.means.go' : 'inv.test.result.means.go'),
            say('inv.test.result.means.change'),
          ],
        },
        objectives: {
          title: say('inv.test.objectives.title'),
          body: say('inv.test.objectives.body'),
          edit: say('inv.test.objectives.edit'),
        },
        consent: {
          title: say('inv.test.consent.title'),
          label: say('inv.test.consent'),
          help: say('inv.test.consent.help'),
        },
        declare: {
          title: say('inv.test.declare.title'),
          label: say('inv.test.declare'),
          help: say('inv.test.declare.help'),
        },
        second: {
          title: say('inv.test.retry.second'),
          body: say('inv.test.retry.second.body'),
          go: say('inv.test.retry.go'),
        },
        why2: {
          title: say('inv.test.blocked.why'),
          body: say('inv.test.blocked.why.body', { topics: topicsOf(missed, state.profile, x) }),
        },
        statement: {
          title: say('inv.test.statement.title'),
          name: say('inv.test.statement'),
          body: say(suitable ? 'inv.test.statement.body.suitable' : 'inv.test.statement.body'),
        },
        s2: {
          share: say('inv.test.S2.share'),
          shareValue: say('inv.test.S2.share.value', { n: '{{n}}' }),
          choose: say('inv.test.S2.share.choose'),
          topics: say('inv.test.S2.topics'),
          topic: {
            climate: say('inv.test.S2.topic.climate'),
            social: say('inv.test.S2.topic.social'),
            anti_corruption: say('inv.test.S2.topic.anti_corruption'),
          },
          note: say('inv.test.S2.note'),
          errors: {
            none: say('inv.test.S2.error.none'),
            share: say('inv.test.S2.error.share'),
            topic: say('inv.test.S2.error.topic'),
          },
        },
        sustainability: {
          title: say('inv.test.sustainability.title'),
          gap: say('inv.test.sustainability.gap'),
          lead: say('inv.test.sustainability.lead'),
          adapt: say('inv.test.sustainability.adapt'),
          locked: say('inv.test.sustainability.locked'),
          wait: say('inv.test.sustainability.wait'),
        },
        reread: say('inv.test.fund.reread'),
        funds: say('inv.test.funds'),
        home: say('inv.test.home'),
        next: say('inv.journey.next'),
        risk: say('inv.risk'),
      }}
      journey={journeyTexts(x, flow)}
      locale={x.l}
    />
  )
}
