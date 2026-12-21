import {
  type AttributionsView,
  classLong,
  proposedDay,
  type ToAttribute,
  unitsOf,
} from '../../../../lib/attributions'
import { quarterOf } from '../../../../lib/retro'
import type { Words } from '../../../../lib/say'

/**
 * Every text of BO-85's dialog, said by the page's server in the session's language. A text with
 * `{{…}}` is filled by the dialog with what it holds (a firm chosen, a day typed).
 */
export type ChangeWords = {
  title: string
  close: string
  submit: string
  instruction: string
  instructionHelp: string
  instructionMissing: string
  drop: string
  over: string
  hint: string
  dropped: string
  remove: string
  failed: string
  cap: string
  content: string
  read: {
    /** « Lecture automatique : {{n}} champs remplis ». */
    all: { one: string; many: string }
    /** « Lecture automatique : {{n}} champs sur {{total}} ». */
    part: string
    /** « Client, détention, nouveau cabinet et date d'effet lus page {{page}}. » */
    every: string
    everyNoPage: string
    /** « {{fields}} lus page {{page}}. » */
    some: string
    someNoPage: string
    /** « Lu page {{page}} : {{fields}}. », one field. */
    someOne: string
    someOneNoPage: string
    /** « La date d'effet n'a pas été lue : l'instruction n'en donne pas. » */
    missing: { one: string; many: string }
    /** « Instruction signée le {{date}}. », or « … par {{name}} le {{date}}. » */
    signed: string
    src: string
    names: Record<'holding' | 'firm' | 'effective' | 'reason', string>
  }
  notRead: { title: string; text: string }
  unavailable: { title: string; text: string }
  readCap: { title: string; text: string }
  /** « Attribuer »: the holding fixed, as a key-value (D3 v172 `BO-85-attribuer`). */
  fixed: {
    holding: string
    holdingValue: string
    origin: string
    originValue: string
    /** Who gave a transfer's units (D3 v172 `BO-85-attribuer`). */
    originSub: string | null
  } | null
  holding: string
  holdingChoose: string
  holdingOption: string
  holdingRead: string
  holdingReadNoPage: string
  holdingCurrent: string
  holdingNone: string
  holdingMissing: string
  firm: string
  firmChoose: string
  firmNone: string
  firmHelp: string
  firmRead: string
  firmReadNoPage: string
  firmMissing: string
  /** « {{firm}} est déjà le cabinet de cette détention, depuis le {{date}}. » */
  firmSame: string
  /** « La convention de {{firm}} n'ouvre pas {{class}}. Choisissez … ». */
  firmNotOpen: string
  effective: string
  /** The day « Attribuer » proposes, typed, and the sentence that says why. */
  proposed: { day: string; help: string } | null
  effectiveRead: string
  effectiveReadNoPage: string
  effectiveNotRead: string
  effectiveMissing: string
  shareSame: string
  shareTwo: string
  reason: string
  reasonHelp: string
  reasonRead: string
  reasonMissing: string
  note: string
  /** « Du {{from}} au {{to}}, les parts restent sans cabinet … dès le {{date}}. » */
  noteGap: string
  /** « Au {{quarter}}, elles comptent pour {{firm}} dès le {{date}}. » */
  noteFrom: string
  /** The quarter's name of each first day (« 4e trimestre 2026 »), by day. */
  quarters: Record<string, string>
  classLong: string
}

/**
 * « Donation de Maurice Castel, client d'… » (D3 v172): how a transfer's units came and whose
 * client the giver is; null when the ledger names no giver. French elides « de » before a vowel.
 */
export function givenBy(row: ToAttribute, w: Words): string | null {
  const g = row.from
  if (!g) return null
  const elides = (name: string) => (/^[aeiouyhàâéèêëîïôûü]/i.test(name) ? '.elided' : '')
  const gave = w.say(`bo.attrib.from.${g.kind}${g.kind === 'sale' ? '' : elides(g.name)}`, {
    name: g.name,
  })
  const she = g.civility === 'Mme' ? '.f' : ''
  if (!g.firm) return w.say(`bo.attrib.from.direct${she}`, { gave })
  return w.say(`bo.attrib.from.client${she}${elides(g.firm.name)}`, { gave, firm: g.firm.name })
}

/** The dialog's words for « Changer le cabinet d'une détention », or « Attribuer » on a row. */
export function changeWords(
  view: AttributionsView,
  row: ToAttribute | null,
  w: Words,
): ChangeWords {
  const { say, locale } = w
  const proposed = row ? proposedDay(row, view.earliestOn) : null
  const transfer = row?.kind === 'transfer'
  const quarters: Record<string, string> = {}
  // The quarters a typed day may fall in, around today: a holding's start to a change ahead.
  const year = Number(view.asOf.slice(0, 4))
  for (let y = year - 10; y <= year + 5; y++)
    for (const m of ['01', '04', '07', '10'])
      quarters[`${y}-${m}-01`] = quarterOf(`${y}-${m}-01`, w)
  return {
    title: row ? say('bo.attrib.assign.title', { name: row.holderName }) : say('bo.attrib.change'),
    close: say('bo.attrib.f.cancel'),
    submit: say(row ? 'bo.attrib.assign.submit' : 'bo.attrib.f.submit'),
    instruction: say(row ? 'bo.attrib.assign.instruction' : 'bo.attrib.f.instruction'),
    instructionHelp: say(
      row ? 'bo.attrib.assign.instruction.help' : 'bo.attrib.f.instruction.help',
    ),
    instructionMissing: say(
      row ? 'bo.attrib.assign.instruction.missing' : 'bo.attrib.f.instruction.missing',
    ),
    drop: say('bo.attrib.f.drop'),
    over: say('bo.attrib.f.over'),
    hint: say('bo.attrib.f.hint'),
    dropped: say('bo.attrib.f.dropped'),
    remove: say('bo.attrib.f.remove'),
    failed: say('bo.attrib.f.failed'),
    cap: say('bo.attrib.f.cap'),
    content: say('bo.attrib.f.content'),
    read: {
      all: { one: say('bo.attrib.read.one'), many: say('bo.attrib.read.many') },
      part: say('bo.attrib.read.part'),
      every: say('bo.attrib.read.text'),
      everyNoPage: say('bo.attrib.read.text.nopage'),
      some: say('bo.attrib.read.some'),
      someNoPage: say('bo.attrib.read.some.nopage'),
      someOne: say('bo.attrib.read.some.one'),
      someOneNoPage: say('bo.attrib.read.some.one.nopage'),
      missing: { one: say('bo.attrib.read.missing.one'), many: say('bo.attrib.read.missing.many') },
      signed: row
        ? say('bo.attrib.read.signed.by', { name: row.holderName })
        : say('bo.attrib.read.signed'),
      src: say('bo.attrib.read.src'),
      names: {
        holding: say('bo.attrib.read.name.holding'),
        firm: say(row ? 'bo.attrib.read.name.firm.assign' : 'bo.attrib.read.name.firm'),
        effective: say('bo.attrib.read.name.effective'),
        reason: say('bo.attrib.read.name.reason'),
      },
    },
    notRead: { title: say('bo.attrib.read.none.title'), text: say('bo.attrib.read.none.text') },
    unavailable: {
      title: say('bo.attrib.read.down.title'),
      text: say('bo.attrib.read.down.text'),
    },
    readCap: { title: say('bo.attrib.read.cap.title'), text: say('bo.attrib.read.cap.text') },
    fixed: row
      ? {
          holding: say('bo.attrib.f.holding'),
          holdingValue: say('bo.attrib.f.holding.option', {
            name: row.holderName,
            class: classLong(row.class, w),
            units: unitsOf(row.unitsScaled, row.class.unitDecimals, locale),
          }),
          origin: say('bo.attrib.col.origin'),
          originValue: transfer
            ? say('bo.attrib.origin.transfer.on', { date: w.date(row.since) })
            : say('bo.attrib.origin.ended.on', {
                firm: row.firm?.name ?? '',
                date: w.date(row.firm?.endedOn),
              }),
          originSub: givenBy(row, w),
        }
      : null,
    holding: say('bo.attrib.f.holding'),
    holdingChoose: say('bo.attrib.f.holding.choose'),
    holdingOption: say('bo.attrib.f.holding.option'),
    holdingRead: say('bo.attrib.f.holding.read'),
    holdingReadNoPage: say('bo.attrib.f.holding.read.nopage'),
    holdingCurrent: say('bo.attrib.f.holding.current'),
    holdingNone: say('bo.attrib.f.holding.none'),
    holdingMissing: say('bo.attrib.f.holding.missing'),
    firm: say(row ? 'bo.attrib.assign.firm' : 'bo.attrib.f.firm'),
    firmChoose: say('bo.attrib.f.firm.choose'),
    firmNone: say('bo.attrib.none'),
    firmHelp: say(row ? 'bo.attrib.assign.firm.help' : 'bo.attrib.f.firm.help'),
    firmRead: say('bo.attrib.f.firm.read'),
    firmReadNoPage: say('bo.attrib.f.firm.read.nopage'),
    firmMissing: say('bo.attrib.f.firm.missing'),
    firmSame: say('bo.attrib.f.firm.same'),
    firmNotOpen: say('bo.attrib.f.firm.not_open'),
    effective: say('bo.attrib.f.effective'),
    proposed:
      row && proposed
        ? {
            day: w.date(proposed.day),
            help: proposed.moved
              ? say(
                  transfer ? 'bo.attrib.assign.day.issued' : 'bo.attrib.assign.day.ended.issued',
                  {
                    date: w.date(row.since),
                    quarter: quarterOf(row.since, w),
                    first: w.date(proposed.day),
                  },
                )
              : say(transfer ? 'bo.attrib.assign.day' : 'bo.attrib.assign.day.ended'),
          }
        : null,
    effectiveRead: say('bo.attrib.f.effective.read'),
    effectiveReadNoPage: say('bo.attrib.f.effective.read.nopage'),
    effectiveNotRead: say('bo.attrib.f.effective.not_read'),
    effectiveMissing: say('bo.error.attrib.invalid.effectiveOn.invalid'),
    shareSame: say('bo.attrib.f.share.same'),
    shareTwo: say('bo.attrib.f.share.two'),
    reason: say('bo.attrib.f.reason'),
    reasonHelp: say('bo.attrib.f.reason.help'),
    reasonRead: say('bo.attrib.f.reason.read'),
    reasonMissing: say('bo.error.attrib.invalid.reason.required'),
    note: say('bo.attrib.f.note'),
    noteGap: transfer ? say('bo.attrib.assign.note.gap') : '',
    noteFrom: transfer ? say('bo.attrib.assign.note.from') : '',
    quarters,
    classLong: say('bo.attrib.class.long'),
  }
}
