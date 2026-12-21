import type { MessageKey } from '@1vest/i18n'
import { type DeclarationGroup, Declarations } from '@/components/declarations'
import {
  adviserPiecesOf,
  filledByAdviser,
  SOURCE_EVIDENCE_FROM,
  sourceNoteKey,
} from '@/lib/confirm'
import { api } from '@/lib/core'
import { typeOf } from '@/lib/documents'
import { TO_COMPLETE } from '@/lib/drafts'
import { journeySteps, journeyTexts, nextOf, savedAt } from '@/lib/journey'
import { loadOrder } from '@/lib/order'
import { taxRegimeOf } from '@/lib/orders'
import { sayer } from '@/lib/text'
import { acceptDeclarations, complete, saveAnswers } from '../actions'

const SOURCES = [
  'professional_income',
  'savings',
  'inheritance_or_gift',
  'business_sale',
  'property_sale',
  'financial_gains',
  'other',
] as const

/**
 * INV-53 « Déclarations » (D1 `Declarations`): the six groups of the form in the order a person
 * thinks about the decision, each accepted by the client alone, with its time and the version
 * of the text (`core`). The statements are the demonstration's, written from the PRD's content
 * of each group until a fund's own come as data (rule 4).
 */
export default async function DeclarationsStep({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const x = await sayer()
  const { sub, fund, shareClass, owner, prepared, timeline, flow } = await loadOrder(id, {
    journey: true,
    ordering: true,
  })
  const [file, documents] = owner
    ? await Promise.all([api.file(owner.id), api.documents(owner.id)])
    : [null, []]
  const answers = sub.answers as {
    taxRegime?: 'yes' | 'no'
    sourceOfFunds?: string[]
    sourceOfFundsDetail?: string
    solicited?: boolean
  }
  // The origin given in the client's file (INV-43) is the first answer, until the client changes it.
  const declared = file?.blocks.find((b) => b.kind === 'wealth_and_source_of_funds')?.data
    .sourceOfFunds as string[] | undefined

  const at = new Map((sub.declarationsAccepted ?? []).map((d) => [d.key, d.acceptedAt]))
  const stamp = (key: string) => {
    const when = at.get(key)
    return when
      ? x.say('inv.decl.accepted.at', { date: x.day(when), time: x.hour(when) })
      : undefined
  }
  const locked = fund?.fundType !== 'evergreen' || Boolean(fund?.lockUp)
  const regime = taxRegimeOf(fund) && answers.taxRegime === 'yes'
  const code = shareClass?.code ?? ''
  const advised = sub.channel === 'advised'
  const firm = owner?.adviserFirm?.name
  const adviser = prepared?.name || owner?.referent?.name || ''
  const amount = sub.amount ?? 0
  const female = owner?.person?.civility === 'Mme'
  // What the adviser filled for the client and sent to confirm (#183, #240): marked with the
  // adviser's name and the day, until the client accepts it.
  // The adviser's pieces, named by the line and the note while group 5 is theirs to confirm
  // (« d'après le justificatif… »); once the answers are the client's, neither mentions them.
  const pieces = filledByAdviser(timeline, 'source_of_funds')
    ? adviserPiecesOf(documents, sub.id)
    : []
  const filledBy = (key: string, withPiece = false) => {
    const by = filledByAdviser(timeline, key)
    return by
      ? x.say(withPiece ? 'inv.decl.filled.piece' : 'inv.decl.filled', {
          name: by.name,
          date: x.day(by.at),
        })
      : undefined
  }

  const groups: DeclarationGroup[] = [
    {
      key: 'risks',
      title: x.say('inv.decl.risks.title'),
      summary: x.say(locked ? 'inv.decl.risks.summary.locked' : 'inv.decl.risks.summary.open'),
      statements: [
        x.say('inv.decl.risks.s1'),
        x.say(locked ? 'inv.decl.risks.s2.locked' : 'inv.decl.risks.s2.open'),
        x.say('inv.decl.risks.s3'),
      ],
      accepted: at.has('risks'),
      acceptedNote: stamp('risks'),
    },
    {
      key: 'documents',
      title: x.say('inv.decl.documents.title'),
      summary: x.say('inv.decl.documents.summary'),
      statements: [1, 2, 3, 4, 5].map((n) => x.say(`inv.decl.documents.s${n}` as MessageKey)),
      accepted: at.has('documents'),
      acceptedNote:
        stamp('documents') &&
        [
          `${stamp('documents')}.`,
          sub.kidOpenedAt &&
            x.say('inv.decl.kid.at', {
              date: x.day(sub.kidOpenedAt),
              time: x.hour(sub.kidOpenedAt),
            }),
        ]
          .filter(Boolean)
          .join(' '),
      blocked: sub.kidOpenedAt
        ? undefined
        : {
            text: x.say('inv.decl.kid.first'),
            href: `/souscrire/${id}/fonds`,
            label: x.say('inv.decl.kid.go'),
          },
    },
    {
      key: 'fees',
      title: x.say('inv.decl.fees.title'),
      summary: x.say('inv.decl.fees.summary', { code }),
      statements: [x.say('inv.decl.fees.s1', { code })],
      accepted: at.has('fees'),
      acceptedNote: stamp('fees'),
    },
    {
      key: 'tax',
      title: x.say('inv.decl.tax.title'),
      summary: x.say(regime ? 'inv.decl.tax.summary.regime' : 'inv.decl.tax.summary'),
      statements: [1, 2, 3, 4, ...(regime ? [5] : [])].map((n) =>
        x.say(`inv.decl.tax.s${n}` as MessageKey),
      ),
      accepted: at.has('tax'),
      acceptedNote: stamp('tax'),
      caption: x.say('inv.tax.note'),
    },
    {
      key: 'source_of_funds',
      title: x.say('inv.decl.sof.title'),
      summary: x.say('inv.decl.sof.summary'),
      statements: [x.say('inv.decl.sof.s1'), x.say('inv.decl.sof.s2')],
      accepted: at.has('source_of_funds'),
      acceptedNote: stamp('source_of_funds'),
      filledBy: filledBy('source_of_funds', pieces.length > 0),
      pieces: pieces.map((d) => ({
        id: d.id,
        title: d.title,
        type: typeOf(d),
        meta: d.publishedAt
          ? x.say('inv.decl.piece.by', { date: x.day(d.publishedAt), type: typeOf(d) })
          : x.say('inv.decl.piece.by.undated', { type: typeOf(d) }),
      })),
      note: x.say(sourceNoteKey(amount, pieces.length > 0), {
        threshold: x.money(SOURCE_EVIDENCE_FROM, sub.currency),
        amount: x.money(amount, sub.currency),
      }),
    },
    {
      key: 'advice',
      title: x.say('inv.decl.advice.title'),
      // « Avez-vous été démarché ? » can be answered by the adviser and sent too (core's
      // `GROUP_OF`): marked the same way, with no piece.
      filledBy: filledBy('advice'),
      summary: advised
        ? firm
          ? x.say('inv.decl.advice.summary.firm', { name: adviser, firm })
          : x.say('inv.decl.advice.summary', { name: adviser })
        : x.say('inv.decl.direct.summary'),
      statements: advised
        ? [
            x.say('inv.decl.advice.s1'),
            x.say(answers.solicited ? 'inv.decl.advice.s2.yes' : 'inv.decl.advice.s2'),
          ]
        : [x.say('inv.decl.direct.s1'), x.say('inv.decl.direct.s2')],
      accepted: at.has('advice'),
      acceptedNote: stamp('advice'),
    },
  ]

  return (
    <Declarations
      steps={journeySteps(id, 'declarations', x, flow)}
      saved={savedAt(sub, x)}
      groups={groups}
      answers={{
        sourceOfFunds: answers.sourceOfFunds ?? declared ?? [],
        sourceOfFundsDetail: answers.sourceOfFundsDetail ?? '',
        solicited: answers.solicited ?? null,
      }}
      next={nextOf(id, 'declarations', flow)}
      accept={acceptDeclarations.bind(null, id)}
      save={saveAnswers.bind(null, id)}
      complete={TO_COMPLETE.includes(sub.status) ? complete.bind(null, id) : undefined}
      texts={{
        title: x.say('inv.decl.title'),
        intro: x.say('inv.decl.intro'),
        risk: x.say('inv.risk'),
        progress: { one: x.say('inv.decl.progress.one'), other: x.say('inv.decl.progress.other') },
        progressLabel: x.say('inv.decl.progress.label'),
        state: {
          accepted: x.say('inv.decl.state.accepted'),
          next: x.say('inv.decl.state.next'),
          todo: x.say('inv.decl.state.todo'),
          confirm: x.say('inv.decl.state.confirm'),
        },
        accept: x.say('inv.decl.accept'),
        acceptFilled: x.say('inv.decl.accept.filled'),
        more: x.say('inv.decl.more'),
        less: x.say('inv.decl.less'),
        failed: x.say('inv.decl.failed'),
        continueFailed: x.say('inv.decl.continue.failed'),
        sof: {
          question: x.say('inv.decl.sof.question'),
          options: SOURCES.map((c) => ({
            code: c,
            label: x.say(`inv.decl.sof.${c}` as MessageKey),
          })),
          detail: x.say('inv.decl.sof.detail'),
          pick: x.say('inv.decl.sof.pick'),
        },
        solicited: advised
          ? {
              question: x.say(
                female ? 'inv.decl.advice.solicited.f' : 'inv.decl.advice.solicited.m',
              ),
              yes: x.say('inv.yes'),
              no: x.say('inv.no'),
              answer: x.say('inv.decl.advice.answer'),
            }
          : undefined,
      }}
      journey={journeyTexts(x)}
      locale={x.l}
    />
  )
}
